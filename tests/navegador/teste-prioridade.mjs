// Prioridade nas vagas da etapa (7.32.0): etiquetas na seleção, painel por grupo e quem entra com a lista cheia.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8862;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-pri-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// 42 membros (m0..m41), dois convidados (cv: nunca chega na semi; cs: chega na semi na 1ª etapa), m5 lesionado.
// 2026 encerrada: ordem m0..m41. 2027: "0ª Temporada" encerrada só com m0 e m1; 1ª Temporada em andamento com 3 etapas finalizadas.
const PREPARA = () => {
  const agora = new Date().toISOString();
  for (let i = 0; i < 42; i++) __db.atletas['m' + i] = { id: 'm' + i, nome: 'Membro ' + String(i).padStart(2, '0'), apelido: null, situacao: 'membro', observacoes: null, versao: 1, atualizado_em: agora };
  Object.assign(__db.atletas.m5, { lesionado: true, observacoes: 'joelho volta em marco' });
  __db.atletas.cv = { id: 'cv', nome: 'Caio Convidado', apelido: null, situacao: 'convidado', observacoes: null, versao: 1, atualizado_em: agora };
  __db.atletas.cs = { id: 'cs', nome: 'Semi Convidado', apelido: null, situacao: 'convidado', observacoes: null, versao: 1, atualizado_em: agora };
  const lin = (ids) => ids.map((id, k) => ({ pos: k + 1, nome: __db.atletas[id].nome, atleta_id: id, pontos: 200 - k, bruto: 200 - k, games: 50, saldo: 1, vitorias: 2, rod: [[200 - k, 20, 1, 2]], desc: [] }));
  const base = { regras: { etapas: 10 }, dados: {}, publica: false, versao: 1, atualizado_em: agora, criado_em: agora };
  __db.temporadas.e26 = { ...base, id: 'e26', nome: '3ª Temporada 2026', inicio: '2026-03-01', status: 'encerrada', classificacao: { origem: 'planilha', rodadas: 1, linhas: lin(Array.from({ length: 42 }, (_, i) => 'm' + i)) } };
  __db.temporadas.e27 = { ...base, id: 'e27', nome: '0ª Temporada 2027', inicio: '2027-01-01', status: 'encerrada', classificacao: { origem: 'planilha', rodadas: 1, linhas: lin(['m0', 'm1']) } };
  __db.temporadas.t27 = { ...base, id: 't27', nome: '1ª Temporada 2027', inicio: '2027-01-10', status: 'andamento' };
  const etapa = (n, data, conv0) => {
    const ids = Array.from({ length: 16 }, (_, i) => 'm' + i); ids[3] = 'cv'; if (conv0) ids[0] = 'cs';
    const scores = {}; for (let g = 0; g < 4; g++) { scores[g + '-0'] = [6, 0]; scores[g + '-1'] = [6, 2]; scores[g + '-2'] = [6, 4]; }
    const dados = { names: ids.map((id) => __db.atletas[id].nome), ids, scores,
      breaks: { 'r0:0,4,8,12': [0, 4, 8], 'r1:1,5,9,13': [1, 5, 9], 'r2:2,6,10,14': [2, 6, 10], 'r3:3,7,11,15': [3, 7, 11] },
      finals: { q1: [6, 1], q2: [2, 6], q3: [6, 3], q4: [6, 2], s1: [6, 4], s2: [3, 6], f: [7, 5], t: [6, 2] }, drawn: true, status: 'ended' };
    __db.ligas['et' + n] = { id: 'et' + n, nome: 'Etapa ' + n, data, status: 'finalizada', etapa: null, temporada_id: 't27', etapa_numero: n, participantes: 16, versao: 1, atualizado_em: agora, criado_em: agora, excluida_em: null, dados };
  };
  etapa(1, '2027-01-12', true); etapa(2, '2027-01-19', false); etapa(3, '2027-01-26', false);
};
try {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 });
  const erros = []; page.on('pageerror', (e) => erros.push(e.message)); const dialogos = []; let aceita = true; page.on('dialog', (d) => { dialogos.push(d.message()); aceita ? d.accept() : d.dismiss(); });
  await page.evaluateOnNewDocument(MOCK);
  await page.evaluateOnNewDocument(() => { window.__anoHoje = 2027; });
  const ev = (f, ...a) => page.evaluate(f, ...a);
  await page.goto(`http://127.0.0.1:${PORTA}/index.html`); await espera(400);
  await ev(PREPARA);
  // etapa 4 aberta: 13 titulares, 2 reservas (m38, m39) e o convidado cv; ordem de chegada embaralhada
  await ev(() => {
    const nome = (id) => __db.atletas[id].nome, ids = ['cv', 'm38', 'm39', ...Array.from({ length: 13 }, (_, i) => 'm' + (i + 10))];
    __db.ligas.et4 = { ...__db.ligas.et3, id: 'et4', nome: 'Etapa 4', data: '2027-02-02', etapa_numero: 4, status: 'preparacao', etapa: 'cadastro', dados: { names: ids.map(nome), ids, scores: {}, finals: {}, breaks: {}, drawn: false, status: 'draft', suplentes: [] } };
    __db.fin.rodadas.et4 = { liga_id: 'et4', liga_nome: 'Etapa 4', inscricao_centavos: null };
    __db.fin.inscricoes['et4|m39'] = { liga_id: 'et4', chave: 'm39', nome: nome('m39'), atleta_id: 'm39', status: 'pago', valor_centavos: 5000, pago_hora: '2027-01-30T10:00:00.000Z' };
    __db.fin.inscricoes['et4|m20'] = { liga_id: 'et4', chave: 'm20', nome: nome('m20'), atleta_id: 'm20', status: 'pago', valor_centavos: 5000, pago_hora: '2027-01-30T11:00:00.000Z' };
    lista = []; return carregarLista().then(() => carregarTemporadas()); }); await espera(400);
  await ev(() => abrirLiga('et4')); await espera(800);
  await ev(() => { tab = 'Atletas'; render(); }); await espera(200);
  const etiqueta = (nome) => ev((nome) => { const l = [...document.querySelectorAll('.sel-item')].find((x) => x.innerText.trim().startsWith(nome)); return l ? [...l.querySelectorAll('.chip')].map((c) => c.innerText).join() : 'ausente'; }, nome);
  check('seleção: titular, reserva, convidado e lesionado com etiqueta', (await etiqueta('Membro 07')) === 'titular' && (await etiqueta('Membro 40')) === 'reserva' && (await etiqueta('Caio')) === 'convidado' && (await etiqueta('Membro 05')) === 'lesionado', [await etiqueta('Membro 07'), await etiqueta('Membro 40'), await etiqueta('Caio'), await etiqueta('Membro 05')].join());
  await page.screenshot({ path: SAIDA + '/prioridade-selecao.png', fullPage: true });
  const painel = () => ev(() => { tab = 'Painel'; DOBRAS.add('inscritos'); render(); const d = [...document.querySelectorAll('details')].find((x) => x.querySelector('.inscritos')); return [...d.querySelectorAll('h3, .inscritos > div')].map((x) => { const c = x.cloneNode(true); c.querySelectorAll('select,.pg-hora').forEach((s) => s.remove()); return c.textContent.replace(/\s+/g, ' ').trim(); }); });
  let p = await painel();
  check('painel: Titulares (13), Reservas (2), Convidados (1), numeração seguida', p[0] === 'Titulares (13)' && p[14] === 'Reservas (2)' && p[17] === 'Convidados (1)' && p[18] === '16 • Caio Convidado' && p[19] === 'Suplentes (0/4)', p.join(' / '));
  check('painel: dentro do grupo, quem pagou primeiro', p[1] === '01 • Membro 20' && p[2] === '02 • Membro 10' && p[15] === '14 • Membro 39' && p[16] === '15 • Membro 38', p.join(' / '));
  const estado = () => ev(() => ({ sel: S.ids.join(), sup: sups().map((x) => x.id).join() }));
  // lista cheia: titular novo toma a vaga do convidado
  await ev(() => { tab = 'Atletas'; render(); toggleAtleta('m1'); }); await espera(200);
  let e = await estado();
  check('lista cheia: titular entra e o convidado vira suplente', e.sel.includes('m1,') || e.sel.endsWith('m1'), JSON.stringify(e)); check('convidado foi para suplente, com confirmação', e.sup === 'cv' && dialogos.at(-1).includes('Entra na lista: Membro 01 (titular)') && dialogos.at(-1).includes('Passa para suplente: Caio Convidado (convidado)'), JSON.stringify(e) + dialogos.at(-1));
  await ev(() => toggleAtleta('m2')); await espera(200); e = await estado();
  check('próximo a ceder: reserva que não pagou (m38), não a que pagou', !e.sel.includes('m38') && e.sel.includes('m39') && e.sup === 'm38,cv', JSON.stringify(e));
  await ev(() => toggleAtleta('m3')); await espera(200); e = await estado();
  check('só sobrou reserva que pagou: vaga garantida, titular vira suplente', e.sel.includes('m39') && e.sup.split(',').includes('m3'), JSON.stringify(e));
  p = await painel(); let i = p.findIndex((x) => x.startsWith('Suplentes'));
  check('suplentes em ordem: titular, reserva, convidado, com etiqueta', p.slice(i + 1, i + 5).join('/') === 'S1 • Membro 03 titular/S2 • Membro 38 reserva/S3 • Caio Convidado convidado/S4 • (vago)', p.slice(i).join('/'));
  await page.screenshot({ path: SAIDA + '/prioridade-painel.png', fullPage: true });
  await ev(() => toggleAtleta('m10')); await espera(200); e = await estado();
  check('alguém saiu: sobe o suplente titular', e.sel.includes('m3') && !e.sel.includes('m10') && e.sup === 'm38,cv', JSON.stringify(e));
  // suplentes cheios: reserva tira o convidado da fila; cancelar não muda nada
  await ev(() => toggleAtleta('m40')); await ev(() => toggleAtleta('m41')); await espera(200);
  aceita = false; const antes = JSON.stringify(await estado()); await ev(() => toggleAtleta('m10')); await espera(200);
  check('cancelar a confirmação: nada muda', JSON.stringify(await estado()) === antes && dialogos.at(-1).includes('Sai da lista: Caio Convidado'), dialogos.at(-1));
  aceita = true; await ev(() => toggleAtleta('m10')); await espera(200); e = await estado();
  check('suplentes cheios: titular entra na fila e o convidado sai', e.sup.split(',')[0] === 'm10' && !e.sup.includes('cv') && e.sup.split(',').length === 4, JSON.stringify(e));
  check('seleção: convidado bloqueado com tudo cheio; titular continua liberado', await ev(() => { tab = 'Atletas'; render(); const d = (n) => [...document.querySelectorAll('.sel-item')].find((x) => x.innerText.trim().startsWith(n)).querySelector('input').disabled; return d('Caio') && !d('Membro 04'); }));
  // aumentar e diminuir
  await ev(() => setCapacity(20, { value: '' })); await espera(200); await ev(() => toggleAtleta('cs')); await ev(() => setCapacity(16, { value: '' })); await espera(200); e = await estado();
  check('diminuir a quantidade: ficam titulares e quem pagou', e.sel.split(',').every((x) => x === 'm39' || +x.slice(1) < 36) && e.sel.includes('m39'), JSON.stringify(e));
  // colar lista maior que as vagas
  await ev(() => { S.suplentes = []; S.names = Array(16).fill(''); S.ids = Array(16).fill(null); abrirColarLista(); $('clTexto').value = ['Caio Convidado', 'Membro 38', ...Array.from({ length: 17 }, (_, i) => 'Membro ' + String(i + 10))].join('\n'); return aplicarColarLista(); }); await espera(300); e = await estado();
  check('colar lista: 16 titulares entram; suplentes = titular, reserva, convidado', e.sel.split(',').every((x) => /^m(1\d|2\d)$/.test(x)) && e.sup === 'm26,m38,cv', JSON.stringify(e));
  // relâmpago: tudo como antes
  await ev(() => { __db.ligas.rel = { ...__db.ligas.et4, id: 'rel', nome: 'Rel', temporada_id: null, etapa_numero: null, versao: 1, dados: { names: ['cv', ...Array.from({ length: 15 }, (_, i) => 'm' + i)].map((x) => __db.atletas[x].nome), ids: ['cv', ...Array.from({ length: 15 }, (_, i) => 'm' + i)], scores: {}, finals: {}, breaks: {}, drawn: false, status: 'draft' } }; return abrirLiga('rel'); }); await espera(600);
  await ev(() => toggleAtleta('m20')); await espera(200); e = await estado(); p = await painel();
  check('relâmpago: sem prioridade, ordem de chegada e lista única', e.sel.startsWith('cv,') && e.sup === 'm20' && p[0] === '01 • Caio Convidado', JSON.stringify(e) + p[0]);
  // consulta
  await ev(() => abrirConsulta()); await espera(600); await ev(() => abrirEtapaPublica('et4')); await espera(500);
  check('consulta: mesmos grupos e a mesma fila de suplentes', await ev(() => { const h = [...document.querySelectorAll('#main h3')].map((x) => x.innerText); return h.includes('Titulares') && h.includes('Suplentes') && suplentesOrdem().map((x) => x.n).join() === 'Membro 26,Membro 38,Caio Convidado'; }));
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
