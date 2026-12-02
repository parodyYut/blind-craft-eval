/* Market-maker sandbox engine. Pure and deterministic (seeded) so runs are comparable.
   Units: prices in cents (10000 = $100.00), sizes in shares, money in dollars. */
(function (root) {
  'use strict';
  var DT = 0.1, DURATION = 15, SIZE = 100, BASE = 3000; // BASE = 30.00 in "cents" never used for P&L
  function rng(seed) {
    var a = seed | 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var REGIMES = {
    calm: { sigma: 0.6, jumps: 0 },
    wild: { sigma: 1.5, jumps: 3 }
  };

  function create(o) {
    var reg = REGIMES[o.regime] || REGIMES.calm;
    var rnd = rng((o.seed || 1) * 9973 + (o.regime === 'wild' ? 101 : 7));
    var h = Math.max(0.5, o.spread / 2);
    var jumps = [];
    for (var k = 0; k < reg.jumps; k++) {
      jumps.push({
        step: Math.round((1.8 + k * 4.2 + rnd() * 2.6) / DT),
        size: (14 + rnd() * 16) * (rnd() < 0.5 ? -1 : 1)
      });
    }
    var s = {
      opts: o, h: h, step: 0, t: 0, V: 0, qc: 0, inv: 0, cash: 0,
      edgeU: 0, edgeI: 0, fills: [], hist: [], jumps: jumps, done: false,
      maxInv: 0, nU: 0, nI: 0, rnd: rnd, reg: reg
    };
    s.hist.push(snapshot(s, 10000, 10000 - h, 10000 + h));
    return s;
  }

  function snapshot(s, V, bid, ask) {
    return { t: s.t, V: V, bid: bid, ask: ask, inv: s.inv, pnl: (s.cash + s.inv * V) / 100 };
  }

  function step(s) {
    if (s.done) return s;
    var o = s.opts, r = s.rnd, reg = s.reg;
    // fixed number of random draws per step keeps tapes comparable across settings
    var u1 = r() || 1e-9, u2 = r(), uB = r(), uS = r(), iB = r(), iS = r();
    var g = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    s.step++;
    s.t = s.step * DT;
    s.V += reg.sigma * Math.sqrt(DT) * g;
    for (var j = 0; j < s.jumps.length; j++) if (s.jumps[j].step === s.step) s.V += s.jumps[j].size;
    var V = 10000 + s.V;
    // the maker's own estimate of value follows the market with a lag (it has to see news first)
    if (s.qc === 0 && s.step === 1) s.qc = 10000;
    s.qc += (V - s.qc) * (1 - Math.exp(-DT / 0.5));
    var shift = o.skew * s.inv / 100;
    var bid = Math.round(s.qc - shift - s.h), ask = Math.round(s.qc - shift + s.h);
    if (ask <= bid) ask = bid + 1;
    var offA = ask - V, offB = V - bid;
    var lamA = 1.5 * Math.exp(-0.25 * (Math.max(offA, -3) - 1));
    var lamB = 1.5 * Math.exp(-0.25 * (Math.max(offB, -3) - 1));
    var out = [];
    if (uB < lamA * DT) out.push(fill(s, 'sell', ask, V, false));
    if (uS < lamB * DT) out.push(fill(s, 'buy', bid, V, false));
    // informed traders only show up when a quote is on the wrong side of true value
    if (offA < 0 && iB < 0.15) out.push(fill(s, 'sell', ask, V, true));
    if (offB < 0 && iS < 0.15) out.push(fill(s, 'buy', bid, V, true));
    s.maxInv = Math.max(s.maxInv, Math.abs(s.inv));
    s.hist.push(snapshot(s, V, bid, ask));
    if (s.step >= DURATION / DT) s.done = true;
    return s;
  }

  // side is from the maker's point of view: 'sell' = a customer bought from the maker
  function fill(s, side, price, V, informed) {
    var edge = side === 'sell' ? price - V : V - price; // cents per share
    if (side === 'sell') { s.inv -= SIZE; s.cash += price * SIZE; } else { s.inv += SIZE; s.cash -= price * SIZE; }
    var d = edge * SIZE / 100;
    // bucket by outcome: fills that beat true value are "spread earned", the rest were picked off
    var bad = d < 0;
    if (bad) { s.edgeI += d; s.nI++; } else { s.edgeU += d; s.nU++; }
    var f = { t: s.t, side: side, price: price, V: V, informed: bad, edge: d };
    s.fills.push(f);
    return f;
  }

  function summary(s) {
    var V = 10000 + s.V, pnl = (s.cash + s.inv * V) / 100;
    return {
      pnl: pnl, fills: s.fills.length, inv: s.inv, maxInv: s.maxInv,
      spread: s.edgeU, toxic: s.edgeI, hold: pnl - s.edgeU - s.edgeI, nU: s.nU, nI: s.nI
    };
  }

  var api = { create: create, step: step, summary: summary, DT: DT, DURATION: DURATION, SIZE: SIZE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MMSim = api;
})(typeof window !== 'undefined' ? window : this);
