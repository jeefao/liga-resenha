// Avisos no celular do dono: ligar, testar, desligar, falha do servidor, bloqueado, iPhone sem instalar,
// abrir Usuários pelo aviso e o service worker mostrando a notificação.
import http from 'node:http';
import vm from 'node:vm';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8810;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-av-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const URL0 = `http://127.0.0.1:${PORTA}/index.html`;

// celular de mentira: permissão de notificação e serviço de push simulados
const CELULAR = (cfg) => {
  let sub = null; window.__push = { cancelados: 0 };
  const fazSub = (ep) => ({ endpoint: ep, toJSON: () => ({ endpoint: ep, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }), unsubscribe: async () => { sub = null; window.__push.cancelados++; return true; } });
  if (cfg.semPush) { delete window.PushManager; return; }
  window.PushManager = window.PushManager || function () {};
  let perm = cfg.perm || 'default';
  window.Notification = { get permission() { return perm; }, requestPermission: async () => (perm = cfg.responde || 'granted') };
  const reg = { pushManager: { getSubscription: async () => sub, subscribe: async (o) => { window.__push.chave = o.applicationServerKey && o.applicationServerKey.length; return (sub = fazSub(cfg.endpoint || 'https://push.exemplo/cel-1')); } } };
  Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve(reg) });
};

try {
  const novaPagina = async (cfg, ua) => {
    const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 });
    if (ua) await page.setUserAgent(ua);
    const erros = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => (d.type() === 'prompt' && page.resposta != null ? d.accept(page.resposta) : d.accept()));
    await page.evaluateOnNewDocument(MOCK); await page.evaluateOnNewDocument(CELULAR, cfg);
    await page.goto(URL0); await espera(400);
    page.erros = erros; return page;
  };
  const sec = (page) => page.evaluate(() => (document.querySelector('.avisos-push') || {}).innerText || '');
  const clicar = (page, txt) => page.evaluate((t) => [...document.querySelectorAll('.avisos-push button')].find((b) => b.innerText.includes(t)).click(), txt);

  // ---- caminho feliz
  let page = await novaPagina({});
  await page.evaluate(() => abrirUsuarios()); await espera(400);
  check('dono vê "Receber avisos neste celular" em Usuários', (await sec(page)).includes('Receber avisos neste celular'), await sec(page));
  await clicar(page, 'Receber avisos'); await espera(500);
  let t = await sec(page);
  check('ligar: grava no servidor e mostra "Avisos ligados"', t.includes('Avisos ligados neste celular') && (await page.evaluate(() => Object.keys(__db.push || {}).join())) === 'https://push.exemplo/cel-1', t);
  check('ligar: usa a chave pública de 65 bytes', (await page.evaluate(() => __push.chave)) === 65);
  await page.screenshot({ path: SAIDA + '/avisos-ligados.png', fullPage: true });
  await clicar(page, 'Enviar aviso de teste'); await espera(400);
  check('teste: pede o envio ao servidor', (await page.evaluate(() => (__db.pushTestes || []).length)) === 1 && (await sec(page)).includes('Aviso de teste enviado'));
  await clicar(page, 'Desligar avisos'); await espera(400);
  check('desligar: apaga no servidor e cancela no celular', (await page.evaluate(() => Object.keys(__db.push || {}).length)) === 0 && (await page.evaluate(() => __push.cancelados)) === 1 && (await sec(page)).includes('Receber avisos'));
  // abrir pelo aviso: app já aberto (mensagem do service worker) e app fechado (#usuarios)
  await page.evaluate(() => { view = 'inicio'; render(); abrirPeloAviso(); }); await espera(300);
  check('tocar no aviso com o app aberto leva a Usuários', (await page.evaluate(() => view)) === 'usuarios');
  check('sem erros de script', !page.erros.length, page.erros.join(' | '));
  await page.goto('about:blank'); await page.goto(URL0 + '#usuarios'); await espera(600);
  check('abrir pelo aviso (#usuarios) leva a Usuários e limpa o endereço', (await page.evaluate(() => view)) === 'usuarios' && !(await page.evaluate(() => location.hash)));
  await page.close();

  // ---- Usuários: permissões de administrador fechadas; editar nome
  page = await novaPagina({});
  await page.evaluate(() => {
    __db.contas['adm2@teste'] = { id: 'u-adm2', email: 'adm2@teste', senha: 'x', admin: true, permissoes: ['placares'] };
    __db.acessos['u-adm2'] = { user_id: 'u-adm2', email: 'adm2@teste', nome_informado: 'Ajudante', atleta_id: null, status: 'aprovado', criado_em: new Date().toISOString() };
    abrirUsuarios();
  }); await espera(500);
  await page.evaluate(() => { EDIT_ABERTOS.add('u-adm2'); render(); });
  const abertos = () => page.evaluate(() => [...document.querySelectorAll('.liga-card details')].filter((d) => d.open).length);
  check('Usuários: permissões de administrador começam fechadas', (await page.evaluate(() => document.querySelectorAll('.liga-card details').length)) > 0 && (await abertos()) === 0);
  await page.evaluate(() => document.querySelector('.liga-card details summary').click()); await espera(100);
  await page.evaluate(() => render()); await espera(100);
  check('Usuários: abre ao tocar e continua aberto enquanto mexe', (await abertos()) === 1);
  await page.evaluate(() => { voltarInicio(); abrirUsuarios(); }); await espera(400);
  check('Usuários: ao entrar de novo, cartão fechado (sem e-mail nem permissões)', (await page.evaluate(() => document.querySelectorAll('.liga-card details').length)) === 0 && !(await page.evaluate(() => document.getElementById('main').innerText)).includes('adm2@teste'));
  await page.evaluate(() => { EDIT_ABERTOS.add('u-adm2'); render(); });
  check('Usuários: Editar abre e o bloco de permissões começa fechado', (await abertos()) === 0 && (await page.evaluate(() => document.getElementById('main').innerText)).includes('adm2@teste'));
  page.resposta = '  Ajudante   do Placar ';
  await page.evaluate(() => editarNomeAcesso('u-adm2')); await espera(500);
  check('editar nome: grava no servidor e mostra na lista', (await page.evaluate(() => __db.acessos['u-adm2'].nome_informado)) === 'Ajudante do Placar' && (await page.evaluate(() => document.getElementById('main').innerText)).includes('Ajudante do Placar'));
  page.resposta = '   ';
  await page.evaluate(() => editarNomeAcesso('u-adm2')); await espera(300);
  check('editar nome: nome vazio não altera', (await page.evaluate(() => __db.acessos['u-adm2'].nome_informado)) === 'Ajudante do Placar');
  check('cartão tem Editar e, dentro, Mudar nome', await page.evaluate(() => [...document.querySelectorAll('.liga-card button')].some((b) => b.innerText.includes('Fechar')) && [...document.querySelectorAll('.liga-card button')].some((b) => b.innerText === 'Mudar nome')));
  // contas em ordem alfabética, tags automáticas e tipo escolhido ao aprovar
  await page.evaluate(() => { const agora = new Date().toISOString();
    __db.atletas.tz = { id: 'tz', nome: 'Zuca Membro', apelido: null, situacao: 'membro', observacoes: null, versao: 1, atualizado_em: agora };
    __db.atletas.tc = { id: 'tc', nome: 'Carla Convidada', apelido: null, situacao: 'convidado', observacoes: null, versao: 1, atualizado_em: agora };
    __db.atletas.tn = { id: 'tn', nome: 'Nina Nova', apelido: null, situacao: 'membro', observacoes: null, versao: 1, atualizado_em: agora };
    __db.acessos['u-z'] = { user_id: 'u-z', email: 'z@teste', nome_informado: 'Zuca', atleta_id: 'tz', status: 'aprovado', criado_em: agora };
    __db.acessos['u-c'] = { user_id: 'u-c', email: 'c@teste', nome_informado: 'Carla', atleta_id: 'tc', status: 'aprovado', criado_em: agora };
    __db.acessos['u-b'] = { user_id: 'u-b', email: 'b@teste', nome_informado: 'Beto Bloq', atleta_id: null, status: 'bloqueado', criado_em: agora };
    __db.acessos['u-n'] = { user_id: 'u-n', email: 'n@teste', nome_informado: 'Nina Nova', atleta_id: null, status: 'pendente', criado_em: agora };
    voltarInicio(); abrirUsuarios(); }); await espera(600);
  const contas = await page.evaluate(() => [...document.querySelectorAll('section')].find((x) => x.querySelector('summary') && x.querySelector('summary').innerText.startsWith('Contas')).innerText);
  check('contas em ordem alfabética', /Ajudante do Placar[\s\S]*Beto Bloq[\s\S]*Carla Convidada[\s\S]*Zuca Membro/.test(contas), contas);
  check('tags: ADM, Atleta, Convidado, Bloqueado e sem "Aprovado"', /Beto Bloq[\s\S]*Bloqueado/.test(contas) && /Carla Convidada[\s\S]*Convidado/.test(contas) && /Zuca Membro[\s\S]*Atleta/.test(contas) && contas.includes('ADM') && !contas.includes('Aprovado'), contas);
  check('cartão fechado não mostra e-mail', !contas.includes('z@teste'));
  await page.evaluate(() => { document.getElementById('ua-u-n').value = 'tn'; document.getElementById('ut-u-n').value = 'convidado'; acaoAcesso('u-n', 'aprovado'); }); await espera(600);
  check('aprovar com tipo Convidado grava no cadastro do atleta', (await page.evaluate(() => __db.acessos['u-n'].status + '/' + __db.atletas.tn.situacao)) === 'aprovado/convidado');
  check('Usuários: sem erros de script', !page.erros.length, page.erros.join(' | '));
  await page.close();

  // ---- servidor recusa: não diz que ligou e desfaz no celular
  page = await novaPagina({ endpoint: 'http://invalido' });
  await page.evaluate(() => abrirUsuarios()); await espera(300);
  await clicar(page, 'Receber avisos'); await espera(500);
  t = await sec(page);
  check('falha no servidor: não mostra "ligados" e cancela no celular', !t.includes('Avisos ligados') && t.includes('Não foi possível ligar') && (await page.evaluate(() => __push.cancelados)) === 1, t);
  await page.close();

  // ---- pessoa nega a permissão / já bloqueado
  page = await novaPagina({ responde: 'denied' });
  await page.evaluate(() => abrirUsuarios()); await espera(300);
  await clicar(page, 'Receber avisos'); await espera(400);
  check('permissão negada: explica como liberar', (await sec(page)).includes('bloqueadas'), await sec(page));
  await page.close();

  // ---- iPhone sem o app instalado
  page = await novaPagina({ semPush: true }, 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
  await page.evaluate(() => abrirUsuarios()); await espera(300);
  check('iPhone sem instalar: pede para adicionar à Tela de Início', (await sec(page)).includes('Adicionar à Tela de Início'), await sec(page));
  await page.close();

  // ---- administrador que não é dono não vê a seção
  page = await novaPagina({});
  await page.evaluate(() => { meuAcesso = { ...meuAcesso, dono: false, permissoes: ['ligas'] }; view = 'usuarios'; render(); }); await espera(200);
  check('não dono: sem a seção de avisos', !(await sec(page)));
  await page.close();
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }

// ---- service worker: mostra o aviso e, ao tocar, abre o app em Usuários
try {
  const ouv = {}, mostradas = [], abertas = [];
  const self = {
    addEventListener: (n, f) => (ouv[n] = f), location: { origin: 'https://app.exemplo' },
    registration: { scope: 'https://app.exemplo/', showNotification: async (t, o) => mostradas.push([t, o]) },
    clients: { matchAll: async () => [], openWindow: async (u) => abertas.push(u) },
  };
  vm.runInNewContext(readFileSync(join(RAIZ, 'sw.js'), 'utf8'), { self, caches: {}, fetch, URL, Request, Promise, console });
  let espera1; ouv.push({ data: { json: () => ({ title: 'Pedido de acesso', body: 'Bia pediu acesso', tag: 'lr-acesso-1', url: '#usuarios' }) }, waitUntil: (p) => (espera1 = p) }); await espera1;
  check('sw: mostra o aviso com título e texto', mostradas.length === 1 && mostradas[0][0] === 'Pedido de acesso' && mostradas[0][1].body === 'Bia pediu acesso');
  let espera2; ouv.notificationclick({ notification: { close() {}, data: mostradas[0][1].data }, waitUntil: (p) => (espera2 = p) }); await espera2;
  check('sw: tocar abre o app em #usuarios', abertas[0] === 'https://app.exemplo/#usuarios', abertas.join());
} catch (e) { falhas.push('sw: ' + e.message); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
