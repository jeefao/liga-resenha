import { beforeEach, describe, expect, it } from 'vitest';
import { criarBanco, OUTRO, SUB } from './ambiente.js';

let db, como, admin;
beforeEach(async () => ({ db, como, admin } = await criarBanco()));

const dono = (sql, p = []) => admin(() => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const sub = (sql, p = []) => como('authenticated', SUB, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const outro = (sql, p = []) => como('authenticated', OUTRO, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const anon = (sql, p = []) => como('anon', null, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);

async function contas() {
  const ids = {};
  for (const [f, uid, nome] of [[sub, SUB, 'Bia Teste'], [outro, OUTRO, 'Caio Teste']]) {
    ids[uid] = (await dono(`select public.salvar_atleta(null, null, $1) as r`, [nome])).id;
    await f(`select public.solicitar_acesso($1) as r`, [nome]);
    await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [uid, ids[uid]]);
  }
  return ids;
}
const liga = async (atletaIds, status) => {
  const id = crypto.randomUUID();
  await dono(`select public.criar_liga($1, 'Rel', '2027-01-10', $2) as r`, [id, JSON.stringify({ names: Array(16).fill('x'), ids: [...atletaIds, ...Array(16 - atletaIds.length).fill(null)], scores: {}, finals: {}, breaks: {} })]);
  if (status) await db.query(`update public.ligas set status = $2, versao = versao + 1 where id = $1`, [id, status]);
  return id;
};
const inscritos = async () => (await dono('select public.push_destinatarios() as r')).filter((x) => x.inscrito).map((x) => x.nome);

describe('destinatários inscritos em liga aberta', () => {
  it('só conta liga em preparação ou andamento', async () => {
    const ids = await contas();
    expect(await inscritos()).toEqual([]);
    await liga([ids[SUB]], 'finalizada');
    await liga([ids[OUTRO]], 'arquivada');
    expect(await inscritos()).toEqual([]);
    await liga([ids[SUB]], 'andamento');
    expect(await inscritos()).toEqual(['Bia Teste']);
    await liga([ids[OUTRO]]);
    expect((await inscritos()).sort()).toEqual(['Bia Teste', 'Caio Teste']);
  });

  it('liga na lixeira não conta', async () => {
    const ids = await contas();
    const l = await liga([ids[SUB]]);
    await db.query(`update public.ligas set excluida_em = now(), versao = versao + 1 where id = $1`, [l]);
    expect(await inscritos()).toEqual([]);
  });
});

describe('lembretes salvos', () => {
  it('salva, lista (mais novo primeiro) e exclui', async () => {
    const a = await dono(`select public.lembrete_salvar('Etapa', '  Etapa   sábado às 8h ') as r`);
    expect(a).toMatchObject({ titulo: 'Etapa', texto: 'Etapa sábado às 8h' });
    await dono(`select public.lembrete_salvar(null, 'Pagamento até sexta') as r`);
    expect((await dono('select public.lembretes_listar() as r')).map((x) => x.texto)).toEqual(['Pagamento até sexta', 'Etapa sábado às 8h']);
    expect(await dono('select public.lembrete_excluir($1) as r', [a.id])).toEqual({ ok: true });
    expect((await dono('select public.lembretes_listar() as r')).map((x) => x.texto)).toEqual(['Pagamento até sexta']);
  });

  it('recusa texto vazio ou longo', async () => {
    await expect(dono(`select public.lembrete_salvar('T', '   ') as r`)).rejects.toThrow(/texto_vazio/);
    await expect(dono(`select public.lembrete_salvar('T', $1) as r`, ['x'.repeat(301)])).rejects.toThrow(/texto_longo/);
    await expect(dono(`select public.lembrete_salvar($1, 'ok') as r`, ['t'.repeat(61)])).rejects.toThrow(/titulo_longo/);
  });

  it('só o dono usa; tabela fechada para os outros', async () => {
    await contas();
    await dono(`select public.definir_admin($1, true, array['ligas']) as r`, [OUTRO]);
    for (const f of [sub, outro, anon]) {
      await expect(f(`select public.lembretes_listar() as r`)).rejects.toThrow(/sem_permissao|acesso_negado|permission denied/);
      await expect(f(`select public.lembrete_salvar('T', 'x') as r`)).rejects.toThrow(/sem_permissao|acesso_negado|permission denied/);
      await expect(f(`select count(*) as r from public.notif_lembretes`)).rejects.toThrow(/permission denied/);
    }
  });
});
