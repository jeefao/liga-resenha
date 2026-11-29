// Liga Resenha V6 — envia os avisos (notificação push) aos celulares.
// É acordada pelo banco quando alguém pede acesso ou senha nova, quando
// um atleta é aprovado e quando o financeiro avisa quem não pagou.
// Não recebe nada de quem chama: busca no banco só os avisos ainda não
// enviados, então uma chamada à toa não envia nada.
// A chave service_role vem do próprio servidor do Supabase (variável de
// ambiente automática) e nunca vai para o app.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import webpush from 'npm:web-push@3.6.7';

const TEXTOS: Record<string, (nome: string) => { title: string; body: string }> = {
  acesso: (n) => ({ title: 'Pedido de acesso', body: `${n} pediu acesso ao app. Toque para ver.` }),
  senha: (n) => ({ title: 'Pedido de senha nova', body: `${n} pediu uma senha nova. Toque para ver.` }),
  aprovado: () => ({ title: 'Acesso aprovado', body: 'Seu acesso à Liga Resenha foi aprovado! Toque para abrir.' }),
  teste: () => ({ title: 'Avisos ligados', body: 'Os avisos da Liga Resenha vão chegar neste celular.' }),
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('use POST', { status: 405 });
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data, error } = await sb.rpc('push_pendentes');
  if (error) { console.error('push_pendentes', error.message); return Response.json({ ok: false }, { status: 500 }); }
  const avisos = data?.avisos ?? [];
  if (!avisos.length) return Response.json({ ok: true, enviados: 0 });
  if (!data.publica || !data.privada) { console.error('chaves VAPID ausentes no Vault'); return Response.json({ ok: false }, { status: 500 }); }
  webpush.setVapidDetails('https://www.ligaresenha.com.br', data.publica, data.privada);

  const descartar = new Set<string>();
  let enviados = 0;
  for (const a of avisos) {
    const t = a.titulo && a.texto ? { title: a.titulo, body: a.texto } : (TEXTOS[a.tipo] ?? TEXTOS.teste)(a.nome || 'Alguém');
    // pedidos de acesso/senha abrem Usuários (dono); o resto abre o app
    const url = a.tipo === 'acesso' || a.tipo === 'senha' ? '#usuarios' : '';
    const corpo = JSON.stringify({ ...t, url, tag: `lr-${a.tipo}-${a.id}` });
    // com destinos: só esses usuários; sem destinos: os celulares do dono
    const alvos = data.inscricoes.filter((i: { user_id: string; dono: boolean }) =>
      Array.isArray(a.destinos) ? a.destinos.includes(i.user_id) : i.dono);
    for (const i of alvos) {
      if (descartar.has(i.endpoint)) continue;
      try {
        await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, corpo, { TTL: 86400, urgency: 'high' });
        enviados++;
      } catch (e) {
        const st = (e as { statusCode?: number }).statusCode;
        if (st === 404 || st === 410) descartar.add(i.endpoint);
        else console.error('envio falhou', st, (e as Error).message);
      }
    }
  }
  if (descartar.size) await sb.rpc('push_descartar', { p_endpoints: [...descartar] });
  return Response.json({ ok: true, enviados, descartados: descartar.size });
});
