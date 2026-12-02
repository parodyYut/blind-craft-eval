/* parts/motion.js — scroll engine, scene choreography, chapter-6 sandbox, window.MMApp.
 * Loaded after spec/prelude.js (window.MM) and parts/visuals.js (window.MMViz).
 * Contract: spec/contract.md §7, §8. No console output, no network, no eval. */
(function () {
  'use strict';

  /* MMSIM:BEGIN */
  (function (root) {
    'use strict';

    var REGIMES = {
      normal:   { sigma: 0.15, pJump: 0.003, jump: 6,  pArrive: 0.30, pInformedStale: 0.60 },
      volatile: { sigma: 0.30, pJump: 0.012, jump: 20, pArrive: 0.40, pInformedStale: 0.60 }
    };
    var TICKS = 150;       // 15 s * 10 ticks/s
    var LAG = 5;           // market maker sees the true value 5 ticks (0.5 s) late
    var CAP = 10;          // inventory cap in lots; beyond it that side's quote is pulled
    var TOL_MIN = 1, TOL_MAX = 10; // uninformed order price tolerance, uniform in cents

    function mulberry32(a) {
      return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        var t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }
    function gauss(rnd) { // Box-Muller
      var u = 1 - rnd(), v = rnd();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }

    /** opts: {spread (even int 2..20, cents), skew (cents per lot, 0..1, step .1), regime:'normal'|'volatile', seed:int} */
    function create(opts) {
      var R = REGIMES[opts.regime] || REGIMES.normal;
      var rnd = mulberry32(opts.seed == null ? (Math.random() * 2 ** 31) | 0 : opts.seed);
      var half = Math.round(opts.spread / 2);
      var s = {
        tick: 0, done: false,
        V: 5000,            // true value, cents (float)
        hist: [5000],       // V history, index = tick
        cash: 0,            // dollars
        inv: 0,             // lots (+long)
        fills: [],          // {tick, side:'buy'|'sell' (customer side), price (cents), informed, edge}
        nInformed: 0, nUninformed: 0, informedLoss: 0, spreadEarned: 0,
        bid: 5000 - half, ask: 5000 + half, // current quotes in cents (null = pulled)
        series: { V: [5000], bid: [5000 - half], ask: [5000 + half], pnl: [0], inv: [0] }
      };

      function quotes() {
        var Mc = Math.round(s.hist[Math.max(0, s.tick - LAG)]);   // MM's lagged reference mid
        var shift = Math.round(opts.skew * s.inv);                // long inventory => quotes shift DOWN
        var bid = Mc - half - shift, ask = Mc + half - shift;
        if (s.inv >= CAP) bid = null;   // full: stop buying
        if (s.inv <= -CAP) ask = null;  // full short: stop selling
        return { bid: bid, ask: ask };
      }
      // A trade of 100 shares at P cents moves P dollars of cash (100 * P / 100).
      function fill(side, price, informed) {
        if (side === 'buy') { s.cash += price; s.inv -= 1; }   // customer buys, MM sells 1 lot
        else                { s.cash -= price; s.inv += 1; }   // customer sells, MM buys 1 lot
        var edge = side === 'buy' ? (price - s.V) : (s.V - price); // cents per share == dollars per lot, at fill time
        s.fills.push({ tick: s.tick, side: side, price: price, informed: informed, edge: edge });
        if (informed) { s.nInformed++; s.informedLoss += edge < 0 ? -edge : 0; } else { s.nUninformed++; s.spreadEarned += edge; }
      }
      // Mark-to-market P&L in dollars: cash + inventory valued at TRUE value (lots * V cents = dollars).
      function value() { return s.cash + s.inv * s.V; }

      function step() {
        if (s.done) return s;
        s.tick++;
        // 1. true value moves (random walk + occasional news jump)
        s.V += gauss(rnd) * R.sigma;
        if (rnd() < R.pJump) s.V += (rnd() < 0.5 ? -1 : 1) * R.jump;
        s.hist.push(s.V);
        var q = quotes();
        // 2. informed trader: only trades if the MM quote is stale vs. true value
        if (rnd() < R.pInformedStale) {
          if (q.ask != null && s.V > q.ask) fill('buy', q.ask, true);
          else if (q.bid != null && s.V < q.bid) fill('sell', q.bid, true);
          q = quotes();
        }
        // 3. uninformed order: random side, random price tolerance
        if (rnd() < R.pArrive) {
          var side = rnd() < 0.5 ? 'buy' : 'sell';
          var tol = TOL_MIN + rnd() * (TOL_MAX - TOL_MIN);
          if (side === 'buy'  && q.ask != null && q.ask - s.V <= tol) fill('buy', q.ask, false);
          if (side === 'sell' && q.bid != null && s.V - q.bid <= tol) fill('sell', q.bid, false);
          q = quotes();
        }
        s.bid = q.bid; s.ask = q.ask;
        s.series.V.push(s.V); s.series.bid.push(q.bid); s.series.ask.push(q.ask);
        s.series.pnl.push(value()); s.series.inv.push(s.inv);
        if (s.tick >= TICKS) s.done = true;
        return s;
      }
      function runAll() { while (!s.done) step(); return s; }

      return { state: s, step: step, runAll: runAll, pnl: value, TICKS: TICKS };
    }

    var api = { create: create, REGIMES: REGIMES, TICKS: TICKS, LAG: LAG, CAP: CAP,
                /** headless batch stats for calibration */
                batch: function (opts, n) {
                  var sum = 0, pos = 0, f = 0, inf = 0, i, r;
                  for (i = 0; i < n; i++) {
                    r = create({ spread: opts.spread, skew: opts.skew, regime: opts.regime, seed: 1000 + i }).runAll();
                    var p = r.cash + r.inv * r.V; sum += p; if (p > 0) pos++; f += r.fills.length; inf += r.nInformed;
                  }
                  return { meanPnl: sum / n, pctProfitable: pos / n, meanFills: f / n, meanInformed: inf / n };
                } };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MMSimRef = api;
  })(typeof window !== 'undefined' ? window : globalThis);
  /* MMSIM:END */

  var MMSim = window.MMSim = window.MMSimRef;

  /* ------------------------------------------------------------------ basics */
  var doc = document, root = doc.documentElement;
  var FORCE_REDUCED = /[?&]reduced=1(?:&|$|#)/.test(location.search);
  var seedMatch = /[?&]seed=(-?\d+)/.exec(location.search);
  var URL_SEED = seedMatch ? parseInt(seedMatch[1], 10) : null;
  var errs = [];

  function $(s, r) { return (r || doc).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || doc).querySelectorAll(s)); }
  function byId(i) { return doc.getElementById(i); }
  function setText(el, s) { if (el && el.textContent !== s) el.textContent = s; }
  function on(el, ev, fn, opt) { if (el) el.addEventListener(ev, fn, opt); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function reduced() { return FORCE_REDUCED || !!(window.MM && window.MM.reduced); }
  function setSwitch(el, v) { if (el) el.setAttribute('aria-checked', v ? 'true' : 'false'); }
  function cp(r) { return [r[0], r[1]]; }
  function fixed(n) { return (Math.round(n * 10) / 10).toFixed(1); }

  if (FORCE_REDUCED && window.MM) {
    try { Object.defineProperty(window.MM, 'reduced', { configurable: true, get: function () { return true; } }); } catch (e) { errs.push(e); }
  }

  /* easing */
  function bezier(x1, y1, x2, y2) {
    var cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    var cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    function X(t) { return ((ax * t + bx) * t + cx) * t; }
    function Y(t) { return ((ay * t + by) * t + cy) * t; }
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var lo = 0, hi = 1, t = x, i;
      for (i = 0; i < 22; i++) { t = (lo + hi) / 2; if (X(t) < x) lo = t; else hi = t; }
      return Y(t);
    };
  }
  var easeOut = bezier(0.22, 1, 0.36, 1);
  var easeInOut = bezier(0.65, 0, 0.35, 1);
  var easeSoft = bezier(0.4, 0, 0.2, 1);
  function linear(p) { return p; }

  function mulberry(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* viz bridge: guarded so a drawing error can never kill a motion loop (errors are kept in MMApp.errors) */
  function V(fn, arg) {
    var v = window.MMViz;
    if (!v || typeof v[fn] !== 'function') return;
    try { v[fn](arg); } catch (e) { errs.push(e); }
  }

  /* ------------------------------------------------------------------ scheduler (one rAF loop for everything) */
  var tasks = [], rafId = 0, lastTs = 0;
  function schedule() {
    if (!rafId && tasks.length && !doc.hidden) rafId = window.requestAnimationFrame(frame);
  }
  function frame(ts) {
    rafId = 0;
    var dt = lastTs ? clamp(ts - lastTs, 0, 100) : 16;
    lastTs = ts;
    var list = tasks.slice(), i, t;
    for (i = 0; i < list.length; i++) {
      t = list[i];
      if (t.dead) continue;
      try { if (t.step(dt)) t.dead = true; } catch (e) { errs.push(e); t.dead = true; }
    }
    tasks = tasks.filter(function (x) { return !x.dead; });
    if (tasks.length) rafId = window.requestAnimationFrame(frame); else lastTs = 0;
  }
  on(doc, 'visibilitychange', function () {
    if (doc.hidden) { if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; } lastTs = 0; } else { lastTs = 0; schedule(); }
  });
  function addTask(scene, key, stepFn, finFn) {
    if (key) killKey(scene, key, false);
    var t = { scene: scene, key: key, dead: false, step: stepFn, fin: finFn || null };
    tasks.push(t);
    schedule();
    return t;
  }
  function killTask(t, finish) {
    if (t.dead) return;
    t.dead = true;
    if (finish && t.fin) { try { t.fin(); } catch (e) { errs.push(e); } }
  }
  function killKey(scene, key, finish) {
    var list = tasks.slice(), i;
    for (i = 0; i < list.length; i++) if (list[i].scene === scene && list[i].key === key) killTask(list[i], finish);
  }
  function finishScene(n) {
    var list = tasks.slice(), i;
    for (i = 0; i < list.length; i++) if (list[i].scene === n) killTask(list[i], true);
  }
  function mix(a, b, p) {
    if (typeof a === 'number') return a + (b - a) * p;
    var o = {}, k;
    for (k in b) o[k] = a[k] + (b[k] - a[k]) * p;
    return o;
  }
  /* tween(scene, key, from, to, ms, ease, update(v), done) — scalar or flat-object values; a new tween with the same key replaces the old one */
  function tween(scene, key, from, to, dur, ease, upd, done) {
    if (reduced() || dur <= 0) { killKey(scene, key, false); upd(to); if (done) done(); return null; }
    var el = 0;
    ease = ease || easeOut;
    function fin() { upd(to); if (done) done(); }
    return addTask(scene, key, function (dt) {
      el += dt;
      if (el >= dur) { fin(); return true; }
      upd(mix(from, to, ease(el / dur)));
      return false;
    }, fin);
  }
  function after(scene, key, ms, fn) {
    var el = 0;
    return addTask(scene, key, function (dt) { el += dt; if (el >= ms) { fn(); return true; } return false; }, null);
  }
  function flash(el) {
    if (!el) return;
    el.classList.remove('is-flash');
    el.getBoundingClientRect();
    el.classList.add('is-flash');
    clearTimeout(el._ft);
    el._ft = setTimeout(function () { el.classList.remove('is-flash'); }, 640);
  }

  /* ------------------------------------------------------------------ copy-key tables (literal keys only) */
  var STAGE_TITLE = { 1: 'stage.ch1.title', 2: 'stage.ch2.title', 3: 'stage.ch3.title', 4: 'stage.ch4.title', 5: 'stage.ch5.title', 6: 'stage.ch6.title' };
  var CH_TITLE = { 1: 'ch1.title', 2: 'ch2.title', 3: 'ch3.title', 4: 'ch4.title', 5: 'ch5.title', 6: 'ch6.title' };
  var R1 = { empty: 'ch1.readout.empty', buyer: 'ch1.readout.buyer', gap: 'ch1.readout.gap', seller: 'ch1.readout.seller' };

  /* ------------------------------------------------------------------ DOM handles */
  var E = {};
  var curScene = 0, curStep = null, curCh = 0;
  function sceneOn(n) { return curScene === n; }

  /* ================================================================== SCENE 1 · empty market */
  var C1 = { t: 0.5 };
  function c1Phase(t) { return t < 1 ? 'empty' : t < 4 ? 'buyer' : t < 7 ? 'gap' : 'seller'; }
  function c1Draw() { if (sceneOn(1)) V('render1', { t: C1.t }); }
  function c1Sync() {
    var t = C1.t, clock = MM.fmt.clock(t);
    if (E.scrub && Math.abs(parseFloat(E.scrub.value) - t) > 0.049) E.scrub.value = String(Math.round(t * 100) / 100);
    setText(E.scrubOut, MM.t('ch1.scrub_out', { clock: clock }));
    if (E.scrub) E.scrub.setAttribute('aria-valuetext', clock);
    setText(E.r1, MM.t(R1[c1Phase(t)], { clock: clock }));
  }
  function c1Set(t) { C1.t = t; c1Draw(); c1Sync(); }
  function c1Go(target) {
    if (Math.abs(C1.t - target) < 0.001) { killKey(1, 't', false); return; }
    tween(1, 't', C1.t, target, 1400, easeInOut, c1Set);
  }
  function c1Play() {
    c1Set(0);
    tween(1, 't', 0, 10, 7000, linear, c1Set);   /* a clock: linear is correct here */
  }

  /* ================================================================== SCENE 2 · order book */
  var BOOK0 = {
    bids: [[4998, 400], [4997, 900], [4996, 600], [4995, 1500], [4994, 700], [4993, 1100]],
    asks: [[5002, 300], [5003, 800], [5004, 1200], [5005, 500], [5006, 1000], [5007, 700]]
  };
  function canonBook() {
    var d = window.MMViz && window.MMViz.DATA && window.MMViz.DATA.book;
    var s = d && d.bids && d.asks && d.bids.length === 6 && d.asks.length === 6 ? d : BOOK0;
    return { bids: s.bids.map(cp), asks: s.asks.map(cp) };
  }
  var C2 = { rows: 6, focus: 'none', book: null, flash: null };
  function c2Draw() {
    if (!sceneOn(2)) return;
    V('render2', { rows: C2.rows, focus: C2.focus, book: { bids: C2.book.bids.map(cp), asks: C2.book.asks.map(cp) }, flash: C2.flash });
  }
  function c2Depth(side) {
    var lv = side === 'buy' ? C2.book.asks : C2.book.bids, n = 0, i;
    for (i = 0; i < lv.length; i++) n += lv[i][1];
    return n;
  }
  function c2Buttons() {
    if (E.buy) E.buy.setAttribute('aria-disabled', c2Depth('buy') <= 0 ? 'true' : 'false');
    if (E.sell) E.sell.setAttribute('aria-disabled', c2Depth('sell') <= 0 ? 'true' : 'false');
  }
  function c2Quiet() {   /* restore the full book silently */
    killKey(2, 'order', false); killKey(2, 'reset', false); killKey(2, 'flash', false);
    C2.book = canonBook(); C2.flash = null;
    setText(E.r2, MM.t('ch2.readout.idle'));
    c2Buttons();
  }
  function c2Rows(from, to, ms) {
    tween(2, 'rows', from, to, ms, easeSoft, function (v) { C2.rows = v; c2Draw(); });
  }
  function c2Plan(side) {
    var lv = side === 'buy' ? C2.book.asks : C2.book.bids, need = 700, steps = [], cost = 0, got = 0, i, take;
    for (i = 0; i < lv.length && need > 0; i++) {
      if (lv[i][1] <= 0) continue;
      take = Math.min(need, lv[i][1]);
      steps.push({ i: i, c: lv[i][0], q0: lv[i][1], take: take });
      cost += take * lv[i][0]; got += take; need -= take;
    }
    return { steps: steps, cost: cost, got: got };
  }
  function c2Order(side) {
    var btn = side === 'buy' ? E.buy : E.sell;
    if (!btn || btn.getAttribute('aria-disabled') === 'true') return;
    killKey(2, 'order', true); killKey(2, 'reset', true);
    var pl = c2Plan(side);
    if (!pl.got) { c2Buttons(); return; }
    var lv = side === 'buy' ? C2.book.asks : C2.book.bids;
    var sideName = side === 'buy' ? 'ask' : 'bid';
    function apply(p) {
      var consumed = p * pl.got, acc = 0, cur = null, j, st, a, b, taken;
      for (j = 0; j < pl.steps.length; j++) {
        st = pl.steps[j]; a = acc; b = acc + st.take;
        taken = clamp(consumed - a, 0, st.take);
        lv[st.i][1] = Math.round(st.q0 - taken);
        if (consumed > a) cur = st;
        acc = b;
      }
      if (cur && !reduced()) C2.flash = { side: sideName, cents: cur.c, shares: cur.take };
      c2Draw();
    }
    function done() {
      var avgC = pl.cost / pl.got;
      if (side === 'buy') setText(E.r2, MM.t('ch2.readout.buy', { avg: MM.fmt.px3(avgC / 100), over: fixed(avgC - 5000) + '\u00A2' }));
      else setText(E.r2, MM.t('ch2.readout.sell', { avg: MM.fmt.px3(avgC / 100), under: fixed(5000 - avgC) + '\u00A2' }));
      c2Buttons();
      if (C2.flash) after(2, 'flash', 900, function () { C2.flash = null; c2Draw(); });
    }
    tween(2, 'order', 0, 1, 600, easeSoft, apply, done);
  }
  function c2Reset() {
    killKey(2, 'order', true); killKey(2, 'reset', false); killKey(2, 'flash', false);
    C2.flash = null;
    var target = canonBook(), from = { b: C2.book.bids.map(function (r) { return r[1]; }), a: C2.book.asks.map(function (r) { return r[1]; }) };
    function fin() {
      C2.book = canonBook();
      setText(E.r2, MM.t('ch2.readout.idle'));
      c2Buttons(); c2Draw();
    }
    if (reduced()) { fin(); return; }
    tween(2, 'reset', 0, 1, 250, easeOut, function (p) {
      var i;
      for (i = 0; i < 6; i++) {
        C2.book.bids[i][1] = Math.round(from.b[i] + (target.bids[i][1] - from.b[i]) * p);
        C2.book.asks[i][1] = Math.round(from.a[i] + (target.asks[i][1] - from.a[i]) * p);
      }
      c2Draw();
    }, fin);
  }

  /* ================================================================== SCENE 3 · quotes & flow */
  var SEQ3 = ['buy', 'sell', 'buy', 'sell', 'sell', 'buy'];
  var C3 = { sold: 0, bought: 0, pnl: 0, inv: 0, orders: [], seq: 0, rng: null, acc: 700, auto: true, allowed: false, id: 0 };
  function c3Draw() {
    if (!sceneOn(3)) return;
    V('render3', {
      bid: 4998, ask: 5002,
      orders: C3.orders.map(function (o) { return { id: o.id, side: o.side, p: o.p }; }),
      sold: C3.sold, bought: C3.bought, pnl: C3.pnl, inv: C3.inv
    });
  }
  function c3Readout() {
    var n = C3.sold + C3.bought;
    if (!n) setText(E.r3, MM.t('ch3.readout.idle'));
    else setText(E.r3, MM.t('ch3.readout.live', { fills: n, earned: MM.fmt.usd(C3.pnl) }));
  }
  function c3Reset() {
    killKey(3, 'flow', false);
    C3.sold = 0; C3.bought = 0; C3.pnl = 0; C3.inv = 0; C3.orders = []; C3.seq = 0; C3.rng = mulberry(7); C3.acc = 700;
    C3.auto = !reduced();
    setSwitch(E.auto, C3.auto);
    c3Readout(); c3Draw();
  }
  function c3Next() {
    var s;
    if (C3.seq < SEQ3.length) s = SEQ3[C3.seq]; else s = C3.rng() < 0.5 ? 'buy' : 'sell';
    C3.seq++;
    return s;
  }
  function c3Fill(side) {
    if (side === 'buy') { C3.sold++; C3.inv -= 100; } else { C3.bought++; C3.inv += 100; }
    C3.pnl += 2;
    flash($('[data-viz="pnl-readout"]'));
    c3Readout();
  }
  function c3Ensure() {
    if (reduced()) return;
    var running = tasks.some(function (t) { return !t.dead && t.scene === 3 && t.key === 'flow'; });
    if (running) return;
    addTask(3, 'flow', function (dt) {
      var i, o;
      if (C3.allowed && C3.auto && !reduced()) {
        C3.acc += dt;
        while (C3.acc >= 900) { C3.acc -= 900; c3Spawn(c3Next()); }
      }
      for (i = C3.orders.length - 1; i >= 0; i--) {
        o = C3.orders[i]; o.raw += dt / 700;
        if (o.raw >= 1) { C3.orders.splice(i, 1); c3Fill(o.side); } else o.p = easeInOut(o.raw);
      }
      c3Draw();
      return !(C3.allowed && C3.auto && !reduced()) && C3.orders.length === 0;
    }, null);
  }
  function c3Spawn(side) { C3.orders.push({ id: ++C3.id, side: side, raw: 0, p: 0 }); }
  function c3Manual(side) {
    if (!sceneOn(3) || reduced()) { c3Fill(side); c3Draw(); return; }
    c3Spawn(side); c3Ensure(); c3Draw();
  }
  function c3Toggle() {
    if (reduced()) return;
    C3.auto = !C3.auto; setSwitch(E.auto, C3.auto);
    if (C3.auto && C3.allowed && sceneOn(3)) c3Ensure();
  }

  /* ================================================================== SCENE 4 · inventory */
  var C4 = { inv: 0, bid: 4998, ask: 5002, skewOn: false, orders: [], phase: 'flat', autoUsed: false, id: 0, tq: { bid: 4998, ask: 5002 } };
  function q4(inv, skew) { var sh = skew ? Math.round(0.5 * inv / 100) : 0; return { bid: 4998 - sh, ask: 5002 - sh }; }
  function c4Draw() {
    if (!sceneOn(4)) return;
    V('render4', {
      inv: C4.inv, bid: C4.bid, ask: C4.ask, skewOn: C4.skewOn,
      orders: C4.orders.map(function (o) { return { id: o.id, side: o.side, p: o.p }; })
    });
  }
  function c4Readout() {
    if (C4.phase === 'loaded' || C4.phase === 'waving') setText(E.r4, MM.t('ch4.readout.loaded', { inv: MM.fmt.sh(C4.inv), risk: MM.fmt.usd(Math.abs(C4.inv) * 0.10) }));
    else if (C4.phase === 'skewed') setText(E.r4, MM.t('ch4.readout.skewed', { inv: MM.fmt.sh(C4.inv), bid: MM.fmt.px(C4.tq.bid), ask: MM.fmt.px(C4.tq.ask) }));
    else if (C4.phase === 'done') setText(E.r4, MM.t('ch4.readout.done'));
    else setText(E.r4, MM.t('ch4.readout.flat'));
  }
  function c4Glide(tb, ta, ms) {
    C4.tq = { bid: tb, ask: ta };
    tween(4, 'quotes', { b: C4.bid, a: C4.ask }, { b: tb, a: ta }, ms, easeOut, function (v) {
      C4.bid = Math.round(v.b); C4.ask = Math.round(v.a); c4Draw();
    }, function () { C4.bid = tb; C4.ask = ta; c4Draw(); });
  }
  function c4Kill(finish) { killKey(4, 'script', finish); killKey(4, 'quotes', false); }
  function c4Flat() {
    c4Kill(false);
    C4.inv = 0; C4.bid = 4998; C4.ask = 5002; C4.tq = { bid: 4998, ask: 5002 }; C4.skewOn = false; C4.orders = [];
    C4.phase = 'flat'; C4.autoUsed = false; setSwitch(E.skew, false);
    c4Readout(); c4Draw();
  }
  function c4SnapLoaded() {
    c4Kill(false);
    C4.inv = 800; C4.bid = 4998; C4.ask = 5002; C4.tq = { bid: 4998, ask: 5002 }; C4.skewOn = false; C4.orders = [];
    C4.phase = 'loaded'; setSwitch(E.skew, false);
    c4Readout(); c4Draw();
  }
  function c4SnapDone() {
    c4Kill(false);
    C4.inv = 0; C4.bid = 4998; C4.ask = 5002; C4.tq = { bid: 4998, ask: 5002 }; C4.skewOn = true; C4.orders = [];
    C4.phase = 'done'; setSwitch(E.skew, true);
    c4Readout(); c4Draw();
  }
  function c4Wave() {
    if (reduced()) { c4SnapLoaded(); return; }
    var clock = 0, spawned = 0, arrived = 0;
    C4.phase = 'waving'; c4Readout();
    addTask(4, 'script', function (dt) {
      var i, o;
      clock += dt;
      while (spawned < 8 && clock >= spawned * 280) { C4.orders.push({ id: ++C4.id, side: 'sell', raw: 0, p: 0 }); spawned++; }
      for (i = C4.orders.length - 1; i >= 0; i--) {
        o = C4.orders[i]; o.raw += dt / 520;
        if (o.raw >= 1) { C4.orders.splice(i, 1); C4.inv += 100; arrived++; } else o.p = easeInOut(o.raw);
      }
      if (arrived >= 8) { C4.phase = 'loaded'; c4Readout(); c4Draw(); return true; }
      c4Draw();
      return false;
    }, c4SnapLoaded);
  }
  function c4Drain() {
    C4.skewOn = true; setSwitch(E.skew, true);
    if (C4.inv <= 0) { C4.phase = C4.inv === 0 && C4.phase !== 'flat' ? 'done' : 'flat'; c4Readout(); c4Draw(); return; }
    if (reduced()) { c4SnapDone(); return; }
    C4.phase = 'skewed';
    var q = q4(C4.inv, true);
    c4Glide(q.bid, q.ask, 500);
    c4Readout(); c4Draw();
    var clock = 0, spawned = 0, arrived = 0;
    addTask(4, 'script', function (dt) {
      var i, o, qq;
      clock += dt;
      while (spawned < 8 && clock >= 600 + spawned * 700) { C4.orders.push({ id: ++C4.id, side: 'buy', raw: 0, p: 0 }); spawned++; }
      for (i = C4.orders.length - 1; i >= 0; i--) {
        o = C4.orders[i]; o.raw += dt / 500;
        if (o.raw >= 1) {
          C4.orders.splice(i, 1); C4.inv -= 100; arrived++;
          qq = q4(C4.inv, true);
          if (arrived >= 8) { C4.phase = 'done'; c4Glide(qq.bid, qq.ask, 280); c4Readout(); }
          else { c4Glide(qq.bid, qq.ask, 280); c4Readout(); }
        } else o.p = easeInOut(o.raw);
      }
      c4Draw();
      return arrived >= 8;
    }, c4SnapDone);
  }
  function c4ToggleSkew() {
    var turnOn = !C4.skewOn;
    if (C4.phase === 'waving') killKey(4, 'script', true);
    if (turnOn) { c4Drain(); return; }
    killKey(4, 'script', false);
    C4.orders = []; C4.skewOn = false; setSwitch(E.skew, false);
    C4.phase = C4.inv > 0 ? 'loaded' : 'flat';
    var q = q4(C4.inv, false);
    c4Glide(q.bid, q.ask, 350);
    c4Readout(); c4Draw();
  }

  /* ================================================================== SCENE 5 · news & toxic flow */
  var JUMP = 30, STALE = 28, LOSS = 28, LOSS_FILLS = 14;
  var C5 = { phase: 'quiet', tv: 5000, bid: 4998, ask: 5002, informed: null, loss: 0, pct: 20, spreadC: 12 };
  function c5Spread(p) { return Math.max(2, Math.round(2 * (p / 100) * JUMP)); }
  function c5Draw() {
    if (!sceneOn(5)) return;
    V('render5', {
      phase: C5.phase, trueValue: C5.tv,
      bid: C5.bid == null ? null : Math.round(C5.bid), ask: C5.ask == null ? null : Math.round(C5.ask),
      informed: C5.informed ? { p: C5.informed.p } : null, loss: C5.loss, pct: C5.pct, spreadC: C5.spreadC
    });
  }
  function c5Readout() {
    var ph = C5.phase;
    if (ph === 'quiet') setText(E.r5, MM.t('ch5.readout.quiet'));
    else if (ph === 'news') setText(E.r5, MM.t('ch5.readout.news', { gap: STALE }));
    else if (ph === 'sweep') setText(E.r5, MM.t('ch5.readout.loss', { loss: MM.fmt.usd(-LOSS), fills: LOSS_FILLS }));
    else setText(E.r5, MM.t('ch5.readout.requote', {
      pct: C5.pct, spread: C5.spreadC, bid: MM.fmt.px(5030 - C5.spreadC / 2), ask: MM.fmt.px(5030 + C5.spreadC / 2)
    }));
  }
  function c5KillAll(finish) { ['tv', 'informed', 'loss', 'quotes', 'seq'].forEach(function (k) { killKey(5, k, finish); }); }
  function c5Base(stage) {
    C5.informed = null; C5.bid = 4998;
    if (stage === 'quiet') { C5.phase = 'quiet'; C5.tv = 5000; C5.ask = 5002; C5.loss = 0; }
    else if (stage === 'news') { C5.phase = 'news'; C5.tv = 5030; C5.ask = 5002; C5.loss = 0; }
    else { C5.phase = 'sweep'; C5.tv = 5030; C5.ask = null; C5.loss = LOSS; }
    c5Readout(); c5Draw();
  }
  function c5PlayNews() {
    C5.phase = 'news'; C5.informed = null; C5.loss = 0; C5.bid = 4998; C5.ask = 5002;
    c5Readout(); c5Draw();
    tween(5, 'tv', 5000, 5030, 400, easeOut, function (v) { C5.tv = v; c5Draw(); }, function () { C5.tv = 5030; c5Draw(); });
  }
  function c5PlaySweep() {
    C5.phase = 'sweep'; C5.tv = 5030; C5.loss = 0; C5.informed = { p: 0 };
    c5Draw();
    tween(5, 'informed', 0, 1, 600, easeInOut, function (v) { C5.informed = { p: v }; c5Draw(); }, function () {
      C5.informed = null; C5.ask = null; c5Draw();
      tween(5, 'loss', 0, LOSS, 600, easeOut, function (v) { C5.loss = v; c5Draw(); }, function () { C5.loss = LOSS; c5Readout(); c5Draw(); });
    });
  }
  function c5Requote(fast) {
    C5.phase = 'requote'; C5.tv = 5030; C5.informed = null; C5.loss = LOSS;
    C5.spreadC = c5Spread(C5.pct);
    var tb = 5030 - C5.spreadC / 2, ta = 5030 + C5.spreadC / 2;
    var from = { b: C5.bid == null ? 4998 : C5.bid, a: C5.ask == null ? 5002 : C5.ask };
    C5.bid = from.b; C5.ask = from.a;
    c5Readout(); c5Draw();
    tween(5, 'quotes', from, { b: tb, a: ta }, fast ? 400 : 500, easeOut, function (v) { C5.bid = Math.round(v.b); C5.ask = Math.round(v.a); c5Draw(); },
      function () { C5.bid = tb; C5.ask = ta; c5Draw(); });
  }
  function c5Replay() {
    c5KillAll(false); c5Base('quiet');
    if (reduced()) { c5Base('sweep'); return; }
    var clock = 0, stage = 0;
    addTask(5, 'seq', function (dt) {
      clock += dt;
      if (stage === 0 && clock >= 500) { stage = 1; c5PlayNews(); }
      if (stage === 1 && clock >= 1800) { c5PlaySweep(); return true; }
      return false;
    }, function () { c5Base('sweep'); });
  }
  function c5SetPct(v) {
    C5.pct = v;
    setText(E.out5, MM.t('ch5.slider_out', { pct: v }));
    C5.spreadC = c5Spread(v);
    if (!sceneOn(5)) { if (C5.phase === 'requote') c5Readout(); return; }
    ['tv', 'informed', 'loss', 'seq'].forEach(function (k) { killKey(5, k, true); });
    killKey(5, 'quotes', false);
    if (C5.phase !== 'requote') { if (C5.phase === 'sweep') { /* keep */ } else c5Base('sweep'); }
    c5Requote(true);
  }

  /* ================================================================== SCENE 6 · sandbox */
  var SB = { status: 'idle', tick: 0, sim: null, seed: null, lastSeed: null, view: null, dials: null, last: null, dirty: false, acc: 0, ran: false };
  function emptyView() { return { V: [], bid: [], ask: [], pnl: [], inv: [] }; }
  function sbDials() {
    var rad = $('input[name="sb-regime"]:checked');
    return {
      spread: E.spread ? parseFloat(E.spread.value) : 4,
      skew: E.skewIn ? parseFloat(E.skewIn.value) : 0.5,
      regime: rad ? rad.value : 'normal'
    };
  }
  function newView(sim) {
    var s = sim.state.series;
    return { V: [s.V[0]], bid: [s.bid[0]], ask: [s.ask[0]], pnl: [s.pnl[0]], inv: [0] };
  }
  function pushView(sim, v) {
    var s = sim.state.series, k = s.V.length - 1;
    v.V.push(s.V[k]); v.bid.push(s.bid[k]); v.ask.push(s.ask[k]); v.pnl.push(s.pnl[k]); v.inv.push(s.inv[k] * 100);
  }
  function maxInvShares(fills) {
    var inv = 0, m = 0, i;
    for (i = 0; i < fills.length; i++) { inv += fills[i].side === 'buy' ? -1 : 1; if (Math.abs(inv) > m) m = Math.abs(inv); }
    return m * 100;
  }
  function c6Draw() {
    if (!sceneOn(6)) return;
    var showLast = SB.last && (curStep === 's6-3' || (curStep === 's6-2' && !SB.dirty));
    if (SB.status === 'running') {
      V('render6', { status: 'running', regime: SB.dials.regime, spreadC: SB.dials.spread, skew: SB.dials.skew, tick: SB.tick, series: SB.view, fills: SB.sim.state.fills });
    } else if (showLast) {
      V('render6', { status: 'done', regime: SB.last.dials.regime, spreadC: SB.last.dials.spread, skew: SB.last.dials.skew, tick: SB.last.tick, series: SB.last.view, fills: SB.last.fills });
    } else {
      var d = sbDials();
      V('render6', { status: 'idle', regime: d.regime, spreadC: d.spread, skew: d.skew, tick: 0, series: emptyView(), fills: [] });
    }
  }
  function sbOutputs() {
    var d = sbDials();
    setText(E.spreadOut, MM.t('sb.spread_value', { v: d.spread }));
    setText(E.skewOut, MM.t('sb.skew_value', { v: fixed(d.skew) }));
    setText(E.preview, MM.t('sb.preview', { bid: MM.fmt.px(5000 - d.spread / 2), ask: MM.fmt.px(5000 + d.spread / 2) }));
  }
  function sbLock(lock) {
    [E.spread, E.skewIn, E.regN, E.regV, E.run, E.rerun].forEach(function (el) { if (el) el.disabled = lock; });
    if (E.box) { if (lock) E.box.setAttribute('aria-busy', 'true'); else E.box.removeAttribute('aria-busy'); }
  }
  function sbStatusRun() { setText(E.status, MM.t('sb.status.running', { s: Math.max(0, Math.ceil((150 - SB.tick) / 10)) })); }
  function sbStart(seed) {
    if (SB.status === 'running') return;
    var d = sbDials();
    SB.dials = d;
    SB.seed = seed == null ? (URL_SEED != null ? URL_SEED : (Math.random() * 2147483647) | 0) : seed;
    SB.lastSeed = SB.seed;
    SB.sim = MMSim.create({ spread: d.spread, skew: d.skew, regime: d.regime, seed: SB.seed });
    SB.view = newView(SB.sim);
    SB.status = 'running'; SB.tick = 0; SB.acc = 0; SB.ran = true;
    sbLock(true);
    if (E.result) E.result.hidden = true;
    setText(E.run, MM.t('sb.running'));
    sbStatusRun();
    setText(E.live, MM.t('sb.live.start'));
    c6Draw();
    addTask(null, 'sb', function (dt) {
      var unit = reduced() ? 1000 : 100, per = reduced() ? 10 : 1, n, st = SB.sim.state;
      SB.acc += dt;
      while (SB.acc >= unit && !st.done) {
        SB.acc -= unit;
        for (n = 0; n < per && !st.done; n++) { SB.sim.step(); pushView(SB.sim, SB.view); }
        SB.tick = st.tick;
      }
      if (st.done) { sbFinish(); return true; }
      sbStatusRun(); c6Draw();
      return false;
    }, null);
  }
  function sbFinish() {
    var st = SB.sim.state, pnl = SB.sim.pnl();
    SB.status = 'done'; SB.tick = st.tick; SB.dirty = false;
    SB.last = { view: SB.view, fills: st.fills, tick: st.tick, dials: SB.dials, pnl: pnl };
    sbLock(false);
    setText(E.run, MM.t('sb.again'));
    if (E.rerun) E.rerun.hidden = false;
    setText(E.status, MM.t('sb.status.done'));
    var maxInv = maxInvShares(st.fills), informed = st.nInformed, fills = st.fills.length, d = SB.dials;
    var pnlTxt = MM.fmt.usd(pnl, { sign: true });
    var args = { pnl: pnlTxt, fills: fills, informed: informed };
    if (E.head) setText(E.head, pnl > 5 ? MM.t('sb.result.profit', args) : pnl < -5 ? MM.t('sb.result.loss', args) : MM.t('sb.result.flat', args));
    var regimeLabel = (d.regime === 'volatile' ? MM.t('sb.regime_volatile') : MM.t('sb.regime_normal')).toLowerCase();
    setText(E.body, MM.t('sb.result.body', { maxinv: MM.fmt.num(maxInv), spread: d.spread, skew: fixed(d.skew), regime: regimeLabel }));
    var tip;
    if (d.regime === 'volatile' && d.spread < 8) tip = MM.t('sb.tip.volatile_tight');
    else if (d.regime === 'normal' && d.spread > 14) tip = MM.t('sb.tip.normal_wide');
    else if (d.skew === 0 && maxInv >= 600) tip = MM.t('sb.tip.no_skew');
    else tip = MM.t('sb.tip.good');
    setText(E.tip, tip);
    if (E.result) E.result.hidden = false;
    setText(E.live, MM.t('sb.live.end', { pnl: pnlTxt, fills: fills }));
    c6Draw();
  }
  function sbInput() {
    sbOutputs();
    if (SB.status !== 'running') { if (SB.last) SB.dirty = true; c6Draw(); }
  }
  function runHeadless(o) {
    o = o || {};
    var sim = MMSim.create({ spread: o.spread == null ? 4 : o.spread, skew: o.skew == null ? 0.5 : o.skew, regime: o.regime || 'normal', seed: o.seed == null ? 1 : o.seed });
    var s = sim.runAll(), mi = maxInvShares(s.fills);
    return { pnl: sim.pnl(), fills: s.fills.length, informed: s.nInformed, maxInv: mi, inv: s.inv * 100, lots: s.inv, maxLots: mi / 100, uninformed: s.nUninformed };
  }

  /* ================================================================== step table (§4.7) */
  var STEP_FN = {
    's1-1': function () { c1Go(0.5); },
    's1-2': function () { c1Go(4.5); },
    's1-3': function () { c1Go(10); },
    's2-1': function (ctx) {
      c2Quiet(); C2.focus = 'none';
      if (ctx.enteredChapter) { killKey(2, 'rows', false); C2.rows = 0; c2Draw(); c2Rows(0, 6, 900); }
      else { c2Draw(); if (C2.rows < 6) c2Rows(C2.rows, 6, 900); }
    },
    's2-2': function () { c2Quiet(); C2.focus = 'spread'; if (C2.rows < 6) c2Rows(C2.rows, 6, 900); c2Draw(); },
    's2-3': function () { c2Quiet(); C2.focus = 'mid'; if (C2.rows < 6) c2Rows(C2.rows, 6, 900); c2Draw(); },
    's2-4': function () { C2.focus = 'none'; if (C2.rows < 6) c2Rows(C2.rows, 6, 900); c2Draw(); },
    's3-1': function () { C3.allowed = false; c3Reset(); },
    's3-2': function () { C3.allowed = true; if (!reduced() && C3.auto) c3Ensure(); c3Draw(); },
    's3-3': function () { C3.allowed = true; if (!reduced() && C3.auto) c3Ensure(); c3Draw(); },
    's4-1': function () { c4Flat(); },
    's4-2': function () {
      if (C4.phase === 'flat') c4Wave();
      else if (C4.phase !== 'loaded' && C4.phase !== 'waving') { c4SnapLoaded(); C4.autoUsed = false; }
    },
    's4-3': function () {
      if (C4.phase === 'flat') c4SnapLoaded();
      else if (C4.phase === 'waving') killKey(4, 'script', true);
      if (C4.phase === 'loaded' && !C4.autoUsed) { C4.autoUsed = true; c4Drain(); }
    },
    's5-1': function () { c5KillAll(true); c5Base('quiet'); },
    's5-2': function () {
      c5KillAll(true);
      if (C5.phase === 'quiet') c5PlayNews(); else c5Base('news');
    },
    's5-3': function () {
      c5KillAll(true);
      if (C5.phase === 'quiet' || C5.phase === 'news') { if (C5.phase === 'quiet') c5Base('news'); c5PlaySweep(); }
      else c5Base('sweep');
    },
    's5-4': function () {
      c5KillAll(true);
      if (C5.phase === 'quiet' || C5.phase === 'news') c5Base('sweep');
      c5Requote(false);
    },
    's6-1': function () { c6Draw(); },
    's6-2': function () { c6Draw(); },
    's6-3': function () { c6Draw(); }
  };
  var SCENE_LEAVE = {
    1: function () { finishScene(1); },
    2: function () { finishScene(2); C2.flash = null; },
    3: function () { finishScene(3); },
    4: function () { finishScene(4); },
    5: function () { finishScene(5); },
    6: function () { finishScene(6); }
  };
  var SCENE_DRAW = { 1: c1Draw, 2: c2Draw, 3: c3Draw, 4: c4Draw, 5: c5Draw, 6: c6Draw };

  /* ================================================================== scroll engine (§7.2) */
  var steps = [], chapters = [], scenes = {}, navBtns = [];
  var mqMobile = window.matchMedia ? window.matchMedia('(max-width: 899px)') : { matches: false };
  var pending = [], traveling = false, navTarget = 0, travelTimer = 0, travelMax = 0, lastP = -1, ticking = false;
  var navHost = null, ind = null, indPlaced = false, navShown = 0;

  function stageBottom(H) { var r = E.stageCol ? E.stageCol.getBoundingClientRect() : { bottom: 0 }; return Math.min(r.bottom, H * 0.6); }
  function lineY(H) {
    if (mqMobile.matches) { var sb = stageBottom(H); return sb + (H - sb) * 0.35; }
    return H * 0.5;
  }
  function setNav(ch) {
    if (ch === navShown) return;
    navShown = ch;
    navBtns.forEach(function (b, i) {
      if (i + 1 === ch) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    placeInd();
  }
  function placeInd() {
    if (!ind || !navHost) return;
    var b = navShown ? navBtns[navShown - 1] : null;
    if (!b) { ind.classList.remove('is-on'); return; }
    var h = navHost.getBoundingClientRect(), r = b.getBoundingClientRect();
    ind.style.transform = 'translate(' + (r.left - h.left + navHost.scrollLeft) + 'px,' + (r.bottom - h.top - 2) + 'px) scaleX(' + (r.width / 100) + ')';
    if (!indPlaced) { indPlaced = true; ind.getBoundingClientRect(); ind.classList.add('is-placed'); }
    ind.classList.add('is-on');
  }
  function swapTitle(ch) {
    if (!E.stageTitle) return;
    E.stageTitle.textContent = MM.t(STAGE_TITLE[ch]);
    if (!reduced()) { E.stageTitle.classList.remove('is-swap'); E.stageTitle.getBoundingClientRect(); E.stageTitle.classList.add('is-swap'); }
  }
  function activateScene(n) {
    var prev = curScene;
    if (prev && prev !== n && SCENE_LEAVE[prev]) SCENE_LEAVE[prev]();
    curScene = n;
    Object.keys(scenes).forEach(function (k) { scenes[k].classList.toggle('is-active', +k === n); });
    if (E.stage) E.stage.setAttribute('data-scene', String(n));
    if (SCENE_DRAW[n]) SCENE_DRAW[n]();
  }
  function applyStep(i) {
    var st = steps[i], prevStep = curStep, prevCh = curCh, prevScene = curScene;
    curStep = st.id; curCh = st.ch;
    if (E.scrolly) { E.scrolly.setAttribute('data-active-step', st.id); E.scrolly.setAttribute('data-active-chapter', String(st.ch)); }
    steps.forEach(function (s) { s.el.classList.toggle('is-active', s === st); });
    chapters.forEach(function (c, k) { c.classList.toggle('is-active-chapter', k + 1 === st.ch); });
    if (st.scene !== prevScene) activateScene(st.scene);
    if (st.ch !== prevCh) {
      swapTitle(st.ch);
      if (prevCh) setText(E.live, MM.t('ui.live_chapter', { n: st.ch, title: MM.t(CH_TITLE[st.ch]) }));
    }
    var fn = STEP_FN[st.id];
    if (fn) { try { fn({ prev: prevStep, enteredChapter: st.ch !== prevCh || st.scene !== prevScene }); } catch (e) { errs.push(e); } }
  }
  function firstStepOf(ch) {
    for (var k = 0; k < steps.length; k++) if (steps[k].ch === ch) return k;
    return 0;
  }
  function update(force) {
    if (!steps.length) return;
    var H = window.innerHeight || root.clientHeight, y = lineY(H), idx = 0, i;
    for (i = steps.length - 1; i >= 0; i--) { if (steps[i].el.getBoundingClientRect().top <= y) { idx = i; break; } }
    /* a chapter heading that has crossed the reading line already belongs to its first step (so a chapter-button jump lands in that chapter) */
    for (i = chapters.length - 1; i >= 0; i--) {
      if (chapters[i].getBoundingClientRect().top <= y) {
        var first = firstStepOf(i + 1);
        if (first > idx) idx = first;
        break;
      }
    }
    if (!traveling && (force || steps[idx].id !== curStep)) applyStep(idx);
    var navCh = traveling && navTarget ? navTarget : (chapters[0].getBoundingClientRect().top <= y ? steps[idx].ch : 0);
    setNav(navCh);
    var max = root.scrollHeight - H, sy = window.pageYOffset || root.scrollTop || 0;
    var p = max > 0 ? clamp(sy / max, 0, 1) : 0;
    if (Math.abs(p - lastP) > 0.0004) {
      lastP = p;
      if (E.bar) E.bar.style.transform = 'scaleX(' + p.toFixed(4) + ')';
      if (E.progress) E.progress.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    }
    checkReveal(H);
  }
  function onScrollish() {
    if (traveling) {
      clearTimeout(travelTimer);
      travelTimer = setTimeout(endTravel, 170);
    }
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () { ticking = false; update(false); });
  }
  function endTravel() {
    if (!traveling) return;
    traveling = false; navTarget = 0;
    clearTimeout(travelTimer); clearTimeout(travelMax);
    update(true);
  }
  function startTravel(ch) {
    traveling = true; navTarget = ch || 0;
    clearTimeout(travelTimer); clearTimeout(travelMax);
    travelTimer = setTimeout(endTravel, 400);
    travelMax = setTimeout(endTravel, 3200);
    setNav(navTarget || navShown);
  }

  /* reveal (§7.1): hidden only via html.motion-ready + :not(.is-in); everything is forced in by failsafes */
  function checkReveal(H) {
    if (!pending.length) return;
    var rest = [], batch = 0, i, el, r;
    for (i = 0; i < pending.length; i++) {
      el = pending[i]; r = el.getBoundingClientRect();
      if (r.top < H * 0.92) { el.style.setProperty('--reveal-delay', Math.min(batch * 70, 350) + 'ms'); batch++; el.classList.add('is-in'); }
      else rest.push(el);
    }
    pending = rest;
  }
  function revealAll() {
    pending.forEach(function (el) { el.style.setProperty('--reveal-delay', '0ms'); el.classList.add('is-in'); });
    pending = [];
    $$('[data-motion="reveal"]').forEach(function (el) { el.classList.add('is-in'); });
  }

  function toId(id, opts) {
    var el = byId(id);
    if (!el) return;
    var ch = /^ch(\d)$/.test(id) ? +RegExp.$1 : 0;
    revealAll();
    var smooth = !reduced() && !(opts && opts.instant);
    if (smooth) startTravel(ch); else { traveling = false; navTarget = 0; }
    el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    var h2 = byId(id + '-title');
    if (h2) { if (!h2.hasAttribute('tabindex')) h2.setAttribute('tabindex', '-1'); try { h2.focus({ preventScroll: true }); } catch (e) { errs.push(e); } }
    try { history.replaceState(null, '', '#' + id); } catch (e2) { errs.push(e2); }
    if (!smooth) update(true);
  }
  function goToStep(id) {
    var i = -1, k;
    for (k = 0; k < steps.length; k++) if (steps[k].id === id) i = k;
    if (i < 0) return false;
    revealAll();
    traveling = false; navTarget = 0; clearTimeout(travelTimer); clearTimeout(travelMax);
    var H = window.innerHeight || root.clientHeight;
    var topbarH = $('#topbar') ? $('#topbar').getBoundingClientRect().height : 64;
    var targetTop = mqMobile.matches ? Math.min(topbarH + (E.stageCol ? E.stageCol.offsetHeight : 0), H * 0.6) + 8 : topbarH + 24;
    var r = steps[i].el.getBoundingClientRect();
    window.scrollTo(0, Math.max(0, (window.pageYOffset || 0) + r.top - targetTop));
    update(true);
    if (curStep !== id) { applyStep(i); }   /* clamped at the document end: still land on the requested step */
    try { history.replaceState(null, '', '#' + id); } catch (e) { errs.push(e); }
    return true;
  }
  function getState() { return { step: curStep, chapter: curCh, scene: curScene }; }

  /* ------------------------------------------------------------------ reduced-motion live sync */
  function syncReduced() {
    var r = reduced();
    root.classList.toggle('is-reduced', r);
    if (E.auto) { if (r) E.auto.setAttribute('aria-disabled', 'true'); else E.auto.removeAttribute('aria-disabled'); }
    if (r) {
      tasks.slice().forEach(function (t) { if (t.scene !== null) killTask(t, true); });
      C3.auto = false; setSwitch(E.auto, false);
    }
  }

  /* ------------------------------------------------------------------ init */
  function init() {
    E.stage = byId('stage'); E.stageCol = byId('stage-col'); E.stageTitle = byId('stage-title'); E.scrolly = byId('scrolly');
    E.bar = byId('progress-bar'); E.progress = byId('progress'); E.live = byId('sr-live');
    E.scrub = byId('ch1-scrub'); E.scrubOut = byId('ch1-scrub-out'); E.play = byId('ch1-play'); E.r1 = byId('ch1-readout');
    E.buy = byId('ch2-buy'); E.sell = byId('ch2-sell'); E.reset2 = byId('ch2-reset'); E.r2 = byId('ch2-readout');
    E.buyer = byId('ch3-buyer'); E.seller = byId('ch3-seller'); E.auto = byId('ch3-auto'); E.r3 = byId('ch3-readout');
    E.wave = byId('ch4-wave'); E.skew = byId('ch4-skew'); E.reset4 = byId('ch4-reset'); E.r4 = byId('ch4-readout');
    E.replay = byId('ch5-replay'); E.slider5 = byId('ch5-informed'); E.out5 = byId('ch5-informed-out'); E.r5 = byId('ch5-readout');
    E.box = byId('sandbox'); E.spread = byId('sb-spread'); E.spreadOut = byId('sb-spread-out'); E.skewIn = byId('sb-skew'); E.skewOut = byId('sb-skew-out');
    E.regN = byId('sb-regime-normal'); E.regV = byId('sb-regime-volatile'); E.preview = byId('sb-preview');
    E.run = byId('sb-run'); E.rerun = byId('sb-rerun'); E.status = byId('sb-status');
    E.result = byId('sb-result'); E.head = byId('sb-result-head'); E.body = byId('sb-result-body'); E.tip = byId('sb-result-tip');

    steps = $$('.step').map(function (el) {
      return { el: el, id: el.id, ch: parseInt(el.getAttribute('data-chapter'), 10) || 1, scene: parseInt(el.getAttribute('data-scene'), 10) || 1 };
    });
    chapters = [1, 2, 3, 4, 5, 6].map(function (n) { return byId('ch' + n); });
    [1, 2, 3, 4, 5, 6].forEach(function (n) { scenes[n] = byId('scene-' + n); });
    scenes = Object.keys(scenes).reduce(function (o, k) { if (scenes[k]) o[k] = scenes[k]; return o; }, {});
    navBtns = [1, 2, 3, 4, 5, 6].map(function (n) { return byId('navbtn-' + n); });
    navHost = byId('chapter-nav');
    chapters = chapters.filter(Boolean);

    /* any control that structure forgot to tag still gets press feedback */
    $$('.step__controls button, .step__controls input, .sandbox button, .sandbox input, .switch').forEach(function (el) {
      if (!el.hasAttribute('data-motion')) el.setAttribute('data-motion', 'control');
    });
    $$('.chapter__head h2, #outro h2').forEach(function (h) { if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1'); });

    /* sliding underline under the active chapter button */
    if (navHost) {
      if (window.getComputedStyle(navHost).position === 'static') navHost.style.position = 'relative';
      ind = doc.createElement('span'); ind.className = 'nav-ind'; ind.setAttribute('aria-hidden', 'true');
      navHost.appendChild(ind);
    }

    /* visuals */
    var vz = window.MMViz;
    if (vz && typeof vz.init === 'function' && !(byId('viz-1') && byId('viz-1').firstElementChild)) { try { vz.init(); } catch (e) { errs.push(e); } }
    if (vz && typeof vz.renderIntro === 'function') { try { vz.renderIntro(); } catch (e2) { errs.push(e2); } }

    /* initial control + scene state (every scene is drawn once so none is ever an empty frame) */
    C2.book = canonBook();
    if (E.slider5) C5.pct = parseFloat(E.slider5.value) || 20;
    C5.spreadC = c5Spread(C5.pct);
    setText(E.out5, MM.t('ch5.slider_out', { pct: C5.pct }));
    c1Sync(); c2Buttons(); c3Readout(); c4Readout(); c5Readout(); sbOutputs();
    setSwitch(E.skew, false);
    syncReduced();
    if (reduced()) { C3.auto = false; }
    setSwitch(E.auto, C3.auto);
    [1, 2, 3, 4, 5, 6].forEach(function (n) { curScene = n; SCENE_DRAW[n](); });
    curScene = 0;

    /* reveal: whatever is already in/above the viewport is visible before the hidden state is switched on */
    pending = $$('[data-motion="reveal"]');
    var H0 = window.innerHeight || root.clientHeight;
    pending = pending.filter(function (el) { if (el.getBoundingClientRect().top < H0 * 0.95) { el.classList.add('is-in'); return false; } return true; });
    root.classList.add('motion-ready');
    update(true);

    bind();

    on(window, 'scroll', onScrollish, { passive: true });
    on(window, 'resize', function () { onScrollish(); placeInd(); });
    on(window, 'load', function () {
      update(true);
      var hash = decodeURIComponent((location.hash || '').slice(1));
      if (hash && /^s\d-\d$/.test(hash) && curStep !== hash) goToStep(hash);
      setTimeout(revealAll, 2500);
    });
    on(window, 'pageshow', function () { update(true); });
    on(window, 'hashchange', function () { revealAll(); onScrollish(); });
    on(window, 'beforeprint', revealAll);
    on(window, 'scrollend', function () { if (traveling) endTravel(); });
    on(doc, 'focusin', function (e) { var r = e.target && e.target.closest ? e.target.closest('[data-motion="reveal"]') : null; if (r) r.classList.add('is-in'); });
    if (MM.mq) { if (MM.mq.addEventListener) MM.mq.addEventListener('change', syncReduced); else if (MM.mq.addListener) MM.mq.addListener(syncReduced); }
    setTimeout(revealAll, 2500);
  }

  function bind() {
    /* navigation */
    navBtns.forEach(function (b) { on(b, 'click', function () { toId(b.getAttribute('data-goto') || ('ch' + b.id.replace('navbtn-', ''))); }); });
    on(byId('intro-start'), 'click', function (e) { e.preventDefault(); toId('ch1'); });
    on(byId('outro-restart'), 'click', function () {
      revealAll();
      var smooth = !reduced();
      if (smooth) startTravel(0);
      window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
      var brand = $('.brand'); if (brand) { try { brand.focus({ preventScroll: true }); } catch (e) { errs.push(e); } }
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e2) { errs.push(e2); }
      if (!smooth) update(true);
    });
    on($('.brand'), 'click', function () { revealAll(); });

    /* chapter 1 */
    on(E.scrub, 'input', function () { killKey(1, 't', false); c1Set(parseFloat(E.scrub.value)); });
    on(E.play, 'click', c1Play);
    /* chapter 2 */
    on(E.buy, 'click', function () { c2Order('buy'); });
    on(E.sell, 'click', function () { c2Order('sell'); });
    on(E.reset2, 'click', c2Reset);
    /* chapter 3 */
    on(E.buyer, 'click', function () { c3Manual('buy'); });
    on(E.seller, 'click', function () { c3Manual('sell'); });
    on(E.auto, 'click', c3Toggle);
    /* chapter 4 */
    on(E.wave, 'click', function () { c4Flat(); if (reduced()) c4SnapLoaded(); else c4Wave(); });
    on(E.skew, 'click', c4ToggleSkew);
    on(E.reset4, 'click', c4Flat);
    /* chapter 5 */
    on(E.replay, 'click', c5Replay);
    on(E.slider5, 'input', function () { c5SetPct(parseFloat(E.slider5.value)); });
    /* sandbox */
    on(E.spread, 'input', sbInput);
    on(E.skewIn, 'input', sbInput);
    on(E.regN, 'change', sbInput);
    on(E.regV, 'change', sbInput);
    on(E.run, 'click', function () { sbStart(null); });
    on(E.rerun, 'click', function () { sbStart(SB.lastSeed); });
  }

  window.MMApp = {
    version: '1.0',
    goToStep: goToStep,
    getState: getState,
    sandbox: {
      runHeadless: runHeadless,
      state: function () { return { status: SB.status, tick: SB.tick }; },
      start: function (seed) { sbStart(seed == null ? null : seed); }
    },
    sim: MMSim,
    errors: errs,
    reduced: reduced
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})();
