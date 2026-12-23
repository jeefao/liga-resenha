// Desempate manual (7.33.0): ranking da temporada e Ranking Geral, legenda e critérios.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8864;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-des-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));


const PREPARA = () => {
  const agora = new Date().toISOString(), base = { regras: { etapas: 6, dobradas: [2], descartes: 1 }, dados: {}, publica: false, visivel: true, versao: 1, atualizado_em: agora, criado_em: agora };
  for (let i = 0; i < 16; i++) __db.atletas['m' + i] = { id: 'm' + i, nome: 'Atleta ' + String(i).padStart(2, '0'), apelido: null, situacao: 'membro', observacoes: null, versao: 1, atualizado_em: agora };
  __db.temporadas.t27 = { ...base, id: 't27', nome: '1ª Temporada 2027', inicio: '2027-01-10', status: 'andamento' };
  const ids = Array.from({ length: 16 }, (_, i) => 'm' + i), scores = {};
  for (let g = 0; g < 4; g++) { scores[g + '-0'] = [6, 0]; scores[g + '-1'] = [6, 2]; scores[g + '-2'] = [6, 4]; }
  __db.ligas.et1 = { id: 'et1', nome: 'Etapa 1', data: '2027-01-12', status: 'sorteada', visivel: true, etapa: null, temporada_id: 't27', etapa_numero: 1, participantes: 16, versao: 1, atualizado_em: agora, criado_em: agora, excluida_em: null, dados: { names: ids.map((id) => __db.atletas[id].nome), ids, scores, breaks: {}, finals: {}, drawn: true, status: 'drawn' } };
};
try {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 });
  const erros = [], avisos = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => { avisos.push(d.message()); d.accept(); });
  await page.evaluateOnNewDocument(MOCK); await page.evaluateOnNewDocument(() => { window.__anoHoje = 2027; });
  const ev = (f, ...a) => page.evaluate(f, ...a);
  await page.goto(`http://127.0.0.1:${PORTA}/index.html`); await espera(400);
  await ev(PREPARA); await ev(async () => { await carregarLista(); await abrirTemporada('t27'); }); await espera(700);
  const txt = (s) => ev((s) => (document.querySelector(s) || {}).innerText || '', s);
  check('admin: bloco Desempate manual aparece no Ranking com o total de empates', /Desempate manual/.test(await txt('.des')) && /empates abertos/.test(await txt('.des')), await txt('.des'));
  await ev(() => { DOBRAS.add('desempates'); render(); }); await espera(150);
  check('dois rankings: temporada e Ranking Geral do ano', (await txt('.des')).includes('Ranking da temporada') && (await txt('.des')).includes('Ranking Geral de 2027'));
  await (await page.$('.des')).screenshot({ path: SAIDA + '/desempate-manual.png' });
  const antes = await ev(() => { const e = empatesDe('t').abertos[0]; return { pos: e.l[0].pos, ids: e.l.map((x) => x.id) }; });
  const alvo = [...antes.ids].reverse();
  const marca = async (tp, ids) => { for (const id of ids.slice(0, -1)) { await ev((tp, id) => { const k = empatesDe(tp).abertos.findIndex((e) => e.l.some((x) => x.id === id)); marcarDesempate(tp, k, id); }, tp, id); await espera(40); } };
  await marca('t', alvo);
  check('antes de salvar nada muda no servidor', await ev(() => !((__db.temporadas.t27.dados || {}).desempates || []).length));
  // falha do servidor: não confirma nem perde a ordem montada
  await ev(() => { window.__rpc = sb.rpc; sb.rpc = async (n, p) => n === 'salvar_temporada' ? { data: null, error: { message: 'falhou' } } : window.__rpc.call(sb, n, p); return salvarDesempate(); }); await espera(100);
  check('servidor recusou: avisa, não salva e mantém a ordem na tela', avisos.some((a) => a.startsWith('Não foi salvo')) && await ev(() => !!DES && empatesDe('t').feitos.length === 0), avisos.join());
  await ev(() => { sb.rpc = window.__rpc; });
  await ev(() => [...document.querySelectorAll('.des button')].find((b) => b.innerText === 'SALVAR ORDEM').click()); await espera(300);
  const pos = (ids) => ev((ids) => ids.map((id) => calcularRanking().linhas.find((x) => x.id === id).pos), ids);
  check('salvo: posições seguidas na ordem escolhida', (await pos(alvo)).join() === alvo.map((_, k) => antes.pos + k).join(), (await pos(alvo)).join());
  check('mostra Resolvido com Refazer', /Resolvido/.test(await txt('.des')) && /Refazer/.test(await txt('.des')));
  // Ranking Geral
  const g = await ev(() => empatesDe('g').abertos[0].l.map((x) => x.id)), ga = [...g].reverse();
  await marca('g', ga); await ev(() => salvarDesempate()); await espera(200);
  check('Ranking Geral: ordem gravada na temporada', await ev(() => __db.temporadas.t27.dados.desempates_geral.length === 1 && __db.temporadas.t27.dados.desempates.length === 1));
  // consulta do atleta
  await ev(() => abrirConsulta()); await espera(700); await ev(() => { irSecaoPublica('geral'); RG_ANO = '2027'; render(); }); await espera(200);
  const ordemG = await ev((ids) => [...document.querySelectorAll('.rg-linha .rg-nome')].map((x) => x.innerText.trim()).filter((n) => ids.map((id) => __db.atletas[id].nome).includes(n)), ga);
  check('consulta: Ranking Geral segue a decisão', ordemG.join() === ga.map((id) => 'Atleta ' + id.slice(1).padStart(2, '0')).join(), ordemG.join());
  await ev(() => abrirTemporadaPublica('t27')); await espera(200);
  check('consulta: ranking da temporada segue a decisão e não mostra o bloco do admin', (await pos(alvo)).join() === alvo.map((_, k) => antes.pos + k).join() && !(await ev(() => !!document.querySelector('.des'))));
  const rk = await txt('.rk');
  check('ranking da temporada: legenda, como funciona e critérios', ['Legenda', 'vale o dobro', 'Riscado', 'Como funciona', 'Venceu de 6×0', 'Posição final no grupo', 'Se vencer, mais', 'Critérios de desempate', 'Mais games pró', 'a organização decide'].every((x) => rk.includes(x)), rk.slice(-900));
  check('cabe na largura do celular', await ev(() => document.documentElement.scrollWidth <= innerWidth));
  // números mudaram: a decisão cai
  await ev(() => abrirTemporada('t27')); await espera(600);
  const caiu = await ev((id) => { const antes = empatesDe('t').feitos.length; T.dados = { ...T.dados, ajustes: [{ id: 'aj', atleta_id: id, pontos: -1, motivo: 'x' }] }; const r = [antes, empatesDe('t').feitos.length]; delete T.dados.ajustes; return r; }, alvo[0]);
  check('pontos de alguém mudaram: a decisão deixa de valer', caiu.join() === '1,0', caiu.join());
  await ev(() => { DOBRAS.add('desempates'); render(); }); await ev(() => refazerDesempate('t', 0)); await espera(200);
  check('Refazer: voltam a empatar', new Set(await pos(alvo)).size === 1 && await ev(() => __db.temporadas.t27.dados.desempates.length === 0 && __db.temporadas.t27.dados.desempates_geral.length === 1));
  check('sem permissão de temporadas o bloco não aparece', await ev(() => { const m = meuAcesso; meuAcesso = { admin: true, dono: false, permissoes: ['placares'] }; const h = renderDesempates(); meuAcesso = m; return h === ''; }));
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
process.exit(0);
