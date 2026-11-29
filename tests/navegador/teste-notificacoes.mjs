// Notificações escritas pelo dono: para todos, para escolhidos; só o dono vê o botão.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8812;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-nt-')) });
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
  await page.evaluateOnNewDocument(MOCK);
  const ev = (f, ...a) => page.evaluate(f, ...a);
  const main = () => ev(() => document.getElementById('main').innerText);
  const clica = (t) => ev((t) => [...document.querySelectorAll('#main button')].find((b) => b.innerText.includes(t)).click(), t);
  await page.goto(URL0); await espera(500); await ev(PREPARA);
  check('dono vê o botão Notificações no painel', (await main()).includes('Notificações'));
  await clica('Notificações'); await espera(400);
  let t = await main();
  check('abre a área com Todos (2) e quem não recebe', (await ev(() => view)) === 'notificacoes' && t.includes('Todos (2)') && t.includes('1 conta(s) ainda não ativaram os avisos'), t.slice(0, 600));
  await page.type('#nt-titulo', 'Etapa sábado'); await page.type('#nt-texto', 'Chegar às 8h, por favor.');
  check('contador de letras', (await ev(() => document.getElementById('nt-conta').textContent)) === '24/300');
  await clica('Enviar para 2'); await espera(400);
  check('para todos: envia aos 2 com avisos e confirma', JSON.stringify(await ev(() => __db.manuais)) === JSON.stringify([{ titulo: 'Etapa sábado', texto: 'Chegar às 8h, por favor.', destinos: ['ua', 'ub'] }]) && (await main()).includes('Notificação enviada para 2 atleta(s).'), JSON.stringify(await ev(() => __db.manuais)));
  check('depois de enviar, limpa a mensagem', (await ev(() => document.getElementById('nt-texto').value)) === '');
  await clica('Escolher atletas'); await espera(200);
  check('lista todos; quem não ativou fica travado', (await ev(() => [...document.querySelectorAll('.notif-item')].map((x) => x.innerText.trim()).join(','))) === 'Ana Lima,Bia Souza,Caio Rocha (não ativou os avisos)' && (await ev(() => document.querySelectorAll('.notif-item input:disabled').length)) === 1);
  await page.type('#nt-busca', 'bia'); await espera(200);
  check('busca filtra a lista', (await ev(() => [...document.querySelectorAll('.notif-item')].map((x) => x.innerText.trim()).join(','))) === 'Bia Souza');
  await ev(() => document.querySelector('.notif-item input').click()); await espera(200);
  await page.type('#nt-texto', 'Só pra você');
  await page.screenshot({ path: SAIDA + '/notificacoes.png', fullPage: true });
  await clica('Enviar para 1'); await espera(400);
  check('para um atleta: envia só para ele, título padrão', JSON.stringify(await ev(() => __db.manuais[1])) === JSON.stringify({ titulo: 'Liga Resenha', texto: 'Só pra você', destinos: ['ub'] }), JSON.stringify(await ev(() => __db.manuais)));
  // ninguém ativou: lista mostra todos e explica
  await ev(() => { __db.push = {}; NOTIF.escolhidos.clear(); NOTIF.todos = true; NOTIF.busca = ''; carregarDestinatarios(); }); await espera(300);
  t = await main();
  check('ninguém ativou: Todos (0) e explica como ativar', t.includes('Todos (0)') && t.includes('Ninguém ativou os avisos ainda (3 conta(s) aprovada(s))'), t.slice(0, 900));
  await clica('Escolher atletas'); await espera(200);
  check('ninguém ativou: ainda assim lista as 3 contas', (await ev(() => document.querySelectorAll('.notif-item').length)) === 3);
  check('sem erros de script', !erros.length, erros.join(' | '));
  await ev(() => { meuAcesso = { ...meuAcesso, dono: false, permissoes: ['ligas'] }; view = 'inicio'; render(); }); await espera(200);
  check('administrador que não é dono não vê Notificações', !(await ev(() => [...document.querySelectorAll('#main button')].some((b) => b.innerText === 'Notificações'))));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
