const { spawn, execSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const https = require('https');
const SITE = 'https://reda-hello-school.github.io/english-grade-1/';
const OUT = '/tmp/apk/upd.json';
const st = { started: new Date().toISOString(), reloads: [] };
const save = () => fs.writeFileSync(OUT, JSON.stringify(st, null, 2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJSON = (u) => new Promise((res, rej) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
const getText = (u) => new Promise((res, rej) => https.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => res(d)); }).on('error', rej));

(async () => {
  const port = 9540, prof = '/tmp/upd-' + Date.now();
  const chrome = spawn('google-chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage', 'about:blank'], { stdio: 'ignore' });
  let list = null;
  for (let i = 0; i < 100; i++) { try { list = await getJSON(`http://127.0.0.1:${port}/json/list`); if (list && list.length) break; } catch (e) { } await sleep(300); }
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = new Map(); const waits = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); return; }
    for (let i = waits.length - 1; i >= 0; i--) if (waits[i].name === m.method) { waits[i].res(m.params); waits.splice(i, 1); }
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = (s) => send('Runtime.evaluate', { expression: `(async () => { ${s} })()`, awaitPromise: true, returnByValue: true }).then((r) => { if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 200)); return r.result.value; });
  const wait = (n, ms = 60000) => new Promise((res, rej) => { const w = { name: n, res }; waits.push(w); setTimeout(() => rej(new Error('timeout ' + n)), ms); });

  await send('Page.enable'); await send('Network.enable'); await send('Runtime.enable');

  const readState = async (tag) => {
    const r = JSON.parse(await ev(`
      const reg = await navigator.serviceWorker.getRegistration();
      return JSON.stringify({ build:(document.querySelector('footer')||{}).getAttribute?document.querySelector('footer').getAttribute('data-build'):null,
        bundles:[...performance.getEntriesByType('resource')].map(e=>e.name).filter(n=>/assets\\/index-.*\\.js/.test(n)).map(n=>n.split('/').pop()),
        caches: await caches.keys(),
        controller: navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL.split('/').pop() : null,
        waiting: !!(reg && reg.waiting), installing: !!(reg && reg.installing), active: !!(reg && reg.active) });`));
    st[tag] = r; save(); return r;
  };

  // 1. load the current live build (v43)
  await send('Page.navigate', { url: SITE });
  await wait('Page.loadEventFired', 60000).catch(() => null);
  await sleep(3000);
  await readState('beforeDeploy');

  // 2. deploy v44
  try { st.deploy = execSync('bash /downloads/github-deploy2.sh /downloads/hello-school-v44.zip english-grade-1', { encoding: 'utf8' }).trim(); }
  catch (e) { st.deployError = String(e).slice(0, 300); }
  save();

  // 3. wait until the CDN serves v44
  const t0 = Date.now();
  let served = '';
  for (let i = 0; i < 40; i++) {
    try { const t = await getText(SITE + 'sw.js'); const m = t.match(/hello-school-v\d+/); served = m ? m[0] : ''; } catch (e) { }
    if (served === 'hello-school-v44') break;
    await sleep(3000);
  }
  st.serverServes = served; st.serverWaitMs = Date.now() - t0; save();

  // 4. reload 1..3 exactly like a phone would
  for (let n = 1; n <= 3; n++) {
    const l = wait('Page.loadEventFired', 60000).catch(() => null);
    await send('Page.reload', {});
    await l;
    await sleep(3500);
    const r = await readState('reload' + n);
    st.reloads.push({ n, build: r.build, bundle: r.bundles[r.bundles.length - 1], caches: r.caches, controller: r.controller });
    save();
    if (r.build === 'v44') break;
  }
  chrome.kill('SIGKILL');
  console.log('DONE');
  process.exit(0);
})().catch((e) => { st.error = String(e && e.stack || e).slice(0, 400); save(); console.log('ERR ' + e); process.exit(1); });
