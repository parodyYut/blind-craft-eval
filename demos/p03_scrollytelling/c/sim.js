/* Sandbox simulation engine — pure, seeded, deterministic.
   Prices are in cents (true value starts at 5000 = $50.00). Sizes are shares.
   P&L in dollars = (cash + inventory * trueValue) / 100, with cash in cent-shares. */
(function (root) {
  'use strict';

  var STEPS = 150;      // 15 s at 10 steps per second
  var DT = 0.1;
  var LAG = 3;          // market maker sees the true value 0.3 s late
  var SIZE = 100;       // size of an ordinary order
  var INV_LIMIT = 1000; // hard inventory limit, in shares
  var V0 = 5000;

  var REGIMES = {
    normal:   { label: 'Normal day',   sigma: 0.30, lambda: 0.75, jumps: 0, tolMean: 3.2, informedSize: 200 },
    volatile: { label: 'Volatile day', sigma: 0.80, lambda: 0.75, jumps: 3, tolMean: 3.2, informedSize: 200 }
  };

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) {
    var u = 1 - r(), v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function poisson(r, lam) {
    var L = Math.exp(-lam), k = 0, p = 1;
    do { k++; p *= r(); } while (p > L);
    return k - 1;
  }

  // The stream does not depend on the market maker's dials, so every setting
  // faces exactly the same orders and the same news.
  function makeStream(regime, seed) {
    var cfg = REGIMES[regime], r = rng(seed * 7919 + (regime === 'volatile' ? 17 : 3));
    var jumpAt = {}, n = 0, guard = 0, jumpList = [];
    while (n < cfg.jumps && guard++ < 200) {
      var s = 20 + Math.floor(r() * 110), ok = true;
      jumpList.forEach(function (j) { if (Math.abs(j - s) < 28) ok = false; });
      if (!ok) continue;
      var size = 9 + r() * 7, dir = r() < 0.5 ? -1 : 1;
      jumpAt[s] = dir * size; jumpList.push(s); n++;
    }
    var V = V0, steps = [];
    for (var t = 0; t < STEPS; t++) {
      var jump = jumpAt[t] || 0;
      V += gauss(r) * cfg.sigma + jump;
      var orders = [], k = poisson(r, cfg.lambda);
      for (var i = 0; i < k; i++) orders.push({ side: r() < 0.5 ? 1 : -1, tol: -Math.log(1 - r()) * cfg.tolMean });
      steps.push({ V: V, jump: jump, orders: orders, informedU: r() });
    }
    return { regime: regime, seed: seed, cfg: cfg, steps: steps };
  }

  function simulate(stream, params) {
    var spread = params.spread, skew = params.skew, h = spread / 2, cfg = stream.cfg;
    var inv = 0, cash = 0, fills = [], series = [];
    var edgeUn = 0, edgeInf = 0, nInf = 0, nFill = 0, maxInv = 0;

    function fill(t, V, mmSide, price, size, informed) {
      // mmSide: -1 = market maker sold, +1 = market maker bought
      if (mmSide === -1) { cash += price * size; inv -= size; edge = (price - V) * size; }
      else { cash -= price * size; inv += size; edge = (V - price) * size; }
      if (informed) { edgeInf += edge; nInf++; } else { edgeUn += edge; }
      nFill++;
      if (Math.abs(inv) > maxInv) maxInv = Math.abs(inv);
      fills.push({ t: t, side: mmSide, price: price, size: size, informed: informed, edge: edge / 100 });
    }
    var edge = 0;

    for (var t = 0; t < STEPS; t++) {
      var st = stream.steps[t], V = st.V, ref = stream.steps[Math.max(0, t - LAG)].V;
      var shift = skew * inv / 100;
      var bid = ref - shift - h, ask = ref - shift + h;
      var canBid = inv < INV_LIMIT, canAsk = inv > -INV_LIMIT;
      // an informed trader acts whenever a stale quote is worth more than ~0.5 cents to them
      if (st.informedU < 0.85) {
        if (canAsk && V - ask > 0.5) fill(t, V, -1, ask, cfg.informedSize, true);
        else if (canBid && bid - V > 0.5) fill(t, V, 1, bid, cfg.informedSize, true);
      }
      for (var i = 0; i < st.orders.length; i++) {
        var o = st.orders[i];
        canBid = inv < INV_LIMIT; canAsk = inv > -INV_LIMIT;
        shift = skew * inv / 100; bid = ref - shift - h; ask = ref - shift + h;
        if (o.side === 1) { if (canAsk && ask - V <= o.tol) fill(t, V, -1, ask, SIZE, false); }
        else { if (canBid && V - bid <= o.tol) fill(t, V, 1, bid, SIZE, false); }
      }
      shift = skew * inv / 100;
      series.push({
        V: V, bid: inv < INV_LIMIT ? ref - shift - h : null, ask: inv > -INV_LIMIT ? ref - shift + h : null,
        inv: inv, pnl: (cash + inv * V) / 100, nFill: nFill
      });
    }
    var pnl = series[STEPS - 1].pnl;
    return {
      series: series, fills: fills,
      totals: {
        pnl: pnl, edgeUn: edgeUn / 100, edgeInf: edgeInf / 100,
        drift: pnl - edgeUn / 100 - edgeInf / 100,
        nFill: nFill, nInf: nInf, maxInv: maxInv, endInv: inv
      }
    };
  }

  function best(stream) {
    var b = null;
    for (var s = 2; s <= 24; s++) {
      for (var k = 0; k <= 2.0001; k += 0.25) {
        var res = simulate(stream, { spread: s, skew: k });
        if (!b || res.totals.pnl > b.pnl) b = { spread: s, skew: Math.round(k * 100) / 100, pnl: res.totals.pnl };
      }
    }
    return b;
  }

  var Sim = { STEPS: STEPS, DT: DT, LAG: LAG, SIZE: SIZE, INV_LIMIT: INV_LIMIT, V0: V0, REGIMES: REGIMES,
              makeStream: makeStream, simulate: simulate, best: best };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sim;
  else root.Sim = Sim;
})(typeof window !== 'undefined' ? window : this);
