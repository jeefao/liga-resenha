// 7.29.0: botões de grupo, zona de classificação, destaque do atleta logado, painel por ano, Sair no topo.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8843;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-gab-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// 24 atletas em 6 grupos: passam os 2 primeiros de cada grupo + 4 melhores terceiros. a9 = 2º atleta do Grupo C.
const PREPARA = () => {
  const agora = new Date().toISOString(), N = (i) => 'Atleta ' + String(i).padStart(2, '0');
  for (let i = 0; i < 24; i++) __db.atletas['a' + i] = { id: 'a' + i, nome: N(i), apelido: null, situacao: 'membro', observacoes: null, versao: 1, atualizado_em: agora };
  const ids = Array.from({ length: 24 }, (_, i) => 'a' + i);
  const liga = (id, nome, data, x) => { __db.ligas[id] = { id, nome, data, status: 'andamento', etapa: 'grupos', temporada_id: null, etapa_numero: null, participantes: 24, versao: 1, atualizado_em: agora, criado_em: agora, excluida_em: null, dados: { names: ids.map((_, i) => N(i)), ids, scores: {}, finals: {}, breaks: {}, drawn: true, status: 'drawn' }, ...x }; };
  liga('atual', 'Relâmpago Atual', '2026-12-20', {});
  // grupo A completo e Grupo C só com o 1º jogo
  Object.assign(__db.ligas.atual.dados.scores, { '0-0': [6, 0], '0-1': [6, 2], '0-2': [6, 4], '2-0': [6, 3] });
  liga('velha', 'Relâmpago Velha', '2026-11-10', { status: 'finalizada' });
  Object.assign(__db.ligas.velha.dados, { status: 'ended', scores: { '2-0': [6, 3], '2-1': [6, 2], '2-2': [6, 4] } });
};
try {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 });
  const erros = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => d.accept());
  await page.evaluateOnNewDocument(() => { window.__listasFechadas = true; window.__anoHoje = 2026; });
  await page.evaluateOnNewDocument(MOCK);
  const ev = (f, ...a) => page.evaluate(f, ...a);
  const aba = async (t) => { await ev((t) => { tab = t; render(); }, t); await espera(120); };
  const foto = (n) => page.screenshot({ path: SAIDA + '/' + n + '.png', fullPage: true });
  const clica = async (t) => { await ev((t) => [...document.querySelectorAll('.sel-botoes button')].find((b) => b.innerText.trim().startsWith(t)).click(), t); await espera(120); };
  const titulos = () => ev(() => [...document.querySelectorAll('#main h3')].map((x) => x.innerText).filter((x) => /^Grupo [A-H]$/.test(x)).join());
  await page.goto(`http://127.0.0.1:${PORTA}/index.html`); await espera(500); await ev(PREPARA);

  // ---------- administração ----------
  check('Sair ao lado do sino, no cabeçalho', await ev(() => { const s = $('sair'), n = $('sino'); return !s.hidden && !n.hidden && n.nextElementSibling === s && Math.abs(s.getBoundingClientRect().top - n.getBoundingClientRect().top) < 3 && s.getBoundingClientRect().right <= innerWidth; }));
  check('Sair não se repete no fim da página inicial', await ev(() => ![...document.querySelectorAll('#main a')].some((a) => a.innerText === 'Sair')));
  await ev(() => abrirFinancas()); await espera(300);
  check('Finanças: ← Início fica acima das abas', await ev(() => { const b = [...document.querySelectorAll('button')].filter((x) => x.innerText.includes('← Início')); return b.length === 1 && b[0].getBoundingClientRect().bottom <= $('nav').getBoundingClientRect().top; }));
  await foto('ab-financas');
  await ev(() => abrirLiga('atual')); await espera(400);
  await aba('Painel');
  check('painel da liga: inscritos, fluxo, como funciona, premiação', await ev(() => { const t = [...document.querySelectorAll('#main summary')].map((x) => x.innerText); const i = ['Atletas inscritos', 'Fluxo da competição', 'Como funciona', 'Premiação'].map((x) => t.findIndex((y) => y.startsWith(x))); return i.every((x, k) => x >= 0 && (!k || x > i[k - 1])); }), await ev(() => [...document.querySelectorAll('#main summary')].map((x) => x.innerText).join('|')));
  await aba('Grupos');
  check('Grupos: só os botões, com Mostrar todos em primeiro', (await titulos()) === '' && await ev(() => { const b = [...document.querySelectorAll('.sel-botoes button')].map((x) => x.innerText); return b.length === 7 && b[0] === 'Mostrar todos' && b[1] === 'Grupo A'; }));
  await clica('Grupo B'); check('Grupos: abre só o grupo tocado', (await titulos()) === 'Grupo B', await titulos());
  await clica('Mostrar todos'); check('Grupos: Mostrar todos abre os 6', (await titulos()).split(',').length === 6);
  await clica('Grupo A'); await aba('Jogos');
  check('Jogos: mantém o grupo escolhido, ✓ no grupo completo, sem botão de imagem', (await titulos()) === 'Grupo A' && await ev(() => document.querySelectorAll('.placar').length === 3 && document.querySelector('.sel-botoes').innerText.includes('Grupo A ✓') && !document.querySelector('#main [onclick*="abrirImagemJogos"]')));
  await foto('ab-jogos-admin');
  await aba('Classificação'); await clica('Mostrar todos');
  const icones = (g) => ev((g) => { const s = [...document.querySelectorAll('#main section')].find((x) => x.querySelector('h3') && x.querySelector('h3').innerText === 'Grupo ' + g); return [...s.querySelectorAll('tr')].slice(1).map((r) => (r.querySelector('.cl-ic') || { innerText: '-' }).innerText).join(''); }, g);
  check('Classificação: 1º e 2º dentro, 3º na disputa (faltam grupos), 4º fora', (await icones('A')) === '✅✅🟡❌', await icones('A'));
  check('Classificação: grupo sem placar fica sem símbolo', (await icones('B')) === '----', await icones('B'));
  await foto('ab-classificacao-admin');
  // empate na linha de corte: 1 jogo só no grupo C → 3º e 4º empatados
  check('Classificação: empate que cruza o corte fica 🟡', (await icones('C')) === '✅✅🟡🟡', await icones('C'));
  // todos os jogos: terceiros comparados entre os grupos
  await ev(() => { for (let g = 0; g < 6; g++) { S.scores[g + '-0'] = [6, 0]; S.scores[g + '-1'] = [6, 1]; S.scores[g + '-2'] = [6, [4, 4, 3, 3, 2, 2][g]]; } render(); }); await espera(150);
  const sit = await ev(() => { const s = situacaoClassificacao(), t = listsGeneral()[2].map((x) => s.get(x.i).st); return { t: t.join(), tot: [...s.values()].filter((x) => x.st === 'in').length, luta: [...s.values()].filter((x) => x.st === 'luta').length }; });
  check('todos os jogos feitos: 16 dentro e os 4 melhores terceiros marcados (ou empate avisado)', sit.luta > 0 || (sit.tot === 16 && sit.t === 'in,in,in,in,out,out'), JSON.stringify(sit));
  // resolve empates gerais que sobrarem e abre o mata-mata
  await ev(() => { window.resolve = () => { for (let n = 0; n < 200; n++) { const l = listsGeneral(), c = FORMATS[capacity()].counts; let k = l.findIndex((x, i) => c[i] > 0 && pending('r' + i, x, c[i])); if (k < 0) break; const b = blocks(l[k]).find((b) => b.length > 1 && order('r' + k, b).length < b.length - 1); const ch = key('r' + k, b); S.breaks[ch] = [...(S.breaks[ch] || []), b.find((x) => !(S.breaks[ch] || []).includes(x.i)).i]; } }; resolve(); render(); });
  const fim = await ev(() => { const s = situacaoClassificacao(), d = new Set(classificadosGerais().duos.flat()); return [...s].every(([i, x]) => (x.st === 'in') === d.has(i)) && [...s.values()].filter((x) => x.st === 'in').length === 16; });
  check('chave formada: ✅ exatamente nos 16 que estão nela', fim);
  await aba('Mata-mata');
  const rk = () => ev(() => [...document.querySelectorAll('#main h3')].map((x) => x.innerText).filter((x) => x.startsWith('Ranking dos')).join());
  check('Mata-mata: rankings em botões, nada aberto', (await rk()) === '' && await ev(() => [...document.querySelectorAll('.sel-botoes button')].map((x) => x.innerText).join() === 'Mostrar todos,1º colocados,2º colocados,3º colocados,4º colocados'), await rk());
  await clica('2º'); check('Mata-mata: abre só o ranking dos 2º', (await rk()) === 'Ranking dos 2º colocados');
  check('desempate resolvido: uma linha só com a ordem final, e o admin pode refazer', await ev(() => { const t = [...document.querySelectorAll('.tie-ok')]; return t.length > 0 && !document.querySelector('.tie-done') && t.every((x) => /^✓ Desempate resolvido: Atleta \d\d(, Atleta \d\d)+/.test(x.innerText) && !x.innerText.includes('Ordem definida') && x.querySelector('button').innerText === 'Refazer desempate'); }));
  await (await page.evaluateHandle(() => document.querySelector('.tie-ok').closest('section'))).screenshot({ path: SAIDA + '/desempate.png' });
  const fases = () => ev(() => Object.fromEntries([...document.querySelectorAll('#main details')].map((d) => [d.querySelector('summary').innerText.replace(/ \(.*/, ''), d.open])));
  let f = await fases();
  check('Mata-mata: duplas minimizadas; aberta só a fase da vez (quartas)', f['Duplas formadas'] === false && f['Quartas de final'] === true && f['Semifinais'] === false && f['Final e terceiro lugar'] === false, JSON.stringify(f));
  await foto('ab-mata');
  await ev(() => { ['q1', 'q2', 'q3', 'q4'].forEach((q) => { S.finals[q] = [6, 2]; }); render(); }); await espera(120); f = await fases();
  check('Mata-mata: terminadas as quartas, abre a semifinal', f['Quartas de final'] === false && f['Semifinais'] === true, JSON.stringify(f));
  await ev(() => [...document.querySelectorAll('summary')].find((x) => x.innerText.startsWith('Quartas')).click()); await ev(() => render()); await espera(100);
  check('Mata-mata: o que o usuário abre continua aberto', (await fases())['Quartas de final'] === true);
  await aba('Chave'); check('Chave: sem botão de imagem', await ev(() => !document.querySelector('#main [onclick*="abrirImagemJogos"]')));
  // o mock não tem as tabelas do histórico: dados direto na tela
  await ev(() => { historico = { eventos: [{ versao: 1, tipo: 'x', descricao: 'Liga criada', criado_em: '2026-12-20T10:00:00Z' }], versoes: [{ versao: 1, motivo: 'criação', status: 'andamento', etapa: 'grupos', participantes: 24, criado_em: '2026-12-20T10:00:00Z' }] }; });
  await aba('Histórico');
  check('Histórico: os 3 blocos com seta, fechados', await ev(() => { const d = [...document.querySelectorAll('#main details')]; return d.length === 3 && d.every((x) => !x.open) && document.querySelectorAll('#main > section').length === 3; }), await ev(() => document.querySelector('#main').innerText.slice(0, 300)));
  // recarregar a mesma liga não fecha o que estava aberto
  await ev(() => { DOBRAS.add('duplas'); GSEL = 3; abrirLiga('atual', { ignorarCache: true }); }); await espera(400);
  check('recarregar a mesma liga mantém blocos e grupo escolhidos', await ev(() => DOBRAS.has('duplas') && GSEL === 3));
  await ev(() => voltarInicio(true)); await espera(300);

  // ---------- consulta: atleta a9 logado ----------
  await ev(PREPARA);
  await ev(() => abrirConsulta()); await espera(500);
  await ev(() => { PSIT = { atleta_id: 'a9' }; pAtleta = 'a9'; render(); }); await espera(150);
  check('consulta: Sair só no topo', await ev(() => [...document.querySelectorAll('button')].filter((b) => b.innerText === 'Sair').length === 1));
  const painel = () => ev(() => ({ anos: [...document.querySelectorAll('.painel-anos button')].map((b) => b.innerText).join(), k: Object.fromEntries([...document.querySelector('.painel-kpis').querySelectorAll('.painel-kpi')].map((x) => [x.querySelector('span').innerText, x.querySelector('b').innerText])), d: [...document.querySelectorAll('#main details')].map((d) => d.querySelector('summary').innerText + ':' + d.open).join('|') }));
  let p = await painel();
  check('painel: botões 2027 e 2026, números do ano atual, blocos minimizados', p.anos === '2027,2026' && p.k.Relâmpagos === '2' && p.k.Jogos === '4' && p.d === 'Temporadas de 2026 (0):false|Etapas de 2026 (0):false|Relâmpagos de 2026 (2):false|📊 Estatísticas desde o início:false', JSON.stringify(p));
  await foto('ab-painel-2026');
  await ev(() => { window.__anoHoje = 2027; render(); }); p = await painel();
  check('painel: em 2027 vira sozinho e começa zerado', ['Temporadas', 'Etapas', 'Relâmpagos', 'Jogos', 'Vitórias', 'Títulos'].every((x) => p.k[x] === '0'), JSON.stringify(p));
  check('painel: "desde o início" continua somando tudo', await ev(() => { const d = [...document.querySelectorAll('details')].at(-1); return d.textContent.includes('4Jogos'); }));
  await ev(() => { DOBRAS.add('p-total'); render(); }); await espera(120); await foto('ab-painel-2027'); await ev(() => { DOBRAS.delete('p-total'); window.__anoHoje = 2026; });
  await ev(() => irSecaoPublica('rodada')); await espera(300);
  check('rodada atual abre no Painel, com o atleta em destaque', await ev(() => tab === 'Painel' && document.querySelector('nav .active').innerText === 'Painel' && document.querySelectorAll('.lista-insc .eu').length === 1 && document.querySelector('.li-eu .eu').innerText === 'Atleta 09'));
  await foto('ab-rodada-painel');
  await aba('Grupos'); check('consulta Grupos: abre direto o grupo do atleta, com destaque', (await titulos()) === 'Grupo C' && await ev(() => document.querySelector('.group-list .eu').innerText === 'Atleta 09' && [...document.querySelectorAll('.sel-botoes button')].some((b) => b.innerText === 'Grupo C ★'))); await foto('ab-grupos');
  await aba('Jogos'); check('consulta Jogos: só os 3 jogos do grupo do atleta, com destaque', (await titulos()) === 'Grupo C' && await ev(() => document.querySelectorAll('.placar').length === 3 && document.querySelectorAll('.placar .eu').length === 3)); await foto('ab-jogos');
  await aba('Classificação');
  const bl = () => ev(() => (document.querySelector('.cl-eu') || {}).innerText || '');
  check('consulta Classificação: bloco "na zona" e grupo do atleta', (await bl()).includes('Você está na zona de classificação') && (await titulos()) === 'Grupo C' && await ev(() => !!document.querySelector('td .eu')), await bl());
  await foto('ab-classificacao');
  await ev(() => { PSIT.atleta_id = 'a3'; render(); }); check('consulta: 4º do grupo completo vê "fora da zona"', (await bl()).includes('fora da zona'), await bl());
  await ev(() => { PSIT.atleta_id = 'a2'; render(); }); check('consulta: 3º vê que está na disputa', (await bl()).includes('os 4 melhores 3º colocados passam'), await bl());
  await ev(() => { PSIT.atleta_id = 'a5'; render(); }); check('consulta: grupo sem placar avisa', (await bl()).includes('ainda sem resultados'), await bl());
  await ev(() => { PSIT.atleta_id = null; render(); }); check('consulta: sem atleta ligado, nada destacado e só os botões', (await bl()) === '' && (await titulos()) === '' && await ev(() => !document.querySelector('.eu')));
  await clica('Mostrar todos'); check('consulta: os botões funcionam (não são removidos)', (await titulos()).split(',').length === 6);
  // chave formada
  await ev(() => { for (let g = 0; g < 6; g++) { S.scores[g + '-0'] = [6, 0]; S.scores[g + '-1'] = [6, 1]; S.scores[g + '-2'] = [6, [4, 4, 3, 3, 2, 2][g]]; } resolve(); const l = listsGeneral(); window.__eu = l[0][0].i; PSIT.atleta_id = S.ids[window.__eu]; tab = 'Chave'; render(); }); await espera(150);
  check('chave: dupla do atleta destacada e visível na tela', await ev(() => !!chavePronta() && document.querySelectorAll('.br-team.br-eu .eu').length === 1 && (() => { const r = document.querySelector('.br-eu').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })())); await foto('ab-chave');
  await aba('Classificação'); check('classificado de vez: "Você está no mata-mata"', (await bl()).includes('Você está no mata-mata'), await bl());
  // seções por ano
  await ev(() => { PUB.relampagos.push({ ...PUB.relampagos.find((x) => x.id === 'velha'), id: 'v25', nome: 'Rel 2025', data: '2025-05-05' }); DOBRAS.add('relenc'); irSecaoPublica('relampagos'); }); await espera(150);
  check('relâmpagos encerradas por ano', await ev(() => { const t = document.querySelector('#main').innerText; return t.includes('Relâmpago Velha') && !t.includes('Rel 2025') && t.includes('Relâmpago Atual'); }));
  await clica('2025'); check('relâmpagos: troca de ano, abertas continuam', await ev(() => { const t = document.querySelector('#main').innerText; return !t.includes('Relâmpago Velha') && t.includes('Rel 2025') && t.includes('Relâmpago Atual'); }));
  check('nada passa da largura do celular', await ev(() => document.documentElement.scrollWidth <= innerWidth + 1));
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.stack.slice(0, 400)); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
