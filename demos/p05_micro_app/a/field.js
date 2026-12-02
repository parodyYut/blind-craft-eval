/* Cadence — the acoustic field.
   One canvas, four geometries that cross-fade by mode. Each sound layer owns one visual behaviour:
   brown noise -> swell, rain -> ripples, room tone -> dust, pulse -> rings. */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function sstep(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function rgb(c) { return Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]); }
  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function Field(canvas, modes) {
    this.cv = canvas;
    this.c = canvas.getContext('2d');
    this.modes = modes;
    this.mode = 'writing';
    this.layout = 'mode';
    this.reduced = false;
    this.dpr = 1; this.w = 0; this.h = 0;
    this.t = 3; this.pph = 0.3; this.bph = 0; this.last = 0;
    this.dirty = true;
    this.cur = { b: 0.5, r: 0.3, a: 0.4, p: 0.3, cx: 0, cy: 0, R: 300, quiet: 0, breath: 0.4, px: 0.5, py: 0.5, bg: [29, 23, 19], ac: [232, 178, 112] };
    this.tgt = { b: 0.5, r: 0.3, a: 0.4, p: 0.3, cx: 0, cy: 0, R: 300, quiet: 0, breath: 0.4, px: 0.5, py: 0.5, bg: [29, 23, 19], ac: [232, 178, 112] };
    this.wt = { lines: 1, lattice: 0, rings: 0, dunes: 0 };
    this.ripples = [];
    var r = rng(7); this.motes = [];
    for (var i = 0; i < 300; i++) this.motes.push({ x: r() * 2 - 1, y: r() * 2 - 1, s: 0.5 + r(), ph: r() * TAU, z: 0.6 + r() * 1.1 });
    this.onColor = null;
    this._loop = this._loop.bind(this);
  }

  Field.prototype.resize = function () {
    var w = window.innerWidth, h = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, w < 700 ? 1.5 : 2);
    this.w = w; this.h = h;
    this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr);
    this._layout(true);
    this.dirty = true;
  };

  Field.prototype._layout = function (snap) {
    var w = this.w, h = this.h, T = this.tgt, name = this.layout, wide = w >= 900;
    if (name === 'mode' || name === 'sound') {
      if (wide) { T.cx = w * 0.7; T.cy = h * 0.53; T.R = Math.min(w * 0.3, h * 0.46); }
      else { T.cx = w * 0.5; T.cy = h * 0.3; T.R = Math.min(w * 0.7, h * 0.3); }
      T.breath = 0.35;
    } else if (name === 'focus') {
      T.cx = w * 0.5; T.cy = h * (wide ? 0.5 : 0.4); T.R = wide ? Math.min(w * 0.34, h * 0.5) : Math.min(w * 0.8, h * 0.36);
      T.breath = 1;
    } else {
      T.cx = w * 0.5; T.cy = h * 0.5; T.R = Math.min(w, h) * (wide ? 0.42 : 0.5);
      T.breath = 0.5;
    }
    if (snap || this.reduced) { this.cur.cx = T.cx; this.cur.cy = T.cy; this.cur.R = T.R; this.cur.breath = T.breath; }
  };

  Field.prototype.setLayout = function (name) { this.layout = name; this._layout(false); this.dirty = true; };

  Field.prototype.setMode = function (key, instant) {
    this.mode = key;
    var m = this.modes[key];
    this.tgt.bg = m.bg.slice(); this.tgt.ac = m.ac.slice();
    if (instant || this.reduced) { this.cur.bg = m.bg.slice(); this.cur.ac = m.ac.slice(); this._emitColor(); }
    this.dirty = true;
  };

  Field.prototype.setLevels = function (mix) {
    var T = this.tgt;
    T.b = mix.brown / 100; T.r = mix.rain / 100; T.a = mix.room / 100; T.p = mix.pulse / 100;
    if (this.reduced) { var C = this.cur; C.b = T.b; C.r = T.r; C.a = T.a; C.p = T.p; }
    this.dirty = true;
  };

  Field.prototype.setQuiet = function (q) { this.tgt.quiet = q; if (this.reduced) this.cur.quiet = q; this.dirty = true; };

  Field.prototype.setReduced = function (r) {
    this.reduced = r;
    if (r) {
      var C = this.cur, T = this.tgt;
      ['b', 'r', 'a', 'p', 'cx', 'cy', 'R', 'quiet', 'breath'].forEach(function (k) { C[k] = T[k]; });
      C.bg = T.bg.slice(); C.ac = T.ac.slice(); this.ripples.length = 0;
      this.t = 3; this.pph = 0.3; this.bph = 0;
      this._emitColor();
    }
    this.dirty = true;
  };

  Field.prototype.pointer = function (x, y) { this.tgt.px = x; this.tgt.py = y; };

  Field.prototype._emitColor = function () { if (this.onColor) this.onColor(this.cur.bg, this.cur.ac); };

  Field.prototype.start = function () { this.resize(); requestAnimationFrame(this._loop); };

  Field.prototype._loop = function (ts) {
    requestAnimationFrame(this._loop);
    // calm views need no more than ~30fps; slider and focus views run at full rate
    if (!this.reduced && (this.layout === 'mode' || this.layout === 'reflect') && this.last && ts - this.last < 30) return;
    var dt = clamp((ts - (this.last || ts)) / 1000, 0, 0.05);
    this.last = ts;
    var C = this.cur, T = this.tgt, moving = false, k, i;

    if (!this.reduced) {
      var rate = this.modes[this.mode].rate;
      this.t += dt; this.pph += dt * rate; this.bph += dt / 8;
      if (this.onBreath) this.onBreath(Math.sin(this.bph * TAU));
      var kf = 1 - Math.exp(-dt * 5.5), ks = 1 - Math.exp(-dt * 3.2), kc = 1 - Math.exp(-dt * 2.6);
      var f1 = ['b', 'r', 'a', 'p'];
      for (i = 0; i < 4; i++) { k = f1[i]; if (Math.abs(T[k] - C[k]) > 0.0008) { C[k] += (T[k] - C[k]) * kf; moving = true; } }
      var f2 = ['cx', 'cy', 'R', 'quiet', 'breath', 'px', 'py'];
      for (i = 0; i < 7; i++) { k = f2[i]; if (Math.abs(T[k] - C[k]) > 0.0008 * (k === 'cx' || k === 'cy' || k === 'R' ? 100 : 1)) { C[k] += (T[k] - C[k]) * ks; moving = true; } }
      var cc = false;
      for (i = 0; i < 3; i++) {
        if (Math.abs(T.bg[i] - C.bg[i]) > 0.05) { C.bg[i] += (T.bg[i] - C.bg[i]) * kc; cc = true; }
        if (Math.abs(T.ac[i] - C.ac[i]) > 0.05) { C.ac[i] += (T.ac[i] - C.ac[i]) * kc; cc = true; }
      }
      if (cc) { this._emitColor(); moving = true; }
      var wk = 1 - Math.exp(-dt * 3);
      for (var g in this.wt) {
        var tw = this.modes[this.mode].geom === g ? 1 : 0;
        if (Math.abs(tw - this.wt[g]) > 0.003) { this.wt[g] += (tw - this.wt[g]) * wk; moving = true; } else this.wt[g] = tw;
      }
      // rain ripples
      var spawn = C.r * C.r * 11 * dt * (1 - C.quiet * 0.5);
      if (Math.random() < spawn) {
        var a = Math.random() * TAU, d = Math.sqrt(Math.random()) * C.R * 1.05;
        if (C.cy + Math.sin(a) * d * 0.9 < 96) a = -a; // keep ripples clear of the header
        this.ripples.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * 0.9, age: 0, life: 2.4 + Math.random() * 1.2, max: 12 + Math.random() * 26 });
        if (this.ripples.length > 60) this.ripples.shift();
      }
      for (i = this.ripples.length - 1; i >= 0; i--) { this.ripples[i].age += dt; if (this.ripples[i].age > this.ripples[i].life) this.ripples.splice(i, 1); }
    } else {
      var m = this.modes[this.mode];
      for (var g2 in this.wt) this.wt[g2] = m.geom === g2 ? 1 : 0;
      this.cur.px = this.cur.py = 0.5;
      if (!this.dirty) return;
    }
    this.dirty = false;
    this._draw();
  };

  Field.prototype._draw = function () {
    var c = this.c, w = this.w, h = this.h, C = this.cur, t = this.t, wt = this.wt, reduced = this.reduced;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = 'rgb(' + rgb(C.bg) + ')';
    c.fillRect(0, 0, w, h);

    var acs = rgb(C.ac), q = C.quiet, amp = 1 - 0.55 * q, alp = 1 - 0.45 * q;
    var breath = reduced ? 0 : Math.sin(this.bph * TAU) * C.breath;
    var R = C.R * (1 + 0.02 * breath);
    var cx = C.cx + (C.px - 0.5) * 18, cy = C.cy + (C.py - 0.5) * 12;
    var wide = w >= 900;
    var mob = wide ? 1 : 0.8;

    // soft glow
    var gl = c.createRadialGradient(cx, cy, 0, cx, cy, R * 1.7);
    gl.addColorStop(0, 'rgba(' + acs + ',' + (0.17 * alp + 0.04 * breath) + ')');
    gl.addColorStop(1, 'rgba(' + acs + ',0)');
    c.fillStyle = gl; c.fillRect(0, 0, w, h);

    // swell (brown noise) and pulse rings
    var A = R * (0.012 + 0.08 * C.b) * amp;
    var ph = this.pph % 1, rp = ph * R * 1.2, pw = R * 0.13, pa = C.p;
    function swell(x, y) {
      return (Math.sin(x * 0.0105 + t * 0.33 + Math.sin(y * 0.006 + t * 0.19) * 1.5) * 0.6 + Math.sin(y * 0.013 - t * 0.27 + x * 0.004) * 0.4) * A;
    }
    function bump(d) { var z = (d - rp) / pw; return Math.exp(-z * z) * (1 - ph) * pa; }

    var i, j, x, y, d, n;
    c.lineJoin = 'round';

    // 1 · Deep Writing — ruled lines
    if (wt.lines > 0.01) {
      n = Math.max(18, Math.round(R / 13));
      var spanX = R * 2.5, x0 = cx - spanX / 2, spanY = R * 1.55, segs = Math.round(spanX / 9);
      var gr = c.createLinearGradient(x0, 0, x0 + spanX, 0);
      gr.addColorStop(0, 'rgba(' + acs + ',0)'); gr.addColorStop(0.22, 'rgba(' + acs + ',1)');
      gr.addColorStop(0.78, 'rgba(' + acs + ',1)'); gr.addColorStop(1, 'rgba(' + acs + ',0)');
      c.strokeStyle = gr; c.lineWidth = 1.2;
      for (i = 0; i < n; i++) {
        var v = i / (n - 1), y0 = cy - spanY / 2 + v * spanY, edge = 1 - Math.abs(v - 0.5) * 2;
        c.globalAlpha = wt.lines * alp * mob * (0.12 + 0.55 * Math.pow(edge, 0.7));
        c.beginPath();
        for (j = 0; j <= segs; j++) {
          x = x0 + j / segs * spanX;
          d = Math.hypot(x - cx, y0 - cy);
          y = y0 + swell(x, y0) - bump(d) * R * 0.1 * amp;
          if (j) c.lineTo(x, y); else c.moveTo(x, y);
        }
        c.stroke();
      }
    }

    // 2 · Systems Coding — a dot lattice
    if (wt.lattice > 0.01) {
      var sp = Math.max(17, R * 0.075), cols = Math.floor(R * 2.5 / sp), rows = Math.floor(R * 1.7 / sp);
      var ox = cx - cols * sp / 2 + sp / 2, oy = cy - rows * sp / 2 + sp / 2;
      c.fillStyle = 'rgb(' + acs + ')';
      for (i = 0; i < rows; i++) {
        for (j = 0; j < cols; j++) {
          var bx = ox + j * sp, by = oy + i * sp, dx = bx - cx, dy = by - cy;
          d = Math.hypot(dx, dy);
          var fall = 1 - sstep(0.55, 1.3, d / R);
          if (fall < 0.02) continue;
          var bm = bump(d), s = swell(bx, by), push = bm * R * 0.07 * amp;
          x = bx + (d > 1 ? dx / d : 0) * push; y = by + (d > 1 ? dy / d : 0) * push + s * 0.8;
          var sz = 1.6 + bm * 3.6 + Math.abs(s) / A * 0.9;
          c.globalAlpha = wt.lattice * alp * mob * fall * (0.42 + 0.6 * bm + 0.25 * Math.abs(s) / A);
          c.fillRect(x - sz / 2, y - sz / 2, sz, sz);
        }
      }
    }

    // 3 · Reading & Synthesis — growth rings
    if (wt.rings > 0.01) {
      n = 26;
      var rmax = R * 1.15;
      c.strokeStyle = 'rgb(' + acs + ')'; c.lineWidth = 1.2;
      for (i = 0; i < n; i++) {
        var f = (i + 1) / n, r0 = f * rmax, rr0 = r0 + bump(r0) * R * 0.05 * amp;
        c.globalAlpha = wt.rings * alp * mob * (0.1 + 0.5 * (1 - f)) * (1 - sstep(0.8, 1, f));
        c.beginPath();
        for (j = 0; j <= 96; j++) {
          var th = j / 96 * TAU;
          var rr = rr0 + (Math.sin(th * 3 + t * 0.25 + i * 0.45) * 0.5 + Math.sin(th * 5 - t * 0.18 + i * 0.2) * 0.5) * A * 1.1 * (0.35 + f * 0.65);
          x = cx + Math.cos(th) * rr; y = cy + Math.sin(th) * rr;
          if (j) c.lineTo(x, y); else c.moveTo(x, y);
        }
        c.closePath(); c.stroke();
      }
    }

    // 4 · Unwind — layered ridges under a breathing moon
    if (wt.dunes > 0.01) {
      n = 13;
      var dx0 = cx - R * 1.5, dw = R * 3;
      var dg = c.createLinearGradient(dx0, 0, dx0 + dw, 0);
      dg.addColorStop(0, 'rgba(' + acs + ',0)'); dg.addColorStop(0.25, 'rgba(' + acs + ',1)');
      dg.addColorStop(0.75, 'rgba(' + acs + ',1)'); dg.addColorStop(1, 'rgba(' + acs + ',0)');
      var br = 1 + 0.6 * C.p * Math.sin(this.pph * TAU);
      c.strokeStyle = dg; c.lineWidth = 1.3;
      for (i = 0; i < n; i++) {
        var vv = i / (n - 1), base = cy - R * 0.02 + Math.pow(vv, 1.4) * R * 0.85, ak = A * (0.7 + vv * 1.1) * (reduced ? 1 : br);
        c.globalAlpha = wt.dunes * alp * mob * (0.14 + 0.5 * vv);
        c.beginPath();
        var first = true;
        for (x = dx0; x <= dx0 + dw; x += 8) {
          y = base + Math.sin(x * 0.0065 + t * 0.16 + i * 0.75) * ak + Math.sin(x * 0.014 - t * 0.11 + i * 1.3) * ak * 0.4 - bump(Math.hypot(x - cx, base - cy)) * R * 0.05;
          if (first) { c.moveTo(x, y); first = false; } else c.lineTo(x, y);
        }
        c.stroke();
      }
      var mx0 = cx + R * 0.42; var mr = R * 0.2 * (1 + (reduced ? 0 : 0.05 * Math.sin(this.pph * TAU) * C.p) + 0.015 * breath), my = cy - R * 0.5;
      var mg = c.createRadialGradient(mx0, my, mr * 0.2, mx0, my, mr * 2.2);
      mg.addColorStop(0, 'rgba(' + acs + ',0.5)'); mg.addColorStop(0.42, 'rgba(' + acs + ',0.28)');
      mg.addColorStop(0.46, 'rgba(' + acs + ',0.1)'); mg.addColorStop(1, 'rgba(' + acs + ',0)');
      c.globalAlpha = wt.dunes * alp * mob; c.fillStyle = mg;
      c.beginPath(); c.arc(mx0, my, mr * 2.2, 0, TAU); c.fill();
    }

    // room tone -> dust motes
    var vis = Math.floor(this.motes.length * (0.03 + C.a * 0.95));
    c.fillStyle = 'rgb(' + acs + ')';
    for (i = 0; i < vis; i++) {
      var m = this.motes[i];
      var yy = reduced ? m.y : ((m.y - t * 0.012 * m.s + 3) % 2) - 1;
      var mx = cx + m.x * R * 1.3 + (reduced ? 0 : Math.sin(t * 0.17 * m.s + m.ph) * 14);
      var my2 = cy + yy * R * 0.95;
      var dd = Math.hypot(mx - cx, my2 - cy) / R;
      var fl = 1 - sstep(0.7, 1.35, dd);
      if (fl < 0.02) continue;
      c.globalAlpha = alp * fl * (0.12 + 0.5 * C.a) * (reduced ? 0.8 : 0.6 + 0.4 * Math.sin(t * 0.6 * m.s + m.ph));
      c.beginPath(); c.arc(mx, my2, m.z * (0.6 + C.a * 0.7), 0, TAU); c.fill();
    }

    // rain -> ripples
    c.strokeStyle = 'rgb(' + acs + ')'; c.lineWidth = 1;
    for (i = 0; i < this.ripples.length; i++) {
      var rp2 = this.ripples[i], u = rp2.age / rp2.life, e = 1 - Math.pow(1 - u, 2.2), rad = rp2.max * e;
      var fade = Math.pow(1 - u, 1.6);
      c.globalAlpha = 0.55 * fade * alp;
      c.beginPath(); c.ellipse(cx + rp2.x, cy + rp2.y, rad, rad * 0.38, 0, 0, TAU); c.stroke();
      c.globalAlpha = 0.3 * fade * alp;
      c.beginPath(); c.ellipse(cx + rp2.x, cy + rp2.y, rad * 0.55, rad * 0.21, 0, 0, TAU); c.stroke();
    }
    if (reduced && C.r > 0.04) {
      // a still impression of rain when motion is off
      var rr2 = rng(11), cnt = Math.round(C.r * 14);
      for (i = 0; i < cnt; i++) {
        var aa = rr2() * TAU, dd2 = Math.sqrt(rr2()) * R, mx2 = 10 + rr2() * 24;
        c.globalAlpha = 0.35 * alp;
        c.beginPath(); c.ellipse(cx + Math.cos(aa) * dd2, cy + Math.sin(aa) * dd2 * 0.9, mx2, mx2 * 0.38, 0, 0, TAU); c.stroke();
      }
    }
    c.globalAlpha = 1;
  };

  window.CadenceField = Field;
})();
