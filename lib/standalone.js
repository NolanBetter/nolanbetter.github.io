/* What makes a downloaded game work as one HTML file.

   On the site, the service worker (sw.js) steps in when jsDelivr is blocked or refuses a file, and gets it from
   GitHub instead. A file opened from disk has no service worker, so most web ports stopped at their first script.
   This does the same job from inside the page. The site puts it at the top of each downloaded game that loads
   files from the internet (StandAlone.build in index.html), next to the game's own page kept as text.

   nggNet    runs in the page and in the game's workers: finds each file, on jsDelivr first, then elsewhere
   nggPage   runs in the page: scripts, modules, pictures, sound and styles, then opens the game's page */

function nggNet(cfg) {
  const g = self;
  if (g.__ngg) return;
  const JSD = ['cdn.jsdelivr.net', 'fastly.jsdelivr.net', 'gcore.jsdelivr.net'], RAW = 'raw.githubusercontent.com';
  const TIMEOUT = 8000, DOWN_FOR = 10 * 60 * 1000;
  const TYPES = {
    js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', wasm: 'application/wasm', html: 'text/html; charset=utf-8',
    htm: 'text/html; charset=utf-8', css: 'text/css', xml: 'text/xml', txt: 'text/plain; charset=utf-8', svg: 'image/svg+xml',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon',
    mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm',
    woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', swf: 'application/x-shockwave-flash'
  };
  const ext = u => (u.pathname.split('/').pop().split('.').pop() || '').toLowerCase();
  const typeFor = u => TYPES[ext(u)] || 'application/octet-stream';
  const inPage = typeof document !== 'undefined';
  const nFetch = g.fetch.bind(g);
  const down = new Map(cfg.down || []);         // host -> when it last couldn't be reached
  const refused = new Set(cfg.refused || []);   // "host repo" that a host won't serve (jsDelivr has a size limit)
  const files = new Map(Object.entries(cfg.files || {})); // files that came inside this HTML file: address -> text
  const site = new URL(cfg.site);
  const isDown = h => Date.now() - (down.get(h) || 0) < DOWN_FOR;

  // The full address of something the game asked for. This page is a file on disk, so anything the game works
  // out from the page's own address belongs to the site's copy of the game.
  const here = inPage ? location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '') : '';
  // A file on disk makes "blob:null/..." addresses. Games that only know "blob:https://..." put a folder in front.
  const unblob = s => typeof s === 'string' && s.indexOf('blob:null/') > 0 ? s.slice(s.indexOf('blob:null/')) : s;
  function abs(u, base) {
    try {
      u = unblob(u);
      const x = new URL(String(u && u.href !== undefined ? u.href : u), base || (inPage ? document.baseURI : cfg.base));
      if (x.protocol !== 'file:') return x;
      if (here && x.href.startsWith(here)) return new URL(x.href.slice(here.length), cfg.page);
      return new URL(x.pathname.replace(/^\/[A-Za-z]:/, '') + x.search, cfg.page);
    } catch (e) { return null; }
  }

  // Every place a file can come from, best first. null: an address this doesn't know, left alone.
  function places(u) {
    if (!/^https?:$/.test(u.protocol)) return null;
    let m, repo, ref, path;
    const h = u.hostname, p = u.pathname, out = [];
    // YouTube's Playables script never answers outside YouTube, so the game gets the site's stand-in
    if (/^\/(gh\/)?bubbls\/youtube-playables[@/][^/]+\/ytgame\.js$/.test(p) || (h === 'www.youtube.com' && p === '/game_api/v1')) return own('lib/ytgame.js');
    if (JSD.includes(h)) {
      if ((m = p.match(/^\/gh\/([^/]+\/[^/@]+)(?:@([^/]+))?(\/.*)$/))) [, repo, ref, path] = m;
      else if ((m = p.match(/^\/npm\/@ruffle-rs\/ruffle(?:@[^/]*)?(?:\/(.*))?$/))) {
        for (const j of [h, ...JSD.filter(x => x !== h)]) out.push({ host: j, repo: 'ruffle', url: 'https://' + j + p + u.search });
        let f = (m[1] || '').split('/').pop() || 'ruffle.js'; if (/^ruffle(\.min)?\.js$/.test(f)) f = 'ruffle.js';
        return out.concat(own('lib/ruffle/' + f));
      } else if (p.startsWith('/npm/')) {
        for (const j of [h, ...JSD.filter(x => x !== h)]) out.push({ host: j, repo: p.split('/').slice(0, 4).join('/'), url: 'https://' + j + p + u.search });
        out.push({ host: 'unpkg.com', repo: '', url: 'https://unpkg.com/' + p.slice(5) + u.search }); return out;
      } else return null;
    } else if (h === 'rawcdn.githack.com' || h === 'raw.githack.com' || h === RAW) {
      if (!(m = p.match(/^\/([^/]+\/[^/]+)\/(refs\/heads\/[^/]+|[^/]+)(\/.*)$/))) return null; [, repo, ref, path] = m;
    } else if (h === 'cdn.statically.io' && (m = p.match(/^\/gh\/([^/]+\/[^/@]+)(?:@|\/)([^/]+)(\/.*)$/))) [, repo, ref, path] = m;
    else if (u.origin === site.origin || cfg.hosts.includes(h)) return own(p.slice(1) + u.search);
    else return null;
    ref = !ref || ref === 'latest' ? 'HEAD' : ref;
    const jsd = x => ({ host: x, repo, url: `https://${x}/gh/${repo}${ref === 'HEAD' ? '' : '@' + ref.replace('refs/heads/', '')}${path}` });
    const raw = { host: RAW, repo, url: `https://${RAW}/${repo}/${ref}${path}`, retype: true };
    if (h === RAW) out.push(raw, jsd(JSD[0]));
    else if (JSD.includes(h)) out.push({ host: h, repo, url: u.href }, ...JSD.filter(x => x !== h).map(jsd), raw);
    else out.push({ host: h, repo, url: u.href }, raw, jsd(JSD[0]));
    // jsDelivr makes .min.js and .min.css files on request; GitHub only has the original
    if (/\.min\.(js|css)$/.test(raw.url)) out.push({ ...raw, url: raw.url.replace(/\.min\.(js|css)$/, '.$1') });
    return out;
  }
  // This site's own files: the site, then its code on GitHub (for when the site itself is blocked)
  function own(path) {
    const clean = path.replace(/[?#].*$/, '');
    return [{ host: site.hostname, repo: '', url: site.origin + '/' + path }, { host: RAW, repo: cfg.repo, url: `https://${RAW}/${cfg.repo}/HEAD/${clean}`, retype: true }, { host: JSD[0], repo: cfg.repo, url: `https://${JSD[0]}/gh/${cfg.repo}/${clean}` }];
  }
  const usable = list => { const l = list.filter(m => !isDown(m.host) && !refused.has(m.host + ' ' + m.repo)); return l.length ? l : list.slice(-1); };
  const best = u => { const l = u && places(u); return l && !files.has(u.href) ? usable(l)[0].url : u ? u.href : ''; };

  async function tryPlace(m, method, headers, signal) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), TIMEOUT), stop = () => ctl.abort();
    if (signal) { if (signal.aborted) ctl.abort(); signal.addEventListener('abort', stop); }
    try {
      let r = await nFetch(m.url, { method, headers, mode: 'cors', credentials: 'omit', signal: ctl.signal });
      if (r.status === 429) { clearTimeout(t); await new Promise(f => setTimeout(f, 2500)); r = await nFetch(m.url, { method, headers, mode: 'cors', credentials: 'omit', signal }); }
      if (r.status === 403 && m.repo) refused.add(m.host + ' ' + m.repo);
      return r;
    } catch (e) { if (m.host && !(signal && signal.aborted)) down.set(m.host, Date.now()); throw e; } finally { clearTimeout(t); }
  }
  function dress(r, u, retype) { // GitHub sends every file as plain text, so give it its real type
    if (retype) { const h = new Headers(r.headers); h.set('content-type', typeFor(u)); r = new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); }
    try { Object.defineProperty(r, 'url', { value: u.href, configurable: true }); } catch (e) {}
    return r;
  }
  async function get(u, method = 'GET', headers, signal) {
    if (files.has(u.href)) return dress(new Response(method === 'HEAD' ? null : files.get(u.href)), u, true);
    let bad = null; const tried = new Set();
    for (;;) {
      const m = usable(places(u)).find(x => !tried.has(x.url)); if (!m) break; tried.add(m.url);
      if (signal && signal.aborted) throw signal.reason || new DOMException('Aborted', 'AbortError');
      try { const r = await tryPlace(m, method, headers, signal); if (r.ok) return dress(r, u, m.retype); bad = bad || r; } catch (e) { if (signal && signal.aborted) throw e; }
    }
    if (bad) return dress(bad, u);
    throw new TypeError('Failed to fetch');
  }
  const texts = new Map(); // scripts and styles, each fetched once
  function text(u) {
    if (files.has(u.href)) return Promise.resolve(files.get(u.href));
    if (!texts.has(u.href)) texts.set(u.href, (places(u) ? get(u) : tryPlace({ host: '', repo: '', url: u.href }, 'GET')).then(async r => { if (!r.ok) throw new Error(r.status + ' ' + u.href); const t = await r.text(); files.set(u.href, t); return t; }).catch(e => { texts.delete(u.href); throw e; }));
    return texts.get(u.href);
  }
  function textNow(u) { // the same, without waiting: for importScripts and document.write
    if (files.has(u.href)) return files.get(u.href);
    for (const m of usable(places(u) || [{ url: u.href, host: '', repo: '' }])) {
      try { const x = new XMLHttpRequest(); xOpen.call(x, 'GET', m.url, false); xSend.call(x); if (x.status >= 200 && x.status < 300) { files.set(u.href, x.responseText); return x.responseText; } } catch (e) { down.set(m.host, Date.now()); }
    }
    return null;
  }
  // The address to use for something that can't go through get(): checks a place first, once per file
  const picked = new Map();
  async function pick(u) {
    if (files.has(u.href)) return URL.createObjectURL(new Blob([files.get(u.href)], { type: typeFor(u) }));
    if (!picked.has(u.href)) picked.set(u.href, (async () => {
      const list = places(u), tried = new Set();
      for (;;) {
        const m = usable(list).find(x => !tried.has(x.url)); if (!m) return list[0].url; tried.add(m.url);
        if (usable(list).length === 1) return m.url;
        try { if ((await tryPlace(m, 'HEAD')).ok) return m.url; } catch (e) {}
      }
    })());
    return picked.get(u.href);
  }

  // ---- fetch
  g.fetch = function (input, init) {
    input = unblob(input);
    const req = typeof Request !== 'undefined' && input instanceof Request ? input : null;
    const method = String((init && init.method) || (req && req.method) || 'GET').toUpperCase(), u = abs(req ? req.url : input);
    if (u && (method === 'GET' || method === 'HEAD') && places(u)) {
      const range = new Headers((init && init.headers) || (req && req.headers) || {}).get('range');
      return get(u, method, range ? { range } : undefined, (init && init.signal) || (req && req.signal) || undefined);
    }
    return nFetch(input, init);
  };

  // ---- XMLHttpRequest: the address is settled when the game calls send()
  const X = XMLHttpRequest.prototype, xOpen = X.open, xSend = X.send, xHead = X.setRequestHeader, xStop = X.abort, xMime = X.overrideMimeType;
  X.open = function (method, url, async, ...who) {
    url = unblob(url);
    const u = abs(url), ours = !!(u && /^(GET|HEAD)$/i.test(method) && places(u)), later = arguments.length < 3 || !!async;
    this.__n = { method, u, ours, later, heads: [], mime: null, stopped: false };
    if (ours) Object.defineProperty(this, 'responseURL', { configurable: true, get: () => u.href }); else delete this.responseURL;
    return arguments.length < 3 ? xOpen.call(this, method, ours ? u.href : url) : xOpen.call(this, method, ours ? u.href : url, async, ...who);
  };
  X.setRequestHeader = function (k, v) { const n = this.__n; if (n && n.ours) { if (/^(range|accept)$/i.test(k)) { n.heads.push([k, v]); } return; } return xHead.call(this, k, v); };
  X.overrideMimeType = function (t) { if (this.__n) this.__n.mime = t; return xMime.call(this, t); };
  X.abort = function () { if (this.__n) this.__n.stopped = true; return xStop.call(this); };
  X.send = function (body) {
    const n = this.__n; if (!n || !n.ours) return xSend.call(this, body);
    const go = url => {
      xOpen.call(this, n.method, url, n.later); if (this.withCredentials) this.withCredentials = false;
      n.heads.forEach(h => xHead.call(this, h[0], h[1]));
      const t = n.mime || (/^(xml|svg)$/.test(ext(n.u)) ? 'text/xml' : null); if (t) xMime.call(this, t);
      xSend.call(this);
    };
    if (n.later) { pick(n.u).then(url => { if (!n.stopped) go(url); }); return; }
    const list = files.has(n.u.href) ? [{ url: URL.createObjectURL(new Blob([files.get(n.u.href)])) }] : usable(places(n.u));
    for (let i = 0; i < list.length; i++) {
      try { go(list[i].url); if ((this.status >= 200 && this.status < 300) || i === list.length - 1) return; } catch (e) { down.set(list[i].host, Date.now()); if (i === list.length - 1) throw e; }
    }
  };

  // ---- workers get this helper too
  const blobs = new Map(), mkUrl = URL.createObjectURL.bind(URL), rmUrl = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = b => { const u = mkUrl(b); if (typeof Blob !== 'undefined' && b instanceof Blob && b.size < 6e7) blobs.set(u, b); return u; };
  URL.revokeObjectURL = u => { blobs.delete(String(u)); rmUrl(u); };
  const settings = () => ({ ...cfg, files: {}, down: [...down], refused: [...refused] });
  if (g.Worker) {
    const W = g.Worker;
    g.Worker = function Worker(url, opt) {
      const s = unblob(String(url)), u = abs(s), head = `(${nggNet})(${JSON.stringify(settings())});\n`, mod = opt && opt.type === 'module';
      let parts = null;
      if (blobs.has(s)) parts = [head, blobs.get(s)];
      else if (u && places(u)) parts = mod ? [head, `__ngg.imp(${JSON.stringify(u.href)}, ${JSON.stringify(u.href)});`] : [head, `importScripts(${JSON.stringify(u.href)});`];
      return parts ? new W(mkUrl(new Blob(parts, { type: 'text/javascript' })), opt) : new W(s, opt);
    };
    g.Worker.prototype = W.prototype;
  }
  if (typeof importScripts === 'function') {
    const native = g.importScripts.bind(g);
    g.importScripts = (...list) => { for (let s of list) { s = unblob(String(s)); const u = abs(s), t = u && places(u) ? textNow(u) : null; native(t === null ? s : mkUrl(new Blob([t], { type: 'text/javascript' }))); } };
  }

  // ---- modules: each one becomes a local copy whose imports have full addresses
  const linked = new Map(), names = cfg.names || {}; // names: the page's import map
  function spec(s, from) {
    if (/^(blob|data):/.test(s)) return null;
    if (names[s]) return new URL(names[s]);
    if (/^(\.{0,2}\/|https?:)/.test(s)) { const u = new URL(s, from), k = Object.keys(names).find(k => k.endsWith('/') && s.startsWith(k)); return k ? new URL(names[k] + s.slice(k.length)) : u; }
    const k = Object.keys(names).find(k => k.endsWith('/') && s.startsWith(k)); return k ? new URL(names[k] + s.slice(k.length)) : null;
  }
  const STATIC = /((?:^|[;}\s*\/])(?:import\s*(?:[\w$*{}\s,]+?\s*from\s*)?|export\s*(?:\*(?:\s*as\s+[\w$]+)?|\{[^}]*\})\s*from\s*))(["'])([^"'\n]+)\2/g;
  const imports = (code, from) => { const out = []; let m; STATIC.lastIndex = 0; while ((m = STATIC.exec(code))) { const u = spec(m[3], from); if (u) out.push(u); } return out; };
  const relink = (code, from, to) => code
    .replace(STATIC, (all, a, q, s) => { const u = spec(s, from); return u ? a + q + (to(u) || u.href) + q : all; })
    .replace(/(^|[^\w$.#])import\s*\(/g, (all, a) => `${a}__ngg.imp(${JSON.stringify(String(from))},`)
    .replace(/\bimport\.meta\.url\b/g, JSON.stringify(String(from)));
  function link(u, above = []) {
    if (!linked.has(u.href)) linked.set(u.href, (async () => {
      const code = await text(u), deps = new Map();
      for (const d of imports(code, u)) if (!above.includes(d.href) && d.href !== u.href) { try { deps.set(d.href, await link(d, [...above, u.href])); } catch (e) {} }
      return mkUrl(new Blob([relink(code, u, d => deps.get(d.href)), '\n//# sourceURL=' + u.href], { type: 'text/javascript' }));
    })().catch(e => { linked.delete(u.href); throw e; }));
    return linked.get(u.href);
  }
  // import() from a module or script at address "from"
  async function imp(from, s) { const u = spec(String(s), from); return u ? import(await link(u)) : import(s); }

  g.__ngg = { cfg, abs, unblob, places, best, get, text, textNow, files, down, refused, isDown, imports, relink, link, linked, imp, names, mkUrl, TYPES, inWorker: !inPage };
}

function nggPage(tag) {
  const N = window.__ngg, { abs, places, best, text, textNow, files } = N;
  const ours = u => !!(u && places(u));
  const parseAttrs = s => { const o = {}; s.replace(/([^\s=\/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g, (m, k, a, b, c) => { o[k.toLowerCase()] = un(a !== undefined ? a : b !== undefined ? b : c !== undefined ? c : ''); }); return o; };
  const un = s => s.replace(/&(amp|quot|#39|lt|gt);/g, (m, k) => ({ amp: '&', quot: '"', '#39': "'", lt: '<', gt: '>' }[k]));
  const q = s => '"' + String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') + '"';
  const END = '<' + '/script>';
  const TRACKER = /googletagmanager|google-analytics|googlesyndication|doubleclick|cloudflareinsights|imasdk|adsbygoogle|facebook\.net|hotjar|clarity\.ms/i;
  // a comment (left alone) or a script: its attributes and its code
  const SCRIPT = () => /<!-{2}[\s\S]*?-->|<script\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/script\s*>/gi;
  const isJs = t => !t || /^(text|application)\/(x-)?(java|ecma)script$/i.test(t.trim());
  const getAttr = Element.prototype.getAttribute, setAttr = Element.prototype.setAttribute;
  const plain = u => new URL(u.href.replace(/#.*$/, ''));

  // ---- running a script as if the browser had loaded it from its real address
  function dressScript(s, u, raw) {
    Object.defineProperty(s, 'src', { configurable: true, get: () => u.href, set: v => takeScript(s, v) });
    s.getAttribute = function (k) { return String(k).toLowerCase() === 'src' ? raw : getAttr.call(this, k); };
  }
  const named = (code, u) => code + '\n//# sourceURL=' + u.href;
  let list = []; // scripts of the page being opened
  N.run = i => { // in the page's own order: called from where the <script src> was
    const me = document.currentScript, { u, attrs, raw } = list[i], s = document.createElement('script');
    for (const k in attrs) if (k !== 'src' && k !== 'defer' && k !== 'async') { try { setAttr.call(s, k, attrs[k]); } catch (e) {} }
    dressScript(s, u, raw);
    const code = textNow(u);
    if (me && me.parentNode) me.replaceWith(s); else (document.head || document.documentElement).appendChild(s);
    if (code === null) { console.error('Could not load ' + u.href); s.dispatchEvent(new Event('error')); return; }
    s.text = named(code, u); s.dispatchEvent(new Event('load'));
  };
  // Scripts the game adds while it runs
  let queue = Promise.resolve(), waiting = 0;
  // The browser holds the page's "load" event until scripts added before it have run. A hidden frame that's still
  // open holds it the same way.
  let busy = 0, holder = null, loaded = false; // readyState already says "complete" while a frame holds the event
  function hold() {
    if (loaded || !document.documentElement) return () => {};
    if (!busy++) { holder = make.call(document, 'iframe'); holder.hidden = true; holder.style.display = 'none'; document.documentElement.appendChild(holder); try { holder.contentDocument.open(); } catch (e) {} }
    let done = false; return () => { if (done) return; done = true; if (!--busy && holder) { holder.remove(); holder = null; } };
  }
  function takeScript(s, v) {
    const u = abs(v); if (!ours(u) || s.__run) return false;
    dressScript(s, u, String(v)); s.__u = u; s.__code = text(plain(u)); s.__code.catch(() => {}); waiting++;
    if (s.isConnected) begin(s);
    return true;
  }
  function begin(s) {
    if (s.__run || !s.__u) return; s.__run = true; waiting--;
    const u = s.__u, fire = t => s.dispatchEvent(new Event(t));
    if (s.type && !isJs(s.type) && s.type !== 'module') return;
    const run = code => {
      if (s.type === 'module') return N.imp(u.href, u.href).then(() => fire('load'), e => { console.error(e); fire('error'); });
      if (!s.isConnected) { const c = document.createElement('script'); dressScript(c, u, u.href); (document.head || document.documentElement).appendChild(c); c.text = named(code, u); } else s.text = named(code, u);
      fire('load');
    };
    const free = hold(), job = (s.async === false ? queue.then(() => s.__code) : s.__code).then(run, () => fire('error')).catch(e => console.error(e)).then(free);
    if (s.async === false) queue = job;
  }
  const srcOf = P => Object.getOwnPropertyDescriptor(P, 'src'), scriptSrc = srcOf(HTMLScriptElement.prototype);
  Object.defineProperty(HTMLScriptElement.prototype, 'src', { configurable: true, enumerable: true, get() { return scriptSrc.get.call(this); }, set(v) { v = N.unblob(v); if (!takeScript(this, v)) scriptSrc.set.call(this, v); } });
  const watch = new MutationObserver(ms => {
    if (waiting < 1) return;
    for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.localName === 'script') begin(n); else if (n.firstElementChild) n.querySelectorAll('script').forEach(begin); }
  });

  // ---- pictures and sound: straight from the best place, then the others if that fails
  const media = new Map();
  for (const P of [HTMLImageElement.prototype, HTMLMediaElement.prototype, HTMLSourceElement.prototype]) {
    const d = srcOf(P); media.set(P, d);
    Object.defineProperty(P, 'src', { configurable: true, enumerable: true,
      get() { return this.__u ? this.__u.href : d.get.call(this); },
      set(v) { v = N.unblob(v); const u = abs(v); if (!ours(u)) { this.__u = null; d.set.call(this, u && /^https?:/.test(u.protocol) && !/^[a-z]+:/i.test(String(v)) ? u.href : v); return; } aim(this, u, d); } });
  }
  const setter = el => el instanceof HTMLImageElement ? media.get(HTMLImageElement.prototype) : el instanceof HTMLMediaElement ? media.get(HTMLMediaElement.prototype) : el instanceof HTMLSourceElement ? media.get(HTMLSourceElement.prototype) : null;
  function aim(el, u, d) {
    el.__u = u; el.__tried = new Set();
    if (!el.hasAttribute('crossorigin') && !(el instanceof HTMLSourceElement)) el.crossOrigin = 'anonymous'; // all these places allow it, and games read pictures back
    const b = best(u); el.__tried.add(b); hook(el); d.set.call(el, b);
  }
  function again(e) { // true if there's another place to try
    const el = e.target, d = setter(el); if (!d) return false;
    const u = el.__u || abs(getAttr.call(el, 'src')); if (!ours(u)) return false;
    el.__u = u; el.__tried = el.__tried || new Set([d.get.call(el)]);
    const next = places(u).find(m => !el.__tried.has(m.url) && !N.isDown(m.host)); if (!next) return false;
    el.__tried.add(next.url); d.set.call(el, next.url);
    if (el instanceof HTMLSourceElement && el.parentElement && el.parentElement.load) el.parentElement.load();
    if (el instanceof HTMLMediaElement && el.__play) el.play().catch(() => {});
    return true;
  }
  const onFail = e => { if (again(e)) e.stopImmediatePropagation(); };
  const hook = el => { if (!el.__hook) { el.__hook = true; el.addEventListener('error', onFail, true); } return el; };
  const NativeImage = window.Image, NativeAudio = window.Audio, make = Document.prototype.createElement, play = HTMLMediaElement.prototype.play;
  window.Image = function Image(...a) { return hook(new NativeImage(...a)); }; window.Image.prototype = NativeImage.prototype;
  window.Audio = function Audio(src) { const a = hook(new NativeAudio()); if (src !== undefined) a.src = src; return a; }; window.Audio.prototype = NativeAudio.prototype;
  Document.prototype.createElement = function (n, o) { const el = o === undefined ? make.call(this, n) : make.call(this, n, o); if (/^(img|audio|video|source)$/i.test(n)) hook(el); return el; };
  HTMLMediaElement.prototype.play = function () { this.__play = true; return play.call(this); };
  Element.prototype.setAttribute = function (k, v) {
    if (String(k).toLowerCase() === 'src' && (this instanceof HTMLScriptElement || setter(this)) && ours(abs(v))) { this.src = v; return; }
    return setAttr.call(this, k, v);
  };
  if (window.FontFace) {
    const F = window.FontFace;
    window.FontFace = function FontFace(name, src, o) { return new F(name, typeof src === 'string' ? cssUrls(src) : src, o); }; window.FontFace.prototype = F.prototype;
  }

  // ---- styles
  const cssUrls = (css, from) => css.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/gi, (all, _, s) => { if (/^(data:|blob:|#|about:)/i.test(s)) return all; const u = abs(s, from); return u ? `url("${ours(u) ? best(u) : u.href}")` : all; });
  function styleFailed(l) { // a stylesheet the browser wouldn't take (blocked, or GitHub's plain text)
    const u = abs(getAttr.call(l, 'href')); if (!ours(u) || l.__tried) return false; l.__tried = true;
    text(plain(u)).then(css => { const s = document.createElement('style'); s.textContent = cssUrls(css, u.href); l.after(s); l.dispatchEvent(new Event('load')); }, () => l.dispatchEvent(new Event('error')));
    return true;
  }

  // ---- the page's HTML, with everything it loads pointed at places that work
  function scan(html, base) {
    const out = { scripts: [], modules: [], styles: [], inline: [] }; let m;
    const re = SCRIPT();
    while ((m = re.exec(html))) {
      if (m[1] === undefined) continue;
      const a = parseAttrs(m[1]), u = a.src ? abs(a.src, base) : null;
      if (a.type === 'importmap') { try { const im = JSON.parse(m[2]).imports || {}; for (const k in im) N.names[/^(\.{0,2}\/|https?:)/.test(k) ? new URL(k, base).href : k] = new URL(im[k], base).href; } catch (e) {} continue; }
      if (a.type === 'module') { if (u) out.modules.push(u); else out.inline.push(m[2]); } else if (u && isJs(a.type) && !('nomodule' in a) && !TRACKER.test(u.href)) out.scripts.push(u);
    }
    const rl = /<link\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
    while ((m = rl.exec(html))) { const a = parseAttrs(m[1]); if (/\bstylesheet\b/i.test(a.rel || '') && a.href) { const u = abs(a.href, base); if (ours(u)) out.styles.push(u); } }
    return out;
  }
  function rewrite(html, base, whole) {
    const late = [], maps = {};
    let out = '', at = 0, m; const re = SCRIPT();
    const put = (u, a) => { list.push({ u: plain(u), attrs: a, raw: a.src }); return `<script>__ngg.run(${list.length - 1})${END}`; };
    while ((m = re.exec(html))) {
      out += markup(html.slice(at, m.index), base); at = m.index + m[0].length;
      if (m[1] === undefined) { out += m[0]; continue; }
      const a = parseAttrs(m[1]), u = a.src ? abs(a.src, base) : null; let r = m[0];
      if (a.type === 'importmap') r = '';
      else if (a.type === 'module') {
        if (u && (ours(u) || files.has(u.href))) r = `<script type="module">import ${JSON.stringify(u.href)};${END}`;
        else if (!u) r = m[0].slice(0, m[0].indexOf('>', 7 + m[1].length) + 1) + N.relink(m[2], base, d => null) + END;
      } else if (u && isJs(a.type) && !('nomodule' in a) && (ours(u) || files.has(u.href))) {
        r = put(u, a); if ('defer' in a || 'async' in a) { late.push(r); r = ''; }
      } else if (!u && isJs(a.type) && /(^|[^\w$.#])import\s*\(/.test(m[2])) r = `<script${m[1]}>${m[2].replace(/(^|[^\w$.#])import\s*\(/g, (x, b) => `${b}__ngg.imp(${JSON.stringify(base)},`)}${END}`;
      out += r;
    }
    out += markup(html.slice(at), base);
    if (late.length) { const i = out.toLowerCase().lastIndexOf('</body'); out = i < 0 ? out + late.join('') : out.slice(0, i) + late.join('') + out.slice(i); }
    if (!whole) return out;
    for (const [k, v] of N.maps || []) maps[k] = v;
    const top = `<script>__ngg.live()${END}` + (Object.keys(maps).length ? `<script type="importmap">${JSON.stringify({ imports: maps })}${END}` : '') + (/<base\b[^>]*\shref/i.test(out) ? '' : `<base href=${q(best(new URL(base)))}>`);
    const h = out.match(/<head(\s[^>]*)?>/i) || out.match(/<html(\s[^>]*)?>/i) || out.match(/<!doctype[^>]*>/i), i = h ? h.index + h[0].length : 0;
    return out.slice(0, i) + top + out.slice(i);
  }
  function markup(html, base) { // everything between scripts
    return html
      .replace(/<base\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi, (all, s) => { const a = parseAttrs(s); if (!a.href) return all; const u = abs(a.href, N.cfg.page); return `<base href=${q(ours(u) ? best(u) : u ? u.href : a.href)}${a.target ? ' target=' + q(a.target) : ''}>`; })
      .replace(/<link\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi, (all, s) => {
        const a = parseAttrs(s), u = a.href ? abs(a.href, base) : null; if (!ours(u)) return all;
        if (/\bstylesheet\b/i.test(a.rel || '')) return files.has(u.href) ? `<style${a.media ? ' media=' + q(a.media) : ''}${a.id ? ' id=' + q(a.id) : ''}>${cssUrls(files.get(u.href), u.href).replace(/<\/style/gi, '<\\/style')}</style>` : all;
        return /\b(preload|modulepreload|prefetch|preconnect|dns-prefetch|manifest)\b/i.test(a.rel || '') && !a.id ? '' : all;
      })
      .replace(/<(img|audio|video|source)\b((?:"[^"]*"|'[^']*'|[^'">])*?)(\s*\/?)>/gi, (all, n, s, end) => {
        const a = parseAttrs(s), u = a.src ? abs(a.src, base) : null; if (!ours(u)) return all;
        const b = best(u); return `<${n}${s.replace(/(\ssrc\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+)/i, (x, k) => k + q(b))}${'crossorigin' in a || n.toLowerCase() === 'source' ? '' : ' crossorigin="anonymous"'}${end}>`;
      })
      .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (all, a, css, z) => a + cssUrls(css, base) + z)
      .replace(/(\sstyle\s*=\s*)("[^"]*url\([^"]*"|'[^']*url\([^']*')/gi, (all, k, v) => k + v[0] + cssUrls(un(v.slice(1, -1)), base).replace(/&/g, '&amp;').replace(/"/g, '&quot;') + v[0]);
  }
  const baseOf = (html, dflt) => { const m = html.replace(/<!-{2}[\s\S]*?-->/g, '').match(/<base\b((?:"[^"]*"|'[^']*'|[^'">])*)>/i), a = m && parseAttrs(m[1]); const u = a && a.href ? abs(a.href, N.cfg.page) : null; return u ? u.href : dflt; };

  // Pages the game writes itself
  const write = Document.prototype.write, writeln = Document.prototype.writeln;
  const rewritten = (doc, a) => { const s = a.map(String).join(''); if (doc !== document || !/<(script|img|link|base|audio|video|source)\b/i.test(s)) return s; const whole = /<(html|head|!doctype)\b/i.test(s) || /<!doctype/i.test(s); return rewrite(s, baseOf(s, document.baseURI.startsWith('file:') ? N.cfg.base : document.baseURI), whole); };
  Document.prototype.write = function (...a) { return write.call(this, rewritten(this, a)); };
  Document.prototype.writeln = function (...a) { return writeln.call(this, rewritten(this, a)); };

  // Opening a new page forgets listeners, so this runs again at the top of each one
  N.live = () => {
    addEventListener('load', e => { if (e.target === document) loaded = true; }, true);
    const me = document.currentScript; if (me) me.remove();
    watch.disconnect(); watch.observe(document, { childList: true, subtree: true });
    window.addEventListener('error', e => { const t = e.target; if (!(t instanceof Element)) return; if (t.localName === 'link' ? /\bstylesheet\b/i.test(t.rel) && styleFailed(t) : !t.__hook && again(e)) e.stopImmediatePropagation(); }, true);
    // the page has a <base>, so a "#" link would leave the file
    window.addEventListener('click', e => { const a = e.target && e.target.closest && e.target.closest('a[href^="#"]'); if (a && !e.defaultPrevented) { e.preventDefault(); location.hash = getAttr.call(a, 'href'); } });
    if (tag) try { (0, eval)(tag); } catch (e) {}
  };
  for (const k of ['pushState', 'replaceState']) { const f = history[k]; history[k] = function (st, t, u) { try { return f.call(this, st, t, u); } catch (e) { try { return f.call(this, st, t); } catch (x) {} } }; }

  N.boot = async (html, ui) => {
    const base = baseOf(html, N.cfg.base), s = scan(html, base), all = [...s.scripts, ...s.styles].map(plain);
    let done = 0, gone = 0; const failed = [], miss = (u, e) => { failed.push(u.href); if (/^4(04|10) /.test(e.message)) gone++; }, total = all.length + s.modules.length, need = all.filter(ours).length + s.modules.filter(ours).length; const step = () => ui.progress(++done, total);
    const graph = new Map(); // address -> code, for every module the page starts with
    const walk = async u => { if (graph.has(u.href)) return; graph.set(u.href, ''); const code = await text(u); graph.set(u.href, code); await Promise.all(N.imports(code, u).map(d => walk(d).catch(() => { graph.delete(d.href); }))); };
    await Promise.all([
      ...all.map(u => text(u).catch(e => { if (ours(u)) miss(u, e); }).then(step)),
      ...s.modules.map(u => walk(u).catch(e => { graph.delete(u.href); miss(u, e); }).then(step)),
      ...s.inline.map(c => Promise.all(N.imports(c, base).map(d => walk(d).catch(() => { graph.delete(d.href); }))))
    ]);
    const removed = gone === failed.length; // a few missing files are normal, but not all of them
    if (failed.length && failed.length >= (removed ? need : need / 2) && !(await ui.failed(removed))) return N.boot(html, ui);
    N.maps = [...graph].filter(([, c]) => c).map(([u, c]) => { const b = N.mkUrl(new Blob([N.relink(c, u, () => null), '\n//# sourceURL=' + u], { type: 'text/javascript' })); N.linked.set(u, Promise.resolve(b)); return [u, b]; });
    list = []; const page = rewrite(html, base, true);
    // document.open() does nothing while this file is still being read
    if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
    document.open(); write.call(document, page);
    await new Promise(r => setTimeout(r)); // still open here, so scripts the game just added hold its "load" event (see hold)
    document.close();
  };
}

// What the downloaded file runs: shows it's loading, then opens the game's page
function nggStart(o) {
  const $ = id => document.getElementById(id), msg = $('ngg-msg'), bar = $('ngg-bar'), btns = $('ngg-btns');
  nggNet(o.cfg); nggPage(o.tag);
  const ui = {
    progress(n, of) { bar.style.width = Math.round(100 * n / Math.max(1, of)) + '%'; },
    failed: gone => new Promise(done => { // resolves true to open the game anyway, false to try again
      msg.textContent = gone ? "This game's files were removed from the place that hosted them, so it may not work." : navigator.onLine ? "Couldn't reach this game's files. The network you're on may be blocking them." : "You're offline. This game loads its files from the internet.";
      btns.hidden = false;
      const pick = v => () => { btns.hidden = true; msg.textContent = 'Loading'; bar.style.width = '0'; __ngg.down.clear(); done(v); };
      $('ngg-retry').onclick = pick(false); $('ngg-anyway').onclick = pick(true);
    })
  };
  __ngg.boot(o.page, ui).catch(e => { console.error(e); msg.textContent = 'This game could not start: ' + (e.message || e); });
}
