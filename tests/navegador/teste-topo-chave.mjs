// Lápis para editar nome e data, cabeçalho compacto, prévia da chave com "Definir empate" e aba Painel na consulta.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8816;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-tc-')) });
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
    const agora = new Date().toISOString(), nomes = Array.from({ length: 16 }, (_, i) => 'Atleta ' + String(i + 1).padStart(2, '0'));
    const base = { participantes: 16, versao: 1, temporada_id: null, etapa_numero: null, excluida_em: null, atualizado_em: agora };
    __db.ligas.pr = { ...base, id: 'pr', nome: 'Rel Prep', data: '2026-12-07', status: 'preparacao', etapa: 'cadastro', dados: { names: nomes, ids: Array(16).fill(null), scores: {}, finals: {}, breaks: {} } };
    // grupo A: lado "a" vence os 3 jogos por 6-2 e 6-1 (sem empate); grupo B: lado "a" vence tudo por 6-4 → três empatados
    const sc = { '0-0': [6, 2], '0-1': [6, 1], '0-2': [6, 3], '1-0': [6, 4], '1-1': [6, 4], '1-2': [6, 4], '3-0': [6, 3] };
    __db.ligas.dr = { ...base, id: 'dr', nome: 'Rel Jogo', data: '2026-12-08', status: 'andamento', etapa: 'grupos', dados: { names: nomes, ids: Array(16).fill(null), scores: sc, finals: {}, breaks: {}, drawn: true, status: 'drawn', suplentes: [{ nome: 'Sup Um', id: null }] } };
  });
  await ev(() => abrirLiga('pr')); await espera(600);
  let t = await txt();
  check('topo da liga: sem "Não iniciada" e sem o texto de instrução', !t.includes('Não iniciada') && !t.includes('Cadastre ou revise') && t.includes('INICIAR LIGA') && t.includes('Em preparação'), t.slice(0, 500));
  check('topo da liga: botões na mesma linha do voltar', await ev(() => { const v = document.querySelector('#lifecycle .topo-linha'); return !!v && v.querySelector('.topo-acoes button') && v.innerText.includes('Minhas Ligas'); }));
  await page.screenshot({ path: SAIDA + '/topo-liga.png' });
  await ev(() => document.querySelector('#lifecycle .lapis').click()); await espera(200);
  check('lápis abre o formulário com nome e data', await ev(() => $('edNome').value === 'Rel Prep' && $('edData').value === '2026-12-07'));
  await ev(() => { __db.ligas.pr.versao = 99; $('edNome').value = 'Rel Nova'; document.getElementById('edSalvar').click(); }); await espera(400);
  check('conflito: avisa e não muda o nome na tela', (await ev(() => $('edMsg').textContent)).includes('outro aparelho') && (await ev(() => L.nome)) === 'Rel Prep');
  await ev(() => { __db.ligas.pr.versao = L.versao; $('edNome').value = '  Rel   Nova '; $('edData').value = '2026-12-14'; document.getElementById('edSalvar').click(); }); await espera(400);
  t = await txt();
  check('salvar: grava no servidor e só depois mostra', (await ev(() => __db.ligas.pr.nome + '|' + __db.ligas.pr.data)) === 'Rel Nova|2026-12-14' && t.includes('Rel Nova') && t.includes('14/12/2026') && !(await ev(() => !!$('edNome'))), t.slice(0, 400));
  check('salvar: registra no histórico', await ev(() => (window.__eventos || []).some((e) => e.tipo === 'liga_renomeada') && window.__eventos.some((e) => e.tipo === 'liga_data')));
  // prévia da chave
  await ev(() => abrirLiga('dr')); await espera(600);
  await ev(() => { tab = 'Chave'; render(); }); await espera(300);
  t = await txt();
  check('chave: prévia antes de terminar os grupos', t.includes('Prévia da chave') && t.includes('Atleta 01') && t.includes('Definir empate'), t.slice(t.indexOf('Prévia'), t.indexOf('Prévia') + 900).split(String.fromCharCode(10)).join(' ¦ '));
  await ev(() => { tab = 'Mata-mata'; render(); }); await espera(300);
  t = await txt();
  check('mata-mata: aviso dos jogos + prévia da chave', t.includes('Conclua os') && t.includes('Prévia da chave') && t.includes('Definir empate'));
  await page.screenshot({ path: SAIDA + '/previa-chave.png', fullPage: true });
  // troca sem W.O.
  await ev(() => { tab = 'Jogos'; render(); }); await espera(200);
  check('jogos: botão Substituir só nos grupos com jogo livre', (await ev(() => document.querySelectorAll('[onclick^="abrirSubstituir"]').length)) === 2);
  await ev(() => abrirSubstituir(2)); await espera(200);
  check('troca total: oferece o suplente e explica que pontua normal', (await txt()).includes('quem entra fica com a vaga inteira') && (await ev(() => [...$('sbEntra').options].some((o) => o.value === 's:0'))));
  await page.screenshot({ path: SAIDA + '/substituir.png' });
  const sai = await ev(() => +$('sbSai').value);
  await ev(() => { $('sbEntra').value = 's:0'; confirmarSubstituir(2); }); await espera(500);
  check('troca total: suplente fica com a vaga, sem placar e sem W.O.', await ev((p) => { const d = __db.ligas.dr.dados; return d.names[p] === 'Sup Um' && !(d.suplentes || []).length && !Object.keys(d.scores).some((k) => k.startsWith('2-')) && !(d.gsubs || []).length && !(d.wo && Object.keys(d.wo).length); }, sai));
  check('troca total: fica no histórico', await ev(() => (window.__eventos || []).some((e) => /Troca no Grupo C \(sem W\.O\.\)/.test(e.descricao))));
  await ev(() => abrirSubstituir(3)); await espera(200);
  check('troca no meio do grupo: entra a partir do jogo 2', (await txt()).includes('a partir do jogo 2'));
  await ev(() => { $('sbEntra').value = 'i:0'; confirmarSubstituir(3); }); await espera(500);
  check('troca no meio: vira substituto do jogo 2 em diante, sem W.O.', await ev(() => { const g = __db.ligas.dr.dados.gsubs || []; return g.length === 1 && g[0].jogo === 1 && g[0].entra === 0 && Object.keys(__db.ligas.dr.dados.scores).length === 7; }));
  await ev(() => abrirLiga('dr')); await espera(500);
  // consulta: aba Painel
  await ev(() => { PUB.relampagos = [__db.ligas.dr, __db.ligas.pr]; abrirEtapaPublica('dr'); }); await espera(400);
  check('consulta: abas começam por Painel', (await ev(() => [...document.querySelectorAll('#nav button')].map((b) => b.textContent).join())) === 'Painel,Grupos,Jogos,Classificação,Chave');
  t = await txt();
  check('consulta: Jogos sem atletas inscritos nem "Como funciona"', !t.includes('Atletas confirmados') && !t.includes('Como funciona esta rodada'));
  await ev(() => { tab = 'Painel'; render(); }); await espera(200);
  t = await txt();
  check('consulta: Painel com atletas e "Como funciona"', t.includes('Atletas confirmados') && t.includes('Atleta 16') && t.includes('Como funciona esta rodada') && !t.includes('Grupos ainda não sorteados'));
  await ev(() => abrirEtapaPublica('pr')); await espera(300);
  check('consulta sem sorteio: abre no Painel', (await ev(() => tab)) === 'Painel' && (await txt()).includes('Grupos ainda não sorteados'));
  // sair da conta: com alteração não salva, não sai; depois apaga as cópias do aparelho
  await ev(() => { localStorage.setItem('lr6:liga:xx', JSON.stringify({ pendente: true })); localStorage.setItem('lr6:atletas', '{"lista":[1]}'); localStorage.setItem('lr6:avisos-dispensado', 'true'); });
  dialogos.length = 0; await ev(() => sair()); await espera(300);
  check('sair com alteração não salva: avisa e continua na conta', dialogos.some((m) => m.includes('ainda não salvas')) && (await ev(() => !!usuario)));
  await ev(() => localStorage.removeItem('lr6:liga:xx')); await ev(() => sair()); await espera(400);
  check('sair: apaga as cópias guardadas, mantém só a preferência dos avisos', await ev(() => Object.keys(localStorage).filter((k) => k.startsWith('lr6:')).join() === 'lr6:avisos-dispensado' && !usuario && !atletas.length));
  check('CSP: página tem a regra de segurança', await ev(() => !!document.querySelector('meta[http-equiv="Content-Security-Policy"]')));
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
