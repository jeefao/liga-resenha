import { beforeEach, describe, expect, it } from 'vitest';
import { criarBanco, OUTRO, SUB } from './ambiente.js';

let db, como, admin;
beforeEach(async () => ({ db, como, admin } = await criarBanco()));

const dono = (sql, p = []) => admin(() => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const sub = (sql, p = []) => como('authenticated', SUB, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const outro = (sql, p = []) => como('authenticated', OUTRO, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const anon = (sql, p = []) => como('anon', null, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const CHAVE = 'B'.repeat(87), AUTH = 'a'.repeat(22);
const manuais = async () => (await db.query(`select titulo, texto, destinos from public.push_avisos where tipo = 'manual' order by id`)).rows;

// Bia (SUB) aprovada e com avisos ligados; Caio (OUTRO) aprovado sem avisos
async function preparar() {
  for (const [f, uid, nome] of [[sub, SUB, 'Bia Teste'], [outro, OUTRO, 'Caio Teste']]) {
    const a = (await dono(`select public.salvar_atleta(null, null, $1) as r`, [nome])).id;
    await f(`select public.solicitar_acesso($1) as r`, [nome]);
    await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [uid, a]);
  }
  await sub(`select public.push_registrar('https://push.exemplo/bia', $1, $2) as r`, [CHAVE, AUTH]);
  await db.query(`delete from public.push_avisos`);
}

describe('notificações escritas pelo dono', () => {
  it('lista as contas aprovadas, quem tem avisos primeiro', async () => {
    await preparar();
    expect(await dono('select public.push_destinatarios() as r')).toEqual([
      { user_id: SUB, nome: 'Bia Teste', com_aviso: true, inscrito: false },
      { user_id: OUTRO, nome: 'Caio Teste', com_aviso: false, inscrito: false },
    ]);
  });

  it('para todos: todas as contas aprovadas (no celular só quem tem avisos ligados)', async () => {
    await preparar();
    expect(await dono(`select public.push_enviar_manual('Treino', 'Treino   amanhã às 19h') as r`)).toEqual({ enviados: 2, no_celular: 1 });
    expect((await manuais()).map((m) => ({ ...m, destinos: [...m.destinos].sort() }))).toEqual([{ titulo: 'Treino', texto: 'Treino amanhã às 19h', destinos: [SUB, OUTRO].sort() }]);
  });

  it('para escolhidos: quem não tem avisos recebe só no app; sem título usa "Liga Resenha"', async () => {
    await preparar();
    expect(await dono(`select public.push_enviar_manual(null, 'Só pra você', $1) as r`, [[SUB]])).toEqual({ enviados: 1, no_celular: 1 });
    expect(await dono(`select public.push_enviar_manual('', 'Oi', $1) as r`, [[OUTRO]])).toEqual({ enviados: 1, no_celular: 0 });
    expect((await manuais()).map((m) => m.titulo)).toEqual(['Liga Resenha', 'Liga Resenha']);
  });

  it('texto vazio ou longo é recusado; limite de 10 por hora', async () => {
    await preparar();
    await expect(dono(`select public.push_enviar_manual('T', '   ') as r`)).rejects.toThrow(/texto_vazio/);
    await expect(dono(`select public.push_enviar_manual('T', $1) as r`, ['x'.repeat(301)])).rejects.toThrow(/texto_longo/);
    await expect(dono(`select public.push_enviar_manual($1, 'ok') as r`, ['t'.repeat(61)])).rejects.toThrow(/titulo_longo/);
    for (let i = 0; i < 10; i++) await dono(`select public.push_enviar_manual('T', 'msg') as r`);
    await expect(dono(`select public.push_enviar_manual('T', 'msg') as r`)).rejects.toThrow(/muitas_mensagens/);
  });

  it('só o dono usa', async () => {
    await preparar();
    await dono(`select public.definir_admin($1, true, array['ligas', 'financeiro_lancar']) as r`, [OUTRO]);
    for (const f of [sub, outro]) {
      await expect(f(`select public.push_enviar_manual('T', 'x') as r`)).rejects.toThrow(/sem_permissao|acesso_negado/);
      await expect(f('select public.push_destinatarios() as r')).rejects.toThrow(/sem_permissao|acesso_negado/);
    }
    await expect(anon(`select public.push_enviar_manual('T', 'x') as r`)).rejects.toThrow(/permission denied/);
  });
});
