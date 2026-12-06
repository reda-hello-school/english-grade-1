const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const SITE = process.argv[3] || 'https://reda-hello-school.github.io/english-grade-1/';
const CACHE = process.argv[2] || 'hello-school-v43';
const OUT = '/tmp/apk/verify43.json';
const state = { started: new Date().toISOString(), pages: [] };
const save = () => fs.writeFileSync(OUT, JSON.stringify(state, null, 2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJSON = (u) => new Promise((res, rej) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));

(async () => {
  const port = 9530, prof = '/tmp/p43-' + Date.now();
  const chrome = spawn('google-chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage', 'about:blank'], { stdio: 'ignore' });
  let list = null;
  for (let i = 0; i < 100; i++) { try { list = await getJSON(`http://127.0.0.1:${port}/json/list`); if (list && list.length) break; } catch (e) { } await sleep(300); }
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = new Map(); const waits = [];
  const responses = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); return; }
    if (m.method === 'Network.responseReceived') { const r = m.params.response; responses.push({ url: r.url, sw: !!r.fromServiceWorker, cache: !!(r.fromDiskCache || r.fromPrefetchCache), status: r.status }); }
    for (let i = waits.length - 1; i >= 0; i--) if (waits[i].name === m.method) { waits[i].res(m.params); waits.splice(i, 1); }
  };
  const send = (method, params = {}, sid) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); const msg = { id: i, method, params }; if (sid) msg.sessionId = sid; ws.send(JSON.stringify(msg)); });
  const ev = (s) => send('Runtime.evaluate', { expression: `(async () => { ${s} })()`, awaitPromise: true, returnByValue: true }).then((r) => { if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300)); return r.result.value; });
  const wait = (n, ms = 120000) => new Promise((res, rej) => { const w = { name: n, res }; waits.push(w); setTimeout(() => rej(new Error('timeout ' + n)), ms); });

  await send('Page.enable'); await send('Network.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: SITE });
  await wait('Page.loadEventFired', 60000).catch(() => null);

  let fill = null;
  for (let i = 0; i < 60; i++) {
    const t = await ev(`const c = await caches.open('${CACHE}'); const m = await c.match('./__offline.json'); if(!m) return ''; const j=JSON.parse(await m.text()); j.keys=(await c.keys()).length; return JSON.stringify(j);`).catch(() => '');
    if (t) { fill = JSON.parse(t); break; }
    await sleep(2000);
  }
  state.fill = fill || { error: 'timeout' };
  state.home = JSON.parse(await ev(`
    return JSON.stringify({build:(document.querySelector('footer')||{}).getAttribute?document.querySelector('footer').getAttribute('data-build'):null,
      units:[...document.querySelectorAll('button')].filter(b=>/^Unit \\d/.test(b.innerText.trim())).length,
      testsCard:(document.querySelector('.sh-tests-card')||{}).innerText, bundle:[...performance.getEntriesByType('resource')].map(e=>e.name).filter(n=>/assets\\/index-.*\\.js/.test(n)).map(n=>n.split('/').pop())});`));
  save();

  const targets = await send('Target.getTargets');
  const swT = (targets.targetInfos || []).find((t) => t.type === 'service_worker');
  if (swT) {
    const att = await send('Target.attachToTarget', { targetId: swT.targetId, flatten: true });
    await send('Network.enable', {}, att.sessionId);
    await send('Network.setBlockedURLs', { urls: ['*'] }, att.sessionId);
    state.swBlocked = true;
  } else state.swBlocked = false;
  await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });

  responses.length = 0;
  const t0 = Date.now();
  const l = wait('Page.loadEventFired', 60000).catch(() => null);
  await send('Page.reload', {});
  await l; await sleep(2000);
  state.offlineHome = Object.assign({ ms: Date.now() - t0 }, JSON.parse(await ev(`
    return JSON.stringify({online:navigator.onLine, build:(document.querySelector('footer')||{}).getAttribute?document.querySelector('footer').getAttribute('data-build'):null,
    units:[...document.querySelectorAll('button')].filter(b=>/^Unit \\d/.test(b.innerText.trim())).length, testsCard:!!document.querySelector('.sh-tests-card')});`)));
  save();

  const open = await ev(`
    const card=document.querySelector('.sh-tests-card'); if(card) card.click();
    await new Promise(r=>setTimeout(r,1200));
    const img=document.querySelector('.sh-tv-page');
    const counter=(document.querySelector('.sh-tv-n')||{}).innerText||'';
    return JSON.stringify({opened:!!card, counter, src:img?img.currentSrc.split('/').pop():null, complete:img?img.complete:null, w:img?img.naturalWidth:0});`);
  state.testsOpen = JSON.parse(open);
  save();

  const snap = async () => JSON.parse(await ev(`
    const img=document.querySelector('.sh-tv-page');
    const counter=(document.querySelector('.sh-tv-n')||{}).innerText||'';
    return JSON.stringify({counter, src:img?img.currentSrc.split('/').pop():null, complete:img?img.complete:null, w:img?img.naturalWidth:0, h:img?img.naturalHeight:0});`));

  state.pages.push(await snap());
  for (let k = 0; k < 3; k++) {
    await ev(`const b=[...document.querySelectorAll('button')].find(x=>/التالي/.test(x.innerText)); if(b) b.click(); await new Promise(r=>setTimeout(r,700)); return 'ok';`);
    state.pages.push(await snap());
    save();
  }
  await ev(`for(let i=0;i<45;i++){ const b=[...document.querySelectorAll('button')].find(x=>/التالي/.test(x.innerText)); if(!b||b.disabled) break; b.click(); await new Promise(r=>setTimeout(r,60)); } return 'ok';`);
  await sleep(1500);
  state.lastPage = await snap();
  state.resourceTiming = JSON.parse(await ev(`
    const res=performance.getEntriesByType('resource').filter(e=>/assets\\/p-0/.test(e.name)).map(e=>({n:e.name.split('/').pop(), t:e.transferSize, d:e.decodedBodySize}));
    return JSON.stringify({count:res.length, allZeroTransfer:res.every(r=>r.t===0), sample:res.slice(0,4), decodedTotal:res.reduce((a,r)=>a+(r.d||0),0)});`));
  const imgResponses = responses.filter((r) => /assets\/p-0/.test(r.url));
  state.network = { totalResponses: responses.length, imageResponses: imgResponses.length, allFromSW: imgResponses.every((r) => r.sw), sample: imgResponses.slice(0, 3) };
  save();
  chrome.kill('SIGKILL');
  console.log('DONE');
  process.exit(0);
})().catch((e) => { state.error = String(e && e.stack || e).slice(0, 500); save(); console.log('ERR ' + e); process.exit(1); });
