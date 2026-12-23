// Titular / Reserva / Convidado (7.26.0): Ranking Geral, Painel, Super Liga, ciclo do convidado e admin.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8842;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-tit-')) });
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
  const erros = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => d.accept());
  await page.evaluateOnNewDocument(MOCK);
  await page.evaluateOnNewDocument(() => { window.__anoHoje = 2027; });
  const ev = (f, ...a) => page.evaluate(f, ...a);
  await page.goto(`http://127.0.0.1:${PORTA}/index.html`); await espera(400);
  await ev(PREPARA);
  await ev(() => abrirConsulta()); await espera(800);

  // ---------- consulta: Ranking Geral 2027 ----------
  await ev(() => { irSecaoPublica('geral'); RG_ANO = '2027'; render(); }); await espera(300);
  const tipo = (nome) => ev((nome) => { const l = [...document.querySelectorAll('.rg-linha')].find((x) => x.querySelector('.rg-nome').innerText.replace('🩹', '').trim() === nome); return l ? (l.querySelector('.rg-tag') || {}).innerText || '-' : 'ausente'; }, nome);
  check('2027: quem jogou é Titular', (await tipo('Membro 07')) === 'Titular', await tipo('Membro 07'));
  check('2027: quem não jogou segue a ordem de 2026 — Membro 34 ainda Titular', (await tipo('Membro 34')) === 'Titular', await tipo('Membro 34'));
  check('2027: lesionado não ocupa vaga — Membro 05 é "Lesionado" e a vaga passa para o Membro 35 (Titular); Membro 36 é Reserva', (await tipo('Membro 05')) === 'Lesionado' && (await tipo('Membro 35')) === 'Titular' && (await tipo('Membro 36')) === 'Reserva', [await tipo('Membro 05'), await tipo('Membro 35'), await tipo('Membro 36')].join());
  check('2027: convidados com etiqueta Convidado', (await tipo('Caio Convidado')) === 'Convidado' && (await tipo('Semi Convidado')) === 'Convidado');
  const cls = (nome) => ev((nome) => { const l = [...document.querySelectorAll('.rg-linha')].find((x) => x.querySelector('.rg-nome').innerText.replace('🩹', '').trim() === nome); return l ? l.className : ''; }, nome);
  check('2027: cores por linha — Membro 34 verde (titular), Membro 36 vermelho claro (reserva), convidado cinza, lesionado sem cor de vaga', (await cls('Membro 34')).includes('rg-titular') && !(await cls('Membro 34')).includes('rg-super') && (await cls('Membro 36')).includes('rg-reserva') && (await cls('Caio Convidado')).includes('rg-convidado') && (await cls('Membro 05')).includes('rg-lesionado') && !(await cls('Membro 05')).includes('rg-super'));
  check('2027: sem as faixas de texto de Super Liga e Titulares', await ev(() => !document.querySelector('.rg-div-super, .rg-div-tit')));
  check('2027: legenda embaixo explica as cores e o 🩹', await ev(() => { const t = document.querySelector('.rg-legenda').innerText; return ['Amarelo', 'Super Liga', 'Verde', 'titular', 'Vermelho claro', 'reserva', 'Cinza', 'convidado', 'Lesionado', 'passa para o próximo'].every((x) => t.includes(x)); }));
  check('2027: faixa "Ainda não jogaram" com a ordem de 2026', await ev(() => { const d = document.querySelector('.rg-div-zero'); return !!d && d.innerText.includes('Ainda não jogaram em 2027') && d.innerText.includes('Ranking Geral 2026'); }));
  check('2027: sem linha de corte', await ev(() => !document.querySelector('.rg-div-corte') && !document.querySelector('.ranking-geral').innerText.includes('36º para baixo')));
  check('2027: convidado nunca fica na faixa da Super Liga', await ev(() => [...document.querySelectorAll('.rg-linha.rg-convidado')].every((x) => !x.classList.contains('rg-super'))));
  check('2027: amarelo (Super Liga) só em membros que pontuaram e sem lesão — 14 aqui', await ev(() => { const s = [...document.querySelectorAll('.rg-linha.rg-super')]; return s.length === 14 && s.every((x) => x.classList.contains('rg-titular')); }));
  check('lesionado: ícone 🩹 colado ao nome e etiqueta Lesionado, nunca a observação', await ev(() => { const l = [...document.querySelectorAll('.rg-linha')].find((x) => x.querySelector('.rg-nome').innerText.replace('🩹', '').trim() === 'Membro 05'); return !!l && !!l.querySelector('.rg-nome .rg-icone-les') && !!l.querySelector('.rg-les') && !document.body.textContent.includes('joelho'); }));
  check('convidado: ciclo na linha (3 etapas sem semi → fora da próxima)', await ev(() => { const l = [...document.querySelectorAll('.rg-linha')].find((x) => x.querySelector('.rg-nome').innerText.replace('🩹', '').trim() === 'Caio Convidado'); return !!l && l.querySelector('.rg-meta').innerText.includes('fora da próxima etapa'); }));
  check('convidado que chegou na semi aparece como tal', await ev(() => { const l = [...document.querySelectorAll('.rg-linha')].find((x) => x.querySelector('.rg-nome').innerText.replace('🩹', '').trim() === 'Semi Convidado'); return !!l && l.querySelector('.rg-meta').innerText.includes('chegou na semi'); }));
  check('Como funciona: sem prazo de domingo e com o ciclo 3/1', await ev(() => { const t = document.querySelector('.rg-regras').innerText; return !/domingo|48h/i.test(t) && t.includes('até 3 etapas') && t.includes('1 etapa fora') && t.includes('Relâmpago não conta'); }));
  await ev(() => { PSIT = { ...(PSIT || {}), atleta_id: 'm41' }; render(); }); await espera(200);
  check('Sua situação: Reserva, ainda sem jogar em 2027', await ev(() => { const v = document.querySelector('.rg-voce'); return !!v && v.classList.contains('rg-voce-reserva') && v.innerText.includes('Reserva') && v.innerText.includes('ainda não jogou') && !/domingo/i.test(v.innerText); }));
  await (await page.$('.ranking-geral')).screenshot({ path: SAIDA + '/titulares-ranking.png' });
  await ev(() => { RG_ANO = '2026'; render(); }); await espera(200);
  check('2026 só para conhecimento, com o aviso', await ev(() => document.querySelector('.rg-exemplo').innerText.includes('Dados reais de 2026, apenas para conhecimento')));

  check('2026: 16 amarelos, 16 azuis (Super Consolation) logo depois, sem o lesionado', await ev(() => { const n = (c) => [...document.querySelectorAll('.rg-linha.' + c)].map((x) => x.querySelector('.rg-nome').innerText.trim()); const s = n('rg-super'), c = n('rg-cons'); return s.length === 16 && c.length === 16 && s[15] === 'Membro 16' && c[0] === 'Membro 17' && c[15] === 'Membro 32' && document.querySelector('.rg-legenda').innerText.includes('Super Consolation'); }));
  const conta = await ev(() => { usarTemporada('t27'); T.regras = { etapas: 10, dobradas: [2], descartes: 1, especiais: [] }; const { R, linhas } = calcularRanking(); let n = 0, mata = 0, erro = '';
    for (const x of linhas) for (const c of x.cel) if (c.det) { n++; const m = motivosEtapa(c.det, R.pontos), s = m.reduce((a, b) => a + b[1], 0); if (s !== c.det.total || s * c.mult !== c.valor || m.some((l) => l[0] === 'Outros pontos do grupo')) erro = x.nome + ' ' + s + '≠' + c.det.total; if (m.some((l) => l[0] === 'Final: campeão')) mata++; }
    detalheAtletaTemporada(linhas[0].id); const t = document.querySelector('.det').innerText, larg = document.documentElement.scrollWidth <= innerWidth; fecharModal(); return { n, mata, erro, larg, dobro: t.includes('× 2 (vale o dobro)'), desc: t.includes('Descartada') }; });
  const semPlacar = await ev(() => { const l = { ...TE[0], id: 'sp', dados: { ...TE[0].dados, finals: { ...TE[0].dados.finals, f: undefined } } }, R = regrasCompletas(T.regras), n = {}; for (const x of pontosDaEtapa(l, R).porId.values()) for (const [t] of motivosEtapa(x, R.pontos)) if (/^(Semi|Final)/.test(t)) n[t] = (n[t] || 0) + 1; return n; });
  check('final sem placar: aguardando, nunca vice; semifinal com vencedor e perdedor', semPlacar['Final: aguardando o placar'] === 4 && !semPlacar['Final: vice'] && semPlacar['Semifinal: venceu'] === 4 && semPlacar['Semifinal: perdeu'] === 4, JSON.stringify(semPlacar));
  check('detalhe do atleta: as linhas somam exatamente os pontos de cada etapa', conta.n >= 40 && conta.mata === 6 && !conta.erro && conta.dobro && conta.desc && conta.larg, JSON.stringify(conta));
  // ---------- consulta: Painel e Super Liga ----------
  await ev(() => { pSec = 'inicio'; escolherPainel('m3'); }); await espera(300);
  check('Painel: linha discreta "Titular • nº no Ranking Geral"', await ev(() => { const c = document.querySelector('.sit-chip'); return !!c && /Titular • \d+º no Ranking Geral/.test(c.innerText) && c.classList.contains('sit-titular'); }));
  await ev(() => escolherPainel('cv')); await espera(300);
  check('Painel do convidado: mostra o ciclo', await ev(() => { const c = document.querySelector('.sit-chip'); return !!c && c.innerText.includes('Convidado') && c.innerText.includes('fora da próxima etapa'); }));
  await ev(() => { window.__anoHoje = 2026; render(); }); await espera(200);
  check('Painel: em 2026 a linha não aparece', await ev(() => !document.querySelector('.sit-chip')));
  await ev(() => { window.__anoHoje = 2027; render(); }); await espera(200);
  await ev(() => irSecaoPublica('superliga')); await espera(200);
  check('Super Liga: vaga dos 16 primeiros do grupo, convidado não entra', await ev(() => { const t = document.querySelector('.super-liga').innerText; return t.includes('16 primeiros do grupo') && t.includes('Convidado não entra'); }));

  // ---------- admin ----------
  await ev(() => { carregarLista(); voltarInicio(); }); await espera(900);
  check('admin: aviso de convidado que chegou na semi', await ev(() => { const a = document.querySelector('.aviso-semi'); return !!a && a.innerText.includes('Semi Convidado') && a.innerText.includes('Etapa 1') && document.querySelectorAll('.aviso-semi').length === 1; }));
  check('admin: bloco Convidados com o ciclo', await ev(() => { const d = [...document.querySelectorAll('.grupo-adm details')].find((x) => x.querySelector('summary').innerText.startsWith('Convidados')); return !!d && d.textContent.includes('Caio Convidado') && d.textContent.includes('fora da próxima etapa'); }));
  check('admin: quem não jogou na última temporada encerrada, com a lesão e a observação', await ev(() => { const d = [...document.querySelectorAll('.grupo-adm details')].find((x) => x.querySelector('summary').innerText.startsWith('Não jogaram na 0ª Temporada 2027')); return !!d && d.querySelector('summary').innerText.includes('(40)') && d.textContent.includes('Lesionado — joelho volta em marco') && !d.textContent.includes('Membro 00') && !d.textContent.includes('Membro 01'); }));
  await (await page.$('.grupo-adm')).screenshot({ path: SAIDA + '/titulares-admin.png' });
  await ev(() => [...document.querySelectorAll('.aviso-semi button')].find((b) => b.innerText === 'Agora não').click()); await espera(200);
  check('admin: "Agora não" esconde o aviso', await ev(() => !document.querySelector('.aviso-semi')));
  await ev(() => { localStorage.removeItem('lr6:semi:cs:et1'); render(); }); await espera(200);
  await ev(() => [...document.querySelectorAll('.aviso-semi button')].find((b) => b.innerText === 'Colocar no grupo').click()); await espera(900);
  check('admin: "Colocar no grupo" grava como membro no servidor e some o aviso', await ev(() => __db.atletas.cs.situacao === 'membro' && !document.querySelector('.aviso-semi')));

  // ---------- admin: atletas ----------
  await ev(() => abrirAtletas()); await espera(900);
  check('lista de atletas: situação calculada e 🩹 ao lado do nome', await ev(() => { const r = [...document.querySelectorAll('.atl-row')].find((x) => x.innerText.includes('Membro 05')); const r3 = [...document.querySelectorAll('.atl-row')].find((x) => x.innerText.includes('Membro 41')); return !!r && !!r.querySelector('b + span[title="Lesionado"]') && /Lesionado • \d+º/.test(r.innerText) && !!r3 && /Reserva • \d+º/.test(r3.innerText); }));
  await ev(() => abrirAtletaForm('m5')); await espera(300);
  check('editar atleta: lesionado marcado e situação calculada', await ev(() => $('afLes').checked && document.querySelector('.sit-calc').innerText.includes('Lesionado') && document.querySelector('.sit-calc').innerText.includes('passa para o próximo')));
  await ev(() => { $('afLes').checked = false; document.querySelector('#modal form').requestSubmit(); }); await espera(700);
  check('editar atleta: desmarcar lesão grava no servidor', await ev(() => __db.atletas.m5.lesionado === false));
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
