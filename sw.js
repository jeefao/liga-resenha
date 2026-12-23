// Liga Resenha V6 — service worker
// Troque o número de CACHE a cada publicação.
// Os dados das ligas (Supabase, outro domínio) NUNCA passam por este cache.
const CACHE='liga-resenha-v6-pwa-62';
const ASSETS=['./','./index.html','./app.js','./teste.js','./app.css','./logo.png','./manifest.webmanifest','./vendor/supabase-2.119.0.js','./icon-192.png','./icon-512.png','./icon-maskable.png','./badge-96.png'];

self.addEventListener('install',e=>e.waitUntil(
  caches.open(CACHE)
    // cache:'reload' ignora o cache HTTP do navegador: garante arquivos da publicação atual
    .then(c=>c.addAll(ASSETS.map(u=>new Request(u,{cache:'reload'}))))
    .then(()=>self.skipWaiting())
));

self.addEventListener('activate',e=>e.waitUntil(
  caches.keys()
    .then(keys=>Promise.all(keys.filter(k=>k.startsWith('liga-resenha-')&&k!==CACHE).map(k=>caches.delete(k))))
    .then(()=>self.clients.claim())
));

self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET'||new URL(req.url).origin!==self.location.origin)return;
  // Páginas e código do app: sempre tenta a versão
  // mais nova na internet; sem conexão, usa a guardada. A chave do cache ignora o "?..." do endereço.
  const u=new URL(req.url);u.search='';if(u.pathname.endsWith('/'))u.pathname+='index.html';
  const chave=u.href;
  if(req.mode==='navigate'||/\.(html|js|css|webmanifest)$/.test(u.pathname)&&!u.pathname.includes('/vendor/')){
    e.respondWith(
      fetch(req.url,{cache:'no-cache',credentials:'same-origin'})
        .then(r=>{
          if(r.ok){const copy=r.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(chave,copy)));}
          return r;
        })
        .catch(()=>caches.match(chave).then(r=>r||caches.match(new URL('./index.html',self.registration.scope).href)))
    );
    return;
  }
  e.respondWith(caches.match(req,{ignoreSearch:true}).then(r=>r||fetch(req)));
});

// Avisos no celular: pedidos de acesso/senha (dono), aprovação e inscrição pendente (atletas)
self.addEventListener('push',e=>{
  let d={};try{d=e.data?e.data.json():{}}catch{d={body:e.data&&e.data.text()}}
  e.waitUntil(Promise.all([self.registration.showNotification(d.title||'Liga Resenha',{
    body:d.body||'',tag:d.tag,icon:'./icon-192.png',badge:'./badge-96.png',data:{url:d.url||''}
  }),
  // app aberto: atualiza o sino na hora
  self.clients.matchAll({type:'window'}).then(cs=>cs.forEach(c=>c.postMessage({aviso:true})))]));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  const url=(e.notification.data&&e.notification.data.url)||'',alvo=new URL('./'+url,self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{
    const c=cs.find(x=>x.url.startsWith(self.registration.scope));
    if(c){if(url==='#usuarios')c.postMessage({abrir:'usuarios'});return c.focus()}
    return self.clients.openWindow(alvo);
  }));
});
