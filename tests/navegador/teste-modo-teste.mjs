// Modo de teste (7.30.0): cópia do app no aparelho; nada chega ao servidor.
import http from 'node:http';
import { readFileSync, mkdtempSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { MOCK } from './mock.mjs';
const RAIZ = process.argv[2], SAIDA = process.argv[3], PORTA = 8861;
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p === '/') p = '/index.html';
  if (p === '/sw.js' || p.startsWith('/vendor/')) { res.writeHead(200); return res.end(''); }
  let c; try { c = readFileSync(join(RAIZ, p)); } catch { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': ({ '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' })[extname(p)] || 'application/octet-stream' }); res.end(c);
});
await new Promise((r) => srv.listen(PORTA, '127.0.0.1', r));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'lr6-mt-')) });
const ok = [], falhas = []; const check = (n, c, e = '') => (c ? ok : falhas).push(n + (c ? '' : ' → ' + e));
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  const page = await browser.newPage(); await page.setViewport({ width: 390, height: 844 });
  const erros = [], avisos = []; page.on('pageerror', (e) => erros.push(e.message)); page.on('dialog', (d) => { avisos.push(d.message()); d.accept(); });
  await page.evaluateOnNewDocument(MOCK);
  const ev = (f, ...a) => page.evaluate(f, ...a);
  const clica = (txt, sel = 'button') => ev((txt, sel) => { const b = [...document.querySelectorAll(sel)].find((x) => x.innerText.trim() === txt); if (!b) throw new Error('sem botão ' + txt); b.click(); }, txt, sel);
  const tem = (t, sel = 'body') => ev((t, sel) => [...document.querySelectorAll(sel)].some((e) => e.innerText.includes(t)), t, sel);
  const rede = []; page.on('request', (r) => { if (!r.url().startsWith(`http://127.0.0.1:${PORTA}/`) && !/^(data|blob):/.test(r.url())) rede.push(r.url()); });
  await page.goto(`http://127.0.0.1:${PORTA}/index.html`); await espera(500);
  await ev(() => { for (let i = 0; i < 20; i++) __db.atletas['m' + i] = { id: 'm' + i, nome: 'Membro ' + String(i).padStart(2, '0'), apelido: null, situacao: 'membro', observacoes: 'segredo', lesionado: i === 5, versao: 1 };
    __db.temporadas.e26 = { id: 'e26', nome: '3ª Temporada 2026', inicio: '2026-07-01', status: 'encerrada', regras: { etapas: 8 }, dados: {}, versao: 1, classificacao: { origem: 'planilha', rodadas: 1, linhas: [{ pos: 1, nome: 'Membro 00', atleta_id: 'm0', pontos: 90, rod: [[90, 10, 5, 3]], desc: [] }] } };
    localStorage.setItem('lr6:marca', '"real"'); DOBRAS.add('teste'); return carregarLista(); }); await espera(400);
  check('Início do dono: bloco Modo de teste', await tem('Entrar no modo de teste'));
  await ev(() => { meuAcesso.dono = false; meuAcesso.permissoes = ['ligas']; render(); }); check('outro administrador não vê', !(await tem('Modo de teste', '#main')));
  await ev(() => { meuAcesso.dono = true; render(); });
  await clica('Entrar no modo de teste'); await espera(1200);
  // conta qualquer uso do servidor simulado dentro do teste
  const espiao = () => ev(() => { const o = window.supabase.createClient; window.__real = 0; window.supabase.createClient = (...a) => { window.__real++; return o(...a); }; });
  await espiao();
  check('faixa laranja no topo e app aberto na administração', (await tem('MODO DE TESTE', '#faixa-teste')) && (await tem('Temporadas', '#main')) && (await ev(() => TESTE && view === 'inicio')));
  check('atletas e temporada encerrada copiados, sem as observações', await ev(() => atletas.length === 20 && temporadas.length === 1 && !localStorage.getItem('lr6teste:dados').includes('segredo')));
  check('sem Finanças, Usuários, Notificações nem sino', await ev(() => !/Finanças<|Usuários|>Notificações/.test($('main').innerHTML) && $('sino').hidden && $('sair').hidden));
  await page.screenshot({ path: SAIDA + '/modo-teste-inicio.png', fullPage: true });

  // temporada completa: cria, preenche, joga e encerra
  await ev(() => { view = 'nova-temporada'; render(); $('ntNome').value = 'Treino'; $('ntInicio').value = '2027-01-10'; $('rgEtapas').value = 3; $('rgEspeciais').value = '3'; return criarTemporada(); }); await espera(300);
  for (const n of [1, 2, 3]) {
    await ev((n) => { abrirNovaEtapa(n); $('neQtd').value = n === 2 ? 20 : 16; return criarEtapa(n); }, n); await espera(200);
    await clica('Preencher atletas'); await espera(200);
    await ev(() => startLeague()); await espera(150); await ev(() => shuffle()); await espera(300);
    await clica('Preencher placares'); await espera(150);
    if (n === 1) await page.screenshot({ path: SAIDA + '/modo-teste-liga.png' });
    if (await tem('Resolver empates', '#faixa-teste')) { await clica('Resolver empates'); await espera(150); }
    await clica('Preencher mata-mata'); await espera(300);
    check(`etapa ${n}: completa, com campeão e gravada no teste`, await ev(() => totalFinalGames() === 8 && complete() && !!chavePronta() && sync.estado === 'ok' && !fila.pendente), await ev(() => sync.estado + ' ' + totalFinalGames() + ' ' + sync.msg));
    check(`etapa ${n}: atletas sem repetir`, await ev(() => new Set(S.ids).size === S.ids.length && S.ids.every(Boolean)));
    await ev(() => endLeague()); await espera(250);
    if (n === 1) check('mensagem fala em teste, não em servidor', await tem('Salvo no teste', '#sync'));
    await ev(() => mudarVisLiga(L.id, true)); await espera(150);
    await ev(() => abrirTemporada(L.temporada_id)); await espera(300);
  }
  check('faltou gente (20 vagas, 19 sem lesão): criou "Atleta de teste"', await ev(() => atletas.some((a) => a.nome.startsWith('Atleta de teste'))));
  check('ranking da temporada soma as 3 etapas', await ev(() => { tTab = 'Ranking'; render(); return calcularRanking().encerradas === 3 && calcularRanking().linhas[0].total > 0; }));
  check('consulta do teste: temporada escondida não aparece', await ev(async () => (await sb.rpc('consulta_publica')).data.temporadas.every((t) => t.nome !== 'Treino')));
  await ev(() => mudarVisTemporada(T.id, true)); await ev(() => mudarStatusTemporada('encerrada')); await espera(400);
  check('encerrou com a classificação final', await ev(() => T.status === 'encerrada' && T.classificacao.linhas.length > 0));
  await ev(() => sairDaTemporada()); await espera(400);
  await ev(() => { testeVerComo('m0'); pAtleta = null; return abrirConsulta(); }); await espera(300);
  check('ver como atleta: painel do atleta escolhido', await tem('Membro 00', '.painel-id'));
  await ev(() => { irSecaoPublica('geral'); RG_ANO = '2027'; render(); }); await espera(200);
  check('Ranking Geral do teste funciona', await ev(() => document.querySelectorAll('.rg-linha').length >= 20));
  // histórico e versões
  await ev(async () => { const id = Object.values(JSON.parse(localStorage.getItem('lr6teste:dados')).db.ligas)[0].id; meuAcesso.admin = true; await abrirLiga(id); tab = 'Histórico'; render(); }); await espera(500);
  check('histórico da etapa abre', await tem('Sorteio dos grupos realizado', '#main') || await ev(() => $('main').textContent.includes('Sorteio dos grupos realizado')));

  // recarregar mantém; função que não existe avisa
  await page.reload(); await espera(900); await espiao();
  check('recarregar: continua no teste, com tudo guardado', await ev(() => TESTE && temporadas.some((t) => t.nome === 'Treino') && lista.length === 3), await ev(() => lista.length + ''));
  check('o que não existe no teste é recusado', await ev(async () => (await sb.rpc('fin_resumo')).error.message === 'nao_no_teste' && (await sb.rpc('toString')).error.message === 'nao_no_teste'));
  check('servidor nunca foi chamado', (await ev(() => window.__real + Object.keys(__db.ligas).length + Object.keys(__db.temporadas).length)) === 0 && !rede.length, rede.join());
  check('cópias reais do aparelho intactas', await ev(() => localStorage.getItem('lr6:marca') === '"real"' && !Object.keys(localStorage).some((k) => k.startsWith('lr6:liga:'))));

  // sair e voltar, depois apagar
  await clica('Sair', '#faixa-teste button'); await espera(900);
  check('sair: app normal, sem a faixa, teste guardado', await ev(() => !TESTE && !$('faixa-teste').innerHTML && !!localStorage.getItem('lr6teste:dados') && lista.length === 0));
  await ev(() => { DOBRAS.add('teste'); render(); }); await clica('Continuar o teste'); await espera(900);
  check('continuar: volta com as ligas', await ev(() => TESTE && lista.length === 3));
  await clica('🗑 Apagar o teste'); await espera(900);
  check('apagar: some do aparelho e volta ao normal', await ev(() => !TESTE && !localStorage.getItem('lr6teste:dados') && localStorage.getItem('lr6:marca') === '"real"'));
  check('sem erros de script', !erros.length, erros.join(' | '));
} catch (e) { falhas.push('erro: ' + e.message); }
finally { await browser.close(); srv.close(); }
console.log('OK:', ok.length); for (const f of falhas) console.log('FALHA:', f);
