/* Cadence — focus soundscape studio.
   Sections: data · audio engine · field renderer · app state/UI · session timer · wiring */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const TAU = Math.PI * 2;
  const rmq = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ------------------------------------------------------------------ data */
  const LAYERS = ['brown', 'rain', 'room', 'pulse'];
  const LAYER_NAMES = { brown: 'Warm Brown Noise', rain: 'Distant Rain', room: 'Library Room Tone', pulse: 'Sub-Harmonic Pulse' };
  const MODES = {
    writing: { name: 'Deep Writing', mix: { brown: 62, rain: 30, room: 45, pulse: 20 }, rate: 0.12, root: 55.0,
      pal: { bg: [23, 18, 14], glow: [46, 31, 18], accent: [227, 169, 95] }, theme: '#17120e' },
    coding: { name: 'Systems Coding', mix: { brown: 55, rain: 12, room: 28, pulse: 50 }, rate: 0.22, root: 49.0,
      pal: { bg: [11, 20, 22], glow: [17, 46, 46], accent: [111, 208, 180] }, theme: '#0b1416' },
    reading: { name: 'Reading & Synthesis', mix: { brown: 28, rain: 22, room: 64, pulse: 14 }, rate: 0.1, root: 58.27,
      pal: { bg: [13, 18, 28], glow: [24, 40, 70], accent: [143, 180, 238] }, theme: '#0d121c' },
    unwind: { name: 'Unwind', mix: { brown: 38, rain: 62, room: 20, pulse: 30 }, rate: 0.08, root: 43.65,
      pal: { bg: [26, 17, 20], glow: [58, 28, 35], accent: [240, 165, 140] }, theme: '#1a1114' },
  };
  const WORDS = { 15: 'Fifteen', 25: 'Twenty-five', 45: 'Forty-five', 60: 'Sixty' };
  const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty'];
  const numWord = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : ''));
  const levelWord = (v) => (v === 0 ? 'Off' : v < 15 ? 'Barely there' : v < 35 ? 'Soft' : v < 60 ? 'Present' : v < 80 ? 'Full' : 'Immersive');
  const fmt = (ms) => {
    const s = Math.ceil(ms / 1000);
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  };

  /* ---------------------------------------------------------- audio engine */
  // All sound is synthesized: three noise colours through filters, a beating sine pulse, sparse rain droplets.
  function createEngine(ctx) {
    const sr = ctx.sampleRate;
    const secs = 8, N = Math.floor(sr * secs), F = Math.floor(sr * 0.6);

    function normalise(arr, rms) {
      let s = 0;
      for (let i = 0; i < arr.length; i++) s += arr[i] * arr[i];
      const k = rms / Math.sqrt(s / arr.length || 1);
      for (let i = 0; i < arr.length; i++) arr[i] *= k;
    }
    function makeBuffer(kind) {
      const buf = ctx.createBuffer(2, N, sr);
      for (let c = 0; c < 2; c++) {
        const raw = new Float32Array(N + F);
        let x = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
        for (let i = 0; i < N + F; i++) {
          const w = Math.random() * 2 - 1;
          if (kind === 'brown') { x = (x + 0.02 * w) / 1.02; raw[i] = x; }
          else if (kind === 'pink') {
            b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
            b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
            raw[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926;
          } else raw[i] = w;
        }
        // crossfade the tail into the head so the loop has no seam
        const out = buf.getChannelData(c);
        for (let i = 0; i < N; i++) out[i] = i < F ? raw[N + i] * (1 - i / F) + raw[i] * (i / F) : raw[i];
        normalise(out, 0.25);
      }
      return buf;
    }
    const bufs = { brown: makeBuffer('brown'), pink: makeBuffer('pink'), white: makeBuffer('white') };

    const mk = {
      gain: (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; },
      filt: (type, f, q = 0.707, gain = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = gain; return b; },
      loop: (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = 0; s.loopEnd = buf.duration; s.start(0, Math.random() * (buf.duration - 1)); return s; },
      osc: (f, type = 'sine') => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; },
    };

    // master chain: layers -> vol -> gate (fades) -> warmth lowpass -> gentle compressor -> out
    const vol = mk.gain(0.6), gate = mk.gain(0);
    const warm = mk.filt('lowpass', 8500, 0.5);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -22; comp.knee.value = 24; comp.ratio.value = 3; comp.attack.value = 0.12; comp.release.value = 0.5;
    vol.connect(gate); gate.connect(warm); warm.connect(comp); comp.connect(ctx.destination);

    const L = {}; LAYERS.forEach((k) => { L[k] = mk.gain(0); L[k].connect(vol); });
    const MAX = { brown: 1.0, rain: 2.0, room: 1.0, pulse: 0.38 }; // balanced so each layer lands near -20 dBFS RMS alone

    // warm brown: low-passed brown noise, cutoff drifting slowly
    const brownLp = mk.filt('lowpass', 420, 0.6);
    mk.loop(bufs.brown).connect(brownLp); brownLp.connect(mk.gain(1.5)).connect(L.brown);
    const brownLfo = mk.osc(0.043), brownLfoG = mk.gain(130); brownLfo.connect(brownLfoG); brownLfoG.connect(brownLp.frequency);

    // distant rain: band-limited hiss + sparse droplets
    const rainHp = mk.filt('highpass', 900, 0.6), rainLp = mk.filt('lowpass', 4800, 0.5), rainPk = mk.filt('peaking', 2400, 0.7, 4);
    mk.loop(bufs.white).connect(rainHp); rainHp.connect(rainPk); rainPk.connect(rainLp); rainLp.connect(mk.gain(0.5)).connect(L.rain);
    const dropBus = mk.gain(1); dropBus.connect(L.rain);

    // library room tone: soft pink air + a faint mains hum
    const roomHp = mk.filt('highpass', 110, 0.6), roomLp = mk.filt('lowpass', 1100, 0.5);
    mk.loop(bufs.pink).connect(roomHp); roomHp.connect(roomLp); roomLp.connect(mk.gain(1.1)).connect(L.room);
    const roomLfo = mk.osc(0.057), roomLfoG = mk.gain(320); roomLfo.connect(roomLfoG); roomLfoG.connect(roomLp.frequency);
    const hum = mk.gain(0.05); hum.connect(L.room);
    mk.osc(59.9).connect(hum); mk.osc(119.8).connect(mk.gain(0.5)).connect(hum);

    // sub-harmonic pulse: two slightly detuned sines swelling on a slow LFO
    const root = mk.osc(55), root2 = mk.osc(55 * 1.0075), oct = mk.osc(110);
    const pulseEnv = mk.gain(0.55), pulseLp = mk.filt('lowpass', 220, 0.5);
    root.connect(pulseEnv); root2.connect(pulseEnv); oct.connect(mk.gain(0.3)).connect(pulseEnv);
    pulseEnv.connect(pulseLp); pulseLp.connect(mk.gain(0.9)).connect(L.pulse);
    const pulseLfo = mk.osc(0.12), pulseLfoG = mk.gain(0.45); pulseLfo.connect(pulseLfoG); pulseLfoG.connect(pulseEnv.gain);

    const now = () => ctx.currentTime;
    let dropTimer = 0, getRain = () => 0;

    function scheduleDrops() {
      const level = getRain();
      if (level <= 0.02) return;
      const win = 0.25, rate = 26 * Math.pow(level, 1.3); // drops per second
      const n = rate * win; let count = Math.floor(n); if (Math.random() < n - count) count++;
      for (let i = 0; i < count; i++) {
        const t = now() + 0.03 + Math.random() * win;
        const src = ctx.createBufferSource(); src.buffer = bufs.white;
        const bp = mk.filt('bandpass', rand(1600, 5600), rand(5, 11));
        const env = mk.gain(0), pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        const peak = rand(0.25, 0.9), dec = rand(0.03, 0.08);
        env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(peak, t + 0.002); env.gain.exponentialRampToValueAtTime(0.0005, t + dec + 0.002);
        src.connect(bp); bp.connect(env);
        if (pan) { pan.pan.value = rand(-0.8, 0.8); env.connect(pan); pan.connect(dropBus); } else env.connect(dropBus);
        src.start(t, Math.random() * (bufs.white.duration - 0.2), dec + 0.05);
      }
    }

    return {
      ctx,
      setLevel(layer, v01) { L[layer].gain.setTargetAtTime(Math.pow(clamp(v01, 0, 1), 1.6) * MAX[layer], now(), 0.08); },
      setVolume(v01) { vol.gain.setTargetAtTime(Math.pow(clamp(v01, 0, 1), 1.5) * 0.55, now(), 0.08); },
      setPulse(freq, rate) {
        [root, root2, oct].forEach((o, i) => o.frequency.setTargetAtTime(freq * [1, 1.0075, 2][i], now(), 0.4));
        pulseLfo.frequency.setTargetAtTime(rate, now(), 0.4);
      },
      setRainSource(fn) { getRain = fn; },
      fadeIn(tc = 1.1) { gate.gain.cancelScheduledValues(now()); gate.gain.setTargetAtTime(1, now(), tc); if (!dropTimer) dropTimer = setInterval(scheduleDrops, 240); },
      fadeOut(tc = 0.35) { gate.gain.cancelScheduledValues(now()); gate.gain.setTargetAtTime(0, now(), tc); },
      stopDrops() { clearInterval(dropTimer); dropTimer = 0; },
      chime(volume) {
        const t0 = now() + 0.05, out = mk.gain(0.05 + 0.07 * volume); out.connect(ctx.destination);
        [[523.25, 0], [783.99, 0.28], [1174.66, 0.62]].forEach(([f, d], i) => {
          const o = mk.osc(f), e = mk.gain(0); o.connect(e); e.connect(out);
          e.gain.setValueAtTime(0, t0 + d); e.gain.linearRampToValueAtTime(0.5 / (i + 1.3), t0 + d + 0.03); e.gain.exponentialRampToValueAtTime(0.0008, t0 + d + 3.6);
          o.stop(t0 + d + 3.8);
        });
      },
    };
  }
  window.CadenceAudio = { createEngine }; // exposed so the graph can be rendered offline for level checks

  /* ----------------------------------------------------------- app state */
  const S = {
    step: 1, mode: 'writing', len: 25, vol: 70, preview: false, muted: false, fadeTc: 0.4,
    mixes: {}, reduced: rmq.matches,
    session: { status: 'idle', remaining: 0, endAt: 0, pausedBy: null, elapsed: 0, kind: 'complete' },
  };
  Object.keys(MODES).forEach((k) => { S.mixes[k] = { ...MODES[k].mix }; });
  const mix = () => S.mixes[S.mode];

  const body = document.body;
  const stagesEl = $('#stages');
  const sr = $('#sr');
  const announce = (t) => { sr.textContent = ''; setTimeout(() => { sr.textContent = t; }, 40); };

  /* -------------------------------------------------------------- sound */
  const Sound = {
    eng: null, on: false, unsupported: false, suspendT: 0,
    ensure() {
      if (this.eng || this.unsupported) return this.eng;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { this.unsupported = true; return null; }
      try {
        this.eng = createEngine(new AC());
        this.eng.setRainSource(() => mix().rain / 100);
        this.applyAll();
      } catch (e) { this.unsupported = true; this.eng = null; }
      return this.eng;
    },
    applyAll() {
      if (!this.eng) return;
      LAYERS.forEach((k) => this.eng.setLevel(k, mix()[k] / 100));
      this.eng.setVolume(S.vol / 100);
      this.eng.setPulse(MODES[S.mode].root, MODES[S.mode].rate);
    },
    start() {
      const e = this.ensure(); if (!e) return;
      clearTimeout(this.suspendT);
      const p = e.ctx.resume(); if (p && p.catch) p.catch(() => {});
      e.fadeIn(); this.on = true;
    },
    stop(tc = 0.4) {
      if (!this.eng || !this.on) return;
      this.on = false; this.eng.fadeOut(tc);
      clearTimeout(this.suspendT);
      this.suspendT = setTimeout(() => { if (!this.on && this.eng) { this.eng.stopDrops(); this.eng.ctx.suspend().catch(() => {}); } }, tc * 6000 + 500);
    },
    chime() { if (this.eng && this.on) this.eng.chime(S.vol / 100); },
  };

  function wantSound() {
    if (S.step === 2) return S.preview;
    if (S.step === 3) return S.session.status === 'running' && !S.muted;
    return false;
  }
  function syncAudio() {
    const want = wantSound();
    if (want && !Sound.on) Sound.start();
    else if (!want && Sound.on) Sound.stop(S.fadeTc);
    S.fadeTc = 0.4;
    renderAudioState();
  }
  function renderAudioState() {
    let st = 'silent', txt = 'Silent';
    if (Sound.on) { st = 'live'; txt = S.step === 2 ? 'Previewing' : 'Playing'; }
    else if (S.step === 3 && S.session.status === 'paused') { st = 'paused'; txt = 'Paused'; }
    else if (S.step === 3 && S.muted) { st = 'muted'; txt = 'Muted'; }
    else if (Sound.unsupported) { txt = 'No audio'; }
    const el = $('#audioState'); el.dataset.state = st; $('#audioStateText').textContent = txt;
  }

  /* ------------------------------------------------------- field renderer */
  const Field = (() => {
    const cv = $('#field'), g = cv.getContext('2d');
    let W = 0, H = 0, dpr = 1, time = 2, last = 0, dirty = true, lastVars = '', anchor = null;
    const P = { brown: 0, rain: 0, room: 0, pulse: 0, rate: 0.12 };
    const T = { brown: 0, rain: 0, room: 0, pulse: 0, rate: 0.12 };
    const glow = { brown: 0, rain: 0, room: 0, pulse: 0 };
    const mw = { writing: 1, coding: 0, reading: 0, unwind: 0 };
    let mwT = 'writing';
    const pal = { bg: [...MODES.writing.pal.bg], glow: [...MODES.writing.pal.glow], accent: [...MODES.writing.pal.accent] };
    let palT = MODES.writing.pal;
    const cur = { cx: 0, cy: 0, R: 200, dim: 1, core: 0.6, init: false };
    const tgt = { dim: 1, core: 0.6, k: 0.86 };
    let breath = 0, inhale = true;
    const drops = Array.from({ length: 150 }, () => ({ x: rand(-1, 1), y: rand(-1, 1), s: rand(0.5, 1.4), l: rand(0.06, 0.16) }));

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth; H = window.innerHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      dirty = true;
    }
    function retarget() {
      anchor = $('.stage.active .field-anchor');
      if (anchor) {
        const cs = getComputedStyle(anchor);
        tgt.dim = parseFloat(cs.getPropertyValue('--dim')) || 1;
        tgt.k = parseFloat(cs.getPropertyValue('--k')) || 0.86;
        tgt.core = S.step === 3 ? 0.86 : 0.6;
      } else { tgt.dim = 0.55; tgt.k = 0.8; tgt.core = 0.6; }
      dirty = true;
    }
    function anchorRect() {
      if (anchor) {
        const r = anchor.getBoundingClientRect();
        if (r.width > 20 && r.height > 20) return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, R: (Math.min(r.width, r.height) / 2) * tgt.k };
      }
      return { cx: W * 0.5, cy: H * 0.52, R: Math.min(W, H) * 0.32 };
    }
    function setMix(m, rate) {
      LAYERS.forEach((k) => { T[k] = m[k] / 100; });
      if (rate != null) T.rate = rate;
      if (S.reduced) LAYERS.forEach((k) => { P[k] = T[k]; });
      dirty = true;
    }
    function setMode(key) {
      mwT = key; palT = MODES[key].pal;
      if (S.reduced) { Object.keys(mw).forEach((k) => { mw[k] = k === key ? 1 : 0; }); ['bg', 'glow', 'accent'].forEach((c) => { pal[c] = [...palT[c]]; }); }
      dirty = true;
    }
    function poke(layer) { glow[layer] = 1; dirty = true; }
    const mixc = (a, b, s) => { for (let i = 0; i < 3; i++) a[i] += (b[i] - a[i]) * s; };

    function applyVars() {
      const v = ['bg', 'glow', 'accent'].map((c) => pal[c].map((x) => Math.round(x)).join(' '));
      const key = v.join('|');
      if (key === lastVars) return;
      lastVars = key;
      const root = document.documentElement.style;
      root.setProperty('--bg', v[0]); root.setProperty('--glow', v[1]); root.setProperty('--accent', v[2]);
    }

    /* ---- geometry per mode ---- */
    function lines(m, acc) {
      const n = 15, top = H * 0.1, span = H * 0.8, amp0 = (5 + 30 * P.brown) * (0.85 + 0.3 * breath);
      const lg = g.createLinearGradient(0, 0, W, 0);
      lg.addColorStop(0, `rgba(${acc},0)`); lg.addColorStop(0.3, `rgba(${acc},1)`); lg.addColorStop(0.8, `rgba(${acc},1)`); lg.addColorStop(1, `rgba(${acc},0)`);
      g.strokeStyle = lg; g.lineWidth = 1;
      for (let i = 0; i < n; i++) {
        const y0 = top + (span * i) / (n - 1);
        g.globalAlpha = Math.min(1, m * (0.07 + 0.15 * (1 - Math.abs((i / (n - 1)) * 2 - 1))) * (1 + glow.brown * 0.9));
        g.beginPath();
        for (let x = -10; x <= W + 14; x += 14) {
          const y = y0 + Math.sin(x * 0.0042 + time * 0.16 + i * 0.55) * amp0 + Math.sin(x * 0.011 - time * 0.11 + i * 1.3) * amp0 * 0.35;
          if (x === -10) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
      }
    }
    function lattice(m, acc) {
      const s = W < 600 ? 30 : 38, cx = cur.cx, cy = cur.cy, maxD = Math.hypot(W, H) * 0.55;
      g.fillStyle = `rgb(${acc})`;
      for (let y = (cy % s) - s; y < H + s; y += s) {
        for (let x = (cx % s) - s; x < W + s; x += s) {
          const dx = x - cx, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy), f = 1 - d / maxD;
          if (f <= 0) continue;
          const wv = 0.5 + 0.5 * Math.sin(d * 0.02 - time * (0.5 + P.rate * 2.6));
          const sz = 0.9 + 1.9 * wv * (0.4 + P.pulse);
          g.globalAlpha = Math.min(1, m * f * (0.1 + 0.42 * wv) * (1 + glow.pulse * 0.7));
          g.fillRect(x - sz / 2, y - sz / 2, sz, sz);
        }
      }
    }
    function orbits(m, acc) {
      const { cx, cy, R } = cur;
      g.strokeStyle = `rgb(${acc})`; g.fillStyle = `rgb(${acc})`; g.lineWidth = 1;
      for (let k = 0; k < 9; k++) {
        const r = R * (0.72 + k * 0.17) * (1 + 0.012 * breath * ((k % 3) - 1)), dir = k % 2 ? 1 : -1, rot = time * 0.035 * dir * (1 + k * 0.12) + k * 1.7;
        g.globalAlpha = Math.min(1, Math.max(0, m * (0.34 - k * 0.026)) * (1 + glow.room * 0.5));
        for (let j = 0; j < 3; j++) {
          const a0 = rot + (j * TAU) / 3, len = (TAU / 3) * (0.5 + 0.22 * Math.sin(k + j * 2));
          g.beginPath(); g.arc(cx, cy, r, a0, a0 + len); g.stroke();
          if (k % 2 === 0) { g.beginPath(); g.arc(cx + Math.cos(a0 + len) * r, cy + Math.sin(a0 + len) * r, 2, 0, TAU); g.fill(); }
        }
      }
    }
    function blobs(m, acc) {
      const { cx, cy, R } = cur;
      for (let k = 0; k < 5; k++) {
        const a = time * 0.05 * (k + 1) * 0.45 + k * 1.3, bx = cx + Math.cos(a * 1.1 + k) * R * 0.75, by = cy + Math.sin(a * 0.9 + k * 2) * R * 0.6, br = R * (0.9 + 0.22 * (k % 3)) * (1 + 0.04 * breath);
        const gr = g.createRadialGradient(bx, by, 0, bx, by, br);
        gr.addColorStop(0, `rgba(${acc},${0.2 * m * (1 + glow.brown * 0.5)})`); gr.addColorStop(1, `rgba(${acc},0)`);
        g.globalAlpha = 1; g.fillStyle = gr; g.beginPath(); g.arc(bx, by, br, 0, TAU); g.fill();
      }
    }

    function draw(dt) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      const { cx, cy, R } = cur, dim = cur.dim;
      const acc = pal.accent.map((x) => Math.round(x)).join(','), accS = `rgb(${acc})`;
      g.lineCap = 'round'; g.lineJoin = 'round';

      if (mw.writing > 0.01) lines(mw.writing * dim, acc);
      if (mw.coding > 0.01) lattice(mw.coding * dim, acc);
      if (mw.reading > 0.01) orbits(mw.reading * dim, acc);
      if (mw.unwind > 0.01) blobs(mw.unwind * dim, acc);

      // brown: a slow swell of warmth
      const sr0 = R * (0.3 + 0.75 * P.brown) * (1 + 0.05 * breath);
      const sg = g.createRadialGradient(cx, cy, 0, cx, cy, sr0);
      sg.addColorStop(0, `rgba(${acc},${(0.06 + 0.26 * P.brown) * (1 + glow.brown * 0.8) * dim})`); sg.addColorStop(0.6, `rgba(${acc},${0.07 * P.brown * dim})`); sg.addColorStop(1, `rgba(${acc},0)`);
      g.globalAlpha = 1; g.fillStyle = sg; g.beginPath(); g.arc(cx, cy, sr0, 0, TAU); g.fill();

      // rain: streaks falling through the field
      const n = Math.round(6 + 140 * P.rain);
      g.strokeStyle = accS; g.lineWidth = 1;
      for (let i = 0; i < n; i++) {
        const d = drops[i];
        d.y += dt * (0.3 + 0.5 * d.s) * (1 + P.rain * 0.7);
        if (d.y > 1) { d.y = -1; d.x = rand(-1, 1); }
        const rr = Math.hypot(d.x, d.y); if (rr > 1) continue;
        const a = (1 - rr * rr) * (0.18 + 0.55 * P.rain) * (1 + glow.rain * 0.9) * dim;
        const px = cx + d.x * R, py = cy + d.y * R, len = d.l * R * (0.6 + P.rain * 0.6);
        g.globalAlpha = Math.min(1, a); g.beginPath(); g.moveTo(px, py); g.lineTo(px - len * 0.08, py + len); g.stroke();
      }

      // pulse: rings leaving the centre
      for (let k = 0; k < 2; k++) {
        const ph = (time * P.rate - k * 0.16 + 10) % 1, e = 1 - Math.pow(1 - ph, 2.2);
        g.globalAlpha = Math.min(1, Math.pow(1 - ph, 1.6) * (0.05 + 0.75 * P.pulse) * (1 - k * 0.55) * (1 + glow.pulse) * dim);
        g.lineWidth = 0.8 + 2.4 * P.pulse * (1 - ph) + glow.pulse; g.strokeStyle = accS;
        g.beginPath(); g.arc(cx, cy, R * (0.14 + 0.96 * e), 0, TAU); g.stroke();
      }

      // contour: the field's living edge
      const cr = R * cur.core;
      g.globalAlpha = Math.min(1, 0.8 * (0.1 + 0.9 * Math.min(1, dim))); g.lineWidth = 1.3 + glow.brown + glow.room * 0.4; g.strokeStyle = accS;
      g.beginPath();
      for (let i = 0; i <= 140; i++) {
        const th = (i / 140) * TAU;
        const rr = cr * (1 + 0.05 * breath) * (1 + (0.015 + 0.07 * P.brown) * Math.sin(3 * th + time * 0.45) + (0.008 + 0.05 * P.room) * Math.sin(7 * th - time * 0.8) + 0.02 * P.pulse * Math.sin(2 * th + time * 1.1) + P.rain * 0.014 * Math.sin(17 * th + time * 2.3));
        const x = cx + Math.cos(th) * rr, y = cy + Math.sin(th) * rr;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath(); g.stroke();

      // room: a halo of fine ticks, longer and brighter as the room fills
      g.globalAlpha = Math.min(1, (0.12 + 0.55 * P.room) * (1 + glow.room) * dim); g.lineWidth = 1; g.beginPath();
      for (let i = 0; i < 96; i++) {
        const a = (i / 96) * TAU, nz = 0.5 + 0.5 * Math.sin(i * 2.7 + time * 0.9) * Math.sin(i * 0.9 - time * 0.5), len = 2 + 18 * P.room * (0.3 + 0.7 * nz), r0 = R * 1.04 + 4 * breath;
        g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
      }
      g.stroke();

      // core: breathes with the cue (not drawn behind the timer)
      if (S.step !== 3) {
        g.globalAlpha = 0.85 * Math.min(1, dim); g.fillStyle = accS; g.beginPath(); g.arc(cx, cy, R * 0.035 * (1 + 0.5 * breath), 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
    }

    function frame(now) {
      requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
      const reduced = S.reduced;
      if (reduced && !dirty) return;
      if (!reduced) {
        time += dt;
        const s = 1 - Math.exp(-dt * 6);
        LAYERS.forEach((k) => { P[k] += (T[k] - P[k]) * s; glow[k] = Math.max(0, glow[k] - dt * 1.3); });
        P.rate += (T.rate - P.rate) * (1 - Math.exp(-dt * 2));
        const s2 = 1 - Math.exp(-dt * 2.6);
        Object.keys(mw).forEach((k) => { mw[k] += ((k === mwT ? 1 : 0) - mw[k]) * s2; });
        ['bg', 'glow', 'accent'].forEach((c) => mixc(pal[c], palT[c], s2));
      } else { LAYERS.forEach((k) => { P[k] = T[k]; glow[k] = 0; }); P.rate = T.rate; }
      applyVars();
      const r = anchorRect(), s3 = reduced ? 1 : 1 - Math.exp(-dt * 4.5);
      if (!cur.init) { cur.cx = r.cx; cur.cy = r.cy; cur.R = r.R; cur.dim = tgt.dim; cur.core = tgt.core; cur.init = true; }
      cur.cx += (r.cx - cur.cx) * s3; cur.cy += (r.cy - cur.cy) * s3; cur.R += (r.R - cur.R) * s3;
      cur.dim += (tgt.dim - cur.dim) * s3; cur.core += (tgt.core - cur.core) * s3;
      const bp = (time % 10) / 10;
      breath = bp < 0.4 ? 0.5 - 0.5 * Math.cos((Math.PI * bp) / 0.4) : 0.5 + 0.5 * Math.cos((Math.PI * (bp - 0.4)) / 0.6);
      inhale = bp < 0.4;
      draw(reduced ? 0 : dt);
      dirty = false;
    }

    window.addEventListener('resize', () => { resize(); retarget(); });
    resize();
    requestAnimationFrame(frame);
    return { retarget, setMix, setMode, poke, resize, get inhale() { return inhale; }, dirty() { dirty = true; } };
  })();

  /* ------------------------------------------------------------ mix UI */
  const sliders = {};
  LAYERS.forEach((k) => { sliders[k] = $(`[data-layer-input="${k}"]`); });
  const liveT = {};

  function setFill(el) { el.style.setProperty('--fill', el.value + '%'); }
  function renderLayer(k) {
    const v = mix()[k], row = $(`.layer[data-layer="${k}"]`), el = sliders[k];
    el.value = v; setFill(el);
    el.setAttribute('aria-valuetext', `${levelWord(v)}, ${v} percent`);
    $('[data-word]', row).textContent = levelWord(v);
    $('[data-val]', row).textContent = v;
    $('[data-val]', $(`.nudge[data-nudge="${k}"]`)).textContent = v;
  }
  function flagLive(k) {
    const row = $(`.layer[data-layer="${k}"]`), lg = $(`.legend li[data-for="${k}"]`), nd = $(`.nudge[data-nudge="${k}"]`);
    [row, lg, nd].forEach((n) => n.classList.add('live'));
    clearTimeout(liveT[k]);
    liveT[k] = setTimeout(() => [row, lg, nd].forEach((n) => n.classList.remove('live')), 1100);
  }
  function setLayer(k, v) {
    v = clamp(Math.round(v), 0, 100);
    mix()[k] = v;
    renderLayer(k); flagLive(k);
    Field.setMix(mix()); Field.poke(k);
    if (Sound.eng) Sound.eng.setLevel(k, v / 100);
    renderMiniBars();
  }
  function renderAllLayers() { LAYERS.forEach(renderLayer); Field.setMix(mix(), MODES[S.mode].rate); }
  function renderMiniBars() {
    // step-1 bars show each mode's *current* blend, so retuning is reflected back on the first screen
    $$('.bars').forEach((b) => {
      const m = S.mixes[b.dataset.bars];
      $$('i', b).forEach((bar, i) => bar.style.setProperty('--h', Math.max(0.1, m[LAYERS[i]] / 100).toFixed(2)));
    });
  }

  function renderMode() {
    const m = MODES[S.mode];
    body.dataset.mode = S.mode;
    $$('[data-mode-name]').forEach((n) => { n.textContent = m.name; });
    $('meta[name="theme-color"]').content = m.theme;
    renderAllLayers(); renderLen();
    Field.setMode(S.mode);
    if (Sound.eng) Sound.applyAll();
  }
  function renderLen() {
    $$('[data-len]').forEach((n) => { n.textContent = S.len; });
    $('#seg').style.setProperty('--idx', ['15', '25', '45', '60'].indexOf(String(S.len)));
    renderBegin();
  }
  function renderBegin() {
    const s = S.session;
    $('#beginLabel').textContent = s.status === 'paused' ? `Return to session · ${fmt(s.remaining)}` : `Begin ${S.len} minutes`;
    $('#stepThreeLabel').textContent = s.status === 'paused' && S.step !== 3 ? `Resume · ${fmt(s.remaining)}` : 'Session';
  }

  /* ------------------------------------------------------ session timer */
  const timeEl = $('#time'), ringEl = $('#ringProg'), cueEl = $('#cue');
  let cueState = '';
  function resetSession() { Object.assign(S.session, { status: 'idle', remaining: S.len * 60000, endAt: 0, pausedBy: null, elapsed: 0 }); renderTime(); renderBegin(); renderSessionButtons(); }
  function enterSession() {
    const s = S.session;
    if (s.status === 'idle' || s.status === 'done') {
      s.remaining = S.len * 60000; s.endAt = performance.now() + s.remaining; s.status = 'running'; s.pausedBy = null;
      announce(`Session started. ${S.len} minutes.`);
    } else if (s.status === 'paused' && s.pausedBy === 'away') resumeSession();
    renderTime(); renderSessionButtons();
  }
  function pauseSession(by) {
    const s = S.session; if (s.status !== 'running') return;
    s.remaining = Math.max(0, s.endAt - performance.now()); s.status = 'paused'; s.pausedBy = by;
    renderTime(); renderSessionButtons(); renderBegin();
  }
  function resumeSession() {
    const s = S.session; if (s.status !== 'paused') return;
    s.endAt = performance.now() + s.remaining; s.status = 'running'; s.pausedBy = null;
    renderTime(); renderSessionButtons(); renderBegin();
  }
  function togglePause() {
    if (S.session.status === 'running') { pauseSession('user'); announce('Paused'); }
    else if (S.session.status === 'paused') { resumeSession(); announce('Resumed'); }
    syncAudio(); wake();
  }
  function toggleMute() {
    S.muted = !S.muted;
    $('#muteBtn').setAttribute('aria-pressed', S.muted);
    $('#muteLabel').textContent = S.muted ? 'Unmute' : 'Mute';
    announce(S.muted ? 'Sound muted. The timer keeps running.' : 'Sound on');
    syncAudio(); wake();
  }
  function renderSessionButtons() {
    const paused = S.session.status === 'paused';
    $('#pauseBtn').setAttribute('aria-pressed', paused);
    $('#pauseLabel').textContent = paused ? 'Resume' : 'Pause';
  }
  function renderTime() {
    const s = S.session, total = S.len * 60000;
    const rem = s.status === 'running' ? Math.max(0, s.endAt - performance.now()) : s.remaining;
    const txt = fmt(rem);
    if (timeEl.textContent !== txt) timeEl.textContent = txt;
    const prog = s.status === 'idle' ? 0 : 1 - rem / total;
    ringEl.style.strokeDashoffset = (1000 * (1 - prog)).toFixed(1);
    document.title = s.status === 'running' || s.status === 'paused' ? `${txt} · Cadence` : 'Cadence — Focus Soundscape Studio';
  }
  function tick() {
    const s = S.session;
    if (s.status === 'running') {
      renderTime();
      if (s.endAt - performance.now() <= 0) finish('complete');
    }
    // breathing cue follows the field's breath; fixed text for reduced motion
    let want = S.reduced ? 'Stay with one thing.' : (Field.inhale ? 'Breathe in' : 'Let it go');
    if (s.status === 'paused') want = 'Paused';
    if (want !== cueState) {
      cueState = want;
      if (S.reduced) { cueEl.textContent = want; } else {
        cueEl.classList.add('fade');
        setTimeout(() => { cueEl.textContent = want; cueEl.classList.remove('fade'); }, 450);
      }
    }
  }

  function finish(kind) {
    const s = S.session, total = S.len * 60000;
    if (s.status === 'running') s.remaining = Math.max(0, s.endAt - performance.now());
    s.elapsed = total - s.remaining; s.status = 'done'; s.kind = kind;
    if (kind !== 'early') Sound.chime();
    S.fadeTc = 1.4;
    renderDone();
    go(4);
    document.title = 'Cadence — Focus Soundscape Studio';
  }
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  function renderDone() {
    const s = S.session, mins = Math.round(s.elapsed / 60000), m = MODES[S.mode];
    let eyebrow = 'Session complete', title, lede;
    if (s.kind === 'early') {
      eyebrow = 'Finished early';
      title = mins >= 1 ? `${cap(numWord(mins))} ${mins === 1 ? 'minute' : 'minutes'}, held.` : 'A short breath, held.';
      lede = mins >= 1 ? `You planned ${S.len}. Whatever happened in those ${numWord(mins)}, it counts.` : `You planned ${S.len} minutes. Some rooms aren't right on the first try.`;
    } else {
      title = s.kind === 'preview' ? 'This is how a session closes.' : `${WORDS[S.len]} minutes, held.`;
      lede = s.kind === 'preview' ? 'A real finish reports what you held. You skipped ahead, so the clock shows only what actually ran.' : 'The room stays as you left it. Note what moved before it fades.';
      if (s.kind === 'preview') eyebrow = 'Ending preview';
    }
    $('#doneEyebrow').textContent = eyebrow; $('#h-4').textContent = title; $('#doneLede').textContent = lede;
    $('#doneMode').textContent = m.name;
    $('#doneHeld').innerHTML = `${fmt(s.elapsed)} <small>of ${fmt(S.len * 60000)} planned</small>`;
    const mm = $('#doneMix');
    mm.innerHTML = LAYERS.map((k) => `<i style="--h:${Math.max(0.1, mix()[k] / 100).toFixed(2)}" title="${LAYER_NAMES[k]} ${mix()[k]}"></i>`).join('');
    $('#doneMixNums').textContent = LAYERS.map((k) => mix()[k]).join(' · ');
    mm.setAttribute('aria-label', 'Final blend: ' + LAYERS.map((k) => `${LAYER_NAMES[k]} ${mix()[k]}`).join(', '));
  }

  /* --------------------------------------------------------- navigation */
  const stageEl = (n) => $(`#s${n}`);
  const leaveTimers = {};
  function go(n) {
    if (n === S.step || n < 1 || n > 4) return;
    const from = S.step;
    if (from === 3 && S.session.status === 'running') pauseSession('away');
    if (from === 2) { S.preview = false; renderPreview(); }
    if (from === 4 && n !== 4) { resetSession(); $$('input[name="feel"]').forEach((i) => { i.checked = false; }); $('#noteText').value = ''; }
    if (n === 3) enterSession();

    stagesEl.dataset.dir = n > from ? 'fwd' : 'back';
    const out = stageEl(from), inn = stageEl(n);
    clearTimeout(leaveTimers[n]); inn.classList.remove('leaving');
    out.classList.remove('active'); out.classList.add('leaving');
    leaveTimers[from] = setTimeout(() => out.classList.remove('leaving'), 330);
    inn.classList.add('active');
    S.step = n; body.dataset.step = n;
    window.scrollTo(0, 0);

    $$('.step').forEach((b) => {
      const k = +b.dataset.n;
      b.classList.toggle('current', k === n); b.classList.toggle('done', k < n || n === 4);
      if (k === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    renderBegin(); renderSessionButtons();
    Field.retarget();
    syncAudio();
    wake();
    const h = $('[tabindex="-1"]', inn); if (h) requestAnimationFrame(() => h.focus({ preventScroll: true }));
  }

  // quiet the chrome after a while of stillness in the session
  let calmT = 0;
  function wake() {
    body.classList.remove('calm'); clearTimeout(calmT);
    if (S.step === 3 && S.session.status === 'running') calmT = setTimeout(() => body.classList.add('calm'), 7000);
  }

  function renderPreview() {
    const b = $('#previewBtn');
    b.setAttribute('aria-pressed', S.preview);
    $('#previewLabel').textContent = S.preview ? 'Stop preview' : 'Preview sound';
  }

  /* ------------------------------------------------------------- wiring */
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-go]');
    if (t) { e.preventDefault(); go(+t.dataset.go); }
  });
  $$('input[name="mode"]').forEach((i) => i.addEventListener('change', () => {
    S.mode = i.value; if (S.session.status !== 'idle') resetSession();
    renderMode(); if (!i.matches(':focus-visible')) i.blur();
  }));
  $$('input[name="len"]').forEach((i) => i.addEventListener('change', () => {
    S.len = +i.value; if (S.session.status !== 'idle') resetSession(); else S.session.remaining = S.len * 60000;
    renderLen(); renderTime(); if (!i.matches(':focus-visible')) i.blur();
  }));
  LAYERS.forEach((k) => sliders[k].addEventListener('input', () => setLayer(k, +sliders[k].value)));
  $$('.nudge button').forEach((b) => b.addEventListener('click', () => {
    const k = b.closest('.nudge').dataset.nudge; setLayer(k, mix()[k] + +b.dataset.d); wake();
  }));
  $('#l-master').addEventListener('input', (e) => {
    S.vol = +e.target.value; setFill(e.target); if (Sound.eng) Sound.eng.setVolume(S.vol / 100);
  });
  $('#previewBtn').addEventListener('click', () => {
    S.preview = !S.preview; renderPreview(); syncAudio();
    announce(S.preview ? 'Previewing the blend' : 'Preview stopped');
  });
  $('#resetBtn').addEventListener('click', () => {
    S.mixes[S.mode] = { ...MODES[S.mode].mix }; renderAllLayers(); renderMiniBars();
    if (Sound.eng) Sound.applyAll(); LAYERS.forEach((k) => Field.poke(k));
    announce(`${MODES[S.mode].name} blend restored`);
  });
  $('#pauseBtn').addEventListener('click', togglePause);
  $('#muteBtn').addEventListener('click', toggleMute);
  $('#finishBtn').addEventListener('click', () => finish('early'));
  $('#skipBtn').addEventListener('click', () => finish('preview'));
  $('#againBtn').addEventListener('click', () => go(1));
  $('#retuneBtn').addEventListener('click', () => go(2));

  document.addEventListener('keydown', (e) => {
    wake();
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
    if (e.key === 'ArrowRight' && S.step < 3) go(S.step + 1);
    else if (e.key === 'ArrowLeft' && S.step > 1 && S.step < 4) go(S.step - 1);
    else if (S.step === 3 && e.key === ' ' && tag !== 'BUTTON') { e.preventDefault(); togglePause(); }
    else if (S.step === 3 && (e.key === 'm' || e.key === 'M')) toggleMute();
  });
  ['pointermove', 'pointerdown', 'focusin'].forEach((ev) => document.addEventListener(ev, wake, { passive: true }));

  rmq.addEventListener('change', (e) => { S.reduced = e.matches; Field.dirty(); renderMode(); });

  /* -------------------------------------------------------------- boot */
  if (!(window.AudioContext || window.webkitAudioContext)) { Sound.unsupported = true; $('#previewBtn').disabled = true; }
  $('#l-master').style.setProperty('--fill', '70%');
  renderMiniBars(); renderMode(); resetSession();
  $('#s1').classList.add('active');
  $$('.step').forEach((b) => b.classList.toggle('current', b.dataset.n === '1'));
  Field.retarget();
  renderAudioState();
  setInterval(tick, 250);
})();
