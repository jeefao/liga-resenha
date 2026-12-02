// Premiação: rodada relâmpago (Campeões, Finalistas, 3º) e temporada (várias colocações), com data prevista; vira "a pagar" no Finanças.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8813;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-pr-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const URL0 = `http://127.0.0.1:${PORTA}/index.html`;
try {
  const page = await browser.newPage(); await page.setViewport({ width: 420, height: 900 });
  const erros = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => d.accept());
  await page.evaluateOnNewDocument(MOCK);
  const ev = (f, ...a) => page.evaluate(f, ...a);
  const txt = () => ev(() => document.body.innerText);
  const prepara = () => ev(() => {
    const agora = new Date().toISOString();
    __db.ligas.lr = { id: 'lr', nome: 'Relâmpago Prêmio', data: '2026-12-20', participantes: 16, status: 'preparacao', etapa: 'cadastro', versao: 1, temporada_id: null, etapa_numero: null, excluida_em: null, atualizado_em: agora,
      dados: { names: Array(16).fill(''), ids: Array(16).fill(null), scores: {}, finals: {}, breaks: {} } };
    __db.ligas.le = { ...__db.ligas.lr, id: 'le', nome: 'Etapa da Temporada', temporada_id: 't1', etapa_numero: 1 };
    __db.temporadas.t1 = { id: 't1', nome: 'Temporada Prêmio', inicio: '2027-01-01', status: 'andamento', regras: { etapas: 10 }, dados: {}, publica: false, versao: 1, atualizado_em: agora, criado_em: agora };
  });
  const preenche = (c, v) => ev((c, v) => { const i = document.getElementById('pr-v-' + c); i.value = v; i.dispatchEvent(new Event('input')); }, c, v);
  const clica = (t) => ev((t) => [...document.querySelectorAll('#main button')].find((b) => b.innerText.trim() === t).click(), t);
  const data = (d) => ev((d) => { const i = document.getElementById('pr-data'); i.value = d; i.dispatchEvent(new Event('input')); }, d);
  const premios = () => ev(() => Object.values(__db.fin.premios).sort((a, b) => (a.temporada_id || '').localeCompare(b.temporada_id || '') || a.colocacao - b.colocacao).map((p) => [p.liga_id || p.temporada_id, p.colocacao, p.descricao, p.valor_centavos, p.previsto_para, !!p.lancamento_id]));

  await page.goto(URL0); await espera(300); await prepara();
  await ev(() => abrirLiga('lr')); await espera(500); await ev(() => { tab = 'Painel'; render(); }); await espera(400);
  check('relâmpago: bloco "Premiação da rodada" fechado', (await txt()).includes('Premiação da rodada') && await ev(() => !document.querySelector('[data-leitura] details').open));
  await ev(() => { DOBRAS.add('premiacao'); render(); }); await espera(200);
  let t = await txt();
  check('mostra Campeões, Finalistas e 3º lugar', t.includes('Campeões') && t.includes('Finalistas') && t.includes('3º lugar') && !t.includes('+ colocação'));
  await preenche(1, '200'); await preenche(2, '100,00'); await preenche(3, '50');
  await clica('Lançar no Finanças'); await espera(200);
  check('Lançar pede a data prevista', await ev(() => !!document.getElementById('pr-data')));
  await clica('Confirmar lançamento'); await espera(300);
  check('sem data: não grava', (await premios()).length === 0);
  await data('2026-12-27');
  await clica('Confirmar lançamento'); await espera(500);
  check('grava 3 prêmios a pagar com a data', JSON.stringify(await premios()) === JSON.stringify([['lr', 1, 'Campeões', 20000, '2026-12-27', false], ['lr', 2, 'Finalistas', 10000, '2026-12-27', false], ['lr', 3, '3º lugar', 5000, '2026-12-27', false]]), JSON.stringify(await premios()));
  t = await txt();
  check('confirma depois do servidor e mostra previsto', t.includes('Premiação lançada no Finanças: 3 prêmio(s) a pagar, previsto para 27/12/2026.') && /R\$\s350,00/.test(t), t.slice(t.indexOf('Premiação da rodada'), t.indexOf('Premiação da rodada') + 600));
  await page.screenshot({ path: SAIDA + '/premiacao-rodada.png', fullPage: true });
  // paga o 1º no Finanças: no painel aparece como pago e não dá para mexer
  await ev(() => { const p = Object.values(__db.fin.premios).find((x) => x.colocacao === 1); return sb.rpc('fin_pagar_premio', { p_id: p.id, p_data: '2026-12-28' }); });
  await ev(() => { PREM.chave = null; render(); }); await espera(500);
  check('prêmio pago aparece como pago, sem campo', (await txt()).includes('Pago em 28/12/2026') && await ev(() => !document.getElementById('pr-v-1')));
  await preenche(3, '0'); await clica('Atualizar no Finanças'); await espera(200); await clica('Confirmar lançamento'); await espera(500);
  check('valor zero tira o 3º; o pago continua', JSON.stringify((await premios()).map((x) => [x[1], x[5]])) === JSON.stringify([[1, true], [2, false]]), JSON.stringify(await premios()));
  // consulta: a premiação lançada aparece para todos, sem data nem pagamento
  await ev(() => abrirConsulta()); await espera(500); await ev(() => abrirEtapaPublica('lr')); await espera(500);
  const premDet = "[...document.querySelectorAll('#main details')].find((d) => d.textContent.includes('Premiação da rodada'))";
  check('consulta: atletas, depois premiação (fechada), depois "Como funciona"', await ev((pd) => { const h = document.getElementById('main').innerHTML, a = h.indexOf('Atletas confirmados'), p = h.indexOf('Premiação da rodada'); return a >= 0 && a < p && p < h.indexOf('Como funciona esta rodada') && !eval(pd).open; }, premDet));
  await ev((pd) => { eval(pd).open = true; }, premDet); await espera(100);
  t = await txt();
  const tp = t.slice(t.indexOf('Premiação da rodada'), t.indexOf('Premiação da rodada') + 200);
  check('consulta: mostra a premiação da rodada', /Campeões\s*R\$\s200,00/.test(tp) && /Finalistas\s*R\$\s100,00/.test(tp) && !tp.includes('3º lugar') && !/Pago|previsto/.test(tp), tp);
  await page.screenshot({ path: SAIDA + '/premiacao-consulta.png', fullPage: true });
  await ev(() => abrirAdministracao()); await espera(500);
  // etapa de temporada: sem bloco
  await ev(() => abrirLiga('le')); await espera(500); await ev(() => { tab = 'Painel'; render(); }); await espera(300);
  check('etapa de temporada não tem premiação da rodada', !(await txt()).includes('Premiação da rodada'));
  // temporada: várias colocações
  await ev(() => { temporadas = [__db.temporadas.t1]; abrirTemporada('t1'); }); await espera(700);
  await ev(() => { tTab = 'Ranking'; DOBRAS.add('premiacao'); render(); }); await espera(400);
  t = await txt();
  check('temporada: bloco com 1º a 3º e + colocação', t.includes('Premiação da temporada') && t.includes('1º lugar') && t.includes('3º lugar') && t.includes('+ colocação'), t.slice(-1500));
  await clica('+ colocação'); await espera(200);
  await preenche(1, '500'); await preenche(2, '300'); await preenche(3, '200'); await preenche(4, '100');
  await clica('Lançar no Finanças'); await espera(200); await data('2027-12-15');
  await clica('Confirmar lançamento'); await espera(500);
  check('temporada: 4 colocações a pagar', JSON.stringify((await premios()).filter((x) => x[0] === 't1').map((x) => [x[1], x[3], x[4]])) === JSON.stringify([[1, 50000, '2027-12-15'], [2, 30000, '2027-12-15'], [3, 20000, '2027-12-15'], [4, 10000, '2027-12-15']]), JSON.stringify(await premios()));
  await page.screenshot({ path: SAIDA + '/premiacao-temporada.png', fullPage: true });
  // Finanças mostra a data prevista
  await ev(() => { view = 'financas'; finTab = 'Premiação'; render(); carregarFin(); }); await espera(600);
  check('Finanças: prêmio a pagar com a data prevista', (await txt()).includes('a pagar — previsto para 15/12/2027'), (await txt()).slice(0, 2500));
  // administrador sem Financeiro não vê o bloco
  await ev(() => { meuAcesso = { ...meuAcesso, dono: false, permissoes: ['ligas'] }; abrirLiga('lr'); }); await espera(500); await ev(() => { tab = 'Painel'; render(); }); await espera(300);
  check('sem permissão de lançar no Financeiro: sem bloco', !(await txt()).includes('Premiação da rodada'));
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
