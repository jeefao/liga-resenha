import { beforeEach, describe, expect, it } from 'vitest';
import { criarBanco, SUB } from './ambiente.js';

let db, como, admin;
beforeEach(async () => ({ db, como, admin } = await criarBanco()));

const dono = (sql, p = []) => admin(() => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const sub = (sql, p = []) => como('authenticated', SUB, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const itens = (...v) => JSON.stringify(v.map(([c, d, val]) => ({ colocacao: c, descricao: d, valor_centavos: val })));
const definir = (f, liga, temp, its, data) => f('select public.fin_definir_premiacao($1, $2, $3::jsonb, $4) as r', [liga, temp, its, data]);
const ver = (f, liga, temp) => f('select public.fin_premiacao($1, $2) as r', [liga, temp]);

async function relampago() {
  const id = crypto.randomUUID();
  await dono(`select public.criar_liga($1, 'Relâmpago Teste', '2026-12-05', $2) as r`, [id, JSON.stringify({ names: Array(16).fill(''), ids: Array(16).fill(null), scores: {}, finals: {}, breaks: {} })]);
  return id;
}

describe('premiação da rodada e da temporada', () => {
  it('lança 1º, 2º e 3º da rodada com data prevista; aparece no Finanças como a pagar', async () => {
    const liga = await relampago();
    const r = await definir(dono, liga, null, itens([1, 'Campeões', 20000], [2, 'Finalistas', 10000], [3, '3º lugar', 5000]), '2026-12-20');
    expect(r).toEqual({ ok: true, gravados: 3 });
    const p = await ver(dono, liga, null);
    expect(p.map((x) => [x.colocacao, x.descricao, x.valor_centavos, x.previsto_para, x.pago])).toEqual([
      [1, 'Campeões', 20000, '2026-12-20', false], [2, 'Finalistas', 10000, '2026-12-20', false], [3, '3º lugar', 5000, '2026-12-20', false]]);
    const res = await dono('select public.fin_resumo() as r');
    expect(res.premios.filter((x) => x.liga_id === liga).every((x) => x.previsto_para === '2026-12-20')).toBe(true);
    expect(res.totais.premiacao_prevista).toBe(35000);
  });

  it('lançar de novo corrige valores e data; valor zero tira a colocação; prêmio pago não muda', async () => {
    const liga = await relampago();
    await definir(dono, liga, null, itens([1, 'Campeões', 20000], [2, 'Finalistas', 10000], [3, '3º lugar', 5000]), '2026-12-20');
    const campeao = (await ver(dono, liga, null))[0].id;
    await dono('select public.fin_pagar_premio($1, $2) as r', [campeao, '2026-12-21']);
    const r = await definir(dono, liga, null, itens([1, 'Campeões', 99900], [2, 'Finalistas', 12000], [3, '3º lugar', 0]), '2026-12-28');
    expect(r).toEqual({ ok: true, gravados: 1 });
    const p = await ver(dono, liga, null);
    expect(p.map((x) => [x.colocacao, x.valor_centavos, x.previsto_para, x.pago, x.pago_em])).toEqual([
      [1, 20000, '2026-12-20', true, '2026-12-21'], [2, 12000, '2026-12-28', false, null]]);
  });

  it('temporada aceita várias colocações', async () => {
    const t = crypto.randomUUID();
    await dono(`select public.criar_temporada($1, 'Temporada Prêmio', '2026-01-01', '{}'::jsonb) as r`, [t]);
    await definir(dono, null, t, itens([1, null, 50000], [2, null, 30000], [3, null, 20000], [4, null, 10000]), '2027-01-15');
    expect((await ver(dono, null, t)).map((x) => x.colocacao)).toEqual([1, 2, 3, 4]);
  });

  it('valida data, destino, colocação e permissão', async () => {
    const liga = await relampago();
    await expect(definir(dono, liga, null, itens([1, 'x', 100]), null)).rejects.toThrow(/data_prevista_obrigatoria/);
    await expect(definir(dono, null, null, itens([1, 'x', 100]), '2026-12-20')).rejects.toThrow(/premio_sem_destino/);
    await expect(definir(dono, liga, null, itens([0, 'x', 100]), '2026-12-20')).rejects.toThrow(/colocacao_invalida/);
    await expect(definir(dono, crypto.randomUUID(), null, itens([1, 'x', 100]), '2026-12-20')).rejects.toThrow(/liga_nao_encontrada/);
    await expect(definir(sub, liga, null, itens([1, 'x', 100]), '2026-12-20')).rejects.toThrow(/sem_permissao|acesso_negado/);
    await expect(ver(sub, liga, null)).rejects.toThrow(/sem_permissao|acesso_negado/);
  });
});
