import { beforeEach, describe, expect, it } from 'vitest';
import { criarBanco, SUB } from './ambiente.js';

let db, como, admin;
beforeEach(async () => ({ db, como, admin } = await criarBanco()));

const dono = (sql, p = []) => admin(() => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const sub = (sql, p = []) => como('authenticated', SUB, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const anon = (sql, p = []) => como('anon', null, () => db.query(sql, p));

async function atletaAprovado() {
  const id = (await dono(`select public.salvar_atleta(null, null, 'Bia Teste') as r`)).id;
  await sub(`select public.solicitar_acesso('Bia Teste') as r`);
  await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [SUB, id]);
  return id;
}

describe('marcação de lesionado', () => {
  it('salva a lesão e mantém quando o parâmetro não vem', async () => {
    const a = await dono(`select public.salvar_atleta(null, null, 'Lia Teste', p_lesionado => true) as r`);
    expect(a.lesionado).toBe(true);
    const b = await dono(`select public.salvar_atleta($1, $2, 'Lia Teste', null, 'membro', 'joelho') as r`, [a.id, a.versao]);
    expect(b.lesionado).toBe(true);
    const c = await dono(`select public.salvar_atleta($1, $2, 'Lia Teste', null, 'membro', 'joelho', false) as r`, [b.id, b.versao]);
    expect(c.lesionado).toBe(false);
  });
  it('novo atleta começa sem lesão', async () => {
    expect((await dono(`select public.salvar_atleta(null, null, 'Rui Teste') as r`)).lesionado).toBe(false);
  });
});

describe('consulta com membros do grupo', () => {
  it('atleta logado vê membros e convidados (mesmo sem jogos) e o ícone de lesão, mas nunca a observação nem inativos', async () => {
    await atletaAprovado();
    await dono(`select public.salvar_atleta(null, null, 'Lia Teste', null, 'membro', 'joelho volta em marco', true) as r`);
    await dono(`select public.salvar_atleta(null, null, 'Ivo Teste', null, 'inativo') as r`);
    await dono(`select public.salvar_atleta(null, null, 'Caio Teste', null, 'convidado') as r`);
    const r = await sub('select public.consulta_publica() as r');
    expect(r.atletas.map((x) => [x.nome, x.situacao, x.lesionado])).toEqual([['Bia Teste', 'membro', false], ['Caio Teste', 'convidado', false], ['Lia Teste', 'membro', true]]);
    expect(JSON.stringify(r)).not.toContain('joelho');
  });
  it('sem login continua bloqueado', async () => {
    await expect(anon('select public.consulta_publica()')).rejects.toThrow();
  });
});
