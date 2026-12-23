// 7.34.0: empate entre dois atletas que já formam a mesma dupla no mata-mata não pede desempate.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8865;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-dup-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
// placares por grupo: o lado "a" vence 6 a x; grupos com os mesmos números ficam empatados nas quatro posições
const PREPARA = (id, n, sofridos) => {
  const agora = new Date().toISOString(), N = (i) => 'Atleta ' + String(i).padStart(2, '0');
  const ids = Array.from({ length: n }, (_, i) => 'a' + i), scores = {};
  ids.forEach((a, i) => { __db.atletas[a] = { id: a, nome: N(i), apelido: null, situacao: 'membro', observacoes: null, versao: 1, atualizado_em: agora }; });
  sofridos.forEach((l, g) => l.forEach((x, k) => { scores[g + '-' + k] = [6, x]; }));
  __db.ligas[id] = { id, nome: 'Liga ' + id, data: '2026-12-20', status: 'andamento', etapa: 'grupos', temporada_id: null, etapa_numero: null, participantes: n, versao: 1, atualizado_em: agora, criado_em: agora, excluida_em: null, visivel: true, dados: { names: ids.map((_, i) => N(i)), ids, scores, finals: {}, breaks: {}, drawn: true, status: 'drawn' } };
};
const X = [0, 1, 2], Y = [0, 1, 3], Z = [0, 1, 4], V = [0, 2, 4];
try {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const erros = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => d.accept());
  await page.evaluateOnNewDocument(MOCK);
  const ev = (f, ...a) => page.evaluate(f, ...a);
  await page.goto(`http://127.0.0.1:${PORTA}/index.html`); await espera(500);
  for (const a of [['par', 16, [X, X, Y, Z]], ['meio', 16, [X, Y, Y, Z]], ['quatro', 16, [X, X, X, X]], ['vinte', 20, [X, Y, Y, Z, V]], ['corte', 24, [Z, Z, V, Y, Y, X]]]) await ev(PREPARA, ...a);
  const abrir = async (id) => { for (let n = 0; n < 60 && await ev(() => !!L && (fila.pendente || enviando)); n++) await espera(100); await ev((id) => abrirLiga(id), id); await espera(350); if (!(await ev((id) => L.id === id, id))) throw new Error('não abriu ' + id); await ev(() => { tab = 'Mata-mata'; RSEL = 'todos'; render(); }); await espera(120); };
  const pend = () => ev(() => { const l = listsGeneral(), c = FORMATS[capacity()].counts; return l.map((x, k) => c[k] > 0 && pending('r' + k, x, c[k]) ? k + 1 : '').join(''); });
  const txt = () => ev(() => document.querySelector('#main').innerText);
  const duplas = () => ev(() => classificadosGerais().duos.map((d) => [...d].sort((a, b) => a - b).join('+')).join(' '));

  // empatados nos lugares 1 e 2: já são a dupla 1
  await abrir('par');
  check('empate que já é dupla: nada pendente e chave liberada', (await pend()) === '' && await ev(() => !!chavePronta()), await pend());
  check('empate que já é dupla: tela identifica a dupla e não pede desempate', await ev(() => { const t = [...document.querySelectorAll('.tie-dupla')].map((x) => x.innerText); return t.length === 4 && t[0].includes('Atleta 00') && t[0].includes('Atleta 04') && t[0].includes('Dupla 1') && t.every((x) => x.includes('não precisa desempatar')) && !document.querySelector('.tie-pending, .highlight-tie, .tie-dupla button'); }), (await txt()).slice(0, 900));
  await (await page.evaluateHandle(() => document.querySelector('.tie-dupla').closest('section'))).screenshot({ path: SAIDA + '/dupla-empatada.png' });
  const d1 = await duplas();
  check('a ordem entre os dois não muda nenhuma dupla', await ev(() => { const base = JSON.stringify(classificadosGerais().duos.map((d) => [...d].sort())); return listsGeneral().every((l, k) => blocks(l).filter((b) => b.length === 2).every((b) => [b, [...b].reverse()].every((o) => { const s = S.breaks; S.breaks = { ...s, [key('r' + k, b)]: o.map((x) => x.i) }; const r = JSON.stringify(classificadosGerais().duos.map((d) => [...d].sort())); S.breaks = s; return r === base; }))); }), d1);
  check('Classificação: os 16 aparecem como classificados', await ev(() => [...situacaoClassificacao().values()].every((x) => x.st === 'in')));
  await ev(() => { tab = 'Chave'; render(); }); await espera(100);
  check('Chave: sem "Definir empate" e sem prévia', !/Definir empate|Prévia da chave/.test(await txt()));

  // empatados nos lugares 2 e 3: cairiam em duplas diferentes, então precisa
  await abrir('meio');
  check('empate entre duplas diferentes continua pedindo desempate', (await pend()).includes('1') && await ev(() => !chavePronta() && !!document.querySelector('.tie-pending')), await pend());
  await ev(() => { let g = 0; while (g++ < 20 && document.querySelector('.tie-pending button')) document.querySelector('.tie-pending button').click(); }); await espera(200);
  check('resolvidos os que precisam, a chave é liberada', await ev(() => !!chavePronta()));

  // quatro empatados: escolhidos os dois primeiros, os outros dois já são a outra dupla
  await abrir('quatro');
  const passos = await ev(() => { const r = []; for (let n = 0; n < 2; n++) { const l = listsGeneral()[0], b = blocks(l)[0]; r.push(pending('r0', l, 4)); chooseTie(key('r0', b), [0, 4, 8, 12].find((i) => !order('r0', b).includes(i))); } r.push(pending('r0', listsGeneral()[0], 4)); return r.join(); });
  check('quatro empatados: bastam duas escolhas', passos === 'true,true,false', passos);
  check('quatro empatados: mostra a ordem e a dupla que sobrou, e dá para refazer', await ev(() => { const t = document.querySelector('.tie-ok'); return !!t && t.innerText.includes('Atleta 08') && t.innerText.includes('Atleta 12') && t.innerText.includes('Dupla 2') && !!t.querySelector('button'); }), await ev(() => (document.querySelector('.tie-ok') || {}).innerText));
  check('quatro empatados: duplas 0+4 e 8+12', await ev(() => { let g = 0; while (g++ < 40 && document.querySelector('.tie-pending button')) document.querySelector('.tie-pending button').click(); return classificadosGerais().duos.slice(0, 2).map((d) => [...d].sort((a, b) => a - b).join('+')).join(); }) === '0+4,8+12');

  // 20 atletas: 5 primeiros, então os segundos começam no lugar 6 (o par muda)
  await abrir('vinte');
  check('20 atletas: mesmo empate precisa nos 1º e nos 3º, mas não nos 2º', await ev(() => { const e = listsGeneral().map((l, k) => blocks(l).filter((b) => b.length === 2).map((b) => l.indexOf(b[0]) + ':' + faltaDesempate('r' + k, l, b)).join('/')); return e[0] === '1:true' && listsGeneral().slice(0, 3).every((l, k) => blocks(l).filter((b) => b.length === 2).every((b) => faltaDesempate('r' + k, l, b) === ((k * 5 + l.indexOf(b[0])) % 2 === 1))) && e.some((x) => x.includes('false')); }), await ev(() => listsGeneral().map((l, k) => blocks(l).filter((b) => b.length === 2).map((b) => l.indexOf(b[0]) + ':' + faltaDesempate('r' + k, l, b)).join('/')).join(' | ')));

  // 24 atletas: 4 vagas de terceiro; empate que cruza a linha de corte sempre precisa
  await abrir('corte');
  check('empate na linha de corte continua pedindo desempate', await ev(() => { const l = listsGeneral()[2]; return blocks(l).filter((b) => b.length > 1 && l.indexOf(b[0]) < 4 && l.indexOf(b[0]) + b.length > 4).every((b) => faltaDesempate('r2', l, b)) && blocks(l).some((b) => b.length > 1 && l.indexOf(b[0]) < 4 && l.indexOf(b[0]) + b.length > 4); }), await ev(() => listsGeneral()[2].map((x) => [x.i, x.w, x.s, x.f].join('/')).join(' ')));

  // dentro do grupo a posição vale pontos: sempre precisa
  check('empate dentro do grupo nunca é dispensado', await ev(() => { const v = S.scores; S.scores = { ...v, '0-0': [6, 1], '0-1': [6, 1], '0-2': [6, 1] }; const r = groupPending(); S.scores = v; return r; }));
  check('sem erros de script', erros.length === 0, erros.join());
} catch (e) { falhas.push('erro no teste → ' + e.message); }
await browser.close(); srv.close();
console.log('OK: ' + ok.length); falhas.forEach((f) => console.log('FALHA ' + f));
