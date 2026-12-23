// Lista de presença na aba Grupos (7.32.0): marcar quem chegou, grupo pronto, aviso em Jogos, trocas e permissões.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8863;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-pre-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// 42 membros (m0..m41), dois convidados (cv: nunca chega na semi; cs: chega na semi na 1ª etapa), m5 lesionado.
// 2026 encerrada: ordem m0..m41. 2027: "0ª Temporada" encerrada só com m0 e m1; 1ª Temporada em andamento com 3 etapas finalizadas.
const PREPARA = () => {
  const agora = new Date().toISOString();
  for (let i = 0; i < 42; i++) __db.atletas['m' + i] = { id: 'm' + i, nome: 'Membro ' + String(i).padStart(2, '0'), apelido: null, situacao: 'membro', observacoes: null, versao: 1, atualizado_em: agora };
  Object.assign(__db.atletas.m5, { lesionado: true, observacoes: 'joelho volta em marco' });
  __db.atletas.cv = { id: 'cv', nome: 'Caio Convidado', apelido: null, situacao: 'convidado', observacoes: null, versao: 1, atualizado_em: agora };
  __db.atletas.cs = { id: 'cs', nome: 'Semi Convidado', apelido: null, situacao: 'convidado', observacoes: null, versao: 1, atualizado_em: agora };
  const lin = (ids) => ids.map((id, k) => ({ pos: k + 1, nome: __db.atletas[id].nome, atleta_id: id, pontos: 200 - k, bruto: 200 - k, games: 50, saldo: 1, vitorias: 2, rod: [[200 - k, 20, 1, 2]], desc: [] }));
  const base = { regras: { etapas: 10 }, dados: {}, publica: false, versao: 1, atualizado_em: agora, criado_em: agora };
  __db.temporadas.e26 = { ...base, id: 'e26', nome: '3ª Temporada 2026', inicio: '2026-03-01', status: 'encerrada', classificacao: { origem: 'planilha', rodadas: 1, linhas: lin(Array.from({ length: 42 }, (_, i) => 'm' + i)) } };
  __db.temporadas.e27 = { ...base, id: 'e27', nome: '0ª Temporada 2027', inicio: '2027-01-01', status: 'encerrada', classificacao: { origem: 'planilha', rodadas: 1, linhas: lin(['m0', 'm1']) } };
  __db.temporadas.t27 = { ...base, id: 't27', nome: '1ª Temporada 2027', inicio: '2027-01-10', status: 'andamento' };
  const etapa = (n, data, conv0) => {
    const ids = Array.from({ length: 16 }, (_, i) => 'm' + i); ids[3] = 'cv'; if (conv0) ids[0] = 'cs';
    const scores = {}; for (let g = 0; g < 4; g++) { scores[g + '-0'] = [6, 0]; scores[g + '-1'] = [6, 2]; scores[g + '-2'] = [6, 4]; }
    const dados = { names: ids.map((id) => __db.atletas[id].nome), ids, scores,
      breaks: { 'r0:0,4,8,12': [0, 4, 8], 'r1:1,5,9,13': [1, 5, 9], 'r2:2,6,10,14': [2, 6, 10], 'r3:3,7,11,15': [3, 7, 11] },
      finals: { q1: [6, 1], q2: [2, 6], q3: [6, 3], q4: [6, 2], s1: [6, 4], s2: [3, 6], f: [7, 5], t: [6, 2] }, drawn: true, status: 'ended' };
    __db.ligas['et' + n] = { id: 'et' + n, nome: 'Etapa ' + n, data, status: 'finalizada', etapa: null, temporada_id: 't27', etapa_numero: n, participantes: 16, versao: 1, atualizado_em: agora, criado_em: agora, excluida_em: null, dados };
  };
  etapa(1, '2027-01-12', true); etapa(2, '2027-01-19', false); etapa(3, '2027-01-26', false);
};
try {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 });
  const erros = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => d.accept());
  await page.evaluateOnNewDocument(MOCK);
  await page.evaluateOnNewDocument(() => { window.__anoHoje = 2027; });
  const ev = (f, ...a) => page.evaluate(f, ...a);
  await page.goto(`http://127.0.0.1:${PORTA}/index.html`); await espera(400);
  await ev(PREPARA);
  await ev(() => {
    const ids = Array.from({ length: 16 }, (_, i) => 'm' + (i + 10));
    __db.ligas.et4 = { ...__db.ligas.et3, id: 'et4', nome: 'Etapa 4', data: '2027-02-02', etapa_numero: 4, status: 'andamento', etapa: 'grupos', dados: { names: ids.map((x) => __db.atletas[x].nome), ids, scores: {}, finals: {}, breaks: {}, drawn: true, status: 'drawn' } };
    return Promise.all([carregarLista(), carregarTemporadas()]); }); await espera(400);
  await ev(() => abrirLiga('et4')); await espera(700);
  await ev(() => { tab = 'Jogos'; escolherSel('g', 'todos'); }); await espera(200);
  check('Jogos: sem ninguém marcado, nenhum aviso de presença', !(await ev(() => document.getElementById('main').innerText)).includes('Falta chegar'));
  await ev(() => { tab = 'Grupos'; render(); }); await espera(200);
  const txt = () => ev(() => document.getElementById('main').innerText);
  check('Grupos: começa com 0 de 16 e nenhum grupo pronto', (await txt()).includes('0 de 16 presentes') && (await txt()).includes('Nenhum grupo pronto'));
  const toca = async (n) => { await ev((n) => [...document.querySelectorAll('.pres')].find((x) => x.innerText.includes(n)).click(), n); await espera(150); };
  await ev(() => window.scrollTo(0, 500)); const y0 = await ev(() => scrollY);
  for (const n of ['Membro 10', 'Membro 11', 'Membro 12']) await toca(n);
  check('a tela não pula ao marcar', Math.abs((await ev(() => scrollY)) - y0) < 5, y0 + ' → ' + await ev(() => scrollY));
  check('3 de 4: grupo ainda não pronto', (await txt()).includes('3 de 16 presentes') && (await txt()).includes('3 de 4') && !(await txt()).includes('Ir para os jogos do Grupo A'));
  await toca('Membro 13'); await toca('Membro 14');
  check('4 de 4: Grupo A pronto, com botão para os jogos', (await txt()).includes('Prontos: A') && (await txt()).includes('Todos presentes') && (await txt()).includes('Ir para os jogos do Grupo A'));
  await espera(500);
  check('gravado no servidor', await ev(() => (__db.ligas.et4.dados.presentes || []).join() === 'm10,m11,m12,m13,m14'), await ev(() => JSON.stringify(__db.ligas.et4.dados.presentes)));
  await page.screenshot({ path: SAIDA + '/presenca-grupos.png', fullPage: true });
  await ev(() => { tab = 'Jogos'; GSEL = 'todos'; render(); }); await espera(200);
  check('Jogos: Grupo A completo; Grupo B diz quem falta', (await txt()).includes('Todos presentes') && (await txt()).includes('Falta chegar: Membro 15, Membro 16, Membro 17'));
  check('Jogos: aviso cabe na tela do celular', await ev(() => document.documentElement.scrollWidth <= innerWidth), await ev(() => document.documentElement.scrollWidth + '>' + innerWidth));
  await page.screenshot({ path: SAIDA + '/presenca-jogos.png', fullPage: true });
  await ev(() => { S.gsubs = [{ pos: 0, jogo: 0, entra: 16, atleta: { id: 'm30', nome: 'Membro 30' }, motivo: 'lesão', em: '' }]; persist(); tab = 'Grupos'; render(); }); await espera(300);
  check('troca de atleta: o substituto precisa ser marcado', (await txt()).includes('Nenhum grupo pronto') && await ev(() => faltamNoGrupo(0).join() === '16'));
  await toca('Membro 30'); await toca('Membro 14');
  check('substituto chegou: pronto de novo; tocar outra vez desmarca', (await txt()).includes('Prontos: A') && await ev(() => !S.presentes.includes('m14')));
  await espera(500); await ev(() => abrirLiga('et4', { ignorarCache: true })); await espera(600);
  check('reabrir a liga mantém a presença', await ev(() => grupoPronto(0) && !grupoPronto(1)));
  await ev(() => { meuAcesso = { ...meuAcesso, admin: true, dono: false, permissoes: ['placares'] }; tab = 'Grupos'; GSEL = 'todos'; render(); }); await espera(200);
  check('ajudante só de placares pode marcar presença', await ev(() => document.querySelectorAll('.pres').length === 16 && permitido('placares') && !permitido('ligas')), await ev(() => JSON.stringify([view, tab, GSEL, document.querySelectorAll('.pres').length, S.status, meuAcesso, permitido('placares'), document.getElementById('main').innerText.slice(0, 300)])));
  await toca('Membro 20'); await espera(500);
  check('presença do ajudante chega ao servidor', await ev(() => __db.ligas.et4.dados.presentes.includes('m20')));
  await ev(() => abrirConsulta()); await espera(600); await ev(() => abrirEtapaPublica('et4')); await espera(500); await ev(() => { tab = 'Grupos'; GSEL = 'todos'; render(); }); await espera(200);
  check('consulta: atletas não veem a lista de presença', await ev(() => !document.querySelector('.pres') && document.getElementById('main').innerText.includes('Grupo A') && !/presentes/i.test(document.getElementById('main').innerText)));
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
