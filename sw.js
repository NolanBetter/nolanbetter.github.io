/* Nolan's and Grayson's Games: service worker
   1. Keeps the site working offline (the page shell is cached on first visit).
   2. Serves games you saved with "Save offline" from their own cache, and
      saves any extra files those games load while you play them online.
   3. Loads game files from somewhere else when jsDelivr or githack is blocked or fails (see "jsDelivr fallback").
*/
const SHELL_CACHE = 'ngg-shell-v1.18.2';
const ASSET_CACHE = 'ngg-assets-v1';
const GAME_CACHE = 'ngg-g:';            // one cache per saved game, e.g. "ngg-g:games/Slope.html"
const ASSET_LIMIT = 250;                // cover images and similar
const SCOPE = new URL(self.registration.scope);
const SCOPE_PATH = SCOPE.pathname;
const SHELL_FILES = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'Legal.html', '404.html', 'lib/standalone.js', 'lib/ytgame.js', 'lib/tabs.js'];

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
const GUARD = '<script data-ngg-guard>' + "(function(){try{var c=self.caches;if(c){var d=c.delete.bind(c),k=c.keys.bind(c);c.delete=function(n){return String(n).indexOf('ngg-')===0?Promise.resolve(false):d(n)};c.keys=function(){return k().then(function(a){return a.filter(function(n){return n.indexOf('ngg-')!==0})})}}var w=navigator.serviceWorker;if(w){w.register=function(){return Promise.reject(new Error('Service workers are turned off inside these games'))};if(self.ServiceWorkerRegistration)ServiceWorkerRegistration.prototype.unregister=function(){return Promise.resolve(false)}}var S=self.Storage&&Storage.prototype,cl=S&&S.clear;if(cl)S.clear=function(){if(this===self.localStorage){for(var i=this.length-1;i>=0;i--){var x=this.key(i);if(x&&x.indexOf('ngg_')!==0)this.removeItem(x)}}else cl.call(this)}}catch(e){}})();" + '<' + '/script>';
const GUARD_BYTES = new TextEncoder().encode(GUARD);
// ---- The small name tag in the bottom right of a game opened in its own tab (same function as in index.html)
const TAG_LOGO = 'data:image/webp;base64,UklGRrgFAABXRUJQVlA4WAoAAAAQAAAAKwAAKwAAQUxQSIcBAAABgBtJtmpn773vKweVImBlQiYzBPMllzNgn9lmSICZ8cIa7/8HpxRARDAMgLQNYHezIz8giQZAVfv43uUP+XO5N95WVdKYTNQKhdb5eybyfq6lAKUzwADdxyS98yFG8C6QPO4GTIZoXCWdC0xkcI5cbUyT0hj5oPPMQO/4MQytkmOMdMxIR44lSRnM0AZmZrCcgSlThFH+MRf/OIqorLTBOPJqoKQwjeovH/Ii+K9qaECrLTrmpuOW0jBoi0NCbTCq4jx4CfhwXqHQHJ9FxCZgKVgZ2LCEyicGGQQ+VbbFIaW2cTopOI7v0UvBc+9K8ubqh4L84b+l7M2l5CeXsgXJrgHZtSW7ZrEotxcWgSZ6uT0mu3cN2mnFcgK0lso1WsvlsM+SHAaDfv6FnPHHfpiynFvMn3OLiBJy+VTeXD4Fo5I8osjshTmymGoog+/Zved9MDlKCqtbJn26p3lyuS6TAaJ9P80rPcn9dsBk8+CoaTbNg2ebomQPzuLt2xe/5O/F9nh7qrcDAFZQOCAKBAAAMBUAnQEqLAAsAD5hLJJHJCKhoSOLAIAMCWMAsv/d9sHV7a3nqtMd3mCuzvs34zda75tP7P0HCrtTf5DfP8Y8Gv6D/eeMruKvPvvYe7v1A9aP+7/S/23/7f7lfa/9B/7L3Bv4//Pf9H/af3Z/xnzAevb9pPYm/WQGihWyu3sTWLxFw4FFYF2+sK4I6Qfq0J1/hhqw1OSA2hnGyCixATBz2gbm1pru3gMv/Y1XvMp0Z32VFAD+/S2l6Qc/HVxgfBdrq0aKrm+KD8S2tceQm+Cj6awBqqiqkB0P/+Lqi++5PhFUGjsJE8rZByhBjAjOngzcCqxCCYEEYr5YiNB65c6YS9SF/A4FFv8RvtaJWFLdpo1TfC2ls6JeuodCr7tpzSmTMBV54iAi1JEGAoZwWyzOTf962DAtPgYM+OrLtArS1x6+h/mHt6PlGrU60AaNmaxJs7y/hnUSEH8JP//VEJS73H0LmodHcRFn4pO6hIGuCtFbmo5Bpofcvw8YL9+ppa9M5cLJeePUVmeuuNeVuqvwPjiyFbSY2tCVxp6M2+Evvm1HPbIKVgCDMfpYbX6cfB5tDE6+9bZlYtrX3sf1PGTqongHk15/t3dVKchd4lkzcguTVE+SCQL2TTEtpsFzOUra3/oJYLWPVCxnPKlHucyG0OcqhJ40nHoI4kxaQ4J//2Xl8/uUOofA9q3q7Hz3zO0SGgQCKIMK76grLfY66Hsc2iouWewVTMJyhw9mJGzvsYZ+frYlUZuNT06o2nA5uakx7om9PjpJkUSZJ7zJEyRu5pViBLyFtKAzQu2kotPUHZCDeyGu24QjR+Tgw/luer8zSFhp3fmk7RvmF7htL3IdVO9cJdACY8YPiwh1AHO2MWUB3Ehb4pnHWwEOLNP0CR29UfVxD7itZlfDIEUkbbKGH8BpwTZoAt5GZQexeKyoFFb6l4DJy7Pxe+L0+EB8iyV1D6zLfePjM5nB35qn22FR/BARiF274gqa+mfcyp1C1dzmIXTbtWySTDIUGIhRjUBbOdGDoPRmAuO3w8d7/oQgfLVeJNrAUGk28KtAnIOxiF0X0WWhqvltHlcseS6k+0MPy5mATvSDp/J++93yru6+KRNpGhBtBHBhDfSN0O/i86uABHHhwXfNtNs7UPMraGw9Xzwyv9UqVBVM/g9n54PdVzhUiT7VsrepSQMQp5iGjuuh1yyXGJ58f4FGbHTcBpptLNw7+d0iD7/0LOA7hWknruDj/C4Av80fuTGXg0kqLezLkcybY3FEqzYl1/Y+RH4HisSwCvmsbUPNiu+pAJY9Ywu23TGF5rxI7q4Z5pxR6P8vjuX+cRQeXV4m7wjZ7oKAPeihLEhVxSMnbxJ/PQhBw5/+1cwcs2wAAAA=';
// The same function as in index.html: the name and icon someone picked for their tabs (Settings > Privacy > Tab disguise)
function nggTab() {
  var d = document, real = null, last = null, seen = null, look = null, head = null, watch = null;
  if (window.top !== window || window.__nggTab) return;
  function put() {
    var raw = null, h = d.head, mine, icon, i, all;
    try { raw = localStorage.getItem('ngg_tab'); } catch (e) {}
    if (raw !== seen) { seen = raw; look = null; try { look = JSON.parse(raw); } catch (e) {} if (!look || !look.name) look = null; }
    if (!h) return;
    mine = d.querySelector('title[data-ngg-tab]'); all = d.querySelectorAll('link[data-ngg-tab]'); icon = all[0];
    for (i = 1; i < all.length; i++) all[i].remove(); // a copy of the page (blob link) brings its own
    if (look) {
      if (h !== head) { if (watch) watch.disconnect(); head = h; watch = new MutationObserver(put); watch.observe(h, { childList: true, subtree: true, characterData: true }); }
      if (!mine) { mine = d.createElement('title'); mine.setAttribute('data-ngg-tab', ''); mine.textContent = last = look.name; h.insertBefore(mine, h.firstChild); }
      if (last === null) last = mine.textContent;
      if (mine.textContent !== last) real = mine.textContent; // the page changed its own name: keep it for later
      if (mine.textContent !== look.name) mine.textContent = look.name;
      last = look.name;
    } else if (mine) { mine.remove(); if (real !== null) d.title = real; real = last = null; }
    if (look && look.icon) {
      if (!icon) { icon = d.createElement('link'); icon.setAttribute('data-ngg-tab', ''); icon.rel = 'icon'; h.appendChild(icon); }
      if (icon.getAttribute('href') !== look.icon) icon.setAttribute('href', look.icon);
      for (all = d.querySelectorAll('link[rel~="icon" i]:not([data-ngg-tab])'), i = 0; i < all.length; i++) { all[i].setAttribute('data-ngg-rel', all[i].rel); all[i].rel = 'x-icon'; }
    } else {
      if (icon) icon.remove();
      for (all = d.querySelectorAll('link[data-ngg-rel]'), i = 0; i < all.length; i++) { all[i].rel = all[i].getAttribute('data-ngg-rel'); all[i].removeAttribute('data-ngg-rel'); }
    }
  }
  window.__nggTab = put;
  window.addEventListener('storage', function (e) { if (e.key === 'ngg_tab' || e.key === null) put(); });
  d.addEventListener('DOMContentLoaded', put); setInterval(put, 1500); put();
}
function nggTag(logo, name) {
  if (window.__nggTag) return; window.__nggTag = true;
  var el = null, set = function (e, css) { e.style.cssText = css.replace(/;/g, '!important;'); };
  function make() {
    el = document.createElement('div'); el.setAttribute('aria-hidden', 'true');
    set(el, 'all:initial;position:fixed;display:block;top:auto;left:auto;right:8px;bottom:8px;margin:0;padding:0;border:0;width:auto;height:auto;background:none;overflow:visible;z-index:2147483647;pointer-events:none;user-select:none;-webkit-user-select:none;');
    var box = document.createElement('div'), img = new Image(), text = document.createElement('span');
    set(box, 'display:flex;align-items:center;gap:5px;padding:3px 8px 3px 4px;border-radius:99px;background:rgba(88,88,96,.42);color:rgba(255,255,255,.88);font:600 10.5px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,.55);opacity:.85;');
    set(img, 'display:block;width:15px;height:15px;margin:0;border-radius:50%;'); img.alt = ''; img.src = logo;
    text.textContent = name; box.appendChild(img); box.appendChild(text); (el.attachShadow ? el.attachShadow({ mode: 'open' }) : el).appendChild(box);
  }
  function full() { // a game that goes fullscreen by itself would cover it, so it moves on top
    if (!el || !el.showPopover) return;
    try {
      if (el.hasAttribute('popover')) { el.hidePopover(); el.removeAttribute('popover'); }
      if (document.fullscreenElement && !document.fullscreenElement.contains(el)) { el.setAttribute('popover', 'manual'); el.showPopover(); }
    } catch (e) {}
  }
  function put() { // some games replace the whole page while they start, so this keeps checking
    if (!document.body) return;
    if (!el) make();
    if (!el.isConnected) document.documentElement.appendChild(el);
    document.addEventListener('fullscreenchange', full);
  }
  document.addEventListener('DOMContentLoaded', put); setInterval(put, 1500); put();
}
const GUARD_AND_TAG = new TextEncoder().encode(GUARD + `<script data-ngg-tag>(${nggTab})();(${nggTag})(${JSON.stringify(TAG_LOGO)}, "Nolan's and Grayson's Games");</` + 'script>');
const isGamePage = url => /^(games|eaglercraft)\//.test(relPath(url) || '');
function guardOffset(text) {
  const m = text.match(/<head(\s[^>]*)?>/i) || text.match(/<html(\s[^>]*)?>/i) || text.match(/<!doctype[^>]*>/i);
  return m ? m.index + m[0].length : 0;
}
function withGuard(res, req) {
  const add = req && req.destination === 'document' ? GUARD_AND_TAG : GUARD_BYTES; // a tab of its own, not the site's game window
  if (!res || !res.body || res.type === 'opaque' || res.type === 'opaqueredirect' || !/html/i.test(res.headers.get('content-type') || '')) return res;
  let parts = [], size = 0, done = false;
  const emit = ctl => {
    const all = new Uint8Array(size); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    const text = new TextDecoder().decode(all.subarray(0, Math.min(all.length, 65536)));
    const at = new TextEncoder().encode(text.slice(0, guardOffset(text))).length;
    ctl.enqueue(all.subarray(0, at)); ctl.enqueue(add); ctl.enqueue(all.subarray(at));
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

// ---- jsDelivr fallback
// Most games load their files from cdn.jsdelivr.net. Some school and work networks block it, and
// jsDelivr itself refuses some files (very big ones, for example). When a jsDelivr request fails,
// this tries jsDelivr's other official hostnames, then GitHub's own file server for /gh/ files,
// this site's copy of Ruffle (the Flash player) for Ruffle, or unpkg for other /npm/ files.
// githack serves files straight from GitHub too, so when it fails they come from GitHub or jsDelivr.
const JSD = ['cdn.jsdelivr.net', 'fastly.jsdelivr.net', 'gcore.jsdelivr.net'];
const RAW = 'raw.githubusercontent.com';
const RUFFLE_DIR = 'lib/ruffle/';
const DOWN_FOR = 10 * 60 * 1000;        // a host that can't be reached is skipped for 10 minutes
const HEADERS_TIMEOUT = 7000;           // give up on a host that hasn't started answering by then
const down = new Map();                 // host -> when it last failed to connect
const isDown = host => Date.now() - (down.get(host) || 0) < DOWN_FOR;
const isJsd = url => JSD.includes(url.hostname);
const HACK = ['rawcdn.githack.com', 'raw.githack.com'];
const isHack = url => HACK.includes(url.hostname);
const isCdn = url => isJsd(url) || isHack(url);
// YouTube's Playables script never answers outside YouTube, so games that use it get lib/ytgame.js instead
const isYtSdk = url => isCdn(url) ? /^\/(gh\/)?bubbls\/youtube-playables[@/][^/]+\/ytgame\.js$/.test(url.pathname)
  : url.hostname === 'www.youtube.com' && url.pathname === '/game_api/v1';
async function ytSdk() {
  const own = new URL('lib/ytgame.js', SCOPE).href;
  return (await (await caches.open(SHELL_CACHE)).match(own)) || fetch(own);
}
const TYPES = {
  js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', wasm: 'application/wasm', html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8', css: 'text/css', xml: 'text/xml', txt: 'text/plain; charset=utf-8', svg: 'image/svg+xml',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', swf: 'application/x-shockwave-flash'
};
const typeFor = path => TYPES[(path.split('/').pop().split('.').pop() || '').toLowerCase()] || 'application/octet-stream';

// The places a jsDelivr or githack file can also come from, in the order to try them.
function mirrors(url) {
  const path = url.pathname + url.search;
  if (isHack(url)) {
    const m = url.pathname.match(/^\/([^/]+\/[^/]+)\/(refs\/heads\/[^/]+|[^/]+)(\/.+)$/);
    return { jsd: [{ host: url.hostname, url: url.href }], more: m && !m[3].endsWith('/') ? [
      { host: RAW, url: `https://${RAW}/${m[1]}/${m[2]}${m[3]}`, retype: true },
      { host: JSD[0], url: `https://${JSD[0]}/gh/${m[1]}@${m[2].replace('refs/heads/', '')}${m[3]}` }] : [] };
  }
  const jsd = [url.hostname, ...JSD.filter(h => h !== url.hostname)].map(h => ({ host: h, url: 'https://' + h + path, jsd: true }));
  const more = [];
  const gh = url.pathname.match(/^\/gh\/([^/]+)\/([^/@]+)(?:@([^/]+))?(\/.+)$/);
  const ruffle = url.pathname.match(/^\/npm\/@ruffle-rs\/ruffle(?:@[^/]*)?(?:\/(.*))?$/);
  if (gh && !gh[4].endsWith('/')) {
    const ref = !gh[3] || gh[3] === 'latest' ? 'HEAD' : gh[3];
    const raw = `https://${RAW}/${gh[1]}/${gh[2]}/${ref}${gh[4]}`;
    more.push({ host: RAW, url: raw, retype: true });
    // jsDelivr makes .min.js and .min.css files on request; GitHub only has the original
    if (/\.min\.(js|css)$/.test(raw)) more.push({ host: RAW, url: raw.replace(/\.min\.(js|css)$/, '.$1'), retype: true });
  } else if (ruffle) {
    let file = (ruffle[1] || '').split('/').pop() || 'ruffle.js';
    if (/^ruffle(\.min)?\.js$/.test(file)) file = 'ruffle.js';
    more.push({ host: SCOPE.host, url: new URL(RUFFLE_DIR + file, SCOPE).href, local: true });
  } else if (url.pathname.startsWith('/npm/')) {
    more.push({ host: 'unpkg.com', url: 'https://unpkg.com/' + path.slice(5) });
  }
  return { jsd, more };
}

async function tryHost(m, signal, method = 'GET') {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), HEADERS_TIMEOUT);
  const stop = () => ctl.abort();
  if (signal) signal.addEventListener('abort', stop);
  try {
    // cors mode, so a network's "blocked" page (which has no CORS headers) counts as a failure
    return await fetch(m.url, { method, mode: m.local ? 'same-origin' : 'cors', credentials: 'omit', signal: ctl.signal });
  } catch (e) {
    if (!(signal && signal.aborted)) down.set(m.host, Date.now());
    throw e;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', stop);
  }
}

// GitHub serves every file as plain text, so give the browser the real type.
function retype(res, url, method) {
  const headers = new Headers({ 'content-type': typeFor(url.pathname), 'access-control-allow-origin': '*' });
  // GitHub compresses text files and gives their compressed size, so only pass the size on for binary files
  const len = res.headers.get('content-length'), enc = res.headers.get('content-encoding');
  if (len && (!enc || enc === 'identity') && !/^text\//i.test(res.headers.get('content-type') || '')) headers.set('content-length', len);
  return new Response(method === 'HEAD' ? null : res.body, { status: 200, statusText: 'OK', headers });
}

async function jsdFetch(url, method = 'GET') {
  const { jsd, more } = mirrors(url);
  let bad = null;
  // 1. the hostname the page asked for
  const first = jsd[0];
  if (!isDown(first.host)) {
    try { const res = await tryHost(first, null, method); if (res.ok) return res; bad = res; } catch (e) {}
  }
  // 2. jsDelivr's other hostnames, all at once (skipped if jsDelivr answered with an error: they'd say the same)
  const alts = jsd.slice(1).filter(m => !isDown(m.host));
  if (!bad && alts.length) {
    const ctl = new AbortController();
    const res = await new Promise(resolve => {
      let left = alts.length;
      for (const m of alts) tryHost(m, ctl.signal, method).then(r => { if (r.ok) resolve(r); else if (--left === 0) resolve(null); })
        .catch(() => { if (--left === 0) resolve(null); });
    });
    ctl.abort();
    if (res) return res;
  }
  // 3. GitHub, this site's Ruffle, or unpkg
  const up = more.filter(m => !isDown(m.host));
  for (const m of up.length ? up : more.slice(-1)) {
    try { const res = await tryHost(m, null, method); if (res.ok) return m.retype ? retype(res, url, method) : res; bad = bad || res; } catch (e) {}
  }
  if (bad) return bad;
  throw new TypeError('Could not load ' + url.href);
}

// Audio and video ask for parts of a file. Those only come here when jsDelivr or githack can't be reached.
const partCache = new Map();
async function jsdRange(req, url) {
  let buf = partCache.get(url.href);
  if (!buf) {
    const res = await jsdFetch(url);
    if (!res.ok) return res;
    buf = { data: await res.arrayBuffer(), type: res.headers.get('content-type') || typeFor(url.pathname) };
    partCache.set(url.href, buf);
    while (partCache.size > 3) partCache.delete(partCache.keys().next().value);
  }
  const size = buf.data.byteLength, m = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  let start = 0, end = size - 1;
  if (m && m[1] === '' && m[2] !== '') start = Math.max(0, size - Number(m[2]));
  else if (m) { start = Number(m[1]) || 0; if (m[2] !== '') end = Math.min(size - 1, Number(m[2])); }
  if (start >= size) return new Response('', { status: 416, headers: { 'content-range': `bytes */${size}` } });
  return new Response(buf.data.slice(start, end + 1), { status: 206, headers: {
    'content-type': buf.type, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(end - start + 1),
    'accept-ranges': 'bytes', 'access-control-allow-origin': '*' } });
}

const net = (req, url) => isCdn(url) ? jsdFetch(url) : fetch(req);

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  // The shared ratings, plays and visits (Firebase) always go straight to the network
  if (/(^|\.)(firebaseio\.com|firebasedatabase\.app)$|^(identitytoolkit|securetoken)\.googleapis\.com$/.test(url.hostname)) return;
  // "Does this link open here?" checks must reach the network, never a saved copy
  if (url.searchParams.has('ngg-check')) return;
  if (req.method === 'GET' && isYtSdk(url)) { event.respondWith(ytSdk()); return; }
  // The gameplay video shown while a game loads comes straight from YouTube
  if (/(^|\.)(youtube\.com|youtube-nocookie\.com|ytimg\.com|googlevideo\.com)$/.test(url.hostname)) return;
  // Emulators ask for a file's size with HEAD before downloading it
  if (req.method === 'HEAD' && isCdn(url)) { event.respondWith(jsdFetch(url, 'HEAD')); return; }
  if (req.method !== 'GET') return;
  if (req.headers.has('range')) {
    if (isJsd(url) ? JSD.every(isDown) : isHack(url) && isDown(url.hostname)) event.respondWith(jsdRange(req, url));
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
    if (relPath(url) === key) return withGuard(await staleWhileRevalidate(req, GAME_CACHE + key), req);
    return cacheFirst(req, GAME_CACHE + key);
  }
  if (isAsset(url)) return staleWhileRevalidate(req, ASSET_CACHE, true);

  try {
    const res = await net(req, url);
    return req.mode === 'navigate' && isGamePage(url) ? withGuard(res, req) : res;
  } catch (err) {
    const hit = await caches.match(req, { ignoreVary: true }) || await caches.match(req, { ignoreVary: true, ignoreSearch: true });
    if (hit) return req.mode === 'navigate' && isGamePage(url) ? withGuard(hit, req) : hit;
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
    const res = await net(req, new URL(req.url));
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
  const fresh = net(req, new URL(req.url)).then(res => {
    if (res && (res.ok || res.type === 'opaque')) {
      cache.put(req, res.clone()).then(() => limit && trim(cache)).catch(() => {});
    }
    return res;
  }).catch(() => null);
  if (hit) { fresh.catch(() => {}); return hit; }
  const res = await fresh;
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
<div><h1 style="font-size:22px;margin:0 0 8px">This page isn't saved for offline</h1><p style="margin:0 0 16px;color:#b7afc8">You're not connected to the internet, and this page wasn't saved on this device.</p><a href="${SCOPE_PATH}">Go to Nolan's and Grayson's Games</a></div>`;
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
}
