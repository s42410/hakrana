// Decrypts the show in the browser. Films are read in ranges, so they start at once and the strip can be dragged.
const BASE = new URL('./', self.location).pathname, CH = 3 << 20; let key = null, man = null;
self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
const db = (mode, f) => new Promise((ok, no) => { const o = indexedDB.open('show' + BASE, 1); o.onupgradeneeded = () => o.result.createObjectStore('k'); o.onerror = () => no(o.error); o.onsuccess = () => { const t = o.result.transaction('k', mode), r = f(t.objectStore('k')); t.oncomplete = () => { o.result.close(); ok(r.result); }; t.onerror = () => no(t.error); }; });
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='), (c) => c.charCodeAt(0)), hex = (s) => Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16));
const ctr = (n, block) => { const c = new Uint8Array(16); c.set(n); new DataView(c.buffer).setBigUint64(8, BigInt(block)); return c; };
const dec = (n, block, d) => crypto.subtle.decrypt({ name: 'AES-CTR', counter: ctr(n, block), length: 64 }, key, d);
async function load(k, fresh) {
  if (man && !fresh) return 'ok'; k = k || (await db('readonly', (s) => s.get('key'))); if (!k) return 'nokey';
  const K = await crypto.subtle.importKey('raw', b64(k), 'AES-CTR', false, ['decrypt']), r = await fetch(BASE + 'm.bin', { cache: 'no-cache' }); if (!r.ok) return 'net';
  const b = new Uint8Array(await r.arrayBuffer()), was = key; key = K; const t = new TextDecoder().decode(await dec(b.slice(0, 8), 0, b.slice(8))); if (t.slice(0, 3) !== 'OK1') { key = was; return 'bad'; }
  man = JSON.parse(t.slice(3)); await db('readwrite', (s) => s.put(k, 'key')); return 'ok';
}
self.addEventListener('message', (e) => e.waitUntil(load(e.data.k, true).catch(() => 'net').then((r) => e.ports[0].postMessage(r))));
async function answer(req, rel) {
  if ((await load().catch(() => 'net')) !== 'ok') return req.mode === 'navigate' ? Response.redirect(BASE) : new Response('', { status: 503 });
  const f = man[rel]; if (!f) return new Response('', { status: 404 }); const n = hex(f.n), url = BASE + 'd/' + f.f, H = { 'Content-Type': f.t, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' }, g = /bytes=(\d+)-(\d*)/.exec(req.headers.get('range') || '');
  if (!g) { const r = await fetch(url); if (!r.ok) return new Response('', { status: 502 }); return new Response(await dec(n, 0, await r.arrayBuffer()), { headers: { ...H, 'Content-Length': f.s } }); }
  const a = +g[1]; if (a >= f.s) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${f.s}` } }); const b = Math.min(g[2] ? +g[2] : f.s - 1, f.s - 1, a + CH - 1), a0 = a - (a % 16);
  const r = await fetch(url, { headers: { Range: `bytes=${a0}-${b}` } }); if (!r.ok) return new Response('', { status: 502 }); let d = await r.arrayBuffer(); if (r.status === 200) d = d.slice(a0, b + 1);
  return new Response((await dec(n, a0 / 16, d)).slice(a - a0), { status: 206, headers: { ...H, 'Content-Range': `bytes ${a}-${b}/${f.s}`, 'Content-Length': b - a + 1 } });
}
self.addEventListener('fetch', (e) => { const u = new URL(e.request.url); if (u.origin !== location.origin || !u.pathname.startsWith(BASE + 'show/')) return; e.respondWith(answer(e.request, decodeURIComponent(u.pathname.slice(BASE.length + 5)))); });
