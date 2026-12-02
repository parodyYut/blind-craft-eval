/* Cadence — procedural Web Audio engine.
   Nothing is created until ensure() is called from a user gesture.
   Four layers: brown noise, distant rain (+ droplets), room tone (air + hum), sub-harmonic pulse. */
(function () {
  'use strict';

  var AC = window.AudioContext || window.webkitAudioContext;
  var KEYS = ['brown', 'rain', 'room', 'pulse'];
  // Per-layer calibration: gain = k * (level/100)^1.4
  var K = { brown: 0.72, rain: 1.25, room: 0.85, pulse: 0.55 };

  function curve(v) { return Math.pow(Math.max(0, Math.min(100, v)) / 100, 1.4); }

  // One looping channel of noise. The loop seam is cross-faded so it never clicks.
  function channel(kind, L, F) {
    var raw = new Float32Array(L + F), i, w;
    var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (i = 0; i < L + F; i++) {
      w = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        raw[i] = last * 3.5;
      } else if (kind === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520; b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
        raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      } else {
        raw[i] = w * 0.5;
      }
    }
    var out = new Float32Array(L);
    for (i = 0; i < L; i++) {
      if (i < F) { var t = i / F; out[i] = raw[i] * t + raw[L + i] * (1 - t); }
      else out[i] = raw[i];
    }
    return out;
  }

  function noiseBuffer(ctx, kind, seconds) {
    var sr = ctx.sampleRate, L = Math.floor(seconds * sr), F = Math.floor(sr * 0.6);
    var buf = ctx.createBuffer(2, L, sr);
    buf.getChannelData(0).set(channel(kind, L, F));
    buf.getChannelData(1).set(channel(kind, L, F));
    return buf;
  }

  function Engine() {
    this.ctx = null;
    this.failed = false;
    this.active = false;
    this.muted = false;
    this.master = 70;
    this.levels = { brown: 0, rain: 0, room: 0, pulse: 0 };
    this.tune = { root: 110, rate: 0.5 };
    this.n = null;
    this.dropTimer = null;
    this.suspendTimer = null;
    this.onchange = null;
  }

  Engine.prototype.supported = function () { return !!AC; };

  Engine.prototype.ensure = function () {
    if (this.failed || !AC) return false;
    if (!this.ctx) {
      try { this._build(); } catch (e) { this.failed = true; this.ctx = null; return false; }
    }
    if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} }
    return true;
  };

  Engine.prototype._build = function () {
    var ctx = this.ctx = new AC({ latencyHint: 'playback' });
    var n = this.n = {};

    function node(type, props) {
      var f = ctx.createBiquadFilter(); f.type = type;
      for (var k in props) f[k].value = props[k];
      return f;
    }
    function gain(v) { var g = ctx.createGain(); g.gain.value = v; return g; }
    function loop(buf) { var s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; return s; }

    // Master bus: warm lowpass + gentle compression, silent until started.
    n.out = gain(0);
    var warm = node('lowpass', { frequency: 7200, Q: 0.4 });
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.knee.value = 24; comp.ratio.value = 3;
    comp.attack.value = 0.03; comp.release.value = 0.4;
    n.out.connect(warm); warm.connect(comp); comp.connect(ctx.destination);
    n.bus = comp;

    KEYS.forEach(function (k) { n[k] = gain(0); n[k].connect(n.out); });

    // Warm brown noise: rounded lowpass with a very slow breathing cutoff.
    var brown = loop(noiseBuffer(ctx, 'brown', 9));
    var bLP = node('lowpass', { frequency: 380, Q: 0.5 });
    var bHP = node('highpass', { frequency: 26, Q: 0.7 });
    brown.connect(bLP); bLP.connect(bHP); bHP.connect(n.brown);
    var bLfo = ctx.createOscillator(); bLfo.frequency.value = 0.055;
    var bLfoG = gain(90); bLfo.connect(bLfoG); bLfoG.connect(bLP.frequency);
    brown.start(); bLfo.start();

    // Distant rain: band-limited hiss + sparse droplets on their own bus.
    var rain = loop(noiseBuffer(ctx, 'white', 7));
    var rHP = node('highpass', { frequency: 900, Q: 0.6 });
    var rLP = node('lowpass', { frequency: 5200, Q: 0.5 });
    var rPK = node('peaking', { frequency: 2400, Q: 0.8, gain: 3 });
    rain.connect(rHP); rHP.connect(rLP); rLP.connect(rPK); rPK.connect(n.rain);
    n.dropBus = gain(0);
    var dLP = node('lowpass', { frequency: 6500, Q: 0.4 });
    n.dropBus.connect(dLP); dLP.connect(n.out);
    n.dropNoise = noiseBuffer(ctx, 'white', 1);
    rain.start();

    // Library room tone: pink air with a low bump, plus a faint two-note hum.
    var room = loop(noiseBuffer(ctx, 'pink', 8));
    var mLP = node('lowpass', { frequency: 1000, Q: 0.5 });
    var mPK = node('peaking', { frequency: 160, Q: 0.8, gain: 5 });
    var mHP = node('highpass', { frequency: 55, Q: 0.7 });
    var air = gain(1);
    room.connect(mLP); mLP.connect(mPK); mPK.connect(mHP); mHP.connect(air); air.connect(n.room);
    n.hum1 = ctx.createOscillator(); n.hum1.type = 'sine'; n.hum1.detune.value = -4;
    n.hum2 = ctx.createOscillator(); n.hum2.type = 'sine'; n.hum2.detune.value = 5;
    var hg = gain(0.05), hLP = node('lowpass', { frequency: 600, Q: 0.3 });
    n.hum1.connect(hg); n.hum2.connect(hg); hg.connect(hLP); hLP.connect(n.room);
    var hLfo = ctx.createOscillator(); hLfo.frequency.value = 0.09;
    var hLfoG = gain(0.02); hLfo.connect(hLfoG); hLfoG.connect(hg.gain);
    room.start(); n.hum1.start(); n.hum2.start(); hLfo.start();

    // Sub-harmonic pulse: a sine at half the root and a quiet octave, breathed by a slow LFO.
    n.p1 = ctx.createOscillator(); n.p1.type = 'sine';
    n.p2 = ctx.createOscillator(); n.p2.type = 'triangle';
    var p2g = gain(0.2);
    var pAmp = gain(0.5);
    n.p1.connect(pAmp); n.p2.connect(p2g); p2g.connect(pAmp); pAmp.connect(n.pulse);
    n.pLfo = ctx.createOscillator(); n.pLfo.frequency.value = this.tune.rate;
    var pLfoG = gain(0.45); n.pLfo.connect(pLfoG); pLfoG.connect(pAmp.gain);
    n.p1.start(); n.p2.start(); n.pLfo.start();

    this._tune(true);
    var self = this;
    KEYS.forEach(function (k) { self._applyLevel(k, true); });
  };

  Engine.prototype._tune = function (instant) {
    if (!this.ctx) return;
    var t = this.ctx.currentTime, r = this.tune.root, tc = instant ? 0.001 : 0.8, n = this.n;
    n.hum1.frequency.setTargetAtTime(r, t, tc);
    n.hum2.frequency.setTargetAtTime(r * 1.5, t, tc);
    n.p1.frequency.setTargetAtTime(r / 2, t, tc);
    n.p2.frequency.setTargetAtTime(r, t, tc);
    n.pLfo.frequency.setTargetAtTime(this.tune.rate, t, tc);
  };

  Engine.prototype._applyLevel = function (k, instant) {
    if (!this.ctx) return;
    var t = this.ctx.currentTime, tc = instant ? 0.001 : 0.08;
    this.n[k].gain.setTargetAtTime(K[k] * curve(this.levels[k]), t, tc);
    if (k === 'rain') this.n.dropBus.gain.setTargetAtTime(0.9 * curve(this.levels.rain), t, tc);
  };

  Engine.prototype._applyOut = function (instant, slow) {
    if (!this.ctx) return;
    var on = this.active && !this.muted;
    var target = on ? Math.pow(this.master / 100, 1.5) * 1.35 : 0;
    var tc = instant ? 0.001 : (on ? 0.5 : (slow ? 1.1 : 0.22));
    this.n.out.gain.setTargetAtTime(target, this.ctx.currentTime, tc);
  };

  Engine.prototype.setLevel = function (k, v) { this.levels[k] = v; this._applyLevel(k); };
  Engine.prototype.setMaster = function (v) { this.master = v; this._applyOut(); };
  Engine.prototype.setTune = function (root, rate) { this.tune = { root: root, rate: rate }; this._tune(false); };
  Engine.prototype.setMuted = function (m) { this.muted = m; this._applyOut(); this._emit(); };

  Engine.prototype.setActive = function (a, opts) {
    if (a === this.active) return;
    this.active = a;
    clearTimeout(this.suspendTimer);
    var slow = !!(opts && opts.slow);
    if (a) {
      this.ensure();
      this._drops();
    } else {
      clearTimeout(this.dropTimer);
      var self = this;
      this.suspendTimer = setTimeout(function () {
        if (!self.active && self.ctx && self.ctx.state === 'running') { try { self.ctx.suspend(); } catch (e) {} }
      }, slow ? 7000 : 1000);
    }
    this._applyOut(false, slow);
    this._emit();
  };

  Engine.prototype.audible = function () { return this.active && !this.muted; };
  Engine.prototype._emit = function () { if (this.onchange) this.onchange(); };

  // Sparse, panned droplets. Density follows the rain level.
  Engine.prototype._drops = function () {
    var self = this;
    clearTimeout(this.dropTimer);
    (function next() {
      if (!self.active || !self.ctx) return;
      var lv = self.levels.rain / 100;
      if (lv > 0.03 && self.ctx.state === 'running') self._drop();
      var mean = 900 - 800 * Math.pow(lv, 0.8);
      self.dropTimer = setTimeout(next, (0.4 + Math.random() * 1.2) * mean);
    })();
  };

  Engine.prototype._drop = function () {
    var ctx = this.ctx, t = ctx.currentTime + 0.02;
    var src = ctx.createBufferSource(); src.buffer = this.n.dropNoise;
    var bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.value = 1800 + Math.random() * 3600; bp.Q.value = 1.5 + Math.random() * 3;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18 + Math.random() * 0.25, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03 + Math.random() * 0.06);
    src.connect(bp); bp.connect(g);
    if (ctx.createStereoPanner) {
      var p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8;
      g.connect(p); p.connect(this.n.dropBus);
    } else { g.connect(this.n.dropBus); }
    src.start(t, Math.random() * 0.5, 0.14); src.stop(t + 0.14);
  };

  // A soft two-partial bell for the end of a session.
  Engine.prototype.chime = function () {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    var ctx = this.ctx, t = ctx.currentTime + 0.05;
    [[659.25, 0.1], [987.77, 0.05], [1318.5, 0.02]].forEach(function (p, i) {
      var o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = p[0];
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(p[1], t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 4.5 - i * 0.8);
      o.connect(g); g.connect(this.n.bus); o.start(t); o.stop(t + 5);
    }, this);
  };

  window.CadenceAudio = Engine;
})();
