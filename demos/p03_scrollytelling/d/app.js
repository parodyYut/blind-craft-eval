(function () {
  'use strict';

  /* ------------------------------------------------------------------ utils */
  var NS = 'http://www.w3.org/2000/svg';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var rmq = window.matchMedia('(prefers-reduced-motion: reduce)');
  var reduced = function () { return rmq.matches; };
  var clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };
  var easeIO = function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  var C = { ink: 'var(--ink)', muted: 'var(--muted)', rule: 'var(--rule)', teal: 'var(--teal)', tealSoft: 'var(--teal-soft)', coral: 'var(--coral)', coralSoft: 'var(--coral-soft)', amber: 'var(--amber)', amberSoft: 'var(--amber-soft)', card: 'var(--card)', paper2: 'var(--paper2)' };

  function S(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    if (attrs) for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function T(parent, x, y, str, cls, anchor, extra) {
    var n = S('text', { x: x, y: y, 'class': cls || 't-body' }, parent);
    if (anchor) n.setAttribute('text-anchor', anchor);
    if (extra) for (var k in extra) n.setAttribute(k, extra[k]);
    n.textContent = str;
    return n;
  }
  function usd(cents, d) { return '$' + (cents / 100).toFixed(d == null ? 2 : d); }
  function sgn(d) { var r = Math.round(d); return (r < 0 ? '\u2212' : '+') + '$' + Math.abs(r); }
  function cls(d) { return Math.round(d) < 0 ? 'neg' : 'pos'; }
  function restart(el, c) { el.classList.remove(c); void el.getBoundingClientRect(); el.classList.add(c); }
  function setText(el, s) { if (el && el.textContent !== s) el.textContent = s; }
  function fillProb(e) { return e <= 2 ? 1 : Math.exp(-(e - 2) / 2.5); }

  /* ------------------------------------------------------------------ stage */
  var svg = $('#svg'), canvas = $('#stageCanvas');
  var W = 0, H = 0;
  var scenes = {};
  var curStep = null, curScene = null, prevStep = null, inView = false;
  var stepEls = $$('.step');

  function measure() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return false;
    W = w; H = h;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    return true;
  }
  function relayout() {
    if (!measure()) return;
    for (var k in scenes) scenes[k].layout();
  }

  /* ====================================================== SCENE 1: no price */
  function makeS1() {
    var g = S('g', { 'class': 'scene', id: 'scene-s1' }, svg);
    var TMAX = 6.2, B0 = 0.4, DUR = 1.4;
    var st = { t: TMAX, seller: 2.6, play: false };
    var L = {}, el = {};
    var px = function (t) { return L.x0 + (t / TMAX) * (L.x1 - L.x0); };
    var onChange = null;

    function layout() {
      g.textContent = '';
      var mob = W < 520, pad = mob ? 16 : 36, bh = mob ? 30 : 42;
      var stripBottom = pad + (mob ? 50 : 56) + (mob ? 32 : 38);
      var yB0 = Math.max(H * 0.4, stripBottom + bh / 2 + 34);
      L = { mob: mob, pad: pad, bh: bh, x0: pad, x1: W - pad, yB: yB0, yS: yB0 + Math.max(mob ? 78 : 130, H * 0.22), yAx: H * (mob ? 0.86 : 0.84) };
      el.status = T(g, pad, pad + 10, '', 't-label');
      var by = pad + (mob ? 50 : 56), bhh = mob ? 32 : 38;
      S('rect', { x: pad, y: by, width: W - 2 * pad, height: bhh, rx: 4, fill: 'none', stroke: C.rule, 'stroke-dasharray': '4 3' }, g);
      T(g, pad + 10, by + bhh / 2 + 4, mob ? 'BOOK' : 'ORDER BOOK', 't-label');
      S('line', { x1: W / 2 + (mob ? 20 : 40), x2: W / 2 + (mob ? 20 : 40), y1: by + 6, y2: by + bhh - 6, stroke: C.rule }, g);
      el.bkBid = T(g, W / 2 + (mob ? 8 : 28), by + bhh / 2 + 4, '', 't-small', 'end');
      el.bkAsk = T(g, W / 2 + (mob ? 32 : 52), by + bhh / 2 + 4, '', 't-small', 'start');
      T(g, W - pad, pad + 10, 'THE PRICE', 't-label', 'end');
      el.price = T(g, W - pad, pad + 42, '\u2014', 't-big', 'end');
      // lanes
      [['B', L.yB, 'BUYER  \u00b7  pays up to $50.10', 't-label t-bid'], ['S', L.yS, 'SELLER  \u00b7  accepts $49.90 or more', 't-label t-ask']].forEach(function (a) {
        S('rect', { x: pad, y: a[1] - bh / 2 - 7, width: W - 2 * pad, height: bh + 14, rx: 4, fill: C.paper2, opacity: 0.55 }, g);
        T(g, pad + 2, a[1] - bh / 2 - 14, a[3] === undefined ? '' : a[2], a[3]);
      });
      // axis
      S('line', { x1: L.x0, x2: L.x1, y1: L.yAx, y2: L.yAx, stroke: C.ink, 'stroke-width': 1 }, g);
      for (var s = 0; s <= 6; s += (mob ? 2 : 1)) {
        S('line', { x1: px(s), x2: px(s), y1: L.yAx, y2: L.yAx + 6, stroke: C.ink }, g);
        T(g, px(s), L.yAx + 22, s + ' s', 't-small', 'middle');
      }
      T(g, L.x1, L.yAx + 42, mob ? 'time \u2192' : 'time, in seconds \u2192', 't-small', 'end');
      // overlap highlight, gap bracket
      el.ov = S('rect', { rx: 3, fill: C.ink, 'fill-opacity': 0.12, stroke: C.ink, 'stroke-dasharray': '4 3', 'stroke-width': 1.2, opacity: 0 }, g);
      el.ovTxt = T(g, 0, 0, 'HANDSHAKE', 't-label', 'middle');
      el.ovTxt.setAttribute('opacity', 0);
      el.gap = S('g', { opacity: 0 }, g);
      el.gapLine = S('line', { stroke: C.ink, 'stroke-width': 1.5, 'stroke-dasharray': '2 3' }, el.gap);
      el.gapA = S('line', { stroke: C.ink, 'stroke-width': 1.5 }, el.gap);
      el.gapB = S('line', { stroke: C.ink, 'stroke-width': 1.5 }, el.gap);
      el.gapTxt = T(el.gap, 0, 0, '', 't-num', 'middle');
      // bars
      el.buyer = S('rect', { rx: 6, height: bh, y: L.yB - bh / 2, 'stroke-width': 2 }, g);
      el.seller = S('rect', { rx: 6, height: bh, y: L.yS - bh / 2, 'stroke-width': 2, 'class': 'draggable', tabindex: -1 }, g);
      el.grip = S('g', { 'pointer-events': 'none' }, g);
      for (var i = -1; i <= 1; i++) S('line', { x1: i * 4, x2: i * 4, y1: -6, y2: 6, stroke: C.coral, 'stroke-width': 1.5, 'stroke-linecap': 'round' }, el.grip);
      el.hint = T(g, 0, L.yS + bh / 2 + 22, mob ? '\u2194 drag me' : '\u2194 drag the seller', 't-small t-ask', 'start');
      // playhead
      el.ph = S('line', { y1: L.yB - bh / 2 - 26, y2: L.yAx, stroke: C.amber, 'stroke-width': 2 }, g);
      el.phTxt = T(g, 0, L.yB - bh / 2 - 30, mob ? '' : 'now', 't-label t-amber', 'middle');
      // pointer drag
      el.seller.addEventListener('pointerdown', function (e) {
        var r = svg.getBoundingClientRect();
        var cx = e.clientX - r.left;
        var startT = ((cx - L.x0) / (L.x1 - L.x0)) * TMAX;
        var off = startT - st.seller;
        el.seller.setPointerCapture(e.pointerId);
        function move(ev) {
          var c = ev.clientX - svg.getBoundingClientRect().left;
          var t = ((c - L.x0) / (L.x1 - L.x0)) * TMAX - off;
          api.setSeller(Math.round(t * 10) / 10, true);
        }
        function up(ev) { el.seller.removeEventListener('pointermove', move); el.seller.removeEventListener('pointerup', up); el.seller.removeEventListener('pointercancel', up); }
        el.seller.addEventListener('pointermove', move);
        el.seller.addEventListener('pointerup', up);
        el.seller.addEventListener('pointercancel', up);
        e.preventDefault();
      });
      render();
    }

    function barState(r, kind, t, a, b) {
      var col = kind === 'bid' ? C.teal : C.coral, soft = kind === 'bid' ? C.tealSoft : C.coralSoft;
      r.setAttribute('x', px(a)); r.setAttribute('width', px(b) - px(a));
      r.setAttribute('stroke', col);
      if (t < a) { r.setAttribute('fill', 'none'); r.setAttribute('stroke-dasharray', '5 4'); r.setAttribute('opacity', 0.9); }
      else if (t <= b) { r.setAttribute('fill', col); r.setAttribute('stroke-dasharray', 'none'); r.setAttribute('opacity', 1); }
      else { r.setAttribute('fill', soft); r.setAttribute('stroke-dasharray', 'none'); r.setAttribute('opacity', 1); }
    }

    function render() {
      if (!el.buyer) return;
      var t = st.t, b0 = B0, b1 = B0 + DUR, s0 = st.seller, s1 = s0 + DUR;
      barState(el.buyer, 'bid', t, b0, b1);
      barState(el.seller, 'ask', t, s0, s1);
      var gx = px(s0 + DUR / 2);
      el.grip.setAttribute('transform', 'translate(' + gx + ',' + L.yS + ')');
      el.hint.setAttribute('x', px(s0));
      var ov0 = Math.max(b0, s0), ov1 = Math.min(b1, s1), has = ov1 > ov0 + 0.001;
      var traded = has && t >= ov0;
      var bH = t >= b0 && t <= b1, sH = t >= s0 && t <= s1;
      var msg;
      if (traded && bH && sH) msg = 'BOTH HERE: TRADE';
      else if (bH) msg = '1 buyer waiting. No one to sell to.';
      else if (sH) msg = '1 seller waiting. No one to buy from.';
      else if (t < 0.02) msg = 'Nobody here yet.';
      else if (t >= TMAX - 0.02) msg = has ? 'Trade printed.' : 'Empty again. No trade.';
      else msg = 'Nobody here.';
      if (L.mob && msg.length > 26) msg = bH ? '1 buyer waiting.' : sH ? '1 seller waiting.' : msg;
      setText(el.status, msg);
      setText(el.bkBid, bH ? 'bid $50.10' : 'no bids');
      setText(el.bkAsk, sH ? 'ask $49.90' : 'no asks');
      el.bkBid.setAttribute('class', 't-small' + (bH ? ' t-bid' : '')); el.bkAsk.setAttribute('class', 't-small' + (sH ? ' t-ask' : ''));
      el.bkBid.style.fontWeight = bH ? 700 : 500; el.bkAsk.style.fontWeight = sH ? 700 : 500;
      setText(el.price, traded ? '$50.00' : '\u2014');
      el.price.setAttribute('fill', traded ? 'var(--teal-ink)' : 'var(--muted)');
      // overlap highlight
      var showOv = has && t >= ov0;
      var oEnd = Math.min(t, ov1);
      el.ov.setAttribute('opacity', showOv ? 1 : 0);
      if (has) {
        el.ov.setAttribute('x', px(ov0)); el.ov.setAttribute('width', Math.max(0, px(oEnd) - px(ov0)));
        el.ov.setAttribute('y', L.yB - L.bh / 2 - 4); el.ov.setAttribute('height', L.yS - L.yB + L.bh + 8);
        el.ovTxt.setAttribute('x', (px(ov0) + px(ov1)) / 2); el.ovTxt.setAttribute('y', (L.yB + L.yS) / 2 + 4);
        el.ovTxt.setAttribute('opacity', showOv && t >= ov1 - 0.01 ? 1 : 0);
      } else el.ovTxt.setAttribute('opacity', 0);
      // gap bracket
      var showGap = !has && t >= s0 && s0 > b1;
      el.gap.setAttribute('opacity', showGap ? 1 : 0);
      if (!has && s0 > b1) {
        var ym = (L.yB + L.yS) / 2, xa = px(b1), xb = px(s0);
        el.gapLine.setAttribute('x1', xa); el.gapLine.setAttribute('x2', xb); el.gapLine.setAttribute('y1', ym); el.gapLine.setAttribute('y2', ym);
        el.gapA.setAttribute('x1', xa); el.gapA.setAttribute('x2', xa); el.gapA.setAttribute('y1', ym - 5); el.gapA.setAttribute('y2', ym + 5);
        el.gapB.setAttribute('x1', xb); el.gapB.setAttribute('x2', xb); el.gapB.setAttribute('y1', ym - 5); el.gapB.setAttribute('y2', ym + 5);
        el.gapTxt.setAttribute('x', (xa + xb) / 2); el.gapTxt.setAttribute('y', ym - 9);
        setText(el.gapTxt, 'missed by ' + (s0 - b1).toFixed(1) + ' s');
      }
      // playhead
      var show = st.play || t < TMAX - 0.01;
      el.ph.setAttribute('opacity', show ? 1 : 0); el.phTxt.setAttribute('opacity', show ? 1 : 0);
      el.ph.setAttribute('x1', px(t)); el.ph.setAttribute('x2', px(t)); el.phTxt.setAttribute('x', px(t));
      el.hint.setAttribute('opacity', st.play ? 0 : 1);
    }

    function readout() {
      var b1 = B0 + DUR, s0 = st.seller;
      var out;
      if (s0 <= b1) out = '<b class="pos">Overlap!</b> Both are in the market at once, so they trade. Print: <b>$50.00</b>.';
      else out = '<b class="neg">Missed by ' + (s0 - b1).toFixed(1) + ' s.</b> No trade, so no price.';
      if (onChange) onChange(out, s0);
    }

    var api = {
      g: g, layout: layout,
      onChange: function (f) { onChange = f; },
      setSeller: function (v, fromDrag) {
        st.seller = clamp(v, 0, 4.4); st.t = TMAX; st.play = false; render(); readout();
        var s = $('#sellerStart'); if (s) s.value = st.seller; setText($('#sellerOut'), st.seller.toFixed(1) + ' s');
      },
      replay: function () { st.t = 0; st.play = !reduced(); if (reduced()) st.t = TMAX; render(); },
      enter: function (id) {
        if (id === '1a') api.replay(); else { st.t = TMAX; st.play = false; render(); }
        readout();
      },
      frame: function (now, dt) {
        if (!st.play) return;
        st.t += (dt / 1000) * (TMAX / 5);
        if (st.t >= TMAX) { st.t = TMAX; st.play = false; }
        render();
      }
    };
    return api;
  }

  /* ====================================================== SCENE 2: the book */
  function makeS2() {
    var g = S('g', { 'class': 'scene', id: 'scene-s2' }, svg);
    var P_TOP = 5006, ROWS = 13;
    var lv = {};            // price -> array of {el}
    var L = {}, ann = {}, gB, gA, labels = {}, tags = {};
    var onRead = null;
    function freshCounts() {
      return { 5002: 3, 5003: 4, 5004: 5, 5005: 3, 5006: 6, 4998: 3, 4997: 4, 4996: 5, 4995: 3, 4994: 6 };
    }
    var counts = freshCounts();
    var yOf = function (p) { return L.top + (P_TOP - p) * L.rh; };
    var isAsk = function (p) { return p >= 5001; };

    function pos(b, p, k) {
      var bh = L.rh - 5;
      b.el.style.transform = 'translate(' + (L.x0 + k * L.pitch) + 'px,' + (yOf(p) + (L.rh - bh) / 2) + 'px)';
    }
    function build(animate) {
      gB.textContent = '';
      lv = {};
      var rank = 0;
      Object.keys(counts).forEach(function (key) {
        var p = +key, n = counts[key], arr = [];
        for (var k = 0; k < n; k++) {
          var r = S('rect', { width: L.bw, height: L.rh - 5, rx: 3, 'class': 'blk', fill: isAsk(p) ? C.coral : C.teal }, gB);
          var b = { el: r };
          arr.push(b);
          pos(b, p, k);
          if (animate && !reduced()) {
            r.classList.add('pre');
            r.style.transitionDelay = (rank++ * 16) + 'ms';
            (function (rr) { requestAnimationFrame(function () { requestAnimationFrame(function () { rr.classList.remove('pre'); }); }); })(r);
            setTimeout((function (rr) { return function () { rr.style.transitionDelay = ''; }; })(r), 900);
          }
        }
        lv[p] = arr;
      });
      update();
    }
    function layout() {
      g.textContent = '';
      var mob = W < 520, pad = mob ? 14 : 30;
      var top = mob ? 34 : 50, bot = mob ? 30 : 48;
      var rh = Math.min(mob ? 28 : 44, (H - top - bot) / ROWS);
      var used = rh * ROWS;
      top += Math.max(0, (H - top - bot - used) / 2);
      var x0 = pad + (mob ? 54 : 66);
      var annW = mob ? 70 : 120;
      var bw = clamp((W - x0 - pad - annW - (mob ? 30 : 150)) / 6 - 3, 14, mob ? 27 : 54);
      L = { mob: mob, pad: pad, top: top, rh: rh, x0: x0, bw: bw, pitch: bw + 3, xb: W - pad - annW + 8 };
      // rows
      for (var p = P_TOP; p >= P_TOP - ROWS + 1; p--) {
        var y = yOf(p);
        if ((P_TOP - p) % 2 === 0) S('rect', { x: pad, y: y, width: W - 2 * pad, height: rh, fill: C.paper2, opacity: 0.4 }, g);
        T(g, x0 - 10, y + rh / 2 + 4, usd(p), 't-small' + (p >= 5002 ? ' t-ask' : p <= 4998 ? ' t-bid' : ''), 'end');
      }
      T(g, x0, top - (mob ? 12 : 16), mob ? 'ASKS \u00b7 selling' : 'ASKS \u00b7 waiting to sell', 't-label t-ask');
      T(g, x0, top + used + (mob ? 20 : 26), mob ? 'BIDS \u00b7 buying' : 'BIDS \u00b7 waiting to buy', 't-label t-bid');
      // legend
      var lx = W - pad;
      T(g, lx, top - (mob ? 12 : 16), mob ? '= 100 shares' : '= one order, 100 shares', 't-small', 'end');
      S('rect', { x: lx - (mob ? 98 : 168) , y: top - (mob ? 22 : 26), width: 12, height: 10, rx: 2, fill: C.muted, opacity: 0.55 }, g);
      // level totals
      labels = {};
      Object.keys(freshCounts()).forEach(function (k) { labels[k] = T(g, x0, yOf(+k) + rh / 2 + 4, '', 't-small'); });
      gB = S('g', {}, g);
      // spread bracket + mid line
      ann.spread = S('rect', { x: L.xb, width: 3, rx: 1.5, fill: C.ink, 'class': 'spread-rect' }, g);
      ann.capA = S('rect', { x: L.xb - 5, width: 13, height: 2, fill: C.ink, 'class': 'spread-rect' }, g);
      ann.capB = S('rect', { x: L.xb - 5, width: 13, height: 2, fill: C.ink, 'class': 'spread-rect' }, g);
      ann.sg = S('g', { 'class': 'mid-line' }, g);
      T(ann.sg, L.xb + 14, -2, 'SPREAD', 't-label', 'start');
      ann.sTxt = T(ann.sg, L.xb + 14, 16, '', 't-num', 'start');
      ann.mg = S('g', { 'class': 'mid-line' }, g);
      S('line', { x1: x0 - 4, x2: L.xb - 2, y1: 0, y2: 0, stroke: C.ink, 'stroke-dasharray': '5 4', 'stroke-width': 1.5 }, ann.mg);
      ann.mTxt = T(ann.mg, x0 + 2, -7, '', 't-num');
      build(false);
    }
    function update() {
      var asks = [], bids = [];
      Object.keys(lv).forEach(function (k) { var p = +k; if (lv[p].length) { (isAsk(p) ? asks : bids).push(p); } });
      var ba = asks.length ? Math.min.apply(null, asks) : null, bb = bids.length ? Math.max.apply(null, bids) : null;
      Object.keys(labels).forEach(function (k) {
        var p = +k, n = lv[p] ? lv[p].length : 0, t = labels[k];
        t.setAttribute('x', L.x0 + n * L.pitch + 6);
        var s = n ? (n * 100) + ' sh' : '';
        if (p === ba) s += (L.mob ? '  \u25c0 best ask' : '  \u25c0 best ask'); if (p === bb) s += '  \u25c0 best bid';
        setText(t, s);
        t.setAttribute('class', 't-small' + (p === ba ? ' t-ask' : p === bb ? ' t-bid' : ''));
        t.style.fontWeight = (p === ba || p === bb) ? 700 : 500;
      });
      var vis = ba != null && bb != null;
      ann.spread.style.opacity = ann.capA.style.opacity = ann.capB.style.opacity = vis ? 1 : 0;
      ann.sg.style.opacity = ann.mg.style.opacity = vis ? 1 : 0;
      if (!vis) return;
      var ya = yOf(ba) + L.rh / 2, yb = yOf(bb) + L.rh / 2, mid = (ba + bb) / 2, ym = (ya + yb) / 2;
      ann.spread.setAttribute('y', ya); ann.spread.setAttribute('height', yb - ya);
      ann.capA.setAttribute('y', ya - 1); ann.capB.setAttribute('y', yb - 1);
      ann.sg.style.transform = 'translate(0px,' + ym + 'px)';
      ann.mg.style.transform = 'translate(0px,' + ym + 'px)';
      setText(ann.sTxt, (ba - bb) + '\u00a2');
      setText(ann.mTxt, 'mid-price ' + usd(mid, mid % 1 ? 3 : 2));
    }

    function take(side, n) {
      var prices = Object.keys(lv).map(Number).filter(function (p) { return side === 'buy' ? isAsk(p) : !isAsk(p); });
      prices.sort(function (a, b) { return side === 'buy' ? a - b : b - a; });
      var got = 0, cost = 0, first = null, last = null;
      for (var i = 0; i < prices.length && got < n; i++) {
        var p = prices[i];
        while (lv[p].length && got < n) {
          var b = lv[p].shift(); got++; cost += p; if (first == null) first = p; last = p;
          b.el.classList.add('gone');
          var m = /translate\(([-\d.]+)px,([-\d.]+)px\)/.exec(b.el.style.transform);
          if (m && !reduced()) b.el.style.transform = 'translate(' + (+m[1] + (side === 'buy' ? 46 : 46)) + 'px,' + m[2] + 'px)';
          setTimeout((function (el) { return function () { el.remove(); }; })(b.el), 600);
          counts[p] = lv[p].length;
        }
        lv[p].forEach(function (bb, k) { pos(bb, p, k); });
      }
      update();
      return { n: got, avg: got ? cost / got : 0, first: first, last: last };
    }
    function mid() {
      var asks = [], bids = [];
      Object.keys(lv).forEach(function (k) { var p = +k; if (lv[p].length) { (isAsk(p) ? asks : bids).push(p); } });
      if (!asks.length || !bids.length) return null;
      return (Math.min.apply(null, asks) + Math.max.apply(null, bids)) / 2;
    }

    var api = {
      g: g, layout: layout,
      onRead: function (f) { onRead = f; },
      reset: function (animate) { counts = freshCounts(); build(animate !== false); if (onRead) onRead('Book refilled. Nothing traded yet.'); },
      trade: function (side, n) {
        var m0 = mid();
        var r = take(side, n);
        if (!r.n) { if (onRead) onRead('<b>The book is empty on that side.</b> Refill it.'); return; }
        var m1 = mid();
        var ref = m0;
        var over = side === 'buy' ? r.avg - ref : ref - r.avg;
        var verb = side === 'buy' ? 'Bought' : 'Sold';
        var txt = '<b>' + verb + ' ' + (r.n * 100) + ' sh</b> at an average <b>' + usd(r.avg, 3) + '</b>. ';
        txt += 'That is <b class="neg">' + over.toFixed(1) + '\u00a2/share ' + (side === 'buy' ? 'above' : 'below') + '</b> the mid you started with (' + usd(ref, ref % 1 ? 3 : 2) + '). ';
        if (r.first !== r.last) txt += 'You climbed from ' + usd(r.first) + ' to ' + usd(r.last) + '. ';
        if (m1 != null) txt += 'New mid: <b>' + usd(m1, m1 % 1 ? 3 : 2) + '</b>.';
        else txt += 'One side is now empty.';
        if (r.n < n) txt += ' (Ran out of blocks.)';
        if (onRead) onRead(txt);
      },
      enter: function (id) {
        if (id === '2a') {
          counts = freshCounts(); build(true);
          if (!reduced()) {
            [ann.spread, ann.capA, ann.capB, ann.sg, ann.mg].forEach(function (n, i) { n.style.animation = 'none'; void n.getBoundingClientRect(); n.style.animation = 'fadeIn .7s var(--ease) ' + (0.5 + i * 0.12) + 's both'; });
            setTimeout(function () { [ann.spread, ann.capA, ann.capB, ann.sg, ann.mg].forEach(function (n) { n.style.animation = ''; }); }, 1800);
          }
          if (onRead) onRead('Nothing traded yet. Pick an order.');
        }
      },
      frame: function () {}
    };
    return api;
  }

  /* ============================================= SCENE 3/4: the market maker */
  function makeMM() {
    var g = S('g', { 'class': 'scene', id: 'scene-mm' }, svg);
    var LIM = 12, HALF = 2;
    var m = { inv: 0, earned: 0, fills: 0, hist: [0], hist2: [0], skew: false, auto: true, parts: [], pops: [], nextAuto: 0, wave: 0, waveNext: 0, mode: 'earn', flash: { bid: -9e9, ask: -9e9 } };
    var L = {}, el = {}, dyn;
    var onStats = null;
    function shift() { return m.skew ? clamp(Math.round(m.inv * 0.6), -3, 3) : 0; }
    function quotes() { var s = shift(); return { bid: 5000 - HALF - s, ask: 5000 + HALF - s }; }

    function layout() {
      g.textContent = '';
      var mob = W < 520, pad = mob ? 14 : 28;
      var cardW = clamp(W * 0.5, 224, 340), cardH = mob ? 92 : clamp(H * 0.17, 104, 132);
      var cs = Math.min(30, (W - 2 * pad) / 24 - 2);
      var chartMin = mob ? 56 : 90, fixed = (mob ? 20 : 32) + cardH + 30 + (cs + (mob ? 52 : 66)) + 36 + chartMin + 30;
      var extra = Math.max(0, H - fixed - pad);
      var cardX = (W - cardW) / 2, cardY = pad + (mob ? 20 : 30) + extra * 0.12;
      var yG = cardY + cardH + (mob ? 52 : 72) + extra * 0.2;
      var yC = yG + cs + (mob ? 46 : 66) + extra * 0.2;
      L = { mob: mob, pad: pad, cardW: cardW, cardH: cardH, cardX: cardX, cardY: cardY, cs: cs, yG: yG, yC: yC, hC: Math.min(mob ? 120 : 180, Math.max(46, H - pad - yC - 16)) };
      var off = Math.max(0, (H - (L.yC + L.hC + 28)) / 2);
      g.setAttribute('transform', 'translate(0,' + off.toFixed(1) + ')');
      T(g, pad, cardY - 10, mob ? 'SELLERS \u2192' : 'SELLERS ARRIVE \u2192', 't-label t-ask');
      T(g, W - pad, cardY - 10, mob ? '\u2190 BUYERS' : '\u2190 BUYERS ARRIVE', 't-label t-bid', 'end');
      T(g, W / 2, cardY - 10, 'MARKET MAKER', 't-label', 'middle');
      S('rect', { x: cardX, y: cardY, width: cardW, height: cardH, rx: 8, fill: C.card, stroke: C.ink, 'stroke-width': 2 }, g);
      var tw = cardW / 2 - 9;
      el.bidT = S('rect', { x: cardX + 6, y: cardY + 6, width: tw, height: cardH - 12, rx: 5, fill: C.tealSoft, stroke: C.teal, 'stroke-width': 1.5 }, g);
      el.askT = S('rect', { x: cardX + cardW / 2 + 3, y: cardY + 6, width: tw, height: cardH - 12, rx: 5, fill: C.coralSoft, stroke: C.coral, 'stroke-width': 1.5 }, g);
      var cx1 = cardX + 6 + tw / 2, cx2 = cardX + cardW / 2 + 3 + tw / 2;
      T(g, cx1, cardY + (mob ? 20 : 30), mob ? 'BID' : 'BID \u00b7 buys at', 't-label t-bid', 'middle');
      T(g, cx2, cardY + (mob ? 20 : 30), mob ? 'ASK' : 'ASK \u00b7 sells at', 't-label t-ask', 'middle');
      el.bidP = T(g, cx1, cardY + (mob ? 52 : 68), '', 't-big t-bid', 'middle'); el.bidP.style.fontSize = mob ? '21px' : '28px'; el.bidP.style.fontFamily = 'var(--mono)';
      el.askP = T(g, cx2, cardY + (mob ? 52 : 68), '', 't-big t-ask', 'middle'); el.askP.style.fontSize = mob ? '21px' : '28px'; el.askP.style.fontFamily = 'var(--mono)';
      T(g, cx1, cardY + cardH - (mob ? 14 : 20), '100 shares', 't-small', 'middle');
      T(g, cx2, cardY + cardH - (mob ? 14 : 20), '100 shares', 't-small', 'middle');
      el.note = T(g, W / 2, cardY + cardH + 22, '', 't-small', 'middle');
      // inventory gauge
      el.invLbl = T(g, W / 2 - (24 * (cs + 2)) / 2, yG - 12, mob ? 'INVENTORY \u00b7 1 BOX = 100 SH' : 'INVENTORY \u00b7 EACH BOX = 1 LOT = 100 SHARES', 't-label');
      el.invVal = T(g, W / 2 + (24 * (cs + 2)) / 2, yG - 12, '', 't-num', 'end'); if (mob) el.invVal.style.fontSize = '11px';
      var gx = W / 2 - (24 * (cs + 2)) / 2;
      el.cells = [];
      for (var i = 0; i < 24; i++) el.cells.push(S('rect', { x: gx + i * (cs + 2), y: yG, width: cs, height: cs, rx: 3, 'class': 'cell', fill: 'none', stroke: C.rule, 'stroke-width': 1.2 }, g));
      S('line', { x1: W / 2, x2: W / 2, y1: yG - 4, y2: yG + cs + 5, stroke: C.ink, 'stroke-width': 2 }, g);
      if (!mob) {
        T(g, gx, yG + cs + 16, '\u2190 short', 't-small', 'start');
        T(g, W / 2, yG + cs + 16, '0', 't-small', 'middle');
        T(g, W / 2 + (24 * (cs + 2)) / 2, yG + cs + 16, 'long \u2192', 't-small', 'end');
      }
      el.expo = T(g, W / 2, yG + cs + (mob ? 20 : 38), '', 't-num', 'middle');
      if (mob) el.expo.style.fontSize = '12px';
      // earnings chart
      el.chartTitle = T(g, pad, yC - 6, '', 't-label');
      el.earnVal = T(g, W - pad, yC - 6, '', 't-num', 'end');
      el.zero = S('line', { x1: pad, x2: W - pad, y1: yC + L.hC, y2: yC + L.hC, stroke: C.ink, 'stroke-width': 1 }, g);
      el.area = S('path', { fill: C.tealSoft, opacity: 0.8, stroke: 'none' }, g);
      el.line2 = S('path', { fill: 'none', stroke: C.coral, 'stroke-width': 2, 'stroke-dasharray': '5 4', 'stroke-linejoin': 'round', style: 'transition:opacity .4s var(--ease)' }, g);
      el.line = S('path', { fill: 'none', stroke: C.teal, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, g);
      el.dot = S('circle', { r: 4.5, fill: C.teal }, g);
      T(g, W - pad, L.yC + L.hC + 14, 'each step = one fill', 't-small', 'end').style.fontSize = '11px';
      dyn = S('g', { 'pointer-events': 'none' }, g);
      redraw(performance.now());
      drawStatic();
    }

    function drawStatic() {
      var q = quotes();
      setText(el.bidP, usd(q.bid)); setText(el.askP, usd(q.ask));
      var s = shift();
      var inv = m.mode === 'inv';
      setText(el.note, s ? 'quotes leaning ' + Math.abs(s) + '\u00a2 ' + (s > 0 ? 'lower' : 'higher') + ' to shed inventory' : 'true value $50.00 \u00b7 spread ' + (q.ask - q.bid) + '\u00a2');
      el.note.setAttribute('class', 't-small' + (s ? ' t-amber' : ''));
      el.note.style.fontWeight = s ? 700 : 500;
      for (var i = 0; i < 24; i++) {
        var c = el.cells[i], on = false, long = i >= 12;
        if (long && m.inv > 0 && i - 12 < m.inv) on = true;
        if (!long && m.inv < 0 && 11 - i < -m.inv) on = true;
        c.setAttribute('fill', on ? (long ? C.ink : C.amberSoft) : 'none');
        c.setAttribute('stroke', on ? C.ink : C.rule);
      }
      var lots = Math.abs(m.inv);
      setText(el.invVal, m.inv === 0 ? 'flat' : (m.inv > 0 ? 'long ' : 'short ') + lots + (lots === 1 ? ' lot' : ' lots') + (L.mob ? '' : ' \u00b7 ' + lots * 100 + ' sh'));
      var risk = m.inv * 5;
      setText(el.expo, m.inv === 0 ? 'flat: a 5\u00a2 price move would cost nothing' : 'if the price ' + (m.inv > 0 ? 'drops' : 'rises') + ' 5\u00a2 right now: \u2212$' + Math.abs(risk));
      el.expo.style.opacity = inv ? 1 : 0;
      el.expo.style.transition = 'opacity .4s var(--ease)';
      el.expo.setAttribute('class', 't-num' + (Math.abs(m.inv) >= 5 ? ' t-ask' : ''));
      // chart
      var h = m.hist, h2 = m.hist2, n = Math.max(14, h.length - 1);
      var mx = Math.max(10, Math.max.apply(null, h) * 1.15), mn = inv ? Math.min(0, Math.min.apply(null, h2) * 1.1) : 0;
      var x = function (i) { return L.pad + (i / n) * (W - 2 * L.pad); };
      var y = function (v) { return L.yC + L.hC - ((v - mn) / (mx - mn)) * (L.hC - 8); };
      var d = '', d2 = '', i2;
      for (var j = 0; j < h.length; j++) {
        if (j === 0) { d += 'M' + x(0) + ',' + y(h[0]); d2 += 'M' + x(0) + ',' + y(h2[0]); }
        else { d += 'H' + x(j) + 'V' + y(h[j]); d2 += 'H' + x(j) + 'V' + y(h2[j]); }
      }
      el.line.setAttribute('d', d);
      el.area.setAttribute('d', d + 'V' + y(0) + 'H' + x(0) + 'Z');
      el.line2.setAttribute('d', d2);
      el.line2.style.opacity = inv ? 1 : 0;
      el.zero.setAttribute('y1', y(0)); el.zero.setAttribute('y2', y(0));
      el.dot.setAttribute('cx', x(h.length - 1)); el.dot.setAttribute('cy', y(h[h.length - 1]));
      setText(el.chartTitle, inv ? (L.mob ? 'CASH \u00b7 DASHED: AFTER 5\u00a2 SLIP' : 'SOLID: CASH EARNED \u00b7 DASHED: AFTER A 5\u00a2 PRICE SLIP') : (L.mob ? 'CASH EARNED' : 'CASH EARNED FROM THE SPREAD'));
      setText(el.earnVal, sgn(m.earned) + (L.mob ? ' \u00b7 ' : ' from ') + m.fills + (m.fills === 1 ? ' fill' : ' fills'));
      if (onStats) onStats(m);
    }

    // customers
    function send(side, big) {
      var q = quotes();
      var e = side === 'sell' ? 5000 - q.bid : q.ask - 5000;
      var full = side === 'sell' ? m.inv >= LIM : m.inv <= -LIM;
      var fill = !full && Math.random() < fillProb(e);
      m.parts.push({ side: side, t0: performance.now(), dur: reduced() ? 380 : 780, fill: fill, e: e, full: full, dy: (Math.random() - 0.5) * (L.cardH * 0.5), away: false });
    }
    function land(p, now) {
      if (p.fill) {
        var s = p.side;
        if (s === 'sell') { m.inv += 1; m.flash.bid = now; } else { m.inv -= 1; m.flash.ask = now; }
        m.earned += p.e; m.fills += 1; m.hist.push(m.earned); m.hist2.push(m.earned - 5 * Math.abs(m.inv));
        var cx = s === 'sell' ? L.cardX + L.cardW / 4 : L.cardX + (3 * L.cardW) / 4;
        m.popN = (m.popN || 0) + 1;
        m.pops.push({ x: cx + ((m.popN % 4) - 1.5) * 24, y: L.cardY - 12 - (m.popN % 3) * 11, t0: now, txt: (p.e >= 0 ? '+' : '\u2212') + '$' + Math.abs(Math.round(p.e)), neg: p.e < 0 });
        drawStatic();
      } else {
        p.away = true; p.t1 = now;
      }
    }
    function redraw(now) {
      if (!dyn) return;
      dyn.textContent = '';
      var rad = L.mob ? 6 : 8;
      var cy = L.cardY + L.cardH / 2;
      for (var i = m.parts.length - 1; i >= 0; i--) {
        var p = m.parts[i];
        var u = clamp((now - p.t0) / p.dur, 0, 1);
        if (u >= 1 && !p.away && !p.landed) { p.landed = true; land(p, now); }
        var x0 = p.side === 'sell' ? L.pad + 8 : W - L.pad - 8;
        var x1 = p.side === 'sell' ? L.cardX + 2 : L.cardX + L.cardW - 2;
        var y = cy + p.dy;
        var col = p.side === 'sell' ? C.coral : C.teal;
        if (!p.away && !(p.fill && p.landed)) {
          var x = lerp(x0, x1, easeIO(u));
          S('circle', { cx: x, cy: y, r: rad, fill: col, stroke: 'var(--card)', 'stroke-width': 2 }, dyn);
        } else if (p.away) {
          var v = clamp((now - p.t1) / 700, 0, 1);
          var xx = lerp(x1, x0, easeOut(v) * 0.5);
          S('circle', { cx: xx, cy: y, r: rad, fill: col, opacity: 1 - v, stroke: 'var(--card)', 'stroke-width': 2 }, dyn);
          T(dyn, xx, y - rad - 6, p.full ? 'MM is full' : 'too pricey', 't-small', 'middle', { opacity: 1 - v }).style.fontSize = '11px';
          if (v >= 1) m.parts.splice(i, 1);
        } else {
          m.parts.splice(i, 1);
        }
      }
      for (var k = m.pops.length - 1; k >= 0; k--) {
        var q = m.pops[k], w = clamp((now - q.t0) / 1000, 0, 1);
        T(dyn, q.x, q.y - easeOut(w) * 22, q.txt, 't-num', 'middle', { opacity: 1 - w * w, fill: q.neg ? 'var(--coral-ink)' : 'var(--teal-ink)' }).style.fontSize = '16px';
        if (w >= 1) m.pops.splice(k, 1);
      }
      ['bid', 'ask'].forEach(function (s) {
        var f = clamp((now - m.flash[s]) / 420, 0, 1), t = s === 'bid' ? el.bidT : el.askT;
        t.setAttribute('stroke-width', (1.5 + (1 - f) * 4).toFixed(2));
      });
    }

    var api = {
      g: g, layout: layout,
      onStats: function (f) { onStats = f; },
      setSkew: function (v) { m.skew = !!v; drawStatic(); },
      setAuto: function (v) { m.auto = !!v; m.nextAuto = performance.now() + 500; },
      send: function (side) { send(side); },
      wave: function () { m.wave += 12; m.waveNext = performance.now(); },
      flat: function () { m.inv = 0; m.parts = []; m.wave = 0; drawStatic(); },
      reset: function () { m.inv = 0; m.earned = 0; m.fills = 0; m.hist = [0]; m.hist2 = [0]; m.parts = []; m.pops = []; m.wave = 0; m.skew = false; drawStatic(); },
      state: m,
      enter: function (id, prev) {
        m.mode = id === '3' ? 'earn' : 'inv';
        if (id === '3' && prev !== '3') { api.reset(); var sk = $('#skewOn'); if (sk) sk.checked = false; }
        if (id === '4a' && prev !== '4b') { m.inv = 0; m.parts = []; m.wave = 0; m.skew = false; var sk2 = $('#skewOn'); if (sk2) sk2.checked = false; }
        m.nextAuto = performance.now() + 600;
        drawStatic();
      },
      frame: function (now) {
        if (m.wave > 0 && now >= m.waveNext) { send('sell'); m.wave--; m.waveNext = now + 230; }
        if (m.auto && !reduced() && now >= m.nextAuto) {
          send(Math.random() < 0.5 ? 'sell' : 'buy');
          m.nextAuto = now + 800 + Math.random() * 700;
        }
        redraw(now);
      }
    };
    return api;
  }

  /* ===================================================== SCENE 5: toxic flow */
  function makeS5() {
    var g = S('g', { 'class': 'scene', id: 'scene-s5' }, svg);
    var TMAX = 3.6, TN = 1.0, TI = 1.35, TR = 2.45, LOTS = 2;
    var st = { t: TMAX, J: 20, h: 2, play: false, mode: 'single' };
    var gD, L = {};
    var onRead = null;
    function layout() {
      g.textContent = '';
      gD = S('g', {}, g);
      draw();
    }
    function nice(range) { return range <= 36 ? 10 : range <= 80 ? 20 : 25; }
    function draw() {
      if (!gD) return;
      gD.textContent = '';
      var mob = W < 520, pad = mob ? 14 : 28, t = st.t, J = st.J, h = st.h;
      var botPanel = mob ? 150 : 178;
      var cx0 = pad + (mob ? 40 : 48), cx1 = W - pad, cy0 = pad + 24, cy1 = H - botPanel;
      var lo = 5000 - Math.max(h, 4) - 5, hi = 5000 + Math.max(J, 0) + h + 5;
      if (hi - lo < 34) { var mid = (hi + lo) / 2; lo = mid - 17; hi = mid + 17; }
      var X = function (s) { return cx0 + (s / TMAX) * (cx1 - cx0); };
      var Y = function (c) { return cy1 - ((c - lo) / (hi - lo)) * (cy1 - cy0); };
      // grid
      var step = nice(hi - lo);
      for (var c = Math.ceil((lo - 5000) / step) * step; c + 5000 <= hi; c += step) {
        var y = Y(5000 + c);
        S('line', { x1: cx0, x2: cx1, y1: y, y2: y, stroke: C.rule, 'stroke-width': c === 0 ? 1.4 : 1, 'stroke-dasharray': c === 0 ? 'none' : '2 4' }, gD);
        T(gD, cx0 - 8, y + 4, usd(5000 + c), 't-small', 'end');
      }
      S('line', { x1: cx0, x2: cx1, y1: cy1, y2: cy1, stroke: C.ink }, gD);
      T(gD, cx1, cy1 + 15, 'time, slowed down: real stale windows last milliseconds', 't-small', 'end').style.fontSize = '11px';
      if (mob) gD.lastChild.textContent = 'time (slowed down)';
      T(gD, cx0, pad + 8, 'FAIR VALUE vs. THE MARKET MAKER\u2019S QUOTES', 't-label');
      var askS = 5000 + h, bidS = 5000 - h, askN = 5000 + J + h, bidN = 5000 + J - h;
      var tc = Math.min(t, TMAX);
      // stale band
      if (tc > TN) {
        var bx = X(TN), bw = X(Math.min(tc, TR)) - bx;
        S('rect', { x: bx, y: cy0, width: bw, height: cy1 - cy0, fill: C.amberSoft, opacity: 0.75 }, gD);
        if (bw > 44) T(gD, bx + bw / 2, cy1 - 10, mob ? 'STALE' : 'STALE QUOTES', 't-label t-amber', 'middle');
      }
      // quote lines
      function quote(sA, sB, col) {
        var d = 'M' + X(0) + ',' + Y(sA) + 'H' + X(Math.min(tc, TR));
        if (tc > TR) d += 'V' + Y(sB) + 'H' + X(tc);
        S('path', { d: d, fill: 'none', stroke: col, 'stroke-width': 3, 'stroke-linejoin': 'round' }, gD);
      }
      quote(askS, askN, C.coral); quote(bidS, bidN, C.teal);
      T(gD, cx1 - 2, Y(tc > TR ? askN : askS) - 8, 'ask', 't-label t-ask', 'end');
      T(gD, cx1 - 2, Y(tc > TR ? bidN : bidS) + 16, 'bid', 't-label t-bid', 'end');
      // ordinary fills
      [[0.25, askS, C.coral], [0.55, bidS, C.teal], [0.8, askS, C.coral]].forEach(function (f, i) {
        if (tc >= f[0]) {
          S('circle', { cx: X(f[0]), cy: Y(f[1]), r: 5, fill: C.card, stroke: f[2], 'stroke-width': 2.5 }, gD);
          if (i === 0 && !mob) T(gD, X(f[0]) + 8, Y(f[1]) + (mob ? -8 : -9), '+$' + h + ' ordinary fill', 't-small', 'start').style.fontSize = '11px';
        }
      });
      // value
      var vd = 'M' + X(0) + ',' + Y(5000) + 'H' + X(Math.min(tc, TN));
      if (tc >= TN) vd += 'V' + Y(5000 + J) + 'H' + X(tc);
      S('path', { d: vd, fill: 'none', stroke: C.ink, 'stroke-width': 3, 'stroke-linejoin': 'round' }, gD);
      if (!mob) T(gD, cx0 + 6, Y(5000) + (J > 0 ? -8 : 16), 'fair value', 't-label', 'start').style.fontSize = '11px';
      // news flag
      if (tc >= TN) {
        S('line', { x1: X(TN), x2: X(TN), y1: cy0, y2: cy1, stroke: C.amber, 'stroke-width': 1.6, 'stroke-dasharray': '4 3' }, gD);
        if (mob) T(gD, X(TN) - 6, cy0 + 12, 'NEWS +' + J + '\u00a2', 't-label t-amber', 'end').style.fontSize = '11px';
        else {
          T(gD, X(TN) - 7, cy0 + 14, 'NEWS', 't-label t-amber', 'end');
          T(gD, X(TN) - 7, cy0 + 28, 'fair value +' + J + '\u00a2', 't-small t-amber', 'end').style.fontSize = '11px';
        }
      }
      // informed trader
      var loss = Math.max(0, J - h) * LOTS;
      if (tc >= TI) {
        var ix = X(TI), iy = Y(askS);
        if (J > h) {
          var k = clamp((tc - TI) / 0.5, 0, 1);
          S('circle', { cx: ix, cy: iy, r: 8 + k * 18, fill: 'none', stroke: C.amber, 'stroke-width': 2, opacity: 1 - k }, gD);
          S('path', { d: 'M' + ix + ',' + (iy - 11) + 'L' + (ix + 11) + ',' + iy + 'L' + ix + ',' + (iy + 11) + 'L' + (ix - 11) + ',' + iy + 'Z', fill: C.amber, stroke: C.ink, 'stroke-width': 1.5 }, gD);
          var bxx = ix + 20;
          S('line', { x1: bxx, x2: bxx, y1: Y(askS), y2: Y(5000 + J), stroke: C.amber, 'stroke-width': 2.5 }, gD);
          S('line', { x1: bxx - 5, x2: bxx + 5, y1: Y(askS), y2: Y(askS), stroke: C.amber, 'stroke-width': 2.5 }, gD);
          S('line', { x1: bxx - 5, x2: bxx + 5, y1: Y(5000 + J), y2: Y(5000 + J), stroke: C.amber, 'stroke-width': 2.5 }, gD);
          var lx = bxx + 10, ly = (Y(askS) + Y(5000 + J)) / 2;
          if (mob) T(gD, lx, ly + 4, 'INFORMED', 't-label t-amber', 'start').style.fontSize = '11px';
          else {
            T(gD, lx, ly - 2, 'informed buyer sweeps', 't-small t-amber', 'start').style.fontWeight = 700;
            T(gD, lx, ly + 13, LOTS + ' lots at ' + usd(askS), 't-small t-amber', 'start');
            T(gD, lx, ly + 28, 'worth ' + usd(5000 + J), 't-small t-amber', 'start');
          }
        } else {
          S('path', { d: 'M' + ix + ',' + (iy - 9) + 'L' + (ix + 9) + ',' + iy + 'L' + ix + ',' + (iy + 9) + 'L' + (ix - 9) + ',' + iy + 'Z', fill: C.card, stroke: C.amber, 'stroke-width': 2, 'stroke-dasharray': '3 2' }, gD);
          if (mob) T(gD, ix + 14, iy - 8, 'PASSES', 't-label t-amber', 'start').style.fontSize = '11px';
          else {
            T(gD, ix + 14, iy - 30, 'informed trader passes:', 't-small t-amber', 'start').style.fontWeight = 700;
            T(gD, ix + 14, iy - 15, 'news ' + J + '\u00a2 < half-spread ' + h + '\u00a2', 't-small t-amber', 'start');
          }
        }
      }
      if (tc >= TR && !mob) T(gD, X(TR) + 6, Y(askN) - 10, 're-quoted', 't-small', 'start').style.fontSize = '11px';
      // bottom comparison panel
      var py = cy1 + (mob ? 34 : 44), bwMax = (cx1 - cx0) * (mob ? 0.4 : 0.5);
      var showLoss = tc >= TI ? loss : 0;
      var maxv = Math.max(h, loss, 1);
      T(gD, pad, py, mob ? 'WHAT IT COSTS THE MARKET MAKER' : 'WHAT EACH COSTS OR EARNS THE MARKET MAKER', 't-label');
      var r1 = py + (mob ? 22 : 26), r2 = r1 + (mob ? 24 : 28);
      var lbw = mob ? 108 : 116, bx0 = pad + lbw;
      T(gD, pad, r1 + 4, 'ordinary fill', 't-small', 'start');
      var w1 = Math.max(3, (h / maxv) * bwMax);
      S('rect', { x: bx0, y: r1 - 8, width: w1, height: 16, rx: 2, fill: C.teal }, gD);
      T(gD, bx0 + w1 + 8, r1 + 4, '+$' + h, 't-num t-bid', 'start');
      T(gD, pad, r2 + 4, 'this sweep', 't-small', 'start');
      var lw = showLoss ? Math.max(3, (showLoss / maxv) * bwMax) : 0;
      if (showLoss) S('rect', { x: bx0, y: r2 - 8, width: lw, height: 16, rx: 2, fill: C.amber }, gD);
      T(gD, bx0 + lw + 8, r2 + 4, showLoss ? '\u2212$' + showLoss : (tc >= TI ? '$0' : '\u2026'), 't-num t-amber', 'start');
      if (tc >= TI && loss > 0 && !mob) {
        var note = mob ? '= ' + Math.round(loss / h) + ' fills to win back' : '= ' + Math.round(loss / h) + ' ordinary fills to win it back';
        T(gD, W - pad, r2 + 4, note, 't-small', 'end').style.fontSize = '11px';
      }
      if (st.mode === 'tune') {
        var pc = Math.round(fillProb(h) * 100), r3 = r2 + (mob ? 24 : 28);
        T(gD, pad, r3 + 4, mob ? 'customers' : 'customers left', 't-small', 'start');
        S('rect', { x: bx0, y: r3 - 8, width: bwMax, height: 16, rx: 2, fill: C.paper2, stroke: C.rule }, gD);
        S('rect', { x: bx0, y: r3 - 8, width: Math.max(2, bwMax * pc / 100), height: 16, rx: 2, fill: C.ink }, gD);
        T(gD, bx0 + bwMax + 8, r3 + 4, pc + '%', 't-num', 'start');
        if (!mob) T(gD, W - pad, r3 + 4, 'of ordinary orders still trade', 't-small', 'end').style.fontSize = '11px';
      }
      if (onRead && st.mode === 'tune') {
        var pc2 = Math.round(fillProb(h) * 100);
        onRead(J > h
          ? '<b class="neg">Sweep pays.</b> News (+' + J + '\u00a2) beats your half-spread (' + h + '\u00a2), so you lose <b class="neg">$' + loss + '</b>. ' + pc2 + '% of ordinary customers still trade.'
          : '<b class="pos">Sweep fails.</b> News (+' + J + '\u00a2) is smaller than your half-spread (' + h + '\u00a2): the informed trader passes. But only <b>' + pc2 + '%</b> of ordinary customers still trade.');
      }
    }
    var api = {
      g: g, layout: layout,
      onRead: function (f) { onRead = f; },
      set: function (J, h) { if (J != null) st.J = J; if (h != null) st.h = h; st.t = TMAX; st.play = false; draw(); },
      fire: function () { st.t = 0; st.play = !reduced(); if (reduced()) st.t = TMAX; draw(); },
      enter: function (id, prev) {
        st.mode = id === '5b' ? 'tune' : 'single';
        if (id === '5a') {
          st.J = 20; st.h = 2;
          var a = $('#newsSize'), b = $('#halfSpread'); if (a) { a.value = 20; setText($('#newsOut'), '+20\u00a2'); } if (b) { b.value = 2; setText($('#halfOut'), '2\u00a2 \u00b7 spread 4\u00a2'); }
          api.fire();
        } else { if (prev === '5a' && st.play) { /* let it finish */ } else { st.t = TMAX; st.play = false; } draw(); }
      },
      frame: function (now, dt) {
        if (!st.play) return;
        st.t += (dt / 1000) * (TMAX / 4.8);
        if (st.t >= TMAX) { st.t = TMAX; st.play = false; }
        draw();
      }
    };
    return api;
  }

  /* ====================================================== SCENE 6: sandbox */
  function makeS6() {
    var g = S('g', { 'class': 'scene', id: 'scene-s6' }, svg);
    var N = MMSim.N, LIM = MMSim.LIM;
    var seeds = { normal: 26, volatile: 24 };
    var set = { spread: 6, skew: 0.5, regime: 'normal' };
    var phase = 'idle', R = null, sc = null, t0 = 0, vPath = null;
    var best = { normal: null, volatile: null };
    var gD, L = {}, onDone = null, onTick = null;

    function pathV(s) { var v = 5000, a = []; for (var k = 0; k < N; k++) { v += s.step[k] + s.jump[k]; a.push(v); } return a; }
    function loadScenario() { sc = MMSim.scenario(set.regime, seeds[set.regime]); vPath = pathV(sc); }
    loadScenario();

    function layout() { g.textContent = ''; gD = S('g', {}, g); draw(); }
    function tickStep(range) { return range <= 30 ? 5 : range <= 70 ? 10 : 20; }

    function draw() {
      if (!gD) return;
      gD.textContent = '';
      var mob = W < 520, pad = mob ? 14 : 26, lm = pad + (mob ? 34 : 42), rm = W - pad;
      var kH = mob ? 46 : 58;
      var yP = pad + kH + 20;
      var avail = H - yP - 2 * (mob ? 22 : 26) - pad - 18;
      var pH = avail * 0.47, iH = avail * 0.17, qH = avail * 0.36;
      var yI = yP + pH + (mob ? 22 : 26), yQ = yI + iH + (mob ? 22 : 26);
      var rec = R ? R.rec : [];
      var cur = rec.length ? rec[rec.length - 1] : null;
      var X = function (k) { return lm + (k / N) * (rm - lm); };
      // KPIs
      var kp = [['P&L', cur ? sgn(cur.pnl) : '$0', cur ? cls(cur.pnl) : ''], ['FILLS', String(R ? R.fills : 0), ''], ['INVENTORY', cur ? (cur.inv > 0 ? '+' : cur.inv < 0 ? '\u2212' : '') + Math.abs(cur.inv) + ' lots' : 'flat', cur && Math.abs(cur.inv) >= 9 ? 'neg' : ''], ['CLOCK', (phase === 'idle' ? '15.0' : Math.max(0, (N - (R ? R.k : 0)) / 10).toFixed(1)) + ' s', '']];
      var cw = (W - 2 * pad) / 4;
      kp.forEach(function (k, i) {
        var x = pad + i * cw;
        T(gD, x, pad + 6, k[0], 't-label', 'start');
        var v = T(gD, x, pad + (mob ? 30 : 38), k[1], 't-big', 'start');
        v.style.fontFamily = 'var(--mono)'; v.style.fontSize = (i === 0 ? (mob ? 22 : 30) : (mob ? 17 : 22)) + 'px';
        if (k[2]) v.setAttribute('fill', k[2] === 'neg' ? 'var(--coral-ink)' : 'var(--teal-ink)');
      });
      // price panel
      var half = set.spread / 2;
      var vmin = Math.min.apply(null, vPath), vmax = Math.max.apply(null, vPath);
      var lo = Math.min(vmin, 5000) - half - 5, hi = Math.max(vmax, 5000) + half + 5;
      var Yp = function (c) { return yP + pH - ((c - lo) / (hi - lo)) * pH; };
      T(gD, lm, yP - 6, 'PRICE AND YOUR QUOTES', 't-label');
      var st = tickStep(hi - lo);
      for (var c = Math.ceil(lo / st) * st; c <= hi; c += st) {
        S('line', { x1: lm, x2: rm, y1: Yp(c), y2: Yp(c), stroke: C.rule, 'stroke-dasharray': '2 4' }, gD);
        T(gD, lm - 6, Yp(c) + 4, usd(c, 0 + (st < 10 ? 2 : 2)), 't-small', 'end').style.fontSize = '11px';
      }
      S('rect', { x: lm, y: yP, width: rm - lm, height: pH, fill: 'none', stroke: C.ink, 'stroke-width': 1 }, gD);
      if (!rec.length) {
        // preview band for the chosen quotes
        var q0 = Math.round(5000 + half), q1 = Math.round(5000 - half);
        S('rect', { x: lm, y: Yp(q0), width: rm - lm, height: Yp(q1) - Yp(q0), fill: C.ink, opacity: 0.08 }, gD);
        S('line', { x1: lm, x2: rm, y1: Yp(q0), y2: Yp(q0), stroke: C.coral, 'stroke-width': 2 }, gD);
        S('line', { x1: lm, x2: rm, y1: Yp(q1), y2: Yp(q1), stroke: C.teal, 'stroke-width': 2 }, gD);
        T(gD, lm + 8, Yp(q0) - 6, 'your ask ' + usd(q0), 't-small t-ask');
        T(gD, lm + 8, Yp(q1) + 15, 'your bid ' + usd(q1), 't-small t-bid');
        var msg = (set.regime === 'volatile' ? 'Volatile day: expect news.' : 'Normal day.') + ' Press \u201cRun 15 seconds\u201d.';
        T(gD, (lm + rm) / 2, (Yp(q0) + Yp(q1)) / 2 + 4, msg, 't-body', 'middle').style.fontWeight = 700;
      } else {
        var band = 'M' + X(0) + ',' + Yp(rec[0].ask), back = '';
        rec.forEach(function (r, i) { band += 'L' + X(r.k) + ',' + Yp(r.ask); back = 'L' + X(r.k) + ',' + Yp(r.bid) + back; });
        band += back + 'Z';
        S('path', { d: band, fill: C.ink, opacity: 0.1 }, gD);
        var la = '', lb = '', lv = '';
        rec.forEach(function (r, i) { la += (i ? 'L' : 'M') + X(r.k) + ',' + Yp(r.ask); lb += (i ? 'L' : 'M') + X(r.k) + ',' + Yp(r.bid); lv += (i ? 'L' : 'M') + X(r.k) + ',' + Yp(r.v); });
        S('path', { d: la, fill: 'none', stroke: C.coral, 'stroke-width': 1.5 }, gD);
        S('path', { d: lb, fill: 'none', stroke: C.teal, 'stroke-width': 1.5 }, gD);
        S('path', { d: lv, fill: 'none', stroke: C.ink, 'stroke-width': 2 }, gD);
        rec.forEach(function (r) {
          r.events.forEach(function (e) {
            if (e.type === 'news') {
              S('line', { x1: X(r.k), x2: X(r.k), y1: yP, y2: yP + pH, stroke: C.amber, 'stroke-dasharray': '3 3', 'stroke-width': 1.5 }, gD);
              T(gD, X(r.k) + 3, yP + 12, 'NEWS', 't-label t-amber').style.fontSize = '11px';
            } else if (e.type === 'fill') {
              if (e.informed) {
                var y = Yp(e.price), x = X(r.k);
                S('path', { d: 'M' + x + ',' + (y - 7) + 'L' + (x + 7) + ',' + y + 'L' + x + ',' + (y + 7) + 'L' + (x - 7) + ',' + y + 'Z', fill: C.amber, stroke: C.ink, 'stroke-width': 1.3 }, gD);
              } else S('circle', { cx: X(r.k), cy: Yp(e.price), r: 3.2, fill: e.side === 'buy' ? C.teal : C.coral, stroke: 'var(--card)', 'stroke-width': 1 }, gD);
            }
          });
        });
        if (cur) S('circle', { cx: X(cur.k), cy: Yp(cur.v), r: 4, fill: C.ink }, gD);
      }
      // inventory panel
      T(gD, lm, yI - 6, 'INVENTORY (LOTS)', 't-label');
      var Yi = function (v) { return yI + iH / 2 - (v / LIM) * (iH / 2); };
      S('rect', { x: lm, y: yI, width: rm - lm, height: iH, fill: 'none', stroke: C.rule }, gD);
      S('line', { x1: lm, x2: rm, y1: Yi(0), y2: Yi(0), stroke: C.ink, 'stroke-width': 1 }, gD);
      T(gD, lm - 6, yI + 9, '+' + LIM, 't-small', 'end').style.fontSize = '11px';
      T(gD, lm - 6, yI + iH, '\u2212' + LIM, 't-small', 'end').style.fontSize = '11px';
      if (rec.length) {
        var d = 'M' + X(0) + ',' + Yi(0);
        rec.forEach(function (r) { d += 'H' + X(r.k) + 'V' + Yi(r.inv); });
        S('path', { d: d + 'H' + X(cur.k) + 'V' + Yi(0) + 'Z', fill: C.ink, opacity: 0.15 }, gD);
        S('path', { d: d, fill: 'none', stroke: C.ink, 'stroke-width': 1.8 }, gD);
      }
      // pnl panel
      T(gD, lm, yQ - 6, 'PROFIT AND LOSS ($)', 't-label');
      var pn = rec.map(function (r) { return r.pnl; });
      var pmin = Math.min(0, pn.length ? Math.min.apply(null, pn) : 0), pmax = Math.max(10, pn.length ? Math.max.apply(null, pn) : 0);
      var pad2 = (pmax - pmin) * 0.1; pmin -= pad2; pmax += pad2;
      var Yq = function (v) { return yQ + qH - ((v - pmin) / (pmax - pmin)) * qH; };
      S('rect', { x: lm, y: yQ, width: rm - lm, height: qH, fill: 'none', stroke: C.rule }, gD);
      S('line', { x1: lm, x2: rm, y1: Yq(0), y2: Yq(0), stroke: C.ink, 'stroke-width': 1, 'stroke-dasharray': '4 3' }, gD);
      T(gD, lm - 6, Yq(0) + 4, '$0', 't-small', 'end').style.fontSize = '11px';
      if (rec.length) {
        var lp = '';
        rec.forEach(function (r, i) { lp += (i ? 'L' : 'M') + X(r.k) + ',' + Yq(r.pnl); });
        S('path', { d: lp + 'L' + X(cur.k) + ',' + Yq(0) + 'L' + X(0) + ',' + Yq(0) + 'Z', fill: cur.pnl >= 0 ? C.teal : C.coral, opacity: 0.16 }, gD);
        S('path', { d: lp, fill: 'none', stroke: cur.pnl >= 0 ? C.teal : C.coral, 'stroke-width': 2.8, 'stroke-linejoin': 'round' }, gD);
        S('circle', { cx: X(cur.k), cy: Yq(cur.pnl), r: 5, fill: cur.pnl >= 0 ? C.teal : C.coral }, gD);
      }
      // x axis
      for (var s = 0; s <= 15; s += (mob ? 5 : 3)) T(gD, X(s * 10), yQ + qH + 15, s + ' s', 't-small', s === 15 ? 'end' : (s === 0 ? 'start' : 'middle')).style.fontSize = '11px';
    }

    function summarize() {
      var s = R.summary();
      var key = set.regime;
      var prevBest = best[key];
      if (!prevBest || s.pnl > prevBest.pnl) best[key] = { pnl: s.pnl, spread: set.spread, skew: set.skew };
      if (onDone) onDone(s, set, prevBest, best[key]);
    }

    var api = {
      g: g, layout: layout,
      onDone: function (f) { onDone = f; },
      onTick: function (f) { onTick = f; },
      get phase() { return phase; },
      setParams: function (p) { for (var k in p) set[k] = p[k]; if (p.regime) { loadScenario(); } if (phase !== 'running') { if (phase === 'done' && !p.regime) { /* keep result visible until next run */ } else { phase = 'idle'; R = null; } draw(); } },
      newStream: function () { seeds[set.regime] = 100 + Math.floor(Math.random() * 9000); loadScenario(); if (phase !== 'running') { phase = 'idle'; R = null; draw(); } },
      run: function () {
        loadScenario();
        R = MMSim.createRun(sc, { spread: set.spread, skew: set.skew });
        phase = 'running'; t0 = performance.now();
        if (onTick) onTick('start');
        draw();
      },
      reset: function () { phase = 'idle'; R = null; draw(); },
      enter: function () { draw(); },
      frame: function (now) {
        if (phase !== 'running') return;
        var target = Math.min(N, Math.floor((now - t0) / 100));
        var moved = false;
        while (R.k < target) { R.advance(); moved = true; }
        if (moved) draw();
        if (R.done) { phase = 'done'; draw(); summarize(); if (onTick) onTick('done'); }
      }
    };
    return api;
  }

  /* ------------------------------------------------------------------ hero */
  function makeHero() {
    var h = $('#heroSvg');
    var VW = 520, VH = 470;
    h.setAttribute('viewBox', '0 0 ' + VW + ' ' + VH);
    var rowH = 27, gap = 5, n = 6, top = 10, mid = top + n * (rowH + gap) + 6;
    var bars = [];
    var asks = [50.07, 50.06, 50.05, 50.04, 50.03, 50.02], bids = [49.98, 49.97, 49.96, 49.95, 49.94, 49.93];
    function row(price, i, isAsk, y) {
      var w = 40 + Math.random() * 190;
      S('text', { x: 62, y: y + 18, 'text-anchor': 'end', 'class': 't-small' + (isAsk ? ' t-ask' : ' t-bid') }, h).textContent = '$' + price.toFixed(2);
      var r = S('rect', { x: 74, y: y, width: w, height: rowH, rx: 3, fill: isAsk ? C.coral : C.teal, style: 'transition:width .9s cubic-bezier(.22,1,.36,1)' }, h);
      bars.push({ r: r, base: isAsk ? 1 - i / 8 : 1 - (5 - i) / 8 + 0.0 });
      return r;
    }
    asks.forEach(function (p, i) { row(p, i, true, top + i * (rowH + gap)); });
    bids.forEach(function (p, i) { row(p, i, false, mid + 54 + i * (rowH + gap)); });
    // spread bracket
    var ya = top + 5 * (rowH + gap) + rowH / 2, yb = mid + 54 + rowH / 2;
    S('line', { x1: 74, x2: VW - 130, y1: (ya + yb) / 2, y2: (ya + yb) / 2, stroke: C.ink, 'stroke-dasharray': '5 4', 'stroke-width': 1.5 }, h);
    S('rect', { x: VW - 118, y: ya, width: 3, height: yb - ya, fill: C.ink, rx: 1.5 }, h);
    S('rect', { x: VW - 123, y: ya - 1, width: 13, height: 2, fill: C.ink }, h);
    S('rect', { x: VW - 123, y: yb - 1, width: 13, height: 2, fill: C.ink }, h);
    T(h, VW - 100, (ya + yb) / 2 - 4, 'SPREAD', 't-label', 'start');
    T(h, VW - 100, (ya + yb) / 2 + 16, '4\u00a2', 't-num', 'start').style.fontSize = '17px';
    T(h, 78, (ya + yb) / 2 - 7, 'mid-price $50.00', 't-num', 'start');
    // One bar at a time gets "taken" by a market order, then the book refills it: the essay in miniature.
    var widths = bars.map(function (b) { return 50 + Math.random() * 190; });
    function tick() {
      var i = Math.floor(Math.random() * bars.length);
      var b = bars[i], w = widths[i];
      b.r.setAttribute('width', '6');
      setTimeout(function () { widths[i] = 50 + Math.random() * 190; b.r.setAttribute('width', widths[i].toFixed(1)); }, 1100);
    }
    var timer = null;
    function sync() {
      if (timer) { clearInterval(timer); timer = null; }
      if (!reduced()) timer = setInterval(function () { if (!document.hidden && window.scrollY < window.innerHeight * 1.1) tick(); }, 1300);
    }
    sync();
    if (rmq.addEventListener) rmq.addEventListener('change', sync);
  }

  /* ----------------------------------------------------------- wire scenes */
  var s1 = makeS1(), s2 = makeS2(), mm = makeMM(), s5 = makeS5(), s6 = makeS6();
  scenes.s1 = s1; scenes.s2 = s2; scenes.mm = mm; scenes.s5 = s5; scenes.s6 = s6;
  makeHero();

  // panel wiring: chapter 1
  var elSeller = $('#sellerStart');
  s1.onChange(function (html) { var r = $('#s1Read'); if (r) r.innerHTML = html; });
  elSeller.addEventListener('input', function () { forceStep('1b'); s1.setSeller(parseFloat(elSeller.value)); });
  $('#s1Replay').addEventListener('click', function () { forceStep('1b'); s1.replay(); });
  $('#s1Meet').addEventListener('click', function () { forceStep('1b'); s1.setSeller(1.0); });
  // chapter 2
  s2.onRead(function (html) { var r = $('#bookRead'); if (r) r.innerHTML = html; });
  $$('[data-book]').forEach(function (b) { b.addEventListener('click', function () { forceStep('2b'); var a = b.getAttribute('data-book').split(':'); s2.trade(a[0], +a[1]); }); });
  $('#bookReset').addEventListener('click', function () { forceStep('2b'); s2.reset(true); });
  // chapter 3 + 4
  $$('[data-send]').forEach(function (b) { b.addEventListener('click', function () { forceStep('3'); mm.send(b.getAttribute('data-send')); }); });
  $('#autoFlow').addEventListener('change', function (e) { mm.setAuto(e.target.checked); });
  $$('[data-act="wave"]').forEach(function (b) { b.addEventListener('click', function () { forceStep(b.closest('.step').dataset.step); mm.wave(); }); });
  $$('[data-act="flat"]').forEach(function (b) { b.addEventListener('click', function () { forceStep('4a'); mm.flat(); }); });
  $('#skewOn').addEventListener('change', function (e) { forceStep('4b'); mm.setSkew(e.target.checked); });
  mm.onStats(function (m) {
    var lots = Math.abs(m.inv);
    var inv = m.inv === 0 ? 'flat' : (m.inv > 0 ? 'long ' : 'short ') + lots + (lots === 1 ? ' lot' : ' lots') + ' (' + lots * 100 + ' sh)';
    setText($('#earnRead'), 'Earned so far: ' + sgn(m.earned) + ' from ' + m.fills + (m.fills === 1 ? ' fill.' : ' fills.'));
    var risk = m.inv === 0 ? '' : ' If price ' + (m.inv > 0 ? 'drops' : 'rises') + ' 5\u00a2: \u2212$' + lots * 5 + '.';
    setText($('#invRead1'), 'Inventory: ' + inv + '.' + risk);
    setText($('#invRead2'), 'Inventory: ' + inv + '. Skew is ' + (m.skew ? 'on' : 'off') + '.' + risk);
  });
  // chapter 5
  s5.onRead(function (html) { var r = $('#advRead'); if (r) r.innerHTML = html; });
  var newsEl = $('#newsSize'), halfEl = $('#halfSpread');
  function s5Sliders() {
    forceStep('5b');
    var J = +newsEl.value, h = +halfEl.value;
    setText($('#newsOut'), '+' + J + '\u00a2'); setText($('#halfOut'), h + '\u00a2 \u00b7 spread ' + 2 * h + '\u00a2');
    s5.set(J, h);
  }
  newsEl.addEventListener('input', s5Sliders); halfEl.addEventListener('input', s5Sliders);
  $$('[data-act="news"]').forEach(function (b) { b.addEventListener('click', function () { forceStep(b.closest('.step').dataset.step); s5.fire(); }); });
  // chapter 6
  var spreadEl = $('#spreadW'), skewEl = $('#skewW'), runBtn = $('#runBtn'), resultEl = $('#result');
  function knobs() {
    var sp = +spreadEl.value, sk = +skewEl.value;
    setText($('#spreadOut'), sp + '\u00a2'); setText($('#skewOut'), sk.toFixed(1) + '\u00a2 per lot');
    setText($('#spreadHint'), 'Quotes ' + usd(5000 - sp / 2) + ' / ' + usd(5000 + sp / 2));
    forceStep('6');
    s6.setParams({ spread: sp, skew: sk });
  }
  spreadEl.addEventListener('input', knobs); skewEl.addEventListener('input', knobs);
  $$('[data-regime]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (s6.phase === 'running') return;
      $$('[data-regime]').forEach(function (o) { var on = o === b; o.classList.toggle('on', on); o.setAttribute('aria-checked', on); });
      forceStep('6'); resultEl.hidden = true; s6.setParams({ regime: b.getAttribute('data-regime') });
    });
  });
  runBtn.addEventListener('click', function () { forceStep('6'); resultEl.hidden = true; s6.run(); });
  $('#newStream').addEventListener('click', function () { if (s6.phase === 'running') return; forceStep('6'); resultEl.hidden = true; s6.newStream(); });
  s6.onTick(function (what) {
    if (what === 'start') { runBtn.disabled = true; runBtn.textContent = 'Running\u2026'; }
    else { runBtn.disabled = false; runBtn.textContent = 'Run again'; }
  });
  s6.onDone(function (s, set, prevBest, nowBest) {
    var regime = set.regime === 'volatile' ? 'volatile day' : 'normal day';
    var head = s.pnl >= 0 ? sgn(s.pnl) + '. You kept the spread.' : sgn(s.pnl) + '. The market got you.';
    var v;
    if (s.informed < -Math.max(25, s.spread * 0.6)) v = 'Informed traders took ' + sgn(s.informed).replace('\u2212', '') + ' of the ' + sgn(s.spread).replace('+', '') + ' your spread earned across ' + s.jumps + ' news jumps. A wider spread would have made most of those sweeps unprofitable.';
    else if (s.drift < -25 && s.peak >= 7) v = 'Your inventory hit ' + s.peak + ' lots and the price walked away from it, costing ' + sgn(s.drift).replace('\u2212', '') + '. Try more skew, so the pile never gets that big.';
    else if (s.pnl > 0) v = 'Spread income outran the damage. Now try the ' + (set.regime === 'normal' ? 'volatile' : 'normal') + ' regime with the same knobs and see who needs a wider cushion.';
    else v = 'You earned ' + sgn(s.spread).replace('+', '') + ' from the spread but gave more back. Too tight earns little per fill; too wide leaves customers on the table.';
    var b = nowBest;
    resultEl.innerHTML = '<h3>' + head + '</h3><dl>' +
      '<dt>Spread captured</dt><dd class="' + cls(s.spread) + '">' + sgn(s.spread) + '</dd>' +
      '<dt>Lost to informed traders</dt><dd class="' + cls(s.informed - 0.01) + '">' + (Math.round(s.informed) === 0 ? '$0' : sgn(s.informed)) + '</dd>' +
      '<dt>Inventory drift</dt><dd class="' + cls(s.drift) + '">' + sgn(s.drift) + '</dd>' +
      '<dt class="tot">Final P&amp;L</dt><dd class="tot ' + cls(s.pnl) + '">' + sgn(s.pnl) + '</dd></dl>' +
      '<p>' + v + '</p>' +
      '<p class="best">' + s.fills + ' fills (' + s.infFills + ' to informed traders) \u00b7 peak inventory ' + s.peak + ' lots \u00b7 best on a ' + regime + ' this session: ' + sgn(b.pnl) + ' at ' + b.spread + '\u00a2, skew ' + b.skew.toFixed(1) + '</p>';
    resultEl.hidden = false;
    try { resultEl.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'instant' : 'smooth' }); } catch (e) {}
  });
  knobsInit();
  function knobsInit() { setText($('#spreadHint'), 'Quotes ' + usd(5000 - 3) + ' / ' + usd(5000 + 3)); }

  /* --------------------------------------------------- step activation */
  var LEG = {
    s1: [['bid', 'buyer'], ['ask', 'seller']],
    s2: [['bid', 'bids: waiting to buy'], ['ask', 'asks: waiting to sell']],
    mm: [['bid', 'buyers / bids'], ['ask', 'sellers / asks'], ['mm', 'market maker']],
    s5: [['bid', 'bid'], ['ask', 'ask'], ['amber', 'informed trader'], ['mm', 'fair value']],
    s6: [['bid', 'your bid'], ['ask', 'your ask'], ['amber', 'informed trader'], ['mm', 'true price']]
  };
  var legendEl = $('#legend'), legendKey = null;
  function setLegend(key) {
    if (key === legendKey) return; legendKey = key;
    legendEl.innerHTML = LEG[key].map(function (a) { return '<i class="sw ' + a[0] + '"></i>' + a[1]; }).join(' ');
  }
  var stageChap = $('#stageChap'), stageTitle = $('#stageTitle'), stageCap = $('#stageCaption');
  var navBtns = $$('#chapnav button'), navCh = null;
  function setNav(ch) {
    var r = scrolly.getBoundingClientRect(), vh = window.innerHeight;
    var live = r.top < vh * 0.55 && r.bottom > vh * 0.35;
    var want = live ? (ch || curStepCh) : null;
    if (ch) curStepCh = ch;
    if (want === navCh) return; navCh = want;
    navBtns.forEach(function (b) { if (b.dataset.chap === want) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
  }
  var curStepCh = null;
  function activate(el, force) {
    var id = el.dataset.step;
    if (id === curStep && !force) return;
    prevStep = curStep; curStep = id;
    stepEls.forEach(function (s) { s.classList.toggle('active', s === el); });
    var ch = el.dataset.ch;
    setNav(ch);
    setText(stageChap, 'Ch. ' + ch);
    if (stageTitle.textContent !== el.dataset.title) {
      stageTitle.style.opacity = 0;
      setTimeout(function () { stageTitle.textContent = el.dataset.title; stageTitle.style.opacity = 1; }, reduced() ? 0 : 140);
    }
    setText(stageCap, el.dataset.caption || '');
    var key = el.dataset.scene;
    setLegend(key);
    if (key !== curScene) {
      if (curScene) scenes[curScene].g.classList.remove('on');
      scenes[key].g.classList.add('on');
      curScene = key;
    }
    scenes[key].enter(id, prevStep, el.dataset.mode);
  }
  function forceStep(id) {
    if (curStep === id) return;
    var el = $('.step[data-step="' + id + '"]');
    if (el) activate(el, true);
  }

  /* ------------------------------------------------------------ scrolling */
  var scrolly = $('#scrolly'), wrap = $('.stage-wrap'), progress = $('#progress');
  var ticking = false;
  function isMobile() { return window.innerWidth <= 900; }
  function focusLine() {
    var vh = window.innerHeight;
    if (isMobile()) { var sb = wrap.getBoundingClientRect().bottom; return sb + (vh - sb) * 0.3; }
    return vh * 0.5;
  }
  function onScroll() {
    ticking = false;
    var doc = document.documentElement;
    var max = Math.max(1, doc.scrollHeight - window.innerHeight);
    progress.style.transform = 'scaleX(' + clamp(window.scrollY / max, 0, 1).toFixed(4) + ')';
    var fl = focusLine(), pick = stepEls[0];
    for (var i = 0; i < stepEls.length; i++) { if (stepEls[i].getBoundingClientRect().top <= fl) pick = stepEls[i]; }
    activate(pick);
    setNav(null);
  }
  function requestTick() { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }
  window.addEventListener('scroll', requestTick, { passive: true });
  window.addEventListener('resize', function () { requestTick(); });

  function goTo(id) {
    var behavior = reduced() ? 'instant' : 'smooth';
    if (id === 'top') { window.scrollTo({ top: 0, behavior: behavior }); return; }
    var el = $('.step[data-step="' + id + '"]');
    if (!el) return;
    var r = el.getBoundingClientRect(), vh = window.innerHeight, y = window.scrollY, top;
    if (isMobile()) {
      var sb = wrap.getBoundingClientRect().bottom;
      top = y + r.top - sb - 10;
    } else if (r.height > vh * 0.95) {
      top = y + r.top - 80;
    } else {
      top = y + r.top + r.height / 2 - vh / 2;
    }
    top = Math.max(0, top);
    if (Math.abs(top - y) > vh * 2.2) behavior = 'instant';   // long jumps: no tour through every scene
    window.scrollTo({ top: top, behavior: behavior });
  }
  window.storyGoTo = goTo;
  $$('[data-go]').forEach(function (b) {
    b.addEventListener('click', function (e) { e.preventDefault(); goTo(b.getAttribute('data-go')); });
  });

  /* ------------------------------------------------------- frame + resize */
  var last = performance.now();
  function loop(now) {
    var dt = Math.min(100, now - last); last = now;
    if (inView && !document.hidden && curScene) scenes[curScene].frame(now, dt);
    requestAnimationFrame(loop);
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      var was = inView; inView = es[0].isIntersecting;
      if (inView && !was && curStep === '1a') s1.enter('1a');
      if (inView && !was && curStep === '5a') s5.enter('5a');
    }, { threshold: 0.05 }).observe(scrolly);
  } else inView = true;
  if ('ResizeObserver' in window) new ResizeObserver(function () { relayout(); }).observe(canvas);
  window.addEventListener('resize', relayout);
  if (rmq.addEventListener) rmq.addEventListener('change', function () { if (reduced()) { mm.setAuto(false); var af = $('#autoFlow'); if (af) af.checked = false; } });

  measure(); relayout();
  if (reduced()) { $('#autoFlow').checked = false; mm.setAuto(false); }
  onScroll();
  if (!curStep) activate(stepEls[0], true);
  requestAnimationFrame(function (t) { last = t; requestAnimationFrame(loop); });
})();
