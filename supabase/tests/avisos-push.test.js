import { beforeEach, describe, expect, it } from 'vitest';
import { criarBanco, OUTRO, SUB } from './ambiente.js';

let db, como, admin;
beforeEach(async () => ({ db, como, admin } = await criarBanco()));

const dono = (sql, p = []) => admin(() => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const sub = (sql, p = []) => como('authenticated', SUB, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const outro = (sql, p = []) => como('authenticated', OUTRO, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const anon = (sql, p = []) => como('anon', null, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const servico = (sql, p = []) => como('service_role', null, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);

const EP = 'https://push.exemplo/celular-do-dono';
const CHAVE = 'B'.repeat(87), AUTH = 'a'.repeat(22);
const registrar = (ep = EP) => dono(`select public.push_registrar($1, $2, $3, 'iPhone') as r`, [ep, CHAVE, AUTH]);
const avisos = async () => (await db.query('select tipo, nome, enviado_em from public.push_avisos order by id')).rows;

async function vault() {
  await db.exec(`create schema vault; create table vault.decrypted_secrets (name text, decrypted_secret text);
    insert into vault.decrypted_secrets values ('push_vapid_publica', 'PUB'), ('push_vapid_privada', 'PRIV');`);
}

describe('avisos no celular do dono', () => {
  it('só o dono liga os avisos; inscrição inválida é recusada', async () => {
    expect(await registrar()).toEqual({ ok: true });
    await expect(outro(`select public.push_registrar($1, $2, $3) as r`, [EP + "2", CHAVE, AUTH])).rejects.toThrow(/sem_permissao|acesso_negado/);
    await expect(anon(`select public.push_registrar($1, $2, $3) as r`, [EP + '3', CHAVE, AUTH])).rejects.toThrow(/permission denied|sem_permissao/);
    await expect(dono(`select public.push_registrar('http://inseguro', $1, $2) as r`, [CHAVE, AUTH])).rejects.toThrow(/inscricao_invalida/);
    expect((await db.query('select count(*)::int as n from public.push_inscricoes')).rows[0].n).toBe(1);
  });

  it('pedido de acesso e de senha nova viram aviso, com o nome da pessoa', async () => {
    await registrar();
    await sub(`select public.solicitar_acesso('Bia Teste') as r`);
    await anon(`select public.pedir_nova_senha('sub@teste.local', 'nova123') as r`);
    expect((await avisos()).map((a) => [a.tipo, a.nome])).toEqual([['acesso', 'Bia Teste'], ['senha', 'Bia Teste']]);
  });

  it('o mesmo pedido repetido em seguida não gera outro aviso', async () => {
    await sub(`select public.solicitar_acesso('Bia Teste') as r`);
    await anon(`select public.pedir_nova_senha('sub@teste.local', 'nova123') as r`);
    await anon(`select public.pedir_nova_senha('sub@teste.local', 'outra123') as r`);
    expect((await avisos()).map((a) => a.tipo)).toEqual(['acesso', 'senha']);
  });

  it('aprovar gera aviso só para o atleta; mudar o atleta ligado não gera outro', async () => {
    await sub(`select public.solicitar_acesso('Bia Teste') as r`);
    const a = (await dono(`select public.salvar_atleta(null, null, 'Bia Teste') as r`)).id;
    await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [SUB, a]);
    await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [SUB, a]);
    expect((await avisos()).map((x) => x.tipo)).toEqual(['acesso', 'aprovado']);
  });

  it('a função de envio recebe avisos, celulares do dono e chaves; e só uma vez', async () => {
    await vault();
    await registrar();
    await sub(`select public.solicitar_acesso('Bia Teste') as r`);
    const r = await servico('select public.push_pendentes() as r');
    expect(r.avisos.map((a) => a.tipo)).toEqual(['acesso']);
    expect(r).toMatchObject({ publica: 'PUB', privada: 'PRIV' });
    expect(r.inscricoes).toEqual([expect.objectContaining({ endpoint: EP, p256dh: CHAVE, auth: AUTH })]);
    expect(await servico('select public.push_pendentes() as r')).toEqual({ avisos: [] });
    await servico('select public.push_descartar($1) as r', [[EP]]);
    expect((await db.query('select count(*)::int as n from public.push_inscricoes')).rows[0].n).toBe(0);
  });

  it('ninguém além da função de envio lê os avisos ou as chaves', async () => {
    for (const f of [dono, sub, anon]) {
      await expect(f('select public.push_pendentes() as r')).rejects.toThrow(/permission denied/);
      await expect(f(`select public.push_descartar(array['x']) as r`)).rejects.toThrow(/permission denied/);
      await expect(f('select count(*) as r from public.push_inscricoes')).rejects.toThrow(/permission denied/);
    }
  });

  it('teste: só com celular ligado; desligar apaga a inscrição', async () => {
    await expect(dono('select public.push_testar() as r')).rejects.toThrow(/sem_aparelho/);
    await registrar();
    await dono('select public.push_testar() as r');
    await dono('select public.push_testar() as r');
    expect((await avisos()).map((a) => a.tipo)).toEqual(['teste', 'teste']);
    await dono('select public.push_remover($1) as r', [EP]);
    expect((await db.query('select count(*)::int as n from public.push_inscricoes')).rows[0].n).toBe(0);
  });
});

describe('editar o nome de uma conta', () => {
  it('o dono corrige o nome; espaços extras somem; ninguém mais pode', async () => {
    await sub(`select public.solicitar_acesso('bia') as r`);
    expect(await dono(`select public.renomear_acesso($1, '  Bia   Souza ') as r`, [SUB])).toEqual({ ok: true, nome: 'Bia Souza' });
    expect((await dono('select public.listar_acessos() as r'))[0].nome_informado).toBe('Bia Souza');
    await expect(dono(`select public.renomear_acesso($1, '   ') as r`, [SUB])).rejects.toThrow(/nome_invalido/);
    await expect(dono(`select public.renomear_acesso($1, 'X') as r`, [OUTRO])).rejects.toThrow(/acesso_nao_encontrado/);
    await expect(sub(`select public.renomear_acesso($1, 'Hacker') as r`, [SUB])).rejects.toThrow(/sem_permissao|acesso_negado/);
    await expect(anon(`select public.renomear_acesso($1, 'Hacker') as r`, [SUB])).rejects.toThrow(/permission denied/);
    expect((await avisos()).length).toBe(1); // renomear não gera aviso
  });
});
