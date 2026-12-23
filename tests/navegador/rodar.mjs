// Roda todos os testes de navegador do app (index.html) com um Supabase simulado (mock.mjs).
// Uso: npm run test:navegador   (precisa do Google Chrome instalado no caminho padrão do Windows)
// Prints e PDFs gerados ficam em tests/navegador/saida (fora do Git).
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(AQUI, '..', '..');
const SAIDA = join(AQUI, 'saida');
mkdirSync(SAIDA, { recursive: true });

// [arquivo, argumento extra] — os testes com "partes" recebem a última parte
const TESTES = [
  ['teste-ordem.mjs', SAIDA], ['teste-placar.mjs', SAIDA], ['teste-folhas2.mjs', SAIDA],
  ['teste-temporadas.mjs', SAIDA], ['teste-atletas.mjs', SAIDA], ['teste-rolagem.mjs', '1'],
  ['teste-subs.mjs', '3'], ['teste-grupos-lesao.mjs', '1'], ['teste-tela-grupos.mjs', '1'], ['teste-regras.mjs', '1', SAIDA], ['teste-chave.mjs', SAIDA], ['teste-acesso.mjs', SAIDA], ['teste-permissoes.mjs', SAIDA], ['teste-financas.mjs', SAIDA], ['teste-senha.mjs', SAIDA], ['teste-painel.mjs', SAIDA], ['teste-pagamentos.mjs', SAIDA], ['teste-regulamento.mjs', SAIDA], ['teste-placares.mjs', SAIDA], ['teste-avisos.mjs', SAIDA], ['teste-avisos-atletas.mjs', SAIDA], ['teste-notificacoes.mjs', SAIDA], ['teste-minimizados.mjs', SAIDA], ['teste-titulares.mjs', SAIDA], ['teste-premiacao.mjs', SAIDA], ['teste-suplentes.mjs', SAIDA], ['teste-encerradas.mjs', SAIDA], ['teste-topo-chave.mjs', SAIDA], ['teste-grupos-abas.mjs', SAIDA], ['teste-visibilidade.mjs', SAIDA], ['teste-modo-teste.mjs', SAIDA], ['teste-prioridade.mjs', SAIDA], ['teste-presenca.mjs', SAIDA], ['teste-desempate.mjs', SAIDA], ['teste-dupla-empatada.mjs', SAIDA],
];
const so = process.argv[2];
const fila = TESTES.filter(([arq]) => !so || arq.includes(so));
let ok = 0, falhas = 0;
const rodar = ([arq, ...extra]) => new Promise((fim) => {
  const p = spawn(process.execPath, [join(AQUI, arq), RAIZ, ...extra], { cwd: AQUI, timeout: 300000 });
  let saida = '';
  p.stdout.setEncoding('utf8').on('data', (d) => (saida += d)); p.stderr.setEncoding('utf8').on('data', (d) => (saida += d));
  p.on('close', (status) => {
    const m = saida.match(/OK: (\d+)/), f = saida.split('\n').filter((l) => l.startsWith('FALHA'));
    if (!m || status !== 0) { falhas++; console.log(`✗ ${arq}: não terminou\n${saida.split('\n').filter((l) => !l.startsWith('    at')).slice(-8).join('\n')}`); return fim(); }
    ok += +m[1]; falhas += f.length;
    console.log(`${f.length ? '✗' : '✓'} ${arq}: ${m[1]} ok${f.length ? ', ' + f.length + ' falha(s)' : ''}`);
    f.forEach((l) => console.log('   ' + l));
    fim();
  });
});
// cada teste tem processo, porta e perfil do Chrome próprios: rodam 4 por vez
await Promise.all(Array.from({ length: 4 }, async () => { while (fila.length) await rodar(fila.shift()); }));
console.log(`\nTotal: ${ok} verificações ok, ${falhas} falha(s).`);
process.exit(falhas ? 1 : 0);
