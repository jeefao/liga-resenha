import { beforeEach, describe, expect, it } from 'vitest';
import { criarBanco, OUTRO, SUB } from './ambiente.js';

let db, como, admin;
beforeEach(async () => ({ db, como, admin } = await criarBanco()));

const dono = (sql, p = []) => admin(() => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const sub = (sql, p = []) => como('authenticated', SUB, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const outro = (sql, p = []) => como('authenticated', OUTRO, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);
const anon = (sql, p = []) => como('anon', null, () => db.query(sql, p)).then((x) => x.rows[0] && x.rows[0].r);

const PDF = Buffer.from('%PDF-1.4\n%teste\n').toString('base64');

async function temporada(status = 'andamento') {
  const t = crypto.randomUUID();
  await dono(`select public.criar_temporada($1, 'Temporada Reg', '2027-01-01', '{}'::jsonb) as r`, [t]);
  if (status !== 'andamento') await dono(`select public.salvar_temporada($1, (select versao from public.temporadas where id = $1), p_status => $2) as r`, [t, status]);
  return t;
}
async function aprovarSub() {
  const a = (await dono(`select public.salvar_atleta(null, null, 'Bia Teste') as r`)).id;
  await sub(`select public.solicitar_acesso('Bia Teste') as r`);
  await dono(`select public.definir_acesso($1, 'aprovado', $2) as r`, [SUB, a]);
}

describe('regulamento da temporada', () => {
  it('dono salva texto e PDF; atleta aprovado vê; PDF só quando pede', async () => {
    const t = await temporada();
    await dono(`select public.salvar_regulamento($1, $2) as r`, [t, '## Inscrição\nValor da etapa']);
    const r = await dono(`select public.salvar_regulamento($1, null, $2, 'reg.pdf') as r`, [t, PDF]);
    expect(r).toMatchObject({ texto: '## Inscrição\nValor da etapa', tem_pdf: true, pdf_nome: 'reg.pdf' });
    await aprovarSub();
    const v = await sub(`select public.obter_regulamento($1) as r`, [t]);
    expect(v).toMatchObject({ texto: '## Inscrição\nValor da etapa', tem_pdf: true, pdf: null });
    const c = await sub(`select public.obter_regulamento($1, true) as r`, [t]);
    expect(c.pdf.replace(/\s/g, '')).toBe(PDF);
  });

  it('apagar texto e PDF remove o regulamento', async () => {
    const t = await temporada();
    await dono(`select public.salvar_regulamento($1, 'x', $2) as r`, [t, PDF]);
    await dono(`select public.salvar_regulamento($1, '', '') as r`, [t]);
    expect(await dono(`select public.obter_regulamento($1) as r`, [t])).toBeNull();
    expect((await db.query(`select count(*)::int as r from public.regulamentos`)).rows[0].r).toBe(0);
  });

  it('recusa arquivo que não é PDF', async () => {
    const t = await temporada();
    await expect(dono(`select public.salvar_regulamento($1, null, $2) as r`, [t, Buffer.from('oi').toString('base64')]))
      .rejects.toThrow(/pdf_invalido/);
  });

  it('sem permissão de temporadas não salva; sem acesso não vê', async () => {
    const t = await temporada();
    await dono(`select public.salvar_regulamento($1, 'texto') as r`, [t]);
    await aprovarSub();
    await dono('select public.definir_admin($1, true, $2) as r', [SUB, ['ligas']]);
    await expect(sub(`select public.salvar_regulamento($1, 'outro') as r`, [t])).rejects.toThrow(/sem_permissao/);
    await expect(outro(`select public.obter_regulamento($1) as r`, [t])).rejects.toThrow(/acesso_negado|permission/);
    await expect(anon(`select public.obter_regulamento($1) as r`, [t])).rejects.toThrow(/permission|acesso_negado/);
    await expect(sub(`select * from public.regulamentos`)).rejects.toThrow(/permission/);
  });

  it('temporada arquivada: atleta não vê, administrador vê', async () => {
    const t = await temporada('arquivada');
    await dono(`select public.salvar_regulamento($1, 'texto') as r`, [t]);
    await aprovarSub();
    expect(await sub(`select public.obter_regulamento($1) as r`, [t])).toBeNull();
    expect((await dono(`select public.obter_regulamento($1) as r`, [t])).texto).toBe('texto');
  });

  it('excluir a temporada apaga o regulamento', async () => {
    const t = await temporada('arquivada');
    await dono(`select public.salvar_regulamento($1, 'texto') as r`, [t]);
    await dono(`select public.excluir_temporada($1) as r`, [t]);
    expect((await db.query(`select count(*)::int as r from public.regulamentos`)).rows[0].r).toBe(0);
  });
});

describe('exportar dados (backup)', () => {
  it('dono exporta ligas, temporadas, atletas e finanças, sem e-mails nem senhas', async () => {
    const t = await temporada();
    await dono(`select public.salvar_regulamento($1, 'texto') as r`, [t]);
    await aprovarSub();
    const r = await dono(`select public.exportar_dados() as r`);
    expect(r.formato).toBe('liga-resenha-v6-backup');
    expect(r.temporadas.map((x) => x.id)).toContain(t);
    expect(r.atletas.map((x) => x.nome)).toContain('Bia Teste');
    expect(r.regulamentos[0].texto).toBe('texto');
    for (const k of ['ligas', 'fin_lancamentos', 'fin_rodadas', 'fin_inscricoes', 'fin_premios']) expect(Array.isArray(r[k])).toBe(true);
    expect(r).not.toHaveProperty('acessos');
    expect(r).not.toHaveProperty('pedidos_senha');
  });

  it('administrador que não é o dono e atleta não exportam', async () => {
    await aprovarSub();
    await dono('select public.definir_admin($1, true, $2) as r', [SUB, ['ligas', 'temporadas', 'financeiro_ver']]);
    await expect(sub(`select public.exportar_dados() as r`)).rejects.toThrow(/acesso_negado/);
    await expect(outro(`select public.exportar_dados() as r`)).rejects.toThrow(/acesso_negado/);
    await expect(anon(`select public.exportar_dados() as r`)).rejects.toThrow(/permission/);
  });
});
