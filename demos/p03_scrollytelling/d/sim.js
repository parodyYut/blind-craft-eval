/* Order-flow simulator for chapter 6 (also loadable from node for tuning).
   Units: prices in cents (5000 = $50.00). One lot = 100 shares, so 1 cent x 1 lot = $1. */
(function (root) {
  'use strict';
  var N = 150;           // 150 ticks x 100 ms = 15 s
  var LIM = 12;          // inventory limit, lots
  var INF_LOTS = 2;      // size an informed trader sweeps
  var STALE = 4;         // ticks before the market maker's quotes catch up to a jump

  function rng(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function gauss(r) { var u = 0; while (!u) u = r(); var v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

  // Pre-draw the whole 15 seconds so every setting faces the same stream (fair comparisons).
  function scenario(regime, seed) {
    var r = rng(seed), vol = regime === 'volatile';
    var sig = vol ? 0.7 : 0.45, rate = vol ? 0.40 : 0.32;
    var step = [], jump = [], arr = [], k, i;
    for (k = 0; k < N; k++) jump.push(0);
    if (vol) {
      k = 10 + Math.floor(r() * 10);
      while (k < N - 12) {
        jump[k] = (r() < 0.5 ? -1 : 1) * (6 + r() * 11);
        k += 34 + Math.floor(r() * 26);
      }
    }
    var b = 0, left = 0, wave0 = 30 + Math.floor(r() * 40), waveDir = r() < 0.5 ? -1 : 1;
    for (k = 0; k < N; k++) {
      var inWave = k >= wave0 && k < wave0 + 26;
      if (inWave) b = 0.42 * waveDir;
      else if (left-- <= 0) { b = [-0.2, 0, 0.2][Math.floor(r() * 3)]; left = 12 + Math.floor(r() * 12); }
      step.push(gauss(r) * sig + b * (inWave ? (vol ? 1.0 : 1.5) : 0.3));   // one-sided flow also pushes the price its way
      var L = Math.exp(-rate), p = 1, n = 0;
      do { n++; p *= r(); } while (p > L);
      n--;
      var list = [];
      for (i = 0; i < n; i++) list.push({ s: r() < 0.5 + b ? 1 : -1, u: r() });
      arr.push(list);
    }
    return { regime: regime, seed: seed, step: step, jump: jump, arr: arr };
  }

  function fillProb(e) { return e <= 2 ? 1 : Math.exp(-(e - 2) / 2.5); }

  // set = { spread: total cents, skew: cents of lean per lot }
  function createRun(sc, set) {
    var half = set.spread / 2;
    var S = {
      k: 0, v: 5000, o: 5000, inv: 0, cash: 0, staleUntil: -1,
      edgeOrd: 0, edgeInf: 0, fills: 0, infFills: 0, jumps: 0, peak: 0,
      rec: [], events: [], done: false
    };
    var infAt = {};
    function quotes() {
      var s = Math.max(-1.5 * half, Math.min(1.5 * half, set.skew * S.inv));
      return { bid: Math.round(S.o - half - s), ask: Math.round(S.o + half - s) };
    }
    S.advance = function () {
      if (S.k >= N) { S.done = true; return null; }
      var k = S.k, prev = S.v, evs = [];
      S.v += sc.step[k];
      if (sc.jump[k]) {
        S.v += sc.jump[k]; S.staleUntil = k + STALE; S.jumps++;
        infAt[k + 1] = sc.jump[k] > 0 ? 1 : -1;
        evs.push({ type: 'news', k: k, dir: sc.jump[k] > 0 ? 1 : -1, size: Math.abs(sc.jump[k]) });
      }
      if (k >= S.staleUntil) S.o = prev;
      var q = quotes();
      var list = sc.arr[k], i;
      for (i = 0; i < list.length; i++) {
        var a = list[i];
        if (a.s > 0) {                                  // customer buys from MM at ask
          if (S.inv <= -LIM) continue;
          var e = q.ask - S.v;
          if (a.u < fillProb(e)) {
            S.cash += q.ask; S.inv -= 1; S.edgeOrd += e; S.fills++;
            evs.push({ type: 'fill', side: 'sell', price: q.ask, lots: 1, edge: e, informed: false, k: k });
          }
        } else {                                        // customer sells to MM at bid
          if (S.inv >= LIM) continue;
          var e2 = S.v - q.bid;
          if (a.u < fillProb(e2)) {
            S.cash -= q.bid; S.inv += 1; S.edgeOrd += e2; S.fills++;
            evs.push({ type: 'fill', side: 'buy', price: q.bid, lots: 1, edge: e2, informed: false, k: k });
          }
        }
      }
      var d = infAt[k];
      if (d) {
        if (d > 0 && q.ask < S.v - 0.5) {
          var lots = Math.min(INF_LOTS, LIM + S.inv);
          if (lots > 0) {
            S.cash += q.ask * lots; S.inv -= lots; S.edgeInf += (q.ask - S.v) * lots; S.fills += lots; S.infFills += lots;
            evs.push({ type: 'fill', side: 'sell', price: q.ask, lots: lots, edge: q.ask - S.v, informed: true, k: k });
          }
        } else if (d < 0 && q.bid > S.v + 0.5) {
          var lots2 = Math.min(INF_LOTS, LIM - S.inv);
          if (lots2 > 0) {
            S.cash -= q.bid * lots2; S.inv += lots2; S.edgeInf += (S.v - q.bid) * lots2; S.fills += lots2; S.infFills += lots2;
            evs.push({ type: 'fill', side: 'buy', price: q.bid, lots: lots2, edge: S.v - q.bid, informed: true, k: k });
          }
        } else {
          evs.push({ type: 'declined', k: k });
        }
      }
      S.peak = Math.max(S.peak, Math.abs(S.inv));
      var rec = { k: k, v: S.v, bid: q.bid, ask: q.ask, inv: S.inv, pnl: S.cash + S.inv * S.v, events: evs };
      S.rec.push(rec);
      S.k++;
      if (S.k >= N) S.done = true;
      return rec;
    };
    S.summary = function () {
      var pnl = S.rec.length ? S.rec[S.rec.length - 1].pnl : 0;
      return { pnl: pnl, spread: S.edgeOrd, informed: S.edgeInf, drift: pnl - S.edgeOrd - S.edgeInf,
               fills: S.fills, infFills: S.infFills, jumps: S.jumps, peak: S.peak, inv: S.inv };
    };
    return S;
  }

  function runAll(sc, set) { var R = createRun(sc, set); while (!R.done) R.advance(); return R.summary(); }

  var api = { N: N, LIM: LIM, scenario: scenario, createRun: createRun, runAll: runAll, fillProb: fillProb };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MMSim = api;
})(typeof window !== 'undefined' ? window : this);
