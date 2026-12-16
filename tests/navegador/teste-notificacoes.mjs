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
  check('abre a área com Todos (3) e quem recebe só no app', (await ev(() => view)) === 'notificacoes' && t.includes('Todos (3)') && t.includes('1 conta(s) não ativaram os avisos no celular: recebem só no 🔔 do app'), t.slice(0, 600));
  await page.type('#nt-titulo', 'Etapa sábado'); await page.type('#nt-texto', 'Chegar às 8h, por favor.');
  check('contador de letras', (await ev(() => document.getElementById('nt-conta').textContent)) === '24/300');
  await clica('Enviar para 3'); await espera(400);
  check('para todos: envia às 3 contas (2 também no celular) e confirma', JSON.stringify(await ev(() => __db.manuais.map((m) => ({ ...m, destinos: [...m.destinos].sort() })))) === JSON.stringify([{ titulo: 'Etapa sábado', texto: 'Chegar às 8h, por favor.', destinos: ['ua', 'ub', 'uc'] }]) && (await main()).includes('Notificação enviada para 3 atleta(s) no app (2 também no celular).'), JSON.stringify(await ev(() => __db.manuais)) + (await main()).slice(-300));
  check('depois de enviar, limpa a mensagem', (await ev(() => document.getElementById('nt-texto').value)) === '');
  await clica('Escolher atletas'); await espera(200);
  check('lista todos; quem não ativou pode ser escolhido (só no app)', (await ev(() => [...document.querySelectorAll('.notif-item')].map((x) => x.innerText.trim()).join(','))) === 'Ana Lima,Bia Souza,Caio Rocha (só no app)' && (await ev(() => document.querySelectorAll('.notif-item input:disabled').length)) === 0);
  await page.type('#nt-busca', 'bia'); await espera(200);
  check('busca filtra a lista', (await ev(() => [...document.querySelectorAll('.notif-item')].map((x) => x.innerText.trim()).join(','))) === 'Bia Souza');
  await ev(() => document.querySelector('.notif-item input').click()); await espera(200);
  await page.type('#nt-texto', 'Só pra você');
  await page.screenshot({ path: SAIDA + '/notificacoes.png', fullPage: true });
  await clica('Enviar para 1'); await espera(400);
  check('para um atleta: envia só para ele, título padrão', JSON.stringify(await ev(() => __db.manuais[1])) === JSON.stringify({ titulo: 'Liga Resenha', texto: 'Só pra você', destinos: ['ub'] }), JSON.stringify(await ev(() => __db.manuais)));
  // lembretes salvos: salvar, usar, excluir
  await ev(() => { NOTIF.modo = 'todos'; NOTIF.titulo = 'Pagamento'; NOTIF.texto = 'Pix até sexta'; render(); }); await espera(100);
  await clica('Salvar como lembrete'); await espera(300);
  await ev(() => { NOTIF.titulo = ''; NOTIF.texto = ''; DOBRAS.add('lembretes'); render(); }); await espera(100);
  check('lembrete salvo aparece na lista', (await main()).includes('Lembretes salvos (1)') && (await ev(() => document.querySelector('.lemb-item').innerText)).includes('Pix até sexta'));
  await ev(() => [...document.querySelectorAll('.lemb-item button')].find((b) => b.innerText === 'Usar').click()); await espera(200);
  check('Usar coloca o lembrete na mensagem', (await ev(() => [document.getElementById('nt-titulo').value, document.getElementById('nt-texto').value].join('|'))) === 'Pagamento|Pix até sexta');
  await ev(() => [...document.querySelectorAll('.lemb-item button')].find((b) => b.innerText === 'Excluir').click()); await espera(300);
  check('Excluir tira o lembrete', (await main()).includes('Lembretes salvos (0)') && !(await ev(() => __db.lembretes.length)));
  // inscritos em ligas abertas
  await ev(() => {
    const ag = new Date().toISOString(), base = { participantes: 16, versao: 1, temporada_id: null, etapa_numero: null, excluida_em: null, atualizado_em: ag, data: '2027-01-10' };
    ['ua', 'ub'].forEach((u, k) => { __db.atletas['at' + u] = { id: 'at' + u, nome: ['Ana Lima', 'Bia Souza'][k], situacao: 'membro', versao: 1, atualizado_em: ag }; __db.acessos[u].atleta_id = 'at' + u; });
    __db.ligas.lab = { ...base, id: 'lab', nome: 'Aberta', status: 'preparacao', etapa: 'cadastro', dados: { ids: ['atua', null] } };
    __db.ligas.lfe = { ...base, id: 'lfe', nome: 'Fechada', status: 'finalizada', etapa: 'encerrada', dados: { ids: ['atub'] } };
    carregarDestinatarios();
  }); await espera(300);
  await clica('Inscritos em ligas abertas'); await espera(200);
  t = await main();
  check('inscritos: só quem está em liga aberta (encerrada não conta)', t.includes('Inscritos em ligas abertas (1)') && t.includes('Ana Lima') && t.includes('Enviar para 1'), t.slice(0, 1200));
  await ev(() => { NOTIF.texto = 'Etapa amanhã'; render(); });
  await clica('Enviar para 1'); await espera(400);
  check('inscritos: envia só para eles', JSON.stringify(await ev(() => __db.manuais.at(-1).destinos)) === '["ua"]');
  await ev(() => { delete __db.ligas.lab; delete __db.ligas.lfe; __db.acessos.ua.atleta_id = null; __db.acessos.ub.atleta_id = null; NOTIF.modo = 'todos'; }); 
  // ninguém ativou: lista mostra todos e explica
  await ev(() => { __db.push = {}; NOTIF.escolhidos.clear(); NOTIF.modo = 'todos'; NOTIF.busca = ''; carregarDestinatarios(); }); await espera(300);
  t = await main();
  check('ninguém ativou: Todos (3), todos recebem só no app', t.includes('Todos (3)') && t.includes('3 conta(s) não ativaram os avisos no celular'), t.slice(0, 900));
  await clica('Escolher atletas'); await espera(200);
  check('ninguém ativou: ainda assim lista as 3 contas', (await ev(() => document.querySelectorAll('.notif-item').length)) === 3);
  // sino: aviso novo acende a bolinha; abrir marca como lido; limpar esvazia
  await ev(() => { __db.caixa = [{ id: 901, tipo: 'manual', destinos: [usuario.id], titulo: 'Bem-vindo', texto: 'Teste do sino', criado_em: new Date().toISOString() }]; carregarCaixa(); }); await espera(400);
  check('sino: bolinha com 1 aviso novo', await ev(() => !document.getElementById('sino').hidden && !document.getElementById('sino-n').hidden && document.getElementById('sino-n').textContent === '1'));
  await ev(() => document.getElementById('sino').click()); await espera(600);
  let m = await ev(() => document.getElementById('modal').innerText);
  check('sino: mostra o aviso destacado e some a bolinha', m.includes('Bem-vindo') && m.includes('Teste do sino') && await ev(() => !!document.querySelector('.sino-item.novo') && document.getElementById('sino-n').hidden), m);
  await page.screenshot({ path: SAIDA + '/sino.png', fullPage: false });
  await ev(() => [...document.querySelectorAll('#modal button')].find((b) => b.innerText === 'Limpar avisos').click()); await espera(500);
  m = await ev(() => document.getElementById('modal').innerText);
  check('sino: Limpar avisos esvazia a lista', m.includes('Nenhum aviso nos últimos 7 dias') && (await ev(async () => (await sb.rpc('meus_avisos')).data.itens.length)) === 0, m);
  await ev(() => fecharSino());
  check('sem erros de script', !erros.length, erros.join(' | '));
  await ev(() => { meuAcesso = { ...meuAcesso, dono: false, permissoes: ['ligas'] }; view = 'inicio'; render(); }); await espera(200);
  check('administrador que não é dono não vê Notificações', !(await ev(() => [...document.querySelectorAll('#main button')].some((b) => b.innerText === 'Notificações'))));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
