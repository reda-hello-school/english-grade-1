/* Hello, School! - offline cache.
   Install caches the app shell only (about 0.7 MB). Everything else - unit pictures,
   sounds, pages - is cached the first time it is used, so a phone on a metered plan
   pays for the unit the child actually opens, not for the whole book.
   Every reply we hand back while offline is a 200 (a real offline page for a page
   request), so an installed Android app (TWA) never sees a 5xx and never treats the
   app as crashed. Bump CACHE with every build. */
const CACHE = 'hello-school-v67';
const OFFLINE = './offline.html';
const CORE = [
"./",
"./assets/aref-ar-700-D30apH1C.woff2",
"./assets/baloo-ar-800-seqr1dGG.woff2",
"./assets/cairo-700-arabic-D3nDedWX.woff2",
"./assets/index-CG1gEhWb.js",
"./assets/index-CxE10La4.css",
"./assets/sounds-M-jMJOYe.js",
"./assets/u1.voice-Bg4mfo1f.js",
"./assets/u2.voice-C_rPCCn6.js",
"./assets/u3.voice-DTUFXC18.js",
"./assets/u4.voice-ClMoKL05.js",
"./assets/u5.voice-aL3MdaZp.js",
"./assets/u6.voice-VEqCP60D.js",
"./icons/icon-192.png",
"./index.html",
OFFLINE
];

const FALLBACK = '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">'
  + '<meta name="viewport" content="width=device-width,initial-scale=1"><title>لا يوجد اتصال</title>'
  + '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;'
  + 'background:#FFF9EE;color:#1F3A63;font:16px/1.6 -apple-system,BlinkMacSystemFont,Roboto,sans-serif;text-align:center">'
  + '<div><div style="font-size:40px">📶</div><p style="font-weight:800">لا يوجد اتصال بالإنترنت</p>'
  + '<p style="color:#5A6E76">وصّلي الإنترنت وجرّبي تاني.</p></div></body></html>';

function offlinePage() {
  return new Response(FALLBACK, {
    status: 200,
    statusText: 'OK',
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(CORE.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function ranged(hit, range) {
  const buf = await hit.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(range || '');
  if (!m) return hit;
  const size = buf.byteLength;
  let start = m[1] === '' ? size - parseInt(m[2], 10) : parseInt(m[1], 10);
  let end = (m[1] === '' || m[2] === '') ? size - 1 : parseInt(m[2], 10);
  if (start < 0 || isNaN(start)) start = 0;
  if (end >= size || isNaN(end)) end = size - 1;
  return new Response(buf.slice(start, end + 1), {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': hit.headers.get('Content-Type') || 'application/octet-stream',
      'Content-Range': 'bytes ' + start + '-' + end + '/' + size,
      'Accept-Ranges': 'bytes'
    }
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 5000);
        const fresh = await fetch(req, { signal: ctrl.signal });
        clearTimeout(timer);
        if (fresh && fresh.ok) {
          cache.put('./', fresh.clone());
          return fresh;
        }
        throw new Error('status ' + (fresh && fresh.status));
      } catch (e) {
        const scope = new URL(self.registration.scope).pathname;
        const isRoot = url.pathname === scope || url.pathname === scope + 'index.html';
        const origin = self.location.origin;
        let hit = await cache.match(origin + url.pathname);
        if (!hit && isRoot) hit = await cache.match(origin + scope);
        if (!hit) hit = await cache.match(origin + scope + 'offline.html');
        return hit || offlinePage();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) {
      const range = req.headers.get('range');
      if (range) {
        try { return await ranged(hit, range); } catch (e) { return hit; }
      }
      return hit;
    }
    try {
      const fresh = await fetch(req);
      if (fresh && fresh.ok) cache.put(req, fresh.clone());
      return fresh;
    } catch (e) {
      return new Response('', { status: 200, statusText: 'OK', headers: { 'Cache-Control': 'no-store' } });
    }
  })());
});
