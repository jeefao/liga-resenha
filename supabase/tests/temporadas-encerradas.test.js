import { beforeEach, describe, expect, it } from 'vitest';
import { criarBanco, SUB, OUTRO } from './ambiente.js';

let db, como, admin;
beforeEach(async () => ({ db, como, admin } = await criarBanco()));

const dono = (sql, p = []) => admin(() => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const sub = (sql, p = []) => como('authenticated', SUB, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const outro = (sql, p = []) => como('authenticated', OUTRO, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const anon = (sql, p = []) => como('anon', null, () => db.query(sql, p));
const CLASSIF = { origem: 'app', rodadas: 2, linhas: [{ pos: 1, nome: 'Bia Teste', atleta_id: null, pontos: 30, rod: [[16, 12, 4, 3], [14, 10, 2, 2]] }] };
const gravar = (f, t, c) => f('select public.gravar_classificacao_temporada($1, $2::jsonb) as r', [t, JSON.stringify(c)]);
const lista = (f) => f('select public.temporadas_encerradas() as r');

async function temporada(nome) {
  const t = crypto.randomUUID();
  await dono(`select public.criar_temporada($1, $2, '2026-01-01', '{"etapas": 2}'::jsonb) as r`, [t, nome]);
  return t;
}

describe('temporadas encerradas', () => {
  it('grava a classificação congelada, encerra e aparece para quem tem acesso aprovado', async () => {
    const t = await temporada('1ª Temporada');
    expect(await gravar(dono, t, CLASSIF)).toEqual({ ok: true });
    expect((await db.query('select status from public.temporadas where id = $1', [t])).rows[0].status).toBe('encerrada');
    await sub(`select public.solicitar_acesso('Bia Teste') as r`);
    await expect(lista(sub)).rejects.toThrow(/acesso_negado/);
    const a = (await dono(`select public.salvar_atleta(null, null, 'Bia Teste') as r`)).id;
    await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [SUB, a]);
    const l = await lista(sub);
    expect(l).toEqual([expect.objectContaining({ id: t, nome: '1ª Temporada', classificacao: CLASSIF })]);
  });

  it('só lista temporadas encerradas com classificação gravada', async () => {
    const t1 = await temporada('Em andamento');
    const t2 = await temporada('Encerrada');
    await gravar(dono, t2, CLASSIF);
    expect((await lista(dono)).map((x) => x.id)).toEqual([t2]);
    expect(t1).toBeTruthy();
  });

  it('valida formato e permissão; anônimo não acessa', async () => {
    const t = await temporada('X');
    await expect(gravar(dono, t, { linhas: 'x' })).rejects.toThrow(/classificacao_invalida/);
    await expect(gravar(dono, crypto.randomUUID(), CLASSIF)).rejects.toThrow(/temporada_nao_encontrada/);
    await expect(gravar(outro, t, CLASSIF)).rejects.toThrow(/sem_permissao|acesso_negado/);
    await expect(anon('select public.temporadas_encerradas()')).rejects.toThrow(/permission denied/);
    await expect(anon(`select public.gravar_classificacao_temporada('${t}', '{}'::jsonb)`)).rejects.toThrow(/permission denied/);
  });

  it('reabrir a temporada tira a classificação congelada', async () => {
    const t = await temporada('Reabre');
    await gravar(dono, t, CLASSIF);
    const v = (await db.query('select versao from public.temporadas where id = $1', [t])).rows[0].versao;
    await dono(`select public.salvar_temporada($1, $2, p_status => 'andamento') as r`, [t, v]);
    expect(await lista(dono)).toEqual([]);
  });
});
