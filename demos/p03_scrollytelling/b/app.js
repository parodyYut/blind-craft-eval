/* The Invisible Counterparty — stage, scenes and scroll choreography.
   One canvas, three scenes (timeline, ladder, sandbox) that cross-fade as chapters change. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const root = document.documentElement;
  const cssv = getComputedStyle(root);
  const COL = {};
  ['paper', 'card', 'card2', 'ink', 'muted', 'rule', 'bid', 'bid-soft', 'ask', 'ask-soft', 'gold', 'gold-soft'].forEach(k => { COL[k] = cssv.getPropertyValue('--' + k).trim(); });
  const SANS = cssv.getPropertyValue('--sans').trim(), MONO = cssv.getPropertyValue('--mono').trim(), SERIF = cssv.getPropertyValue('--serif').trim();
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduce = mq.matches;
  const onMq = e => { reduce = e.matches; root.classList.toggle('reduce', reduce); };
  mq.addEventListener ? mq.addEventListener('change', onMq) : mq.addListener(onMq);
  root.classList.toggle('reduce', reduce);

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const MINUS = '\u2212';
  const money = (x, plus) => { const r = Math.round(x * 100) / 100; const s = '$' + Math.abs(r).toFixed(2); return r < 0 ? MINUS + s : (plus && r > 0 ? '+' + s : s); };
  const px = c => '$' + (c / 100).toFixed(2);
  const cents = c => (Math.round(c * 10) / 10).toString().replace(/\.0$/, '') + '\u00A2';
  const sh = n => (n > 0 ? '+' : n < 0 ? MINUS : '') + Math.abs(Math.round(n)).toLocaleString('en-US');

  /* smoothed value */
  class Sm {
    constructor(v, rate = 7) { this.v = v; this.t = v; this.r = rate; }
    set(t, snap) { this.t = t; if (snap || reduce) this.v = t; }
    tick(dt) {
      if (this.v === this.t) return;
      this.v += (this.t - this.v) * (1 - Math.exp(-this.r * dt));
      if (Math.abs(this.t - this.v) < 0.002) this.v = this.t;
    }
  }

  /* ---------- canvas ---------- */
  const cv = $('#cv'), cw = $('#cw'), ctx = cv.getContext('2d');
  let W = 300, H = 300, DPR = 1;
  function resize() {
    const r = cw.getBoundingClientRect();
    W = Math.max(60, Math.floor(r.width)); H = Math.max(60, Math.floor(r.height));
    DPR = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  }
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(cw); else window.addEventListener('resize', resize);
  resize();

  function T(s, x, y, font, color, align, base) {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = base || 'alphabetic';
    ctx.fillText(s, x, y);
  }
  function rrect(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, Math.max(0, h), r); else ctx.rect(x, y, w, h);
  }
  function pill(text, x, y, font, fg, bg, align) {
    ctx.font = font;
    const w = ctx.measureText(text).width + 12, h = 17;
    const x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    ctx.fillStyle = bg; rrect(x0, y - h / 2, w, h, 3); ctx.fill();
    T(text, x0 + 6, y, font, fg, 'left', 'middle');
    return w;
  }

  /* ---------- shared UI state ---------- */
  let active = 1;
  const captionEl = $('#caption'), bannerEl = $('#banner'), hudEl = $('#hud'), ctrlEl = $('#controls'), kickerEl = $('#kicker');
  let captionText = '';
  function setCaption(s) {
    if (s === captionText) return;
    captionText = s; captionEl.textContent = s;
    cv.setAttribute('aria-label', 'Interactive graphic. ' + s);
  }
  function banner(s) {
    if (s) { bannerEl.textContent = s; bannerEl.classList.add('show'); } else bannerEl.classList.remove('show');
  }

  /* HUD: four slots, patched only when text changes */
  const slots = [];
  for (let i = 0; i < 4; i++) {
    const d = document.createElement('div'); d.className = 'hud-i off';
    d.innerHTML = '<div class="hud-l"></div><div class="hud-v"></div><div class="hud-s"></div><div class="gauge" hidden><b></b></div>';
    hudEl.appendChild(d);
    slots.push({ d, l: d.children[0], v: d.children[1], s: d.children[2], g: d.children[3], gb: d.children[3].firstChild, key: '' });
  }
  function setHud(items) {
    slots.forEach((sl, i) => {
      const it = items[i];
      if (!it) { if (sl.key !== 'off') { sl.d.classList.add('off'); sl.key = 'off'; } return; }
      const key = [it.l, it.v, it.s, it.cls, it.g].join('|');
      if (key === sl.key) return;
      sl.key = key;
      sl.d.classList.remove('off');
      sl.l.textContent = it.l; sl.v.textContent = it.v; sl.s.textContent = it.s || '';
      sl.v.className = 'hud-v' + (it.cls ? ' ' + it.cls : '');
      if (it.g !== undefined) {
        sl.g.hidden = false; sl.g.classList.toggle('neg', it.g < 0);
        sl.gb.style.transform = 'scaleX(' + (Math.abs(clamp(it.g, -1, 1)) * (it.g < 0 ? -1 : 1)) + ')';
      } else sl.g.hidden = true;
    });
  }

  /* timers on a scene clock */
  function runTimers(list, t) {
    if (!list.length) return;
    const due = list.filter(x => t >= x.at).sort((a, b) => a.at - b.at);
    due.forEach(x => { list.splice(list.indexOf(x), 1); x.fn(); });
  }

  /* =========================================================
     SCENE 1 — timeline: a buyer and a seller miss each other
     ========================================================= */
  const NAMES = { buy: ['Ava', 'Chen', 'Dara', 'Eli'], sell: ['Ben', 'Farah', 'Gus', 'Hana'] };
  const TTL = 3;
  const TL = { t: 0, orders: [], trades: [], last: { p: 10000, t: -41 }, queue: [], nextAuto: 1.6, seq: { buy: 1, sell: 1 }, rings: [], matched: 0 };
  TL.orders.push({ side: 'buy', name: 'Ava', p: 10005, t0: -9.8, exp: -6.8, end: -6.8, matched: false });
  TL.orders.push({ side: 'sell', name: 'Ben', p: 9999, t0: -5.6, exp: -2.6, end: -2.6, matched: false });

  function tlSpawn(side, byUser) {
    if (byUser) { TL.nextAuto = Math.max(TL.nextAuto, TL.t + 9); }
    const rest = TL.orders.find(o => o.end === null && o.side !== side);
    const name = NAMES[side][TL.seq[side]++ % 4];
    const p = side === 'buy' ? 10003 + Math.floor(Math.random() * 5) : 9997 + Math.floor(Math.random() * 4);
    const o = { side, name, p, t0: TL.t, exp: TL.t + TTL, end: null, matched: false };
    TL.orders.push(o);
    if (rest) {
      rest.end = TL.t; rest.matched = true; o.end = TL.t; o.matched = true; TL.matched++;
      TL.trades.push({ t: TL.t, p: rest.p });
      TL.last = { p: rest.p, t: TL.t };
      TL.rings.push({ t: TL.t, p: rest.p });
      setCaption(`${name} arrived while ${rest.name} was still waiting. They trade at ${px(rest.p)}. That is the whole trick: overlap in time.`);
    } else {
      setCaption(`${name} wants to ${side} at ${px(p)} or better, and is now waiting up to ${TTL} seconds for someone on the other side.`);
    }
  }
  function tlUpdate(dt) {
    TL.t += dt;
    runTimers(TL.queue, TL.t);
    TL.orders.forEach(o => {
      if (o.end === null && TL.t >= o.exp) {
        o.end = o.exp;
        if (active === 1) setCaption(`${o.name} waited ${TTL} seconds, saw no one on the other side, and left without trading.`);
      }
    });
    TL.rings = TL.rings.filter(r => TL.t - r.t < 1.2);
    TL.orders = TL.orders.filter(o => TL.t - (o.end === null ? TL.t : o.end) < 40);
    if (active === 1 && TL.t >= TL.nextAuto) {
      const first = TL.seq.buy <= TL.seq.sell ? 'buy' : 'sell';
      const second = first === 'buy' ? 'sell' : 'buy';
      tlSpawn(first, false);
      TL.queue.push({ at: TL.t + TTL + 1.2, fn: () => tlSpawn(second, false) });
      TL.nextAuto = TL.t + TTL + 1.2 + 5.5;
    }
  }
  function tlDraw(a) {
    const L = 54, R = W - 12, top = 10, bot = H - 30;
    const plotW = R - L, plotH = bot - top;
    const nowX = L + plotW * 0.74, pps = (nowX - L) / 10.4;
    const lo = 9993, hi = 10011;
    const Y = p => top + (hi - p) / (hi - lo) * plotH;
    const X = t => nowX - (TL.t - t) * pps;
    ctx.globalAlpha = a;
    // grid
    ctx.lineWidth = 1;
    for (let c = 9994; c <= 10010; c += 4) {
      ctx.strokeStyle = COL.rule; ctx.beginPath(); ctx.moveTo(L, Y(c) + .5); ctx.lineTo(R, Y(c) + .5); ctx.stroke();
      T(px(c), L - 8, Y(c), '11px ' + MONO, COL.muted, 'right', 'middle');
    }
    // time axis
    for (let s = 0; s <= 10; s += 5) {
      const x = nowX - s * pps;
      T(s === 0 ? 'now' : `${s} s ago`, x, H - 10, '11px ' + MONO, s === 0 ? COL.ink : COL.muted, 'center');
      ctx.strokeStyle = s === 0 ? COL.ink : COL.rule; ctx.beginPath(); ctx.moveTo(x + .5, top); ctx.lineTo(x + .5, bot); ctx.stroke();
    }
    // the future is empty
    ctx.save(); ctx.beginPath(); ctx.rect(nowX + 1, top, R - nowX - 1, plotH); ctx.clip();
    ctx.strokeStyle = COL.rule; ctx.lineWidth = 1;
    for (let x = nowX - plotH; x < R + plotH; x += 12) { ctx.beginPath(); ctx.moveTo(x, bot); ctx.lineTo(x + plotH, top); ctx.stroke(); }
    ctx.restore();
    T('not yet', nowX + 8, top + 14, '11px ' + SANS, COL.muted);

    ctx.save(); ctx.beginPath(); ctx.rect(L, top, plotW, plotH); ctx.clip();
    // the "price": last trade drawn as a line that is only ever about the past
    const ly = Y(TL.last.p), lx = Math.max(L, X(TL.last.t));
    ctx.strokeStyle = COL.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(nowX, ly); ctx.stroke();
    ctx.setLineDash([2, 5]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(nowX, ly); ctx.lineTo(R, ly); ctx.stroke(); ctx.setLineDash([]);
    if (X(TL.last.t) >= L) { ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(lx, ly, 4.5, 0, 7); ctx.fill(); }
    // gaps between near misses: pair each late arrival with the latest opposite order that already left
    const usedO = new Set();
    TL.orders.filter(q => q.t0 <= TL.t).sort((x, y) => x.t0 - y.t0).forEach(q => {
      const cands = TL.orders.filter(o => !o.matched && o.end !== null && o.side !== q.side && o.end < q.t0 && q.t0 - o.end < 6 && !usedO.has(o));
      if (!cands.length) return;
      const o = cands.sort((x, y) => y.end - x.end)[0]; usedO.add(o);
      const y = (Y(o.p) + Y(q.p)) / 2, x1 = X(o.end), x2 = X(q.t0);
      ctx.strokeStyle = COL.gold; ctx.fillStyle = COL.gold; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke(); ctx.setLineDash([]);
      [[x1, 1], [x2, -1]].forEach(([x, d]) => { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 6 * d, y - 4); ctx.lineTo(x + 6 * d, y + 4); ctx.closePath(); ctx.fill(); });
      T(`missed by ${(q.t0 - o.end).toFixed(1)} s`, Math.max(L + 44, (x1 + x2) / 2), y + 15, '600 11px ' + SANS, COL.gold, 'center');
    });
    // orders
    TL.orders.forEach(o => {
      const x0 = X(o.t0), x1 = X(o.end === null ? TL.t : o.end), y = Y(o.p);
      const c = o.side === 'buy' ? COL.bid : COL.ask;
      const alive = o.end === null;
      ctx.globalAlpha = a * (alive || o.matched ? 1 : 0.62);
      ctx.fillStyle = c; rrect(x0, y - 8, Math.max(8, x1 - x0), 16, 8); ctx.fill();
      if (alive) { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x1 - 1, y, 3, 0, 7); ctx.fill(); }
      else if (!o.matched) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; const xe = x1 - 2; ctx.beginPath(); ctx.moveTo(xe - 3, y - 3); ctx.lineTo(xe + 3, y + 3); ctx.moveTo(xe + 3, y - 3); ctx.lineTo(xe - 3, y + 3); ctx.stroke(); }
      const label = W < 520 ? `${o.name} ${o.side === 'buy' ? 'buys' : 'sells'}` : `${o.name} wants to ${o.side} at ${px(o.p)}`;
      T(label, Math.max(L + 4, x0), y - 13, '600 11.5px ' + SANS, c, 'left');
      ctx.globalAlpha = a;
    });
    // trades
    TL.trades.forEach(tr => {
      const x = X(tr.t), y = Y(tr.p);
      ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + 8, y); ctx.lineTo(x, y + 8); ctx.lineTo(x - 8, y); ctx.closePath(); ctx.fill();
      T('trade ' + px(tr.p), x + 12, y + 20, '600 11.5px ' + SANS, COL.ink, 'left');
    });
    TL.rings.forEach(r => {
      const k = (TL.t - r.t) / 1.2; ctx.strokeStyle = COL.ink; ctx.globalAlpha = a * (1 - k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(r.t), Y(r.p), 8 + 30 * easeOut(k), 0, 7); ctx.stroke();
    });
    ctx.globalAlpha = a;
    ctx.restore();
    // labels for the "price"
    const age = Math.round(TL.t - TL.last.t);
    pill(`\u201Cthe price\u201D on your screen: ${px(TL.last.p)}, ${age} s old`, L + 6, top + 12, '600 11px ' + SANS, COL.paper, COL.ink, 'left');
    T('?', R - 14, ly - 8, '600 18px ' + SERIF, COL.muted, 'center');
    ctx.globalAlpha = 1;
  }
  function tlHud() {
    const waiting = TL.orders.filter(o => o.end === null);
    const age = Math.round(TL.t - TL.last.t);
    return [
      { l: 'Last trade', v: px(TL.last.p), s: `${age} s ago` },
      { l: 'Price right now', v: '?', s: 'nobody is quoting one' },
      { l: 'Waiting now', v: String(waiting.length), s: waiting.length ? waiting.map(o => o.name).join(', ') : 'an empty market' },
      { l: 'Trades so far', v: String(TL.matched), s: 'buyer met seller' }
    ];
  }

  /* =========================================================
     SCENE 2 — the ladder (chapters 2-5)
     ========================================================= */
  const ASK_BASE = [150, 260, 200, 380, 300, 420, 340, 500, 380, 450];
  const BID_BASE = [180, 240, 220, 340, 320, 400, 360, 460, 420, 480];
  const LD = {
    t: 0, mode: 2, timers: [], parts: [], floats: [], levels: [],
    view: { lo: new Sm(9987, 4), hi: new Sm(10013, 4) },
    shift: new Sm(0, 3), dim: new Sm(0, 5), mmOn: new Sm(0, 6), fvOn: new Sm(0, 6), fv: new Sm(10000, 6),
    mmBid: new Sm(9999, 9), mmAsk: new Sm(10001, 9), mmC: 10000, mmH: 1,
    bbS: new Sm(9996, 8), baS: new Sm(10004, 8), midS: new Sm(10000, 8),
    askSz: new Sm(100, 10), bidSz: new Sm(100, 10),
    inv: 0, cash: 0, fills: 0, earn: 0, nEarn: 0, loss: 0, lossN: 0,
    flowOn: true, flowPause: false, skewOn: true, stale: false, news: { state: 'idle', E: 60 },
    last: null, hover: null, pointer: null, waveLeft: 0, flash: { bid: new Sm(0, 5), ask: new Sm(0, 5) }
  };
  ASK_BASE.forEach((b, i) => LD.levels.push({ side: 'ask', off: 4 + i, base: b, cur: new Sm(b, 6), heal: null, flash: new Sm(0, 5), ph: i * 1.3 }));
  BID_BASE.forEach((b, i) => LD.levels.push({ side: 'bid', off: -(4 + i), base: b, cur: new Sm(b, 6), heal: null, flash: new Sm(0, 5), ph: i * 1.7 + 1 }));
  const lvT = l => Math.round(10000 + LD.shift.t + l.off);
  const lvV = l => 10000 + LD.shift.v + l.off;
  function after(s, fn) { LD.timers.push({ at: LD.t + s, fn }); }

  function bestQuotes() {
    let bb = -1e9, ba = 1e9;
    LD.levels.forEach(l => {
      if (l.cur.t < 1) return;
      const p = lvT(l);
      if (l.side === 'bid') bb = Math.max(bb, p); else ba = Math.min(ba, p);
    });
    if (LD.mmOn.t > .5) {
      if (LD.bidSz.t > 0) bb = Math.max(bb, Math.round(LD.mmBid.t));
      if (LD.askSz.t > 0) ba = Math.min(ba, Math.round(LD.mmAsk.t));
    }
    return { bb, ba };
  }
  function pnlNow() { return (LD.cash + LD.inv * LD.fv.t) / 100; }

  function ldEnter(mode) {
    LD.mode = mode; LD.timers.length = 0; LD.parts.length = 0; LD.floats.length = 0; LD.waveLeft = 0;
    LD.inv = 0; LD.cash = 0; LD.fills = 0; LD.earn = 0; LD.nEarn = 0; LD.loss = 0; LD.lossN = 0; LD.last = null;
    LD.flowPause = false; LD.stale = false; LD.news.state = 'idle'; banner('');
    LD.levels.forEach(l => { l.cur.set(l.base, true); l.heal = null; });
    LD.shift.set(0, true); LD.fv.set(10000, true); LD.mmC = 10000; LD.mmH = 1;
    LD.mmBid.set(9999, true); LD.mmAsk.set(10001, true); LD.askSz.set(100, true); LD.bidSz.set(100, true);
    LD.dim.set(mode >= 3 ? 1 : 0); LD.mmOn.set(mode >= 3 ? 1 : 0); LD.fvOn.set(mode >= 4 ? 1 : 0);
    if (mode === 5) { LD.view.lo.set(9980); LD.view.hi.set(10090); } else { LD.view.lo.set(9987); LD.view.hi.set(10013); }
    LD.flowOn = mode >= 3; LD.skewOn = true;
  }

  function floatTxt(x, y, s, color, big) { LD.floats.push({ x, y, s, color, big, age: 0 }); }

  function sendOrder(side, opts) {
    opts = opts || {};
    const dur = reduce ? 0.25 : (opts.informed ? 0.65 : 0.85);
    LD.parts.push({ side, age: 0, dur, informed: !!opts.informed, size: opts.size || 100, you: !!opts.you, onArrive: opts.onArrive });
  }
  function mmFill(side /* customer side */, informed) {
    const sell = side === 'buy'; // customer buys => maker sells at the ask
    const price = Math.round(sell ? LD.mmAsk.t : LD.mmBid.t), n = 100;
    if (sell) { LD.inv -= n; LD.cash += price * n; } else { LD.inv += n; LD.cash -= price * n; }
    const edge = (sell ? price - LD.fv.t : LD.fv.t - price) * n / 100;
    LD.fills++;
    if (edge >= 0) { LD.earn += edge; LD.nEarn++; } else { LD.loss += edge; LD.lossN++; }
    (sell ? LD.flash.ask : LD.flash.bid).v = 1; (sell ? LD.flash.ask : LD.flash.bid).t = 0;
    return { sell, price, edge };
  }

  function marketOrder(side, qty) {
    const q = bestQuotes();
    const levels = LD.levels.filter(l => l.side === (side === 'buy' ? 'ask' : 'bid') && l.cur.t > 0)
      .sort((a, b) => side === 'buy' ? lvT(a) - lvT(b) : lvT(b) - lvT(a));
    let rem = qty, cost = 0, lastP = null;
    levels.forEach(l => {
      if (rem <= 0) return;
      const take = Math.min(rem, l.cur.t); cost += take * lvT(l); rem -= take; lastP = lvT(l);
      l.cur.set(l.cur.t - take); l.flash.v = 1; l.flash.t = 0; l.heal = LD.t + 3.6;
    });
    const filled = qty - rem; if (!filled) return;
    const avg = cost / filled, mid = (q.bb + q.ba) / 2;
    const slip = side === 'buy' ? avg - mid : mid - avg;
    const after_ = bestQuotes();
    LD.last = { side, qty: filled, avg, slip, from: side === 'buy' ? q.ba : q.bb, to: side === 'buy' ? after_.ba : after_.bb, deep: lastP };
    sendOrder(side, { size: filled, you: true });
    setCaption(`You ${side === 'buy' ? 'bought' : 'sold'} ${filled.toLocaleString('en-US')} shares at an average of ${px(avg)}, ${slip.toFixed(1)}\u00A2 ${side === 'buy' ? 'above' : 'below'} the mid-price. The best ${side === 'buy' ? 'ask' : 'bid'} moved from ${px(LD.last.from)} to ${px(LD.last.to)} until new offers arrive.`);
  }

  function runNews() {
    if (LD.news.state === 'running') return;
    if (LD.news.state === 'done') { ldEnter(5); }
    const E = LD.news.E;
    LD.news.state = 'running'; LD.flowPause = true; LD.parts.length = 0;
    after(0.35, () => {
      banner(`Breaking: Acme wins a surprise contract. True value jumps ${E}\u00A2, to ${px(10000 + E)}.`);
      LD.fv.set(10000 + E); LD.stale = true;
      setCaption(`True value is now ${px(10000 + E)}, but the maker is still offering shares at ${px(LD.mmAsk.t)}. Quotes are stale.`);
    });
    after(2.9, () => {
      setCaption('An informed trader spots the gap and buys everything on offer.');
      sendOrder('buy', {
        informed: true,
        onArrive() {
          const r = mmFill('buy', true);
          LD.askSz.set(0);
          const y = ldGeom().Y(r.price);
          floatTxt(ldGeom().barEnd(100) , y, money(r.edge, true), COL.ask, true);
          setCaption(`Sold 100 shares at ${px(r.price)}, worth ${px(10000 + E)}. That one trade cost ${money(-r.edge)}. An ordinary trade earns $1.00.`);
        }
      });
    });
    after(5.2, () => {
      const h2 = Math.max(1, Math.round(0.05 * E));
      LD.mmC = 10000 + E; LD.mmH = h2; LD.stale = false; LD.askSz.set(100);
      banner(`The maker re-quotes around ${px(10000 + E)} with a ${h2 * 2}\u00A2 spread, wide enough to survive 1 informed trade in 20.`);
      setCaption(`The maker re-quotes around the new value. Half-spread needed: 5% \u00D7 ${E}\u00A2 = ${cents(0.05 * E)}, so a ${h2 * 2}\u00A2 spread.`);
      after(0.9, () => LD.shift.set(E));
    });
    after(8.6, () => { LD.news.state = 'done'; LD.flowPause = true; banner(''); syncControls(); });
  }

  function ldGeom() {
    const lo = LD.view.lo.v, hi = LD.view.hi.v, padT = 10, padB = 10, ph = H - padT - padB, ppc = ph / (hi - lo);
    const labelW = 62, x0 = labelW + 8, rightW = clamp(W * 0.28, 112, 150), barMax = Math.max(60, W - x0 - rightW - 6);
    return { lo, hi, padT, padB, ppc, labelW, x0, rightW, barMax, Y: p => padT + (hi - p) * ppc, barEnd: s => x0 + clamp(s / 520, 0.02, 1) * barMax };
  }

  function ldUpdate(dt) {
    LD.t += dt;
    runTimers(LD.timers, LD.t);
    ['lo', 'hi'].forEach(k => LD.view[k].tick(dt));
    [LD.shift, LD.dim, LD.mmOn, LD.fvOn, LD.fv, LD.mmBid, LD.mmAsk, LD.bbS, LD.baS, LD.midS, LD.askSz, LD.bidSz, LD.flash.bid, LD.flash.ask].forEach(s => s.tick(dt));
    LD.levels.forEach(l => { l.cur.tick(dt); l.flash.tick(dt); if (l.heal !== null && LD.t >= l.heal) { l.cur.set(l.base); l.heal = null; } });
    // quotes follow the maker's centre and inventory skew
    const skew = (LD.mode === 4 && LD.skewOn) ? clamp(Math.round(LD.inv / 400), -2, 2) : 0;
    LD.skewShift = skew;
    LD.mmBid.set(LD.mmC - LD.mmH - skew); LD.mmAsk.set(LD.mmC + LD.mmH - skew);
    const q = bestQuotes();
    if (q.bb > -1e8 && q.ba < 1e8) { LD.bbS.set(q.bb); LD.baS.set(q.ba); LD.midS.set((q.bb + q.ba) / 2); }
    // uninformed order flow
    if (LD.mode >= 3 && LD.mode <= 5 && LD.flowOn && !LD.flowPause && active >= 3 && active <= 5) {
      const askOff = LD.mmAsk.t - LD.fv.t, bidOff = LD.fv.t - LD.mmBid.t, base = LD.mode === 4 ? 0.5 : 0.6;
      if (Math.random() < base * Math.exp(0.5 * (1 - askOff)) * dt) sendOrder('buy', { onArrive: onOrdinary('buy') });
      if (Math.random() < base * Math.exp(0.5 * (1 - bidOff)) * dt) sendOrder('sell', { onArrive: onOrdinary('sell') });
    }
    // sell wave
    if (LD.waveLeft > 0) {
      LD.waveGap = (LD.waveGap || 0) - dt;
      if (LD.waveGap <= 0) { LD.waveLeft--; LD.waveGap = 0.3; sendOrder('sell', { onArrive: onOrdinary('sell') }); }
    }
    // particles and floating text
    for (let i = LD.parts.length - 1; i >= 0; i--) {
      const p = LD.parts[i]; p.age += dt;
      if (p.age >= p.dur) { LD.parts.splice(i, 1); if (p.onArrive) p.onArrive(); }
    }
    for (let i = LD.floats.length - 1; i >= 0; i--) { LD.floats[i].age += dt; if (LD.floats[i].age > 1.6) LD.floats.splice(i, 1); }
    if (LD.pointer) ldHover();
  }
  function onOrdinary(side) {
    return () => {
      if (LD.mode < 3) return;
      const r = mmFill(side, false), g = ldGeom();
      floatTxt(g.barEnd(100), g.Y(r.price), money(r.edge, true), r.edge >= 0 ? COL.bid : COL.ask, false);
      if (LD.mode === 3 && active === 3) setCaption(`A ${side === 'buy' ? 'buyer paid the ask' : 'seller hit the bid'}: the maker ${r.sell ? 'sold' : 'bought'} 100 shares at ${px(r.price)}, ${money(r.edge, true)} against fair value.`);
      if (LD.mode === 4 && active === 4) {
        const k = LD.skewShift;
        setCaption(k ? `Inventory ${sh(LD.inv)} shares. Both quotes sit ${k}\u00A2 lower, so sellers are discouraged and buyers are tempted.` : `Inventory ${sh(LD.inv)} shares. Quotes are balanced around fair value.`);
      }
    };
  }

  function ldHover() {
    const g = ldGeom(), p = LD.pointer; LD.hover = null;
    if (p.x < g.x0 - 4 || p.x > g.x0 + g.barMax + 4) return;
    let best = null, bd = 1e9;
    LD.levels.forEach(l => {
      const d = Math.abs(g.Y(lvV(l)) - p.y); if (d < bd && d < Math.max(8, g.ppc * .5)) { bd = d; best = { l, s: l.cur.v, price: lvT(l), side: l.side }; }
    });
    LD.hover = best;
  }

  function ldDraw(a) {
    const g = ldGeom(), { lo, hi, ppc, Y, x0, barMax, rightW } = g;
    const dim = LD.dim.v;
    ctx.globalAlpha = a;
    // price gutter
    const step = ppc >= 13 ? 1 : ppc >= 4.5 ? 5 : 10;
    ctx.lineWidth = 1;
    for (let c = Math.ceil(lo / step) * step; c <= hi; c += step) {
      if (c % 10000 === 0 && false) continue;
      const y = Math.round(Y(c)) + .5;
      ctx.strokeStyle = COL.rule; ctx.globalAlpha = a * .7; ctx.beginPath(); ctx.moveTo(g.labelW, y); ctx.lineTo(x0 + barMax, y); ctx.stroke(); ctx.globalAlpha = a;
      T(px(c), g.labelW, y, '10.5px ' + MONO, COL.muted, 'right', 'middle');
    }
    // fair value
    const fvA = LD.fvOn.v;
    // crowd bars
    const th = clamp(ppc * 0.78, 2, 24);
    const crowdA = 0.95 - 0.58 * dim;
    LD.levels.forEach(l => {
      const y = Y(lvV(l)); if (y < -20 || y > H + 20) return;
      const size = l.cur.v * (1 + 0.05 * Math.sin(LD.t * 1.1 + l.ph));
      if (size < 1) return;
      const len = clamp(size / 520, 0.01, 1) * barMax;
      ctx.globalAlpha = a * crowdA;
      ctx.fillStyle = l.side === 'ask' ? COL.ask : COL.bid;
      ctx.fillRect(x0, y - th / 2, len, th);
      if (l.flash.v > .02) { ctx.fillStyle = '#fff'; ctx.globalAlpha = a * l.flash.v * .7; ctx.fillRect(x0, y - th / 2, len, th); }
      if (th >= 12) { ctx.globalAlpha = a * (1 - dim * .5); T(Math.round(l.cur.v).toLocaleString('en-US'), x0 + len + 6, y, '10.5px ' + MONO, COL.muted, 'left', 'middle'); }
    });
    ctx.globalAlpha = a;
    // hover highlight
    if (LD.hover && active === 2) {
      const h = LD.hover, y = Y(h.price);
      ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5; const len = clamp(h.s / 520, 0.01, 1) * barMax;
      ctx.strokeRect(x0 - 1.5, y - th / 2 - 1.5, len + 3, th + 3);
      const msg = `${Math.round(h.s)} shares ${h.side === 'ask' ? 'for sale' : 'wanted'} at ${px(h.price)}`;
      ctx.font = '600 12px ' + SANS; const tw = ctx.measureText(msg).width + 16;
      const tx = clamp(x0 + len + 10, 4, W - tw - 4), ty = clamp(y - 30, 4, H - 28);
      ctx.fillStyle = COL.ink; rrect(tx, ty, tw, 24, 3); ctx.fill();
      T(msg, tx + 8, ty + 12, '600 12px ' + SANS, COL.paper, 'left', 'middle');
    }
    // maker quotes
    const mmA = LD.mmOn.v;
    const mmTh = clamp(ppc * 0.78, 4, 24);
    if (mmA > .02) {
      const quote = (sideAsk) => {
        const y = Y(sideAsk ? LD.mmAsk.v : LD.mmBid.v), szS = sideAsk ? LD.askSz.v : LD.bidSz.v;
        if (szS < 1) return;
        const len = clamp(szS / 520, 0.02, 1) * barMax;
        ctx.globalAlpha = a * mmA;
        ctx.fillStyle = sideAsk ? COL.ask : COL.bid; ctx.fillRect(x0, y - mmTh / 2, len, mmTh);
        ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.6; ctx.strokeRect(x0 + .5, y - mmTh / 2 + .5, len - 1, mmTh - 1);
        const f = (sideAsk ? LD.flash.ask : LD.flash.bid).v;
        if (f > .02) { ctx.fillStyle = '#fff'; ctx.globalAlpha = a * mmA * f * .8; ctx.fillRect(x0, y - mmTh / 2, len, mmTh); ctx.globalAlpha = a * mmA; }
        const lab = ppc >= 10 ? `maker \u00B7 ${Math.round(szS)}` : 'maker';
        if (ppc >= 10 && len > 92) T(lab, x0 + 8, y, '700 10.5px ' + MONO, '#fff', 'left', 'middle');
        else if (ppc >= 10) T(lab, x0 + len + 30, y, '600 11px ' + MONO, COL.ink, 'left', 'middle');
        else T(lab, x0 + len + 8, sideAsk ? y - mmTh / 2 - 1 : y + mmTh / 2 + 9, '600 10px ' + MONO, COL.ink, 'left');
        if (LD.stale && sideAsk) {
          const gold = COL.gold, fx = x0 + barMax * .62, fy = Y(LD.fv.v);
          pill('STALE', x0 + len + (ppc >= 10 ? 96 : 52), y, '700 10px ' + MONO, '#fff', gold, 'left');
          ctx.globalAlpha = a; ctx.strokeStyle = gold; ctx.fillStyle = gold; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
          ctx.beginPath(); ctx.moveTo(fx, y); ctx.lineTo(fx, fy); ctx.stroke(); ctx.setLineDash([]);
          const d = fy < y ? -1 : 1; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx - 4, fy - 7 * d * -1); ctx.lineTo(fx + 4, fy - 7 * d * -1); ctx.closePath(); ctx.fill();
          T(`ask is ${Math.round(LD.fv.v - LD.mmAsk.v)}\u00A2 too cheap`, fx + 8, (y + fy) / 2, '600 11.5px ' + SANS, gold, 'left', 'middle');
        }
      };
      quote(true); quote(false);
    }
    ctx.globalAlpha = a;
    // fair value + mid lines
    const midY = Y(LD.midS.v), bY = Y(LD.bbS.v), aY = Y(LD.baS.v);
    ctx.strokeStyle = COL.muted; ctx.lineWidth = 1.3; ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(g.labelW + 4, midY); ctx.lineTo(x0 + barMax + 12, midY); ctx.stroke(); ctx.setLineDash([]);
    let fvLabelY = null;
    if (fvA > .02) {
      const fy = Y(LD.fv.v);
      ctx.globalAlpha = a * fvA; ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5; ctx.setLineDash([7, 4]);
      ctx.beginPath(); ctx.moveTo(g.labelW + 4, fy); ctx.lineTo(x0 + barMax + 12, fy); ctx.stroke(); ctx.setLineDash([]);
      fvLabelY = fy;
    }
    // best bid / ask price tags in the gutter
    ctx.globalAlpha = a;
    if (aY > -10 && aY < H + 10) pill(px(LD.baS.v), g.labelW + 4, aY, '600 10.5px ' + MONO, '#fff', COL.ask, 'right');
    if (bY > -10 && bY < H + 10) pill(px(LD.bbS.v), g.labelW + 4, bY, '600 10.5px ' + MONO, '#fff', COL.bid, 'right');
    // right column: spread bracket, mid label, side labels
    const bx = W - rightW + 16;
    ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(bx - 5, aY); ctx.lineTo(bx + 5, aY); ctx.moveTo(bx, aY); ctx.lineTo(bx, bY); ctx.moveTo(bx - 5, bY); ctx.lineTo(bx + 5, bY); ctx.stroke();
    const spreadC = Math.round(LD.baS.v - LD.bbS.v);
    const sy = clamp(midY, g.padT + 62, H - g.padB - 62);
    T('spread', bx + 12, sy - 18, '600 10.5px ' + SANS, COL.muted, 'left', 'middle');
    T(spreadC + '\u00A2', bx + 12, sy + 1, '600 22px ' + SERIF, COL.ink, 'left', 'middle');
    T('mid ' + px(LD.midS.v), bx + 12, sy + 22, '11px ' + MONO, COL.muted, 'left', 'middle');
    if (fvLabelY !== null) {
      ctx.globalAlpha = a * fvA;
      let ly = clamp(fvLabelY, g.padT + 40, H - g.padB - 40);
      if (Math.abs(ly - sy) < 52) ly = sy - 58;
      T('true value', bx + 12, ly - 7, '600 10.5px ' + SANS, COL.ink, 'left', 'middle');
      T(px(LD.fv.v), bx + 12, ly + 7, '600 12px ' + MONO, COL.ink, 'left', 'middle');
      ctx.globalAlpha = a;
    }
    T('ASKS', W - rightW + 8, g.padT + 8, '700 11px ' + SANS, COL.ask, 'left', 'middle');
    T('sellers\u2019 offers', W - rightW + 8, g.padT + 22, '11px ' + SANS, COL.muted, 'left', 'middle');
    T('BIDS', W - rightW + 8, H - g.padB - 22, '700 11px ' + SANS, COL.bid, 'left', 'middle');
    T('buyers\u2019 offers', W - rightW + 8, H - g.padB - 8, '11px ' + SANS, COL.muted, 'left', 'middle');
    // particles
    LD.parts.forEach(p => {
      const isBuy = p.side === 'buy';
      const tp = p.you ? (isBuy ? LD.baS.v : LD.bbS.v) : (isBuy ? LD.mmAsk.v : LD.mmBid.v);
      const y = Y(tp), xs = W - 16, len = p.you ? g.barEnd(120) : g.barEnd(100), k = easeOut(p.age / p.dur);
      const x = lerp(xs, len + 4, k);
      ctx.globalAlpha = a * 0.3; ctx.strokeStyle = isBuy ? COL.bid : COL.ask; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(xs, y); ctx.lineTo(x, y); ctx.stroke();
      ctx.globalAlpha = a;
      if (p.informed) {
        ctx.fillStyle = COL.ink; ctx.strokeStyle = '#f1c25a'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x + 9, y); ctx.lineTo(x, y + 9); ctx.lineTo(x - 9, y); ctx.closePath(); ctx.fill(); ctx.stroke();
        T('informed', x, y - 15, '600 10.5px ' + SANS, COL.ink, 'center');
      } else {
        ctx.fillStyle = isBuy ? COL.bid : COL.ask; ctx.beginPath(); ctx.arc(x, y, p.you ? 8 : 6, 0, 7); ctx.fill();
        T(p.you ? `you ${p.side}` : p.side, x, y - 12, '600 10px ' + MONO, COL.muted, 'center');
      }
    });
    LD.floats.forEach(f => {
      const k = f.age / 1.6; ctx.globalAlpha = a * (1 - k * k);
      T(f.s, f.x + 10, f.y - 4 - easeOut(k) * (f.big ? 34 : 24), (f.big ? '700 22px ' : '700 13px ') + MONO, f.color, 'left', 'middle');
    });
    ctx.globalAlpha = 1;
  }

  function ldHud() {
    const q = bestQuotes(), pnl = pnlNow();
    const sc = v => v > 0.004 ? 'pos' : v < -0.004 ? 'neg' : '';
    if (LD.mode === 2) {
      const L = LD.last;
      return [
        { l: 'Best bid', v: px(q.bb), s: 'highest buyer', cls: 'pos' },
        { l: 'Best ask', v: px(q.ba), s: 'lowest seller', cls: 'neg' },
        { l: 'Spread', v: (q.ba - q.bb) + '\u00A2', s: 'ask minus bid' },
        L ? { l: 'Your last order', v: px(L.avg), s: `${L.qty} sh \u00B7 ${L.slip.toFixed(1)}\u00A2 vs mid` } : { l: 'Your last order', v: '\u2014', s: 'none yet' }
      ];
    }
    if (LD.mode === 3) return [
      { l: 'Profit & loss', v: money(pnl, true), s: 'marked at fair value', cls: sc(pnl) },
      { l: 'Inventory', v: sh(LD.inv) + ' sh', s: 'shares the maker holds' },
      { l: 'Fills', v: String(LD.fills), s: '100 shares each' },
      { l: 'Quoted spread', v: (q.ba - q.bb) + '\u00A2', s: 'was 8\u00A2 in the crowd' }
    ];
    if (LD.mode === 4) return [
      { l: 'Inventory', v: sh(LD.inv) + ' sh', s: LD.inv > 0 ? 'long: loses if price falls' : LD.inv < 0 ? 'short: loses if price rises' : 'flat', g: LD.inv / 1000, cls: '' },
      { l: 'Quote skew', v: LD.skewShift ? (LD.skewShift > 0 ? MINUS : '+') + Math.abs(LD.skewShift) + '\u00A2' : 'none', s: LD.skewOn ? 'both quotes shifted' : 'skewing is off' },
      { l: 'If price drops 50\u00A2', v: money(-Math.max(0, LD.inv) * 0.5 / 1, true), s: 'what the pile risks', cls: LD.inv > 0 ? 'neg' : '' },
      { l: 'Profit & loss', v: money(pnl, true), s: 'marked at fair value', cls: sc(pnl) }
    ];
    const E = LD.news.E;
    return [
      { l: 'Ordinary trades', v: money(LD.earn, true), s: `${LD.nEarn} fills at ~$1 each`, cls: LD.earn > 0 ? 'pos' : '' },
      { l: 'Informed trade', v: LD.lossN ? money(LD.loss, true) : '\u2014', s: LD.lossN ? 'one fill at the stale price' : 'waiting for news', cls: LD.lossN ? 'neg' : '' },
      { l: 'Net P&L', v: money(pnl, true), s: 'after the news', cls: sc(pnl) },
      { l: 'Spread to break even', v: Math.max(2, Math.round(0.1 * E)) + '\u00A2', s: `5% \u00D7 ${E}\u00A2 \u00D7 2 sides` }
    ];
  }

  /* =========================================================
     SCENE 3 — sandbox (chapter 6)
     ========================================================= */
  const SB = { sim: null, running: false, acc: 0, regime: 'calm', seed: 7, spread: 6, skew: 0.5, runs: [], pulse: [], lo: new Sm(9985, 4), hi: new Sm(10015, 4), finished: false };
  function sbStart() {
    SB.sim = MMSim.create({ spread: SB.spread, skew: SB.skew, regime: SB.regime, seed: SB.seed });
    SB.running = true; SB.acc = 0; SB.finished = false; SB.pulse = [];
    $('#run').textContent = 'Running\u2026'; $('#run').disabled = true;
    $$('input[name=regime]').forEach(i => i.disabled = true); $('#shuffle').disabled = true;
    setCaption('Orders are arriving. You can still drag the sliders while it runs.');
    $('#result').innerHTML = '<p class="result-empty">Running\u2026 watch the gold ribbon: it is your bid and ask.</p>';
  }
  function sbFinish() {
    SB.running = false; SB.finished = true;
    const s = MMSim.summary(SB.sim);
    $('#run').textContent = 'Run again'; $('#run').disabled = false; $('#ff').disabled = false;
    $$('input[name=regime]').forEach(i => i.disabled = false); $('#shuffle').disabled = false;
    SB.runs.unshift({ n: SB.runs.length + 1, regime: SB.regime, spread: SB.spread, skew: SB.skew, pnl: s.pnl });
    renderResult(s);
    setCaption(`Run finished: ${money(s.pnl, true)} from ${s.fills} fills. Change a setting and run the same tape again.`);
  }
  function verdict(s) {
    const spreadAbs = Math.abs(s.spread), tox = -s.toxic;
    if (s.fills < 8) return 'Barely any fills: quotes this wide scare off ordinary traders. Tighten the spread.';
    if (tox > 0.45 * Math.max(8, spreadAbs)) return `Informed traders took back ${money(tox)} of the ${money(spreadAbs)} you earned. Stale quotes get hit first, so widen the spread or lean harder on skew.`;
    if (Math.abs(s.hold) > 12) return `${money(s.hold, true)} came from the shares you were holding as the price moved, not from quoting. Raise the skew to get flat sooner.`;
    if (s.pnl < 60 && SB.regime === 'calm') return 'Safe but quiet. On a calm tape a tighter spread would trade more often. Find the sweet spot.';
    return 'Clean run: you kept most of the spread and little leaked away. Now try the jumpy tape with the same settings.';
  }
  function renderResult(s) {
    const cls = s.pnl >= 0 ? 'pos' : 'neg';
    $('#result').innerHTML = `<div class="big ${cls}">${money(s.pnl, true)}</div>
      <dl><dt>Spread earned</dt><dd>${money(s.spread, true)}</dd>
      <dt>Picked off by informed traders</dt><dd>${money(s.toxic, true)}</dd>
      <dt>Holding shares as price moved</dt><dd>${money(s.hold, true)}</dd>
      <dt>Fills</dt><dd>${s.fills}</dd><dt>Peak inventory</dt><dd>${s.maxInv} sh</dd></dl>
      <p>${verdict(s)}</p>`;
    $('#runs').innerHTML = SB.runs.slice(0, 5).map(r => `<li><span>#${r.n} <b>${r.regime === 'calm' ? 'calm' : 'jumpy'}</b> \u00B7 ${r.spread}\u00A2 \u00B7 skew ${r.skew}</span><span class="${r.pnl >= 0 ? 'pos' : 'neg'}">${money(r.pnl, true)}</span></li>`).join('');
  }
  function sbStep(dt) {
    if (!SB.running) return;
    SB.acc += dt;
    while (SB.acc >= MMSim.DT && !SB.sim.done) {
      SB.acc -= MMSim.DT;
      const n0 = SB.sim.fills.length; MMSim.step(SB.sim);
      for (let i = n0; i < SB.sim.fills.length; i++) SB.pulse.push({ f: SB.sim.fills[i], age: 0 });
    }
    if (SB.sim.done) sbFinish();
  }
  function sbFast() {
    if (!SB.sim || SB.sim.done || !SB.running) { sbStart(); }
    while (!SB.sim.done) MMSim.step(SB.sim);
    sbFinish();
  }
  function sbUpdate(dt) {
    sbStep(dt);
    SB.pulse.forEach(p => p.age += dt); SB.pulse = SB.pulse.filter(p => p.age < .7);
    const s = SB.sim; let mn, mx;
    if (s) {
      mn = 1e9; mx = -1e9;
      s.hist.forEach(h => { mn = Math.min(mn, h.V, h.bid); mx = Math.max(mx, h.V, h.ask); });
    } else { const h = SB.spread / 2; mn = 10000 - h; mx = 10000 + h; }
    const mid = (mn + mx) / 2, span = Math.max(mx - mn + 8, 26);
    SB.lo.set(mid - span / 2); SB.hi.set(mid + span / 2); SB.lo.tick(dt); SB.hi.tick(dt);
  }
  function sbDraw(a) {
    const L = 58, R = W - 14, TT = 8;
    const pb = TT + (H - TT - 26) * 0.58, ib = pb + 8, ie = ib + (H - 30) * 0.15, nb = ie + 14, ne = H - 22;
    const X = t => L + t / 15 * (R - L);
    const s = SB.sim, lo = SB.lo.v, hi = SB.hi.v, YP = p => TT + (hi - p) / (hi - lo) * (pb - TT);
    ctx.globalAlpha = a; ctx.lineWidth = 1;
    // panel frames
    [[TT, pb], [ib, ie], [nb, ne]].forEach(([y0, y1]) => { ctx.strokeStyle = COL.rule; ctx.strokeRect(L + .5, y0 + .5, R - L, y1 - y0); });
    // time axis
    for (let t = 0; t <= 15; t += 5) {
      T(t + ' s', X(t), H - 8, '11px ' + MONO, COL.muted, t === 0 ? 'left' : t === 15 ? 'right' : 'center');
      if (t > 0 && t < 15) { ctx.strokeStyle = COL.rule; ctx.globalAlpha = a * .6; ctx.beginPath(); ctx.moveTo(X(t) + .5, TT); ctx.lineTo(X(t) + .5, ne); ctx.stroke(); ctx.globalAlpha = a; }
    }
    // price grid
    const gstep = hi - lo > 120 ? 20 : hi - lo > 50 ? 10 : 5;
    for (let c = Math.ceil(lo / gstep) * gstep; c <= hi; c += gstep) {
      const y = YP(c); if (y < TT + 6 || y > pb - 6) continue;
      ctx.strokeStyle = COL.rule; ctx.globalAlpha = a * .6; ctx.beginPath(); ctx.moveTo(L, Math.round(y) + .5); ctx.lineTo(R, Math.round(y) + .5); ctx.stroke(); ctx.globalAlpha = a;
      T(px(c), L - 6, y, '10.5px ' + MONO, COL.muted, 'right', 'middle');
    }
    T('price & your quotes', L + 6, TT + 12, '600 11px ' + SANS, COL.muted);
    T('inventory', L + 6, ib + 12, '600 11px ' + SANS, COL.muted);
    T('P&L', L + 6, nb + 12, '600 11px ' + SANS, COL.muted);
    if (!s) {
      const h = SB.spread / 2, y1 = YP(10000 + h), y2 = YP(10000 - h);
      ctx.fillStyle = COL.gold; ctx.globalAlpha = a * .18; ctx.fillRect(L, y1, R - L, y2 - y1); ctx.globalAlpha = a;
      ctx.strokeStyle = COL.gold; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(L, y1); ctx.lineTo(R, y1); ctx.moveTo(L, y2); ctx.lineTo(R, y2); ctx.stroke();
      ctx.strokeStyle = COL.ink; ctx.setLineDash([6, 5]); ctx.beginPath(); ctx.moveTo(L, YP(10000)); ctx.lineTo(R, YP(10000)); ctx.stroke(); ctx.setLineDash([]);
      T(`ask ${px(10000 + h)}`, R - 8, y1 - 8, '600 11.5px ' + MONO, COL.ask, 'right');
      T(`bid ${px(10000 - h)}`, R - 8, y2 + 14, '600 11.5px ' + MONO, COL.bid, 'right');
      T('Your quote, before any news. Press \u201CRun 15 seconds\u201D.', (L + R) / 2, TT + 44, '600 14px ' + SERIF, COL.ink, 'center');
      T(`${SB.regime === 'calm' ? 'Calm tape: small moves' : 'Jumpy tape: three sudden news jumps'} \u00B7 skew ${SB.skew}\u00A2 per 100 sh`, (L + R) / 2, TT + 62, '12px ' + SANS, COL.muted, 'center');
      ctx.strokeStyle = COL.rule; ctx.beginPath(); ctx.moveTo(L, (ib + ie) / 2 + .5); ctx.lineTo(R, (ib + ie) / 2 + .5); ctx.moveTo(L, (nb + ne) / 2 + .5); ctx.lineTo(R, (nb + ne) / 2 + .5); ctx.stroke();
      ctx.globalAlpha = 1; return;
    }
    const hist = s.hist, nowT = SB.running ? Math.min(15, s.t + SB.acc) : s.t;
    // ribbon
    ctx.save(); ctx.beginPath(); ctx.rect(L, TT, R - L, pb - TT); ctx.clip();
    ctx.beginPath();
    hist.forEach((h, i) => { const x = X(h.t), y = YP(h.ask); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    for (let i = hist.length - 1; i >= 0; i--) ctx.lineTo(X(hist[i].t), YP(hist[i].bid));
    ctx.closePath(); ctx.fillStyle = COL.gold; ctx.globalAlpha = a * .2; ctx.fill(); ctx.globalAlpha = a;
    ctx.strokeStyle = COL.gold; ctx.lineWidth = 1.3;
    ['ask', 'bid'].forEach(k => { ctx.beginPath(); hist.forEach((h, i) => { const x = X(h.t), y = YP(h[k]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); });
    ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.8; ctx.beginPath();
    hist.forEach((h, i) => { const x = X(h.t), y = YP(h.V); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke();
    // fills
    s.fills.forEach(f => {
      const x = X(f.t), buy = f.side === 'buy', y = YP(f.price), r = f.informed ? 6.5 : 4.5;
      ctx.fillStyle = buy ? COL.bid : COL.ask; ctx.beginPath();
      if (buy) { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * .8); ctx.lineTo(x - r, y + r * .8); } else { ctx.moveTo(x - r, y - r * .8); ctx.lineTo(x + r, y - r * .8); ctx.lineTo(x, y + r); }
      ctx.closePath(); ctx.fill();
      if (f.informed) { ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, r + 4, 0, 7); ctx.stroke(); }
    });
    s.fills.forEach(f => { if (f.edge < -6) T(money(f.edge), X(f.t) + 8, YP(f.price) + (f.side === 'buy' ? 16 : -10), '700 11px ' + MONO, COL.ask); });
    SB.pulse.forEach(p => {
      const k = p.age / .7; ctx.globalAlpha = a * (1 - k); ctx.strokeStyle = p.f.informed ? COL.ink : (p.f.side === 'buy' ? COL.bid : COL.ask); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(p.f.t), YP(p.f.price), 6 + 14 * easeOut(k), 0, 7); ctx.stroke();
    });
    ctx.globalAlpha = a; ctx.restore();
    // now marker
    if (!s.done || SB.running) { ctx.strokeStyle = COL.ink; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(nowT) + .5, TT); ctx.lineTo(X(nowT) + .5, ne); ctx.stroke(); }
    const last = hist[hist.length - 1];
    T('ask ' + px(last.ask), R - 6, clamp(YP(last.ask) - 7, TT + 22, pb - 6), '600 11px ' + MONO, COL.ask, 'right');
    T('bid ' + px(last.bid), R - 6, clamp(YP(last.bid) + 14, TT + 22, pb - 4), '600 11px ' + MONO, COL.bid, 'right');
    // inventory
    const maxInv = Math.max(600, s.maxInv * 1.15), zy = (ib + ie) / 2, ih = (ie - ib) / 2 - 3;
    ctx.strokeStyle = COL.ink; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L, Math.round(zy) + .5); ctx.lineTo(R, Math.round(zy) + .5); ctx.stroke();
    for (let i = 1; i < hist.length; i++) {
      const h = hist[i], x0 = X(hist[i - 1].t), x1 = X(h.t), v = h.inv / maxInv * ih;
      ctx.fillStyle = h.inv >= 0 ? COL.bid : COL.ask; ctx.globalAlpha = a * .75; ctx.fillRect(x0, v >= 0 ? zy - v : zy, x1 - x0 + .5, Math.abs(v));
    }
    ctx.globalAlpha = a;
    T(sh(last.inv) + ' sh', R - 6, ib + 12, '600 11px ' + MONO, last.inv >= 0 ? COL.bid : COL.ask, 'right');
    // pnl
    let pmin = -20, pmax = 20; hist.forEach(h => { pmin = Math.min(pmin, h.pnl); pmax = Math.max(pmax, h.pnl); });
    const pad = (pmax - pmin) * .1, YN = v => ne - 4 - (v - (pmin - pad)) / ((pmax + pad) - (pmin - pad)) * (ne - nb - 8);
    ctx.strokeStyle = COL.rule; ctx.beginPath(); ctx.moveTo(L, Math.round(YN(0)) + .5); ctx.lineTo(R, Math.round(YN(0)) + .5); ctx.stroke();
    T('$0', L - 6, YN(0), '10.5px ' + MONO, COL.muted, 'right', 'middle');
    ctx.strokeStyle = last.pnl >= 0 ? COL.bid : COL.ask; ctx.lineWidth = 2.2; ctx.beginPath();
    hist.forEach((h, i) => { const x = X(h.t), y = YN(h.pnl); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke();
    T(money(last.pnl, true), R - 6, clamp(YN(last.pnl) - 8, nb + 22, ne - 4), '700 13px ' + MONO, last.pnl >= 0 ? COL.bid : COL.ask, 'right');
    ctx.globalAlpha = 1;
  }
  function sbHud() {
    const s = SB.sim;
    if (!s) return [
      { l: 'Profit & loss', v: '$0.00', s: 'press run' },
      { l: 'Fills', v: '0', s: '100 shares each' },
      { l: 'Inventory', v: '0 sh', s: 'flat', g: 0 },
      { l: 'Time left', v: '15.0 s', s: SB.regime === 'calm' ? 'calm tape' : 'jumpy tape' }
    ];
    const h = s.hist[s.hist.length - 1], left = Math.max(0, 15 - (SB.running ? s.t + SB.acc : s.t));
    return [
      { l: 'Profit & loss', v: money(h.pnl, true), s: 'marked at true value', cls: h.pnl > 0.004 ? 'pos' : h.pnl < -0.004 ? 'neg' : '' },
      { l: 'Fills', v: String(s.fills.length), s: `${s.nI} picked off` },
      { l: 'Inventory', v: sh(h.inv) + ' sh', s: h.inv > 0 ? 'long' : h.inv < 0 ? 'short' : 'flat', g: h.inv / 1000 },
      { l: 'Time left', v: left.toFixed(1) + ' s', s: SB.finished ? 'finished' : SB.regime === 'calm' ? 'calm tape' : 'jumpy tape' }
    ];
  }

  /* =========================================================
     Chapter configuration, controls
     ========================================================= */
  const CH = {
    1: { kicker: 'Chapter 1 \u00B7 The Illusion of \u201CThe Price\u201D', scene: 0, caption: 'Two orders that would match miss each other by a second or two. Each waits three seconds, then leaves.' },
    2: { kicker: 'Chapter 2 \u00B7 The Limit Order Book', scene: 1, caption: 'Teal bids stack below, coral asks above. The gap between the best of each is the spread.' },
    3: { kicker: 'Chapter 3 \u00B7 Enter the Market Maker', scene: 1, caption: 'The maker quotes 1\u00A2 either side of fair value. Every random buyer and seller pays it a little.' },
    4: { kicker: 'Chapter 4 \u00B7 Inventory Risk', scene: 1, caption: 'Inject a wave of sellers and watch the maker\u2019s inventory pile up and its quotes slide down.' },
    5: { kicker: 'Chapter 5 \u00B7 Adverse Selection', scene: 1, caption: 'Break the news and see who gets to the stale quote first.' },
    6: { kicker: 'Chapter 6 \u00B7 Be the Market Maker', scene: 2, caption: 'Set your spread and skew in the panel, then run the tape.' }
  };
  const sceneA = [new Sm(1, 7), new Sm(0, 7), new Sm(0, 7)];

  function btn(label, cls, fn, id) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ' + (cls || ''); b.textContent = label; if (id) b.id = id;
    b.addEventListener('click', fn); return b;
  }
  function seg(items, current, fn) {
    const w = document.createElement('div'); w.className = 'chip'; w.setAttribute('role', 'group');
    items.forEach(([val, label]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.setAttribute('aria-pressed', String(val === current));
      b.addEventListener('click', () => { fn(val); $$('button', w).forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
      w.appendChild(b);
    });
    return w;
  }
  function buildControls(n) {
    ctrlEl.innerHTML = '';
    if (n === 1) {
      ctrlEl.append(btn('Send a buyer', 'buy', () => tlSpawn('buy', true)), btn('Send a seller', 'sell', () => tlSpawn('sell', true)));
      const hint = document.createElement('span'); hint.className = 'legend'; hint.innerHTML = '<span>Within 3 s of each other, they trade.</span>'; ctrlEl.append(hint);
    } else if (n === 2) {
      ctrlEl.append(btn('Buy 300 now', 'buy', () => marketOrder('buy', 300)), btn('Buy 1,000 now', 'buy', () => marketOrder('buy', 1000)), btn('Sell 1,000 now', 'sell', () => marketOrder('sell', 1000)));
    } else if (n === 3) {
      ctrlEl.append(btn('Send a buyer', 'buy', () => sendOrder('buy', { onArrive: onOrdinary('buy') })), btn('Send a seller', 'sell', () => sendOrder('sell', { onArrive: onOrdinary('sell') })));
      const t = btn('Auto flow: on', '', () => { LD.flowOn = !LD.flowOn; t.textContent = 'Auto flow: ' + (LD.flowOn ? 'on' : 'off'); t.setAttribute('aria-pressed', String(LD.flowOn)); });
      t.setAttribute('aria-pressed', String(LD.flowOn)); ctrlEl.append(t);
    } else if (n === 4) {
      ctrlEl.append(btn('Inject a sell wave \u00D78', 'sell', () => { LD.waveLeft += 8; }));
      const t = btn('Skew quotes: on', '', () => { LD.skewOn = !LD.skewOn; t.textContent = 'Skew quotes: ' + (LD.skewOn ? 'on' : 'off'); t.setAttribute('aria-pressed', String(LD.skewOn)); });
      t.setAttribute('aria-pressed', String(LD.skewOn));
      ctrlEl.append(t, btn('Reset', 'ghost', () => { ldEnter(4); setCaption(CH[4].caption); }));
    } else if (n === 5) {
      ctrlEl.append(seg([[20, 'Calm day \u00B7 20\u00A2 news'], [60, 'Wild day \u00B7 60\u00A2 news']], LD.news.E, v => { LD.news.E = v; ldEnter(5); setCaption(`News size set to ${v}\u00A2. Press the button to break it.`); }));
      const b = btn(LD.news.state === 'done' ? 'Replay the news' : 'Break the news', 'primary', runNews, 'newsBtn'); ctrlEl.append(b);
    } else {
      const lg = document.createElement('div'); lg.className = 'legend';
      lg.innerHTML = '<span><i class="line"></i>true price</span><span><i class="band"></i>your bid &amp; ask</span><span><i class="up"></i>you bought</span><span><i class="dn"></i>you sold</span><span><i class="ring"></i>picked off</span>';
      ctrlEl.append(lg);
    }
  }
  function syncControls() { const b = $('#newsBtn'); if (b) b.textContent = LD.news.state === 'done' ? 'Replay the news' : 'Break the news'; }

  function enter(n) {
    active = n;
    $$('#chapterNav button').forEach(b => b.setAttribute('aria-current', String(+b.dataset.go === n)));
    kickerEl.textContent = CH[n].kicker;
    if (n >= 2 && n <= 5) ldEnter(n);
    buildControls(n);
    setCaption(CH[n].caption);
    if (n === 1 || n === 6) { LD.parts.length = 0; LD.floats.length = 0; LD.timers.length = 0; LD.waveLeft = 0; banner(''); }
    sceneA.forEach((s, i) => s.set(CH[n].scene === i ? 1 : 0));
  }

  /* pointer interaction on the ladder */
  cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); LD.pointer = { x: e.clientX - r.left, y: e.clientY - r.top }; });
  cv.addEventListener('pointerleave', () => { LD.pointer = null; LD.hover = null; });
  cv.addEventListener('pointerdown', e => { const r = cv.getBoundingClientRect(); LD.pointer = { x: e.clientX - r.left, y: e.clientY - r.top }; });

  /* sandbox panel wiring */
  const spreadIn = $('#spread'), skewIn = $('#skew');
  function syncPanel() {
    SB.spread = +spreadIn.value; SB.skew = +skewIn.value;
    $('#spreadOut').textContent = SB.spread + '\u00A2';
    $('#skewOut').textContent = SB.skew + '\u00A2 per 100 sh';
    if (SB.running && SB.sim) { SB.sim.h = Math.max(.5, SB.spread / 2); SB.sim.opts.skew = SB.skew; }
  }
  spreadIn.addEventListener('input', syncPanel); skewIn.addEventListener('input', syncPanel);
  $$('input[name=regime]').forEach(i => i.addEventListener('change', () => { SB.regime = i.value; SB.sim = null; SB.finished = false; SB.running = false; $('#run').textContent = 'Run 15 seconds'; $('#result').innerHTML = '<p class="result-empty">Your P&amp;L, fills and inventory will play out in the graph.</p>'; }));
  $('#run').addEventListener('click', sbStart);
  $('#ff').addEventListener('click', sbFast);
  $('#shuffle').addEventListener('click', () => { SB.seed++; SB.sim = null; SB.finished = false; $('#result').innerHTML = `<p class="result-empty">New tape #${SB.seed - 6}. Same rules, different luck.</p>`; setCaption('A new order tape is loaded. Press run.'); });
  syncPanel();

  /* =========================================================
     Scroll choreography
     ========================================================= */
  const steps = $$('.step'), scrolly = $('#scrolly'), stage = $('#stage'), nav = $('#nav'), progressEl = $('#progress');
  const isMobile = () => window.matchMedia('(max-width: 899px)').matches;
  function triggerY() {
    const nb = nav.getBoundingClientRect().height, vh = window.innerHeight;
    if (isMobile()) return stage.getBoundingClientRect().bottom + 36;
    return nb + (vh - nb) * 0.5;
  }
  let ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const ty = triggerY(); let idx = 0;
      steps.forEach((s, i) => { if (s.getBoundingClientRect().top <= ty) idx = i; });
      steps.forEach((s, i) => s.classList.toggle('is-active', i === idx));
      if (idx + 1 !== active) enter(idx + 1);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      progressEl.style.transform = `scaleX(${max > 0 ? clamp(window.scrollY / max, 0, 1) : 0})`;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);

  function jump(n) {
    const beh = reduce ? 'auto' : 'smooth';
    if (n === 0) { window.scrollTo({ top: 0, behavior: beh }); return; }
    const el = steps[n - 1], r = el.getBoundingClientRect(), top = r.top + window.scrollY;
    let y;
    if (isMobile()) y = top - stage.getBoundingClientRect().height - nav.getBoundingClientRect().height + 2;
    else if (r.height > window.innerHeight * 0.95) y = top - nav.getBoundingClientRect().height - 8;
    else y = top + r.height / 2 - triggerY();
    // land just past the step's top so it becomes the active one
    window.scrollTo({ top: Math.max(0, y + (isMobile() ? 4 : 2)), behavior: beh });
    el.setAttribute('tabindex', '-1');
  }
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-go]'); if (!a) return;
    e.preventDefault(); jump(+a.dataset.go);
  });

  /* ---------- main loop ---------- */
  let stageVisible = true, lastT = performance.now();
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { stageVisible = es[0].isIntersecting; }, { rootMargin: '100px' }).observe(stage);
  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    sceneA.forEach(s => s.tick(dt));
    if (stageVisible) {
      if (sceneA[0].v > .01 || active === 1) tlUpdate(dt);
      if (sceneA[1].v > .01 || (active >= 2 && active <= 5)) ldUpdate(dt);
      if (sceneA[2].v > .01 || active === 6) sbUpdate(dt);
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H);
      if (sceneA[0].v > .01) tlDraw(sceneA[0].v);
      if (sceneA[1].v > .01) ldDraw(sceneA[1].v);
      if (sceneA[2].v > .01) sbDraw(sceneA[2].v);
      setHud(active === 1 ? tlHud() : active === 6 ? sbHud() : ldHud());
    }
    requestAnimationFrame(frame);
  }
  enter(1); onScroll();
  requestAnimationFrame(frame);

  // small hook for tests / curious readers
  window.__essay = { jump, enter, LD, TL, SB, marketOrder, runNews, sbFast };
})();
