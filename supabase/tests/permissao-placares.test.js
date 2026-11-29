import { beforeEach, describe, expect, it } from 'vitest';
import { criarBanco, SUB } from './ambiente.js';

let db, como, admin;
beforeEach(async () => ({ db, como, admin } = await criarBanco()));

const dono = (sql, p = []) => admin(() => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const sub = (sql, p = []) => como('authenticated', SUB, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);

const nomes = Array.from({ length: 16 }, (_, i) => 'Atleta ' + i);
const base = (extra = {}) => ({ names: nomes, ids: Array(16).fill(null), scores: {}, finals: {}, breaks: {}, drawn: false, status: 'draft', ...extra });
const sorteada = (extra = {}) => base({ drawn: true, status: 'drawn', ...extra });

async function ajudante(perms = ['placares']) {
  const a = (await dono(`select public.salvar_atleta(null, null, 'Ajudante Placar') as r`)).id;
  await sub(`select public.solicitar_acesso('Ajudante Placar') as r`);
  await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [SUB, a]);
  await dono(`select public.definir_admin($1, true, $2) as r`, [SUB, perms]);
}
async function liga(sortear = true) {
  const id = crypto.randomUUID();
  await dono(`select public.criar_liga($1, 'Liga Placar', '2026-12-05', $2) as r`, [id, JSON.stringify(base())]);
  if (sortear) await dono(`select public.salvar_liga($1, 1, $2, p_status => 'andamento', p_etapa => 'grupos') as r`, [id, JSON.stringify(sorteada())]);
  return id;
}
const versao = (id) => dono(`select versao as r from public.ligas where id = $1`, [id]);
const salvar = async (id, dados, extra = '') =>
  sub(`select public.salvar_liga($1, $2, $3${extra}) as r`, [id, await versao(id), JSON.stringify(dados)]);

describe('permissão placares', () => {
  it('dono pode dar a permissão placares; meu_acesso devolve', async () => {
    await ajudante();
    const m = await sub(`select public.meu_acesso() as r`);
    expect(m.admin).toBe(true);
    expect(m.permissoes).toEqual(['placares']);
    expect((await dono(`select public.meu_acesso() as r`)).permissoes).toContain('placares');
  });

  it('lança placares, desempate, W.O., trocas e sorteio de duplas na liga sorteada', async () => {
    await ajudante(); const id = await liga();
    const r = await salvar(id, sorteada({ scores: { '0-0': [6, 3] }, breaks: { g0: [1, 2] }, wo: { '0-1': 1 },
      gsubs: [{ pos: 0, jogo: 2, entra: 5, atleta: null, motivo: 'lesão', em: '' }],
      subs: [{ sai: 1, entra: 7, atleta: null, motivo: 'lesão', em: '' }],
      finals: { q1: [6, 2] }, sorteioMata: { s1: [[0, 1], [2, 3]] } }), `, p_status => 'andamento', p_etapa => 'mata_mata'`);
    expect(r.versao).toBe(3);
    const d = await dono(`select dados as r from public.ligas where id = $1`, [id]);
    expect(d.scores['0-0']).toEqual([6, 3]);
  });

  it('não sorteia, não muda inscritos, não encerra, não renomeia nem arquiva', async () => {
    await ajudante();
    const nova = await liga(false);
    await expect(salvar(nova, sorteada())).rejects.toThrow(/sem_permissao/);
    const id = await liga();
    await expect(salvar(id, sorteada({ names: [...nomes.slice(1), 'Outro'] }))).rejects.toThrow(/sem_permissao/);
    await expect(salvar(id, sorteada({ ids: ['x', ...Array(15).fill(null)] }))).rejects.toThrow(/sem_permissao/);
    await expect(salvar(id, base())).rejects.toThrow(/sem_permissao/);
    await expect(salvar(id, sorteada({ status: 'ended' }), `, p_status => 'finalizada', p_etapa => 'encerrada'`)).rejects.toThrow(/sem_permissao/);
    await expect(sub(`select public.salvar_liga($1, $2, p_nome => 'Outro nome') as r`, [id, await versao(id)])).rejects.toThrow(/sem_permissao/);
    await expect(sub(`select public.salvar_liga($1, $2, p_status => 'arquivada') as r`, [id, await versao(id)])).rejects.toThrow(/sem_permissao/);
  });

  it('não cria liga, não manda para a lixeira e não mexe em liga finalizada', async () => {
    await ajudante(); const id = await liga();
    await expect(sub(`select public.criar_liga($1, 'X', '2026-12-05', $2) as r`, [crypto.randomUUID(), JSON.stringify(base())])).rejects.toThrow(/sem_permissao/);
    await expect(sub(`select public.mover_para_lixeira($1) as r`, [id])).rejects.toThrow(/sem_permissao/);
    await dono(`select public.salvar_liga($1, $2, $3, p_status => 'finalizada', p_etapa => 'encerrada') as r`, [id, await versao(id), JSON.stringify(sorteada({ status: 'ended' }))]);
    await expect(salvar(id, sorteada({ status: 'ended', scores: { '0-0': [6, 1] } }), `, p_motivo => 'correção'`)).rejects.toThrow(/sem_permissao/);
  });

  it('quem tem ligas continua podendo tudo; quem não tem nenhuma das duas não salva', async () => {
    await ajudante(['ligas']); const id = await liga();
    const r = await salvar(id, sorteada({ status: 'ended' }), `, p_status => 'finalizada', p_etapa => 'encerrada'`);
    expect(r.status).toBe('finalizada');
    await dono(`select public.definir_admin($1, true, $2) as r`, [SUB, ['financeiro_ver']]);
    const id2 = await liga();
    await expect(salvar(id2, sorteada({ scores: { '0-0': [6, 3] } }))).rejects.toThrow(/sem_permissao/);
  });

  it('permissão desconhecida continua recusada', async () => {
    await ajudante();
    await expect(dono(`select public.definir_admin($1, true, $2) as r`, [SUB, ['tudo']])).rejects.toThrow(/permissao_invalida/);
  });
});
