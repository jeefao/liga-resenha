import { beforeEach, describe, expect, it } from 'vitest';
import { criarBanco, ADMIN, OUTRO, SUB } from './ambiente.js';

let db, como, admin;
beforeEach(async () => ({ db, como, admin } = await criarBanco()));

const dono = (sql, p = []) => admin(() => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const sub = (sql, p = []) => como('authenticated', SUB, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const outro = (sql, p = []) => como('authenticated', OUTRO, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const anon = (sql, p = []) => como('anon', null, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const servico = (sql, p = []) => como('service_role', null, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);

const CHAVE = 'B'.repeat(87), AUTH = 'a'.repeat(22);
const ligar = (f, ep) => f(`select public.push_registrar($1, $2, $3) as r`, [ep, CHAVE, AUTH]);
const avisos = async () => (await db.query('select tipo, nome, destinos, titulo, texto from public.push_avisos order by id')).rows;
async function vault() {
  await db.exec(`create schema vault; create table vault.decrypted_secrets (name text, decrypted_secret text);
    insert into vault.decrypted_secrets values ('push_vapid_publica', 'PUB'), ('push_vapid_privada', 'PRIV');`);
}
// SUB pede acesso e é aprovado ligado ao atleta "Bia Teste"
async function aprovarSub() {
  const a = (await dono(`select public.salvar_atleta(null, null, 'Bia Teste') as r`)).id;
  await sub(`select public.solicitar_acesso('Bia Teste') as r`);
  await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [SUB, a]);
  return a;
}
// rodada cobrada com Bia (conta no app), Caio (atleta sem conta) e um nome solto
async function rodada(bia) {
  const caio = (await dono(`select public.salvar_atleta(null, null, 'Caio Sem Conta') as r`)).id;
  const id = crypto.randomUUID();
  const dados = { names: ['Bia Teste', 'Caio Sem Conta', 'Dudu Avulso', ...Array(13).fill('')], ids: [bia, caio, ...Array(14).fill(null)], scores: {}, finals: {}, breaks: {} };
  await dono(`select public.criar_liga($1, 'Etapa Teste', '2026-12-05', $2) as r`, [id, JSON.stringify(dados)]);
  await dono('select public.fin_cobrar_rodada($1, true, 5000) as r', [id]);
  return id;
}

describe('avisos para os atletas', () => {
  it('quem está aguardando aprovação liga os avisos e recebe "aprovado" ao ser aprovado', async () => {
    await sub(`select public.solicitar_acesso('Bia Teste') as r`);
    expect(await ligar(sub, 'https://push.exemplo/bia')).toEqual({ ok: true });
    const a = (await dono(`select public.salvar_atleta(null, null, 'Bia Teste') as r`)).id;
    await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [SUB, a]);
    const av = await avisos();
    expect(av.map((x) => x.tipo)).toEqual(['acesso', 'aprovado']);
    expect(av[1].destinos).toEqual([SUB]);
    // salvar o atleta ligado de novo não repete o aviso
    await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [SUB, a]);
    expect((await avisos()).length).toBe(2);
  });

  it('quem não tem conta no app (ou foi bloqueado) não liga avisos', async () => {
    await expect(ligar(outro, 'https://push.exemplo/x')).rejects.toThrow(/acesso_negado/);
    await expect(ligar(anon, 'https://push.exemplo/y')).rejects.toThrow(/permission denied/);
    await aprovarSub();
    await dono(`select public.definir_acesso($1, 'bloqueado') as r`, [SUB]);
    await expect(ligar(sub, 'https://push.exemplo/z')).rejects.toThrow(/acesso_negado/);
  });

  it('a função de envio recebe o celular do atleta só para o aviso dele', async () => {
    await vault();
    await ligar(dono, 'https://push.exemplo/dono');
    await sub(`select public.solicitar_acesso('Bia Teste') as r`);
    await ligar(sub, 'https://push.exemplo/bia');
    await servico('select public.push_pendentes() as r'); // aviso "acesso" (vai ao dono)
    const a = (await dono(`select public.salvar_atleta(null, null, 'Bia Teste') as r`)).id;
    await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [SUB, a]);
    const r = await servico('select public.push_pendentes() as r');
    expect(r.avisos).toEqual([expect.objectContaining({ tipo: 'aprovado', destinos: [SUB] })]);
    expect(r.inscricoes.map((i) => [i.endpoint, i.dono]).sort()).toEqual([['https://push.exemplo/bia', false], ['https://push.exemplo/dono', true]]);
  });

  it('o atleta testa os avisos no próprio celular (com limite)', async () => {
    await aprovarSub();
    await ligar(sub, 'https://push.exemplo/bia');
    for (let i = 0; i < 5; i++) await sub('select public.push_testar() as r');
    await expect(sub('select public.push_testar() as r')).rejects.toThrow(/muitos_testes/);
    expect((await avisos()).filter((x) => x.tipo === 'teste').every((x) => JSON.stringify(x.destinos) === JSON.stringify([SUB]))).toBe(true);
  });
});

describe('aviso de inscrição pendente', () => {
  it('prévia mostra todos os pendentes e quem recebe o aviso', async () => {
    const bia = await aprovarSub();
    const id = await rodada(bia);
    await ligar(sub, 'https://push.exemplo/bia');
    const p = await dono('select public.push_cobranca_previa($1) as r', [id]);
    expect(p.valor_centavos).toBe(5000);
    expect(p.pendentes).toEqual([
      { nome: 'Bia Teste', tem_conta: true, com_aviso: true },
      { nome: 'Caio Sem Conta', tem_conta: false, com_aviso: false },
      { nome: 'Dudu Avulso', tem_conta: false, com_aviso: false },
    ]);
  });

  it('mensagem pronta vai só para quem não pagou e tem avisos ligados', async () => {
    const bia = await aprovarSub();
    const id = await rodada(bia);
    await ligar(sub, 'https://push.exemplo/bia');
    expect(await dono('select public.push_cobrar_pendentes($1) as r', [id])).toEqual({ enviados: 1 });
    const c = (await avisos()).find((x) => x.tipo === 'cobranca');
    expect(c).toMatchObject({ destinos: [SUB], titulo: 'Inscrição pendente' });
    expect(c.texto).toBe('Sua inscrição na Etapa Teste (R$ 50,00) ainda está pendente. Se já pagou, desconsidere este aviso.');
  });

  it('mensagem digitada; quem já pagou não recebe; repetir em seguida é barrado', async () => {
    const bia = await aprovarSub();
    const id = await rodada(bia);
    await ligar(sub, 'https://push.exemplo/bia');
    expect(await dono('select public.push_cobrar_pendentes($1, $2) as r', [id, '  Pix até sexta,   valeu! '])).toEqual({ enviados: 1 });
    expect((await avisos()).find((x) => x.tipo === 'cobranca').texto).toBe('Pix até sexta, valeu!');
    await expect(dono('select public.push_cobrar_pendentes($1) as r', [id])).rejects.toThrow(/cobranca_recente/);
    await db.query(`update public.push_avisos set criado_em = now() - interval '1 hour' where tipo = 'cobranca'`);
    await dono(`select public.fin_marcar_inscricao($1, $2, 'pago', 5000) as r`, [id, bia]);
    expect(await dono('select public.push_cobrar_pendentes($1) as r', [id])).toEqual({ enviados: 0 });
    await expect(dono('select public.push_cobrar_pendentes($1, $2) as r', [id, 'x'.repeat(301)])).rejects.toThrow(/texto_longo/);
  });

  it('só quem lança no financeiro envia; rodada sem cobrança é recusada', async () => {
    const bia = await aprovarSub();
    const id = await rodada(bia);
    await expect(sub('select public.push_cobrar_pendentes($1) as r', [id])).rejects.toThrow(/sem_permissao|acesso_negado/);
    await expect(sub('select public.push_cobranca_previa($1) as r', [id])).rejects.toThrow(/sem_permissao|acesso_negado/);
    await dono(`select public.definir_admin($1, true, array['financeiro_ver']) as r`, [SUB]);
    await expect(sub('select public.push_cobrar_pendentes($1) as r', [id])).rejects.toThrow(/sem_permissao/);
    await dono(`select public.definir_admin($1, true, array['financeiro_ver', 'financeiro_lancar']) as r`, [SUB]);
    expect(await sub('select public.push_cobrar_pendentes($1) as r', [id])).toEqual({ enviados: 0 });
    await expect(dono('select public.push_cobrar_pendentes($1) as r', [crypto.randomUUID()])).rejects.toThrow(/rodada_sem_cobranca/);
    expect(ADMIN).toBeTruthy();
  });
});
