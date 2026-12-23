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
  await ev(() => irSecaoPublica('superliga')); await espera(300);
  check('aba Super Liga depois de Ranking Geral, explica vaga, grupos, mata-mata e troféus', await ev(() => { const abas = [...document.querySelectorAll('button.pub')].map((b) => b.textContent).join(); const t = document.querySelector('.super-liga').innerText; return abas.includes('Ranking Geral,Super Liga,Super Consolation') && !document.querySelector('.sl-troca') && t.includes('16 primeiros') && document.querySelectorAll('.sl-grupo').length === 4 && document.querySelector('.sl-grupo').innerText.includes('1º') && t.includes('Semifinal 1') && t.includes('Final') && !t.includes('3º lugar') && t.includes('Campeões') && t.includes('Finalistas'); }));
  await ev(() => [...document.querySelectorAll('button.pub')].find((b) => b.innerText === 'Super Consolation').click()); await espera(150);
  check('Super Consolation: 17º ao 32º, mesmo formato, sem premiação inventada', await ev(() => { const t = document.querySelector('.super-liga').innerText, g = document.querySelector('.sl-grupo').innerText; return t.includes('17º ao 32º') && ['17º', '21º', '25º', '29º'].every((x) => g.includes(x)) && t.includes('Semifinal 1') && !t.includes('troféu'); }));
  await ev(() => irSecaoPublica('superliga')); await espera(150);
  await (await page.$('.super-liga')).screenshot({ path: SAIDA + '/super-liga.png' });
  await ev(() => irSecaoPublica('geral')); await espera(300);
  check('ranking geral: começa fechado, só com os anos para escolher', await ev(() => !document.querySelector('.rg-linha') && [...document.querySelectorAll('.rg-anos button')].map((b) => b.textContent).join() === '2026' && document.querySelector('.ranking-geral').innerText.includes('Escolha o ano')));
  await ev(() => document.querySelector('.rg-anos button').click()); await espera(200);
  check('ranking geral: 2026 avisa que é só para conhecimento e vale a partir de 2027', await ev(() => document.querySelector('.rg-exemplo').innerText.includes('Dados reais de 2026, apenas para conhecimento') && document.querySelector('.rg-exemplo').innerText.includes('2027')));
  check('aba Ranking Geral depois de Relâmpagos, só com o ranking', (await ev(() => [...document.querySelectorAll('button.pub')].map((b) => b.textContent).join())).includes('Relâmpagos,Ranking Geral') && !(await txt()).includes('Temporadas encerradas'));
  const linhasRG = () => ev(() => [...document.querySelectorAll('.rg-linha')].map((r) => r.dataset.pos + '|' + r.querySelector('.rg-nome').innerText + '|' + r.querySelector('.rg-pts').innerText).join(';'));
  check('ranking geral: lista simples, sem pódio, soma as temporadas do ano', !(await ev(() => !!document.querySelector('.rg-p, .rg-medalha'))) && (await linhasRG()) === '1|Ana Teste|83;2|Beto Antigo|60', await linhasRG());
  check('ranking geral: explica Titular (35 do grupo), Reserva, Convidado e Super Liga (16 do grupo), sem linha de corte', await ev(() => { const t = document.querySelector('.rg-regras').innerText; return t.includes('35 primeiros do grupo') && t.includes('Reserva') && t.includes('Convidado') && t.includes('16 primeiros do grupo') && !t.includes('36º para baixo'); }));
  await ev(() => { PUB.encerradas.find((t) => t.id === 'e1').inicio = '2025-01-10'; render(); }); await espera(200);
  check('ranking geral: separa por ano (abas 2026 e 2025, mais recente primeiro)', (await ev(() => [...document.querySelectorAll('.rg-anos button')].map((b) => b.textContent).join())) === '2026,2025');
  await ev(() => [...document.querySelectorAll('.rg-anos button')].find((b) => b.textContent === '2025').click()); await espera(200);
  const so25 = await linhasRG();
  await ev(() => { PUB.encerradas.find((t) => t.id === 'e1').inicio = '2026-01-10'; RG_ANO = '2026'; render(); }); await espera(200);
  check('ranking geral: 2025 só com a temporada daquele ano', so25 && so25 !== '1|Ana Teste|83;2|Beto Antigo|60', so25);
  await ev(() => { const o = PUB.encerradas.find((t) => t.id === 'e1'), b = o.classificacao.linhas[0]; o.__bk = o.classificacao.linhas; o.classificacao.linhas = Array.from({ length: 45 }, (_, k) => ({ ...b, pos: k + 1, nome: 'Extra ' + (k + 1), atleta_id: null, pontos: 200 - k })); render(); }); await espera(200);
  check('ranking geral: nomes fora do cadastro não contam para titular nem Super Liga; sem linha de corte', await ev(() => { const l = [...document.querySelectorAll('.rg-lista > li')], tags = [...document.querySelectorAll('.rg-linha')].filter((x) => x.querySelector('.rg-t')).map((x) => x.querySelector('.rg-nome').innerText.trim()); const sup = [...document.querySelectorAll('.rg-linha.rg-super')]; return !document.querySelector('.rg-div-corte') && tags.length === 1 && tags[0] === 'Ana Teste' && sup.length === 1 && sup[0].innerText.includes('Ana Teste'); }));
  // desempate: vitórias > saldo > etapas > maior etapa > manual
  const ordem = (rows) => ev((rows) => { const o = PUB.encerradas.find((t) => t.id === 'e1'); o.classificacao.linhas = rows.map((r, k) => ({ pos: k + 1, nome: r[0], atleta_id: null, pontos: 50, rod: r[1] })); RG_ANO = '2026'; render(); const l = [...document.querySelectorAll('.rg-linha')].filter((x) => /^T[AB]$/.test(x.querySelector('.rg-nome').innerText.trim())); return l.length === 2 ? l[0].querySelector('.rg-nome').innerText.trim() + (l[0].dataset.pos === l[1].dataset.pos ? '=' : '>') + l[1].querySelector('.rg-nome').innerText.trim() + (l[0].querySelector('.rg-emp') && l[1].querySelector('.rg-emp') ? '*' : '') : document.querySelector('#main').innerText.slice(0, 300); }, rows);
  check('desempate 1: mais vitórias', (await ordem([['TA', [[25, 20, 5, 2]]], ['TB', [[25, 20, 1, 3]]]])) === 'TB>TA');
  check('desempate 2: maior saldo', (await ordem([['TA', [[25, 20, 1, 3]]], ['TB', [[25, 20, 4, 3]]]])) === 'TB>TA');
  check('desempate 3: mais etapas', (await ordem([['TA', [[25, 20, 4, 3]]], ['TB', [[20, 10, 2, 2], [5, 10, 2, 1]]]])) === 'TB>TA');
  check('desempate 4: maior pontuação numa etapa', (await ordem([['TA', [[20, 10, 2, 2], [5, 10, 2, 1]]], ['TB', [[15, 10, 2, 2], [10, 10, 2, 1]]]])) === 'TA>TB');
  check('desempate 5: tudo igual fica empatado e a linha diz isso', (await ordem([['TA', [[25, 20, 4, 3]]], ['TB', [[25, 20, 4, 3]]]])) === 'TA=TB*');
  await ev(() => { const o = PUB.encerradas.find((t) => t.id === 'e1'); o.classificacao.linhas = o.__bk; delete o.__bk; render(); }); await espera(200);
  await ev(() => { PSIT = { ...(PSIT || {}), atleta_id: 'bb' }; render(); }); await espera(200);
  check('ranking geral: mostra a sua posição e quanto falta', await ev(() => { const v = document.querySelector('.rg-voce'); return !!v && /2º\s*de 2/.test(v.innerText) && v.innerText.includes('faltam 23 para o 1º'); }));
  await ev(() => { PSIT.atleta_id = null; render(); }); await espera(200);
  await (await page.$('.ranking-geral')).screenshot({ path: SAIDA + '/ranking-geral.png' });
  await ev(() => irSecaoPublica('temporadas')); await espera(300);
  check('mostra a mais recente primeiro, com regras', t.includes('3 rodadas • contam as 2 melhores • rodada 3 vale o dobro'));
  check('tabela: 0 na falta, descartada apagada e total', await ev(() => { const l = [...document.querySelectorAll('.enc .rk-linha')], c = (x) => x.querySelectorAll('.rk-ets span'); return l.length === 2 && c(l[1])[0].querySelector('b').innerText === '0' && c(l[0])[0].classList.contains('rk-desc') && c(l[0])[2].classList.contains('rk-dob') && l[0].querySelector('.rg-pts').innerText === '42' && !document.querySelector('.enc table') && document.documentElement.scrollWidth <= innerWidth; }));
  check('top 3 destacado', await ev(() => document.querySelector('.enc .rk-linha').classList.contains('rk-top') && ['Legenda', 'vale o dobro', 'Riscado', 'como na planilha'].every((x) => document.querySelector('.enc').innerText.includes(x))));
  await page.screenshot({ path: SAIDA + '/encerradas-pontos.png', fullPage: true });
  await ev(() => [...document.querySelectorAll('.enc-abas button')].find((b) => b.innerText === '1ª Temporada 2026').click()); await espera(200);
  check('troca de temporada', (await ev(() => document.querySelector('.enc .rk-linha .rg-pts').innerText)) === '41');
  await ev(() => [...document.querySelectorAll('.enc-abas button')].find((b) => b.innerText === 'Games e vitórias').click()); await espera(200);
  t = await txt();
  check('games e vitórias: colunas e aviso do bônus', t.includes('Vit. + bônus') && t.includes('vitórias somadas aos bônus') && await ev(() => [...[...document.querySelectorAll('.enc .rk-linha')][1].querySelectorAll('.rk-nums b')].map((b) => b.innerText).join() === '2,30,-2,4'));
  await page.screenshot({ path: SAIDA + '/encerradas-numeros.png', fullPage: true });
  // painel do atleta (inativo, só com histórico)
  await ev(() => [...document.querySelectorAll('.enc .rg-nome a')].find((a) => a.innerText === 'Beto Antigo').click()); await espera(300);
  await ev(() => { PANO = '2026'; DOBRAS.add('p-temp'); render(); }); await espera(200);
  t = await txt();
  check('painel: atleta inativo com histórico abre e mostra as temporadas', t.includes('Beto Antigo') && t.includes('Temporadas de 2026') && t.includes('2º lugar de 2 • 2 rodada(s) • 30 games • saldo -2 • 4 vit. + bônus'), t.slice(0, 1200));
  check('painel: inativo aparece na lista de atletas', await ev(() => [...document.querySelectorAll('select.pub option')].some((o) => o.textContent === 'Beto Antigo')));
  // admin: temporada encerrada mostra a classificação congelada
  await ev(() => { temporadas = Object.values(__db.temporadas); abrirTemporada('e1'); }); await espera(600);
  t = await txt();
  check('admin: temporada encerrada mostra a classificação final', t.includes('Classificação final') && t.includes('Ana Teste'), t.slice(0, 900));
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
