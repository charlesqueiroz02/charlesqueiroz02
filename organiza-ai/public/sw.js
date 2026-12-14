/* Organiza AI — Service Worker
 * - Depois da 1ª visita com internet, o app abre mesmo offline (telas e arquivos em cache).
 * - Dados financeiros NUNCA passam pelo cache: ficam no navegador (localStorage) e a
 *   API (/api/...) vai sempre direto para a rede.
 * - "Compartilhar → Organiza" (Android): recebe PDFs e fotos de outros apps e abre a
 *   tela Importar com eles (ver share_target no manifest.webmanifest).
 * Ao publicar uma versão nova, aumente VERSION.
 */
const VERSION = 'organiza-v1.5.0';
const SHELL = `${VERSION}-shell`;
const SHARE = 'organiza-compartilhados';
const PRECACHE = ['/', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (e) => {
  // Não chama skipWaiting aqui: o app mostra "Nova versão disponível" e a pessoa escolhe quando atualizar
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await cache.addAll(PRECACHE);
    // Todas as telas do app (lista gerada no build): abre offline mesmo o que nunca foi visitado
    try {
      const list = await (await fetch('/precache.json', { cache: 'no-store' })).json();
      await cache.addAll(list);
    } catch { /* em desenvolvimento não há lista: segue só com o básico */ }
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHARE && !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });

/** Guarda os arquivos compartilhados e abre a tela Importar, que os lê e apaga. */
async function receiveShare(request) {
  try {
    const form = await request.formData();
    const files = form.getAll('files').filter((f) => f && typeof f === 'object' && 'name' in f).slice(0, 10);
    const cache = await caches.open(SHARE);
    await Promise.all(files.map((f, i) =>
      cache.put(`/compartilhado/${Date.now()}-${i}`, new Response(f, {
        headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(f.name || `arquivo-${i + 1}`) },
      }))));
  } catch (err) {
    console.warn('Falha ao receber arquivo compartilhado', err);
  }
  return Response.redirect('/?compartilhado=1', 303);
}

const networkFirst = async (req) => {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = (await cache.match(req)) || (await cache.match('/'));
    if (hit) return hit;
    throw new Error('offline');
  }
};

const cacheFirst = async (req) => {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  // Fontes do Google chegam como resposta "opaca" (outro domínio): também vale guardar
  if (res.ok || res.type === 'opaque') (await caches.open(SHELL)).put(req, res.clone());
  return res;
};

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);

  if (req.method === 'POST' && url.origin === self.location.origin && url.pathname === '/compartilhar') {
    e.respondWith(receiveShare(req));
    return;
  }
  if (req.method !== 'GET') return;

  if (url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com')) {
    e.respondWith(cacheFirst(req).catch(() => new Response('', { status: 504 })));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // sempre rede, nunca cache

  if (req.mode === 'navigate') {
    e.respondWith(networkFirst(req));
    return;
  }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || /\.(ico|svg|png|webmanifest)$/.test(url.pathname)) {
    e.respondWith(cacheFirst(req));
  }
});
