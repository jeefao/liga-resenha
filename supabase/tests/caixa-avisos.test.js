import { beforeEach, describe, expect, it } from 'vitest';
import { criarBanco, OUTRO, SUB } from './ambiente.js';

let db, como, admin;
beforeEach(async () => ({ db, como, admin } = await criarBanco()));

const dono = (sql, p = []) => admin(() => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const sub = (sql, p = []) => como('authenticated', SUB, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const outro = (sql, p = []) => como('authenticated', OUTRO, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const anon = (sql, p = []) => como('anon', null, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const CHAVE = 'B'.repeat(87), AUTH = 'a'.repeat(22);
const caixa = (f) => f('select public.meus_avisos() as r');
const titulos = (c) => c.itens.map((x) => x.titulo);

// Bia (SUB) aprovada com avisos no celular; Caio (OUTRO) aprovado sem avisos
async function preparar() {
  for (const [f, uid, nome] of [[sub, SUB, 'Bia Teste'], [outro, OUTRO, 'Caio Teste']]) {
    const a = (await dono(`select public.salvar_atleta(null, null, $1) as r`, [nome])).id;
    await f(`select public.solicitar_acesso($1) as r`, [nome]);
    await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [uid, a]);
  }
  await sub(`select public.push_registrar('https://push.exemplo/bia', $1, $2) as r`, [CHAVE, AUTH]);
}

describe('caixa de avisos no app (sino)', () => {
  it('mensagem para todos chega na caixa de quem tem e de quem não tem avisos no celular', async () => {
    await preparar();
    expect(await dono(`select public.push_enviar_manual('Treino', 'Treino amanhã às 19h') as r`)).toEqual({ enviados: 2, no_celular: 1 });
    for (const f of [sub, outro]) {
      const c = await caixa(f);
      expect(c.itens[0]).toMatchObject({ titulo: 'Treino', texto: 'Treino amanhã às 19h', novo: true });
      expect(c.nao_lidos).toBeGreaterThanOrEqual(1);
    }
  });

  it('cada um só vê os próprios avisos; aprovação aparece para o atleta; dono vê pedidos de acesso', async () => {
    await preparar();
    await dono(`select public.push_enviar_manual(null, 'Só pra Bia', $1) as r`, [[SUB]]);
    expect(titulos(await caixa(outro))).toEqual(['Acesso aprovado']);
    expect(titulos(await caixa(sub))).toEqual(['Liga Resenha', 'Acesso aprovado']);
    const d = await caixa(dono);
    expect(titulos(d).filter((t) => t === 'Pedido de acesso').length).toBe(2);
    expect(d.itens.find((x) => x.titulo === 'Pedido de acesso').texto).toMatch(/pediu acesso ao app/);
    expect(titulos(d)).not.toContain('Só pra Bia');
  });

  it('marcar como lido zera o contador; limpar esconde só para quem limpou', async () => {
    await preparar();
    await dono(`select public.push_enviar_manual('A', 'primeiro') as r`);
    await db.query(`update public.push_avisos set criado_em = criado_em - interval '1 minute'`);
    await sub('select public.avisos_marcar_lidos() as r');
    let c = await caixa(sub);
    expect(c.nao_lidos).toBe(0);
    expect(c.itens.every((x) => !x.novo)).toBe(true);
    await dono(`select public.push_enviar_manual('B', 'segundo') as r`);
    c = await caixa(sub);
    expect(c.nao_lidos).toBe(1);
    expect(c.itens[0]).toMatchObject({ titulo: 'B', novo: true });
    await sub('select public.avisos_limpar() as r');
    expect(await caixa(sub)).toEqual({ itens: [], nao_lidos: 0 });
    expect(titulos(await caixa(outro))).toContain('B');
  });

  it('só os últimos 7 dias; aviso de teste não entra', async () => {
    await preparar();
    await sub('select public.push_testar() as r');
    await dono(`select public.push_enviar_manual('Velho', 'antigo') as r`);
    await db.query(`update public.push_avisos set criado_em = now() - interval '8 days' where titulo = 'Velho'`);
    const t = titulos(await caixa(sub));
    expect(t).not.toContain('Velho');
    expect(t).not.toContain('Avisos ligados');
  });

  it('sem login não acessa', async () => {
    await expect(caixa(anon)).rejects.toThrow(/permission denied|acesso_negado/);
    await expect(anon('select public.avisos_limpar() as r')).rejects.toThrow(/permission denied|acesso_negado/);
  });
});
