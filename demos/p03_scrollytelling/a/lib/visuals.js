/* =====================================================================
   parts/visuals.js — six inline-SVG scenes + hero graphic + scene-6 HUD.
   Exposes window.MMViz per contract §6.4. Render functions are pure of time:
   no timers, no rAF, no randomness; idempotent (same args -> same DOM).
   Moving / resizing elements carry class `mv` (or `vbar`) and are positioned with
   style.transform; fades set inline opacity (class `fade`).
   ===================================================================== */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var VB_W = 600, VB_H = 560;
  var DATA = {
    book: {
      bids: [[4998, 400], [4997, 900], [4996, 600], [4995, 1500], [4994, 700], [4993, 1100]],
      asks: [[5002, 300], [5003, 800], [5004, 1200], [5005, 500], [5006, 1000], [5007, 700]]
    },
    ch1: { buyer: [1, 4], seller: [7, 10] }
  };

  var built = false;
  var S = {};            // per-scene refs
  var H = null;          // hero ref

  /* ---------- tiny helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function T(key, vars) { return window.MM ? window.MM.t(key, vars) : key; }
  function F() { return window.MM.fmt; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, p) { return a + (b - a) * p; }
  function r1(v) { return Math.round(v * 10) / 10; }
  function r2(v) { return Math.round(v * 100) / 100; }

  function el(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
        if (k === 'cls') n.setAttribute('class', attrs[k]);
        else if (k === 'text') n.textContent = attrs[k];
        else n.setAttribute(k, attrs[k]);
      }
    }
    if (parent) parent.appendChild(n);
    return n;
  }
  function txt(parent, cls, x, y, str, anchor) {
    var n = el('text', { cls: cls, x: x, y: y }, parent);
    if (anchor && anchor !== 'start') n.setAttribute('text-anchor', anchor);
    n.textContent = str == null ? '' : str;
    n.__t = n.textContent;
    return n;
  }
  function setText(n, s) { if (n.__t !== s) { n.textContent = s; n.__t = s; } }
  function setAttr(n, k, v) { var key = '__a_' + k; if (n[key] !== v) { n.setAttribute(k, v); n[key] = v; } }
  function setCls(n, c) { setAttr(n, 'class', c); }
  function op(n, v) {
    var s = v <= 0.001 ? '0' : (v >= 0.999 ? '1' : String(Math.round(v * 1000) / 1000));
    if (n.__o !== s) { n.style.opacity = s; n.__o = s; }
  }
  function mv(n, x, y, extra) {
    var s = 'translate(' + r2(x) + 'px,' + r2(y) + 'px)' + (extra ? ' ' + extra : '');
    if (n.__m !== s) { n.style.transform = s; n.__m = s; }
  }
  function mkSvg(host, w, h, keep) {
    if (!keep) host.textContent = '';
    var s = el('svg', {
      viewBox: '0 0 ' + (w || VB_W) + ' ' + (h || VB_H),
      preserveAspectRatio: 'xMidYMid meet', width: '100%', height: '100%',
      role: 'presentation', focusable: 'false'
    });
    host.appendChild(s);
    return s;
  }
  function g(parent, viz, cls) {
    var a = {};
    if (viz) a['data-viz'] = viz;
    if (cls) a.cls = cls;
    return el('g', a, parent);
  }
  function estW(str, perChar) { return (str ? str.length : 0) * perChar; }
  function usd(n, sign) { return F().usd(n, sign ? { sign: true } : undefined); }

  /* person glyph (head + shoulders), stroke only */
  function person(parent, x, y, s) {
    var k = s || 1;
    var gg = el('g', { transform: 'translate(' + x + ',' + y + ') scale(' + k + ')' }, parent);
    el('circle', { cx: 0, cy: -9, r: 7, cls: 'vbar-person' }, gg);
    el('path', { d: 'M-12,13 C-12,0 12,0 12,13', cls: 'vbar-person' }, gg);
    return gg;
  }

  /* quote tag: rounded rect with "Ask  $50.02" */
  function mkTag(parent, kind, w, h, labelKey, viz) {
    var gg = el('g', { cls: 'mv fade' }, parent);
    if (viz) gg.setAttribute('data-viz', viz);
    el('rect', { x: 0, y: 0, width: w, height: h, rx: 4, cls: kind === 'ask' ? 'vtag-ask' : 'vtag-bid' }, gg);
    var lab = txt(gg, 'vt vt-b fs20 ' + (kind === 'ask' ? 'vt-ask' : 'vt-bid'), 12, h / 2 + 7, T(labelKey), 'start');
    var pr = txt(gg, 'vt vt-mono fs24 ' + (kind === 'ask' ? 'vt-ask' : 'vt-bid'), w - 12, h / 2 + 8, '', 'end');
    return { g: gg, label: lab, price: pr, w: w, h: h };
  }

  /* order particles pool (scenes 3, 4) */
  function syncOrders(layer, pool, orders, place) {
    var used = {}, i, o, n;
    orders = orders || [];
    for (i = 0; i < orders.length; i++) {
      o = orders[i];
      n = pool[o.id];
      if (!n) {
        n = el('circle', { r: 11, cls: 'mv ' + (o.side === 'buy' ? 'vorder-buy' : 'vorder-sell') }, layer);
        pool[o.id] = n;
      }
      used[o.id] = true;
      place(n, o);
    }
    for (var id in pool) {
      if (Object.prototype.hasOwnProperty.call(pool, id) && !used[id]) {
        if (pool[id].parentNode) pool[id].parentNode.removeChild(pool[id]);
        delete pool[id];
      }
    }
  }
  function orderOpacity(p) { return p < 0.82 ? 1 : clamp((1 - p) / 0.18, 0, 1); }

  /* =================================================================
     SCENE 1 — An empty market (timeline)
     ================================================================= */
  function X1(t) { return 60 + 50 * t; }

  function build1() {
    var host = $('viz-1'); if (!host) return;
    var svg = mkSvg(host), R = {}; S[1] = R;

    /* the "screen" with the frozen price */
    var scr = g(svg, 'screen');
    el('rect', { x: 20, y: 8, width: 560, height: 160, rx: 6, cls: 'vf-paper2 vs-rule' }, scr);
    txt(scr, 'vt fs18', 40, 42, T('v1.screen_price'));
    R.price = txt(scr, 'vt vt-serif vt-ink fs84', 38, 118, F().px(5000));
    R.bookMark = el('rect', { x: 544, y: 28, width: 16, height: 16, rx: 3, cls: 'vf-none vs-axis vs-dash-s' }, scr);
    R.bookTxt = txt(scr, 'vt vt-b vt-ink fs18', 534, 42, T('v1.book_empty'), 'end');
    var lp = g(scr, 'last-print');
    txt(lp, 'vt vt-mono fs18', 560, 152, T('v1.last_trade'), 'end');

    /* gap band (behind everything on the timeline) */
    R.band = el('rect', { x: 0, y: 0, width: 150, height: 268, cls: 'mv vscale vf-sig-soft' }, svg);
    mv(R.band, X1(4), 210, 'scale(0.0001,1)');

    /* timeline: gridlines, axis, labels */
    var tl = g(svg, 'timeline');
    var s;
    for (s = 0; s <= 10; s++) {
      el('line', { x1: X1(s), y1: 210, x2: X1(s), y2: 478, cls: 'vs-rule' }, tl);
    }
    el('line', { x1: 60, y1: 478, x2: 560, y2: 478, cls: 'vs-axis' }, tl);
    for (s = 0; s <= 10; s += 2) {
      el('line', { x1: X1(s), y1: 478, x2: X1(s), y2: 486, cls: 'vs-axis' }, tl);
      txt(tl, 'vt vt-mono vt-2 fs18', X1(s), 508, String(s), 'middle');
    }
    txt(tl, 'vt vt-3 fs18', 310, 542, T('v1.axis'), 'middle');
    /* lane labels */
    txt(svg, 'vt vt-3 fs18', 54, 286, T('v1.buyer'), 'end');
    txt(svg, 'vt vt-3 fs18', 54, 424, T('v1.seller'), 'end');
    el('line', { x1: 60, y1: 280, x2: 560, y2: 280, cls: 'vs-rule vs-dash-s' }, svg);
    el('line', { x1: 60, y1: 418, x2: 560, y2: 418, cls: 'vs-rule vs-dash-s' }, svg);

    /* buyer */
    R.buyerWant = txt(svg, 'vt vt-b vt-bid fs18 fade', 110, 246, T('v1.buyer_want'));
    R.buyerBar = el('rect', { x: 0, y: 0, width: 150, height: 48, rx: 4, cls: 'mv vscale vbar-bid', 'data-viz': 'buyer-bar' }, svg);
    mv(R.buyerBar, X1(1), 256, 'scale(0.0001,1)');
    R.buyerTag = txt(svg, 'vt vt-2 vt-b fs18 halo mv fade', 0, 0, T('v1.waiting'));
    /* seller */
    R.sellerWant = txt(svg, 'vt vt-b vt-ask fs18 fade', 560, 384, T('v1.seller_want'), 'end');
    R.sellerBar = el('rect', { x: 0, y: 0, width: 150, height: 48, rx: 4, cls: 'mv vscale vbar-ask', 'data-viz': 'seller-bar' }, svg);
    mv(R.sellerBar, X1(7), 394, 'scale(0.0001,1)');
    R.sellerTag = txt(svg, 'vt vt-2 vt-b fs18 fade', 400, 424, T('v1.too_late'), 'end');

    /* gap bracket + label */
    R.gap = g(svg, 'gap', 'fade');
    el('path', { d: 'M' + X1(4) + ',334 V350 M' + X1(4) + ',342 H' + X1(7) + ' M' + X1(7) + ',334 V350', cls: 'vs-sig vs-round' }, R.gap);
    txt(R.gap, 'vt vt-b vt-sig fs18', (X1(4) + X1(7)) / 2, 326, T('v1.gap'), 'middle');

    /* No trade stamp */
    R.noTrade = g(svg, 'no-trade', 'mv fade');
    el('rect', { x: -68, y: -22, width: 136, height: 44, rx: 4, cls: 'vstamp' }, R.noTrade);
    txt(R.noTrade, 'vt vt-b vt-ink fs22', 0, 8, T('v1.no_trade'), 'middle');
    mv(R.noTrade, 478, 300, 'rotate(-4deg)');

    /* cursor */
    R.cursor = g(svg, 'clock-cursor', 'mv');
    el('line', { x1: 0, y1: 206, x2: 0, y2: 478, cls: 'vs-ink' }, R.cursor);
    el('circle', { cx: 0, cy: 478, r: 6, cls: 'vf-ink' }, R.cursor);
    R.chip = g(svg, null, 'mv');
    el('rect', { x: -52, y: 178, width: 104, height: 28, rx: 3, cls: 'vchip' }, R.chip);
    R.clock = txt(R.chip, 'vt vt-mono vt-paper fs18', 0, 198, F().clock(0), 'middle');
  }

  function render1(p) {
    var R = S[1]; if (!R) return;
    var t = clamp(+((p && p.t) != null ? p.t : 0), 0, 10);
    var b = DATA.ch1.buyer, sl = DATA.ch1.seller;
    var bStarted = t >= b[0], bPresent = t >= b[0] && t < b[1];
    var sStarted = t >= sl[0], sPresent = t >= sl[0] && t <= sl[1];

    /* band: the three seconds nobody was there */
    mv(R.band, X1(b[1]), 210, 'scale(' + Math.max(0.0001, r2(clamp((t - b[1]) / (sl[0] - b[1]), 0, 1))) + ',1)');

    /* buyer */
    var bs = clamp((t - b[0]) / (b[1] - b[0]), 0, 1);
    mv(R.buyerBar, X1(b[0]), 256, 'scale(' + Math.max(0.0001, r2(bs)) + ',1)');
    setCls(R.buyerBar, 'mv vscale ' + (t >= b[1] ? 'vbar-gone' : 'vbar-bid'));
    op(R.buyerWant, bStarted ? 1 : 0);
    setText(R.buyerTag, T(bPresent ? 'v1.waiting' : 'v1.gave_up'));
    mv(R.buyerTag, X1(Math.min(t, b[1])) + 10, 286);
    op(R.buyerTag, bStarted ? 1 : 0);

    /* seller */
    var ss = clamp((t - sl[0]) / (sl[1] - sl[0]), 0, 1);
    mv(R.sellerBar, X1(sl[0]), 394, 'scale(' + Math.max(0.0001, r2(ss)) + ',1)');
    op(R.sellerWant, sStarted ? 1 : 0);
    op(R.sellerTag, sStarted ? 1 : 0);

    /* verdict */
    op(R.gap, sStarted ? 1 : 0);
    op(R.noTrade, sStarted ? 1 : 0);

    /* screen */
    if (bPresent) {
      setText(R.bookTxt, T('v1.book_one'));
      setCls(R.bookMark, 'vf-bid vs-bid');
    } else if (sPresent) {
      setText(R.bookTxt, T('v1.book_one'));
      setCls(R.bookMark, 'vf-ask vs-ask');
    } else {
      setText(R.bookTxt, T('v1.book_empty'));
      setCls(R.bookMark, 'vf-none vs-axis vs-dash-s');
    }

    /* cursor */
    mv(R.cursor, X1(t), 0);
    mv(R.chip, clamp(X1(t), 60, 544), 0);
    setText(R.clock, F().clock(t));
  }

  /* =================================================================
     SCENE 2 — The order book (vertical price ladder)
     ================================================================= */
  var L2 = { x0: 130, k: 0.24, rowH: 28, top: 58, hi: 5007 };
  function Y2(c) { return L2.top + (L2.hi - c) * L2.rowH; }

  function build2() {
    var host = $('viz-2'); if (!host) return;
    var svg = mkSvg(host), R = {}; S[2] = R;
    R.rows = {}; R.hits = [];
    var c, i, v;

    /* spread band (behind ladders) */
    R.band = el('rect', { x: 124, y: Y2(5002), width: 456, height: Y2(4998) - Y2(5002), cls: 'vf-sig-soft fade' }, svg);

    /* depth gridlines + axis labels */
    var gx = g(svg, 'depth-axis');
    for (v = 0; v <= 1500; v += 500) {
      var xx = L2.x0 + v * L2.k;
      el('line', { x1: xx, y1: 44, x2: xx, y2: 470, cls: 'vs-rule' }, gx);
      txt(gx, 'vt vt-mono vt-2 fs18', xx, 522, F().num(v), 'middle');
    }
    txt(gx, 'vt vt-3 fs18', L2.x0, 550, T('v2.depth_axis'), 'start');

    /* price axis + headers */
    el('line', { x1: 124, y1: 44, x2: 124, y2: 464, cls: 'vs-axis' }, svg);
    txt(svg, 'vt vt-3 fs18', 112, 28, T('v2.price_axis'), 'end');
    R.hAsks = txt(svg, 'vt vt-b vt-ask fs20', L2.x0, 28, T('v2.asks'));
    R.hBids = txt(svg, 'vt vt-b vt-bid fs20', L2.x0, 494, T('v2.bids'));

    /* empty price ticks (4999..5001) */
    for (c = 5001; c >= 4999; c--) {
      el('line', { x1: 124, y1: Y2(c), x2: 580, y2: Y2(c), cls: 'vs-rule vs-dash-s' }, svg);
      txt(svg, 'vt vt-mono vt-3 fs18', 112, Y2(c) + 6, F().px(c), 'end');
    }

    /* ladders */
    var la = g(svg, 'ladder-asks'), lb = g(svg, 'ladder-bids');
    function mkRow(parent, side, c, q, idx) {
      var cls = side === 'ask' ? 'vbar-ask' : 'vbar-bid';
      var row = el('g', { 'data-viz': 'row-' + side + '-' + c, cls: 'fade' }, parent);
      var y = Y2(c);
      var pr = txt(row, 'vt vt-mono fs18 ' + (side === 'ask' ? 'vt-ask' : 'vt-bid'), 112, y + 6, F().px(c), 'end');
      var bar = el('rect', { x: L2.x0, y: y - 11, width: q * L2.k, height: 22, rx: 3, cls: 'vbar ' + cls }, row);
      var num = txt(row, 'vt vt-mono vt-ink fs18 mv', 0, 0, F().num(q), 'start');
      var hit = el('rect', { x: 124, y: y - 14, width: 456, height: 28, cls: 'vhit' }, row);
      var rec = { side: side, c: c, q0: q, idx: idx, g: row, bar: bar, num: num, price: pr, hit: hit, y: y, q: q, vis: 0 };
      R.rows[side + c] = rec;
      R.hits.push(rec);
      return rec;
    }
    for (i = 0; i < DATA.book.asks.length; i++) mkRow(la, 'ask', DATA.book.asks[i][0], DATA.book.asks[i][1], i);
    for (i = 0; i < DATA.book.bids.length; i++) mkRow(lb, 'bid', DATA.book.bids[i][0], DATA.book.bids[i][1], i);

    /* "Nobody waits here" */
    R.nobody = txt(svg, 'vt vt-3 vt-it fs18 halo fade', 142, 234, T('v2.no_one'));

    /* mid line + label */
    R.mid = g(svg, 'mid-line', 'fade');
    el('line', { x1: 124, y1: Y2(5000), x2: 516, y2: Y2(5000), cls: 'vs-sig vs-dash' }, R.mid);
    txt(R.mid, 'vt vt-b vt-sig fs18 halo', 516, Y2(5000) - 8, T('v2.mid'), 'end');

    /* spread bracket */
    R.spread = g(svg, 'spread-bracket', 'fade');
    var yA = Y2(5002), yB = Y2(4998);
    el('path', { d: 'M532,' + yA + ' H548 M540,' + yA + ' V' + yB + ' M532,' + yB + ' H548', cls: 'vs-sig vs-round' }, R.spread);
    txt(R.spread, 'vt vt-b vt-sig fs18 halo', 526, Y2(5000) + 28, T('v2.spread'), 'end');

    /* best bid / best ask tags */
    R.bestAsk = txt(svg, 'vt vt-3 fs18 fade', 580, Y2(5002) - 16, T('v2.best_ask'), 'end');
    R.bestBid = txt(svg, 'vt vt-3 fs18 fade', 580, Y2(4998) + 34, T('v2.best_bid'), 'end');

    /* flash label */
    R.flash = g(svg, null, 'mv fade');
    R.flashBg = el('rect', { x: 0, y: -14, width: 200, height: 26, rx: 3, cls: 'vf-sig-soft vs-sig' }, R.flash);
    R.flashBg.setAttribute('style', 'stroke-width:1.5');
    R.flashTxt = txt(R.flash, 'vt vt-b vt-ink fs18', 10, 4, '', 'start');

    /* tooltip */
    R.tip = g(svg, null, 'mv fade');
    R.tipBg = el('rect', { x: 0, y: 0, width: 300, height: 34, rx: 4, cls: 'vtip-bg' }, R.tip);
    R.tipTxt = txt(R.tip, 'vt vt-paper fs18 vt-b', 12, 23, '', 'start');
    op(R.tip, 0); R.tip.style.pointerEvents = 'none';
    R.tipFor = null;

    function showTip(rec) {
      if (rec.vis <= 0.3 || rec.q <= 0) { hideTip(); return; }
      var s = T(rec.side === 'bid' ? 'v2.tip_bid' : 'v2.tip_ask', { q: F().num(rec.q), p: F().px(rec.c) });
      var w = Math.min(584, estW(s, 9.6) + 26);
      setText(R.tipTxt, s);
      R.tipBg.setAttribute('width', w);
      var x = clamp(L2.x0 + rec.q * L2.k - w / 2, 8, VB_W - 8 - w);
      var y = rec.y - 50; if (y < 36) y = rec.y + 22;
      mv(R.tip, x, y);
      op(R.tip, 1);
      R.tipFor = rec;
    }
    function hideTip() { op(R.tip, 0); R.tipFor = null; }
    R.showTip = showTip; R.hideTip = hideTip;
    R.hits.forEach(function (rec) {
      rec.hit.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') showTip(rec); });
      rec.hit.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') hideTip(); });
      rec.hit.addEventListener('click', function () { if (R.tipFor === rec) hideTip(); else showTip(rec); });
    });
    svg.addEventListener('pointerdown', function (e) {
      if (e.target && e.target.getAttribute && e.target.getAttribute('class') === 'vhit') return;
      hideTip();
    });
  }

  function render2(p) {
    var R = S[2]; if (!R) return;
    p = p || {};
    var rows = p.rows == null ? 6 : clamp(+p.rows, 0, 6);
    var focus = p.focus || 'none';
    var book = p.book || null;
    var qty = {}, i, k, rec;
    if (book) {
      for (i = 0; i < book.bids.length; i++) qty[book.bids[i][0]] = book.bids[i][1];
      for (i = 0; i < book.asks.length; i++) qty[book.asks[i][0]] = book.asks[i][1];
    }
    for (k in R.rows) {
      if (!Object.prototype.hasOwnProperty.call(R.rows, k)) continue;
      rec = R.rows[k];
      var q = book ? (qty[rec.c] || 0) : rec.q0;
      var reveal = clamp(rows - rec.idx, 0, 1);
      rec.q = q; rec.vis = q > 0 ? reveal : 0;
      var sx = Math.max(0.0001, q / rec.q0) * (0.15 + 0.85 * reveal);
      mv(rec.bar, 0, 0, 'scale(' + r2(Math.min(sx, 1.0001)) + ',1)');
      var w = rec.q0 * L2.k * Math.min(sx, 1);
      mv(rec.num, L2.x0 + w + 8, rec.y + 6);
      setText(rec.num, F().num(q));
      op(rec.g, rec.vis);
      rec.hit.style.pointerEvents = rec.vis > 0.3 ? 'all' : 'none';
    }
    if (R.tipFor) { if (R.tipFor.vis <= 0.3 || R.tipFor.q <= 0) R.hideTip(); }

    /* spread / mid only while the best quotes are the originals */
    var intact = !book || ((qty[4998] || 0) > 0 && (qty[5002] || 0) > 0);
    var spreadOn = focus === 'spread' && intact;
    var midOn = focus === 'mid' && intact;
    op(R.band, spreadOn ? 1 : (midOn ? 0.55 : 0));
    op(R.spread, spreadOn ? 1 : (midOn ? 0.45 : 0));
    op(R.mid, midOn ? 1 : 0);
    op(R.nobody, (spreadOn || midOn) ? 1 : 0);
    op(R.bestAsk, (spreadOn && rows >= 1) ? 1 : 0);
    op(R.bestBid, (spreadOn && rows >= 1) ? 1 : 0);

    /* flash */
    if (p.flash) {
      var fr = R.rows[p.flash.side + p.flash.cents];
      var s = T('v2.filled', { q: F().num(p.flash.shares), p: F().px(p.flash.cents) });
      var fw = estW(s, 10.2) + 20;
      setText(R.flashTxt, s);
      R.flashBg.setAttribute('width', fw);
      mv(R.flash, 588 - fw, fr ? fr.y : Y2(p.flash.cents));
      op(R.flash, 1);
    } else {
      op(R.flash, 0);
    }
  }

  /* =================================================================
     SCENE 3 — Market maker with quotes on both sides
     ================================================================= */
  function build3() {
    var host = $('viz-3'); if (!host) return;
    var svg = mkSvg(host), R = {}; S[3] = R;
    R.pool = {};

    txt(svg, 'vt vt-b vt-ink fs20', 30, 44, T('v3.buyers'));
    txt(svg, 'vt vt-b vt-ink fs20', 570, 44, T('v3.sellers'), 'end');
    el('line', { x1: 30, y1: 220, x2: 150, y2: 220, cls: 'vs-rule vs-dash' }, svg);
    el('line', { x1: 450, y1: 220, x2: 570, y2: 220, cls: 'vs-rule vs-dash' }, svg);
    person(svg, 44, 214, 1.1); person(svg, 556, 214, 1.1);

    /* mid line (behind the desk) */
    R.midG = g(svg, 'mid-line');
    el('line', { x1: 300, y1: 96, x2: 300, y2: 304, cls: 'vs-sig vs-dash' }, R.midG);
    txt(R.midG, 'vt vt-b vt-sig fs18', 300, 86, T('v3.mid'), 'middle');

    /* desk */
    var mm = g(svg, 'mm');
    el('rect', { x: 150, y: 110, width: 300, height: 50, cls: 'vf-ink' }, mm);
    txt(mm, 'vt vt-b vt-paper fs22', 300, 143, T('v3.mm'), 'middle');
    var qa = g(mm, 'quote-ask'), qb = g(mm, 'quote-bid');
    el('rect', { x: 150, y: 160, width: 150, height: 120, cls: 'vtag-ask' }, qa);
    el('rect', { x: 300, y: 160, width: 150, height: 120, cls: 'vtag-bid' }, qb);
    txt(qa, 'vt vt-2 fs18', 225, 190, T('v3.sells_at'), 'middle');
    R.askPx = txt(qa, 'vt vt-mono vt-ask fs34', 225, 236, '', 'middle');
    txt(qa, 'vt vt-2 fs18', 225, 264, T('v3.size'), 'middle');
    txt(qb, 'vt vt-2 fs18', 375, 190, T('v3.buys_at'), 'middle');
    R.bidPx = txt(qb, 'vt vt-mono vt-bid fs34', 375, 236, '', 'middle');
    txt(qb, 'vt vt-2 fs18', 375, 264, T('v3.size'), 'middle');

    R.layer = g(svg, 'order-layer');

    /* counters */
    el('rect', { x: 20, y: 330, width: 170, height: 110, rx: 4, cls: 'vcard' }, svg);
    el('rect', { x: 410, y: 330, width: 170, height: 110, rx: 4, cls: 'vcard' }, svg);
    el('rect', { x: 34, y: 347, width: 14, height: 14, rx: 2, cls: 'vf-ask' }, svg);
    el('rect', { x: 424, y: 347, width: 14, height: 14, rx: 2, cls: 'vf-bid' }, svg);
    txt(svg, 'vt vt-b vt-ink fs18', 56, 361, T('v3.count_sold'));
    txt(svg, 'vt vt-b vt-ink fs18', 446, 361, T('v3.count_bought'));
    R.sold = txt(svg, 'vt vt-serif vt-ink fs44', 34, 420, '0');
    R.sold.setAttribute('data-viz', 'count-sold');
    R.bought = txt(svg, 'vt vt-serif vt-ink fs44', 424, 420, '0');
    R.bought.setAttribute('data-viz', 'count-bought');
    R.pnlG = g(svg, 'pnl-readout');
    el('rect', { x: 205, y: 330, width: 190, height: 110, rx: 4, cls: 'pnl-bg' }, R.pnlG);
    txt(R.pnlG, 'vt vt-b vt-ink fs18', 300, 361, T('v3.pnl'), 'middle');
    R.pnl = txt(R.pnlG, 'vt vt-serif vt-bid fs36', 300, 416, '', 'middle');
    txt(svg, 'vt vt-b vt-bid fs20', 300, 472, T('v3.per_fill'), 'middle');
    R.inv = txt(svg, 'vt vt-mono vt-2 fs20', 300, 520, '', 'middle');
  }

  function render3(p) {
    var R = S[3]; if (!R) return;
    p = p || {};
    var bid = p.bid == null ? 4998 : p.bid, ask = p.ask == null ? 5002 : p.ask;
    setText(R.askPx, F().px(ask));
    setText(R.bidPx, F().px(bid));
    setText(R.sold, F().num(p.sold || 0));
    setText(R.bought, F().num(p.bought || 0));
    var pnl = p.pnl || 0;
    setText(R.pnl, usd(pnl, true));
    setText(R.inv, T('v3.inv') + ' ' + F().sh(p.inv || 0));
    syncOrders(R.layer, R.pool, p.orders, function (n, o) {
      var pp = clamp(o.p, 0, 1);
      var x = o.side === 'buy' ? lerp(72, 136, pp) : lerp(528, 464, pp);
      mv(n, x, 220);
      op(n, orderOpacity(pp));
      setCls(n, 'mv ' + (o.side === 'buy' ? 'vorder-buy' : 'vorder-sell'));
    });
  }

  /* =================================================================
     SCENE 4 — Inventory gauge + skewed quotes (vertical price axis)
     ================================================================= */
  var L4 = { top: 214, bot: 540, hi: 5008, lo: 4992 };
  function Y4(c) { return L4.top + (L4.hi - c) * (L4.bot - L4.top) / (L4.hi - L4.lo); }

  function build4() {
    var host = $('viz-4'); if (!host) return;
    var svg = mkSvg(host), R = {}; S[4] = R;
    R.pool = {};

    /* gauge */
    var gg = g(svg, 'gauge');
    txt(gg, 'vt vt-b vt-ink fs20', 60, 30, T('v4.gauge_title'));
    R.invBig = txt(gg, 'vt vt-serif vt-ink fs34', 540, 34, '', 'end');
    txt(gg, 'vt vt-3 fs18', 60, 62, T('v4.short'));
    txt(gg, 'vt vt-3 fs18', 300, 62, T('v4.flat'), 'middle');
    txt(gg, 'vt vt-3 fs18', 540, 62, T('v4.long'), 'end');
    el('rect', { x: 60, y: 70, width: 480, height: 34, rx: 3, cls: 'vf-paper2 vs-rule' }, gg);
    [180, 420].forEach(function (x) { el('line', { x1: x, y1: 70, x2: x, y2: 104, cls: 'vs-rule' }, gg); });
    R.fill = el('rect', { x: 0, y: 0, width: 240, height: 34, cls: 'mv vf-ink', 'data-viz': 'gauge-fill' }, gg);
    mv(R.fill, 300, 70, 'scale(0.0001,1)');
    el('line', { x1: 300, y1: 64, x2: 300, y2: 110, cls: 'vs-ink' }, gg);
    el('line', { x1: 60, y1: 64, x2: 60, y2: 110, cls: 'vs-ask vs-dash' }, gg);
    el('line', { x1: 540, y1: 64, x2: 540, y2: 110, cls: 'vs-ask vs-dash' }, gg);
    txt(gg, 'vt vt-3 fs18', 60, 132, T('v4.limit'));
    txt(gg, 'vt vt-3 fs18', 540, 132, T('v4.limit'), 'end');
    R.risk = txt(svg, 'vt vt-b vt-ask fs20', 300, 166, '', 'middle');
    R.risk.setAttribute('data-viz', 'risk-readout');

    /* price axis */
    var ax = g(svg, 'price-axis'), c;
    el('line', { x1: 80, y1: L4.top, x2: 80, y2: L4.bot, cls: 'vs-axis' }, ax);
    for (c = L4.hi; c >= L4.lo; c -= 2) {
      el('line', { x1: 80, y1: Y4(c), x2: 580, y2: Y4(c), cls: 'vs-rule' }, ax);
      if ((c - L4.lo) % 4 === 0) txt(ax, 'vt vt-mono vt-3 fs18', 72, Y4(c) + 6, F().px(c), 'end');
    }
    txt(svg, 'vt vt-b vt-ink fs18', 96, 240, T('v4.buyers'));
    txt(svg, 'vt vt-b vt-ink fs18', 570, 240, T('v4.sellers'), 'end');
    R.skewTxt = txt(svg, 'vt vt-2 vt-it fs18 halo', 330, 268, '', 'middle');

    /* mid line */
    R.midG = g(svg, 'mid-line');
    el('line', { x1: 80, y1: Y4(5000), x2: 580, y2: Y4(5000), cls: 'vs-sig vs-dash' }, R.midG);
    txt(R.midG, 'vt vt-b vt-sig fs18 halo', 580, Y4(5000) - 8, T('v4.mid'), 'end');

    /* ghosts (where unskewed quotes sit) */
    R.ghostAsk = el('rect', { x: 0, y: 0, width: 156, height: 40, rx: 4, cls: 'mv fade vtag-ghost' }, svg);
    R.ghostBid = el('rect', { x: 0, y: 0, width: 156, height: 40, rx: 4, cls: 'mv fade vtag-ghost' }, svg);
    mv(R.ghostAsk, 222, Y4(5002) - 20); mv(R.ghostBid, 222, Y4(4998) - 20);

    /* quote tags */
    R.askTag = mkTag(svg, 'ask', 156, 40, 'v4.ask', 'quote-ask');
    R.bidTag = mkTag(svg, 'bid', 156, 40, 'v4.bid', 'quote-bid');
    R.layer = g(svg, 'order-layer');
  }

  function render4(p) {
    var R = S[4]; if (!R) return;
    p = p || {};
    var inv = +p.inv || 0;
    var bid = p.bid === undefined ? 4998 : p.bid, ask = p.ask === undefined ? 5002 : p.ask;
    var f = clamp(inv / 1000, -1, 1);
    mv(R.fill, 300, 70, 'scale(' + (f === 0 ? 0.0001 : r2(f * 1)) + ',1)');
    setText(R.invBig, (inv > 0 ? '+' : (inv < 0 ? '\u2212' : '')) + F().sh(inv));
    var risk = Math.abs(inv) * 0.10;
    setText(R.risk, T('v4.risk', { loss: F().usd(risk) }));
    setCls(R.risk, 'vt vt-b fs20 ' + (inv === 0 ? 'vt-3' : 'vt-ask'));

    /* tags */
    if (ask == null) { op(R.askTag.g, 0); } else {
      mv(R.askTag.g, 222, Y4(ask) - 20); op(R.askTag.g, 1); setText(R.askTag.price, F().px(ask));
    }
    if (bid == null) { op(R.bidTag.g, 0); } else {
      mv(R.bidTag.g, 222, Y4(bid) - 20); op(R.bidTag.g, 1); setText(R.bidTag.price, F().px(bid));
    }
    var shift = (ask == null ? 5002 : ask) - 5002;
    shift = shift === 0 && bid != null ? bid - 4998 : shift;
    var moved = (ask != null && ask !== 5002) || (bid != null && bid !== 4998);
    op(R.ghostAsk, moved ? 1 : 0);
    op(R.ghostBid, (moved && !(ask != null && Math.abs(Y4(ask) - Y4(4998)) < 42)) ? 1 : 0);
    var lower = -shift;
    if (p.skewOn && lower !== 0) {
      setText(R.skewTxt, T('v4.skew_on', { shift: String(Math.abs(lower)) }));
    } else if (p.skewOn) {
      setText(R.skewTxt, T('v4.skew_off'));
    } else {
      setText(R.skewTxt, moved && lower !== 0 ? T('v4.skew_on', { shift: String(Math.abs(lower)) }) : T('v4.skew_off'));
    }

    syncOrders(R.layer, R.pool, p.orders, function (n, o) {
      var pp = clamp(o.p, 0, 1);
      var yq = o.side === 'buy' ? (ask == null ? 5002 : ask) : (bid == null ? 4998 : bid);
      var x = o.side === 'buy' ? lerp(110, 210, pp) : lerp(550, 390, pp);
      mv(n, x, Y4(yq));
      op(n, orderOpacity(pp));
      setCls(n, 'mv ' + (o.side === 'buy' ? 'vorder-buy' : 'vorder-sell'));
    });
  }

  /* =================================================================
     SCENE 5 — News outruns the quotes
     ================================================================= */
  var L5 = { top: 108, hi: 5050, k: 6 };
  function Y5(c) { return L5.top + (L5.hi - c) * L5.k; }

  function build5() {
    var host = $('viz-5'); if (!host) return;
    var svg = mkSvg(host), R = {}; S[5] = R;

    /* axis */
    var ax = g(svg, 'price-axis'), c;
    txt(svg, 'vt vt-3 fs18', 76, 92, T('v5.axis'), 'end');
    el('line', { x1: 84, y1: Y5(5050), x2: 84, y2: Y5(4980), cls: 'vs-axis' }, ax);
    for (c = 4980; c <= 5050; c += 10) {
      el('line', { x1: 84, y1: Y5(c), x2: 580, y2: Y5(c), cls: 'vs-rule' }, ax);
      txt(ax, 'vt vt-mono vt-3 fs18', 76, Y5(c) + 6, F().px(c), 'end');
    }

    /* news banner */
    R.news = g(svg, 'news-banner', 'fade');
    el('rect', { x: 20, y: 4, width: 560, height: 68, rx: 4, cls: 'vf-sig-soft vs-sig' }, R.news);
    el('rect', { x: 32, y: 12, width: 112, height: 26, rx: 3, cls: 'vf-ink' }, R.news);
    txt(R.news, 'vt vt-mono vt-paper fs18', 88, 31, T('v5.news'), 'middle');
    txt(R.news, 'vt vt-b vt-ink fs20', 34, 62, T('v5.headline'));

    /* stale gap bracket (between true line and stale ask) */
    R.stale = g(svg, 'stale-gap', 'fade');
    R.staleLine = el('line', { x1: 385, y1: 0, x2: 385, y2: 100, cls: 'vs-ask mv vscale' }, R.stale);
    R.staleTop = el('line', { x1: 377, y1: 0, x2: 393, y2: 0, cls: 'vs-ask mv' }, R.stale);
    R.staleBot = el('line', { x1: 377, y1: 0, x2: 393, y2: 0, cls: 'vs-ask mv' }, R.stale);
    R.staleTxt = txt(R.stale, 'vt vt-b vt-ask fs18 halo mv', 0, 0, '', 'end');

    /* true value line */
    R.trueG = g(svg, 'true-line', 'mv');
    el('line', { x1: 84, y1: 0, x2: 580, y2: 0, cls: 'vl-val' }, R.trueG);
    R.trueTxt = txt(R.trueG, 'vt vt-b vt-sig fs18 halo', 580, -9, '', 'end');

    /* quotes */
    R.askTag = mkTag(svg, 'ask', 150, 38, 'v5.ask', 'quote-ask');
    R.bidTag = mkTag(svg, 'bid', 150, 38, 'v5.bid', 'quote-bid');
    R.newQ = txt(svg, 'vt vt-b vt-ink fs18 fade', 495, 0, T('v5.requote'), 'middle');

    /* informed order */
    R.inf = g(svg, 'informed-order', 'fade');
    R.infDot = el('circle', { r: 12, cls: 'mv vorder-inf' }, R.inf);
    R.infL1 = txt(R.inf, 'vt vt-b vt-ink fs18 mv', 0, 0, T('v5.informed'));
    R.infL2 = txt(R.inf, 'vt vt-2 fs18 mv', 0, 0, T('v5.takes'));

    /* readouts */
    R.loss = txt(svg, 'vt vt-serif vt-ask fs28 halo fade', 104, 456, '', 'start');
    R.loss.setAttribute('data-viz', 'loss-readout');
    R.be = txt(svg, 'vt vt-b vt-sig fs20 halo fade', 104, 518, '', 'start');
    R.be.setAttribute('data-viz', 'breakeven-readout');
  }

  function render5(p) {
    var R = S[5]; if (!R) return;
    p = p || {};
    var phase = p.phase || 'quiet';
    var tv = p.trueValue == null ? 5000 : +p.trueValue;
    var bid = p.bid === undefined ? 4998 : p.bid, ask = p.ask === undefined ? 5002 : p.ask;

    /* banner */
    op(R.news, phase === 'quiet' ? 0 : 1);

    /* true value */
    mv(R.trueG, 0, Y5(tv));
    setText(R.trueTxt, T('v5.true') + ' ' + F().px(Math.round(tv)));

    /* quotes: tags rest on their price level (ask above, bid below) */
    if (ask == null) { op(R.askTag.g, 0); } else {
      mv(R.askTag.g, 200, Y5(ask) - R.askTag.h); op(R.askTag.g, 1); setText(R.askTag.price, F().px(Math.round(ask)));
    }
    if (bid == null) { op(R.bidTag.g, 0); } else {
      mv(R.bidTag.g, 420, Y5(bid)); op(R.bidTag.g, 1); setText(R.bidTag.price, F().px(Math.round(bid)));
    }
    var showNew = phase === 'requote' && bid != null;
    if (showNew) mv(R.newQ, 495, Y5(bid) + R.bidTag.h + 24);
    op(R.newQ, showNew ? 1 : 0);

    /* stale bracket */
    var gap = ask == null ? 0 : tv - ask;
    var staleOn = phase === 'news' && ask != null && gap > 2;
    if (ask != null) {
      var y0 = Y5(tv), y1 = Y5(ask), h = Math.max(1, y1 - y0);
      mv(R.staleLine, 0, y0, 'scale(1,' + r2(h / 100) + ')');
      mv(R.staleTop, 0, y0); mv(R.staleBot, 0, y1);
      mv(R.staleTxt, 377, (y0 + y1) / 2 + 6);
      setText(R.staleTxt, T('v5.stale', { gap: String(Math.round(gap)) }));
    }
    op(R.stale, staleOn ? 1 : 0);

    /* informed order */
    var inf = p.informed;
    if (inf) {
      var pp = clamp(inf.p, 0, 1);
      var ay = Y5(ask == null ? 5002 : ask);
      var cy = ay - R.askTag.h / 2;
      mv(R.infDot, lerp(98, 188, pp), cy);
      mv(R.infL1, 96, ay - R.askTag.h - 30);
      mv(R.infL2, 96, ay - R.askTag.h - 8);
      op(R.inf, 1);
      op(R.infDot, pp < 0.97 ? 1 : 0);
    } else {
      op(R.inf, 0);
    }

    /* loss + break-even */
    var loss = +p.loss || 0;
    setText(R.loss, T('v5.loss', { loss: usd(-loss) }));
    op(R.loss, loss > 0 ? 1 : 0);
    var sc = p.spreadC;
    if (phase === 'requote' && sc != null) {
      setText(R.be, T('v5.breakeven', { spread: String(Math.round(sc)) }));
      op(R.be, 1);
    } else {
      op(R.be, 0);
    }
  }

  /* =================================================================
     SCENE 6 — Three-panel chart + HUD
     ================================================================= */
  var C6 = { x0: 84, x1: 584, P: { y0: 56, y1: 254 }, Q: { y0: 294, y1: 404 }, I: { y0: 442, y1: 522 }, ticks: 150, H: 560, compact: false };
  function setLayout6(compact) {
    C6.compact = !!compact;
    if (compact) {
      C6.P = { y0: 30, y1: 190 }; C6.Q = { y0: 222, y1: 306 }; C6.I = { y0: 338, y1: 402 }; C6.H = 436;
    } else {
      C6.P = { y0: 56, y1: 254 }; C6.Q = { y0: 294, y1: 404 }; C6.I = { y0: 442, y1: 522 }; C6.H = 560;
    }
  }
  var mq6 = null;
  function X6(tick) { return C6.x0 + (C6.x1 - C6.x0) * (tick / C6.ticks); }

  function build6() {
    var host = $('viz-6'); if (!host) return;
    host.textContent = '';
    if (!mq6 && window.matchMedia) {
      mq6 = window.matchMedia('(max-width: 700px)');
      var onMq = function () { if (!built) return; var last = S[6] && S[6].last; build6(); if (last) render6(last); };
      if (mq6.addEventListener) mq6.addEventListener('change', onMq); else if (mq6.addListener) mq6.addListener(onMq);
    }
    setLayout6(mq6 && mq6.matches);
    var R = {}; S[6] = R;
    R.markers = [];

    /* HUD (HTML) */
    var hud = document.createElement('div');
    hud.className = 'hud';
    function cell(key, id, withSub) {
      var c = document.createElement('div'); c.className = 'hud__cell';
      var l = document.createElement('span'); l.className = 'hud__label'; l.textContent = T(key);
      var v = document.createElement('span'); v.className = 'hud__value'; v.id = id; v.setAttribute('data-viz', id);
      var sub = document.createElement('span'); sub.className = 'hud__sub';
      c.appendChild(l); c.appendChild(v); c.appendChild(sub);
      hud.appendChild(c);
      return { cell: c, value: v, sub: sub };
    }
    R.hPnl = cell('hud.pnl', 'hud-pnl');
    R.hFills = cell('hud.fills', 'hud-fills');
    R.hInv = cell('hud.inv', 'hud-inv');
    R.hClock = cell('hud.clock', 'hud-clock');
    host.appendChild(hud);

    var svg = mkSvg(host, VB_W, C6.H, true); R.svg = svg;
    var defs = el('defs', null, svg);
    var zy = (C6.Q.y0 + C6.Q.y1) / 2;
    var cp = el('clipPath', { id: 'mmviz-clip-pos' }, defs);
    el('rect', { x: C6.x0, y: C6.Q.y0, width: C6.x1 - C6.x0, height: zy - C6.Q.y0 }, cp);
    var cn = el('clipPath', { id: 'mmviz-clip-neg' }, defs);
    el('rect', { x: C6.x0, y: zy, width: C6.x1 - C6.x0, height: C6.Q.y1 - zy }, cn);

    /* legend */
    var lg = g(svg, 'legend'); if (C6.compact) lg.style.display = 'none';
    el('line', { x1: 6, y1: 17, x2: 30, y2: 17, cls: 'vl-val' }, lg);
    txt(lg, 'vt vt-2 fs18', 36, 23, T('v6.value'));
    el('rect', { x: 150, y: 10, width: 24, height: 14, cls: 'vband' }, lg);
    el('line', { x1: 150, y1: 10, x2: 174, y2: 10, cls: 'vl-ask' }, lg);
    el('line', { x1: 150, y1: 24, x2: 174, y2: 24, cls: 'vl-bid' }, lg);
    txt(lg, 'vt vt-2 fs18', 180, 23, T('v6.quotes'));
    el('circle', { cx: 312, cy: 17, r: 6, cls: 'vdot-bid' }, lg);
    el('circle', { cx: 330, cy: 17, r: 6, cls: 'vdot-ask' }, lg);
    txt(lg, 'vt vt-2 fs18', 342, 23, T('v6.fill'));
    el('circle', { cx: 410, cy: 17, r: 6, cls: 'vdot-ask' }, lg);
    el('circle', { cx: 410, cy: 17, r: 10, cls: 'vring' }, lg);
    txt(lg, 'vt vt-2 fs18', 428, 23, T('v6.pickoff'));

    /* panels: titles, frames, gridlines */
    function frame(P, title, titleY) {
      txt(svg, 'vt vt-b vt-ink fs18', C6.x0, titleY, T(title));
      el('rect', { x: C6.x0, y: P.y0, width: C6.x1 - C6.x0, height: P.y1 - P.y0, cls: 'vf-surface vs-axis' }, svg);
    }
    frame(C6.P, 'v6.price', C6.P.y0 - 10);
    frame(C6.Q, 'v6.pnl', C6.Q.y0 - 10);
    frame(C6.I, 'v6.inv', C6.I.y0 - 8);
    var s;
    for (s = 0; s <= 15; s += 5) {
      var xx = X6(s * 10);
      [C6.P, C6.Q, C6.I].forEach(function (P) {
        el('line', { x1: xx, y1: P.y0, x2: xx, y2: P.y1, cls: 'vs-rule' }, svg);
      });
      txt(svg, 'vt vt-mono vt-2 fs18', xx, C6.I.y1 + 26, String(s), 'middle');
    }
    txt(svg, 'vt vt-3 fs18', 334, C6.I.y1 + 26, T('v6.time'), 'middle');

    /* y labels */
    R.pHi = txt(svg, 'vt vt-mono vt-3 fs18', 78, C6.P.y0 + 6, '', 'end');
    R.pMid = txt(svg, 'vt vt-mono vt-3 fs18', 78, (C6.P.y0 + C6.P.y1) / 2 + 6, '', 'end');
    R.pLo = txt(svg, 'vt vt-mono vt-3 fs18', 78, C6.P.y1 + 6, '', 'end');
    R.qHi = txt(svg, 'vt vt-mono vt-3 fs18', 78, C6.Q.y0 + 6, '', 'end');
    txt(svg, 'vt vt-mono vt-3 fs18', 78, zy + 6, '$0', 'end');
    R.qLo = txt(svg, 'vt vt-mono vt-3 fs18', 78, C6.Q.y1 + 6, '', 'end');
    txt(svg, 'vt vt-mono vt-3 fs18', 78, C6.I.y0 + 6, '+' + F().num(1000), 'end');
    txt(svg, 'vt vt-mono vt-3 fs18', 78, (C6.I.y0 + C6.I.y1) / 2 + 6, '0', 'end');
    txt(svg, 'vt vt-mono vt-3 fs18', 78, C6.I.y1 + 6, '\u2212' + F().num(1000), 'end');
    /* limit lines */
    el('line', { x1: C6.x0, y1: C6.I.y0, x2: C6.x1, y2: C6.I.y0, cls: 'vs-ask vs-dash' }, svg);
    el('line', { x1: C6.x0, y1: C6.I.y1, x2: C6.x1, y2: C6.I.y1, cls: 'vs-ask vs-dash' }, svg);
    el('line', { x1: C6.x0, y1: (C6.I.y0 + C6.I.y1) / 2, x2: C6.x1, y2: (C6.I.y0 + C6.I.y1) / 2, cls: 'vs-ink-thin' }, svg);
    el('line', { x1: C6.x0, y1: zy, x2: C6.x1, y2: zy, cls: 'vs-ink-thin' }, svg);

    /* price panel dynamic */
    R.preview = el('rect', { x: C6.x0, y: 0, width: C6.x1 - C6.x0, height: 10, cls: 'vband' }, svg);
    R.pvAskL = el('line', { x1: C6.x0, x2: C6.x1, y1: 0, y2: 0, cls: 'vl-ask vs-dash' }, svg);
    R.pvBidL = el('line', { x1: C6.x0, x2: C6.x1, y1: 0, y2: 0, cls: 'vl-bid vs-dash' }, svg);
    R.pvAskT = txt(svg, 'vt vt-mono vt-ask fs18 halo', 580, 0, '', 'end');
    R.pvBidT = txt(svg, 'vt vt-mono vt-bid fs18 halo', 580, 0, '', 'end');
    R.pvV = el('line', { x1: C6.x0, x2: C6.x1, y1: 0, y2: 0, cls: 'vl-val vs-dash-s' }, svg);

    var chartP = g(svg, 'chart-price');
    R.band = el('path', { d: '', cls: 'vband' }, chartP);
    R.askP = el('path', { d: '', cls: 'vl-ask' }, chartP);
    R.bidP = el('path', { d: '', cls: 'vl-bid' }, chartP);
    R.vP = el('path', { d: '', cls: 'vl-val' }, chartP);
    R.vEnd = el('circle', { r: 5, cls: 'vf-sig mv fade' }, chartP);
    R.fillG = g(svg, 'fill-markers');
    R.idle = txt(svg, 'vt vt-2 vt-it fs20 fade', 334, C6.P.y0 + 38, T('v6.idle'), 'middle');
    R.pulled = txt(svg, 'vt vt-b vt-ask fs18 halo fade', 334, C6.P.y0 + 22, T('v6.pulled'), 'middle');

    /* pnl panel */
    var chartQ = g(svg, 'chart-pnl');
    R.qPos = el('path', { d: '', cls: 'varea-pos', 'clip-path': 'url(#mmviz-clip-pos)' }, chartQ);
    R.qNeg = el('path', { d: '', cls: 'varea-neg', 'clip-path': 'url(#mmviz-clip-neg)' }, chartQ);
    R.qLine = el('path', { d: '', cls: 'vl-ink' }, chartQ);

    /* inventory panel */
    var chartI = g(svg, 'chart-inv');
    R.iArea = el('path', { d: '', cls: 'varea-inv' }, chartI);
    R.iLine = el('path', { d: '', cls: 'vl-ink' }, chartI);

    /* now cursor */
    R.now = el('line', { x1: 0, x2: 0, y1: C6.P.y0, y2: C6.I.y1, cls: 'vs-ink-thin vs-dash-s mv fade' }, svg);
  }

  function pxy(v, lo, hi, P) { return P.y0 + (hi - v) / (hi - lo) * (P.y1 - P.y0); }
  function pathLine(arr, n, xf, yf) {
    var d = '', run = false, i, v;
    for (i = 0; i <= n; i++) {
      v = arr[i];
      if (v == null) { run = false; continue; }
      d += (run ? 'L' : 'M') + r1(xf(i)) + ',' + r1(yf(v));
      run = true;
    }
    return d;
  }

  function render6(p) {
    var R = S[6]; if (!R) return;
    p = p || {};
    R.last = p;
    var status = p.status || 'idle';
    var spreadC = p.spreadC == null ? 4 : +p.spreadC;
    var ser = p.series || null;
    var tick = clamp(Math.round(+p.tick || 0), 0, C6.ticks);
    var has = !!(ser && ser.V && ser.V.length > 1 && tick > 0);
    var n = has ? Math.min(tick, ser.V.length - 1) : 0;
    var fills = p.fills || [];
    var i, f;

    /* ---- price scale ---- */
    var lo = 5000 - 3, hi = 5000 + 3;
    if (has) {
      lo = Infinity; hi = -Infinity;
      for (i = 0; i <= n; i++) {
        var vv = ser.V[i], bb = ser.bid ? ser.bid[i] : null, aa = ser.ask ? ser.ask[i] : null;
        if (vv < lo) lo = vv; if (vv > hi) hi = vv;
        if (bb != null && bb < lo) lo = bb; if (bb != null && bb > hi) hi = bb;
        if (aa != null && aa < lo) lo = aa; if (aa != null && aa > hi) hi = aa;
      }
      lo -= 3; hi += 3;
    } else {
      lo = 5000 - 20; hi = 5000 + 20;
    }
    if (hi - lo < 40) { var cc = (hi + lo) / 2; lo = cc - 20; hi = cc + 20; }
    lo = Math.floor(lo); hi = Math.ceil(hi);
    var P = C6.P, Q = C6.Q, I = C6.I;
    var xf = function (k) { return X6(k); };
    var yP = function (v) { return pxy(v, lo, hi, P); };
    setText(R.pHi, F().px(hi)); setText(R.pMid, F().px(Math.round((hi + lo) / 2))); setText(R.pLo, F().px(lo));

    /* ---- idle preview ---- */
    var showPreview = !has;
    var yAsk = yP(5000 + spreadC / 2), yBid = yP(5000 - spreadC / 2);
    R.preview.setAttribute('y', r1(yAsk)); R.preview.setAttribute('height', r1(Math.max(1, yBid - yAsk)));
    R.pvAskL.setAttribute('y1', r1(yAsk)); R.pvAskL.setAttribute('y2', r1(yAsk));
    R.pvBidL.setAttribute('y1', r1(yBid)); R.pvBidL.setAttribute('y2', r1(yBid));
    R.pvV.setAttribute('y1', r1(yP(5000))); R.pvV.setAttribute('y2', r1(yP(5000)));
    R.pvAskT.setAttribute('y', r1(yAsk - 6)); R.pvBidT.setAttribute('y', r1(yBid + 19));
    setText(R.pvAskT, F().px(5000 + spreadC / 2)); setText(R.pvBidT, F().px(5000 - spreadC / 2));
    [R.preview, R.pvAskL, R.pvBidL, R.pvAskT, R.pvBidT, R.pvV].forEach(function (e) { op(e, showPreview ? 1 : 0); });
    op(R.idle, (status === 'idle' && !has) ? 1 : 0);

    /* ---- series paths ---- */
    var dBand = '', dAsk = '', dBid = '', dV = '';
    if (has) {
      dV = pathLine(ser.V, n, xf, yP);
      dAsk = pathLine(ser.ask || [], n, xf, yP);
      dBid = pathLine(ser.bid || [], n, xf, yP);
      var runStart = -1, j;
      for (i = 0; i <= n + 1; i++) {
        var ok = i <= n && ser.bid && ser.ask && ser.bid[i] != null && ser.ask[i] != null;
        if (ok && runStart < 0) runStart = i;
        if (!ok && runStart >= 0) {
          var end = i - 1;
          dBand += 'M' + r1(xf(runStart)) + ',' + r1(yP(ser.ask[runStart]));
          for (j = runStart + 1; j <= end; j++) dBand += 'L' + r1(xf(j)) + ',' + r1(yP(ser.ask[j]));
          for (j = end; j >= runStart; j--) dBand += 'L' + r1(xf(j)) + ',' + r1(yP(ser.bid[j]));
          dBand += 'Z';
          runStart = -1;
        }
      }
    }
    setAttr(R.band, 'd', dBand); setAttr(R.askP, 'd', dAsk); setAttr(R.bidP, 'd', dBid); setAttr(R.vP, 'd', dV);
    if (has) {
      mv(R.vEnd, xf(n), yP(ser.V[n])); op(R.vEnd, status === 'running' ? 1 : 0);
      mv(R.now, xf(n), 0); op(R.now, status === 'running' ? 1 : 0);
    } else { op(R.vEnd, 0); op(R.now, 0); }

    /* pulled-quote note */
    var pulled = has && (ser.bid[n] == null || ser.ask[n] == null);
    op(R.pulled, pulled ? 1 : 0);

    /* ---- fills ---- */
    var informed = 0, m, shown = 0;
    for (i = 0; i < fills.length; i++) {
      f = fills[i];
      if (f.informed) informed++;
      if (f.tick > n) continue;
      m = R.markers[shown];
      if (!m) {
        m = { g: el('g', null, R.fillG), ring: null, dot: null, key: '' };
        m.ring = el('circle', { r: 11, cls: 'vring' }, m.g);
        m.dot = el('circle', { r: 5.5, cls: 'vdot-bid' }, m.g);
        R.markers[shown] = m;
      }
      var cx = r1(xf(f.tick)), cy = r1(yP(f.price));
      var key = cx + '|' + cy + '|' + f.side + '|' + (f.informed ? 1 : 0);
      if (m.key !== key) {
        m.key = key;
        m.dot.setAttribute('cx', cx); m.dot.setAttribute('cy', cy);
        m.dot.setAttribute('r', f.informed ? 7 : 5.5);
        m.dot.setAttribute('class', f.side === 'sell' ? 'vdot-bid' : 'vdot-ask');
        m.ring.setAttribute('cx', cx); m.ring.setAttribute('cy', cy);
        m.ring.style.display = f.informed ? '' : 'none';
        m.g.style.display = '';
      }
      shown++;
    }
    for (i = shown; i < R.markers.length; i++) {
      if (R.markers[i].key !== 'hidden') { R.markers[i].g.style.display = 'none'; R.markers[i].key = 'hidden'; }
    }
    var pickedCount = 0;
    for (i = 0; i < fills.length; i++) if (fills[i].informed && fills[i].tick <= n) pickedCount++;

    /* ---- P&L ---- */
    var pnlArr = has ? ser.pnl : null, maxAbs = 0;
    if (pnlArr) for (i = 0; i <= n; i++) { var a = Math.abs(pnlArr[i] || 0); if (a > maxAbs) maxAbs = a; }
    var M = Math.max(60, Math.ceil(maxAbs / 10) * 10);
    var zy = (Q.y0 + Q.y1) / 2;
    var yQ = function (v) { return zy - (clamp(v, -M, M) / M) * (zy - Q.y0); };
    setText(R.qHi, '+$' + F().num(M)); setText(R.qLo, '\u2212$' + F().num(M));
    var dQ = '', dQA = '';
    if (pnlArr) {
      dQ = pathLine(pnlArr, n, xf, yQ);
      dQA = 'M' + r1(xf(0)) + ',' + r1(zy);
      for (i = 0; i <= n; i++) dQA += 'L' + r1(xf(i)) + ',' + r1(yQ(pnlArr[i] || 0));
      dQA += 'L' + r1(xf(n)) + ',' + r1(zy) + 'Z';
    }
    setAttr(R.qLine, 'd', dQ); setAttr(R.qPos, 'd', dQA); setAttr(R.qNeg, 'd', dQA);

    /* ---- inventory (shares; accepts lots from the engine) ---- */
    var invArr = has ? ser.inv : null, dI = '', dIA = '';
    if (invArr) {
      var mx = 0; for (i = 0; i <= n; i++) { var ai = Math.abs(invArr[i] || 0); if (ai > mx) mx = ai; }
      var scale = mx <= 10 ? 100 : 1;
      var iz = (I.y0 + I.y1) / 2;
      var yI = function (v) { return iz - (clamp(v * scale, -1000, 1000) / 1000) * (iz - I.y0); };
      dI = 'M' + r1(xf(0)) + ',' + r1(yI(invArr[0] || 0));
      for (i = 1; i <= n; i++) dI += 'H' + r1(xf(i)) + 'V' + r1(yI(invArr[i] || 0));
      dIA = 'M' + r1(xf(0)) + ',' + r1(iz) + 'V' + r1(yI(invArr[0] || 0)) + dI.slice(dI.indexOf('H')) + 'V' + r1(iz) + 'Z';
      R.invNow = (invArr[n] || 0) * scale;
    } else { R.invNow = 0; }
    setAttr(R.iLine, 'd', dI); setAttr(R.iArea, 'd', dIA);

    /* ---- HUD ---- */
    var pnlNow = pnlArr ? (pnlArr[n] || 0) : 0;
    var pnlTxt = pnlNow > 0.004 || pnlNow < -0.004 ? usd(pnlNow, true) : F().usd(0);
    setText(R.hPnl.value, pnlTxt);
    setCls(R.hPnl.value, 'hud__value' + (pnlNow > 0.004 ? ' is-pos' : (pnlNow < -0.004 ? ' is-neg' : '')));
    setText(R.hFills.value, String(has ? (function () { var c = 0; for (var q = 0; q < fills.length; q++) if (fills[q].tick <= n) c++; return c; })() : 0));
    if (R.hFills.sub.__t !== pickedCount) {
      R.hFills.sub.textContent = '';
      var bEl = document.createElement('b'); bEl.textContent = String(pickedCount);
      R.hFills.sub.appendChild(bEl);
      R.hFills.sub.appendChild(document.createTextNode(' ' + T('hud.picked')));
      R.hFills.sub.__t = pickedCount;
    }
    var iv = Math.round(R.invNow);
    setText(R.hInv.value, (iv > 0 ? '+' : (iv < 0 ? '\u2212' : '')) + F().num(Math.abs(iv)));
    var left = Math.max(0, C6.ticks - tick) / 10;
    setText(R.hClock.value, left.toFixed(1) + 's');
  }

  /* =================================================================
     HERO — a bid column and an ask column with a gap between them
     ================================================================= */
  function renderIntro() {
    var host = $('intro-viz'); if (!host) return;
    if (H && H.svg && H.svg.parentNode === host) return;   // static: draw once
    var svg = mkSvg(host, 520, 460); H = { svg: svg };
    var pitch = 26, y0 = 44, k = 0.15, cx = 260;
    var asks = DATA.book.asks, bids = DATA.book.bids, i;
    var rowY = function (r) { return y0 + r * pitch; };
    /* rule lines */
    for (i = 0; i < 15; i++) {
      el('line', { x1: 20, y1: rowY(i), x2: 500, y2: rowY(i), cls: 'vs-rule' }, svg);
    }
    el('line', { x1: cx, y1: rowY(0) - 14, x2: cx, y2: rowY(14) + 14, cls: 'vs-axis' }, svg);
    /* asks: rows 5..0 (best ask next to the gap), growing right */
    for (i = 0; i < asks.length; i++) {
      var ra = 5 - i;
      el('rect', { x: cx + 6, y: rowY(ra) - 9, width: asks[i][1] * k, height: 18, rx: 3, cls: 'vbar-ask' }, svg);
    }
    /* bids: rows 9..14, growing left */
    for (i = 0; i < bids.length; i++) {
      var rb = 9 + i, w = bids[i][1] * k;
      el('rect', { x: cx - 6 - w, y: rowY(rb) - 9, width: w, height: 18, rx: 3, cls: 'vbar-bid' }, svg);
    }
    /* the middle: mid-price, a number nobody can trade at */
    el('line', { x1: 20, y1: rowY(7), x2: 500, y2: rowY(7), cls: 'vs-sig vs-dash' }, svg);
    el('circle', { cx: cx, cy: rowY(7), r: 8, cls: 'vf-sig' }, svg);
    el('circle', { cx: cx, cy: rowY(7), r: 13, cls: 'vf-none vs-sig' }, svg);
    txt(svg, 'vt vt-b vt-sig fs18 halo', 500, rowY(7) - 12, T('v2.mid'), 'end');
    txt(svg, 'vt vt-b vt-ask fs18', 500, 24, T('v2.asks'), 'end');
    txt(svg, 'vt vt-b vt-bid fs18', 20, rowY(14) + 36, T('v2.bids'));
  }

  /* =================================================================
     Public API
     ================================================================= */
  var ERRORS = [];
  function safe(fn) { try { fn(); } catch (e) { ERRORS.push(String(e && e.stack || e)); } }

  function init() {
    if (built) return;
    built = true;
    safe(build1); safe(build2); safe(build3); safe(build4); safe(build5); safe(build6);
    safe(renderIntro);
    safe(function () { render1({ t: 0.5 }); });
    safe(function () { render2({ rows: 6, focus: 'none', book: null, flash: null }); });
    safe(function () { render3({ bid: 4998, ask: 5002, orders: [], sold: 0, bought: 0, pnl: 0, inv: 0 }); });
    safe(function () { render4({ inv: 0, bid: 4998, ask: 5002, skewOn: false, orders: [] }); });
    safe(function () { render5({ phase: 'quiet', trueValue: 5000, bid: 4998, ask: 5002, informed: null, loss: 0, pct: 20, spreadC: 12 }); });
    safe(function () { render6({ status: 'idle', regime: 'normal', spreadC: 4, skew: 0.5, tick: 0, series: null, fills: [] }); });
  }

  function guard(fn) { return function (p) { if (!built) init(); try { fn(p); } catch (e) { ERRORS.push(String(e && e.stack || e)); } }; }

  window.MMViz = {
    DATA: DATA,
    errors: ERRORS,
    init: init,
    renderIntro: function () { safe(renderIntro); },
    render1: guard(render1),
    render2: guard(render2),
    render3: guard(render3),
    render4: guard(render4),
    render5: guard(render5),
    render6: guard(render6)
  };

  function boot() { init(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
