// Mostrar ou esconder na consulta (7.30.0): nasce escondida, o administrador libera e esconde.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8860;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-vis-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 });
  const erros = [], avisos = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => { avisos.push(d.message()); d.accept(); });
  await page.evaluateOnNewDocument(MOCK);
  const ev = (f, ...a) => page.evaluate(f, ...a);
  const clica = (txt, sel = 'button') => ev((txt, sel) => { const b = [...document.querySelectorAll(sel)].find((x) => x.innerText.trim() === txt); if (!b) throw new Error('sem botão ' + txt); b.click(); }, txt, sel);
  const tem = (t, sel = 'body') => ev((t, sel) => [...document.querySelectorAll(sel)].some((e) => e.innerText.includes(t)), t, sel);
  await page.evaluateOnNewDocument(() => { window.__nasceEscondido = true; });
  await page.goto(`http://127.0.0.1:${PORTA}/index.html`); await espera(500);
  const consulta = () => ev(async () => { const d = (await sb.rpc('consulta_publica')).data; return [d.temporadas.length, d.etapas.length, d.relampagos.length].join(); });

  // temporada
  await ev(() => { view = 'nova-temporada'; render(); }); 
  check('nova temporada: avisa que nasce só para a administração', await tem('Nasce 🔒 só para a administração', '#main'));
  await ev(() => { $('ntNome').value = 'Temporada Teste'; return criarTemporada(); }); await espera(300);
  check('temporada criada: barra "Só administração" e fora da consulta', (await tem('🔒 Só administração', '#lifecycle .barra-vis')) && (await consulta()) === '0,0,0', await consulta());
  // etapa
  await ev(() => abrirNovaEtapa(1)); check('nova etapa: mesmo aviso', await tem('Nasce 🔒', '#modal'));
  await ev(() => criarEtapa(1)); await espera(300);
  check('etapa aberta: barra de visibilidade no topo', (await tem('Os atletas ainda não veem esta etapa', '#lifecycle')) && (await ev(() => L.visivel)) === false);
  await clica('Mostrar na consulta', '#lifecycle button'); await espera(200);
  check('etapa liberada com a temporada escondida: avisa que ainda não aparece', (await tem('Mas a temporada está escondida', '#lifecycle')) && (await consulta()) === '0,0,0');
  // depois de mudar a visibilidade, salvar a liga não dá conflito
  await ev(() => persist([{ tipo: 'x', descricao: 'x' }])); await espera(250);
  check('salvar depois de liberar: sem conflito de versão', (await ev(() => sync.estado)) === 'ok', await ev(() => sync.estado));
  await ev(() => abrirTemporada(L.temporada_id)); await espera(300); await ev(() => { tTab = 'Etapas'; render(); });
  check('Etapas: chip por etapa e aviso da temporada escondida', (await tem('👁 Visível na consulta', '.liga-card')) && (await tem('A temporada está escondida', '#main')));
  await clica('Mostrar na consulta', '#lifecycle button'); await espera(200);
  check('temporada liberada: aparece com a etapa', (await consulta()) === '1,1,0', await consulta());
  await page.screenshot({ path: SAIDA + '/visibilidade-temporada.png' });
  await clica('Esconder', '.liga-card button'); await espera(200);
  check('esconder só a etapa', (await consulta()) === '1,0,0' && (await tem('🔒 Só administração', '.liga-card')));
  await clica('Encerrar temporada'); await espera(300);
  check('encerrar: avisa das etapas escondidas', avisos.some((m) => m.includes('1 etapa(s) escondida(s)')), avisos.join('|'));
  // relâmpago
  await ev(() => voltarInicio()); await espera(300);
  await ev(() => { T = null; view = 'nova'; render(); $('nlNome').value = 'Relâmpago Teste'; $('nlData').value = '2027-01-05'; return criarLiga({ preventDefault() {} }); }); await espera(300);
  await ev(() => voltarInicio()); await espera(500);
  check('Início: relâmpago marcada como só administração', await tem('🔒 Só administração', '.linha-item'));
  await page.screenshot({ path: SAIDA + '/visibilidade-inicio.png' });
  await ev(() => [...document.querySelectorAll('.linha-mais button')].find((b) => b.textContent === 'Mostrar na consulta').click()); await espera(300);
  check('Início: menu ⋯ libera e a marca some', (await consulta()).endsWith(',1') && !(await tem('🔒 Só administração', '.linha-item')), await consulta());
  // cópia antiga guardada no aparelho (sem o campo) vale como visível
  check('cópia antiga sem o campo: tratada como visível', await ev(() => !escondida({ id: 'x' })));
  // administrador sem a permissão não vê os botões
  await ev(() => { meuAcesso = { admin: true, dono: false, permissoes: ['temporadas'] }; render(); });
  check('sem a permissão de ligas, o botão da relâmpago não aparece', await ev(() => ![...document.querySelectorAll('button')].some((b) => /mudarVisLiga/.test(b.getAttribute('onclick') || ''))));
  // falha do servidor: nada muda na tela
  await ev(() => { meuAcesso = { admin: true, dono: true }; const o = sb.rpc; sb.rpc = (n, p) => n === 'definir_visibilidade' ? Promise.resolve({ data: null, error: { message: 'sem_permissao' } }) : o(n, p); return mudarVisLiga(lista.find((x) => !x.temporada_id).id, false); });
  check('servidor recusou: avisa e continua como estava', avisos.at(-1).startsWith('Nada mudou') && await ev(() => lista.find((x) => !x.temporada_id).visivel === true));
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
