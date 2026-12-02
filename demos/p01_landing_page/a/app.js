(() => {
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rad = d => d * Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - Math.pow(1 - t, 3);
const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => mqReduce.matches;
const pad4 = n => String(n).padStart(4, '0');
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- constants ---------- */
const DETENTS = 24;
const STEP = 270 / (DETENTS - 1);               // degrees between detents
const detentAngle = d => -135 + (d - 1) * STEP; // detent 1..24
const gainDb = d => 2 * d;                      // 2 dB per click
const PATTERNS = [
  { name: 'Cardioid',  short: 'CARDIOID',  a: .5, offL: 0,   offR: 0,  ro: 0,
    text: 'Hears the front, rejects the rear. For dialogue, one instrument, the thing you’re holding it up to.' },
  { name: 'Stereo XY', short: 'STEREO XY', a: .5, offL: -45, offR: 45, ro: 1,
    text: 'Two cardioids crossed at 90°. Stereo that stays phase-coherent, so it folds to mono without turning thin.' },
  { name: 'Omni',      short: 'OMNI',      a: 1,  offL: 0,   offR: 0,  ro: 0,
    text: 'Even in every direction. For room tone, a church, a market: the place rather than the person in it.' }
];
const lobe = (p, off, t) => p.a + (1 - p.a) * Math.cos(rad(t - off));
function sensitivity(pi, angle) {
  const p = PATTERNS[pi];
  const l = lobe(p, p.offL, angle), r = lobe(p, p.offR, angle);
  return { l, r, mix: p.ro ? Math.sqrt((l * l + r * r) / 2) : l };
}
const db = s => s < 0.03 ? -Infinity : 20 * Math.log10(s);
const fmtDb = v => v === -Infinity ? 'null' : (v > -0.05 ? '0.0' : '−' + Math.abs(v).toFixed(1)) + ' dB';
const fmtSigned = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(1);

/* polar path from a sensitivity function, radius R */
function polarPath(fn, R, n = 144) {
  let d = '';
  for (let i = 0; i <= n; i++) {
    const t = i / n * 360, s = fn(t);
    const x = R * s * Math.sin(rad(t)), y = -R * s * Math.cos(rad(t));
    d += (i ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1);
  }
  return d + 'Z';
}
const patternFn = (pi, side) => t => { const p = PATTERNS[pi]; return lobe(p, side ? p.offR : p.offL, t); };

/* ---------- feedback (sound + haptics), opt-in ---------- */
let feedbackOn = false, actx = null;
function thunk(freq = 2300, dur = .014, vol = .2, q = 3) {
  if (!feedbackOn) return;
  try {
    if (navigator.vibrate) navigator.vibrate(freq > 1500 ? 5 : 12);
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const n = Math.floor(actx.sampleRate * dur), buf = actx.createBuffer(1, n, actx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const src = actx.createBufferSource(); src.buffer = buf;
    const bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
    const g = actx.createGain(); g.gain.value = vol;
    src.connect(bp); bp.connect(g); g.connect(actx.destination); src.start();
  } catch (e) { /* audio is optional */ }
}

/* ---------- device illustration ---------- */
function deviceMarkup(id) {
  const cx = 205, cy = 380;
  let ticks = '';
  for (let i = 0; i < DETENTS; i++) {
    const a = rad(-135 + i * STEP), major = (i === 0 || i === 23 || i === 11);
    const r1 = 150, r2 = major ? 172 : 162;
    ticks += `<line class="tick" data-tick="${i + 1}" x1="${(cx + r1 * Math.sin(a)).toFixed(1)}" y1="${(cy - r1 * Math.cos(a)).toFixed(1)}" x2="${(cx + r2 * Math.sin(a)).toFixed(1)}" y2="${(cy - r2 * Math.cos(a)).toFixed(1)}"/>`;
  }
  let knurl = '';
  for (let k = 0; k < 90; k++) {
    const a = rad(k * 4);
    knurl += `M${(cx + 112 * Math.sin(a)).toFixed(1)},${(cy - 112 * Math.cos(a)).toFixed(1)}L${(cx + 121 * Math.sin(a)).toFixed(1)},${(cy - 121 * Math.cos(a)).toFixed(1)}`;
  }
  const posX = [455, 565, 675];
  const glyphs = posX.map((x, i) => {
    const d = i === 0 ? polarPath(patternFn(0, 0), 20, 48)
      : i === 2 ? polarPath(() => 1, 20, 48)
      : polarPath(patternFn(1, 0), 20, 48) + polarPath(patternFn(1, 1), 20, 48);
    return `<path class="glyph" data-glyph="${i}" transform="translate(${x} 252)" d="${d}"/>`;
  }).join('');
  const labels = posX.map((x, i) => `<text class="pos-label" data-poslabel="${i}" x="${x}" y="402" text-anchor="middle">${PATTERNS[i].short}</text>`).join('');
  let segs = '';
  for (let i = 0; i < 30; i++) segs += `<rect class="seg-r" data-seg="${i}" x="${480 + i * 12}" y="98" width="10" height="30"/>`;
  let grille = '';
  [431, 599].forEach(x0 => { for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) grille += `<circle cx="${x0 + c * 14}" cy="${462 + r * 14}" r="3.6"/>`; });

  return `<svg viewBox="-30 -20 980 650" role="group" aria-label="Taktil R-01, front view. Interactive: gain wheel, mic pattern toggle, record switch.">
  <defs>
    <linearGradient id="${id}-body" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="#d4d6d6"/><stop offset=".55" stop-color="#b5b8b9"/><stop offset="1" stop-color="#a2a5a7"/></linearGradient>
    <linearGradient id="${id}-edge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".4" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>
    <radialGradient id="${id}-brass" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#eac985"/><stop offset=".55" stop-color="#c39a4b"/><stop offset="1" stop-color="#8f6b2c"/></radialGradient>
    <linearGradient id="${id}-sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset=".8" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".16"/></linearGradient>
    <radialGradient id="${id}-red" cx=".4" cy=".3" r=".85"><stop offset="0" stop-color="#f2634a"/><stop offset=".6" stop-color="#c2301b"/><stop offset="1" stop-color="#8e1a0c"/></radialGradient>
    <linearGradient id="${id}-steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eceeee"/><stop offset="1" stop-color="#9fa2a4"/></linearGradient>
    <clipPath id="${id}-clip"><rect width="920" height="580" rx="46"/></clipPath>
    <filter id="${id}-grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 .1  0 0 0 0 .1  0 0 0 0 .1  1.7 0 0 0 -.58"/></filter>
    <filter id="${id}-blur" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur stdDeviation="22"/></filter>
  </defs>
  <rect x="6" y="38" width="920" height="580" rx="52" fill="#2a2620" opacity=".34" filter="url(#${id}-blur)"/>
  <rect width="920" height="580" rx="46" fill="url(#${id}-body)"/>
  <g clip-path="url(#${id}-clip)"><rect width="920" height="580" filter="url(#${id}-grain)" opacity=".42"/></g>
  <rect x="1.5" y="1.5" width="917" height="577" rx="45" fill="none" stroke="url(#${id}-edge)" stroke-width="3"/>

  <!-- e-ink strip -->
  <rect x="56" y="56" width="808" height="118" rx="12" fill="#161614"/>
  <rect x="64" y="64" width="792" height="102" rx="6" fill="#d8d6ca"/>
  <g fill="#1a1a18">
    <text data-st x="84" y="90" font-size="18" font-weight="700" letter-spacing="1.8">STANDBY · TAKE 01</text>
    <text data-tc x="84" y="142" font-size="52" font-weight="500" letter-spacing="1">00:00:00:00</text>
    <text data-pat x="480" y="90" font-size="18" font-weight="700" letter-spacing="1.8">CARDIOID</text>
    <text data-gn x="840" y="90" font-size="18" font-weight="700" text-anchor="end" letter-spacing="1.8">+24 dB</text>
    ${segs}
    <g font-size="15" fill="#4a483f"><text x="480" y="154">−60</text><text x="600" y="154">−40</text><text x="720" y="154">−20</text><text x="840" y="154" text-anchor="end">0 dBFS</text></g>
  </g>

  <!-- gain wheel -->
  <circle cx="205" cy="380" r="143" fill="#8d9091"/>
  <circle cx="205" cy="380" r="139" fill="#262625"/>
  <path d="M${(205 + 141 * Math.sin(rad(30))).toFixed(1)},${(380 - 141 * Math.cos(rad(30))).toFixed(1)}A141,141 0 0 1 ${(205 + 141 * Math.sin(rad(150))).toFixed(1)},${(380 - 141 * Math.cos(rad(150))).toFixed(1)}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>
  ${ticks}
  <g class="wheel-rot" data-wheel>
    <circle cx="205" cy="380" r="122" fill="url(#${id}-brass)"/>
    <path d="${knurl}" stroke="#3d2c0e" stroke-opacity=".5" stroke-width="1.6" fill="none"/>
    <circle cx="205" cy="380" r="104" fill="none" stroke="#3d2c0e" stroke-opacity=".18"/>
    <circle cx="205" cy="380" r="82" fill="none" stroke="#fff" stroke-opacity=".16"/>
    <circle cx="205" cy="380" r="62" fill="none" stroke="#3d2c0e" stroke-opacity=".14"/>
    <circle cx="205" cy="292" r="16" fill="#6e5120" opacity=".55"/><circle cx="205" cy="294" r="13" fill="#d9b66c" opacity=".5"/>
    <line x1="205" y1="326" x2="205" y2="266" stroke="#2a1f0a" stroke-width="6" stroke-linecap="round"/>
    <circle cx="205" cy="380" r="30" fill="#9a7433"/><circle cx="205" cy="380" r="24" fill="url(#${id}-brass)"/>
    <line x1="195" y1="380" x2="215" y2="380" stroke="#3d2c0e" stroke-opacity=".6" stroke-width="3"/>
  </g>
  <circle cx="205" cy="380" r="122" fill="url(#${id}-sheen)" pointer-events="none"/>
  <text class="engrave engrave-hi" x="205" y="567" text-anchor="middle">GAIN</text>
  <text class="engrave" x="205" y="566" text-anchor="middle">GAIN</text>
  <text class="engrave" x="64" y="528" text-anchor="middle" font-size="14">MIN</text>
  <text class="engrave" x="346" y="528" text-anchor="middle" font-size="14">MAX</text>
  <circle class="hit hit-wheel" data-hit-wheel cx="205" cy="380" r="128" tabindex="0" role="slider" aria-label="Gain wheel" aria-valuemin="1" aria-valuemax="24" aria-valuenow="12" aria-valuetext="Detent 12 of 24, plus 24 decibels"/>

  <!-- pattern toggle -->
  <text class="engrave engrave-hi" x="565" y="215" text-anchor="middle" font-size="14">MIC PATTERN</text>
  <text class="engrave" x="565" y="214" text-anchor="middle" font-size="14">MIC PATTERN</text>
  ${glyphs}
  <rect x="415" y="304" width="300" height="60" rx="30" fill="#8d9091"/>
  <rect x="418" y="306" width="294" height="56" rx="28" fill="#232322"/>
  <g class="knob" data-knob style="transform:translateX(0px)">
    <rect x="423" y="302" width="64" height="64" rx="14" fill="#1d1d1c" opacity=".35" transform="translate(0 5)"/>
    <rect x="423" y="302" width="64" height="64" rx="14" fill="url(#${id}-steel)" stroke="#5f6264" stroke-width="1.5"/>
    <g stroke="#6a6d6f" stroke-width="2" stroke-linecap="round"><line x1="443" y1="316" x2="443" y2="352"/><line x1="455" y1="316" x2="455" y2="352"/><line x1="467" y1="316" x2="467" y2="352"/></g>
  </g>
  ${labels}
  <rect class="hit hit-toggle" data-hit-toggle x="405" y="226" width="330" height="196" rx="14" tabindex="0" role="slider" aria-label="Mic pattern toggle" aria-valuemin="0" aria-valuemax="2" aria-valuenow="0" aria-valuetext="Cardioid"/>

  <!-- capsules -->
  <g fill="#38393a">${grille}</g>
  <g fill="#fff" opacity=".35" transform="translate(0 1.6)">${grille.replace(/r="3.6"/g, 'r="3.6" fill="none" stroke="#fff" stroke-width=".8"')}</g>
  <text class="engrave" x="565" y="548" text-anchor="middle" font-size="15" letter-spacing="4.5">TAKTIL R-01</text>

  <!-- record switch -->
  <circle cx="810" cy="400" r="64" fill="#8d9091"/>
  <circle cx="810" cy="400" r="60" fill="#232322"/>
  <g class="rec-dome" data-recdome>
    <circle cx="810" cy="400" r="42" fill="url(#${id}-red)"/>
    <circle cx="810" cy="400" r="42" fill="none" stroke="#6d1307" stroke-opacity=".6" stroke-width="2"/>
    <ellipse cx="800" cy="384" rx="20" ry="11" fill="#fff" opacity=".22"/>
  </g>
  <text class="engrave engrave-hi" x="810" y="497" text-anchor="middle" font-size="15">REC</text>
  <text class="engrave" x="810" y="496" text-anchor="middle" font-size="15">REC</text>
  <circle class="hit hit-rec" data-hit-rec cx="810" cy="400" r="66" tabindex="0" role="switch" aria-checked="false" aria-label="Record switch"/>
</svg>`;
}

let deviceCount = 0;
class Device {
  constructor(host, opts = {}) {
    this.host = host;
    this.id = 'dv' + (++deviceCount);
    host.innerHTML = deviceMarkup(this.id);
    const q = s => $(s, host);
    this.el = {
      wheel: q('[data-wheel]'), hitWheel: q('[data-hit-wheel]'), ticks: $$('[data-tick]', host),
      knob: q('[data-knob]'), hitToggle: q('[data-hit-toggle]'), hitRec: q('[data-hit-rec]'),
      glyphs: $$('[data-glyph]', host), labels: $$('[data-poslabel]', host),
      tc: q('[data-tc]'), st: q('[data-st]'), pat: q('[data-pat]'), gn: q('[data-gn]'), segs: $$('[data-seg]', host),
      svg: q('svg')
    };
    this.s = { detent: opts.detent || 12, pattern: opts.pattern || 0, rec: false, source: opts.source || 0, take: 1, recMs: 0, recStart: 0, level: -90 };
    this.posX = [0, 110, 220];
    this.listeners = [];
    this.visible = true;
    this.ev = null;
    this.touched = false;
    this.timers = [];
    this.bindWheel(); this.bindToggle(); this.bindRec();
    this.apply({ instant: true });
    this.tick(performance.now());
    if (window.IntersectionObserver) new IntersectionObserver(es => { this.visible = es[0].isIntersecting; }).observe(host);
  }
  on(fn) { this.listeners.push(fn); }
  emit() { this.listeners.forEach(f => f(this.s)); }
  svgPoint(e) {
    const svg = this.el.svg, pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }
  /* --- state setters --- */
  setDetent(n, silent) {
    n = clamp(Math.round(n), 1, DETENTS);
    if (n === this.s.detent) return false;
    this.s.detent = n;
    if (!silent) thunk(2300, .014, .2, 3);
    this.apply(); this.emit();
    return true;
  }
  setPattern(i, silent) {
    i = clamp(i, 0, 2);
    if (i === this.s.pattern) return;
    this.s.pattern = i;
    if (!silent) thunk(900, .026, .32, 2);
    this.apply(); this.emit();
  }
  setSource(a) { this.s.source = ((a % 360) + 360) % 360; this.emit(); }
  setRec(on) {
    if (on === this.s.rec) return;
    this.s.rec = on;
    if (on) { this.s.take = this.s.recMs > 0 ? this.s.take + 1 : this.s.take; this.s.recStart = performance.now(); this.s.recMs = 0; }
    thunk(420, .04, .4, 1.5);
    this.apply(); this.emit(); this.tick(performance.now());
  }
  apply(o = {}) {
    const s = this.s, el = this.el;
    if (!this.dragging) el.wheel.style.transform = `rotate(${detentAngle(s.detent)}deg)`;
    el.ticks.forEach(t => { const n = +t.dataset.tick; t.classList.toggle('on', n <= s.detent); t.classList.toggle('cur', n === s.detent); });
    el.hitWheel.setAttribute('aria-valuenow', s.detent);
    el.hitWheel.setAttribute('aria-valuetext', `Detent ${s.detent} of 24, plus ${gainDb(s.detent)} decibels`);
    el.knob.style.transform = `translateX(${this.posX[s.pattern]}px)`;
    el.glyphs.forEach((g, i) => g.classList.toggle('on', i === s.pattern));
    el.labels.forEach((g, i) => g.classList.toggle('on', i === s.pattern));
    el.hitToggle.setAttribute('aria-valuenow', s.pattern);
    el.hitToggle.setAttribute('aria-valuetext', PATTERNS[s.pattern].name);
    el.hitRec.setAttribute('aria-checked', String(s.rec));
    this.host.classList.toggle('is-rec', s.rec);
    this.renderStrip();
  }
  /* --- e-ink strip --- */
  renderStrip() {
    const s = this.s, el = this.el;
    el.pat.textContent = PATTERNS[s.pattern].short;
    el.gn.textContent = '+' + gainDb(s.detent) + ' dB';
    el.st.textContent = (s.rec ? '● REC' : 'STANDBY') + ' · TAKE ' + String(s.take).padStart(2, '0');
    const ms = s.recMs, f = Math.floor((ms % 1000) / 40), sec = Math.floor(ms / 1000);
    const z = n => String(n).padStart(2, '0');
    el.tc.textContent = `${z(Math.floor(sec / 3600))}:${z(Math.floor(sec / 60) % 60)}:${z(sec % 60)}:${z(f)}`;
    el.segs.forEach((r, i) => r.classList.toggle('on', s.level >= -60 + i * 2));
  }
  /* acoustic simulation, refreshed like a slow e-ink panel */
  tick(now) {
    const s = this.s;
    if (s.rec) s.recMs = now - s.recStart;
    if (!this.ev && Math.random() < .05) this.ev = { t0: now, amp: 16 + Math.random() * 16 };
    let ev = 0;
    if (this.ev) { ev = this.ev.amp * Math.exp(-(now - this.ev.t0) / 420); if (ev < .5) this.ev = null; }
    const base = -56 + 2.5 * Math.sin(now / 900) + (Math.random() - .5) * 3;
    const src = db(sensitivity(s.pattern, s.source).mix);
    s.level = (src === -Infinity ? -90 : base + ev + src + gainDb(s.detent));
    this.renderStrip();
    this.emit();
  }
  /* --- wheel interaction --- */
  bindWheel() {
    const h = this.el.hitWheel, host = this.host;
    let raw = 0, last = 0, id = null;
    const ang = e => { const p = this.svgPoint(e); return Math.atan2(p.x - 205, -(p.y - 380)) * 180 / Math.PI; };
    h.addEventListener('pointerdown', e => {
      this.userTouched();
      id = e.pointerId; h.setPointerCapture(id); this.dragging = true; host.classList.add('dragging');
      raw = detentAngle(this.s.detent); last = ang(e); h.focus({ preventScroll: true });
    });
    h.addEventListener('pointermove', e => {
      if (!this.dragging || e.pointerId !== id) return;
      const a = ang(e); let d = a - last; if (d > 180) d -= 360; if (d < -180) d += 360;
      last = a; raw = clamp(raw + d, -135, 135);
      const n = clamp(Math.round((raw + 135) / STEP) + 1, 1, DETENTS);
      this.setDetent(n);
      const well = detentAngle(this.s.detent);
      this.el.wheel.style.transform = `rotate(${well + (raw - well) * .4}deg)`; // the detent holds the wheel back
    });
    const end = e => {
      if (!this.dragging || (e && e.pointerId !== id)) return;
      this.dragging = false; host.classList.remove('dragging');
      this.el.wheel.style.transform = `rotate(${detentAngle(this.s.detent)}deg)`;
    };
    h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end); h.addEventListener('lostpointercapture', end);
    h.addEventListener('keydown', e => {
      const k = e.key, m = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 4, PageDown: -4 };
      if (k in m) { this.userTouched(); this.setDetent(this.s.detent + m[k]); e.preventDefault(); }
      else if (k === 'Home') { this.setDetent(1); e.preventDefault(); }
      else if (k === 'End') { this.setDetent(DETENTS); e.preventDefault(); }
    });
    let acc = 0;
    h.addEventListener('wheel', e => { // only while focused, so page scrolling is never hijacked
      if (document.activeElement !== h) return;
      e.preventDefault(); acc += e.deltaY;
      if (Math.abs(acc) > 40) { this.setDetent(this.s.detent - Math.sign(acc)); acc = 0; }
    }, { passive: false });
  }
  /* --- toggle --- */
  bindToggle() {
    const h = this.el.hitToggle; let id = null, drag = false;
    const pick = e => {
      const p = this.svgPoint(e); const i = Math.round((p.x - 455) / 110);
      this.setPattern(clamp(i, 0, 2));
    };
    h.addEventListener('pointerdown', e => { this.userTouched(); id = e.pointerId; drag = true; h.setPointerCapture(id); h.focus({ preventScroll: true }); pick(e); });
    h.addEventListener('pointermove', e => { if (drag && e.pointerId === id) pick(e); });
    const end = () => { drag = false; };
    h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
    h.addEventListener('keydown', e => {
      const m = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 };
      if (e.key in m) { this.userTouched(); this.setPattern(this.s.pattern + m[e.key]); e.preventDefault(); }
      else if (e.key === 'Home') { this.setPattern(0); e.preventDefault(); }
      else if (e.key === 'End') { this.setPattern(2); e.preventDefault(); }
    });
  }
  /* --- record --- */
  bindRec() {
    const h = this.el.hitRec;
    h.addEventListener('click', () => { this.userTouched(); this.setRec(!this.s.rec); });
    h.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); this.userTouched(); this.setRec(!this.s.rec); } });
  }
  userTouched() { this.touched = true; this.timers.forEach(clearTimeout); this.timers = []; }
  /* the wheel winds up through its detents once, slowing as it arrives */
  intro(from, to) {
    if (reduced()) { this.setDetent(to, true); return; }
    this.setDetent(from, true);
    const n = to - from;
    for (let k = 1; k <= n; k++) {
      const t = 520 + 900 * (1 - Math.pow(1 - k / n, 1.9));
      this.timers.push(setTimeout(() => { if (!this.touched) this.setDetent(from + k, true); }, t));
    }
  }
}

const devices = [];
function initDevices() {
  const hero = new Device($('#hero-device'), { detent: 12, pattern: 0 });
  hero.setDetent(1, true);
  hero.intro(1, 12);
  const live = $('#hero-live');
  const paint = () => { const s = hero.s; live.textContent = `Detent ${s.detent} / 24 · +${gainDb(s.detent)} dB · ${PATTERNS[s.pattern].name} · ${s.rec ? 'Recording' : 'Standby'}`; };
  hero.on(paint); paint();

  const ex = new Device($('#explorer-device'), { detent: 12, pattern: 0 });
  devices.push(hero, ex);
  initPolar(ex);
  initFeedback();

  // e-ink panels refresh a few times a second, in steps; slower for reduced motion
  let last = 0;
  setInterval(() => {
    const now = performance.now();
    devices.forEach(d => { if (d.visible || d.s.rec) d.tick(now); });
    last = now;
  }, 200);
  mqReduce.addEventListener && mqReduce.addEventListener('change', () => {});
}

/* ---------- polar plot ---------- */
function initPolar(dev) {
  const R = 130, svg = $('#polar');
  const grid = $('#polar-grid');
  let g = '';
  [.25, .5, .75, 1].forEach(r => g += `<circle class="ring" r="${R * r}"/>`);
  for (let a = 0; a < 360; a += 30) g += `<line class="spoke" x1="0" y1="0" x2="${(R * Math.sin(rad(a))).toFixed(1)}" y2="${(-R * Math.cos(rad(a))).toFixed(1)}"/>`;
  g += `<circle class="orbit" r="178"/>`;
  [['FRONT 0°', 0, -153], ['90°', 153, 4], ['REAR 180°', 0, 163], ['270°', -153, 4]].forEach(([t, x, y]) => g += `<text class="plabel" x="${x}" y="${y}">${t}</text>`);
  grid.innerHTML = g;

  const pl = $('#polar-l'), pr = $('#polar-r'), src = $('#polar-src');
  const par = { a: .5, offL: 0, offR: 0, ro: 0 };
  let anim = null;
  const draw = () => {
    pl.setAttribute('d', polarPath(t => par.a + (1 - par.a) * Math.cos(rad(t - par.offL)), R));
    pr.setAttribute('d', polarPath(t => par.a + (1 - par.a) * Math.cos(rad(t - par.offR)), R));
    pr.style.opacity = par.ro;
  };
  const goto = pi => {
    const to = PATTERNS[pi], from = { ...par };
    cancelAnimationFrame(anim);
    if (reduced()) { Object.assign(par, to); draw(); return; }
    const t0 = performance.now(), D = 340;
    const step = now => {
      const t = easeOut(clamp((now - t0) / D, 0, 1));
      ['a', 'offL', 'offR', 'ro'].forEach(k => par[k] = lerp(from[k], to[k], t));
      draw();
      if (t < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  };
  draw();

  const placeSrc = a => { const r = 178; src.setAttribute('transform', `translate(${(r * Math.sin(rad(a))).toFixed(1)} ${(-r * Math.cos(rad(a))).toFixed(1)})`); };
  placeSrc(0);
  const words = a => a < 20 || a > 340 ? 'directly in front' : Math.abs(a - 180) < 20 ? 'directly behind' : a < 180 ? 'to the right' : 'to the left';

  const segBtns = $$('[data-pattern]');
  segBtns.forEach(b => b.addEventListener('click', () => dev.setPattern(+b.dataset.pattern)));

  let shownPattern = 0;
  const readout = () => {
    const s = dev.s, a = Math.round(s.source);
    if (s.pattern !== shownPattern) {
      shownPattern = s.pattern; goto(s.pattern);
      $('#pattern-title').textContent = PATTERNS[s.pattern].name;
      $('#pattern-text').textContent = PATTERNS[s.pattern].text;
      segBtns.forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.pattern === s.pattern)));
    }
    const sn = sensitivity(s.pattern, s.source);
    $('#ro-angle').textContent = a + '°';
    $('#ro-pickup').textContent = PATTERNS[s.pattern].ro ? `L ${fmtDb(db(sn.l))} · R ${fmtDb(db(sn.r))}` : fmtDb(db(sn.mix));
    $('#ro-gain').textContent = '+' + gainDb(s.detent) + ' dB';
    const lv = s.level;
    $('#ro-level').textContent = lv <= -89 ? 'silence' : (lv >= 0 ? 'at full scale' : '−' + Math.abs(lv).toFixed(0) + ' dBFS');
    src.setAttribute('aria-valuenow', a);
    src.setAttribute('aria-valuetext', `${a} degrees, ${words(a)}`);
  };
  dev.on(readout); readout();

  let dragging = false, pid = null;
  const angAt = e => {
    const r = svg.getBoundingClientRect(), k = 420 / r.width;
    const x = (e.clientX - r.left) * k - 210, y = (e.clientY - r.top) * k - 210;
    return (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360;
  };
  const move = e => { const a = angAt(e); placeSrc(a); dev.setSource(a); };
  svg.addEventListener('pointerdown', e => { dragging = true; pid = e.pointerId; svg.setPointerCapture(pid); src.focus({ preventScroll: true }); move(e); });
  svg.addEventListener('pointermove', e => { if (dragging && e.pointerId === pid) move(e); });
  const end = () => { dragging = false; };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  src.addEventListener('keydown', e => {
    const m = { ArrowRight: 15, ArrowUp: 15, ArrowLeft: -15, ArrowDown: -15 };
    if (e.key in m) { const a = (Math.round(dev.s.source / 15) * 15 + m[e.key] + 360) % 360; placeSrc(a); dev.setSource(a); e.preventDefault(); }
  });
}

function initFeedback() {
  const b = $('#feedback'), t = $('#feedback-state');
  b.addEventListener('click', () => {
    feedbackOn = !feedbackOn;
    b.setAttribute('aria-pressed', String(feedbackOn)); t.textContent = feedbackOn ? 'on' : 'off';
    if (feedbackOn) thunk(2300, .014, .2, 3);
  });
}

/* ---------- 32-bit float traces ---------- */
function initFloat() {
  const N = 520, W = 600, H = 280, CY = 140, HALF = 128;
  const rnd = mulberry32(11);
  const whisper = new Float32Array(N), slam = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = i / N;
    const wEnv = Math.sin(Math.PI * clamp((x - .03) / .2, 0, 1)) * (.7 + .3 * Math.sin(x * 40));
    whisper[i] = .13 * wEnv * (Math.sin(2 * Math.PI * x * 21) * .7 + (rnd() * 2 - 1) * .5);
    const t = x - .34;
    const env = t < 0 ? 0 : (t < .012 ? t / .012 : Math.exp(-(t - .012) * 9));
    slam[i] = env * (.62 * Math.sin(2 * Math.PI * x * 46) + .3 * Math.sin(2 * Math.PI * x * 113 + 1) + .3 * (rnd() * 2 - 1));
  }
  const pk = slam.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  for (let i = 0; i < N; i++) slam[i] /= pk;

  const slider = $('#slam'), out = $('#slam-out'), btn = $('#post');
  const fixedSvg = $('#trace-fixed'), floatSvg = $('#trace-float');
  const fixedNote = $('#fixed-note'), floatNote = $('#float-note');
  let post = 0, postTarget = 0, anim = null;

  const pathOf = (arr, range, filter) => {
    let d = '', pen = false;
    for (let i = 0; i < N; i++) {
      if (filter && !filter(i)) { pen = false; continue; }
      const x = i / (N - 1) * W, y = CY - arr[i] / range * HALF;
      d += (pen ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1); pen = true;
    }
    return d;
  };
  const frame = (range, label) => {
    const yc = 1 / range * HALF;
    return `<line class="zero" x1="0" y1="${CY}" x2="${W}" y2="${CY}"/>
      <line class="ceil" x1="0" y1="${CY - yc}" x2="${W}" y2="${CY - yc}"/><line class="ceil" x1="0" y1="${CY + yc}" x2="${W}" y2="${CY + yc}"/>
      <text class="tr-label" x="6" y="${Math.max(12, CY - yc - 6)}">${label}</text>`;
  };

  const render = () => {
    const peakDb = +slider.value, amp = Math.pow(10, peakDb / 20);
    const over = peakDb > 0;
    const scale = over ? lerp(1, 1 / amp, post) : 1;
    const range = Math.max(1.25, amp * 1.12);
    const raw = new Float32Array(N), fx = new Float32Array(N);
    let clipped = 0;
    for (let i = 0; i < N; i++) {
      const v = whisper[i] + slam[i] * amp;
      raw[i] = v * scale;
      fx[i] = clamp(v, -1, 1) * scale;
      if (Math.abs(v) >= 1) clipped++;
    }
    const isClip = i => Math.abs(whisper[i] + slam[i] * amp) >= 1;
    out.textContent = peakDb > 0 ? `${fmtSigned(peakDb)} dB over the ceiling` : peakDb === 0 ? 'right at the ceiling' : `${Math.abs(peakDb).toFixed(1)} dB under the ceiling`;
    out.textContent = out.textContent.replace('+', '+');

    fixedSvg.innerHTML = frame(range, 'FIXED-POINT CEILING · 0 dBFS') +
      (over ? `<path class="tr-ghost" d="${pathOf(raw, range)}"/>` : '') +
      `<path class="tr-main" d="${pathOf(fx, range)}"/>` +
      (clipped ? `<path class="tr-clip" d="${pathOf(fx, range, isClip)}"/>` : '');
    floatSvg.innerHTML = frame(range, '0 dBFS · NOT A LIMIT HERE') +
      `<path class="tr-main" d="${pathOf(raw, range)}"/>` +
      (over ? `<path class="tr-over" d="${pathOf(raw, range, i => Math.abs(raw[i]) > 1.0005 / (scale || 1) * scale)}"/>` : '');

    if (over) {
      fixedNote.textContent = `${clipped} samples flattened at the ceiling. The dashed line is what the room sounded like.`;
      floatNote.textContent = `Peak is ${fmtSigned(peakDb)} dB over the ceiling and fully intact` + (post > .5 ? ', now pulled down to fit.' : '.');
    } else {
      fixedNote.textContent = 'Fits under the ceiling. Nothing lost.';
      floatNote.textContent = 'Fits under the ceiling. Both files agree.';
    }
    btn.disabled = !over;
    btn.style.opacity = over ? 1 : .45;
    btn.textContent = post > .5 && over ? 'Undo the pull-down' : (over ? 'Pull the peak down in the edit' : 'Nothing to pull down');
    btn.setAttribute('aria-pressed', String(postTarget === 1));
  };
  slider.addEventListener('input', render);
  btn.addEventListener('click', () => {
    postTarget = postTarget ? 0 : 1;
    cancelAnimationFrame(anim);
    if (reduced()) { post = postTarget; render(); return; }
    const from = post, t0 = performance.now(), D = 520;
    const step = now => { const t = easeOut(clamp((now - t0) / D, 0, 1)); post = lerp(from, postTarget, t); render(); if (t < 1) anim = requestAnimationFrame(step); };
    anim = requestAnimationFrame(step);
  });
  render();
}

/* ---------- reservation ---------- */
function initReserve() {
  const TOTAL = 500, grid = $('#unit-grid'), rnd = mulberry32(490);
  const held = new Set();
  while (held.size < 87) held.add(1 + Math.floor(rnd() * TOTAL));
  held.delete(137);
  let sel = 137, confirmed = false;
  grid.innerHTML = Array.from({ length: TOTAL }, (_, i) => `<button type="button" class="unit${held.has(i + 1) ? ' held' : ''}" data-n="${i + 1}" tabindex="-1" title="No. ${pad4(i + 1)}"></button>`).join('');
  const cells = $$('.unit', grid);
  const input = $('#num-input'), msg = $('#num-msg'), btn = $('#hold-btn'), num = $('#plate-num'), count = $('#held-count');
  const form = $('#hold-form'), conf = $('#confirm'), email = $('#email');

  const nearestFree = (n, dir) => {
    for (let k = 0; k < TOTAL; k++) { const c = ((n - 1 + dir * k) % TOTAL + TOTAL) % TOTAL + 1; if (!held.has(c)) return c; }
    return n;
  };
  const paint = (flip) => {
    cells.forEach((c, i) => c.classList.toggle('sel', i + 1 === sel));
    input.value = sel; num.textContent = pad4(sel);
    btn.textContent = `Hold No. ${pad4(sel)} · $490`;
    count.textContent = held.size;
    if (flip && !reduced()) { num.classList.remove('flip'); void num.getBoundingClientRect(); num.classList.add('flip'); }
  };
  const choose = (n, note) => {
    n = clamp(Math.round(n) || 1, 1, TOTAL);
    let m = '';
    if (held.has(n)) { const f = nearestFree(n, 1); m = `No. ${pad4(n)} is already held. Nearest free: ${pad4(f)}.`; n = f; }
    sel = n; msg.textContent = note || m; paint(true);
  };
  grid.addEventListener('click', e => { const b = e.target.closest('.unit'); if (b && !confirmed) choose(+b.dataset.n); });
  $('#num-up').addEventListener('click', () => { if (!confirmed) { let n = sel + 1; if (n > TOTAL) n = 1; choose(n); } });
  $('#num-down').addEventListener('click', () => { if (!confirmed) { let n = sel - 1; if (n < 1) n = TOTAL; choose(n); } });
  $('#num-free').addEventListener('click', () => { if (!confirmed) choose(nearestFree(sel + 1, 1), `Next free: No. ${pad4(nearestFree(sel + 1, 1))}.`); });
  input.addEventListener('change', () => { if (!confirmed) choose(+input.value); });
  email.addEventListener('blur', () => email.classList.add('touched'));
  form.addEventListener('submit', e => {
    e.preventDefault();
    email.classList.add('touched');
    if (!email.checkValidity()) { msg.textContent = 'Add an email address so we can reach you about No. ' + pad4(sel) + '.'; email.focus(); return; }
    held.add(sel); cells[sel - 1].classList.add('held'); cells[sel - 1].classList.remove('sel'); confirmed = true;
    $('#confirm-num').textContent = pad4(sel); $('#confirm-mail').textContent = email.value;
    count.textContent = held.size; msg.textContent = '';
    form.hidden = true; conf.hidden = false; conf.classList.add('pop');
  });
  $('#confirm-reset').addEventListener('click', () => {
    held.delete(sel); cells[sel - 1].classList.remove('held'); confirmed = false;
    conf.hidden = true; form.hidden = false; conf.classList.remove('pop'); paint(true);
    cells[sel - 1].classList.add('sel');
  });
  choose(137);
  msg.textContent = '';
}

/* ---------- page chrome ---------- */
function initChrome() {
  const nav = $('#nav');
  const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 8);
  onScroll(); window.addEventListener('scroll', onScroll, { passive: true });

  const items = $$('.reveal');
  const show = el => el.classList.add('in');
  if (!('IntersectionObserver' in window)) { items.forEach(show); return; }
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { show(e.target); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px', threshold: 0 });
  items.forEach(el => { const r = el.getBoundingClientRect(); if (r.top < innerHeight) show(el); else io.observe(el); });
  // anything above the viewport (deep link, fast scroll, tall capture) is simply shown
  const sweep = () => items.forEach(el => { if (!el.classList.contains('in') && el.getBoundingClientRect().top < innerHeight * .96) show(el); });
  window.addEventListener('scroll', sweep, { passive: true }); window.addEventListener('resize', sweep);
}

initChrome();
initDevices();
initFloat();
initReserve();
})();
