/* Cadence — Focus Soundscape Studio
   One file, no dependencies. Sections:
   1 data · 2 audio engine · 3 canvas (atmosphere + acoustic field) · 4 state & UI · 5 session · 6 wiring */
(() => {
'use strict';

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TAU = Math.PI * 2;

const rmq = window.matchMedia('(prefers-reduced-motion: reduce)');
let reduced = rmq.matches;
const onRM = () => { reduced = rmq.matches; markDirty(); };
rmq.addEventListener ? rmq.addEventListener('change', onRM) : rmq.addListener(onRM);

/* ─────────────────────────── 1 · DATA ─────────────────────────── */

const LAYERS = [
  { id: 'brown', name: 'Warm Brown Noise',   short: 'Brown', desc: 'The low floor. A distant engine in a good building.' },
  { id: 'rain',  name: 'Distant Rain',       short: 'Rain',  desc: 'A window two rooms away.' },
  { id: 'room',  name: 'Library Room Tone',  short: 'Room',  desc: 'Air, paper, a faint hum.' },
  { id: 'pulse', name: 'Sub-Harmonic Pulse', short: 'Pulse', desc: 'Felt more than heard. One slow swell.' },
];

const ICON = {
  brown: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M5 22c3-6 6-6 9-1s6 5 9-1 6-6 8-2"/><path d="M5 27c3-4 6-4 9-1s6 3 9-1 6-4 8-1" opacity=".5"/><path d="M5 17c3-5 6-5 9-1s6 4 9-1 6-5 8-2" opacity=".5"/></svg>',
  rain:  '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M10 8l-3 9M18 6l-3 12M26 9l-3 9M14 22l-3 7M23 23l-3 7" /></svg>',
  room:  '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="18" cy="18" r="12" stroke-dasharray="0.1 4.6"/><circle cx="18" cy="18" r="6.5" stroke-dasharray="0.1 4.1" opacity=".6"/></svg>',
  pulse: '<svg viewBox="0 0 36 36" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="18" cy="18" r="2.5" fill="currentColor" stroke="none"/><circle cx="18" cy="18" r="7.5" opacity=".75"/><circle cx="18" cy="18" r="13" opacity=".4"/></svg>',
};

const GLYPH = {
  writing: '<svg viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"><path d="M6 12c10-2 22 2 32 0M6 19c10-2 22 2 32 0M6 26c10-2 22 2 32 0M6 33c10-2 22 2 32 0"/><path d="M12 7v30" opacity=".55"/></svg>',
  coding:  '<svg viewBox="0 0 44 44" fill="currentColor"><g><circle cx="10" cy="10" r="1.6"/><circle cx="22" cy="10" r="1.6" opacity=".6"/><circle cx="34" cy="10" r="1.6" opacity=".35"/><circle cx="10" cy="22" r="1.6" opacity=".6"/><circle cx="22" cy="22" r="2.8"/><circle cx="34" cy="22" r="1.6" opacity=".6"/><circle cx="10" cy="34" r="1.6" opacity=".35"/><circle cx="22" cy="34" r="1.6" opacity=".6"/><circle cx="34" cy="34" r="1.6"/></g></svg>',
  reading: '<svg viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="30" cy="30" r="5"/><circle cx="30" cy="30" r="12" opacity=".65"/><circle cx="30" cy="30" r="19" opacity=".35"/><circle cx="30" cy="30" r="26" opacity=".18"/></svg>',
  unwind:  '<svg viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M4 16c6-6 10 6 16 0s10 6 20 0"/><path d="M4 24c6-6 10 6 16 0s10 6 20 0" opacity=".7"/><path d="M4 32c6-6 10 6 16 0s10 6 20 0" opacity=".4"/></svg>',
};

const MODES = {
  writing: {
    name: 'Deep Writing', short: 'Long drafts, slow sentences.',
    atmos: 'Lamplit paper', texture: 'Ruled lines drift like a slow page under a desk lamp.',
    why: 'Brown noise carries the weight. Rain stays far off and the pulse barely breathes, so nothing competes with your sentences.',
    closing: 'Leave the last sentence unfinished. It is easier to start from tomorrow.',
    mix: { brown: .62, rain: .22, room: .42, pulse: .12 }, pulseHz: .2,
    pal: { bg: [28,22,18], bg2: [46,35,26], ink: [243,232,216], mute: [196,180,160], acc: [232,169,95] },
  },
  coding: {
    name: 'Systems Coding', short: 'A steady loop for a big mental model.',
    atmos: 'Quiet lattice', texture: 'A dot grid that ripples outward in time with the pulse.',
    why: 'A firmer pulse marks time without a beat to follow. Rain all but disappears and the room stays flat and neutral.',
    closing: 'Write one line about where you stopped. Future you will read it gratefully.',
    mix: { brown: .5, rain: .1, room: .2, pulse: .46 }, pulseHz: .5,
    pal: { bg: [13,26,27], bg2: [24,44,46], ink: [228,241,238], mute: [160,188,183], acc: [111,211,191] },
  },
  reading: {
    name: 'Reading & Synthesis', short: 'Soft room tone under dense pages.',
    atmos: 'Reading room', texture: 'Rings widen from a single lamp, like sound in a high-ceilinged hall.',
    why: 'Room tone leads, like a library at three in the afternoon. Brown noise softens the floor and the pulse nearly vanishes.',
    closing: 'Before you move on, say the main idea out loud in one sentence.',
    mix: { brown: .3, rain: .16, room: .68, pulse: .05 }, pulseHz: .16,
    pal: { bg: [20,27,20], bg2: [33,45,32], ink: [236,240,224], mute: [172,186,155], acc: [198,215,127] },
  },
  unwind: {
    name: 'Unwind', short: 'Let the shoulders drop.',
    atmos: 'Slow tide', texture: 'Layered swells roll in under a thin curtain of rain.',
    why: 'Rain steps forward and the structure gives way to slow tide. The pulse drops toward the rhythm of a long exhale.',
    closing: 'Stand up. Look at something far away for twenty seconds.',
    mix: { brown: .4, rain: .7, room: .2, pulse: .2 }, pulseHz: .14,
    pal: { bg: [30,21,32], bg2: [50,35,52], ink: [246,231,234], mute: [200,170,180], acc: [238,159,174] },
  },
};
const MODE_ORDER = ['writing', 'coding', 'reading', 'unwind'];

const LENGTHS = [
  { m: 15, note: 'a sprint' }, { m: 25, note: 'one pomodoro' },
  { m: 45, note: 'a deep block' }, { m: 60, note: 'full immersion' },
];
const WORDS = { 15: 'Fifteen', 25: 'Twenty-five', 45: 'Forty-five', 60: 'Sixty' };

const FEELS = [
  { id: 'scattered', label: 'Scattered', reply: 'Some blocks fight back. You still sat down, and that is the hard part.' },
  { id: 'steady',    label: 'Steady',    reply: 'Steady is underrated. Same time tomorrow?' },
  { id: 'absorbed',  label: 'Absorbed',  reply: 'Noted. Try this mix again. It seems to suit you.' },
  { id: 'flowing',   label: 'Flowing',   reply: 'Rare air. Keep this mix exactly as it is.' },
];

const word = v => v < .04 ? 'off' : v < .2 ? 'faint' : v < .45 ? 'soft' : v < .7 ? 'present' : 'full';
const fmt = ms => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};
const fmtUp = ms => fmt(Math.floor(ms / 1000) * 1000);

/* ─────────────────────────── 2 · AUDIO ENGINE ─────────────────────────── */
/* Everything is synthesized. Nothing is created until a user gesture asks for sound. */

const Engine = (() => {
  let ctx = null, master = null, analyser = null, chimeBus = null, ok = true;
  let audible = false, suspendTimer = 0;
  const bus = {};
  const levels = { brown: .5, rain: .2, room: .4, pulse: .1 };
  let pulseHz = .2, pulseLfo = null;
  let white = null, timers = [];
  const gainMap = {
    brown: v => Math.pow(v, 1.5) * 1.5,
    rain:  v => Math.pow(v, 1.6) * .85,
    room:  v => Math.pow(v, 1.4) * 1.7,
    pulse: v => Math.pow(v, 1.3) * .62,
  };

  function mkBuffer(kind, secs) {
    const sr = ctx.sampleRate, len = Math.floor(sr * secs), xf = Math.floor(sr * .6);
    const buf = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const src = new Float32Array(len + xf);
      let last = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < src.length; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === 'white') src[i] = w;
        else if (kind === 'brown') { last = (last + .0196 * w) / 1.02; src[i] = last * 3.5; }
        else { // pink (Paul Kellet)
          b0 = .99886 * b0 + w * .0555179; b1 = .99332 * b1 + w * .0750759; b2 = .96900 * b2 + w * .1538520;
          b3 = .86650 * b3 + w * .3104856; b4 = .55000 * b4 + w * .5329522; b5 = -.7616 * b5 - w * .0168980;
          src[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * .5362) * .11; b6 = w * .115926;
        }
      }
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = src[i];
      for (let i = 0; i < xf; i++) { const k = i / xf; d[i] = src[i] * k + src[len + i] * (1 - k); } // seamless loop
    }
    return buf;
  }
  const loopSrc = buf => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * buf.duration * .8); return s; };
  const filt = (type, f, q = .7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const gain = v => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const lfo = (hz, depth, target) => { const o = ctx.createOscillator(); o.frequency.value = hz; const g = gain(depth); o.connect(g); g.connect(target); o.start(); return o; };

  function build() {
    master = gain(0);
    const tame = filt('lowpass', 8500, .5);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -20; comp.ratio.value = 3; comp.attack.value = .03; comp.release.value = .5;
    analyser = ctx.createAnalyser(); analyser.fftSize = 512;
    master.connect(tame); tame.connect(comp); comp.connect(ctx.destination); comp.connect(analyser);
    chimeBus = gain(.5); chimeBus.connect(ctx.destination);

    for (const l of LAYERS) { bus[l.id] = gain(gainMap[l.id](levels[l.id])); bus[l.id].connect(master); }

    // Warm brown noise: rounded low floor whose cutoff slowly breathes
    const brownLp = filt('lowpass', 360, .5);
    loopSrc(mkBuffer('brown', 9)).connect(brownLp); brownLp.connect(bus.brown);
    lfo(.037, 110, brownLp.frequency);

    // Distant rain: band-limited hiss with a slow swell, plus sparse drops
    white = mkBuffer('white', 4);
    const rainBp = filt('bandpass', 3100, .45), rainLp = filt('lowpass', 5200, .6), rainHp = filt('highpass', 1100, .5);
    const swell = gain(.8);
    loopSrc(white).connect(rainHp); rainHp.connect(rainBp); rainBp.connect(rainLp); rainLp.connect(swell); swell.connect(bus.rain);
    lfo(.11, .18, swell.gain);
    // Panner for drops when available
    scheduleDrops();

    // Library room tone: pink air through two soft resonances + a faint mains-like hum
    const room = gain(1);
    const a = filt('bandpass', 170, 1.1), b = filt('bandpass', 720, .8), c = filt('lowpass', 2400, .5);
    const pink = loopSrc(mkBuffer('pink', 7));
    pink.connect(a); pink.connect(b); a.connect(c); b.connect(c); c.connect(room);
    const hum1 = ctx.createOscillator(); hum1.frequency.value = 118; const h1 = gain(.018);
    const hum2 = ctx.createOscillator(); hum2.frequency.value = 236.4; const h2 = gain(.007);
    hum1.connect(h1); hum2.connect(h2); h1.connect(room); h2.connect(room); hum1.start(); hum2.start();
    room.connect(bus.room);
    lfo(.06, .22, room.gain); room.gain.value = 1;
    scheduleRustle();

    // Sub-harmonic pulse: two detuned low sines beat against each other, one slow swell
    const sum = gain(.35), pLp = filt('lowpass', 280, .4), amp = gain(.5);
    [[55, 1], [55.55, 1], [110, .28]].forEach(([f, g]) => { const o = ctx.createOscillator(); o.frequency.value = f; const og = gain(g); o.connect(og); og.connect(sum); o.start(); });
    sum.connect(pLp); pLp.connect(amp); amp.connect(bus.pulse);
    pulseLfo = ctx.createOscillator(); pulseLfo.frequency.value = pulseHz;
    const pg = gain(.5); pulseLfo.connect(pg); pg.connect(amp.gain); pulseLfo.start();
  }

  function scheduleDrops() {
    const loop = () => {
      if (!ctx) return;
      const lv = levels.rain;
      if (audible && lv > .04 && ctx.state === 'running') drop();
      timers[0] = setTimeout(loop, (160 + Math.random() * 700) / (.3 + lv * 1.8));
    };
    loop();
  }
  function drop() {
    const now = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = white;
    const bp = filt('bandpass', 1700 + Math.random() * 3600, 4 + Math.random() * 6);
    const g = gain(0), amp = (.5 + Math.random() * .9) * 1.8;
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(amp, now + .004);
    g.gain.exponentialRampToValueAtTime(.0008, now + .08 + Math.random() * .06);
    s.connect(bp); bp.connect(g);
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.6 - .8; g.connect(p); p.connect(bus.rain); } else g.connect(bus.rain);
    s.start(now, Math.random() * (white.duration - .3), .2);
  }
  function scheduleRustle() {
    const loop = () => {
      if (!ctx) return;
      if (audible && levels.room > .12 && ctx.state === 'running') rustle();
      timers[1] = setTimeout(loop, 14000 + Math.random() * 24000);
    };
    timers[1] = setTimeout(loop, 9000 + Math.random() * 8000);
  }
  function rustle() { // a page turning, far away
    const now = ctx.currentTime, s = ctx.createBufferSource(); s.buffer = white;
    const bp = filt('bandpass', 3800, .6), hp = filt('highpass', 1800, .5), g = gain(0);
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(.22, now + .09); g.gain.exponentialRampToValueAtTime(.001, now + .6);
    s.connect(hp); hp.connect(bp); bp.connect(g); g.connect(bus.room); s.start(now, Math.random() * 2, .8);
  }

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { ok = false; return false; }
    try { ctx = new AC({ latencyHint: 'playback' }); build(); } catch (e) { ok = false; ctx = null; return false; }
    return true;
  }

  return {
    get ok() { return ok; },
    get running() { return !!ctx && audible && ctx.state === 'running'; },
    setAudible(on, fade) {
      audible = on;
      clearTimeout(suspendTimer);
      if (on) {
        if (!ensure()) return;
        if (ctx.state !== 'running') ctx.resume().catch(() => {});
        const t = ctx.currentTime;
        master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(.9, t + (fade || 1.6));
      } else if (ctx) {
        const t = ctx.currentTime, f = fade || .9;
        master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(0, t + f);
        suspendTimer = setTimeout(() => { if (!audible && ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); }, f * 1000 + 200);
      }
    },
    setLevel(id, v, tc = .07) {
      levels[id] = v;
      if (ctx && bus[id]) bus[id].gain.setTargetAtTime(gainMap[id](v), ctx.currentTime, tc);
    },
    setPulseHz(hz) { pulseHz = hz; if (pulseLfo) pulseLfo.frequency.setTargetAtTime(hz, ctx.currentTime, .8); },
    chime() { // three soft sines, an unhurried "done"
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      [392, 523.25, 659.25].forEach((f, i) => {
        const o = ctx.createOscillator(), g = gain(0), lp = filt('lowpass', 2200, .5);
        o.type = 'sine'; o.frequency.value = f;
        const t = now + i * .42;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.22, t + .03); g.gain.exponentialRampToValueAtTime(.0008, t + 3.2);
        o.connect(lp); lp.connect(g); g.connect(chimeBus); o.start(t); o.stop(t + 3.4);
      });
    },
    rms() {
      if (!analyser || !audible) return 0;
      const d = new Float32Array(analyser.fftSize); analyser.getFloatTimeDomainData(d);
      let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
      return Math.sqrt(s / d.length);
    },
  };
})();

/* ─────────────────────────── 3 · CANVAS ─────────────────────────── */

const S = {
  mode: 'writing', length: 25, step: 1, reach: 1, muted: false, preview: false,
  mixes: Object.fromEntries(MODE_ORDER.map(m => [m, { ...MODES[m].mix }])),
  session: { state: 'idle', base: 0, t0: 0, pauses: 0, early: false, previewed: false, feel: null, note: '' },
};
const curMix = () => S.mixes[S.mode];

// eased palette (RGB triplets)
const PK = ['bg', 'bg2', 'ink', 'mute', 'acc'];
const cur = {}; PK.forEach(k => cur[k] = MODES[S.mode].pal[k].slice());
const col = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const root = document.documentElement;
function applyPalette() {
  PK.forEach(k => root.style.setProperty(`--${k}-rgb`, cur[k].map(v => v.toFixed(1)).join(' ')));
}
function easePalette(dt) {
  const tgt = MODES[S.mode].pal, k = reduced ? 1 : 1 - Math.exp(-dt * 3);
  let ch = false;
  PK.forEach(key => { for (let i = 0; i < 3; i++) {
    const d = tgt[key][i] - cur[key][i];
    if (Math.abs(d) > .05) { cur[key][i] += d * k; ch = true; }
    else if (d !== 0) { cur[key][i] = tgt[key][i]; ch = true; }
  } });
  if (ch) applyPalette();
  return ch;
}

// eased visual levels + geometry weights + emphasis
const vis = { brown: .5, rain: .2, room: .4, pulse: .1 };
const emph = { brown: 1, rain: 1, room: 1, pulse: 1 };
const mw = { writing: 1, coding: 0, reading: 0, unwind: 0 };
let meter = 0, hlId = null, hlTimer = 0;
function easeVis(dt) {
  const m = curMix(), k = reduced ? 1 : 1 - Math.exp(-dt * 7), km = reduced ? 1 : 1 - Math.exp(-dt * 2.4);
  let ch = false;
  LAYERS.forEach(({ id }) => {
    const d = m[id] - vis[id]; if (Math.abs(d) > .0005) { vis[id] += d * k; ch = true; } else vis[id] = m[id];
    const te = hlId ? (hlId === id ? 1.25 : .5) : 1, de = te - emph[id];
    if (Math.abs(de) > .002) { emph[id] += de * (reduced ? 1 : 1 - Math.exp(-dt * 6)); ch = true; } else emph[id] = te;
  });
  MODE_ORDER.forEach(id => {
    const te = id === S.mode ? 1 : 0, d = te - mw[id];
    if (Math.abs(d) > .002) { mw[id] += d * km; ch = true; } else mw[id] = te;
  });
  const tm = Engine.running && !reduced ? Math.min(1, Engine.rms() * 5) : 0;
  if (Math.abs(tm - meter) > .002) { meter += (tm - meter) * (1 - Math.exp(-dt * 10)); ch = true; }
  return ch;
}

// shared particles for rain (normalized -1..1)
const drops = Array.from({ length: 80 }, (_, i) => ({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, v: .18 + Math.random() * .3, l: .05 + Math.random() * .08, r: i / 80 }));
const bgDrops = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), v: .08 + Math.random() * .12, l: 14 + Math.random() * 22 }));
let ripples = [];

const bg = $('#bg'), bgc = bg.getContext('2d');
let bgW = 0, bgH = 0, bgDpr = 1;
function sizeBg() {
  bgDpr = Math.min(window.devicePixelRatio || 1, 1.5);
  bgW = window.innerWidth; bgH = window.innerHeight;
  bg.width = Math.round(bgW * bgDpr); bg.height = Math.round(bgH * bgDpr);
  markDirty();
}

function drawBg(t, dt) {
  const c = bgc, w = bgW, h = bgH;
  c.setTransform(bgDpr, 0, 0, bgDpr, 0, 0);
  c.globalAlpha = 1;
  c.fillStyle = col(cur.bg); c.fillRect(0, 0, w, h);
  const R = Math.max(w, h);
  let g = c.createRadialGradient(w * .18, 0, 0, w * .18, 0, R * .95);
  g.addColorStop(0, col(cur.bg2, .95)); g.addColorStop(1, col(cur.bg2, 0));
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  g = c.createRadialGradient(w * .92, h * 1.02, 0, w * .92, h * 1.02, R * .6);
  g.addColorStop(0, col(cur.acc, .09 + vis.brown * .05)); g.addColorStop(1, col(cur.acc, 0));
  c.fillStyle = g; c.fillRect(0, 0, w, h);

  const small = w < 640, hz = MODES[S.mode].pulseHz;
  // — writing: ruled paper
  if (mw.writing > .01) {
    const a = mw.writing, sp = small ? 30 : 40, n = Math.ceil(h / sp) + 2, off = (t * 1.4) % sp;
    const lg = c.createLinearGradient(0, 0, w, 0);
    lg.addColorStop(0, col(cur.ink, 0)); lg.addColorStop(.25, col(cur.ink, .13)); lg.addColorStop(.75, col(cur.ink, .13)); lg.addColorStop(1, col(cur.ink, 0));
    c.strokeStyle = lg; c.lineWidth = 1; c.globalAlpha = a * (.55 + vis.room * .6);
    for (let i = 0; i < n; i++) {
      const y0 = i * sp - off; c.beginPath();
      for (let x = 0; x <= w + 40; x += 40) {
        const y = y0 + Math.sin(x * .0035 + t * .12 + i * .7) * (2 + vis.brown * 3.5);
        x === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
      }
      c.stroke();
    }
    c.globalAlpha = a * .5; c.strokeStyle = col(cur.acc, .22); c.beginPath(); c.moveTo(w * .09, 0); c.lineTo(w * .09, h); c.stroke();
  }
  // — coding: dot lattice with outward ripples at the pulse rate
  if (mw.coding > .01) {
    const a = mw.coding, sp = small ? 32 : 42, cx = w * .72, cy = h * .36;
    for (let gy = sp / 2; gy < h; gy += sp) for (let gx = sp / 2; gx < w; gx += sp) {
      const d = Math.hypot(gx - cx, gy - cy), wave = .5 + .5 * Math.sin(d * .02 - t * hz * TAU);
      const k = Math.pow(wave, 7) * (.3 + vis.pulse * 1.3);
      const al = (.11 + .7 * Math.min(1, k)) * a, r = 1.6 + k * 2.2;
      c.fillStyle = k > .18 ? col(cur.acc, Math.min(.9, al)) : col(cur.ink, al * .9);
      c.fillRect(gx - r / 2, gy - r / 2, r, r);
    }
  }
  // — reading: rings widen from a single lamp
  if (mw.reading > .01) {
    const a = mw.reading, cx = w * (small ? .7 : .8), cy = h * .72, gap = small ? 46 : 78, maxR = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) + gap;
    const off = (t * 7) % gap;
    c.lineWidth = 1;
    for (let r = off; r < maxR; r += gap) {
      const al = (1 - r / maxR) * (.2 + vis.room * .12);
      c.strokeStyle = col(cur.ink, al * a); c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.stroke();
    }
    g = c.createRadialGradient(cx, cy, 0, cx, cy, gap * 4);
    g.addColorStop(0, col(cur.acc, .14 * a)); g.addColorStop(1, col(cur.acc, 0)); c.fillStyle = g; c.fillRect(0, 0, w, h);
  }
  // — unwind: slow tide + a curtain of rain
  if (mw.unwind > .01) {
    const a = mw.unwind;
    for (let i = 0; i < 5; i++) {
      const base = h * (.52 + i * .1), amp = 22 + i * 9;
      c.beginPath(); c.moveTo(0, h);
      for (let x = 0; x <= w + 20; x += 20) {
        c.lineTo(x, base + Math.sin(x * .0028 * (1 + i * .25) + t * .09 * (1 + i * .18) + i * 2) * amp + Math.sin(x * .007 + t * .13 + i) * 6);
      }
      c.lineTo(w, h); c.closePath();
      c.fillStyle = col(cur.acc, (.035 + i * .012) * a); c.fill();
    }
    c.strokeStyle = col(cur.ink, (.05 + vis.rain * .2) * a); c.lineWidth = 1; c.beginPath();
    const n = Math.round(bgDrops.length * (.25 + vis.rain * .75));
    for (let i = 0; i < n; i++) {
      const p = bgDrops[i]; p.y += p.v * dt * .6; if (p.y > 1.1) { p.y = -.1; p.x = Math.random(); }
      const x = p.x * w, y = p.y * h; c.moveTo(x, y); c.lineTo(x - p.l * .2, y + p.l);
    }
    c.stroke();
  }
  // vignette
  c.globalAlpha = 1;
  g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .35, w / 2, h / 2, R * .85);
  g.addColorStop(0, col(cur.bg, 0)); g.addColorStop(1, col(cur.bg, .55));
  c.fillStyle = g; c.fillRect(0, 0, w, h);
}

/* The acoustic field: each layer has its own geometry so you can read the mix at a glance.
   brown → a heavy, slow-breathing mass · rain → falling streaks · room → a shimmering ring · pulse → rings leaving the core */
function drawField(c, w, h, t, breath, calm) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  const dpr = c.canvas.width / w;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, R = Math.min(w, h) * .5 * .88 * breath;
  const hz = MODES[S.mode].pulseHz;

  // guide rings + ticks
  c.lineWidth = 1; c.strokeStyle = col(cur.ink, .09);
  [1, .72, .44].forEach(f => { c.beginPath(); c.arc(cx, cy, R * f, 0, TAU); c.stroke(); });
  c.strokeStyle = col(cur.ink, .22);
  for (let i = 0; i < 60; i++) {
    const a = i / 60 * TAU, long = i % 5 === 0, r1 = R * (long ? 1.035 : 1.02), r2 = R * 1.06;
    c.beginPath(); c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    c.globalAlpha = long ? 1 : .45; c.stroke();
  }
  c.globalAlpha = 1;

  c.save(); c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.clip();

  // brown: a slow, heavy mass
  {
    const e = emph.brown, lv = vis.brown, base = R * (.22 + lv * .62);
    c.beginPath();
    for (let i = 0; i <= 72; i++) {
      const a = i / 72 * TAU;
      const r = base * (1 + .07 * Math.sin(a * 3 + t * .32) + .05 * Math.sin(a * 5 - t * .21 + 1.3) + .03 * Math.sin(a * 2 + t * .47));
      const x = cx + Math.cos(a) * r, y = cy + R * .06 + Math.sin(a) * r;
      i === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
    }
    c.closePath();
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, base * 1.1);
    g.addColorStop(0, col(cur.acc, clamp((.1 + lv * .55) * e, 0, .85)));
    g.addColorStop(.7, col(cur.acc, clamp((.05 + lv * .25) * e, 0, .5)));
    g.addColorStop(1, col(cur.acc, 0));
    c.fillStyle = g; c.fill();
  }
  // rain: streaks
  {
    const e = emph.rain, n = Math.round(drops.length * vis.rain);
    c.strokeStyle = col(cur.ink, clamp((.18 + vis.rain * .5) * e, 0, .9)); c.lineWidth = 1.2; c.lineCap = 'round'; c.beginPath();
    for (let i = 0; i < n; i++) {
      const p = drops[i], x = cx + p.x * R, y = cy + p.y * R, L = p.l * R;
      c.moveTo(x, y); c.lineTo(x - L * .18, y + L);
    }
    c.stroke();
  }
  // pulse: rings leaving the core
  {
    const e = emph.pulse, lv = vis.pulse, ph = (t * hz) % 1;
    for (let k = 0; k < 3; k++) {
      const q = (ph + k / 3) % 1, r = R * (.08 + .92 * q);
      c.strokeStyle = col(cur.acc, clamp(Math.pow(1 - q, 1.6) * (.12 + lv * .95) * e, 0, 1));
      c.lineWidth = (1.4 + lv * 2.6) * (e > 1 ? 1.3 : 1);
      c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.stroke();
    }
  }
  c.restore();

  // room: shimmering dotted ring
  {
    const e = emph.room, lv = vis.room, N = 132, rr = R * .86;
    for (let i = 0; i < N; i++) {
      const a = i / N * TAU, tw = .5 + .5 * Math.sin(t * .9 + i * 1.73), jit = Math.sin(t * .55 + i * .91) * (1 + lv * 7);
      const r = rr + jit, al = clamp((.14 + .75 * lv * tw) * e, 0, 1);
      c.fillStyle = col(cur.ink, al);
      c.beginPath(); c.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1 + lv * 1.2 * tw, 0, TAU); c.fill();
    }
  }
  // core: beats on each pulse ring
  {
    const ph = (t * hz) % 1, beat = Math.pow(1 - ph, 3), r = 3 + vis.pulse * 5 * beat + meter * 6 + (breath - 1) * 20;
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, r * 5);
    g.addColorStop(0, col(cur.acc, .5)); g.addColorStop(1, col(cur.acc, 0));
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r * 5, 0, TAU); c.fill();
    if (!calm) { c.fillStyle = col(cur.ink, .95); c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fill(); }
  }
  // tap ripples
  ripples = ripples.filter(r => t - r.t < 1.8);
  ripples.forEach(r => {
    const age = t - r.t, rad = age * Math.min(w, h) * .38;
    c.strokeStyle = col(cur.acc, (1 - age / 1.8) * .5); c.lineWidth = 1.5;
    c.beginPath(); c.arc(r.x, r.y, rad, 0, TAU); c.stroke();
  });
}

function stepParticles(dt) {
  if (reduced) return;
  drops.forEach(p => { p.y += p.v * dt; if (p.y > 1.05) { p.y = -1.05; p.x = Math.random() * 2 - 1; } });
}

/* canvas sizing */
const cvs = {};
function sizeCanvas(id) {
  const el = $('#' + id), r = el.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cvs[id] = { el, c: el.getContext('2d'), w: r.width, h: r.height };
  el.width = Math.max(1, Math.round(r.width * dpr)); el.height = Math.max(1, Math.round(r.height * dpr));
  markDirty();
}

let dirty = true, tAnim = 0, lastNow = performance.now();
function markDirty() { dirty = true; }
function frame(now) {
  const dt = Math.min(.05, (now - lastNow) / 1000); lastNow = now;
  if (!reduced) tAnim += dt;
  let ch = easePalette(dt);
  ch = easeVis(dt) || ch;
  if (!reduced || dirty || ch) {
    stepParticles(dt);
    drawBg(tAnim, dt);
    const showField = S.step === 2 && !$('#s2').hidden, showOrb = S.step === 3 && view === 'run' && !$('#s3').hidden;
    if (showField && cvs.fieldCanvas && cvs.fieldCanvas.w > 0) drawField(cvs.fieldCanvas.c, cvs.fieldCanvas.w, cvs.fieldCanvas.h, tAnim, 1);
    if (showOrb && cvs.orbCanvas && cvs.orbCanvas.w > 0) {
      const breath = reduced || S.session.state !== 'running' ? 1 : 1 + .028 * Math.sin(tAnim * TAU / 10);
      drawField(cvs.orbCanvas.c, cvs.orbCanvas.w, cvs.orbCanvas.h, tAnim, breath, true);
    }
    dirty = false;
  }
  requestAnimationFrame(frame);
}

/* ─────────────────────────── 4 · STATE & UI ─────────────────────────── */

const stages = [$('#s1'), $('#s2'), $('#s3')];
const stageEl = n => stages[n - 1];
let view = 'run';       // inside step 3: 'run' | 'done'
let navToken = 0;

function enter(el) {
  $$('[data-rise]', el).forEach((n, i) => n.style.setProperty('--i', i));
  el.classList.remove('is-entering'); void el.offsetWidth; el.classList.add('is-entering');
  setTimeout(() => el.classList.remove('is-entering'), 1500);
}

function go(n) {
  const target = stageEl(n);
  if (n === S.step && !target.hidden) return;
  const dir = n >= S.step ? 1 : -1;
  const outs = stages.filter(el => el !== target && !el.hidden);
  S.step = n; S.reach = Math.max(S.reach, n);
  $('#app').dataset.step = n;
  const token = ++navToken;
  if (n !== 2) { ripples = []; }
  outs.forEach(el => { el.style.setProperty('--dir', dir); el.classList.add('is-leaving'); });
  const show = () => {
    if (token !== navToken) return;
    stages.forEach(el => { if (el !== target) { el.hidden = true; el.classList.remove('is-leaving', 'is-entering'); } });
    target.hidden = false; target.classList.remove('is-leaving'); target.style.setProperty('--dir', dir);
    window.scrollTo(0, 0);
    onShown(n);
    enter(target);
    if (n === 3 && view === 'done') enter($('#summary'));
    markDirty();
    const h = $('#h1-' + n); const t = n === 3 && view === 'done' ? $('#sumTitle') : h;
    if (t && outs.length) t.focus({ preventScroll: true });
  };
  syncNav(); syncAudio();
  if (reduced || !outs.length) show(); else setTimeout(show, 230);
}

function onShown(n) {
  if (n === 2) { sizeCanvas('fieldCanvas'); updateCTA(); }
  if (n === 3) {
    $('#run').hidden = view === 'done'; $('#summary').hidden = view !== 'done';
    $('#run').classList.remove('is-leaving');
    sizeCanvas('orbCanvas'); renderRun(); wake();
  }
  syncAudio();
}

function syncNav() {
  const ses = S.session;
  $$('.stepbtn').forEach(b => {
    const n = +b.dataset.step;
    const enabled = n === 1 || n === 2 ? S.reach >= n : (ses.state === 'paused' || ses.state === 'done' || S.step === 3);
    b.disabled = !enabled;
    if (n === S.step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  });
}

/* Step 1 */
function buildStep1() {
  const modes = $('#modes');
  MODE_ORDER.forEach((id, i) => {
    const m = MODES[id], b = document.createElement('button');
    b.type = 'button'; b.className = 'mode'; b.setAttribute('role', 'radio'); b.dataset.mode = id;
    b.innerHTML = `<span class="no">0${i + 1}</span><span><span class="nm">${m.name}</span><span class="ds">${m.short}</span></span><span class="gl" aria-hidden="true">${GLYPH[id]}</span>`;
    b.addEventListener('click', () => setMode(id));
    modes.appendChild(b);
  });
  modes.addEventListener('keydown', e => radioKeys(e, $$('.mode', modes), b => setMode(b.dataset.mode)));

  const seg = $('#lengths'); const pill = document.createElement('i'); pill.className = 'seg-pill'; seg.appendChild(pill);
  LENGTHS.forEach(l => {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.len = l.m;
    b.setAttribute('aria-label', `${l.m} minutes, ${l.note}`);
    b.innerHTML = `<b>${l.m}</b><span>min</span>`;
    b.addEventListener('click', () => setLength(l.m));
    seg.appendChild(b);
  });
  seg.addEventListener('keydown', e => radioKeys(e, $$('button', seg), b => setLength(+b.dataset.len)));

  const mb = $('#miniBars');
  LAYERS.forEach(l => { const li = document.createElement('li'); li.dataset.id = l.id; li.innerHTML = `<span>${l.short}</span><span class="trk"><i class="fill"></i></span><span class="num"></span>`; mb.appendChild(li); });
}

function radioKeys(e, items, pick) {
  const k = e.key; if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'].includes(k)) return;
  e.preventDefault();
  let i = items.findIndex(b => b.getAttribute('aria-checked') === 'true'); if (i < 0) i = 0;
  i = k === 'Home' ? 0 : k === 'End' ? items.length - 1 : (i + (k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1) + items.length) % items.length;
  pick(items[i]); items[i].focus();
}

function setMode(id) {
  if (id === S.mode && $('.mode[aria-checked="true"]')) return;
  S.mode = id; renderMode();
  Engine.setPulseHz(MODES[id].pulseHz);
  LAYERS.forEach(l => Engine.setLevel(l.id, curMix()[l.id], .45)); // morph, don't jump
  markDirty();
}
function renderMode() {
  const m = MODES[S.mode];
  $$('.mode').forEach(b => { const on = b.dataset.mode === S.mode; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
  $('#atmosName').textContent = m.atmos; $('#atmosTex').textContent = m.texture; $('#atmosWhy').textContent = m.why;
  renderMiniBars();
  $('#resetMix').textContent = `Reset to the ${m.name} mix`;
  $('#sesTag').textContent = `${m.name} · ${S.length} min`;
  syncSliders();
}
function renderMiniBars() {
  $$('#miniBars li').forEach(li => { const v = curMix()[li.dataset.id]; li.querySelector('.fill').style.setProperty('--v', Math.max(.02, v)); li.querySelector('.num').textContent = Math.round(v * 100); });
}
function setLength(m) {
  if (m !== S.length && S.session.state === 'paused') { S.session.state = 'idle'; S.session.base = 0; S.session.pauses = 0; syncNav(); }
  S.length = m; renderLength(); updateCTA();
  $('#sesTag').textContent = `${MODES[S.mode].name} · ${S.length} min`;
  $('#clock').textContent = fmt(m * 60000);
}
function renderLength() {
  const idx = LENGTHS.findIndex(l => l.m === S.length);
  $$('#lengths button').forEach(b => { const on = +b.dataset.len === S.length; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
  $('#lengths .seg-pill').style.transform = `translateX(${idx * 100}%)`;
  $('#lenNote').textContent = `${S.length} min · ${LENGTHS[idx].note}`;
}

/* Step 2 */
function buildStep2() {
  const wrap = $('#layers');
  LAYERS.forEach(l => {
    const row = document.createElement('div'); row.className = 'layer'; row.dataset.id = l.id;
    row.innerHTML = `<span class="ico" aria-hidden="true">${ICON[l.id]}</span>
      <div><span class="nm" id="nm-${l.id}">${l.name}</span><span class="ds">${l.desc}</span></div>
      <span class="val" aria-hidden="true"><b></b><em></em></span>
      <input type="range" min="0" max="100" step="1" aria-labelledby="nm-${l.id}">`;
    const inp = $('input', row);
    inp.addEventListener('input', () => setLevel(l.id, inp.value / 100));
    inp.addEventListener('pointerdown', () => hot(l.id));
    inp.addEventListener('focus', () => hot(l.id));
    inp.addEventListener('dblclick', () => setLevel(l.id, MODES[S.mode].mix[l.id]));
    wrap.appendChild(row);
  });
  // nudges (session)
  const nd = $('#nudges');
  LAYERS.forEach(l => {
    const d = document.createElement('div'); d.className = 'nudge'; d.dataset.id = l.id; d.setAttribute('role', 'group'); d.setAttribute('aria-label', l.name);
    d.innerHTML = `<button type="button" aria-label="Lower ${l.name}">−</button><span class="lab"><b>${l.short}</b><i></i></span><button type="button" aria-label="Raise ${l.name}">+</button>`;
    const [dn, up] = $$('button', d);
    dn.addEventListener('click', () => nudge(l.id, -.08)); up.addEventListener('click', () => nudge(l.id, .08));
    nd.appendChild(d);
  });
}
function syncSliders() {
  const m = curMix();
  LAYERS.forEach(l => {
    const v = m[l.id], row = $(`.layer[data-id="${l.id}"]`), inp = $('input', row), pct = Math.round(v * 100);
    inp.value = pct; inp.style.setProperty('--p', v);
    inp.setAttribute('aria-valuetext', `${pct} percent, ${word(v)}`);
    $('.val b', row).textContent = pct; $('.val em', row).textContent = word(v); $('.val em', row).style.fontStyle = 'normal';
    const nd = $(`.nudge[data-id="${l.id}"]`); $('.lab i', nd).textContent = `${pct}`;
    const [dn, up] = $$('button', nd); dn.disabled = v <= .001; up.disabled = v >= .999;
  });
  renderMiniBars();
}
function setLevel(id, v) {
  v = clamp(Math.round(v * 100) / 100, 0, 1);
  curMix()[id] = v; Engine.setLevel(id, v);
  syncSliders(); hot(id); markDirty();
}
function nudge(id, d) { setLevel(id, curMix()[id] + d); wake(); }
function hot(id) {
  hlId = id; clearTimeout(hlTimer);
  $$('.layer').forEach(r => r.classList.toggle('is-hot', r.dataset.id === id));
  const ro = $('#fieldReadout'), l = LAYERS.find(x => x.id === id);
  ro.textContent = `${l.name} — ${word(curMix()[id])}`; ro.classList.add('on');
  hlTimer = setTimeout(() => { hlId = null; $$('.layer').forEach(r => r.classList.remove('is-hot')); ro.classList.remove('on'); markDirty(); }, 1500);
  markDirty();
}

function updateCTA() {
  const ses = S.session, btn = $('#to3');
  if (ses.state === 'paused' && ses.base > 0) {
    btn.innerHTML = `Resume session · ${fmt(S.length * 60000 - ses.base)} left <span class="arrow" aria-hidden="true">→</span>`;
  } else btn.innerHTML = `Begin ${S.length}-minute session <span class="arrow" aria-hidden="true">→</span>`;
}

/* Preview + audio */
function togglePreview() {
  if (S.preview) S.preview = false; else { S.preview = true; S.muted = false; }
  syncAudio();
}
let lastWant = false;
function syncAudio() {
  const ses = S.session;
  const inRun = S.step === 3 && view === 'run' && ses.state === 'running';
  const want = !S.muted && (S.preview && S.step === 2 || inRun);
  if (want !== lastWant) { lastWant = want; Engine.setAudible(want); }
  const live = want && Engine.ok;
  const pb = $('#previewBtn');
  pb.setAttribute('aria-pressed', S.preview); $('#previewLabel').textContent = S.preview ? 'Pause preview' : 'Preview sound';
  const st = $('#fieldStatus'); st.classList.toggle('is-live', live);
  $('span', st).textContent = !Engine.ok ? 'Audio unavailable' : live ? 'Live · synthesized' : 'Silent';
  markDirty();
}

/* ─────────────────────────── 5 · SESSION ─────────────────────────── */

const total = () => S.length * 60000;
const elapsed = () => S.session.state === 'running' ? S.session.base + (performance.now() - S.session.t0) : S.session.base;
const ringC = 2 * Math.PI * 49;
let lastSecond = -1, announced = {};

function beginSession() {
  const ses = S.session;
  if (ses.state !== 'paused') {
    Object.assign(ses, { base: 0, pauses: 0, early: false, previewed: false, feel: null, note: '' }); announced = {};
    resetSummaryUI();
  }
  S.muted = false; S.preview = false; view = 'run';
  ses.state = 'running'; ses.t0 = performance.now();
  $('#run').hidden = false; $('#summary').hidden = true;
  go(3); renderRun();
  live(`${MODES[S.mode].name} session, ${S.length} minutes. Sound is on.`);
}
function pauseSession() {
  const ses = S.session; if (ses.state !== 'running') return;
  ses.base = elapsed(); ses.state = 'paused'; ses.pauses++;
  renderRun(); syncAudio(); syncNav(); document.title = 'Paused · Cadence';
}
function resumeSession() {
  const ses = S.session; if (ses.state !== 'paused') return;
  ses.state = 'running'; ses.t0 = performance.now();
  renderRun(); syncAudio(); syncNav();
}
function finishSession(early, previewed) {
  const ses = S.session; if (ses.state === 'done' || ses.state === 'idle') return;
  const e = elapsed(), complete = !early;
  ses.base = complete ? total() : Math.min(e, total()); ses.early = early && e < total() - 1000; ses.previewed = !!previewed;
  const hadSound = Engine.running;
  ses.state = 'done'; view = 'done';
  if (complete && hadSound) { Engine.chime(); }
  lastWant = false; Engine.setAudible(false, complete ? 2.4 : 1.2);
  document.title = 'Cadence — Focus Soundscape Studio';
  fillSummary(); syncNav(); syncAudio();
  const run = $('#run'), sum = $('#summary');
  const reveal = () => { run.hidden = true; run.classList.remove('is-leaving'); sum.hidden = false; enter(sum); window.scrollTo(0, 0); $('#sumTitle').focus({ preventScroll: true }); markDirty(); };
  if (reduced) reveal(); else { run.style.setProperty('--dir', 1); run.classList.add('is-leaving'); setTimeout(reveal, 260); }
  live(complete ? 'Session complete.' : 'Session finished early.');
}

function renderRun() {
  const ses = S.session, left = total() - elapsed(), paused = ses.state === 'paused';
  const sec = Math.ceil(Math.max(0, left) / 1000);
  {
    lastSecond = sec;
    $('#clock').textContent = fmt(left);
    if (ses.state === 'running') document.title = `${fmt(left)} · Cadence`;
  }
  const prog = clamp(elapsed() / total(), 0, 1);
  $('#ringFill').style.strokeDashoffset = String(ringC * (1 - prog));
  $('#orb').classList.toggle('is-paused', paused);
  $('#pauseBtn').setAttribute('aria-pressed', paused); $('#pauseLabel').textContent = paused ? 'Resume' : 'Pause';
  $('#muteBtn').setAttribute('aria-pressed', S.muted); $('#muteLabel').textContent = S.muted ? 'Unmute' : 'Mute';
  $('#clockSub').textContent = paused ? 'paused' : 'remaining';
  $('#sesTag').textContent = `${MODES[S.mode].name} · ${S.length} min`;
}

function tick() {
  const ses = S.session;
  if (ses.state !== 'running') return;
  const left = total() - elapsed();
  if (left <= 0) { finishSession(false, false); return; }
  renderRun();
  const mins = Math.ceil(left / 60000);
  if (!announced.half && left <= total() / 2) { announced.half = 1; live('Halfway.'); }
  if (!announced.five && total() > 600000 && left <= 300000) { announced.five = 1; live('Five minutes left.'); }
  if (!announced.one && left <= 60000 && total() > 120000) { announced.one = 1; live('One minute left.'); }
}

function fillSummary() {
  const ses = S.session, m = MODES[S.mode], e = ses.base, mins = Math.floor(e / 60000);
  let title;
  if (!ses.early) title = `${WORDS[S.length]} minutes, held.`;
  else if (mins >= 1) title = `${mins} ${mins === 1 ? 'minute' : 'minutes'} in. That counts.`;
  else title = 'Barely a minute. A start still counts.';
  $('#sumTitle').textContent = title;
  $('#sumEyebrow').textContent = ses.previewed ? 'Completion preview' : ses.early ? 'Finished early' : 'Session complete';
  $('#sumLede').textContent = m.closing;
  $('#stFocus').textContent = fmtUp(e);
  $('#stPauses').textContent = ses.pauses ? String(ses.pauses) : 'None';
  $('#stMode').textContent = m.name;
  const sb = $('#sigBars'); sb.innerHTML = '';
  LAYERS.forEach(l => { const li = document.createElement('li'); li.innerHTML = `<span class="col-bar"><i style="--v:${Math.max(.04, curMix()[l.id])}"></i></span><span>${l.short} · ${Math.round(curMix()[l.id] * 100)}</span>`; sb.appendChild(li); });
}
function resetSummaryUI() {
  $$('#chips .chip').forEach(c => c.setAttribute('aria-checked', 'false'));
  $('#feelReply').textContent = ''; $('#noteText').value = '';
  $('#noteBtn').textContent = 'Keep note'; $('#noteMsg').textContent = 'Notes stay in this tab. Nothing is uploaded.';
}

/* Idle dimming in-session: the chrome steps back, the room stays */
let idleTimer = 0;
function wake() {
  const run = $('#run'); run.dataset.idle = 'false'; clearTimeout(idleTimer);
  if (S.step === 3 && view === 'run') idleTimer = setTimeout(() => { if (S.session.state === 'running') run.dataset.idle = 'true'; }, 7000);
}
function live(msg) { const l = $('#live'); l.textContent = ''; setTimeout(() => { l.textContent = msg; }, 40); }

/* ─────────────────────────── 6 · WIRING ─────────────────────────── */

function buildSummary() {
  const ch = $('#chips');
  FEELS.forEach(f => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false'); b.textContent = f.label;
    b.addEventListener('click', () => { S.session.feel = f.id; $$('.chip', ch).forEach(c => c.setAttribute('aria-checked', c === b)); $('#feelReply').textContent = f.reply; });
    ch.appendChild(b);
  });
  ch.addEventListener('keydown', e => radioKeys(e, $$('.chip', ch), b => b.click()));
}

function wire() {
  $('#to2').addEventListener('click', () => go(2));
  $('#back1').addEventListener('click', () => { S.preview = false; go(1); });
  $('#to3').addEventListener('click', beginSession);
  $('#resetMix').addEventListener('click', () => { Object.assign(curMix(), MODES[S.mode].mix); LAYERS.forEach(l => Engine.setLevel(l.id, curMix()[l.id], .3)); syncSliders(); markDirty(); live(`Mix reset to ${MODES[S.mode].name}.`); });
  $('#previewBtn').addEventListener('click', togglePreview);
  $('#brand').addEventListener('click', e => { e.preventDefault(); if (S.step === 3 && S.session.state === 'running') pauseSession(); S.preview = false; go(1); });

  $$('.stepbtn').forEach(b => b.addEventListener('click', () => {
    const n = +b.dataset.step; if (n === S.step) return;
    if (n === 3) { S.session.state === 'done' ? (view = 'done', go(3)) : beginSession(); return; }
    if (S.step === 3 && S.session.state === 'running') pauseSession();
    if (n === 1) S.preview = false;
    go(n);
  }));

  $('#pauseBtn').addEventListener('click', () => { S.session.state === 'running' ? pauseSession() : resumeSession(); wake(); });
  $('#muteBtn').addEventListener('click', () => { S.muted = !S.muted; renderRun(); syncAudio(); wake(); live(S.muted ? 'Muted.' : 'Sound on.'); });
  $('#back2').addEventListener('click', () => { if (S.session.state === 'running') pauseSession(); go(2); });
  $('#finishEarly').addEventListener('click', () => finishSession(true, false));
  $('#previewComplete').addEventListener('click', () => finishSession(false, true));

  $('#retune').addEventListener('click', () => { view = 'done'; go(2); });
  $('#again').addEventListener('click', () => { Object.assign(S.session, { state: 'idle', base: 0, pauses: 0 }); view = 'run'; syncNav(); go(1); });
  $('#noteBtn').addEventListener('click', () => {
    const v = $('#noteText').value.trim();
    S.session.note = v; $('#noteBtn').textContent = v ? 'Kept ✓' : 'Keep note';
    $('#noteMsg').textContent = v ? 'Kept for this tab. It disappears when you close it.' : 'Write a line first. Even three words help.';
  });

  // tap ripple on the field
  const fc = $('#fieldCanvas');
  fc.addEventListener('pointerdown', e => {
    if (reduced) return;
    const r = fc.getBoundingClientRect(); ripples.push({ x: e.clientX - r.left, y: e.clientY - r.top, t: tAnim });
  });

  // keyboard shortcuts in session
  document.addEventListener('keydown', e => {
    wake();
    if (S.step !== 3 || view !== 'run' || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (['textarea', 'input', 'button', 'a'].includes(tag)) return;
    if (e.code === 'Space') { e.preventDefault(); $('#pauseBtn').click(); }
    else if (e.key === 'm' || e.key === 'M') $('#muteBtn').click();
  });
  ['pointermove', 'pointerdown', 'touchstart'].forEach(ev => window.addEventListener(ev, wake, { passive: true }));

  window.addEventListener('resize', () => { sizeBg(); ['fieldCanvas', 'orbCanvas'].forEach(sizeCanvas); });
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => { ['fieldCanvas', 'orbCanvas'].forEach(id => { const r = $('#' + id).getBoundingClientRect(); if (!cvs[id] || Math.abs(cvs[id].w - r.width) > .5 || Math.abs(cvs[id].h - r.height) > .5) sizeCanvas(id); }); });
    ro.observe($('#field')); ro.observe($('#orb'));
  }
  document.addEventListener('visibilitychange', () => { lastNow = performance.now(); });
}

buildStep1(); buildStep2(); buildSummary(); wire();
applyPalette(); sizeBg(); ['fieldCanvas', 'orbCanvas'].forEach(sizeCanvas);
renderMode(); renderLength(); $('#clock').textContent = fmt(total());
Engine.setPulseHz(MODES[S.mode].pulseHz);
LAYERS.forEach(l => { vis[l.id] = curMix()[l.id]; Engine.setLevel(l.id, curMix()[l.id]); });
stages[0].hidden = false; enter(stages[0]);
setInterval(tick, 250);
requestAnimationFrame(frame);

window.__cadence = { S, Engine }; // handy for poking from the console
})();
