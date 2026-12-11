/* NGG service worker
   1. Keeps the site working offline (the page shell is cached on first visit).
   2. Serves games you saved with "Save offline" from their own cache, and
      saves any extra files those games load while you play them online.
   3. Still routes Scramjet proxy traffic for the v1.8.3 build, like before.
*/
const SHELL_CACHE = 'ngg-shell-v1.9.6';
const ASSET_CACHE = 'ngg-assets-v1';
const GAME_CACHE = 'ngg-g:';            // one cache per saved game, e.g. "ngg-g:games/Slope.html"
const ASSET_LIMIT = 250;                // cover images and similar
const SCOPE = new URL(self.registration.scope);
const SCOPE_PATH = SCOPE.pathname;
const SHELL_FILES = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'Legal.html', '404.html'];

// ---- Scramjet (proxy in versions/v183.html). Optional: if it fails to load, offline mode still works.
let scramjet = null;
try {
  importScripts('scram/scramjet.all.js');
  const { ScramjetServiceWorker } = $scramjetLoadWorker();
  scramjet = new ScramjetServiceWorker();
} catch (e) { scramjet = null; }

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await Promise.all(SHELL_FILES.map(f => cache.add(new Request(f, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('ngg-shell-') && name !== SHELL_CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

let savedSet = null;
async function getSaved() {
  if (!savedSet) savedSet = new Set((await caches.keys()).filter(k => k.startsWith(GAME_CACHE)).map(k => k.slice(GAME_CACHE.length)));
  return savedSet;
}
self.addEventListener('message', e => {
  if (!e.data) return;
  if (e.data.type === 'refresh-saved') savedSet = null;
  if (e.data.type === 'skip-waiting') self.skipWaiting();
});

// ---- Game guard
// Games run on the same origin as NGG, so a game could delete NGG's caches (some do), replace this
// service worker, or wipe everyone's settings with localStorage.clear(). This tiny script goes into
// every game page before the game's own code and blocks those three things. Games keep their own data.
const GUARD = '<script data-ngg-guard>' + "(function(){try{var c=self.caches;if(c){var d=c.delete.bind(c),k=c.keys.bind(c);c.delete=function(n){return String(n).indexOf('ngg-')===0?Promise.resolve(false):d(n)};c.keys=function(){return k().then(function(a){return a.filter(function(n){return n.indexOf('ngg-')!==0})})}}var w=navigator.serviceWorker;if(w){w.register=function(){return Promise.reject(new Error('Service workers are turned off inside NGG games'))};if(self.ServiceWorkerRegistration)ServiceWorkerRegistration.prototype.unregister=function(){return Promise.resolve(false)}}var S=self.Storage&&Storage.prototype,cl=S&&S.clear;if(cl)S.clear=function(){if(this===self.localStorage){for(var i=this.length-1;i>=0;i--){var x=this.key(i);if(x&&x.indexOf('ngg_')!==0)this.removeItem(x)}}else cl.call(this)}}catch(e){}})();" + '<' + '/script>';
const GUARD_BYTES = new TextEncoder().encode(GUARD);
const isGamePage = url => /^(games|eaglercraft)\//.test(relPath(url) || '');
function guardOffset(text) {
  const m = text.match(/<head(\s[^>]*)?>/i) || text.match(/<html(\s[^>]*)?>/i) || text.match(/<!doctype[^>]*>/i);
  return m ? m.index + m[0].length : 0;
}
function withGuard(res) {
  if (!res || !res.body || res.type === 'opaque' || res.type === 'opaqueredirect' || !/html/i.test(res.headers.get('content-type') || '')) return res;
  let parts = [], size = 0, done = false;
  const emit = ctl => {
    const all = new Uint8Array(size); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    const text = new TextDecoder().decode(all.subarray(0, Math.min(all.length, 65536)));
    const at = new TextEncoder().encode(text.slice(0, guardOffset(text))).length;
    ctl.enqueue(all.subarray(0, at)); ctl.enqueue(GUARD_BYTES); ctl.enqueue(all.subarray(at));
    parts = []; done = true;
  };
  const ts = new TransformStream({
    transform(chunk, ctl) { if (done) return ctl.enqueue(chunk); parts.push(chunk); size += chunk.length; if (size >= 16384) emit(ctl); },
    flush(ctl) { if (!done) emit(ctl); }
  });
  const headers = new Headers(res.headers); headers.delete('content-length');
  return new Response(res.body.pipeThrough(ts), { status: res.status, statusText: res.statusText, headers });
}

function relPath(url) {
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(SCOPE_PATH)) return null;
  try { return decodeURIComponent(url.pathname.slice(SCOPE_PATH.length)); } catch (e) { return null; }
}
const isShell = url => { const p = relPath(url); return p === '' || p === 'index.html'; };
const isAsset = url =>
  (url.hostname === 'raw.githubusercontent.com' && url.pathname.startsWith('/gn-math/covers/')) ||
  (url.origin === SCOPE.origin && /^(lib|icons|fonts|covers)\//.test(relPath(url) || ''));

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  if (scramjet && url.origin === SCOPE.origin && url.pathname.startsWith(SCOPE_PATH + 'scramjet/')) {
    event.respondWith((async () => {
      try { await scramjet.loadConfig(); if (scramjet.route(event)) return await scramjet.fetch(event); } catch (e) {}
      return fetch(req);
    })());
    return;
  }
  event.respondWith(handle(event, url));
});

async function handle(event, url) {
  const req = event.request;
  if (isShell(url)) return networkFirst(req, SHELL_CACHE, 4000);

  if (req.mode === 'navigate') savedSet = null; // a new page is opening; re-check what's saved
  const saved = await getSaved();
  let key = relPath(url);
  if (!(key && saved.has(key))) {
    key = null;
    // Only look up the page that made this request. Never look up resultingClientId:
    // that client doesn't exist until this response is sent, so waiting on it deadlocks.
    const clientId = req.mode === 'navigate' ? null : event.clientId;
    if (clientId) {
      const client = await self.clients.get(clientId);
      if (client) { const k = relPath(new URL(client.url)); if (k && saved.has(k)) key = k; }
    }
  }
  if (key) {
    // The game page itself: show the saved copy, refresh it in the background when online.
    if (relPath(url) === key) return withGuard(await staleWhileRevalidate(req, GAME_CACHE + key));
    return cacheFirst(req, GAME_CACHE + key);
  }
  if (isAsset(url)) return staleWhileRevalidate(req, ASSET_CACHE, true);

  try {
    const res = await fetch(req);
    return req.mode === 'navigate' && isGamePage(url) ? withGuard(res) : res;
  } catch (err) {
    const hit = await caches.match(req, { ignoreVary: true }) || await caches.match(req, { ignoreVary: true, ignoreSearch: true });
    if (hit) return req.mode === 'navigate' && isGamePage(url) ? withGuard(hit) : hit;
    if (req.mode === 'navigate') return offlinePage(url);
    throw err;
  }
}

async function networkFirst(req, cacheName, timeout) {
  const cache = await caches.open(cacheName);
  try {
    const res = await Promise.race([fetch(req), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), timeout))]);
    if (res && res.ok) cache.put(stripSearch(req), res.clone()).catch(() => {});
    return res;
  } catch (e) {
    return (await cache.match(stripSearch(req), { ignoreVary: true })) || (await cache.match('index.html')) || (await cache.match('./')) || offlinePage(new URL(req.url));
  }
}
function stripSearch(req) { const u = new URL(req.url); u.search = ''; u.hash = ''; return u.pathname.endsWith('/') ? new Request(u.href + 'index.html') : new Request(u.href); }

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req, { ignoreVary: true }) || await caches.match(req, { ignoreVary: true });
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()).catch(() => {});
    return res;
  } catch (e) {
    const loose = await cache.match(req, { ignoreVary: true, ignoreSearch: true }) || await caches.match(req, { ignoreVary: true, ignoreSearch: true });
    if (loose) return loose;
    throw e;
  }
}

async function staleWhileRevalidate(req, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req, { ignoreVary: true });
  const net = fetch(req).then(res => {
    if (res && (res.ok || res.type === 'opaque')) {
      cache.put(req, res.clone()).then(() => limit && trim(cache)).catch(() => {});
    }
    return res;
  }).catch(() => null);
  if (hit) { net.catch(() => {}); return hit; }
  const res = await net;
  if (res) return res;
  const any = await caches.match(req, { ignoreVary: true });
  if (any) return any;
  return new Response('', { status: 504, statusText: 'Offline' });
}

async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - ASSET_LIMIT; i++) await cache.delete(keys[i]);
}

function offlinePage(url) {
  const html = `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#17121f;color:#eeeaf6;font:16px/1.5 system-ui,sans-serif;text-align:center;padding:24px}a{color:#a996ff}</style>
<div><h1 style="font-size:22px;margin:0 0 8px">This page isn't saved for offline</h1><p style="margin:0 0 16px;color:#b7afc8">You're not connected to the internet, and this page wasn't saved on this device.</p><a href="${SCOPE_PATH}">Go to NGG home</a></div>`;
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
}
