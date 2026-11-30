import { beforeEach, describe, expect, it } from 'vitest';
import { criarBanco, SUB } from './ambiente.js';

let db, como, admin;
beforeEach(async () => ({ db, como, admin } = await criarBanco()));

const dono = (sql, p = []) => admin(() => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const sub = (sql, p = []) => como('authenticated', SUB, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const marcar = (id, ch, st) => dono('select public.fin_marcar_inscricao($1, $2, $3) as r', [id, ch, st]);
const hora = (id, ch) => db.query(`select pago_hora::text as r from public.fin_inscricoes where liga_id = $1 and chave = $2`, [id, ch]).then((x) => x.rows[0].r);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function preparar() {
  const a = (await dono(`select public.salvar_atleta(null, null, 'Bia Teste') as r`)).id;
  await sub(`select public.solicitar_acesso('Bia Teste') as r`);
  await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [SUB, a]);
  const id = crypto.randomUUID();
  const dados = { names: ['Bia Teste', 'Caio Nome', 'Ana Nome', ...Array(13).fill('')], ids: [a, ...Array(15).fill(null)], scores: {}, finals: {}, breaks: {},
    suplentes: [{ nome: 'Dani Sup', id: null }, { nome: 'Edu Sup', id: null }] };
  await dono(`select public.criar_liga($1, 'Relâmpago Teste', '2026-12-05', $2) as r`, [id, JSON.stringify(dados)]);
  await dono('select public.fin_cobrar_rodada($1, true) as r', [id]);
  return { a, id };
}

describe('suplentes e hora do pagamento', () => {
  it('suplente pode ser marcado pago e aparece na situação', async () => {
    const { id } = await preparar();
    await marcar(id, 'nome:edu sup', 'pago');
    const r = await sub('select public.situacao_pagamentos($1) as r', [id]);
    expect(r.suplentes.map((s) => [s.posicao, s.chave, s.nome, s.status])).toEqual([[1, 'nome:dani sup', 'Dani Sup', 'pendente'], [2, 'nome:edu sup', 'Edu Sup', 'pago']]);
  });

  it('grava a hora completa e numera a ordem de pagamento; trocar pago/isento não muda a hora', async () => {
    const { a, id } = await preparar();
    await marcar(id, 'nome:ana nome', 'pago'); await espera(20);
    await marcar(id, 'nome:edu sup', 'isento'); await espera(20);
    await marcar(id, a, 'pago');
    const h1 = await hora(id, 'nome:ana nome');
    expect(h1).toMatch(/\d{2}:\d{2}:\d{2}/);
    await marcar(id, 'nome:ana nome', 'isento');
    expect(await hora(id, 'nome:ana nome')).toBe(h1);
    const r = await dono('select public.situacao_pagamentos($1) as r', [id]);
    const ordem = Object.fromEntries([...r.inscritos, ...r.suplentes].filter((x) => x.ordem).map((x) => [x.nome, x.ordem]));
    expect(ordem).toEqual({ 'Ana Nome': 1, 'Edu Sup': 2, 'Bia Teste': 3 });
    expect(r.inscritos.find((x) => x.nome === 'Ana Nome').hora).toMatch(/T?\d{2}:\d{2}:\d{2}/);
  });

  it('atleta vê a ordem mas não a hora', async () => {
    const { id } = await preparar();
    await marcar(id, 'nome:ana nome', 'pago');
    const r = await sub('select public.situacao_pagamentos($1) as r', [id]);
    expect(r.inscritos.find((x) => x.nome === 'Ana Nome').ordem).toBe(1);
    expect(JSON.stringify(r)).not.toMatch(/hora/);
  });

  it('voltar para falta pagamento apaga a hora; marcar de novo vai para o fim da fila', async () => {
    const { a, id } = await preparar();
    await marcar(id, 'nome:ana nome', 'pago'); await espera(20);
    await marcar(id, a, 'pago'); await espera(20);
    await marcar(id, 'nome:ana nome', 'pendente');
    await marcar(id, 'nome:ana nome', 'pago');
    const r = await dono('select public.situacao_pagamentos($1) as r', [id]);
    expect(r.inscritos.filter((x) => x.ordem).sort((x, y) => x.ordem - y.ordem).map((x) => x.nome)).toEqual(['Bia Teste', 'Ana Nome']);
  });
});
