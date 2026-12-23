// Administradores restritos: "Placares no dia da liga" e "só Financeiro" não veem o painel de administração.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8809;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-pl-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const URL0 = `http://127.0.0.1:${PORTA}/index.html`;
try {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 });
  const erros = [], dialogos = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => { dialogos.push(d.message()); d.accept(); });
  await page.evaluateOnNewDocument(MOCK);
  const ev = (f, ...a) => page.evaluate(f, ...a);
  const main = () => ev(() => document.getElementById('main').innerText);
  const entrarComo = async (perms) => {
    if (!page.url().startsWith('http')) await page.goto(URL0);
    await ev(() => localStorage.setItem('mock:sessao', 'p@teste')); await page.goto(URL0); await espera(150);
    await ev((perms) => {
      __db.atletas['atl-p'] = { id: 'atl-p', nome: 'Ajudante Teste', apelido: null, situacao: 'membro', observacoes: null, versao: 1, atualizado_em: new Date().toISOString() };
      Object.assign(__db.contas['p@teste'], { admin: true, permissoes: perms });
      __db.acessos['u-p@teste'] = { user_id: 'u-p@teste', email: 'p@teste', nome_informado: 'Ajudante Teste', atleta_id: 'atl-p', status: 'aprovado', criado_em: new Date().toISOString() };
      const nomes = Array.from({ length: 16 }, (_, i) => 'Jogador ' + (i + 1)), base = { participantes: 16, versao: 1, temporada_id: null, etapa_numero: null, excluida_em: null, atualizado_em: new Date().toISOString(), data: '2027-01-10' };
      __db.ligas.ls = { ...base, id: 'ls', nome: 'Liga Sorteada', status: 'andamento', etapa: 'grupos', dados: { names: nomes, ids: Array(16).fill(null), scores: {}, finals: {}, breaks: {}, drawn: true, status: 'drawn' } };
      __db.ligas.ln = { ...base, id: 'ln', nome: 'Liga Sem Sorteio', status: 'preparacao', etapa: 'cadastro', dados: { names: nomes, ids: Array(16).fill(null), scores: {}, finals: {}, breaks: {} } };
    }, perms);
    await ev(() => verificarAcesso()); await espera(500);
  };

  // ---- só "placares"
  await entrarComo(['placares']);
  let t = await main();
  check('placares: entra numa tela própria, sem o painel de administração', (await ev(() => view)) === 'inicio' && t.includes('Ligas para lançar placares') && !/Nova liga relâmpago|Temporadas|Lixeira|Backups|Atletas/.test(t), t.slice(0, 600));
  check('placares: só a liga sorteada aparece', t.includes('Liga Sorteada') && !t.includes('Liga Sem Sorteio'));
  check('placares: sem botão de Finanças', !(await ev(() => [...document.querySelectorAll('#main button')].some((b) => b.innerText === 'Finanças'))));
  await page.screenshot({ path: SAIDA + '/placares-inicio.png', fullPage: true });
  await ev(() => abrirLiga('ls')); await espera(500);
  const abas = await ev(() => [...document.querySelectorAll('#nav button')].map((b) => b.innerText).join(','));
  check('placares: só as abas Jogos, Grupos (presença), Classificação, Mata-mata e Chave', abas === 'Jogos,Grupos,Classificação,Mata-mata,Chave', abas);
  check('placares: sem Encerrar, Iniciar, Duplicar ou lixeira', !(await ev(() => !!document.querySelector('[onclick^="endLeague"],[onclick^="startLeague"],[onclick^="duplicarLiga"],[onclick^="moverParaLixeira"]'))));
  await page.type('[id="a0-0"]', '6'); await page.type('[id="b0-0"]', '3'); await espera(1500);
  check('placares: lança o placar e grava no servidor', JSON.stringify(await ev(() => __db.ligas.ls.dados.scores['0-0'])) === '[6,3]', JSON.stringify(await ev(() => __db.ligas.ls.dados.scores)) + ' ' + dialogos.join('|'));
  await page.screenshot({ path: SAIDA + '/placares-jogos.png', fullPage: true });
  const v = await ev(() => __db.ligas.ls.versao);
  await ev(() => { S.status = 'ended'; persist([{ tipo: 'teste', descricao: 'tentar encerrar' }]); }); await espera(600);
  check('placares: tentar encerrar é barrado e nada é gravado', (await ev(() => __db.ligas.ls.status)) === 'andamento' && (await ev(() => __db.ligas.ls.versao)) === v && dialogos.some((d) => d.includes('não tem permissão')), dialogos.join('|'));
  await ev(() => voltarInicio(true)); await espera(300);
  check('placares: voltar leva para a tela própria', (await main()).includes('Ligas para lançar placares'));

  // ---- só financeiro (ver e lançar)
  await entrarComo(['financeiro_lancar', 'financeiro_ver']);
  check('financeiro: entra direto nas Finanças', (await ev(() => view)) === 'financas' && (await ev(() => $('lifecycle').innerText)).includes('Finanças'));
  await ev(() => { view = 'inicio'; render(); }); await espera(200);
  t = await main();
  check('financeiro: início só com Finanças e consulta, sem ligas nem painel', t.includes('cuidar das finanças') && !/Ligas para lançar|Nova liga|Temporadas|Lixeira/.test(t) && await ev(() => [...document.querySelectorAll('#main button')].some((b) => b.innerText === 'Finanças')), t.slice(0, 500));
  await page.screenshot({ path: SAIDA + '/financeiro-inicio.png', fullPage: true });

  // ---- quem tem "ligas" continua com o painel completo
  await entrarComo(['ligas']);
  t = await main();
  check('ligas: continua vendo o painel de administração', t.includes('Nova liga relâmpago') && !t.includes('Ligas para lançar placares'), t.slice(0, 300));
  await ev(() => abrirLiga('ls')); await espera(500);
  check('ligas: todas as abas', (await ev(() => document.querySelectorAll('#nav button').length)) === 8);
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
