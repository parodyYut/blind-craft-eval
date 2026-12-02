/* The Invisible Counterparty — scene engine.
   One sticky stage, five scenes (time, book, mm, inv, tox) driven by the step in view,
   plus the sandbox. Scenes are redrawn from state each frame they are visible; values ease
   toward their targets so nothing teleports. Prices are integer cents (5000 = $50.00). */
(function () {
  'use strict';

  var Sim = window.Sim;
  var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var reduced = mqReduce.matches;
  if (mqReduce.addEventListener) mqReduce.addEventListener('change', function (e) { reduced = e.matches; });

  /* ---------- helpers ---------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var easeOut = function (t) { return 1 - Math.pow(1 - clamp(t, 0, 1), 3); };
  var approach = function (cur, target, dt, rate) {
    if (reduced) return target;
    var v = cur + (target - cur) * (1 - Math.exp(-rate * dt));
    return Math.abs(v - target) < 0.002 ? target : v;
  };
  var usd = function (cents) { return '$' + (cents / 100).toFixed(2); };           // cents -> "$50.12"
  var money = function (d) { if (Math.abs(d) < 0.005) return '$0.00'; return (d < 0 ? '\u2212' : '+') + '$' + Math.abs(d).toFixed(2); }; // dollars, signed
  var sh = function (n) { return (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(Math.round(n)) + ' sh'; };
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };
  var fmtSkew = function (v) { return String(+(+v).toFixed(2)); };
  var f1 = function (n) { return (Math.round(n * 10) / 10).toFixed(1); };

  function setFill(i) { i.style.setProperty('--fill', ((i.value - i.min) / (i.max - i.min) * 100) + '%'); }
  function updateFill() { $$('input[type=range]').forEach(setFill); }
  document.addEventListener('input', function (e) { if (e.target && e.target.type === 'range') setFill(e.target); });

  var C = {
    ink: '#1d1b17', muted: '#6a6457', line: '#d8cfbc', paper: '#f4efe4', card: '#faf7ef',
    bid: '#0e7c6b', bid2: '#17806d', ask: '#c9482a', ask2: '#c4472a', mm: '#26346b', gold: '#a87408', goldDark: '#7d5605', goldSoft: '#f1dfae', hatch: '#e6dcc6', ink2: '#4a453c'
  };

  /* ---------- the book model used for drawing ----------
     Each key is side|price|kind. "other" = everyone else, "m" = the market maker.
     Targets are set by scenes; displayed sizes ease toward them. */
  function BookView() { this.t = {}; this.d = {}; }
  BookView.prototype.set = function (bids, asks) {
    var k, self = this;
    for (k in this.t) this.t[k] = 0;
    bids.forEach(function (l) { self.t['b|' + l[0] + '|o'] = l[1]; self.t['b|' + l[0] + '|m'] = l[2]; });
    asks.forEach(function (l) { self.t['a|' + l[0] + '|o'] = l[1]; self.t['a|' + l[0] + '|m'] = l[2]; });
  };
  BookView.prototype.step = function (dt) {
    var moving = false, k;
    for (k in this.t) {
      var cur = this.d[k] || 0, tv = this.t[k], nv = approach(cur, tv, dt, 11);
      if (Math.abs(nv - tv) < 0.6) nv = tv;
      if (nv !== cur) moving = true;
      this.d[k] = nv;
      if (nv === 0 && tv === 0) { delete this.d[k]; delete this.t[k]; }
    }
    return moving;
  };
  BookView.prototype.levels = function () {
    var out = {}, k;
    for (k in this.d) {
      var p = k.split('|'), id = p[0] + '|' + p[1];
      (out[id] = out[id] || { side: p[0], p: +p[1], o: 0, m: 0 });
      out[id][p[2] === 'o' ? 'o' : 'm'] = this.d[k];
    }
    return out;
  };

  /* ---------- scene base ---------- */
  function Scene(name) {
    var self = this;
    this.name = name;
    this.root = $('.scene[data-scene="' + name + '"]');
    this.svg = $('svg', this.root);
    this.canvas = $('.canvas', this.root);
    this.cap = $('.caption', this.root);
    this.W = 0; this.H = 0; this.fx = []; this.timers = []; this.dirty = true; this.step = ''; this.ready = false;
    this.stat = {};
    $$('[data-k]', this.root).forEach(function (el) { self.stat[el.dataset.k] = el; });
    this.root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (b && !b.disabled && self.act) self.act(b.dataset.act, b);
    });
    this.root.addEventListener('input', function (e) { if (self.onInput) self.onInput(e.target); });
    if ('ResizeObserver' in window) new ResizeObserver(function () { self.resize(); }).observe(this.canvas);
    else window.addEventListener('resize', function () { self.resize(); });
    this.resize();
  }
  Scene.prototype.resize = function () {
    var r = this.canvas.getBoundingClientRect();
    var W = Math.round(r.width), H = Math.round(r.height);
    if (W < 20 || H < 20 || (W === this.W && H === this.H)) return;
    this.W = W; this.H = H;
    this.svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    this.dirty = true;
    if (this.ready && this.render) this.render(performance.now() / 1000);
  };
  Scene.prototype.enter = function (step) {
    this.step = step;
    var self = this;
    $$('[data-show]', this.root).forEach(function (el) { el.hidden = el.dataset.show.split(' ').indexOf(step) < 0; });
    this.dirty = true;
    this.resize();
    if (this.onStep) this.onStep(step);
  };
  Scene.prototype.say = function (html) { if (this.cap && this.cap.dataset.h !== html) { this.cap.innerHTML = html; this.cap.dataset.h = html; } };
  Scene.prototype.setStat = function (k, txt) { var el = this.stat[k]; if (el && el.textContent !== txt) el.textContent = txt; };
  Scene.prototype.later = function (sec, fn) { this.timers.push({ t: reduced ? Math.min(sec, 0.05) : sec, fn: fn }); };
  Scene.prototype.addFx = function (f) {
    f.age = 0;
    if (reduced && f.k === 'dot') f.dur = 0.01;
    this.fx.push(f); this.dirty = true;
  };
  Scene.prototype.baseUpdate = function (dt) {
    var i, ts = this.timers;
    for (i = 0; i < ts.length; i++) ts[i].t -= dt;
    var due = ts.filter(function (t) { return t.t <= 0; });
    if (due.length) { this.timers = ts.filter(function (t) { return t.t > 0; }); due.forEach(function (t) { t.fn(); }); }
    if (this.fx.length) {
      var fx = this.fx.slice();
      fx.forEach(function (f) { f.age += dt; if (f.age >= f.dur && !f.done) { f.done = true; if (f.cb) f.cb(); } });
      this.fx = this.fx.filter(function (f) { return f.age < f.dur + (f.hold || 0); });
      this.dirty = true;
    }
  };

  /* ---------- ladder renderer shared by scenes 2-5 ---------- */
  function ladder(sc, o) {
    var W = sc.W, H = sc.H, small = W < 520, top = o.top || 28, bot = 6, avail = H - top - bot;
    var n = Math.floor(avail / (small ? 16 : 21)); if (n % 2 === 0) n--; n = clamp(n, 9, 19);
    var rowH = avail / n, mL = 8, mR = small ? 52 : 78, cw = small ? 52 : 64;
    var half = (W - mL - mR - cw) / 2, cx0 = mL + half, cx1 = cx0 + cw, xr = W - mR;
    var yOf = function (p) { return top + avail / 2 + (o.center - p) * rowH; };
    sc.geo = { W: W, H: H, top: top, rowH: rowH, cx0: cx0, cx1: cx1, half: half, xr: xr, yOf: yOf };
    var an = o.annot || {}, id = sc.name, s = '';
    s += '<defs><clipPath id="clip-' + id + '"><rect x="0" y="' + top + '" width="' + W + '" height="' + avail + '"/></clipPath>' +
      '<pattern id="hatch-' + id + '" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="' + C.hatch + '"/><line x1="0" y1="0" x2="0" y2="7" stroke="' + C.ink + '" stroke-width="1" opacity="0.16"/></pattern></defs>';
    // column titles
    s += '<text x="' + (mL + 2) + '" y="' + (top - 10) + '" font-size="' + (small ? 9 : 10.5) + '" letter-spacing="0.08em" fill="' + C.bid + '" font-weight="700">' + (small ? 'BIDS \u00b7 BUYERS' : 'BIDS \u00b7 BUYERS WAITING') + '</text>';
    s += '<text x="' + (xr - 2) + '" y="' + (top - 10) + '" text-anchor="end" font-size="' + (small ? 9 : 10.5) + '" letter-spacing="0.08em" fill="' + C.ask + '" font-weight="700">' + (small ? 'ASKS \u00b7 SELLERS' : 'ASKS \u00b7 SELLERS WAITING') + '</text>';
    s += '<g clip-path="url(#clip-' + id + ')">';
    // rows + price labels
    var pc = Math.round(o.center), k, bestB = o.bb, bestA = o.ba;
    // spread gap
    if (bestB != null && bestA != null && an.spread > 0.01) {
      var yA = yOf(bestA), yB = yOf(bestB);
      if (yB - yA > rowH + 2) s += '<rect x="' + mL + '" y="' + (yA + rowH / 2) + '" width="' + (xr - mL) + '" height="' + (yB - yA - rowH) + '" fill="url(#hatch-' + id + ')" opacity="' + an.spread + '"/>';
    }
    for (var p = pc + (n >> 1) + 2; p >= pc - (n >> 1) - 2; p--) {
      var y = yOf(p);
      s += '<line x1="' + mL + '" x2="' + xr + '" y1="' + (y + rowH / 2) + '" y2="' + (y + rowH / 2) + '" stroke="' + C.line + '" stroke-opacity="0.55"/>';
      var isB = bestB != null && Math.abs(p - bestB) < 0.5, isA = bestA != null && Math.abs(p - bestA) < 0.5;
      s += '<text x="' + ((cx0 + cx1) / 2) + '" y="' + (y + 3.8) + '" text-anchor="middle" font-size="' + (small ? 10 : 11.5) + '" fill="' + (isB ? C.bid : isA ? C.ask : C.ink2) + '" font-weight="' + (isB || isA ? 700 : 400) + '">' + (p / 100).toFixed(2) + '</text>';
    }
    // bars
    var lv = o.book.levels(), maxS = 1000, keys = Object.keys(lv), bx = '';
    keys.forEach(function (key) {
      var l = lv[key]; if (l.o + l.m < 1) return;
      var y = yOf(l.p) - rowH / 2 + 1.5, h = rowH - 3, lo = clamp(l.o / maxS, 0, 1) * half, lm = clamp(l.m / maxS, 0, 1) * half;
      if (l.m > 0.5) lm = Math.max(lm, 6);
      var x;
      if (l.side === 'b') {
        x = cx0 - lm;
        if (lm > 0.5) bx += '<rect x="' + x + '" y="' + y + '" width="' + lm + '" height="' + h + '" fill="' + C.mm + '" rx="1.5"/>';
        if (lo > 0.5) bx += '<rect x="' + (x - lo) + '" y="' + y + '" width="' + lo + '" height="' + h + '" fill="' + C.bid2 + '" opacity="0.92" rx="1.5"/>';
        if (lo > 30) bx += '<text x="' + (x - lo + 5) + '" y="' + (y + h / 2 + 3.5) + '" font-size="' + (small ? 10 : 11) + '" fill="#fff">' + Math.round(l.o) + '</text>';
        if (lm > 24) bx += '<text x="' + (cx0 - 4) + '" y="' + (y + h / 2 + 3.5) + '" text-anchor="end" font-size="' + (small ? 10 : 11) + '" fill="#fff" font-weight="700">' + Math.round(l.m) + '</text>';
      } else {
        x = cx1 + lm;
        if (lm > 0.5) bx += '<rect x="' + cx1 + '" y="' + y + '" width="' + lm + '" height="' + h + '" fill="' + C.mm + '" rx="1.5"/>';
        if (lo > 0.5) bx += '<rect x="' + x + '" y="' + y + '" width="' + lo + '" height="' + h + '" fill="' + C.ask2 + '" opacity="0.92" rx="1.5"/>';
        if (lo > 30) bx += '<text x="' + (x + lo - 5) + '" y="' + (y + h / 2 + 3.5) + '" text-anchor="end" font-size="' + (small ? 10 : 11) + '" fill="#fff">' + Math.round(l.o) + '</text>';
        if (lm > 24) bx += '<text x="' + (cx1 + 4) + '" y="' + (y + h / 2 + 3.5) + '" font-size="' + (small ? 10 : 11) + '" fill="#fff" font-weight="700">' + Math.round(l.m) + '</text>';
      }
    });
    s += bx;
    // mid line
    if (o.mid != null && an.mid > 0.01) {
      var showPill = !small;
      var ym = yOf(o.mid), mt = 'mid ' + usd(o.mid);
      var tw = mt.length * (small ? 5.6 : 6.5) + 12;
      s += '<g opacity="' + an.mid + '"><line x1="' + mL + '" x2="' + cx0 + '" y1="' + ym + '" y2="' + ym + '" stroke="' + C.ink + '" stroke-dasharray="4 3" stroke-width="1.2"/><line x1="' + cx1 + '" x2="' + xr + '" y1="' + ym + '" y2="' + ym + '" stroke="' + C.ink + '" stroke-dasharray="4 3" stroke-width="1.2"/>' +
        (showPill ? '<rect x="' + (cx0 - tw - 4) + '" y="' + (ym - 9) + '" width="' + tw + '" height="18" rx="9" fill="' + C.ink + '"/>' +
        '<text x="' + (cx0 - 4 - tw / 2) + '" y="' + (ym + 3.6) + '" text-anchor="middle" font-size="10.5" fill="#fff" font-weight="600">' + mt + '</text>' : '') + '</g>';
    }
    // gold true-value marker
    if (o.truth != null) {
      var yt = yOf(o.truth), tl = 'true value ' + usd(o.truth), tw2 = tl.length * (small ? 5.6 : 6.5) + 12;
      s += '<g><line x1="' + mL + '" x2="' + cx0 + '" y1="' + yt + '" y2="' + yt + '" stroke="' + C.gold + '" stroke-width="1.8" stroke-dasharray="2 3"/><line x1="' + cx1 + '" x2="' + xr + '" y1="' + yt + '" y2="' + yt + '" stroke="' + C.gold + '" stroke-width="1.8" stroke-dasharray="2 3"/>' +
        '<path d="M' + (cx1 + 1) + ',' + (yt - 5) + ' L' + (cx1 + 8) + ',' + yt + ' L' + (cx1 + 1) + ',' + (yt + 5) + ' Z" fill="' + C.gold + '"/>' +
        '<rect x="' + (cx1 + 12) + '" y="' + (yt - 9) + '" width="' + tw2 + '" height="18" rx="3" fill="' + C.gold + '"/>' +
        '<text x="' + (cx1 + 18) + '" y="' + (yt + 3.6) + '" font-size="' + (small ? 9.5 : 10.5) + '" fill="#fff" font-weight="600">' + tl + '</text></g>';
    }
    s += '</g>';
    // spread bracket (outside clip)
    if (bestB != null && bestA != null && an.spread > 0.01) {
      var ya = yOf(bestA), yb = yOf(bestB), bxp = xr + 10, spreadC = Math.round((bestB != null ? (bestA - bestB) : 0) * 10) / 10;
      s += '<g opacity="' + an.spread + '"><path d="M' + (bxp - 5) + ',' + ya + ' L' + bxp + ',' + ya + ' L' + bxp + ',' + yb + ' L' + (bxp - 5) + ',' + yb + '" fill="none" stroke="' + C.ink + '" stroke-width="2"/>' +
        '<text x="' + (bxp + 6) + '" y="' + ((ya + yb) / 2 - 3) + '" font-size="' + (small ? 9.5 : 11) + '" fill="' + C.ink2 + '">spread</text>' +
        '<text x="' + (bxp + 6) + '" y="' + ((ya + yb) / 2 + 14) + '" font-size="' + (small ? 15 : 19) + '" fill="' + C.ink + '" font-weight="700" class="svg-serif">' + f1(spreadC).replace('.0', '') + '\u00a2</text></g>';
    }
    // market-maker tags
    if (o.tags) o.tags.forEach(function (t) {
      var y = yOf(t.p), x = t.side === 'b' ? cx0 - clamp(t.len / maxS, 0, 1) * half - 6 : cx1 + clamp(t.len / maxS, 0, 1) * half + 6;
      s += '<text x="' + x + '" y="' + (y + 3.8) + '" text-anchor="' + (t.side === 'b' ? 'end' : 'start') + '" font-size="' + (small ? 9 : 10.5) + '" fill="' + C.mm + '" font-weight="700" opacity="' + (t.a == null ? 1 : t.a) + '">' + t.text + '</text>';
    });
    // fx
    s += drawFx(sc);
    return s;
  }

  function drawFx(sc) {
    var s = '';
    sc.fx.forEach(function (f) {
      var p = clamp(f.age / f.dur, 0, 1);
      if (f.k === 'dot') {
        var e = easeOut(p), x = lerp(f.x0, f.x1, e), y = lerp(f.y0, f.y1, e), xt = lerp(f.x0, f.x1, easeOut(Math.max(0, p - 0.22)));
        s += '<line x1="' + xt + '" y1="' + lerp(f.y0, f.y1, easeOut(Math.max(0, p - 0.22))) + '" x2="' + x + '" y2="' + y + '" stroke="' + f.col + '" stroke-width="' + (f.r * 1.4) + '" stroke-linecap="round" opacity="0.35"/>' +
          '<circle cx="' + x + '" cy="' + y + '" r="' + f.r + '" fill="' + f.col + '" opacity="' + (p >= 1 ? 0 : 1) + '"/>';
        if (f.label && p < 1) s += '<text x="' + x + '" y="' + (y - f.r - 5) + '" text-anchor="' + (f.anchor || 'middle') + '" font-size="10" fill="' + f.col + '" font-weight="700">' + f.label + '</text>';
      } else if (f.k === 'flash') {
        s += '<rect x="' + f.x + '" y="' + f.y + '" width="' + f.w + '" height="' + f.h + '" fill="' + f.col + '" opacity="' + (0.4 * (1 - p)) + '" rx="2"/>';
      } else if (f.k === 'text') {
        s += '<text x="' + f.x + '" y="' + (f.y - 20 * easeOut(p)) + '" text-anchor="' + (f.anchor || 'middle') + '" font-size="' + (f.size || 12) + '" fill="' + f.col + '" font-weight="700" opacity="' + (1 - p * p) + '">' + f.text + '</text>';
      } else if (f.k === 'ring') {
        s += '<circle cx="' + f.x + '" cy="' + f.y + '" r="' + lerp(f.r0, f.r1, easeOut(p)) + '" fill="none" stroke="' + f.col + '" stroke-width="2" opacity="' + (1 - p) + '"/>';
      }
    });
    return s;
  }

  function addFill(sc, side, price, text, col, big) {
    // flash on a book row + floating text. side 'a' = ask row (right), 'b' = bid row (left)
    var g = sc.geo; if (!g) return;
    var y = g.yOf(price) - g.rowH / 2 + 1.5;
    sc.addFx({ k: 'flash', x: side === 'a' ? g.cx1 : g.cx0 - g.half, y: y, w: g.half, h: g.rowH - 3, col: col || C.gold, dur: 0.55 });
    if (text) sc.addFx({ k: 'text', x: side === 'a' ? g.cx1 + g.half * 0.55 : g.cx0 - g.half * 0.55, y: y + g.rowH / 2, text: text, col: col || C.mm, dur: 1.1, size: big ? 15 : 12 });
  }

  /* ---------- scene 1: time ---------- */
  function TimeScene() {
    Scene.call(this, 'time');
    this.t = 0; this.playing = false; this.patience = 2; this.A = { ticker: 1, lanes: 0 }; this.mode = 'ticker'; this.resolved = false;
    this.range = this.stat.patience;
  }
  TimeScene.prototype = Object.create(Scene.prototype);
  TimeScene.prototype.onStep = function (step) {
    this.mode = step === '1a' ? 'ticker' : 'lanes';
    if (this.mode === 'lanes') this.replay();
    else this.say('A number on a screen is a memory, not an offer.');
  };
  TimeScene.prototype.trade = function () { return 1 + this.patience > 5.0001; };
  TimeScene.prototype.replay = function () {
    this.resolved = false;
    this.say('A buyer arrives at 1 s. A seller arrives at 5 s. Watch the clock.');
    if (reduced) { this.t = 8; this.playing = false; this.resolve(); } else { this.t = 0; this.playing = true; }
    this.dirty = true;
  };
  TimeScene.prototype.resolve = function () {
    this.resolved = true;
    if (this.trade()) this.say('<b>A trade.</b> The buyer was still waiting when the seller walked in, so they split the difference at $50.05. Patience <i>is</i> liquidity.');
    else this.say('<b>No trade.</b> They would have agreed anywhere between $49.90 and $50.20, and never met. Nobody was home for ' + f1(5 - (1 + this.patience)) + ' s. Try more patience.');
  };
  TimeScene.prototype.act = function (a) { if (a === 'replay') this.replay(); };
  TimeScene.prototype.onInput = function (el) {
    if (el.dataset.k !== 'patience') return;
    this.patience = +el.value; this.setStat('patienceOut', f1(this.patience) + ' s');
    this.t = 8; this.playing = false; this.resolve(); this.dirty = true;
  };
  TimeScene.prototype.update = function (dt, now) {
    this.baseUpdate(dt);
    var A = this.A, tg = this.mode === 'ticker' ? 1 : 0;
    var a1 = approach(A.ticker, tg, dt, 8), a2 = approach(A.lanes, 1 - tg, dt, 8);
    if (a1 !== A.ticker || a2 !== A.lanes) this.dirty = true;
    A.ticker = a1; A.lanes = a2;
    if (this.playing) {
      this.t += dt * 1.45; this.dirty = true;
      if (this.t >= 8) { this.t = 8; this.playing = false; }
    }
    if (!this.resolved && !this.playing && this.mode === 'lanes' && this.t >= 8) this.resolve();
    if (this.mode === 'ticker') this.dirty = true; // the age counter ticks
    var tr = this.t >= 5 && this.trade() ? 1 : 0;
    this.setStat('trades', String(tr));
  };
  TimeScene.prototype.render = function (now) {
    var W = this.W, H = this.H; if (!W) return;
    var small = W < 520, A = this.A, s = '';
    if (A.ticker > 0.01) {
      var age = 184 + Math.floor(now), mm = Math.floor(age / 60), ss = ('0' + (age % 60)).slice(-2);
      var skel = H >= 330, fs = skel ? Math.min(W * 0.26, H * 0.19, 104) : Math.min(W * 0.3, 128), y0 = skel ? H * 0.1 : H * 0.2;
      if (skel) {
        var sx0 = 34, sx1 = W - 34, lanesY = [H * 0.64, H * 0.75, H * 0.86], names = ['BUYER', 'SELLER', 'TRADES'];
        s += '<g opacity="' + (A.ticker * 0.55) + '">';
        lanesY.forEach(function (y, k) { s += '<line x1="' + sx0 + '" x2="' + sx1 + '" y1="' + y + '" y2="' + y + '" stroke="' + C.line + '" stroke-dasharray="1 4"/><text x="' + sx0 + '" y="' + (y - 4) + '" font-size="9.5" letter-spacing="0.1em" fill="' + C.muted + '">' + names[k] + ': nobody here yet</text>'; });
        s += '<line x1="' + sx0 + '" x2="' + sx1 + '" y1="' + (H * 0.94) + '" y2="' + (H * 0.94) + '" stroke="' + C.ink + '"/>';
        for (var q = 0; q <= 8; q++) { var qx = sx0 + q / 8 * (sx1 - sx0); s += '<line x1="' + qx + '" x2="' + qx + '" y1="' + (H * 0.94) + '" y2="' + (H * 0.94 + 4) + '" stroke="' + C.ink + '"/>'; }
        s += '<text x="' + sx1 + '" y="' + (H * 0.94 + 15) + '" text-anchor="end" font-size="9.5" fill="' + C.muted + '">time \u2192</text></g>';
      }
      s += '<g opacity="' + A.ticker + '">' +
        '<text x="' + W / 2 + '" y="' + y0 + '" text-anchor="middle" font-size="11" letter-spacing="0.14em" fill="' + C.muted + '">THE PRICE, AS YOUR APP SHOWS IT</text>' +
        '<text x="' + W / 2 + '" y="' + (y0 + fs * 0.95) + '" text-anchor="middle" font-size="' + fs + '" class="svg-serif" font-weight="700" fill="' + C.ink + '" letter-spacing="-0.03em">$50.12</text>' +
        '<g transform="translate(' + W / 2 + ',' + (y0 + fs * 0.95 + 34) + ')"><rect x="-' + (small ? 125 : 150) + '" y="-15" width="' + (small ? 250 : 300) + '" height="30" rx="15" fill="' + C.hatch + '"/>' +
        '<circle cx="-' + (small ? 108 : 132) + '" cy="0" r="4" fill="' + C.ask + '"/>' +
        '<text x="-' + (small ? 96 : 120) + '" y="4" font-size="' + (small ? 10.5 : 12) + '" fill="' + C.ink + '">last trade \u00b7 ' + mm + ' min ' + ss + ' s ago</text></g>' +
        '<text x="' + W / 2 + '" y="' + (y0 + fs * 0.95 + 80) + '" text-anchor="middle" font-size="' + (small ? 15 : 19) + '" font-style="italic" class="svg-serif" fill="' + C.ink + '">Can you buy at this price right now?</text>' +
        '<text x="' + W / 2 + '" y="' + (y0 + fs * 0.95 + 80 + (small ? 22 : 26)) + '" text-anchor="middle" font-size="' + (small ? 10.5 : 12) + '" fill="' + C.muted + '">It tells you what happened. Not what is on offer.</text></g>';
    }
    if (A.lanes > 0.01) {
      var t = this.t, p = this.patience, bEnd = 1 + p, trade = this.trade();
      var padL = small ? 16 : 34, padR = padL, tx = function (v) { return padL + (v / 8) * (W - padL - padR); };
      var lh = small ? 24 : 32, yB = H * 0.25, yS = H * 0.47, yM = H * 0.69, yAx = H * 0.86;
      s += '<g opacity="' + A.lanes + '">';
      // lane guides
      [yB, yS, yM].forEach(function (y) { s += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + y + '" y2="' + y + '" stroke="' + C.line + '" stroke-dasharray="1 4"/>'; });
      // axis
      s += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + yAx + '" y2="' + yAx + '" stroke="' + C.ink + '"/>';
      for (var i = 0; i <= 8; i++) s += '<line x1="' + tx(i) + '" x2="' + tx(i) + '" y1="' + yAx + '" y2="' + (yAx + 5) + '" stroke="' + C.ink + '"/><text x="' + tx(i) + '" y="' + (yAx + 18) + '" text-anchor="middle" font-size="10" fill="' + C.muted + '">' + i + 's</text>';
      // lane titles
      var ty = function (y) { return y - lh / 2 - 7; };
      s += '<text x="' + padL + '" y="' + ty(yM) + '" font-size="10" letter-spacing="0.1em" fill="' + C.muted + '">THE MARKET</text>';
      // trade window shading
      if (trade && t >= 5) {
        var wEnd = Math.min(bEnd, 7.5, t);
        s += '<rect x="' + tx(5) + '" y="' + (yB - lh / 2) + '" width="' + Math.max(0, tx(wEnd) - tx(5)) + '" height="' + (yS - yB + lh) + '" fill="' + C.goldSoft + '" opacity="0.8"/>';
      }
      // buyer
      var bv = clamp(t - 1, 0, p);
      if (t >= 0.9) {
        s += '<text x="' + tx(1) + '" y="' + ty(yB) + '" font-size="' + (small ? 10 : 11.5) + '" fill="' + C.bid + '" font-weight="700" opacity="' + clamp((t - 0.9) * 4, 0, 1) + '">Buyer \u00b7 pays up to $50.20</text>';
        s += '<rect x="' + tx(1) + '" y="' + (yB - lh / 2) + '" width="' + Math.max(0, tx(1 + bv) - tx(1)) + '" height="' + lh + '" rx="4" fill="' + C.bid2 + '"/>';
        if (t >= bEnd) s += '<text x="' + (tx(bEnd) + 6) + '" y="' + (yB + 4) + '" font-size="' + (small ? 10 : 11.5) + '" fill="' + C.muted + '">' + (trade && bEnd > 5 ? 'still here' : 'gives up \u2715') + '</text>';
      }
      // seller
      var sv = clamp(t - 5, 0, 2.5);
      if (t >= 4.9) {
        s += '<text x="' + tx(7.5) + '" y="' + ty(yS) + '" text-anchor="end" font-size="' + (small ? 10 : 11.5) + '" fill="' + C.ask + '" font-weight="700" opacity="' + clamp((t - 4.9) * 4, 0, 1) + '">Seller \u00b7 wants at least $49.90</text>';
        s += '<rect x="' + tx(5) + '" y="' + (yS - lh / 2) + '" width="' + Math.max(0, tx(5 + sv) - tx(5)) + '" height="' + lh + '" rx="4" fill="' + C.ask2 + '"/>';
      }
      // outcome
      if (t >= 5) {
        var pr = easeOut((t - 5) / 0.8);
        if (trade) {
          s += '<line x1="' + tx(5) + '" x2="' + tx(5) + '" y1="' + yS + '" y2="' + yM + '" stroke="' + C.gold + '" stroke-width="2"/>' +
            '<circle cx="' + tx(5) + '" cy="' + yM + '" r="' + (9 * pr + 2) + '" fill="' + C.gold + '"/>' +
            '<text x="' + (tx(5) + 16) + '" y="' + (yM + 5) + '" font-size="' + (small ? 12 : 14) + '" font-weight="700" fill="' + C.ink + '" opacity="' + pr + '">Trade at $50.05</text>';
        } else {
          var x1 = tx(bEnd), x2 = tx(5), gp = clamp((t - 5) * 1.5, 0, 1);
          s += '<g opacity="' + gp + '"><line x1="' + x1 + '" x2="' + x1 + '" y1="' + (yB + lh / 2) + '" y2="' + yM + '" stroke="' + C.muted + '" stroke-dasharray="3 3"/>' +
            '<line x1="' + x2 + '" x2="' + x2 + '" y1="' + (yS - lh / 2) + '" y2="' + yM + '" stroke="' + C.muted + '" stroke-dasharray="3 3"/>' +
            '<line x1="' + (x1 + 3) + '" x2="' + (x2 - 3) + '" y1="' + yM + '" y2="' + yM + '" stroke="' + C.ask + '" stroke-width="2"/>' +
            '<path d="M' + (x1 + 9) + ',' + (yM - 5) + ' L' + (x1 + 3) + ',' + yM + ' L' + (x1 + 9) + ',' + (yM + 5) + ' M' + (x2 - 9) + ',' + (yM - 5) + ' L' + (x2 - 3) + ',' + yM + ' L' + (x2 - 9) + ',' + (yM + 5) + '" fill="none" stroke="' + C.ask + '" stroke-width="2"/>' +
            '<text x="' + ((x1 + x2) / 2) + '" y="' + (yM + 24) + '" text-anchor="middle" font-size="' + (small ? 10.5 : 12) + '" font-weight="700" fill="' + C.ask + '">nobody home \u00b7 ' + f1(5 - bEnd) + ' s</text></g>';
        }
      } else if (t > 1) {
        s += '<text x="' + (W / 2) + '" y="' + (yM + 5) + '" text-anchor="middle" font-size="' + (small ? 11 : 12.5) + '" fill="' + C.muted + '" font-style="italic" class="svg-serif">no price yet \u2014 nobody to trade with</text>';
      }
      // playhead
      s += '<line x1="' + tx(t) + '" x2="' + tx(t) + '" y1="' + (yB - lh / 2 - 22) + '" y2="' + yAx + '" stroke="' + C.ink + '" stroke-width="1.5"/><circle cx="' + tx(t) + '" cy="' + (yB - lh / 2 - 22) + '" r="4" fill="' + C.ink + '"/>';
      s += '</g>';
    }
    this.svg.innerHTML = s;
  };

  /* ---------- scene 2: the book ---------- */
  function BookScene() {
    Scene.call(this, 'book');
    this.view = new BookView(); this.A = { mid: 0, spread: 0 }; this.mode = 'a';
    this.ebb = 4998; this.eba = 5002; this.healT = 0; this.trickT = 0; this.narrowSide = 1;
    this.resetBook(); this.ebb = 4998; this.eba = 5002;
  }
  BookScene.prototype = Object.create(Scene.prototype);
  BookScene.prototype.resetBook = function () {
    this.bids = [[4998, 300], [4997, 500], [4996, 400], [4995, 700], [4994, 300], [4993, 600], [4992, 800], [4991, 500]].map(function (a) { return { p: a[0], s: a[1] }; });
    this.asks = [[5002, 200], [5003, 500], [5004, 300], [5005, 600], [5006, 400], [5007, 700], [5008, 300], [5009, 500]].map(function (a) { return { p: a[0], s: a[1] }; });
    this.sync();
  };
  BookScene.prototype.best = function () {
    return { bb: this.bids.length ? this.bids[0].p : null, ba: this.asks.length ? this.asks[0].p : null };
  };
  BookScene.prototype.sync = function () {
    this.bids.sort(function (a, b) { return b.p - a.p; }); this.asks.sort(function (a, b) { return a.p - b.p; });
    this.view.set(this.bids.map(function (l) { return [l.p, l.s, 0]; }), this.asks.map(function (l) { return [l.p, l.s, 0]; }));
    this.dirty = true;
  };
  BookScene.prototype.onStep = function (step) {
    this.mode = step;
    var msg = { '2a': 'Teal bars are buyers waiting. Coral bars are sellers waiting. Longer bar, more shares.', '2b': 'The hatched gap is the spread. The dashed line is the mid-price.', '2c': 'Send a market order and watch it eat the queue.' };
    if (!this.acted) this.say(msg[step]);
    if (step === '2c') this.pulse = true;
  };
  BookScene.prototype.act = function (a) {
    this.acted = true;
    if (a === 'buy') this.market(1, 500);
    else if (a === 'sell') this.market(-1, 500);
    else if (a === 'narrow') this.narrow();
    else if (a === 'reset') { this.resetBook(); this.say('Book restored.'); }
  };
  BookScene.prototype.market = function (side, qty) {
    var book = side === 1 ? this.asks : this.bids; if (!book.length) return;
    var b = this.best(), mid0 = b.bb != null && b.ba != null ? (b.bb + b.ba) / 2 : 5000;
    var left = qty, cost = 0, got = 0, hit = [];
    while (left > 0 && book.length) {
      var l = book[0], take = Math.min(l.s, left);
      l.s -= take; left -= take; cost += take * l.p; got += take; hit.push([l.p, take]);
      if (l.s <= 0) book.shift();
    }
    var g = this.geo, self = this;
    if (g) {
      this.addFx({ k: 'dot', x0: side === 1 ? this.W + 8 : -8, y0: g.yOf(hit[0][0]), x1: side === 1 ? g.cx1 + 10 : g.cx0 - 10, y1: g.yOf(hit[0][0]), col: side === 1 ? C.bid : C.ask, r: 6, dur: 0.45, label: side === 1 ? 'MARKET BUY' : 'MARKET SELL', anchor: side === 1 ? 'end' : 'start' });
      hit.forEach(function (h, i) { self.later(0.35 + i * 0.12, function () { addFill(self, side === 1 ? 'a' : 'b', h[0], '\u2212' + h[1], side === 1 ? C.ask : C.bid); }); });
    }
    this.sync();
    var avg = cost / got, diff = Math.abs(avg - mid0), nb = this.best();
    this.say('You ' + (side === 1 ? 'bought' : 'sold') + ' <b>' + got + '</b> shares at an average <b>' + usd(avg).replace(/0*$/, '') + '</b>, <b>' + f1(diff) + '\u00a2</b> ' + (side === 1 ? 'above' : 'below') + ' the old mid-price. That is the fee for skipping the queue.' + (nb.bb != null && nb.ba != null ? ' The spread is now ' + (nb.ba - nb.bb) + '\u00a2.' : ''));
    this.healT = -0.6;
  };
  BookScene.prototype.narrow = function () {
    var b = this.best(); if (b.bb == null || b.ba == null) return;
    if (b.ba - b.bb <= 1) { this.say('The spread can\u2019t get tighter than one tick: 1\u00a2.'); return; }
    var side = this.narrowSide; this.narrowSide *= -1;
    if (side === 1 && b.bb + 1 < b.ba) this.bids.unshift({ p: b.bb + 1, s: 300 });
    else if (b.ba - 1 > b.bb) this.asks.unshift({ p: b.ba - 1, s: 300 });
    else this.bids.unshift({ p: b.bb + 1, s: 300 });
    this.sync();
    var nb = this.best();
    this.say('Someone posted a tighter quote. The spread shrank to <b>' + (nb.ba - nb.bb) + '\u00a2</b>. The next market order now pays less to skip the queue.');
  };
  BookScene.prototype.update = function (dt) {
    this.baseUpdate(dt);
    var A = this.A, am = this.mode === 'a' ? 0 : 1, as = am;
    A.mid = approach(A.mid, am, dt, 6); A.spread = approach(A.spread, as, dt, 6);
    var b = this.best(), moving = this.view.step(dt);
    if (b.bb != null) this.ebb = approach(this.ebb, b.bb, dt, 12);
    if (b.ba != null) this.eba = approach(this.eba, b.ba, dt, 12);
    // the book heals: new orders rush into holes (anchor at 5000)
    this.healT += dt;
    if (this.healT > 0.75) {
      this.healT = 0;
      if (!this.bids.length) { this.bids.push({ p: 4998, s: 300 }); this.sync(); }
      else if (!this.asks.length) { this.asks.push({ p: 5002, s: 300 }); this.sync(); }
      else if (b.ba - 5000 > 2 && b.ba - b.bb > 3) { this.asks.unshift({ p: b.ba - 1, s: 200 + 100 * Math.floor(Math.random() * 3) }); this.sync(); }
      else if (5000 - b.bb > 2 && b.ba - b.bb > 3) { this.bids.unshift({ p: b.bb + 1, s: 200 + 100 * Math.floor(Math.random() * 3) }); this.sync(); }
    }
    this.trickT += dt;
    if (this.trickT > 1.6 && !reduced && !this.acted && this.mode === '2a') {
      this.trickT = 0;
      var arr = Math.random() < 0.5 ? this.bids : this.asks, i = 1 + Math.floor(Math.random() * Math.max(1, arr.length - 1));
      if (arr[i]) { arr[i].s = clamp(arr[i].s + (Math.random() < 0.5 ? -100 : 100), 100, 900); this.sync(); }
    }
    if (moving || A.mid > 0 && A.mid < 1 || A.spread > 0 && A.spread < 1) this.dirty = true;
    if (b.bb != null && b.ba != null) {
      this.setStat('bid', usd(b.bb)); this.setStat('ask', usd(b.ba)); this.setStat('spread', (b.ba - b.bb) + '\u00a2'); this.setStat('mid', usd((b.bb + b.ba) / 2).replace(/0$/, '0'));
    }
    var btn = $('[data-act="buy"]', this.root); if (btn) btn.classList.toggle('pulse', !!this.pulse && !this.acted && this.mode === '2c');
  };
  BookScene.prototype.render = function () {
    if (!this.W) return;
    var b = this.best(), mid = b.bb != null && b.ba != null ? (this.ebb + this.eba) / 2 : null;
    this.svg.innerHTML = ladder(this, { book: this.view, center: 5000, annot: this.A, bb: b.bb != null ? this.ebb : null, ba: b.ba != null ? this.eba : null, mid: mid, top: 28 });
  };

  /* ---------- scene 3: the market maker ---------- */
  function MMScene() {
    Scene.call(this, 'mm');
    this.view = new BookView(); this.A = { mid: 1, spread: 1, tag: 0 }; this.flow = false; this.flowT = 0; this.nextGap = 1;
    this.resetAll();
  }
  MMScene.prototype = Object.create(Scene.prototype);
  MMScene.prototype.resetAll = function () {
    this.inv = 0; this.fills = 0; this.earned = 0; this.mmBid = 200; this.mmAsk = 200; this.timers = []; this.fx = [];
    this.sync(); this.stats();
  };
  MMScene.prototype.sync = function () {
    var ob = [[4998, 400], [4997, 600], [4996, 500], [4995, 800], [4994, 400], [4993, 700], [4992, 500]];
    var oa = [[5002, 300], [5003, 500], [5004, 700], [5005, 400], [5006, 600], [5007, 500], [5008, 800]];
    var bids = [[4999, 0, this.mmBid]].concat(ob.map(function (a) { return [a[0], a[1], 0]; }));
    var asks = [[5001, 0, this.mmAsk]].concat(oa.map(function (a) { return [a[0], a[1], 0]; }));
    this.view.set(bids, asks); this.dirty = true;
  };
  MMScene.prototype.stats = function () {
    this.setStat('fills', String(this.fills)); this.setStat('earned', '$' + this.earned.toFixed(2)); this.setStat('inv', sh(this.inv));
  };
  MMScene.prototype.onStep = function (step) {
    var btn = $('[data-act="auto"]', this.root);
    if (step === '3a') {
      this.setFlow(false);
      this.say('The market maker quotes both sides at once: <b style="color:#26346b">bid $49.99, ask $50.01</b>, 200 shares each.');
    } else {
      this.setFlow(!reduced);
      this.say('Buyers take the cheapest offer to sell, sellers take the highest bid. Each fill earns <b>1\u00a2 a share</b> against the mid-price, on either side.');
    }
  };
  MMScene.prototype.setFlow = function (on) {
    this.flow = on; var btn = $('[data-act="auto"]', this.root);
    if (btn) { btn.setAttribute('aria-pressed', String(on)); btn.textContent = on ? 'Pause the crowd' : 'Resume the crowd'; }
  };
  MMScene.prototype.act = function (a) {
    if (a === 'buyer') this.send(1);
    else if (a === 'seller') this.send(-1);
    else if (a === 'auto') this.setFlow(!this.flow);
    else if (a === 'reset') { this.resetAll(); this.say('Reset. Quotes are back at $49.99 / $50.01.'); }
  };
  MMScene.prototype.send = function (side) {
    var g = this.geo; if (!g) return;
    var self = this, p = side === 1 ? 5001 : 4999, y = g.yOf(p);
    this.addFx({ k: 'dot', x0: side === 1 ? this.W + 8 : -8, y0: y, x1: side === 1 ? g.cx1 + 8 : g.cx0 - 8, y1: y, col: side === 1 ? C.bid : C.ask, r: 5.5, dur: 0.7, cb: function () { self.execute(side); } });
  };
  MMScene.prototype.execute = function (side) {
    if (side === 1) {
      if (this.mmAsk < 100) return;
      this.mmAsk -= 100; this.inv -= 100; addFill(this, 'a', 5001, '+$1.00', C.mm);
      this.later(0.5, (function (s) { return function () { s.mmAsk = 200; s.sync(); }; })(this));
    } else {
      if (this.mmBid < 100) return;
      this.mmBid -= 100; this.inv += 100; addFill(this, 'b', 4999, '+$1.00', C.mm);
      this.later(0.5, (function (s) { return function () { s.mmBid = 200; s.sync(); }; })(this));
    }
    this.fills++; this.earned += 1; this.sync(); this.stats();
  };
  MMScene.prototype.update = function (dt) {
    this.baseUpdate(dt);
    var tag = this.step === '3a' ? 1 : 0.0;
    this.A.tag = approach(this.A.tag, tag, dt, 6);
    if (this.flow) {
      this.flowT += dt;
      if (this.flowT > this.nextGap) { this.flowT = 0; this.nextGap = 0.45 + -Math.log(1 - Math.random()) * 0.55; this.send(Math.random() < 0.5 ? 1 : -1); }
    }
    if (this.view.step(dt)) this.dirty = true;
    if (this.A.tag > 0 && this.A.tag < 1) this.dirty = true;
  };
  MMScene.prototype.render = function () {
    if (!this.W) return;
    var tags = [];
    if (this.A.tag > 0.02) tags = [{ side: 'b', p: 4999, len: this.view.d['b|4999|m'] || 0, text: 'market maker bids', a: this.A.tag }, { side: 'a', p: 5001, len: this.view.d['a|5001|m'] || 0, text: 'market maker asks', a: this.A.tag }];
    this.svg.innerHTML = ladder(this, { book: this.view, center: 5000, annot: this.A, bb: 4999, ba: 5001, mid: 5000, top: 28, tags: tags });
  };

  /* ---------- scene 4: inventory ---------- */
  function InvScene() {
    Scene.call(this, 'inv');
    this.view = new BookView(); this.A = { mid: 1, spread: 0 }; this.skewOn = false; this.cd = 5000; this.Fd = 5000; this.invD = 0; this.shD = 0;
    this.resetAll(true);
  }
  InvScene.prototype = Object.create(Scene.prototype);
  InvScene.prototype.resetAll = function (silent) {
    this.ran = false; this.pendingSkew = false; this.F = 5000; this.inv = 0; this.cash = 0; this.fills = 0; this.wave = 0; this.waveT = 0; this.flowOn = false; this.flowT = 0; this.timers = []; this.fx = []; this.waveDone = false; this.unwound = true;
    this.Fd = 5000; this.cd = 5000; this.invD = 0;
    this.sync();
    if (!silent) this.say('Reset. Press <b>Send a sell wave</b>.');
  };
  InvScene.prototype.shift = function () { return this.skewOn ? clamp(0.4 * this.inv / 100, -3.5, 3.5) : 0; };
  InvScene.prototype.quotes = function () {
    var base = Math.round(this.F - this.shift());
    return { bid: base - 1, ask: base + 1, canBid: this.inv < 800, canAsk: this.inv > -800 };
  };
  InvScene.prototype.sync = function () {
    var q = this.quotes(), sizes = [400, 600, 500, 800, 400, 700, 500, 600];
    var bids = [], asks = [], i;
    if (q.canBid) bids.push([q.bid, 0, 200]);
    if (q.canAsk) asks.push([q.ask, 0, 200]);
    for (i = 0; i < sizes.length; i++) { bids.push([q.bid - 1 - i, sizes[i], 0]); asks.push([q.ask + 1 + i, sizes[(i + 3) % 8], 0]); }
    this.view.set(bids, asks); this.dirty = true;
  };
  InvScene.prototype.onStep = function (step) {
    if (step === '4a') {
      if (!this.ran) { this.setSkew(false); this.resetAll(true); this.say('Press <b>Send a sell wave</b>. Skew is off: the market maker quotes the same prices whatever it holds.'); }
    }
    if (step === '4b') {
      if (!this.ran) {
        // the reader skipped the wave: play it for them, unskewed, then switch skew on
        this.setSkew(false); this.resetAll(true); this.pendingSkew = true; this.act('wave');
        this.say('Ten sellers in three seconds, skew still off\u2026');
      } else if (this.wave === 0) {
        this.setSkew(true);
        this.say('Skew is now <b>on</b>' + (Math.abs(this.inv) >= 100 ? ': with <b>' + sh(this.inv) + '</b> in the book, both quotes slide down and the shares drain out.' : '. Send a wave to see both quotes slide down.'));
      } else this.pendingSkew = true;
    }
  };
  InvScene.prototype.setSkew = function (on) { this.skewOn = on; var b = $('[data-act="skew"]', this.root); if (b) b.setAttribute('aria-pressed', String(on)); this.sync(); };
  InvScene.prototype.act = function (a, btn) {
    if (a === 'wave') { if (this.wave > 0) return; this.ran = true; this.wave = 10; this.waveT = 0.1; this.flowOn = true; this.waveDone = false; this.unwound = false; this.say('Ten sellers in three seconds\u2026'); }
    else if (a === 'skew') { this.setSkew(!this.skewOn); this.say(this.skewOn ? 'Skew <b>on</b>: quotes lean against whatever the market maker holds.' : 'Skew <b>off</b>: quotes stay put whatever it holds.'); }
    else if (a === 'slip') {
      this.F -= 5; this.sync();
      var d = this.inv * 5 / 100;
      if (Math.abs(this.inv) < 50) this.say('The price slipped 5\u00a2. The market maker holds almost nothing, so it costs <b>almost nothing</b>. Reset, switch skew off, and try the same thing.');
      else this.say('The price slipped 5\u00a2. Holding <b>' + sh(this.inv) + '</b> cost <b>' + money(-d) + '</b> in an instant. Exposure is what hurts.');
    }
    else if (a === 'reset') this.resetAll();
  };
  InvScene.prototype.exec = function (side, isWave) {
    var q = this.quotes(), g = this.geo, self = this;
    if (isWave) this.F -= 0.7;
    var tol = isWave ? 99 : -Math.log(1 - Math.random()) * 2.5, fill = false, price;
    if (side === -1) { fill = q.canBid && (this.F - q.bid <= tol); price = q.bid; }
    else { fill = q.canAsk && (q.ask - this.F <= tol); price = q.ask; }
    if (g) {
      var y = g.yOf(side === -1 ? q.bid : q.ask);
      this.addFx({ k: 'dot', x0: side === 1 ? this.W + 8 : -8, y0: y, x1: side === 1 ? g.cx1 + 8 : g.cx0 - 8, y1: y, col: side === 1 ? C.bid : C.ask, r: isWave ? 5 : 4, dur: isWave ? 0.4 : 0.55, hold: 0,
        cb: function () { if (fill) addFill(self, side === 1 ? 'a' : 'b', price, '', C.mm); } });
    }
    if (fill) {
      if (side === -1) { this.cash -= price * 100; this.inv += 100; } else { this.cash += price * 100; this.inv -= 100; }
      this.fills++; this.sync();
    }
  };
  InvScene.prototype.update = function (dt) {
    this.baseUpdate(dt);
    if (this.wave > 0) {
      this.waveT -= dt;
      if (this.waveT <= 0) { this.waveT = 0.3; this.wave--; this.exec(-1, true); if (this.wave === 0) { this.waveDone = true; } }
    } else if (this.waveDone && this.fx.length === 0) {
      this.waveDone = false;
      var pnl = (this.cash + this.inv * this.F) / 100;
      if (this.pendingSkew) { this.pendingSkew = false; this.setSkew(true); this.say('The wave is over: <b>' + sh(this.inv) + '</b>, valued at today\u2019s price <b>' + money(pnl) + '</b>. Skew switches <b>on</b> now. Watch both quotes slide down and the shares drain out.'); }
      else this.say('The wave is over. The market maker holds <b>' + sh(this.inv) + '</b> and the price is down. Valued at today\u2019s price: <b>' + money(pnl) + '</b>.' + (this.skewOn ? ' Watch inventory drain as the skewed quotes attract buyers.' : ' Nothing is pulling inventory back toward zero.'));
    }
    if (this.flowOn && this.wave === 0) {
      this.flowT += dt;
      if (this.flowT > 0.6) { this.flowT = 0; this.exec(Math.random() < 0.5 ? 1 : -1, false); }
    }
    if (!this.unwound && !this.wave && this.skewOn && this.waveT <= 0 && Math.abs(this.inv) <= 100 && this.fills > 4 && !this.waveDone) {
      this.unwound = true; this.say('Inventory is back near zero. Now press <b>Price slips 5\u00a2</b>: there is little left to lose.');
    }
    var q = this.quotes(), cTarget = this.F - this.shift();
    this.cd = approach(this.cd, cTarget, dt, 7); this.Fd = approach(this.Fd, this.F, dt, 9); this.invD = approach(this.invD, this.inv, dt, 9);
    var moving = this.view.step(dt);
    if (moving || this.cd !== cTarget || this.Fd !== this.F || this.invD !== this.inv) this.dirty = true;
    this.setStat('inv', sh(this.inv));
    var sf = -this.shift();
    this.setStat('shift', this.skewOn ? (sf === 0 ? '0\u00a2' : (sf < 0 ? '\u2212' : '+') + f1(Math.abs(sf)) + '\u00a2') : 'off');
    var pnl = (this.cash + this.inv * this.F) / 100;
    this.setStat('pnl', money(pnl));
    var el = this.stat.pnl; if (el) el.style.color = pnl < -0.005 ? C.ask : pnl > 0.005 ? C.bid : '';
    this.q = q;
  };
  InvScene.prototype.render = function () {
    if (!this.W) return;
    var W = this.W, q = this.q || this.quotes(), small = W < 520;
    var gx0 = 16, gx1 = W - 16, gz = (gx0 + gx1) / 2, scale = (gx1 - gx0) / 2 / 1000, gy = 22, gh = 12;
    var iv = this.invD, xv = gz + iv * scale, lim = 800 * scale;
    var s = '<text x="' + gx0 + '" y="12" font-size="10" letter-spacing="0.06em" fill="' + C.ink2 + '">INVENTORY <tspan fill="' + C.ask + '">\u00b7 dotted = risk limit (800)</tspan></text>' +
      '<text x="' + gx1 + '" y="12" text-anchor="end" font-size="10" fill="' + C.mm + '" font-weight="700">' + sh(this.inv) + (this.inv >= 800 ? ' \u00b7 LIMIT: bid pulled' : this.inv <= -800 ? ' \u00b7 LIMIT: ask pulled' : '') + '</text>' +
      '<rect x="' + gx0 + '" y="' + gy + '" width="' + (gx1 - gx0) + '" height="' + gh + '" rx="3" fill="' + C.line + '" opacity="0.7"/>' +
      '<rect x="' + Math.min(gz, xv) + '" y="' + gy + '" width="' + Math.abs(xv - gz) + '" height="' + gh + '" rx="3" fill="' + C.mm + '"/>' +
      '<line x1="' + gz + '" x2="' + gz + '" y1="' + (gy - 4) + '" y2="' + (gy + gh + 4) + '" stroke="' + C.ink + '" stroke-width="1.5"/>' +
      '<line x1="' + (gz + lim) + '" x2="' + (gz + lim) + '" y1="' + (gy - 3) + '" y2="' + (gy + gh + 3) + '" stroke="' + C.ask + '" stroke-dasharray="2 2"/>' +
      '<line x1="' + (gz - lim) + '" x2="' + (gz - lim) + '" y1="' + (gy - 3) + '" y2="' + (gy + gh + 3) + '" stroke="' + C.ask + '" stroke-dasharray="2 2"/>' +
      '<text x="' + (gx0 + 5) + '" y="' + (gy + gh - 2.5) + '" font-size="8.5" fill="' + C.muted + '">\u25c2 short</text>' +
      '<text x="' + (gx1 - 5) + '" y="' + (gy + gh - 2.5) + '" text-anchor="end" font-size="8.5" fill="' + C.muted + '">long \u25b8</text>';
    var sf = -this.shift();
    var tags = [];
    var l = this.view.d;
    tags.push({ side: 'b', p: q.bid, len: l['b|' + q.bid + '|m'] || 0, text: q.canBid ? 'MM bid' : 'bid pulled', a: 1 });
    tags.push({ side: 'a', p: q.ask, len: l['a|' + q.ask + '|m'] || 0, text: q.canAsk ? 'MM ask' : 'ask pulled', a: 1 });
    s += ladder(this, { book: this.view, center: this.cd, annot: this.A, bb: q.canBid ? q.bid : q.bid - 1, ba: q.canAsk ? q.ask : q.ask + 1, mid: this.cd, truth: this.Fd, top: small ? 52 : 62, tags: tags });
    this.svg.innerHTML = s;
  };

  /* ---------- scene 5: toxic flow ---------- */
  function ToxScene() {
    Scene.call(this, 'tox');
    this.view = new BookView(); this.A = { mid: 1, spread: 1 }; this.p = 10; this.J = 10; this.dir = 1; this.busy = false;
    this.V = 5000; this.Vd = 5000; this.Cq = 5000; this.Cd = 5000; this.gone = {}; this.loss = 0; this.stale = 0; this.banner = null; this.hDisp = 2;
    this.sync(); this.refresh();
  }
  ToxScene.prototype = Object.create(Scene.prototype);
  ToxScene.prototype.h = function () { return Math.max(1, Math.round(this.p * this.J / 100)); };
  ToxScene.prototype.sync = function () {
    var h = this.h(), c = this.Cq, bids = [], asks = [], i, so = [500, 700, 600, 900, 500, 800];
    for (i = 0; i < 5; i++) {
      if (!this.gone['b' + (c - h - i)]) bids.push([c - h - i, 0, 200]);
      if (!this.gone['a' + (c + h + i)]) asks.push([c + h + i, 0, 200]);
    }
    for (i = 0; i < so.length; i++) { bids.push([c - h - 5 - i, so[i], 0]); asks.push([c + h + 5 + i, so[(i + 2) % 6], 0]); }
    this.view.set(bids, asks); this.dirty = true;
  };
  ToxScene.prototype.refresh = function () {
    var h = this.h();
    this.setStat('be', 'h = ' + f1(this.p * this.J / 100) + '\u00a2');
    this.setStat('pOut', this.p + '%'); this.setStat('JOut', this.J + '\u00a2');
  };
  ToxScene.prototype.onStep = function (step) {
    var b = $('[data-act="news"]', this.root); if (b) b.classList.toggle('pulse', step === '5a' && !this.used);
    if (!this.used) this.say(step === '5a' ? 'Quotes sit at <b>$49.99 / $50.01</b>, five levels deep. The true value is <b style="color:#7d5605">$50.00</b>. Press <b>Break the news</b>.' : 'Drag the sliders. The market maker\u2019s break-even half-spread is <b>h = p \u00d7 J</b>.');
  };
  ToxScene.prototype.onInput = function (el) {
    if (this.busy) return;
    if (el.dataset.k === 'p') this.p = +el.value; if (el.dataset.k === 'J') this.J = +el.value;
    this.gone = {}; this.sync(); this.refresh();
    var h = this.h(), exact = this.p * this.J / 100;
    this.say('If <b>' + this.p + '%</b> of orders are informed and news moves the price <b>' + this.J + '\u00a2</b>, break-even half-spread is <b>h = p \u00d7 J = ' + f1(exact) + '\u00a2</b>, so the spread is <b>' + f1(2 * exact) + '\u00a2</b>' + (exact < 1 ? ' (the smallest price step, 1\u00a2, is the floor, so the quote stays at ' + (2 * h) + '\u00a2)' : '') + '.');
  };
  ToxScene.prototype.act = function (a) {
    if (a === 'reset') { this.reset(); return; }
    if (a === 'news') this.news();
  };
  ToxScene.prototype.reset = function () {
    this.V = 5000; this.Cq = 5000; this.dir = 1; this.gone = {}; this.loss = 0; this.busy = false; this.stale = 0; this.banner = null; this.used = false; this.timers = []; this.fx = [];
    this.Vd = 5000; this.Cd = 5000;
    this.sync(); this.setLock(false); this.say('Reset. True value and quotes agree at $50.00.');
  };
  ToxScene.prototype.setLock = function (on) { $$('input[type=range]', this.root).forEach(function (i) { i.disabled = on; }); $$('[data-act="news"]', this.root).forEach(function (b) { b.disabled = on; }); };
  ToxScene.prototype.news = function () {
    if (this.busy) return;
    this.busy = true; this.used = true; this.setLock(true);
    var b = $('[data-act="news"]', this.root); if (b) b.classList.remove('pulse');
    var self = this, dir = this.dir, h = this.h(), J = this.J, newV = this.Cq + dir * J;
    this.loss = 0; this.stale = 1.4; this.staleMax = 1.4;
    this.banner = { text: dir > 0 ? 'BREAKING: company wins major contract' : 'BREAKING: key customer cancels order', age: 0 };
    this.V = newV;
    this.say('<b>' + (dir > 0 ? 'Good' : 'Bad') + ' news.</b> True value jumps to <b>' + usd(newV) + '</b>. The market maker\u2019s quotes haven\u2019t caught up yet\u2026');
    var g = this.geo;
    this.later(0.55, function () {
      var levels = [], i;
      for (i = 0; i < 5; i++) {
        var pr = dir > 0 ? self.Cq + h + i : self.Cq - h - i;
        if (dir > 0 ? pr < newV : pr > newV) levels.push(pr);
      }
      var gg = self.geo;
      if (gg) {
        var y0 = gg.yOf(levels.length ? levels[0] : self.Cq + dir * h);
        self.addFx({ k: 'dot', x0: dir > 0 ? self.W + 10 : -10, y0: y0, x1: dir > 0 ? gg.cx1 + 8 : gg.cx0 - 8, y1: y0, col: C.ink, r: 8, dur: 0.35, label: '\u26a1 INFORMED ' + (dir > 0 ? 'BUYER' : 'SELLER'), anchor: dir > 0 ? 'end' : 'start' });
      }
      levels.forEach(function (pr, i) {
        self.later(0.38 + i * 0.14, function () {
          var l = Math.abs(newV - pr) * 2; self.loss += l;
          self.gone[(dir > 0 ? 'a' : 'b') + pr] = true; self.sync();
          addFill(self, dir > 0 ? 'a' : 'b', pr, '\u2212$' + l.toFixed(0), C.ask, true);
        });
      });
      self.later(0.38 + levels.length * 0.14 + 0.1, function () {
        if (!levels.length) self.say('<b>Nothing to grab.</b> The news (' + J + '\u00a2) was smaller than the half-spread (' + h + '\u00a2), so no stale quote was worth taking. A wider spread is protection.');
        else {
          var per = h, n = Math.round(self.loss / per);
          self.say('<b>' + money(-self.loss).replace('\u2212$', '\u2212$') + ' in about a second.</b> ' + levels.length + ' stale quotes sold below true value. Each ordinary fill earns ' + h + '\u00a2 \u00d7 100 shares = $' + h + ', so it takes about <b>' + n + ' fills</b> to earn that back.');
        }
      });
    });
    this.later(1.45, function () {
      self.Cq = newV; self.gone = {}; self.dir = -self.dir; self.sync();
      self.later(0.9, function () { self.busy = false; self.setLock(false); });
    });
  };
  ToxScene.prototype.update = function (dt) {
    this.baseUpdate(dt);
    this.Vd = approach(this.Vd, this.V, dt, 22); this.Cd = approach(this.Cd, this.Cq, dt, 6);
    var moving = this.view.step(dt);
    if (this.stale > 0) { this.stale = Math.max(0, this.stale - dt); this.dirty = true; }
    if (this.banner) { this.banner.age += dt; this.dirty = true; if (this.banner.age > 2.6) this.banner = null; }
    if (moving || this.Vd !== this.V || this.Cd !== this.Cq) this.dirty = true;
    var h = this.h(), c = this.Cq;
    this.setStat('truth', usd(Math.round(this.Vd * 10) / 10));
    this.setStat('quotes', ((c - h) / 100).toFixed(2) + '\u00b7' + ((c + h) / 100).toFixed(2));
    this.setStat('loss', '$' + this.loss.toFixed(0));
    this.refresh();
  };
  ToxScene.prototype.render = function () {
    if (!this.W) return;
    var h = this.h(), c = this.Cq, s = '', W = this.W, small = W < 520;
    s += ladder(this, { book: this.view, center: this.Cd, annot: this.A, bb: c - h, ba: c + h, mid: c, truth: this.Vd, top: 34 });
    if (this.stale > 0) {
      var w = Math.min(190, W * 0.45), x = W / 2 - w / 2;
      s += '<g><rect x="' + x + '" y="3" width="' + w + '" height="4" rx="2" fill="' + C.line + '"/><rect x="' + x + '" y="3" width="' + (w * this.stale / this.staleMax) + '" height="4" rx="2" fill="' + C.gold + '"/><text x="' + W / 2 + '" y="21" text-anchor="middle" font-size="10" fill="' + C.gold + '" font-weight="700">QUOTES ARE STALE \u00b7 updating in ' + this.stale.toFixed(1) + ' s</text></g>';
    }
    if (this.banner) {
      var a = this.banner.age, op = a < 0.2 ? a / 0.2 : a > 2.2 ? Math.max(0, (2.6 - a) / 0.4) : 1, bw = Math.min(W - 24, 330), by = this.H * 0.4;
      s += '<g opacity="' + op + '"><rect x="' + (W / 2 - bw / 2) + '" y="' + by + '" width="' + bw + '" height="34" rx="4" fill="' + C.ink + '"/><text x="' + (W / 2) + '" y="' + (by + 21) + '" text-anchor="middle" font-size="' + (small ? 10.5 : 12) + '" fill="#fff" letter-spacing="0.04em" font-weight="700">' + this.banner.text + '</text></g>';
    }
    this.svg.innerHTML = s;
  };

  /* ---------- sandbox ---------- */
  function Sandbox() {
    var self = this;
    this.canvas = $('#sbCanvas'); this.svg = $('#sbSvg');
    this.spreadIn = $('#spreadIn'); this.skewIn = $('#skewIn'); this.form = $('#sbForm');
    this.runBtn = $('#runBtn'); this.skipBtn = $('#skipBtn'); this.seedBtn = $('#seedBtn');
    this.resultEl = $('#result'); this.histEl = $('#history'); this.histList = $('#historyList');
    this.regime = 'normal'; this.seeds = { normal: 1, volatile: 4 }; this.runs = { normal: 0, volatile: 0 };
    this.res = null; this.stream = null; this.idx = -1; this.running = false; this.last = { normal: null, volatile: null }; this.W = 0; this.H = 0; this.history = [];
    this.visible = false; this.allRuns = []; this.won = false;
    $$('input[name=regime]').forEach(function (r) { r.addEventListener('change', function () { if (r.checked) self.setRegime(r.value); }); });
    this.spreadIn.addEventListener('input', function () { self.reset(); });
    this.skewIn.addEventListener('input', function () { self.reset(); });
    this.runBtn.addEventListener('click', function () { self.run(); });
    this.skipBtn.addEventListener('click', function () { if (self.running) self.finish(); });
    this.seedBtn.addEventListener('click', function () { self.seeds[self.regime]++; self.last[self.regime] = null; self.runs[self.regime] = 0; self.allRuns = self.allRuns.filter(function (r) { return r.regime !== self.regime; }); self.reset(); self.challenge(); });
    if ('ResizeObserver' in window) new ResizeObserver(function () { self.resize(); }).observe(this.canvas);
    this.setRegime('normal'); this.challenge();
  }
  Sandbox.prototype.params = function () { return { spread: +this.spreadIn.value, skew: +this.skewIn.value }; };
  Sandbox.prototype.resize = function () {
    var r = this.canvas.getBoundingClientRect(), W = Math.round(r.width), H = Math.round(r.height);
    if (W < 20 || H < 20 || (W === this.W && H === this.H)) return;
    this.W = W; this.H = H; this.svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); this.draw();
  };
  Sandbox.prototype.setRegime = function (r) {
    this.regime = r;
    $('#regimeNote').textContent = r === 'normal'
      ? 'A quiet day. About seven ordinary orders a second; the true value drifts gently; no one has a secret.'
      : 'A news-storm day. The price moves about 2.5\u00d7 faster, and three headlines each shift true value by 9\u201316\u00a2 in an instant. Informed traders are watching.';
    this.reset();
  };
  Sandbox.prototype.reset = function () {
    if (this.running) return;
    this.res = null; this.idx = -1; this.resultEl.hidden = true; this.resultEl.innerHTML = '';
    var p = this.params(), h = p.spread / 2;
    $('#spreadOut').textContent = p.spread + '\u00a2';
    $('#skewOut').textContent = fmtSkew(p.skew) + '\u00a2';
    $('#spreadNote').textContent = 'You quote ' + usd(5000 - h) + ' bid / ' + usd(5000 + h) + ' ask. Each round trip earns ' + p.spread + '\u00a2 a share.';
    $('#skewNote').textContent = p.skew === 0 ? 'Quotes stay centered, whatever you hold.' : 'Holding 500 shares long shifts both quotes down ' + f1(p.skew * 5) + '\u00a2.';
    this.stats(null); this.draw();
  };
  Sandbox.prototype.setDisabled = function (on) {
    var self = this;
    [this.spreadIn, this.skewIn, this.runBtn, this.seedBtn].forEach(function (e) { e.disabled = on; });
    $$('input[name=regime]').forEach(function (r) { r.disabled = on; });
    this.skipBtn.disabled = !on;
    if (!on) updateFill();
    this.runBtn.textContent = on ? 'Running\u2026' : (this.history.length ? '\u25b6 Run again' : '\u25b6 Run 15 seconds');
  };
  Sandbox.prototype.run = function () {
    if (this.running) return;
    this.stream = Sim.makeStream(this.regime, this.seeds[this.regime]);
    this.res = Sim.simulate(this.stream, this.params());
    this.resultEl.hidden = true; this.resultEl.innerHTML = '';
    this.running = true; this.t0 = performance.now(); this.idx = -1; this.setDisabled(true);
    if (window.innerWidth <= 900) {
      var vt = $('.sb-view').getBoundingClientRect().top + window.scrollY - $('#nav').offsetHeight - 6;
      window.scrollTo({ top: vt, behavior: reduced ? 'auto' : 'smooth' });
    }
    if (reduced) this.finish();
  };
  Sandbox.prototype.update = function (now) {
    if (!this.running) return;
    var f = (now - this.t0) / (Sim.DT * 1000), i = Math.min(Sim.STEPS - 1, Math.floor(f));
    this.frac = i >= Sim.STEPS - 1 ? 0 : f - i;
    if (i !== this.idx) { this.idx = i; this.stats(i); }
    this.draw();
    if (i >= Sim.STEPS - 1) this.finish();
  };
  Sandbox.prototype.stats = function (i) {
    var res = this.res, pnlEl = $('#sbPnl');
    if (!res || i == null || i < 0) {
      $('#sbClock').textContent = '0.0 / 15 s'; pnlEl.textContent = '$0.00'; pnlEl.style.color = ''; $('#sbFills').textContent = '0'; $('#sbInv').textContent = '0 sh';
      $('#sbMeter').style.clipPath = 'inset(0 50% 0 50%)'; return;
    }
    var s = res.series[i];
    $('#sbClock').textContent = ((i + 1) * Sim.DT).toFixed(1) + ' / 15 s';
    pnlEl.textContent = money(s.pnl); pnlEl.style.color = s.pnl < -0.005 ? C.ask : s.pnl > 0.005 ? C.bid : '';
    var ninf = 0; res.fills.forEach(function (f) { if (f.t <= i && f.informed) ninf++; });
    $('#sbFills').textContent = s.nFill + (ninf ? ' (' + ninf + ' sold to insiders)' : '');
    $('#sbInv').textContent = sh(s.inv);
    var w = Math.abs(s.inv) / 1000 * 50;
    $('#sbMeter').style.clipPath = s.inv >= 0 ? 'inset(0 ' + (50 - w) + '% 0 50%)' : 'inset(0 50% 0 ' + (50 - w) + '%)';
  };
  Sandbox.prototype.finish = function () {
    this.running = false; this.idx = Sim.STEPS - 1; this.frac = 0; this.draw(); this.stats(this.idx);
    this.last[this.regime] = this.res; this.runs[this.regime]++;
    var p = this.params(), t = this.res.totals;
    this.history.unshift({ regime: this.regime, spread: p.spread, skew: p.skew, pnl: t.pnl });
    this.allRuns.push({ regime: this.regime, spread: p.spread, skew: p.skew, pnl: t.pnl });
    this.history = this.history.slice(0, 6);
    this.histList.innerHTML = this.history.map(function (h) {
      return '<li><span>' + (h.regime === 'normal' ? 'Normal' : 'Volatile') + ' \u00b7 ' + h.spread + '\u00a2 \u00b7 skew ' + fmtSkew(h.skew) + '</span><b class="' + (h.pnl >= 0 ? 'pos' : 'neg') + '">' + money(h.pnl) + '</b></li>';
    }).join('');
    this.histEl.hidden = false;
    this.setDisabled(false);
    this.showResult();
    this.challenge();
  };
  Sandbox.prototype.showResult = function () {
    var self = this, t = this.res.totals, best = Sim.best(this.stream), p = this.params();
    var verdict;
    if (t.nInf > 0 && -t.edgeInf > 0.5 * t.edgeUn && -t.edgeInf > 8) verdict = 'Informed traders took <b>' + money(t.edgeInf).replace('+', '') + '</b> from you across ' + t.nInf + ' fills, more than half of what ordinary customers paid you. A wider spread makes stale quotes less tempting.';
    else if (Math.abs(t.drift) > 0.4 * Math.max(t.edgeUn, 10) && Math.abs(t.drift) > 10) verdict = 'Price moves on the shares you were holding changed your P&amp;L by <b>' + money(t.drift) + '</b>. That is luck, not skill. More skew pulls inventory back toward zero and shrinks the swing.';
    else if (p.spread > best.spread + 6) verdict = 'Your quotes were safe but expensive: customers walked past a wide spread and you made fewer trades. Tighten and see.';
    else if (p.spread + 3 < best.spread) verdict = 'You were quick to trade but cheap. Each fill paid little, and the quick price moves cost more than that. Widen and see.';
    else verdict = 'Well balanced for this stream. Now switch the regime and see which dial breaks first.';
    var pos = t.pnl >= 0;
    this.resultEl.innerHTML =
      '<div class="big ' + (pos ? 'pos' : 'neg') + '">' + money(t.pnl) + '<small>after 15 seconds, ' + t.nFill + ' fills</small></div>' +
      '<div class="rows">' +
      '<div class="row"><span>Earned from ordinary customers</span><span>' + money(t.edgeUn) + '</span></div>' +
      '<div class="row"><span>Lost to traders who already knew (' + t.nInf + ' fills)</span><span>' + money(t.edgeInf) + '</span></div>' +
      '<div class="row"><span>Price moves on shares you held</span><span>' + money(t.drift) + '</span></div></div>' +
      '<p class="verdict">' + verdict + '</p>' +
      (this.runs[this.regime] >= 2
        ? '<p class="best"><span>In hindsight, the best dials for this exact stream were <b style="color:#1d1b17">' + best.spread + '\u00a2 spread, skew ' + fmtSkew(best.skew) + '</b>, worth <b style="color:#1d1b17">' + money(best.pnl) + '</b>. Can you work out why?</span></p>'
        : '<p class="best"><span>Change a dial and run again. After a second run on this stream, the hindsight-best dials unlock.</span></p>');
    this.resultEl.hidden = false;
  };

  Sandbox.prototype.challenge = function () {
    var el = $('#challenge'); if (!el) return;
    var N = 100, V = 0, okN = null, okV = null, both = null, self = this;
    this.allRuns.forEach(function (r) {
      if (r.regime === 'normal' && r.pnl > N) okN = okN || r;
      if (r.regime === 'volatile' && r.pnl > V) okV = okV || r;
    });
    this.allRuns.forEach(function (a) { self.allRuns.forEach(function (b) { if (a.regime === 'normal' && b.regime === 'volatile' && a.pnl > N && b.pnl > V && a.spread === b.spread && a.skew === b.skew) both = both || a; }); });
    var h = '<span class="g' + (okN ? ' ok' : '') + '">' + (okN ? '\u2713' : '\u25cb') + ' Normal day above $100</span><span class="g' + (okV ? ' ok' : '') + '">' + (okV ? '\u2713' : '\u25cb') + ' Volatile day above $0</span>';
    if (both) h += '<span class="win">You did it with one pair of dials: <b>' + both.spread + '\u00a2 spread, skew ' + fmtSkew(both.skew) + '</b>. Notice the spread is wider than you needed on the quiet day. The volatile day made news bigger, so the break-even half-spread <i>h</i> = <i>p</i> \u00d7 <i>J</i> from Chapter 5 grew with it.</span>';
    else if (okN && !okV) h += '<span class="win">Your normal-day dials lose on the volatile day. Switch regimes and try the same ones.</span>';
    el.innerHTML = h;
  };

  Sandbox.prototype.draw = function () {
    var W = this.W, H = this.H; if (!W) return;
    var res = this.res, i = this.idx, small = W < 520;
    var padL = small ? 40 : 50, padR = 12, padT = 30, axisH = 22, gap = 36;
    var hp = Math.round((H - padT - axisH - gap) * 0.6), hq = H - padT - axisH - gap - hp;
    var yq0 = padT + hp + gap; // top of pnl panel
    var x = function (t) { return padL + (t / (Sim.STEPS - 1)) * (W - padL - padR); };
    var p = this.params(), h = p.spread / 2, s = '';
    var lo, hi, plo, phi, ser, upto;
    if (res) {
      lo = Infinity; hi = -Infinity;
      res.series.forEach(function (r) { lo = Math.min(lo, r.V, r.bid == null ? Infinity : r.bid, r.ask == null ? Infinity : r.ask); hi = Math.max(hi, r.V, r.bid == null ? -Infinity : r.bid, r.ask == null ? -Infinity : r.ask); });
      var padP = Math.max(1.5, (hi - lo) * 0.08); lo -= padP; hi += padP;
      if (hi - lo < 12) { var mid = (hi + lo) / 2; lo = mid - 6; hi = mid + 6; }
      plo = 0; phi = 0; res.series.forEach(function (r) { plo = Math.min(plo, r.pnl); phi = Math.max(phi, r.pnl); });
      var prev = this.last[this.regime]; if (prev && prev !== res) prev.series.forEach(function (r) { plo = Math.min(plo, r.pnl); phi = Math.max(phi, r.pnl); });
      var pp = Math.max(8, (phi - plo) * 0.1); plo -= pp; phi += pp;
      upto = i;
    } else {
      var span = Math.max(12, h + 5); lo = 5000 - span; hi = 5000 + span; plo = -40; phi = 120; upto = -1;
      var pv = this.last[this.regime];
      if (pv) { plo = 0; phi = 0; pv.series.forEach(function (r) { plo = Math.min(plo, r.pnl); phi = Math.max(phi, r.pnl); }); var pp2 = Math.max(8, (phi - plo) * 0.1); plo -= pp2; phi += pp2; }
    }
    var yp = function (v) { return padT + (1 - (v - lo) / (hi - lo)) * hp; };
    var yd = function (v) { return yq0 + (1 - (v - plo) / (phi - plo)) * hq; };
    // grid: price
    var stepP = [1, 2, 5, 10, 20].filter(function (v) { return (hi - lo) / v <= 5; })[0] || 20;
    for (var v = Math.ceil(lo / stepP) * stepP; v <= hi; v += stepP) {
      s += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + yp(v) + '" y2="' + yp(v) + '" stroke="' + C.line + '" stroke-opacity="0.8"/><text x="' + (padL - 6) + '" y="' + (yp(v) + 3.5) + '" text-anchor="end" font-size="10" fill="' + C.muted + '">' + (v / 100).toFixed(2) + '</text>';
    }
    // pnl grid
    var z = yd(0);
    s += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + z + '" y2="' + z + '" stroke="' + C.ink + '" stroke-dasharray="3 3" stroke-opacity="0.6"/><text x="' + (padL - 6) + '" y="' + (z + 3.5) + '" text-anchor="end" font-size="10" fill="' + C.ink + '">$0</text>';
    [phi, plo].forEach(function (v, k) { var vv = k === 0 ? Math.floor(phi / 10) * 10 : Math.ceil(plo / 10) * 10; if (Math.abs(yd(vv) - z) > 14) s += '<text x="' + (padL - 6) + '" y="' + (yd(vv) + 3.5) + '" text-anchor="end" font-size="10" fill="' + C.muted + '">' + (vv < 0 ? '\u2212' : '') + '$' + Math.abs(vv) + '</text><line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + yd(vv) + '" y2="' + yd(vv) + '" stroke="' + C.line + '" stroke-opacity="0.8"/>'; });
    s += '<text x="' + padL + '" y="' + (padT - 12) + '" font-size="10" letter-spacing="0.08em" fill="' + C.ink2 + '">TRUE VALUE &amp; YOUR QUOTES</text>';
    s += '<text x="' + padL + '" y="' + (yq0 - 12) + '" font-size="10" letter-spacing="0.08em" fill="' + C.ink2 + '">PROFIT &amp; LOSS ($)</text>';
    // time axis
    var ay = H - axisH + 3;
    s += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + (yq0 + hq) + '" y2="' + (yq0 + hq) + '" stroke="' + C.ink + '"/>';
    [0, 5, 10, 15].forEach(function (sec) { var xx = x(sec * 10 - (sec === 15 ? 1 : 0)); s += '<text x="' + xx + '" y="' + (ay + 12) + '" text-anchor="' + (sec === 0 ? 'start' : sec === 15 ? 'end' : 'middle') + '" font-size="10" fill="' + C.muted + '">' + sec + 's</text>'; });

    if (!res) {
      // preview: your band around a flat true value
      s += '<rect x="' + padL + '" y="' + yp(5000 + h) + '" width="' + (W - padL - padR) + '" height="' + (yp(5000 - h) - yp(5000 + h)) + '" fill="' + C.mm + '" opacity="0.12"/>' +
        '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + yp(5000 + h) + '" y2="' + yp(5000 + h) + '" stroke="' + C.mm + '" stroke-width="1.5"/>' +
        '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + yp(5000 - h) + '" y2="' + yp(5000 - h) + '" stroke="' + C.mm + '" stroke-width="1.5"/>' +
        '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + yp(5000) + '" y2="' + yp(5000) + '" stroke="' + C.ink + '" stroke-dasharray="2 3"/>' +
        '<text x="' + (padL + 8) + '" y="' + (yp(5000 + h) - 6) + '" font-size="11" fill="' + C.mm + '" font-weight="700">your ask ' + usd(5000 + h) + '</text>' +
        '<text x="' + (padL + 8) + '" y="' + (yp(5000 - h) + 15) + '" font-size="11" fill="' + C.mm + '" font-weight="700">your bid ' + usd(5000 - h) + '</text>' +
        '<text x="' + (W - padR - 8) + '" y="' + (yp(5000) - 5) + '" text-anchor="end" font-size="10.5" fill="' + C.ink + '">true value</text>' +
        '<text x="' + (W / 2) + '" y="' + (yq0 + hq / 2 + 4) + '" text-anchor="middle" font-size="13" font-style="italic" class="svg-serif" fill="' + C.muted + '">Set your dials, then press Run.</text>';
      var pv2 = this.last[this.regime];
      if (pv2) s += pathLine(pv2.series, 'pnl', x, yd, pv2.series.length - 1, C.muted, 1.4, '4 3');
      this.svg.innerHTML = s; return;
    }
    var series = res.series, stream = this.stream, fr = this.running ? (this.frac || 0) : 0;
    // points drawn so far, plus one interpolated point so the line grows smoothly between 10 Hz ticks
    var pts = [];
    for (var k = 0; k <= upto; k++) pts.push({ t: k, V: series[k].V, bid: series[k].bid, ask: series[k].ask, pnl: series[k].pnl });
    if (fr > 0 && upto < Sim.STEPS - 1) {
      var A0 = series[upto], A1 = series[upto + 1], L = function (a, b) { return a == null || b == null ? (b == null ? a : b) : a + (b - a) * fr; };
      pts.push({ t: upto + fr, V: L(A0.V, A1.V), bid: L(A0.bid, A1.bid), ask: L(A0.ask, A1.ask), pnl: A0.pnl + (A1.pnl - A0.pnl) * fr });
    }
    var last = pts[pts.length - 1], t;
    // news markers
    stream.steps.forEach(function (st, tt) {
      if (st.jump && tt <= upto) s += '<line x1="' + x(tt) + '" x2="' + x(tt) + '" y1="' + padT + '" y2="' + (yq0 + hq) + '" stroke="' + C.gold + '" stroke-dasharray="3 3" stroke-width="1.4"/><text x="' + (x(tt) + 4) + '" y="' + (padT + 11) + '" font-size="10.5" fill="' + C.goldDark + '" font-weight="700">NEWS ' + (st.jump > 0 ? '\u25b2' : '\u25bc') + '</text>';
    });
    if (pts.length) {
      var asks = '', bidsArr = [], bpath = '', lastA = null, lastB = null;
      pts.forEach(function (r, n) {
        lastA = r.ask != null ? r.ask : lastA; lastB = r.bid != null ? r.bid : lastB;
        asks += (n ? 'L' : 'M') + x(r.t) + ',' + yp(lastA); bidsArr.push('L' + x(r.t) + ',' + yp(lastB)); bpath += (n ? 'L' : 'M') + x(r.t) + ',' + yp(lastB);
      });
      s += '<path d="' + asks + bidsArr.reverse().join('') + 'Z" fill="' + C.mm + '" opacity="0.14"/>';
      s += '<path d="' + asks + '" fill="none" stroke="' + C.mm + '" stroke-width="1.2" opacity="0.8"/><path d="' + bpath + '" fill="none" stroke="' + C.mm + '" stroke-width="1.2" opacity="0.8"/>';
      var vp = ''; pts.forEach(function (r, n) { vp += (n ? 'L' : 'M') + x(r.t) + ',' + yp(r.V); });
      s += '<path d="' + vp + '" fill="none" stroke="' + C.ink + '" stroke-width="2" stroke-linejoin="round"/>';
      var shownLabel = false;
      res.fills.forEach(function (f) {
        if (f.t > upto) return;
        var cx = x(f.t), cy = yp(f.price);
        if (f.informed) {
          s += '<circle cx="' + cx + '" cy="' + cy + '" r="8" fill="none" stroke="' + C.ask + '" stroke-width="1.5"/><path d="M' + (cx - 4) + ',' + (cy - 4) + ' L' + (cx + 4) + ',' + (cy + 4) + ' M' + (cx + 4) + ',' + (cy - 4) + ' L' + (cx - 4) + ',' + (cy + 4) + '" stroke="' + C.ink + '" stroke-width="2"/>';
          if (!shownLabel) { shownLabel = true; s += '<text x="' + (cx + 11) + '" y="' + (cy + (f.side === -1 ? 14 : -10)) + '" font-size="10.5" fill="' + C.ask + '" font-weight="700">someone knew</text>'; }
        } else s += '<circle cx="' + cx + '" cy="' + cy + '" r="2.8" fill="' + (f.side === 1 ? C.bid : C.ask) + '" opacity="0.9"/>';
      });
      var prev2 = this.last[this.regime]; if (prev2 && prev2 !== res) s += pathLine(prev2.series, 'pnl', x, yd, prev2.series.length - 1, C.muted, 1.4, '4 3') + '<text x="' + (W - padR - 4) + '" y="' + (yd(prev2.series[prev2.series.length - 1].pnl) - 6) + '" text-anchor="end" font-size="10" fill="' + C.muted + '">previous run</text>';
      var area = 'M' + x(0) + ',' + z, line = '';
      pts.forEach(function (r, n) { area += 'L' + x(r.t) + ',' + yd(r.pnl); line += (n ? 'L' : 'M') + x(r.t) + ',' + yd(r.pnl); });
      area += 'L' + x(last.t) + ',' + z + 'Z';
      var cur = last.pnl, col = cur >= 0 ? C.bid : C.ask;
      s += '<path d="' + area + '" fill="' + col + '" opacity="0.14"/><path d="' + line + '" fill="none" stroke="' + col + '" stroke-width="2.2" stroke-linejoin="round"/>';
      s += '<circle cx="' + x(last.t) + '" cy="' + yd(cur) + '" r="4" fill="' + col + '"/>';
      s += '<line x1="' + x(last.t) + '" x2="' + x(last.t) + '" y1="' + padT + '" y2="' + (yq0 + hq) + '" stroke="' + C.ink + '" stroke-opacity="0.35"/>';
    }
    this.svg.innerHTML = s;
  };
  function pathLine(series, key, x, y, upto, col, w, dash) {
    var d = ''; for (var t = 0; t <= upto; t++) d += (t ? 'L' : 'M') + x(t) + ',' + y(series[t][key]);
    return '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + w + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>';
  }

  /* ---------- hero art ---------- */
  function heroArt(svg, withMM) {
    var s = '', rows = 17, rh = 24, top = 16, cx0 = 232, cx1 = 288;
    var asks = [[0, 60], [1, 96], [2, 74], [3, 130], [4, 108], [5, 160], [6, 190]];
    var bids = [[10, 190], [11, 150], [12, 172], [13, 118], [14, 96], [15, 70], [16, 52]];
    if (!withMM) s += '<rect x="0" y="' + (top + 7 * rh) + '" width="520" height="' + (3 * rh) + '" fill="#ebe4d4"/>';
    for (var i = 0; i < rows; i++) {
      var y = top + i * rh, p = 50.08 - i * 0.01;
      s += '<line x1="0" x2="520" y1="' + (y + rh) + '" y2="' + (y + rh) + '" stroke="#d8cfbc" stroke-opacity="0.6"/>';
      s += '<text x="260" y="' + (y + 16) + '" text-anchor="middle" font-size="11.5" fill="#6a6457" font-family="ui-monospace,Menlo,monospace">' + p.toFixed(2) + '</text>';
    }
    asks.forEach(function (a, k) { s += '<rect class="h-bar r" style="animation-delay:' + (-k * 0.7) + 's" x="' + cx1 + '" y="' + (top + a[0] * rh + 3) + '" width="' + a[1] + '" height="' + (rh - 6) + '" rx="2" fill="#e0673f" opacity="0.92"/>'; });
    bids.forEach(function (a, k) { s += '<rect class="h-bar l" style="animation-delay:' + (-k * 0.9) + 's" x="' + (cx0 - a[1]) + '" y="' + (top + a[0] * rh + 3) + '" width="' + a[1] + '" height="' + (rh - 6) + '" rx="2" fill="#2f9c88" opacity="0.92"/>'; });
    if (withMM) {
      s += '<rect class="h-bar l" x="' + (cx0 - 64) + '" y="' + (top + 9 * rh + 3) + '" width="64" height="' + (rh - 6) + '" rx="2" fill="#26346b"/>' +
        '<rect class="h-bar r" x="' + cx1 + '" y="' + (top + 7 * rh + 3) + '" width="64" height="' + (rh - 6) + '" rx="2" fill="#26346b"/>' +
        '<text x="' + (cx0 - 72) + '" y="' + (top + 9 * rh + 17) + '" text-anchor="end" font-size="12" fill="#26346b" font-weight="700" font-family="ui-monospace,Menlo,monospace">market maker bids</text>' +
        '<text x="' + (cx1 + 72) + '" y="' + (top + 7 * rh + 17) + '" font-size="12" fill="#26346b" font-weight="700" font-family="ui-monospace,Menlo,monospace">market maker asks</text>';
    }
    if (!withMM) s += '<text class="h-q" x="110" y="' + (top + 8.5 * rh + 26) + '" text-anchor="middle" font-size="78" font-family="Georgia,serif" font-weight="700" fill="#a87408">?</text>';
    if (!withMM) s += '<path d="M440,' + (top + 7 * rh + 2) + ' L448,' + (top + 7 * rh + 2) + ' L448,' + (top + 10 * rh - 2) + ' L440,' + (top + 10 * rh - 2) + '" fill="none" stroke="#1d1b17" stroke-width="2"/><text x="454" y="' + (top + 8.5 * rh + 6) + '" font-size="15" fill="#1d1b17" font-family="Georgia,serif" font-weight="700">4\u00a2</text>';
    else s += '<line x1="0" x2="' + cx0 + '" y1="' + (top + 8.5 * rh) + '" y2="' + (top + 8.5 * rh) + '" stroke="#1d1b17" stroke-dasharray="4 3"/><line x1="' + cx1 + '" x2="520" y1="' + (top + 8.5 * rh) + '" y2="' + (top + 8.5 * rh) + '" stroke="#1d1b17" stroke-dasharray="4 3"/>';
    svg.innerHTML = s;
  }

  /* ---------- orchestration ---------- */
  var scenes = {}, current = null, activeStepEl = null, stageVisible = false, sandbox = null;
  var stage = $('#stage'), stageChip = $('#stageChip'), stageStep = $('#stageStep');
  var stepEls = $$('.step'), navBtns = $$('#chapterNav button');
  var chapterTitles = { 1: 'The illusion of \u201cthe price\u201d', 2: 'The limit order book', 3: 'Enter the market maker', 4: 'Inventory risk', 5: 'Adverse selection', 6: 'Be the market maker' };

  function setStep(el) {
    if (el === activeStepEl) return;
    activeStepEl = el;
    stepEls.forEach(function (s) { s.classList.toggle('is-active', s === el); });
    var name = el.dataset.scene, ch = +el.dataset.chapter;
    if (current !== name) {
      var prev = current && scenes[current], next = scenes[name];
      // carry the displayed bars across so the ladder morphs from one chapter's book into the next
      if (prev && prev.view && next.view) {
        next.view.d = {}; Object.keys(prev.view.d).forEach(function (k) { next.view.d[k] = prev.view.d[k]; if (!(k in next.view.t)) next.view.t[k] = 0; });
        next.dirty = true;
      }
      if (prev) { prev.leaving = true; setTimeout(function () { prev.leaving = false; }, 600); }
      Object.keys(scenes).forEach(function (k) { scenes[k].root.classList.toggle('on', k === name); });
      current = name;
    }
    scenes[name].enter(el.dataset.step);
    stageChip.textContent = 'Chapter ' + ch + ' \u00b7 ' + chapterTitles[ch];
    var sibs = stepEls.filter(function (s) { return s.dataset.chapter === el.dataset.chapter; });
    stageStep.innerHTML = sibs.map(function (s) { return '<i class="' + (s === el ? 'on' : '') + '"></i>'; }).join('');
    stage.dataset.step = el.dataset.step;
  }

  function setNav(ch) {
    navBtns.forEach(function (b) {
      var on = b.dataset.target === 'ch' + ch;
      b.classList.toggle('is-current', on);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
  }

  var ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () { ticking = false; measure(); });
  }
  function measure() {
    var vh = window.innerHeight, mobile = window.innerWidth <= 900;
    var sy = window.scrollY, docH = document.documentElement.scrollHeight;
    $('#progressBar').style.transform = 'scaleX(' + clamp(sy / Math.max(1, docH - vh), 0, 1) + ')';
    var sc = $('.scrolly').getBoundingClientRect();
    stageVisible = sc.bottom > 0 && sc.top < vh;
    var line = mobile ? stage.getBoundingClientRect().bottom + 36 : vh * 0.5, found = null;
    for (var i = 0; i < stepEls.length; i++) {
      var r = stepEls[i].getBoundingClientRect();
      if (r.top <= line && r.bottom > line) { found = stepEls[i]; break; }
    }
    if (!found) found = sc.top > 0 ? stepEls[0] : stepEls[stepEls.length - 1];
    if (stageVisible || !activeStepEl) setStep(found);
    var sb = $('#ch6').getBoundingClientRect(), hero = $('#top').getBoundingClientRect();
    var ch = 0;
    if (sb.top < vh * 0.55) ch = 6; else if (sc.top < vh * 0.8 && activeStepEl) ch = +activeStepEl.dataset.chapter;
    if (hero.bottom > vh * 0.7) ch = 0;
    setNav(ch);
    if (sandbox) sandbox.visible = sb.bottom > 0 && sb.top < vh;
  }

  function scrollToTarget(id) {
    var el = id === 'top' ? document.documentElement : document.getElementById(id); if (!el) return;
    var mobile = window.innerWidth <= 900, nav = $('#nav').offsetHeight;
    var off = nav;
    if (mobile && /^ch[1-5]$/.test(id)) off = stage.offsetHeight + nav;
    var y = id === 'top' ? 0 : el.getBoundingClientRect().top + window.scrollY - off + (id === 'ch6' ? 1 : 0);
    window.scrollTo({ top: Math.max(0, y), behavior: reduced ? 'auto' : 'smooth' });
  }
  $$('[data-target]').forEach(function (b) { b.addEventListener('click', function () { scrollToTarget(b.dataset.target); }); });

  var replay = $('#replayBtn');
  if (replay) replay.addEventListener('click', function () {
    if (sandbox && sandbox.running) return;
    var v = $('input[name=regime][value=volatile]'); if (v) { v.checked = true; sandbox.setRegime('volatile'); }
    scrollToTarget('ch6');
  });

  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (stageVisible) {
      Object.keys(scenes).forEach(function (k) {
        var sc = scenes[k];
        if (!sc.root.classList.contains('on') && !sc.leaving) return;
        sc.update(dt, now / 1000);
        if (sc.dirty) { sc.render(now / 1000); sc.dirty = false; }
      });
    }
    if (sandbox && sandbox.running) sandbox.update(now);
    requestAnimationFrame(frame);
  }

  function init() {
    heroArt($('#heroSvg'), false); heroArt($('#codaSvg'), true); updateFill();
    scenes.time = new TimeScene(); scenes.book = new BookScene(); scenes.mm = new MMScene(); scenes.inv = new InvScene(); scenes.tox = new ToxScene();
    Object.keys(scenes).forEach(function (k) { scenes[k].ready = true; });
    sandbox = new Sandbox();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    measure();
    if (!activeStepEl) setStep(stepEls[0]);
    // never leave a scene blank: draw once right away
    Object.keys(scenes).forEach(function (k) { scenes[k].render(0); });
    requestAnimationFrame(frame);
    window.__essay = { scenes: scenes, sandbox: sandbox, setStep: setStep, steps: stepEls };
  }
  init();
})();
