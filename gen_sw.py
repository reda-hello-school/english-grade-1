import json, os, sys

cache = sys.argv[1]
dist = 'dist'

files = []
for root, dirs, names in os.walk(dist):
    for n in names:
        p = os.path.relpath(os.path.join(root, n), dist).replace(os.sep, '/')
        if p == 'sw.js' or p.startswith('download/') or p.startswith('archive/'):
            continue
        files.append('./' + p)

def is_core(p):
    return (p in ('./index.html', './manifest.webmanifest')
            or p.endswith('.js') or p.endswith('.css') or p.endswith('.woff2')
            or p == './icons/icon-192.png')

core = ['./'] + sorted([p for p in files if is_core(p)])
allf = ['./'] + sorted(files)

SW = r"""/* Hello, School! - offline cache for the whole book.
   Generated at build time. CORE is cached during install so the app opens
   instantly and offline; ALL is every file the six units need, filled in the
   background right after the first visit so the whole book works with no
   connection. Bump CACHE with every build. */
const CACHE = '__CACHE__';
const CORE = __CORE__;
const ALL = __ALL__;

let filling = null;

function fill() {
  if (filling) return filling;
  filling = (async () => {
    const cache = await caches.open(CACHE);
    const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
    let todo = ALL.filter((u) => !have.has(new URL(u, self.location.href).pathname));
    let failed = [];
    const drain = async () => {
      let u;
      while ((u = todo.shift())) {
        try {
          const res = await fetch(new Request(u, { cache: 'reload' }));
          if (!res || !res.ok) throw new Error('status ' + (res && res.status));
          await cache.put(u, res);
        } catch (e) {
          failed.push(u);
        }
      }
    };
    await Promise.all([drain(), drain(), drain(), drain(), drain(), drain()]);
    if (failed.length) {
      todo = failed.slice();
      failed = [];
      await Promise.all([drain(), drain(), drain(), drain()]);
    }
    const cached = (await cache.keys()).length - 1;
    try {
      await cache.put('./__offline.json', new Response(JSON.stringify({
        total: ALL.length, cached: cached, failed: failed.slice(0, 20), failedCount: failed.length, at: Date.now()
      }), { headers: { 'Content-Type': 'application/json' } }));
    } catch (e) {}
    filling = null;
    try {
      const list = await self.clients.matchAll({ includeUncontrolled: true });
      list.forEach((c) => c.postMessage({ type: 'hs-offline', total: ALL.length, cached: cached, failed: failed.length }));
    } catch (e) {}
    return failed.length;
  })();
  return filling;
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
    fill();
  })());
});

self.addEventListener('message', (event) => {
  const d = event.data || {};
  if (d && d.type === 'hs-fill') fill();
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
        const hit = (await cache.match('./')) || (await cache.match(req));
        return hit || new Response('Offline and not cached yet.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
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
      return new Response('', { status: 504 });
    }
  })());
});
"""

SW = SW.replace('__CACHE__', cache).replace('__CORE__', json.dumps(core, indent=0)).replace('__ALL__', json.dumps(allf, indent=0))
open(os.path.join(dist, 'sw.js'), 'w').write(SW)

import re

# The source zip may carry its own manifest and icon set (v53 onwards: the app
# is named "Hello English G1" with the boy-and-girl icon). When it does, that
# manifest and those icons are what ship; otherwise fall back to the originals.
src = sys.argv[2] if len(sys.argv) > 2 else ''
src_manifest = os.path.join(src, 'manifest.webmanifest') if src else ''
if src_manifest and os.path.isfile(src_manifest):
    mj = json.load(open(src_manifest, encoding='utf-8'))
    open(os.path.join(dist, 'manifest.webmanifest'), 'w', encoding='utf-8').write(
        json.dumps(mj, indent=2, ensure_ascii=False) + '\n')
    APP_NAME = mj.get('name') or 'Hello English G1'
    APP_SHORT = mj.get('short_name') or APP_NAME
    THEME = mj.get('theme_color') or '#1F3A63'
else:
    APP_NAME = 'Hello, School! - Grade 1 English'
    APP_SHORT = 'Hello School'
    THEME = '#1F3A63'
    manifest = {
        "id": "./",
        "name": APP_NAME,
        "short_name": APP_SHORT,
        "description": "Grade 1 English book: six units with two facing pages each, tap-to-hear words, games and a parents' report.",
        "lang": "ar",
        "dir": "rtl",
        "start_url": "./",
        "scope": "./",
        "display": "standalone",
        "orientation": "any",
        "background_color": "#FDFCF6",
        "theme_color": THEME,
        "categories": ["education", "books"],
        "icons": [
            {"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
            {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
            {"src": "icons/icon-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"},
        ],
    }
    open(os.path.join(dist, 'manifest.webmanifest'), 'w', encoding='utf-8').write(
        json.dumps(manifest, indent=2, ensure_ascii=False) + '\n')

icons_dir = os.path.join(dist, 'icons')
has180 = os.path.isfile(os.path.join(icons_dir, 'apple-touch-icon-180.png'))
hasFav = os.path.isfile(os.path.join(icons_dir, 'favicon-32.png'))
apple = './icons/apple-touch-icon-180.png' if has180 else './icons/icon-192.png'

head = (
    '<!--hs-head-start-->'
    + ('<link rel="icon" type="image/png" sizes="32x32" href="./icons/favicon-32.png">' if hasFav else '')
    + '<link rel="manifest" href="./manifest.webmanifest">'
    + '<link rel="apple-touch-icon" href="' + apple + '">'
    + '<meta name="theme-color" content="' + THEME + '">'
    '<meta name="mobile-web-app-capable" content="yes">'
    '<meta name="apple-mobile-web-app-capable" content="yes">'
    '<meta name="apple-mobile-web-app-status-bar-style" content="default">'
    '<meta name="apple-mobile-web-app-title" content="' + APP_SHORT + '">'
    '<script>window.__hsInstall=0;window.addEventListener("beforeinstallprompt",function(){window.__hsInstall=1});</script>'
    '<!--hs-head-end-->'
)
p = os.path.join(dist, 'index.html')
s = open(p, encoding='utf-8').read()
if 'hs-head-start' in s:
    s = re.sub(r'<!--hs-head-start-->.*?<!--hs-head-end-->', head, s, count=1, flags=re.S)
else:
    s = s.replace('<head>', '<head>' + head, 1)
s = re.sub(r'<title>.*?</title>', '<title>' + APP_NAME + '</title>', s, count=1, flags=re.S)
if 'serviceWorker' not in s:
    s = s.replace('</body>', "<script>if('serviceWorker' in navigator){navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(function(){})}</script></body>", 1)
open(p, 'w', encoding='utf-8').write(s)

print('sw: core %d files, all %d files, cache %s' % (len(core), len(allf), cache))
