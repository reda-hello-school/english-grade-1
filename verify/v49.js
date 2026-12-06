const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const SITE = 'https://reda-hello-school.github.io/english-grade-1/';
const CACHE = 'hello-school-v49';
const MODE = process.argv[2] || 'online';
const OUT = '/tmp/hello-school-verify-' + MODE + '.json';
const st = { mode: MODE, started: new Date().toISOString() };
const save = () => fs.writeFileSync(OUT, JSON.stringify(st, null, 2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJSON = (u) => new Promise((res, rej) => http.get(u, (r) => { let d = ''; r.on('data', (c) => (d += c)); r.on('end', () => { try { res(JSON.parse(d)); } catch (e) { rej(e); } }); }).on('error', rej));
const HOOK = `
  if(!window.__alog){ window.__alog=[];
    const AC=window.AudioContext||window.webkitAudioContext;
    const oc=AC.prototype.createBufferSource;
    AC.prototype.createBufferSource=function(){
      const s=oc.call(this); const os=s.start.bind(s);
      s.start=function(...a){
        const rec={kind:'buffer', buf:s.buffer?+s.buffer.duration.toFixed(2):null, ctx0:+s.context.currentTime.toFixed(3), ended:false, ctxRef:s.context};
        window.__alog.push(rec); window.__lastRec=rec;
        s.addEventListener('ended',()=>{rec.ended=true;});
        return os.apply(s,a);
      };
      return s;
    };
    const of=window.fetch; window.fetch=function(u,o){try{window.__alog.push({fetch:String(u).split('/').pop().slice(0,44)});}catch(e){}return of.apply(this,arguments);};
    const op=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(){ const rec={kind:'element', src:(this.currentSrc||this.src||'').slice(0,44)}; window.__alog.push(rec); window.__lastRec=rec; rec.el=this; return op.apply(this,arguments); };
  }`;
const NAV = (n) => `
  const ar='٠١٢٣٤٥٦٧٨٩';
  const cur=()=>{const m=((document.querySelector('.sh-tv-n')||{}).innerText||'').match(/[٠-٩]+/); if(!m) return 0; return +m[0].split('').map(c=>ar.indexOf(c)).join('');};
  const btn=(re)=>[...document.querySelectorAll('button')].find(x=>re.test(x.innerText));
  let guard=0; const want=${n};
  while(cur()!==want && guard++<90){ const b=cur()<want?btn(/التالي/):btn(/السابق/); if(!b||b.disabled) break; b.click(); await new Promise(r=>setTimeout(r,180)); }
  await new Promise(r=>setTimeout(r,650));`;
(async () => {
  const port = 9640 + (MODE === 'offline' ? 1 : 0), prof = '/tmp/v49-' + MODE + '-' + Date.now();
  const chrome = spawn('google-chrome', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', '--window-size=420,900', 'about:blank'], { stdio: 'ignore' });
  let list = null;
  for (let i = 0; i < 100; i++) { try { list = await getJSON(`http://127.0.0.1:${port}/json/list`); if (list && list.length) break; } catch (e) { } await sleep(300); }
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = new Map(); const waits = []; const responses = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); return; }
    if (m.method === 'Network.responseReceived') { const r = m.params.response; responses.push({ url: r.url, sw: !!r.fromServiceWorker, status: r.status }); }
    for (let i = waits.length - 1; i >= 0; i--) if (waits[i].name === m.method) { waits[i].res(m.params); waits.splice(i, 1); }
  };
  const send = (method, params = {}, sid) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); const msg = { id: i, method, params }; if (sid) msg.sessionId = sid; ws.send(JSON.stringify(msg)); });
  const ev = (s) => send('Runtime.evaluate', { expression: `(async () => { ${s} })()`, awaitPromise: true, returnByValue: true }).then((r) => { if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value; });
  const wait = (n, ms = 90000) => new Promise((res, rej) => { const w = { name: n, res }; waits.push(w); setTimeout(() => rej(new Error('timeout ' + n)), ms); });
  const step = async (label, script) => { const r = await ev(script); st[label] = r ? JSON.parse(r) : null; save(); return st[label]; };

  await send('Page.enable'); await send('Network.enable'); await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK });
  await send('Page.navigate', { url: SITE });
  await wait('Page.loadEventFired', 60000).catch(() => null);
  await sleep(2200);
  st.home = JSON.parse(await ev(`return JSON.stringify({build:(document.querySelector('footer')||{}).getAttribute?document.querySelector('footer').getAttribute('data-build'):null, bundle:[...performance.getEntriesByType('resource')].map(e=>e.name).filter(n=>/assets\\/index-.*\\.js/.test(n)).map(n=>n.split('/').pop())});`));
  save();
  await step('open', `
    document.querySelector('.sh-tests-card').click();
    await new Promise(r=>setTimeout(r,1700));
    return JSON.stringify({counter:(document.querySelector('.sh-tv-n')||{}).innerText, total:(document.querySelector('.sh-tv-tot')||{}).innerText, hits:document.querySelectorAll('.sh-tv-hit[aria-label]').length, spk:document.querySelectorAll('.sh-tv-spk').length});`);

  const INFO = (n) => NAV(n) + `
    const hits=[...document.querySelectorAll('.sh-tv-hit[aria-label]')];
    const uniq=a=>[...new Set(a)];
    return JSON.stringify({page:cur(), withSpk:uniq(hits.filter(h=>h.querySelector('.sh-tv-spk')).map(h=>h.getAttribute('aria-label'))), noSpk:uniq(hits.filter(h=>!h.querySelector('.sh-tv-spk')).map(h=>h.getAttribute('aria-label')))});`;
  const TAP = (n, label) => NAV(n) + `
    const want2=${JSON.stringify(label)};
    const all=[...document.querySelectorAll('.sh-tv-hit[aria-label]')].filter(h=>h.getAttribute('aria-label')===want2);
    const pick=all.find(h=>h.querySelector('.sh-tv-spk'))||all[0];
    const n0=(window.__alog||[]).length; window.__lastRec=null;
    if(pick) pick.click();
    await new Promise(r=>setTimeout(r,320));
    const rec=window.__lastRec;
    const sample=()=>rec?{kind:rec.kind, buf:rec.buf, ended:!!rec.ended, ctxDelta:rec.ctx0!=null&&rec.ctxRef?+(rec.ctxRef.currentTime-rec.ctx0).toFixed(2):null, elT:rec.el?+rec.el.currentTime.toFixed(2):null, paused:rec.el?rec.el.paused:null, src:rec.el?(rec.el.currentSrc||rec.el.src||'').slice(0,42):null}:null;
    const mid=sample();
    await new Promise(r=>setTimeout(r,700));
    const end=sample();
    return JSON.stringify({page:cur(), label:pick?pick.getAttribute('aria-label'):null, hasButton:pick?!!pick.querySelector('.sh-tv-spk'):null, audioLog:(window.__alog||[]).slice(n0,n0+3).map(x=>x.fetch?x.fetch:(x.kind||'?')), mid, end});`;

  for (const [p, lbl] of [[11,'unlock'],[13,'jacket'],[21,'up'],[21,'spoon'],[25,'jam'],[31,'jellyfish']]) {
    st['tap_' + p + '_' + lbl] = JSON.parse(await ev(TAP(p, lbl))); save();
  }
  const SCANLABEL = 'badgeScan';
  const SCANJS = [
    "const ar='\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669';",
    "const cur=()=>{const m=((document.querySelector('.sh-tv-n')||{}).innerText||'').match(/[\u0660-\u0669]+/); if(!m) return 0; return +m[0].split('').map(c=>ar.indexOf(c)).join('');};",
    "const btn=(re)=>[...document.querySelectorAll('button')].find(x=>re.test(x.innerText));",
    "let g=0; while(cur()!==1 && g++<60){ const b=btn(/\u0627\u0644\u0633\u0627\u0628\u0642/); if(!b||b.disabled) break; b.click(); await new Promise(r=>setTimeout(r,150)); }",
    "await new Promise(r=>setTimeout(r,600));",
    "const map={};",
    "for(let p=1;p<=42;p++){",
    "  const labs=[...new Set([...document.querySelectorAll('.sh-tv-hit[aria-label]')].filter(h=>h.querySelector('.sh-tv-spk')).map(h=>h.getAttribute('aria-label')))];",
    "  if(labs.length) map[p]=labs;",
    "  const b=btn(/\u0627\u0644\u062a\u0627\u0644\u064a/); if(!b||b.disabled) break; b.click(); await new Promise(r=>setTimeout(r,220));",
    "}",
    "return JSON.stringify(map);"
  ].join('\n');
  st[SCANLABEL] = JSON.parse(await ev(SCANJS)); save();


  if (MODE === 'offline') {
    let fill = null;
    for (let i = 0; i < 45; i++) {
      const t = await ev(`const c=await caches.open('${CACHE}'); const m=await c.match('./__offline.json'); if(!m) return ''; const j=JSON.parse(await m.text()); j.keys=(await c.keys()).length; return JSON.stringify(j);`).catch(() => '');
      if (t) { fill = JSON.parse(t); break; }
      await sleep(2000);
    }
    st.fill = fill || { error: 'timeout' }; save();
    const targets = await send('Target.getTargets');
    const swT = (targets.targetInfos || []).find((t) => t.type === 'service_worker');
    if (swT) { const att = await send('Target.attachToTarget', { targetId: swT.targetId, flatten: true }); await send('Network.enable', {}, att.sessionId); await send('Network.setBlockedURLs', { urls: ['*'] }, att.sessionId); st.swBlocked = true; } else st.swBlocked = false;
    await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    responses.length = 0;
    const t0 = Date.now();
    const l = wait('Page.loadEventFired', 60000).catch(() => null);
    await send('Page.reload', {});
    await l; await sleep(2000);
    st.offlineHome = Object.assign({ ms: Date.now() - t0 }, JSON.parse(await ev(`return JSON.stringify({online:navigator.onLine, build:(document.querySelector('footer')||{}).getAttribute?document.querySelector('footer').getAttribute('data-build'):null});`)));
    save();
    await step('off_open', `
      document.querySelector('.sh-tests-card').click();
      await new Promise(r=>setTimeout(r,1800));
      const img=document.querySelector('.sh-tv-page');
      const trees=[...document.querySelectorAll('.sh-tv-hit')].filter(h=>h.getAttribute('aria-label')==='tree');
      const c=trees[trees.length-1]; if(c) c.click();
      await new Promise(r=>setTimeout(r,800));
      const badge=document.querySelector('.sh-tv-badge');
      return JSON.stringify({counter:(document.querySelector('.sh-tv-n')||{}).innerText, complete:img?img.complete:null, w:img?img.naturalWidth:0, badge:badge?badge.innerText:null, total:(document.querySelector('.sh-tv-tot')||{}).innerText});`);
    for (const [p, lbl] of [[11,'unlock'],[13,'jacket'],[21,'up'],[21,'spoon'],[25,'jam'],[31,'jellyfish']]) {
      st['off_tap_' + p + '_' + lbl] = JSON.parse(await ev(TAP(p, lbl))); save();
    }
    const SCANLABEL = 'off_badgeScan';
  const SCANJS = [
    "const ar='\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669';",
    "const cur=()=>{const m=((document.querySelector('.sh-tv-n')||{}).innerText||'').match(/[\u0660-\u0669]+/); if(!m) return 0; return +m[0].split('').map(c=>ar.indexOf(c)).join('');};",
    "const btn=(re)=>[...document.querySelectorAll('button')].find(x=>re.test(x.innerText));",
    "let g=0; while(cur()!==1 && g++<60){ const b=btn(/\u0627\u0644\u0633\u0627\u0628\u0642/); if(!b||b.disabled) break; b.click(); await new Promise(r=>setTimeout(r,150)); }",
    "await new Promise(r=>setTimeout(r,600));",
    "const map={};",
    "for(let p=1;p<=42;p++){",
    "  const labs=[...new Set([...document.querySelectorAll('.sh-tv-hit[aria-label]')].filter(h=>h.querySelector('.sh-tv-spk')).map(h=>h.getAttribute('aria-label')))];",
    "  if(labs.length) map[p]=labs;",
    "  const b=btn(/\u0627\u0644\u062a\u0627\u0644\u064a/); if(!b||b.disabled) break; b.click(); await new Promise(r=>setTimeout(r,220));",
    "}",
    "return JSON.stringify(map);"
  ].join('\n');
  st[SCANLABEL] = JSON.parse(await ev(SCANJS)); save();

    await step('off_pages', `
      const seen=[];
      for(let k=0;k<3;k++){ const b=[...document.querySelectorAll('button')].find(x=>/التالي/.test(x.innerText)); if(!b||b.disabled) break; b.click(); await new Promise(r=>setTimeout(r,700)); const im=document.querySelector('.sh-tv-page'); seen.push({c:(document.querySelector('.sh-tv-n')||{}).innerText, src:im.currentSrc.split('/').pop(), ok:im.complete&&im.naturalWidth>0}); }
      for(let k=0;k<45;k++){ const b=[...document.querySelectorAll('button')].find(x=>/التالي/.test(x.innerText)); if(!b||b.disabled) break; b.click(); await new Promise(r=>setTimeout(r,60)); }
      await new Promise(r=>setTimeout(r,1200));
      const im=document.querySelector('.sh-tv-page');
      return JSON.stringify({seen, last:{c:(document.querySelector('.sh-tv-n')||{}).innerText, src:im.currentSrc.split('/').pop(), ok:im.complete&&im.naturalWidth>0}});`);
    st.offlineResource = JSON.parse(await ev(`
      const res=performance.getEntriesByType('resource').filter(e=>/assets\\/p-0/.test(e.name)).map(e=>({t:e.transferSize,d:e.decodedBodySize}));
      return JSON.stringify({count:res.length, allZero:res.every(r=>r.t===0), decoded:res.reduce((a,r)=>a+(r.d||0),0)});`));
    const imgs = responses.filter(r => /assets\/p-0/.test(r.url));
    const aud = responses.filter(r => /\.mp3/.test(r.url));
    st.offlineNetwork = { imageResponses: imgs.length, allFromSW: imgs.every(r => r.sw), audioResponses: aud.length, audioFromSW: aud.every(r => r.sw) };
    save();
  }
  chrome.kill('SIGKILL');
  console.log('DONE');
  process.exit(0);
})().catch((e) => { st.error = String(e && e.stack || e).slice(0, 500); save(); console.log('ERR ' + e); process.exit(1); });
