import { beforeEach, describe, expect, it } from 'vitest';
import { criarBanco, OUTRO, SUB } from './ambiente.js';

let db, como, admin;
beforeEach(async () => ({ db, como, admin } = await criarBanco({ visivelPadrao: false })));

const r = (x) => x.rows[0] && x.rows[0].r;
const dono = (sql, p = []) => admin(() => db.query(sql, p)).then(r);
const sub = (sql, p = []) => como('authenticated', SUB, () => db.query(sql, p)).then(r);
const consulta = () => sub('select public.consulta_publica() as r');
const ver = (tipo, id, v) => dono('select public.definir_visibilidade($1, $2, $3) as r', [tipo, id, v]);

let atleta, t, e1, rel;
beforeEach(async () => {
  atleta = (await dono(`select public.salvar_atleta(null, null, 'Bia Teste') as r`)).id;
  await sub(`select public.solicitar_acesso('Bia Teste') as r`);
  await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [SUB, atleta]);
  t = crypto.randomUUID(); e1 = crypto.randomUUID(); rel = crypto.randomUUID();
  const dados = JSON.stringify({ names: ['Bia Teste', ...Array(15).fill('')], ids: [atleta, ...Array(15).fill(null)], scores: {}, finals: {}, breaks: {} });
  await dono(`select public.criar_temporada($1, 'T Teste', '2027-01-10', '{"etapas":10}') as r`, [t]);
  await dono(`select public.criar_etapa($1, 1, $2, 'Etapa 1', '2027-01-10', $3) as r`, [t, e1, dados]);
  await dono(`select public.criar_liga($1, 'Rel Teste', '2027-01-12', $2) as r`, [rel, dados]);
});

describe('visibilidade na consulta', () => {
  it('o que é criado nasce escondido', async () => {
    expect(await consulta()).toMatchObject({ temporadas: [], etapas: [], relampagos: [] });
  });

  it('temporada visível não libera a etapa; a etapa precisa da sua própria liberação', async () => {
    await ver('temporada', t, true);
    let c = await consulta();
    expect([c.temporadas.length, c.etapas.length]).toEqual([1, 0]);
    await ver('liga', e1, true);
    c = await consulta();
    expect(c.etapas.map((x) => x.id)).toEqual([e1]);
  });

  it('temporada escondida esconde as etapas, mesmo liberadas', async () => {
    await ver('liga', e1, true);
    expect((await consulta()).etapas).toEqual([]);
    await ver('temporada', t, true); await ver('temporada', t, false);
    expect(await consulta()).toMatchObject({ temporadas: [], etapas: [] });
  });

  it('relâmpago aparece ao liberar e some ao esconder', async () => {
    await ver('liga', rel, true);
    expect((await consulta()).relampagos.map((x) => x.id)).toEqual([rel]);
    await ver('liga', rel, false);
    expect((await consulta()).relampagos).toEqual([]);
  });

  it('encerrada escondida fica fora da lista de encerradas', async () => {
    await dono(`select public.gravar_classificacao_temporada($1, '{"linhas":[]}') as r`, [t]);
    expect(await sub('select public.temporadas_encerradas() as r')).toEqual([]);
    await ver('temporada', t, true);
    expect((await sub('select public.temporadas_encerradas() as r')).map((x) => x.id)).toEqual([t]);
  });

  it('atleta com o id na mão também não lê inscrição, pagamento, prêmio nem regulamento do que está escondido', async () => {
    await dono(`select public.fin_cobrar_rodada($1, true, 3000) as r`, [e1]);
    await dono(`select public.fin_cobrar_rodada($1, true, 3000) as r`, [rel]);
    await dono(`select public.fin_definir_premiacao($1, null, '[{"colocacao":1,"descricao":"Dupla","valor_centavos":100}]', '2027-01-12') as r`, [rel]);
    await dono(`select public.salvar_regulamento($1, 'Texto') as r`, [t]);
    const le = async () => [(await sub('select public.minha_situacao($1) as r', [e1])).inscrito, (await sub('select public.minha_situacao($1) as r', [e1])).cobranca,
      (await sub('select public.situacao_pagamentos($1) as r', [e1])).cobranca, (await sub('select public.premiacao_publica($1) as r', [rel])).length, !!(await sub('select public.obter_regulamento($1) as r', [t]))];
    expect(await le()).toEqual([false, false, false, 0, false]);
    expect((await dono('select public.situacao_pagamentos($1) as r', [e1])).cobranca).toBe(true);
    await ver('liga', e1, true); await ver('liga', rel, true); await ver('temporada', t, true);
    expect(await le()).toEqual([true, true, true, 1, true]);
  });

  it('grava a versão e o histórico uma vez só, e não mexe nos dados', async () => {
    const a = await ver('liga', e1, true), b = await ver('liga', e1, true);
    expect([a.versao, b.versao, b.visivel]).toEqual([2, 2, true]);
    const ev = await db.query(`select descricao from public.ligas_eventos where liga_id = $1 and tipo = 'visibilidade'`, [e1]);
    expect(ev.rows).toEqual([{ descricao: 'Mostrada na consulta' }]);
    await ver('temporada', t, true);
    expect((await db.query(`select count(*)::int n from public.historico where acao = 'mostrou a temporada na consulta'`)).rows[0].n).toBe(1);
  });

  it('salvar, encerrar e restaurar não mudam a visibilidade', async () => {
    await ver('liga', e1, true);
    await dono(`select public.salvar_liga($1, 2, p_nome => 'Outro') as r`, [e1]);
    await dono(`select public.restaurar_versao($1, 1, 3) as r`, [e1]);
    expect((await db.query('select visivel from public.ligas where id = $1', [e1])).rows[0].visivel).toBe(true);
  });

  it('só administrador com a permissão da área muda; atleta e sem login não', async () => {
    await expect(sub('select public.definir_visibilidade($1, $2, true) as r', ['liga', rel])).rejects.toThrow(/acesso_negado/);
    await expect(como('anon', null, () => db.query('select public.definir_visibilidade($1, $2, true)', ['liga', rel]))).rejects.toThrow(/permission denied/);
    await db.query(`insert into public.admins (user_id, dono, permissoes) values ($1, false, '{ligas}')`, [OUTRO]);
    const outro = (tipo, id) => como('authenticated', OUTRO, () => db.query('select public.definir_visibilidade($1, $2, true) as r', [tipo, id])).then(r);
    expect((await outro('liga', rel)).visivel).toBe(true);
    await expect(outro('temporada', t)).rejects.toThrow(/sem_permissao/);
    await expect(ver('xis', t, true)).rejects.toThrow(/visibilidade_invalida/);
    await expect(sub('select public._liga_visivel($1)', [rel])).rejects.toThrow(/permission denied/);
  });
});

it('o que já existia antes da mudança continua visível', async () => {
  const b = await criarBanco({ ate: '20261221999999', visivelPadrao: false });
  await b.db.exec(`insert into public.temporadas (nome, regras, dados) values ('Antiga', '{}', '{}')`);
  await b.aplicarResto();
  expect((await b.db.query('select visivel from public.temporadas')).rows).toEqual([{ visivel: true }]);
});
