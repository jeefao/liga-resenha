// "Como funciona esta rodada" (consulta e Painel), regulamento da temporada e backup completo.
import http from 'node:http';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8808;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const tmp = mkdtempSync(join(tmpdir(), 'lr6-reg-'));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: join(tmp, 'perfil') });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const URL0 = `http://127.0.0.1:${PORTA}/index.html`;
const PDF = join(tmp, 'Regulamento Teste.pdf'); writeFileSync(PDF, '%PDF-1.4\n%teste do regulamento\n');
try {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 });
  const erros = [], dialogos = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => { dialogos.push(d.message()); d.accept(); });
  await page.evaluateOnNewDocument(MOCK);
  const ev = (f, ...a) => page.evaluate(f, ...a);
  const main = () => ev(() => document.getElementById('main').innerText);
  const prepara = () => ev(() => {
    const vazio = { names: ['Bia Teste', 'Caio Nome', ...Array(18).fill('')], ids: Array(20).fill(null), scores: {}, finals: {}, breaks: {} };
    __db.temporadas.t1 = { id: 't1', nome: 'Temporada Reg', inicio: '2027-01-01', status: 'andamento', regras: { etapas: 10, dobradas: [5], especiais: [3] }, dados: {}, publica: false, versao: 1, atualizado_em: new Date().toISOString(), criado_em: new Date().toISOString() };
    const base = { participantes: 20, status: 'preparacao', etapa: 'cadastro', versao: 1, temporada_id: 't1', excluida_em: null, atualizado_em: new Date().toISOString() };
    __db.ligas.e3 = { ...base, id: 'e3', nome: 'Etapa 3', data: '2027-03-01', etapa_numero: 3, dados: JSON.parse(JSON.stringify(vazio)) };
    __db.ligas.e5 = { ...base, id: 'e5', nome: 'Etapa 5', data: '2027-05-01', etapa_numero: 5, dados: JSON.parse(JSON.stringify(vazio)) };
    __db.ligas.r1 = { ...base, id: 'r1', nome: 'Relâmpago X', data: '2027-02-01', temporada_id: null, etapa_numero: null, participantes: 16, dados: { names: Array(16).fill(''), ids: Array(16).fill(null), scores: {}, finals: {}, breaks: {} } };
    __db.atletas['atl-bia'] = { id: 'atl-bia', nome: 'Bia Teste', apelido: null, situacao: 'membro', observacoes: null, versao: 1, atualizado_em: new Date().toISOString() };
    __db.contas['bia@teste.local'] = { id: 'u-bia', email: 'bia@teste.local', senha: 'bia123' };
    __db.acessos['u-bia'] = { user_id: 'u-bia', email: 'bia@teste.local', nome_informado: 'Bia Teste', atleta_id: 'atl-bia', status: 'aprovado', criado_em: new Date().toISOString() };
  });

  // ---- ADM: Painel da etapa especial
  await page.goto(URL0); await espera(200); await prepara();
  await ev(() => Promise.all([carregarLista(), carregarTemporadas()])); await espera(400);
  await ev(() => abrirLiga('e3')); await espera(500); await ev(() => { tab = 'Painel'; render(); }); await espera(200);
  let t = await main();
  check('Painel: blocos com seta começam fechados', t.includes('Como funciona esta rodada') && await ev(() => [...document.querySelectorAll('#main details')].length >= 3 && [...document.querySelectorAll('#main details')].every((d) => !d.open)));
  await ev(() => { tab = 'Painel'; ['resumo', 'fluxo', 'inscritos'].forEach((k) => DOBRAS.add(k)); render(); }); await espera(200); t = await main();
  check('Painel: 20 atletas, 5 grupos, regra dos classificados', t.includes('20 atletas em 5 grupos de 4') && t.includes('3 melhores de cada grupo + melhor quarto'), t.slice(0, 800));
  check('Painel: etapa 3 é especial e tem confronto direto e pontos', t.includes('Etapa especial') && t.includes('confronto direto') && t.includes('Pontos para o ranking:') && /1º\s*\+12\s*2º\s*\+10\s*3º\s*\+7\s*4º\s*\+5/.test(t), t.slice(0, 1500));
  await page.screenshot({ path: SAIDA + '/resumo-rodada-adm.png', fullPage: true });
  await ev(() => abrirLiga('e5')); await espera(500); await ev(() => { tab = 'Painel'; ['resumo', 'fluxo', 'inscritos'].forEach((k) => DOBRAS.add(k)); render(); }); await espera(200);
  t = await main();
  check('Painel: etapa 5 vale o dobro e não é especial', t.includes('esta etapa vale o dobro') && !t.includes('Etapa especial'));
  await ev(() => abrirLiga('r1')); await espera(500); await ev(() => { tab = 'Painel'; ['resumo', 'fluxo', 'inscritos'].forEach((k) => DOBRAS.add(k)); render(); }); await espera(200);
  t = await main();
  check('Painel: relâmpago sem pontos e sem confronto direto', t.includes('Rodada relâmpago') && !t.includes('Pontos para o ranking') && !t.includes('confronto direto') && t.includes('Todos os atletas avançam'.toLowerCase()), t.slice(0, 1200));

  // ---- ADM: regulamento da temporada
  await ev(() => abrirTemporada('t1')); await espera(500); await ev(() => { tTab = 'Regulamento'; render(); }); await espera(400);
  t = await main();
  check('ADM: aba Regulamento vazia com editor', t.includes('ainda não foi publicado') && await ev(() => !!document.getElementById('regTexto')));
  await ev(() => { document.getElementById('regTexto').value = '# Inscrição\nValor por etapa definido pela organização.\n\n- Pagamento até a véspera\n- Sem reembolso'; salvarRegTexto(); }); await espera(400);
  t = await main();
  check('ADM: texto salvo só depois da resposta, com título e lista', dialogos.includes('Regulamento salvo.') && await ev(() => document.querySelector('.regulamento h3').innerText === 'Inscrição' && document.querySelectorAll('.regulamento li').length === 2), dialogos.join('|'));
  const inp = await page.$('#regPdf'); await inp.uploadFile(PDF); await espera(600);
  t = await main();
  check('ADM: PDF importado aparece com o nome e o botão de abrir', t.includes('PDF atual: Regulamento Teste.pdf') && t.includes('Abrir o regulamento em PDF'), t.slice(0, 1200));
  await page.screenshot({ path: SAIDA + '/regulamento-adm.png', fullPage: true });

  // ---- ADM: backup completo
  const baixado = await ev(async () => { let n = null, o = null; const orig = baixarJSON; baixarJSON = (a, b) => { n = a; o = b; }; await exportarBackup(); baixarJSON = orig; return { n, formato: o && o.formato, regs: o && o.regulamentos.length }; });
  check('backup completo: baixa o arquivo com regulamento', /^liga-resenha-backup-completo-\d{4}-\d{2}-\d{2}\.json$/.test(baixado.n) && baixado.formato === 'liga-resenha-v6-backup' && baixado.regs === 1, JSON.stringify(baixado));
  await ev(() => sairDaTemporada()); await espera(400);
  await ev(() => { DOBRAS.add('backup'); render(); }); await espera(100);
  t = await main();
  check('início: mostra a data do último backup', t.includes('Baixar backup completo') && /Último neste aparelho: \d{2}\/\d{2}/.test(t), t.slice(-1500));

  // ---- consulta: atleta aprovada
  await ev(() => localStorage.setItem('mock:sessao', 'nenhuma')); await page.reload(); await espera(200); await prepara();
  await ev(() => { __db.regulamentos = { t1: { texto: '# Inscrição\nValor por etapa.', pdf: btoa('%PDF-1.4 x'), pdf_nome: 'r.pdf', atualizado_em: new Date().toISOString() } }; });
  await ev(async () => { const { data } = await sb.auth.signInWithPassword({ email: 'bia@teste.local', password: 'bia123' }); usuario = data.user; verificarAcesso(); }); await espera(600);
  await ev(() => abrirConsulta()); await espera(500);
  await ev(() => abrirTemporadaPublica('t1')); await espera(300);
  check('consulta: temporada tem a aba Regulamento', await ev(() => [...document.querySelectorAll('#nav button')].some((b) => b.innerText === 'Regulamento')));
  await ev(() => { pTab = 'Regulamento'; render(); }); await espera(400);
  t = await main();
  check('consulta: regulamento em texto, botão do PDF e sem editor', t.includes('Inscrição') && t.includes('Abrir o regulamento em PDF') && await ev(() => !document.getElementById('regTexto') && !document.querySelector('#main textarea')), t.slice(0, 600));
  await page.screenshot({ path: SAIDA + '/regulamento-consulta.png', fullPage: true });
  await ev(() => { DOBRAS.add('resumo'); abrirEtapaPublica('e3'); }); await espera(400);
  t = await main();
  check('consulta: etapa mostra "Como funciona esta rodada" com a etapa especial', t.includes('Como funciona esta rodada') && t.includes('Etapa especial') && t.includes('Atletas confirmados'), t.slice(0, 800));
  await page.screenshot({ path: SAIDA + '/resumo-rodada-consulta.png', fullPage: true });
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
