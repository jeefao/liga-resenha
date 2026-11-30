// Avisos dos atletas: ativar na espera da aprovação e na consulta; aviso de inscrição pendente no Finanças.
import http from 'node:http';
import vm from 'node:vm';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8811;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-ava-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const URL0 = `http://127.0.0.1:${PORTA}/index.html`;

// celular de mentira (permissão e serviço de push simulados)
const CELULAR = () => {
  let sub = null;
  window.PushManager = window.PushManager || function () {};
  let perm = 'default';
  window.Notification = { get permission() { return perm; }, requestPermission: async () => (perm = 'granted') };
  const reg = { pushManager: { getSubscription: async () => sub, subscribe: async () => (sub = { endpoint: 'https://push.exemplo/' + Math.random().toString(36).slice(2), toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }; }, unsubscribe: async () => { sub = null; return true; } }) } };
  Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve(reg) });
};
// atleta "Bia" com conta (status escolhido), Caio sem conta, Dudu só nome; rodada cobrada
const PREPARA = (status) => {
  const agora = new Date().toISOString();
  __db.atletas.ab = { id: 'ab', nome: 'Bia Teste', apelido: null, situacao: 'membro', observacoes: null, versao: 1, atualizado_em: agora };
  __db.atletas.ac = { id: 'ac', nome: 'Caio Sem Conta', apelido: null, situacao: 'membro', observacoes: null, versao: 1, atualizado_em: agora };
  __db.contas['bia@teste'] = __db.contas['bia@teste'] || { id: 'u-bia@teste', email: 'bia@teste', senha: 'x' };
  __db.acessos['u-bia@teste'] = { user_id: 'u-bia@teste', email: 'bia@teste', nome_informado: 'Bia Teste', atleta_id: status === 'aprovado' ? 'ab' : null, status, criado_em: agora };
  __db.ligas.lc = { id: 'lc', nome: 'Etapa Cobrada', data: '2027-01-10', participantes: 16, status: 'preparacao', etapa: 'cadastro', versao: 1, temporada_id: null, etapa_numero: null, excluida_em: null, atualizado_em: agora,
    dados: { names: ['Bia Teste', 'Caio Sem Conta', 'Dudu Avulso', ...Array(13).fill('')], ids: ['ab', 'ac', ...Array(14).fill(null)], scores: {}, finals: {}, breaks: {} } };
  __db.fin.rodadas.lc = { liga_id: 'lc', liga_nome: 'Etapa Cobrada', inscricao_centavos: 5000 };
};

try {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 });
  const erros = [], dialogos = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => { dialogos.push(d.message()); d.accept(); });
  await page.evaluateOnNewDocument(MOCK); await page.evaluateOnNewDocument(CELULAR);
  const ev = (f, ...a) => page.evaluate(f, ...a);
  const main = () => ev(() => document.body.innerText);
  const clica = (t) => ev((t) => [...document.querySelectorAll('button')].find((b) => b.innerText.includes(t)).click(), t);
  const entrar = async (email, status) => {
    if (!page.url().startsWith('http')) await page.goto(URL0);
    await ev((e) => { localStorage.setItem('mock:sessao', e); localStorage.removeItem('lr6:avisos-dispensado'); }, email);
    await page.goto(URL0); await espera(150);
    await ev(PREPARA, status); await ev(() => verificarAcesso()); await espera(1200);
  };

  // ---- 1. aguardando aprovação: já pode ativar
  await entrar('bia@teste', 'pendente');
  let t = await main();
  check('espera da aprovação: convida a ativar os avisos', t.includes('Aguardando a aprovação') && t.includes('Ativar avisos'), t.slice(0, 400));
  await page.screenshot({ path: SAIDA + '/avisos-espera.png', fullPage: true });
  await clica('Ativar avisos'); await espera(500);
  t = await main();
  check('ativar na espera: grava no servidor e confirma', t.includes('Avisos ligados') && (await ev(() => Object.values(__db.push || {}).some((x) => x.user_id === 'u-bia@teste'))), t.slice(0, 500));

  // ---- 2. consulta do atleta aprovado: convite some depois de ligar; "Agora não" esconde
  await ev(() => { __db.push = {}; });
  await entrar('bia@teste', 'aprovado');
  t = await main(); check('consulta: convite para ativar avisos no topo', (await ev(() => view)) === 'publica' && t.includes('Ativar avisos'), (await ev(() => view + ' ' + JSON.stringify(AVISO) + document.body.innerText.slice(0, 300))));
  await page.screenshot({ path: SAIDA + '/avisos-consulta.png' });
  await clica('Agora não'); await espera(200);
  check('"Agora não" some com o convite, lembra e mostra o sino', !(await main()).includes('Receba os avisos') && (await ev(() => localStorage.getItem('lr6:avisos-dispensado'))) === 'true' && await ev(() => !document.getElementById('sino').hidden));
  await page.goto(URL0); await espera(150); await ev(PREPARA, 'aprovado'); await ev(() => verificarAcesso()); await espera(1200);
  check('depois de reabrir, sem convite; o sino continua', !(await main()).includes('Receba os avisos') && await ev(() => !document.getElementById('sino').hidden));
  await ev(() => document.getElementById('sino').click()); await espera(500);
  check('sino: mostra os avisos do celular desativados', (await ev(() => document.getElementById('modal').innerText)).includes('Desativados neste celular'));
  await ev(() => [...document.querySelectorAll('#modal button')].find((b) => b.innerText.trim() === 'Ativar').click()); await espera(600);
  check('sino: Ativar liga os avisos', (await ev(() => document.getElementById('modal').innerText)).includes('Ativados neste celular') && (await ev(() => Object.values(__db.push || {}).some((x) => x.user_id === 'u-bia@teste'))));
  await ev(() => fecharSino());

  // ---- 3. Painel da liga: tags de pagamento e aviso para quem não pagou (só o dono)
  await entrar('admin@teste', 'aprovado');
  await ev(() => { __db.push = { 'https://push.exemplo/bia': { user_id: 'u-bia@teste', p256dh: 'x', auth: 'y' } }; __db.fin.inscricoes['lc|ac'] = { liga_id: 'lc', chave: 'ac', nome: 'Caio Sem Conta', atleta_id: 'ac', status: 'isento', valor_centavos: 0 }; });
  await ev(() => abrirLiga('lc')); await espera(600);
  await ev(() => { tab = 'Painel'; ['resumo', 'fluxo', 'inscritos'].forEach((k) => DOBRAS.add(k)); render(); }); await espera(300);
  const insc = () => ev(() => [...document.querySelectorAll('.list-card.inscritos > div')].map((x) => { const c = x.cloneNode(true); c.querySelectorAll('select').forEach((s) => s.replaceWith(s.options[s.selectedIndex].text)); return c.textContent; }).join(' | '));
  t = await insc();
  check('Painel: tag "Falta pagamento" em quem não pagou e "Isento"', /Bia Teste\s*Falta pagamento/.test(t) && /Caio Sem Conta\s*Isento/.test(t) && /Dudu Avulso\s*Falta pagamento/.test(t), t);
  check('Painel: botão de aviso ao lado de "Atletas inscritos"', await ev(() => !!document.querySelector('[onclick="abrirCobranca()"]')));
  await clica('Avisar quem não pagou'); await espera(500);
  t = await main();
  check('prévia: 1 de 2 recebe; mostra quem mandar pelo WhatsApp', t.includes('1 de 2 com pagamento pendente recebem o aviso no 🔔 do app (1 também no celular)') && t.includes('Sem conta no app (mande pelo WhatsApp): Dudu Avulso'), await ev(() => (document.querySelector('.cobranca') || {}).innerText));
  check('mensagem pronta com nome e valor da liga', t.includes('Sua inscrição na Etapa Cobrada (R$') && t.includes('50,00) ainda está pendente'));
  await page.screenshot({ path: SAIDA + '/avisos-cobranca.png', fullPage: true });
  await clica('Enviar aviso para 1'); await espera(400);
  check('envia a mensagem pronta e confirma depois do servidor', (await ev(() => (__db.cobrancas || []).length)) === 1 && (await ev(() => __db.cobrancas[0].texto)) === null && (await main()).includes('Aviso enviado para 1 atleta(s) no app (1 também no celular).'));
  await clica('Enviar aviso para 1'); await espera(400);
  check('repetir logo em seguida: recusa com explicação', (await main()).includes('há menos de 10 minutos') && (await ev(() => __db.cobrancas.length)) === 1);
  await ev(() => { __db.cobrancas = []; }); await clica('Escrever mensagem'); await espera(100);
  await page.type('#cob-texto', 'Pix até sexta, valeu!');
  check('contador de letras', (await ev(() => document.getElementById('cob-conta').textContent)) === '21/300');
  await clica('Enviar aviso para 1'); await espera(400);
  check('envia a mensagem digitada', (await ev(() => __db.cobrancas[0] && __db.cobrancas[0].texto)) === 'Pix até sexta, valeu!');
  await ev(() => { abrirFinancas(); finTab = 'Rodadas'; }); await espera(400);
  await ev(() => { finRodadaId = 'lc'; render(); }); await espera(200);
  t = await main();
  check('Finanças não tem mais o aviso', t.includes('Inscritos (3)') && !t.includes('Avisar quem não pagou'), t.slice(0, 300));
  check('sem convite de avisos para o administrador na consulta', !(await ev(() => { abrirConsulta(); return avisoAtleta(); })));
  await espera(400);

  // ---- 4. administrador com ligas e financeiro (não dono) não vê o botão
  await entrar('fv@teste', 'aprovado');
  await ev(() => { Object.assign(__db.contas['fv@teste'], { admin: true, permissoes: ['ligas', 'financeiro_ver', 'financeiro_lancar'] }); return verificarAcesso(); }); await espera(600);
  await ev(() => abrirLiga('lc')); await espera(600);
  await ev(() => { tab = 'Painel'; ['resumo', 'fluxo', 'inscritos'].forEach((k) => DOBRAS.add(k)); render(); }); await espera(300);
  t = await insc();
  check('não dono vê as tags, mas não o botão de aviso', t.includes('Falta pagamento') && !(await ev(() => !!document.querySelector('[onclick="abrirCobranca()"]'))), t);
  // administrador que também é atleta: convite para ativar no painel; o celular passa a avisar a conta logada
  await ev(() => voltarInicio(true)); await espera(300);
  check('administrador (não dono) vê o convite para ativar avisos no painel', (await main()).includes('Ativar avisos'), (await main()).slice(0, 400));
  await clica('Ativar avisos'); await espera(500);
  const ep = await ev(() => Object.keys(__db.push || {}).find((k) => __db.push[k].user_id === 'u-fv@teste'));
  check('administrador ativa os avisos na própria conta', !!ep);
  await ev((ep) => { __db.push[ep].user_id = 'u-outra-conta'; avisoDe = null; return verificarAvisos(); }, ep); await espera(300);
  check('celular ligado por outra conta passa para a conta logada', (await ev((ep) => __db.push[ep].user_id, ep)) === 'u-fv@teste');
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }

// ---- service worker: aviso de atleta abre o app (não a tela Usuários)
try {
  const ouv = {}, mostradas = [], abertas = [], mensagens = [];
  const self = {
    addEventListener: (n, f) => (ouv[n] = f), location: { origin: 'https://app.exemplo' },
    registration: { scope: 'https://app.exemplo/', showNotification: async (t, o) => mostradas.push([t, o]) },
    clients: { matchAll: async () => abertas.cli || [], openWindow: async (u) => abertas.push(u) },
  };
  vm.runInNewContext(readFileSync(join(RAIZ, 'sw.js'), 'utf8'), { self, caches: {}, fetch, URL, Request, Promise, console });
  let w; ouv.push({ data: { json: () => ({ title: 'Inscrição pendente', body: 'Pix até sexta', url: '' }) }, waitUntil: (p) => (w = p) }); await w;
  ouv.notificationclick({ notification: { close() {}, data: mostradas[0][1].data }, waitUntil: (p) => (w = p) }); await w;
  check('sw: aviso de atleta abre o app na página inicial', abertas[0] === 'https://app.exemplo/', abertas.join());
  abertas.cli = [{ url: 'https://app.exemplo/index.html', postMessage: (m) => mensagens.push(m), focus: async () => {} }];
  ouv.notificationclick({ notification: { close() {}, data: mostradas[0][1].data }, waitUntil: (p) => (w = p) }); await w;
  check('sw: com o app aberto, só traz para a frente', !mensagens.length);
  ouv.push({ data: { json: () => ({ title: 'Oi', body: 'x', url: '' }) }, waitUntil: (p) => (w = p) }); await w;
  check('sw: chegou aviso com o app aberto, avisa o app para atualizar o sino', mensagens.some((m) => m.aviso === true));
} catch (e) { falhas.push('sw: ' + e.message); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
