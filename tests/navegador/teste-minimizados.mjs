// Blocos que começam fechados: backup (no fim do início), lista de atletas, contas de usuários e relâmpagos encerradas na consulta.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8841;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-mn-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const URL0 = `http://127.0.0.1:${PORTA}/index.html`;
const PREPARA = () => {
  const agora = new Date().toISOString();
  [['ua', 'Ana Lima', true], ['ub', 'Bia Souza', true], ['uc', 'Caio Rocha', false]].forEach(([u, n, aviso]) => {
    __db.acessos[u] = { user_id: u, email: u + '@teste', nome_informado: n, atleta_id: null, status: 'aprovado', criado_em: agora };
    if (aviso) (__db.push = __db.push || {})['https://push.exemplo/' + u] = { user_id: u, p256dh: 'x', auth: 'y' };
  });
  __db.acessos.ud = { user_id: 'ud', email: 'ud@teste', nome_informado: 'Dudu Espera', atleta_id: null, status: 'pendente', criado_em: agora };
};
try {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 });
  const erros = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => d.accept());
  await page.evaluateOnNewDocument(() => { window.__listasFechadas = true; });
  await page.evaluateOnNewDocument(MOCK);
  const ev = (f, ...a) => page.evaluate(f, ...a);
  await page.goto(URL0); await espera(500); await ev(PREPARA); await ev(() => { carregarLista(); voltarInicio(); }); await espera(500);
  check('início: Backups é o último bloco e começa fechado', await ev(() => { const s = [...document.querySelectorAll('#main > section, #main section')].filter((x) => !x.closest('details') || x.querySelector(':scope > details')); const ult = s.at(-1); const d = ult && ult.querySelector('details'); return !!d && !d.open && d.querySelector('summary').innerText.startsWith('Backups'); }));
  await ev(() => abrirAtletas()); await espera(300);
  check('Atletas: lista começa fechada, com o total', await ev(() => { const d = [...document.querySelectorAll('details')].find((x) => x.querySelector('summary').innerText.startsWith('Lista de atletas')); return !!d && !d.open; }));
  await ev(() => abrirUsuarios()); await espera(400);
  check('Usuários: Contas fechada; explicação e avisos no fim', await ev(() => { const s = [...document.querySelectorAll('#main section')]; const d = [...document.querySelectorAll('details')].find((x) => x.querySelector('summary').innerText.startsWith('Contas')); const iA = s.findIndex((x) => x.innerText.includes('Aguardando aprovação')), iS = s.findIndex((x) => x.innerText.includes('Sobre as contas')); return !!d && !d.open && iA >= 0 && iS > iA && s[1].innerText.includes('Aguardando aprovação'); }));
  // consulta: relâmpagos encerradas fechadas
  await ev(() => { PUB.relampagos = [{ id: 'x1', nome: 'Rel Aberta', data: '2027-01-10', status: 'preparacao', participantes: 16, dados: {} }, { id: 'x2', nome: 'Rel Velha', data: '2026-11-10', status: 'finalizada', participantes: 16, dados: {} }]; view = 'publica'; pSec = 'relampagos'; render(); }); await espera(200);
  check('consulta: relâmpagos encerradas em "Encerradas (1)", fechado', await ev(() => { const d = [...document.querySelectorAll('details')].find((x) => x.querySelector('summary').innerText === 'Encerradas (1)'); return !!d && !d.open && d.textContent.includes('Rel Velha') && !document.querySelector('#main').innerText.includes('Rel Velha') && document.querySelector('#main').innerText.includes('Rel Aberta'); }), await ev(() => JSON.stringify([document.querySelector('#main').innerText.slice(0, 700), [...document.querySelectorAll('summary')].map((s) => s.innerText)])));
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
