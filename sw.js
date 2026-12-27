// Abre do cache (funciona offline) e atualiza em segundo plano para a próxima abertura.
importScripts('sw-cloud.js');
const PREFIX = 'minhas-tarefas-', CACHE = PREFIX + 'v4';
const FILES = ['./', 'cloud.js?v=4', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/icon-180.png'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));
// Só apaga caches deste app: outros sites do mesmo usuário dividem a mesma origem.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? self.registration.scope : e.request.url;
  const net = caches.open(CACHE).then(async c => {
    const r = await fetch(key, {cache: 'no-cache'}); if (r.ok) await c.put(key, r.clone()); return r;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(caches.open(CACHE).then(c => c.match(key)).then(hit => hit || net));
});

// Avisos enviados pelo agendador (servidor/agendador.gs).
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json().data || {}; } catch {}
  e.waitUntil(self.registration.showNotification(d.title || 'Minhas Tarefas', {
    body: d.body || '', tag: d.tag || 'minhas-tarefas', renotify: true, icon: 'icons/icon-192.png', lang: 'pt-BR', data: d,
    actions: d.id ? [{action: 'feita', title: 'Feita'}, {action: 'adiar', title: 'Lembrar em 1 hora'}] : []}));
});
async function agir(acao, d){
  const h = new Date(), hoje = [h.getFullYear(), String(h.getMonth() + 1).padStart(2, '0'), String(h.getDate()).padStart(2, '0')].join('-');
  try { await (acao === 'feita' ? nuvem.markDone(d.id, d.day, hoje) : nuvem.snooze(d.id, d.day, Date.now() + 3600000)); }
  catch (err) {
    console.warn(err);
    await self.registration.showNotification('Não deu para salvar', {body: `Abra o app para atualizar "${d.title}".`, tag: d.tag, icon: 'icons/icon-192.png', lang: 'pt-BR'});
  }
}
self.addEventListener('notificationclick', e => {
  e.notification.close();
  if (e.action) return e.waitUntil(agir(e.action, e.notification.data));
  e.waitUntil(self.clients.matchAll({type: 'window'}).then(ws => ws.length ? ws[0].focus() : self.clients.openWindow(self.registration.scope)));
});
