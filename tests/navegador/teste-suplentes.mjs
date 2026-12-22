// Tela inicial compacta e suplentes da rodada (4 vagas; o 1º suplente, pagos primeiro, sobe quando alguém sai).
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8850;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-su-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 900 });
  const erros = [], dialogos = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => { dialogos.push(d.message()); d.accept(); });
  await page.evaluateOnNewDocument(MOCK);
  const ev = (f, ...a) => page.evaluate(f, ...a);
  const txt = () => ev(() => document.body.innerText);
  await page.goto(`http://127.0.0.1:${PORTA}/index.html`); await espera(300);
  await ev(() => {
    const agora = new Date().toISOString(), d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    const nomes = Array.from({ length: 16 }, (_, i) => 'Atleta ' + String(i + 1).padStart(2, '0'));
    const base = { participantes: 16, status: 'preparacao', etapa: 'cadastro', versao: 1, temporada_id: null, etapa_numero: null, excluida_em: null, atualizado_em: agora };
    [1, 5, 9, 20, 30].forEach((n, k) => { __db.ligas['r' + k] = { ...base, id: 'r' + k, nome: 'Rel ' + k, data: d(n), dados: { names: Array(16).fill(''), ids: Array(16).fill(null), scores: {}, finals: {}, breaks: {} } }; });
    __db.ligas.r0.dados = { names: nomes, ids: Array(16).fill(null), scores: {}, finals: {}, breaks: {}, suplentes: [{ nome: 'Sup A', id: null }, { nome: 'Sup B', id: null }, { nome: 'Sup C', id: null }, { nome: 'Sup D', id: null }] };
    __db.temporadas.ta = { id: 'ta', nome: 'Temporada Viva', inicio: '2027-01-01', status: 'andamento', regras: { etapas: 10 }, dados: {}, publica: false, versao: 1, atualizado_em: agora, criado_em: agora };
    __db.temporadas.te = { ...__db.temporadas.ta, id: 'te', nome: 'Temporada Velha', status: 'encerrada' };
    __db.fin.rodadas.r0 = { liga_id: 'r0', liga_nome: 'Rel 0', inscricao_centavos: null };
    __db.fin.inscricoes['r0|nome:sup c'] = { liga_id: 'r0', chave: 'nome:sup c', nome: 'Sup C', atleta_id: null, status: 'pago', valor_centavos: 5000, pago_hora: '2026-11-28T10:00:00.000Z' };
  });
  await ev(() => { carregarLista(); carregarTemporadas && carregarTemporadas(); }); await espera(700);
  const vis = () => ev(() => [...document.querySelectorAll('.linha-tit')].filter((e) => e.checkVisibility()).map((e) => e.textContent));
  let v = await vis();
  check('início: 3 relâmpagos visíveis e a temporada em andamento', JSON.stringify(v) === JSON.stringify(['Temporada Viva', 'Rel 0', 'Rel 1', 'Rel 2']), JSON.stringify(v));
  let t = await txt();
  check('início: resto guardado em "Mais ligas relâmpago (2)"; temporada encerrada em "Encerradas (1)" fechada', t.includes('Mais ligas relâmpago (2)') && await ev(() => { const d = [...document.querySelectorAll('details.mais-linhas')].find((x) => x.querySelector('summary').innerText === 'Encerradas (1)'); return !!d && !d.open && d.querySelector('.linha-tit').textContent === 'Temporada Velha'; }), t.slice(0, 800));
  await ev(() => { __db.ligas.r4.status = 'finalizada'; carregarLista(); }); await espera(500);
  t = await txt();
  check('início: relâmpagos encerradas ficam em "Encerradas (1)", minimizadas', t.includes('Encerradas (1)') && await ev(() => { const d = [...document.querySelectorAll('details.mais-linhas')].find((x) => x.querySelector('summary').innerText.startsWith('Encerradas') && x.querySelector('.linha-tit').textContent === 'Rel 4'); return !!d && !d.open; }));
  await ev(() => { __db.ligas.r4.status = 'preparacao'; carregarLista(); }); await espera(500);
  check('início: ações extras no ⋯', await ev(() => { const m = document.querySelector('.linha-mais'); m.open = true; return m.innerText.includes('Duplicar') && m.innerText.includes('Lixeira'); }));
  await page.screenshot({ path: SAIDA + '/inicio-compacto.png', fullPage: true });
  await ev(() => document.querySelector('.linha-abrir[aria-label="Abrir Rel 0"]').click()); await espera(600);
  check('tocar na linha abre a liga', await ev(() => view === 'liga' && L.id === 'r0'));
  // suplentes: Sup C pagou, é o 1º da fila
  await ev(() => { tab = 'Atletas'; render(); }); await espera(300);
  t = await txt();
  check('aba Atletas mostra Suplentes: 4 / 4 com Sup C primeiro', t.includes('Suplentes: 4 / 4') && /S1 Sup C/.test(t.replace(/\s+/g, ' ')), t.slice(t.indexOf('Suplentes'), t.indexOf('Suplentes') + 120));
  await ev(() => removerPosicao(3)); await espera(400);
  check('retirar da lista: o suplente pago sobe primeiro', await ev(() => S.names[15] === 'Sup C' && !S.names.includes('Atleta 04') && S.suplentes.map((x) => x.nome).join() === 'Sup A,Sup B,Sup D'));
  check('o Pago acompanha quem subiu', await ev(() => pagDe(15) === 'pago' && pagSup(2) === 'pendente'));
  check('aviso de quem subiu', (await txt()).includes('Sup C subiu dos suplentes para a liga'));
  check('servidor guardou a lista e os suplentes', await ev(() => __db.ligas.r0.dados.suplentes.length === 3 && __db.ligas.r0.dados.names[15] === 'Sup C'));
  // aumentar para 20: sobem os 3 suplentes
  await ev(() => setCapacity(20, { value: '' })); await espera(400);
  check('aumentar para 20: suplentes sobem', await ev(() => selecionados().length === 19 && !S.suplentes.length));
  // diminuir para 16: os 3 últimos vão para os suplentes
  await ev(() => setCapacity(16, { value: '' })); await espera(400);
  check('diminuir para 16: os excedentes viram suplentes', await ev(() => selecionados().length === 16 && S.suplentes.map((x) => x.nome).join() === 'Sup A,Sup B,Sup D') && dialogos.some((m) => m.includes('vão para os suplentes')), await ev(() => JSON.stringify(S.suplentes)));
  await ev(() => removerSuplente(0)); await espera(300);
  check('retirar suplente', await ev(() => S.suplentes.map((x) => x.nome).join() === 'Sup B,Sup D'));
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
