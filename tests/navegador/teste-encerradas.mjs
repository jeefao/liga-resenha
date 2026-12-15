// Temporadas encerradas: classificação congelada na consulta (aba Temporadas), histórico no painel do atleta e tabela no admin.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8814;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-enc-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const URL0 = `http://127.0.0.1:${PORTA}/index.html`;
try {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 });
  const erros = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => d.accept());
  await page.evaluateOnNewDocument(MOCK);
  const ev = (f, ...a) => page.evaluate(f, ...a);
  const txt = () => ev(() => document.body.innerText);
  await page.goto(URL0); await espera(300);
  await ev(() => {
    const agora = new Date().toISOString();
    __db.atletas.aa = { id: 'aa', nome: 'Ana Teste', apelido: null, situacao: 'membro', observacoes: null, versao: 1, atualizado_em: agora };
    __db.atletas.bb = { id: 'bb', nome: 'Beto Antigo', apelido: null, situacao: 'inativo', observacoes: null, versao: 1, atualizado_em: agora };
    const c = (n) => ({ origem: 'planilha', rodadas: 3, conta_melhores: 2, dobradas: [3], linhas: [
      { pos: 1, nome: 'Ana Teste', atleta_id: 'aa', pontos: 40 + n, bruto: 50, games: 60, saldo: 12, vitorias: 9, rod: [[10, 20, 4, 3], [20, 22, 5, 4], [20 + n, 18, 3, 2]], desc: [0] },
      { pos: 2, nome: 'Beto Antigo', atleta_id: 'bb', pontos: 30, bruto: 30, games: 30, saldo: -2, vitorias: 4, rod: [null, [14, 16, -1, 2], [16, 14, -1, 2]], desc: [] }] });
    __db.temporadas.e1 = { id: 'e1', nome: '1ª Temporada 2026', inicio: '2026-01-10', status: 'encerrada', regras: { etapas: 3 }, dados: {}, publica: false, versao: 1, atualizado_em: agora, criado_em: agora, classificacao: c(1) };
    __db.temporadas.e2 = { id: 'e2', nome: '2ª Temporada 2026', inicio: '2026-05-10', status: 'encerrada', regras: { etapas: 3 }, dados: {}, publica: false, versao: 1, atualizado_em: agora, criado_em: agora, classificacao: c(2) };
  });
  await ev(() => abrirConsulta()); await espera(700);
  await ev(() => irSecaoPublica('temporadas')); await espera(300);
  check('consulta: Temporadas encerradas começa minimizada', await ev(() => { const d = document.querySelector('section.enc > details'); return !!d && !d.open && d.innerText.includes('Temporadas encerradas (2)'); }));
  await ev(() => { DOBRAS.add('encerradas'); render(); }); await espera(200);
  let t = await txt();
  check('consulta: bloco Temporadas encerradas com as duas', t.includes('Temporadas encerradas') && t.includes('1ª Temporada 2026') && t.includes('2ª Temporada 2026'), t.slice(0, 900));
  // aba Ranking Geral
  await ev(() => irSecaoPublica('geral')); await espera(300);
  check('aba Ranking Geral depois de Relâmpagos, só com o ranking', (await ev(() => [...document.querySelectorAll('button.pub')].map((b) => b.textContent).join())).includes('Relâmpagos,Ranking Geral') && !(await txt()).includes('Temporadas encerradas'));
  check('ranking geral: pódio com a soma das temporadas (Ana 83 em 6 etapas, Beto 60 em 4)', await ev(() => { const p = (n) => document.querySelector('.rg-p[data-pos="' + n + '"]'); return p(1).innerText.includes('Ana Teste') && p(1).innerText.includes('83') && p(1).innerText.includes('2 temporadas • 6 etapas') && p(2).innerText.includes('Beto Antigo') && p(2).innerText.includes('60') && p(2).innerText.includes('4 etapas'); }));
  await ev(() => { PSIT = { ...(PSIT || {}), atleta_id: 'bb' }; render(); }); await espera(200);
  check('ranking geral: mostra a sua posição e quanto falta', await ev(() => { const v = document.querySelector('.rg-voce'); return !!v && /2º\s*de 2/.test(v.innerText) && v.innerText.includes('faltam 23 para o 1º'); }));
  await ev(() => { PSIT.atleta_id = null; render(); }); await espera(200);
  await (await page.$('.ranking-geral')).screenshot({ path: SAIDA + '/ranking-geral.png' });
  await ev(() => irSecaoPublica('temporadas')); await espera(300);
  check('mostra a mais recente primeiro, com regras', t.includes('3 rodadas • contam as 2 melhores • rodada 3 vale o dobro'));
  check('tabela: F na falta, descartada apagada e total', await ev(() => { const l = [...document.querySelectorAll('.enc-tab tbody tr')]; return l.length === 2 && l[1].children[2].innerText === 'F' && l[0].children[2].classList.contains('enc-desc') && l[0].querySelector('.enc-tot').innerText === '42'; }));
  check('top 3 destacado', await ev(() => document.querySelector('.enc-tab tbody tr td').classList.contains('enc-top')));
  await page.screenshot({ path: SAIDA + '/encerradas-pontos.png', fullPage: true });
  await ev(() => [...document.querySelectorAll('.enc-abas button')].find((b) => b.innerText === '1ª Temporada 2026').click()); await espera(200);
  check('troca de temporada', (await ev(() => document.querySelector('.enc-tab tbody tr .enc-tot').innerText)) === '41');
  await ev(() => [...document.querySelectorAll('.enc-abas button')].find((b) => b.innerText === 'Games e vitórias').click()); await espera(200);
  t = await txt();
  check('games e vitórias: colunas e aviso do bônus', t.includes('Vit. + bônus') && t.includes('vitórias somadas aos bônus') && await ev(() => [...document.querySelectorAll('.enc-tab tbody tr')][1].innerText.replace(/\s+/g, ' ').trim() === '2 Beto Antigo 2 30 -2 4 30'));
  await page.screenshot({ path: SAIDA + '/encerradas-numeros.png', fullPage: true });
  // painel do atleta (inativo, só com histórico)
  await ev(() => [...document.querySelectorAll('.enc-tab a')].find((a) => a.innerText === 'Beto Antigo').click()); await espera(300);
  t = await txt();
  check('painel: atleta inativo com histórico abre e mostra as temporadas', t.includes('Beto Antigo') && t.includes('Temporadas encerradas') && t.includes('2º lugar de 2 • 2 rodada(s) • 30 games • saldo -2 • 4 vit. + bônus'), t.slice(0, 1200));
  check('painel: inativo aparece na lista de atletas', await ev(() => [...document.querySelectorAll('select.pub option')].some((o) => o.textContent === 'Beto Antigo')));
  // admin: temporada encerrada mostra a classificação congelada
  await ev(() => { temporadas = Object.values(__db.temporadas); abrirTemporada('e1'); }); await espera(600);
  t = await txt();
  check('admin: temporada encerrada mostra a classificação final', t.includes('Classificação final') && t.includes('Ana Teste'), t.slice(0, 900));
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
