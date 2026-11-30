import { beforeEach, describe, expect, it } from 'vitest';
import { criarBanco, OUTRO, SUB } from './ambiente.js';

let db, como, admin;
beforeEach(async () => ({ db, como, admin } = await criarBanco()));

const dono = (sql, p = []) => admin(() => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const sub = (sql, p = []) => como('authenticated', SUB, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const outro = (sql, p = []) => como('authenticated', OUTRO, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const anon = (sql, p = []) => como('anon', null, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const itens = (...v) => JSON.stringify(v.map(([c, d, val]) => ({ colocacao: c, descricao: d, valor_centavos: val })));
const ver = (f, id) => f('select public.premiacao_publica($1) as r', [id]);

async function preparar() {
  const a = (await dono(`select public.salvar_atleta(null, null, 'Bia Teste') as r`)).id;
  await sub(`select public.solicitar_acesso('Bia Teste') as r`);
  await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [SUB, a]);
  const id = crypto.randomUUID();
  await dono(`select public.criar_liga($1, 'Relâmpago Teste', '2026-12-05', $2) as r`, [id, JSON.stringify({ names: Array(16).fill(''), ids: Array(16).fill(null), scores: {}, finals: {}, breaks: {} })]);
  return id;
}

describe('premiação da rodada na consulta', () => {
  it('atleta aprovado vê colocação, descrição e valor (sem data nem pagamento)', async () => {
    const id = await preparar();
    expect(await ver(sub, id)).toEqual([]);
    await dono('select public.fin_definir_premiacao($1, null, $2::jsonb, $3) as r', [id, itens([1, 'Campeões', 20000], [2, 'Finalistas', 10000], [3, '3º lugar', 0]), '2026-12-20']);
    const campeao = (await dono('select public.fin_premiacao($1, null) as r', [id]))[0].id;
    await dono('select public.fin_pagar_premio($1, $2) as r', [campeao, '2026-12-21']);
    expect(await ver(sub, id)).toEqual([{ colocacao: 1, descricao: 'Campeões', valor_centavos: 20000 }, { colocacao: 2, descricao: 'Finalistas', valor_centavos: 10000 }]);
  });

  it('só administradores e atletas aprovados; liga na lixeira não aparece para atleta', async () => {
    const id = await preparar();
    await dono('select public.fin_definir_premiacao($1, null, $2::jsonb, $3) as r', [id, itens([1, 'Campeões', 20000]), '2026-12-20']);
    await expect(ver(outro, id)).rejects.toThrow(/acesso_negado/);
    await expect(ver(anon, id)).rejects.toThrow(/permission denied|acesso_negado/);
    await dono('select public.mover_para_lixeira($1) as r', [id]);
    expect(await ver(sub, id)).toEqual([]);
    expect((await ver(dono, id)).length).toBe(1);
  });
});
