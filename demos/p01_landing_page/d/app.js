/* Taktil R-01 landing page — device explorer, polar plot, float scope, serial picker. No dependencies. */
(() => {
  'use strict';

  const reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pad2 = n => String(n).padStart(2, '0');
  const MINUS = '\u2212';
  const fmtDb = v => (v < 0.0005 ? 'null' : (v >= 0.9995 ? '0.0 dB' : MINUS + Math.abs(20 * Math.log10(v)).toFixed(1) + ' dB'));
  const easeOut = t => 1 - Math.pow(1 - t, 3);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------- tiny tween ---------- */
  function animate(dur, step, done) {
    if (reduceMQ.matches || dur <= 0) { step(1); if (done) done(); return { cancel() {} }; }
    let raf, dead = false;
    const t0 = performance.now();
    const f = now => {
      if (dead) return;
      const t = clamp((now - t0) / dur, 0, 1);
      step(easeOut(t));
      if (t < 1) raf = requestAnimationFrame(f); else if (done) done();
    };
    raf = requestAnimationFrame(f);
    return { cancel() { dead = true; cancelAnimationFrame(raf); } };
  }

  /* ---------- detent click (opt-in, synthesized) ---------- */
  const sound = { on: false, ctx: null };
  function clickSound(heavy) {
    if (!sound.on) return;
    try {
      sound.ctx = sound.ctx || new (window.AudioContext || window.webkitAudioContext)();
      const ctx = sound.ctx;
      if (ctx.state === 'suspended') ctx.resume();
      const t = ctx.currentTime;
      const len = Math.floor(ctx.sampleRate * 0.014);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = heavy ? 1600 : 2600; bp.Q.value = 1.1;
      const g = ctx.createGain(); g.gain.value = heavy ? 0.5 : 0.35;
      src.connect(bp).connect(g).connect(ctx.destination); src.start(t);
      const o = ctx.createOscillator(); o.frequency.value = heavy ? 110 : 150;
      const og = ctx.createGain(); og.gain.setValueAtTime(0.16, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      o.connect(og).connect(ctx.destination); o.start(t); o.stop(t + 0.06);
    } catch (e) { /* audio is optional */ }
  }

  /* =========================================================
     DEVICE
     ========================================================= */
  const STEP = 270 / 23;
  const angleOf = i => -135 + i * STEP;
  const PATTERNS = ['Cardioid', 'Stereo XY', 'Omni'];
  const PAT_SHORT = ['CARD', 'XY', 'OMNI'];
  const STOPS = [-140, 0, 140];

  function grille(k, cx, cy) {
    let s = `<circle cx="${cx}" cy="${cy}" r="46" fill="url(#${k}-recess)"/><circle cx="${cx}" cy="${cy}" r="46" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>`;
    const sp = 9, rh = sp * 0.866;
    for (let row = -5; row <= 5; row++) {
      for (let c = -5; c <= 5; c++) {
        const x = c * sp + (Math.abs(row) % 2 ? sp / 2 : 0), y = row * rh;
        if (x * x + y * y <= 35 * 35) s += `<circle cx="${cx + x}" cy="${cy + y}" r="2.5" fill="#050504"/>`;
      }
    }
    return s;
  }

  function markup(k, interactive) {
    // ticks + labels around the wheel
    let ticks = '';
    for (let i = 0; i < 24; i++) {
      const a = angleOf(i) * Math.PI / 180, long = (i === 0 || i === 11 || i === 23);
      const r1 = long ? 130 : 136, r2 = 146;
      ticks += `<line x1="${(r1 * Math.sin(a)).toFixed(1)}" y1="${(-r1 * Math.cos(a)).toFixed(1)}" x2="${(r2 * Math.sin(a)).toFixed(1)}" y2="${(-r2 * Math.cos(a)).toFixed(1)}" stroke="#D8D5CB" stroke-width="${long ? 3.2 : 2.2}" stroke-linecap="round"/>`;
    }
    const lab = (i, t) => {
      const a = angleOf(i) * Math.PI / 180, r = 172;
      return `<text x="${(r * Math.sin(a)).toFixed(1)}" y="${(-r * Math.cos(a) + 6).toFixed(1)}" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="19" fill="#4A483F">${t}</text>`;
    };
    let knurl = '';
    for (let i = 0; i < 96; i++) {
      const a = i * 3.75 * Math.PI / 180;
      knurl += `<line x1="${(110 * Math.sin(a)).toFixed(1)}" y1="${(-110 * Math.cos(a)).toFixed(1)}" x2="${(124 * Math.sin(a)).toFixed(1)}" y2="${(-124 * Math.cos(a)).toFixed(1)}"/>`;
    }
    let cells = '';
    for (let i = 0; i < 32; i++) cells += `<rect class="cell" x="${(70 + i * 13.8).toFixed(1)}" y="280" width="10.4" height="18" rx="1"/>`;

    const hitWheel = interactive
      ? `<circle data-hit="wheel" r="156" fill="transparent" tabindex="0" role="slider" aria-label="Gain wheel, 24 detents" aria-valuemin="1" aria-valuemax="24" aria-valuenow="8" aria-valuetext="Detent 8 of 24"/><circle class="wheel-ring" r="162" pointer-events="none"/>`
      : '';
    const hitToggle = interactive
      ? STOPS.map((x, i) => `<rect data-hit="pat" data-i="${i}" x="${x - 68}" y="-46" width="136" height="92" fill="transparent" style="cursor:pointer"/>`).join('')
      : '';
    const hitRec = interactive
      ? `<circle data-hit="rec" r="52" fill="transparent" tabindex="0" role="button" aria-pressed="false" aria-label="Record switch" style="cursor:pointer"/><circle class="wheel-ring" r="56" pointer-events="none"/>`
      : '';

    return `
<defs>
  <linearGradient id="${k}-al" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#E4E5E5"/><stop offset=".45" stop-color="#C9CBCC"/><stop offset="1" stop-color="#B3B5B7"/>
  </linearGradient>
  <linearGradient id="${k}-recess" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#1F1E1A"/><stop offset="1" stop-color="#4A4943"/>
  </linearGradient>
  <radialGradient id="${k}-br" cx=".38" cy=".3" r=".9">
    <stop offset="0" stop-color="#EBCB86"/><stop offset=".5" stop-color="#B48A3C"/><stop offset="1" stop-color="#75561F"/>
  </radialGradient>
  <linearGradient id="${k}-shine" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".32"/>
  </linearGradient>
  <radialGradient id="${k}-red" cx=".4" cy=".3" r=".9">
    <stop offset="0" stop-color="#EE5A3C"/><stop offset=".6" stop-color="#C73217"/><stop offset="1" stop-color="#8F2310"/>
  </radialGradient>
  <linearGradient id="${k}-knobg" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#4A4A47"/><stop offset="1" stop-color="#1B1B19"/>
  </linearGradient>
  <filter id="${k}-blast" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="4" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .9 -.25"/>
  </filter>
  <clipPath id="${k}-clip"><rect width="580" height="920" rx="46"/></clipPath>
</defs>
<g transform="translate(30 40)">
  <rect width="580" height="920" rx="46" fill="url(#${k}-al)"/>
  <g clip-path="url(#${k}-clip)"><rect width="580" height="920" filter="url(#${k}-blast)" opacity=".16"/></g>
  <rect x="1.5" y="1.5" width="577" height="917" rx="44.5" fill="none" stroke="rgba(255,255,255,.7)" stroke-width="2"/>
  <rect x="0" y="0" width="580" height="920" rx="46" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="1.5"/>

  ${grille(k, 190, 82)}${grille(k, 390, 82)}
  <text x="290" y="176" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="20" letter-spacing="7" fill="rgba(255,255,255,.7)" transform="translate(0 1)">TAKTIL  R-01</text>
  <text x="290" y="176" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="20" letter-spacing="7" fill="#55534B">TAKTIL  R-01</text>

  <!-- e-ink strip -->
  <rect x="50" y="195" width="480" height="120" rx="10" fill="url(#${k}-recess)"/>
  <g class="eink" id="${k}-eink">
    <rect class="ink-bg" x="58" y="203" width="464" height="104" rx="5"/>
    <text id="${k}-st" x="74" y="242" font-size="24" font-weight="700">STBY</text>
    <text id="${k}-tc" x="506" y="244" font-size="36" text-anchor="end" font-weight="500">00:00:00</text>
    <text id="${k}-gn" x="74" y="271" font-size="19">GAIN 08/24</text>
    <text id="${k}-pt" x="290" y="271" font-size="19" text-anchor="middle">CARD</text>
    <text id="${k}-pk" x="506" y="271" font-size="19" text-anchor="end">PK ${MINUS}60</text>
    ${cells}
  </g>

  <!-- gain wheel -->
  <g transform="translate(290 520)">
    <circle r="154" fill="url(#${k}-recess)"/>
    <circle r="154" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1.5" transform="translate(0 1.5)"/>
    ${ticks}
    ${lab(0, '1')}${lab(11, '12')}${lab(23, '24')}
    <g id="${k}-wheel">
      <circle r="124" fill="url(#${k}-br)"/>
      <g stroke="rgba(60,40,8,.55)" stroke-width="1.3">${knurl}</g>
      <circle r="104" fill="none" stroke="rgba(60,40,8,.35)" stroke-width="1.5"/>
      <circle r="62" fill="none" stroke="rgba(60,40,8,.3)" stroke-width="1.5"/>
      <circle r="28" fill="rgba(60,40,8,.22)" stroke="rgba(60,40,8,.5)" stroke-width="1.5"/>
      <line x1="0" y1="-98" x2="0" y2="-70" stroke="#2B1D05" stroke-width="7" stroke-linecap="round"/>
    </g>
    <circle r="124" fill="url(#${k}-shine)" pointer-events="none"/>
    <circle r="124" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5" pointer-events="none"/>
    ${hitWheel}
  </g>

  <!-- pattern toggle -->
  <g transform="translate(290 740)" aria-hidden="true">
    <rect x="-188" y="-26" width="376" height="52" rx="26" fill="url(#${k}-recess)"/>
    <rect x="-188" y="-26" width="376" height="52" rx="26" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1.5" transform="translate(0 1.5)"/>
    ${STOPS.map(x => `<circle cx="${x}" cy="0" r="4" fill="#77766D"/>`).join('')}
    <g class="knob" id="${k}-knob" style="transform:translateX(${STOPS[0]}px)">
      <rect x="-42" y="-32" width="84" height="64" rx="14" fill="url(#${k}-knobg)" stroke="rgba(0,0,0,.6)"/>
      <rect x="-41" y="-31" width="82" height="62" rx="13" fill="none" stroke="rgba(255,255,255,.18)"/>
      <g stroke="rgba(255,255,255,.28)" stroke-width="2" stroke-linecap="round"><line x1="-14" y1="-14" x2="-14" y2="14"/><line x1="0" y1="-14" x2="0" y2="14"/><line x1="14" y1="-14" x2="14" y2="14"/></g>
    </g>
    ${STOPS.map((x, i) => `<text class="tlabel" id="${k}-tl${i}" x="${x}" y="64" text-anchor="middle">${['CARDIOID', 'STEREO XY', 'OMNI'][i]}</text>`).join('')}
    ${hitToggle}
  </g>

  <!-- record switch -->
  <g transform="translate(290 866)">
    <circle r="46" fill="url(#${k}-recess)"/>
    <circle r="46" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1.5" transform="translate(0 1.5)"/>
    <g class="recbtn" id="${k}-rec">
      <circle r="31" cy="3" fill="#5B1708"/>
      <circle r="31" fill="url(#${k}-red)"/>
      <circle r="31" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="1.5"/>
    </g>
    <text x="62" y="7" font-family="ui-monospace,Menlo,monospace" font-size="19" letter-spacing="3" fill="#4A483F">REC</text>
    ${hitRec}
  </g>
</g>`;
  }

  function createDevice(svg, key, opts) {
    const interactive = !!opts.interactive;
    svg.innerHTML = markup(key, interactive);
    const g = id => svg.querySelector('#' + key + '-' + id);
    const el = { wheel: g('wheel'), knob: g('knob'), rec: g('rec'), eink: g('eink'), st: g('st'), tc: g('tc'), gn: g('gn'), pt: g('pt'), pk: g('pk') };
    const cells = $$('.cell', svg);
    const hitWheel = $('[data-hit="wheel"]', svg), hitRec = $('[data-hit="rec"]', svg);
    const listeners = {};
    const emit = (n, v) => (listeners[n] || []).forEach(f => f(v));
    const state = { gain: 7, pattern: 0, rec: false, recStart: 0, secs: 0, shownAngle: angleOf(7) };
    let tween = null, flashT = null;

    const setAngle = a => { state.shownAngle = a; el.wheel.setAttribute('transform', `rotate(${a.toFixed(2)})`); };

    function paintText() {
      el.gn.textContent = `GAIN ${pad2(state.gain + 1)}/24`;
      el.pt.textContent = PAT_SHORT[state.pattern];
      el.st.textContent = state.rec ? '\u25CF REC' : 'STBY';
      if (hitWheel) {
        hitWheel.setAttribute('aria-valuenow', state.gain + 1);
        hitWheel.setAttribute('aria-valuetext', `Detent ${state.gain + 1} of 24`);
      }
    }

    function setGain(i, o = {}) {
      i = clamp(Math.round(i), 0, 23);
      const changed = i !== state.gain;
      state.gain = i;
      paintText();
      if (!o.keepAngle) {
        if (tween) tween.cancel();
        const from = state.shownAngle, to = angleOf(i);
        if (o.animate === false || reduceMQ.matches || from === to) setAngle(to);
        else tween = animate(o.dur || 110, t => setAngle(from + (to - from) * t));
      }
      if (changed) { if (o.sound !== false) clickSound(false); emit('gain', i); }
    }

    function flash() {
      if (reduceMQ.matches) return;
      el.eink.classList.add('flash');
      clearTimeout(flashT);
      flashT = setTimeout(() => el.eink.classList.remove('flash'), 140);
    }

    function setPattern(p, o = {}) {
      p = clamp(p, 0, 2);
      const changed = p !== state.pattern;
      state.pattern = p;
      el.knob.style.transform = `translateX(${STOPS[p]}px)`;
      [0, 1, 2].forEach(i => g('tl' + i).classList.toggle('active', i === p));
      paintText();
      if (changed) { flash(); if (o.sound !== false) clickSound(true); emit('pattern', p); }
    }

    function setRec(on) {
      if (on === state.rec) return;
      state.rec = on;
      el.rec.classList.toggle('on', on);
      if (hitRec) hitRec.setAttribute('aria-pressed', String(on));
      if (on) { state.recStart = performance.now(); state.secs = 0; }
      paintText(); renderTime(); flash(); clickSound(true);
      emit('rec', on);
    }

    function renderTime() {
      const s = state.secs;
      el.tc.textContent = `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}`;
    }

    /* ---- level simulation: stepped, like an e-ink refresh ---- */
    let level = 0.3, trans = 0, peakCell = 0, peakAge = 0, tickN = 0, litNow = -1;
    function tick() {
      tickN++;
      const gainF = state.gain / 23;
      const base = 0.2 + gainF * 0.34 + (state.pattern === 2 ? 0.05 : 0);
      if (Math.random() < 0.07) trans = 0.18 + Math.random() * 0.22;
      trans *= 0.55;
      const target = base + 0.05 * Math.sin(tickN * 0.7) + (Math.random() - 0.5) * 0.07 + trans;
      level += (target - level) * 0.6;
      const lit = clamp(Math.round(level * 32), 1, 32);
      if (lit >= peakCell) { peakCell = lit; peakAge = 0; } else if (++peakAge > 6) peakCell = Math.max(lit, peakCell - 1);
      if (lit !== litNow || peakCell !== el.lastPeak) {
        litNow = lit; el.lastPeak = peakCell;
        for (let i = 0; i < 32; i++) cells[i].classList.toggle('on', i < lit || i === peakCell - 1);
        const db = Math.round(-60 + (peakCell / 32) * 60);
        el.pk.textContent = `PK ${db === 0 ? '0' : MINUS + Math.abs(db)}`;
      }
      if (state.rec) {
        const s = Math.floor((performance.now() - state.recStart) / 1000);
        if (s !== state.secs) { state.secs = s; renderTime(); }
      }
    }
    let timer = null;
    const run = on => {
      clearInterval(timer); timer = null;
      if (on && !document.hidden) timer = setInterval(tick, reduceMQ.matches ? 1000 : 400);
    };
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(es => run(es[0].isIntersecting)).observe(svg);
    } else run(true);
    document.addEventListener('visibilitychange', () => { if (document.hidden) run(false); });

    /* ---- interaction ---- */
    if (interactive) {
      const svgPt = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(svg.getScreenCTM()); };
      const centre = () => svgPt(320, 560);
      const angAt = (e, c) => Math.atan2(e.clientX - c.x, -(e.clientY - c.y)) * 180 / Math.PI;
      let drag = null;

      hitWheel.addEventListener('pointerdown', e => {
        e.preventDefault();
        hitWheel.setPointerCapture(e.pointerId);
        hitWheel.classList.add('grabbing');
        if (tween) tween.cancel();
        drag = { c: centre(), raw: angleOf(state.gain) };
        drag.a0 = angAt(e, drag.c);
        emit('touch');
      });
      hitWheel.addEventListener('pointermove', e => {
        if (!drag) return;
        const a = angAt(e, drag.c);
        let d = a - drag.a0; if (d > 180) d -= 360; if (d < -180) d += 360;
        drag.a0 = a;
        drag.raw = clamp(drag.raw + d, -135 - 6, 135 + 6);
        const idx = clamp(Math.round((drag.raw + 135) / STEP), 0, 23);
        setGain(idx, { keepAngle: true });
        // the wheel resists: it only follows part of the way between detents
        setAngle(angleOf(idx) + (drag.raw - angleOf(idx)) * 0.35);
      });
      const end = () => {
        if (!drag) return;
        drag = null; hitWheel.classList.remove('grabbing');
        const from = state.shownAngle, to = angleOf(state.gain);
        if (tween) tween.cancel();
        tween = animate(130, t => setAngle(from + (to - from) * t));
      };
      hitWheel.addEventListener('pointerup', end);
      hitWheel.addEventListener('pointercancel', end);
      hitWheel.addEventListener('keydown', e => {
        const k = e.key; let n = null;
        if (k === 'ArrowUp' || k === 'ArrowRight') n = state.gain + 1;
        else if (k === 'ArrowDown' || k === 'ArrowLeft') n = state.gain - 1;
        else if (k === 'PageUp') n = state.gain + 4;
        else if (k === 'PageDown') n = state.gain - 4;
        else if (k === 'Home') n = 0; else if (k === 'End') n = 23;
        if (n !== null) { e.preventDefault(); setGain(n); emit('touch'); }
      });

      $$('[data-hit="pat"]', svg).forEach(r => r.addEventListener('click', () => { setPattern(+r.dataset.i); emit('touch'); }));

      hitRec.addEventListener('click', () => { setRec(!state.rec); emit('touch'); });
      hitRec.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setRec(!state.rec); } });
    }

    setAngle(angleOf(state.gain));
    setPattern(0, { sound: false });
    paintText();
    tick();

    return {
      state, setGain, setPattern, setRec,
      on(n, f) { (listeners[n] = listeners[n] || []).push(f); },
      intro() {
        // the wheel climbs through its detents once, then settles
        if (reduceMQ.matches) return;
        state.gain = 0; setAngle(angleOf(0)); paintText();
        let i = 0;
        const stepUp = () => {
          i++;
          setGain(i, { sound: false, dur: 80 + i * 12 });
          if (i < 7) setTimeout(stepUp, 90 + i * 22);
        };
        setTimeout(stepUp, 450);
      }
    };
  }

  /* =========================================================
     POLAR PLOT
     ========================================================= */
  function createPolar(svg, readout, nameEl) {
    const R = 140, N = 180, RING = 176;
    const fns = [
      [t => 0.5 + 0.5 * Math.cos(t), t => 0.5 + 0.5 * Math.cos(t)],
      [t => 0.5 + 0.5 * Math.cos(t + Math.PI / 4), t => 0.5 + 0.5 * Math.cos(t - Math.PI / 4)],
      [() => 1, () => 1]
    ];
    const S = '<g fill="none" stroke="rgba(239,236,228,.2)" stroke-width="1">';
    let grid = S;
    [0.25, 0.5, 0.75, 1].forEach(r => { grid += `<circle r="${R * r}"/>`; });
    for (let a = 0; a < 360; a += 30) {
      const rr = a % 90 === 0 ? RING - 6 : R;
      grid += `<line x1="0" y1="0" x2="${(rr * Math.sin(a * Math.PI / 180)).toFixed(1)}" y2="${(-rr * Math.cos(a * Math.PI / 180)).toFixed(1)}"/>`;
    }
    grid += '</g>';
    const ringLabels = [[1, '0 dB'], [0.5, MINUS + '6'], [0.25, MINUS + '12']].map(([r, t]) =>
      `<text x="5" y="${(-R * r - 4).toFixed(0)}" font-family="ui-monospace,Menlo,monospace" font-size="11" fill="rgba(239,236,228,.6)">${t}</text>`).join('');
    svg.innerHTML = `
      ${grid}
      <circle r="${RING}" fill="none" stroke="rgba(239,236,228,.28)" stroke-width="1" stroke-dasharray="2 5"/>
      <path id="pB" fill="rgba(180,138,60,.22)" stroke="#D2A650" stroke-width="2" stroke-linejoin="round" style="transition:opacity .3s"/>
      <path id="pA" fill="rgba(239,236,228,.14)" stroke="#EFECE4" stroke-width="2" stroke-linejoin="round"/>
      <g id="pLR" style="transition:opacity .3s" font-family="ui-monospace,Menlo,monospace" font-size="13" font-weight="700">
        <text x="-96" y="-98" fill="#EFECE4" text-anchor="middle">L</text><text x="96" y="-98" fill="#D2A650" text-anchor="middle">R</text>
      </g>
      ${ringLabels}
      <g transform="translate(0 0)"><rect x="-13" y="-21" width="26" height="42" rx="5" fill="#C9CBCC" stroke="#16150F" stroke-width="1.5"/><circle cx="-6" cy="-14" r="2.6" fill="#16150F"/><circle cx="6" cy="-14" r="2.6" fill="#16150F"/></g>
      <line id="pLine" x1="0" y1="0" stroke="rgba(239,236,228,.5)" stroke-dasharray="3 4"/>
      <circle id="dA" r="4.5" fill="#EFECE4"/><circle id="dB" r="4.5" fill="#D2A650"/>
      <g id="pSrc" tabindex="0" role="slider" aria-label="Sound source angle" aria-valuemin="0" aria-valuemax="359" style="cursor:grab">
        <circle r="19" fill="transparent"/>
        <circle r="10" fill="#D23A1E" stroke="#EFECE4" stroke-width="2"/>
        <path d="M-3 -2 a4 4 0 0 1 6 0 M-5 1 a7 7 0 0 1 10 0" stroke="#fff" stroke-width="1.3" fill="none" transform="translate(0 2)"/>
      </g>`;
    const pA = $('#pA', svg), pB = $('#pB', svg), pLR = $('#pLR', svg), src = $('#pSrc', svg);
    const dA = $('#dA', svg), dB = $('#dB', svg), line = $('#pLine', svg);
    let pat = 0, theta = 150;
    let cur = [new Float32Array(N).fill(0.5), new Float32Array(N).fill(0.5)];
    let tw = null;

    const dFrom = arr => {
      let d = '';
      for (let i = 0; i < N; i++) {
        const a = i * 2 * Math.PI / N, r = arr[i] * R;
        d += (i ? 'L' : 'M') + (r * Math.sin(a)).toFixed(1) + ' ' + (-r * Math.cos(a)).toFixed(1);
      }
      return d + 'Z';
    };
    const draw = () => { pA.setAttribute('d', dFrom(cur[0])); pB.setAttribute('d', dFrom(cur[1])); };

    function paintSource() {
      const a = theta * Math.PI / 180, sx = RING * Math.sin(a), sy = -RING * Math.cos(a);
      src.setAttribute('transform', `translate(${sx.toFixed(1)} ${sy.toFixed(1)})`);
      src.setAttribute('aria-valuenow', Math.round(theta));
      line.setAttribute('x2', sx.toFixed(1)); line.setAttribute('y2', sy.toFixed(1));
      const vA = fns[pat][0](a), vB = fns[pat][1](a);
      const put = (dot, v) => { dot.setAttribute('cx', (v * R * Math.sin(a)).toFixed(1)); dot.setAttribute('cy', (-v * R * Math.cos(a)).toFixed(1)); };
      put(dA, vA); put(dB, vB);
      dB.style.opacity = pat === 1 ? 1 : 0;
      const th = Math.round(theta) % 360;
      const zone = (th <= 35 || th >= 325) ? 'in front' : (th >= 145 && th <= 215) ? 'behind' : (th < 180 ? 'right side' : 'left side');
      readout.innerHTML = pat === 1
        ? `Source ${th}°, ${zone}<br>L ${fmtDb(vA)} · R ${fmtDb(vB)}`
        : `Source ${th}°, ${zone}<br>Sensitivity ${fmtDb(vA)}${vA < 0.0005 ? ' (rear null)' : ''}`;
    }

    function setPattern(p, instant) {
      pat = p;
      const tgt = [0, 1].map(j => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = fns[p][j](i * 2 * Math.PI / N); return a; });
      const from = [Float32Array.from(cur[0]), Float32Array.from(cur[1])];
      if (tw) tw.cancel();
      tw = animate(instant ? 0 : 420, t => {
        for (let j = 0; j < 2; j++) for (let i = 0; i < N; i++) cur[j][i] = from[j][i] + (tgt[j][i] - from[j][i]) * t;
        draw();
      });
      pB.style.opacity = p === 1 ? 1 : 0;
      pLR.style.opacity = p === 1 ? 1 : 0;
      nameEl.textContent = PATTERNS[p];
      paintSource();
    }

    const toAngle = e => {
      const p = svg.createSVGPoint(); p.x = 0; p.y = 0;
      const c = p.matrixTransform(svg.getScreenCTM());
      let a = Math.atan2(e.clientX - c.x, -(e.clientY - c.y)) * 180 / Math.PI;
      return (a + 360) % 360;
    };
    let dragging = false;
    svg.addEventListener('pointerdown', e => { dragging = true; svg.setPointerCapture(e.pointerId); theta = toAngle(e); paintSource(); });
    svg.addEventListener('pointermove', e => { if (dragging) { theta = toAngle(e); paintSource(); } });
    const up = () => { dragging = false; };
    svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    src.addEventListener('keydown', e => {
      const s = e.shiftKey ? 15 : 5;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') theta = (theta + s) % 360;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') theta = (theta - s + 360) % 360;
      else return;
      e.preventDefault(); paintSource();
    });

    setPattern(0, true);
    return { setPattern };
  }

  /* =========================================================
     CLIPPED-WAVEFORM FIGURE (tension section)
     ========================================================= */
  function drawClipWave() {
    const svg = $('#clipWave'); if (!svg) return;
    const n = 520, mid = 58, sc = 36;
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
    let d = '', red = '';
    let inClip = false;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const burst = t < 0.4 ? 0 : Math.exp(-(t - 0.4) * 7) * (1 - Math.exp(-(t - 0.4) * 90));
      const raw = (0.08 + 1.9 * burst) * (Math.sin(t * 2 * Math.PI * 38) + 0.4 * Math.sin(t * 2 * Math.PI * 97 + 1)) + rnd() * 0.05;
      const v = clamp(raw, -1, 1);
      const x = (t * 520).toFixed(1), y = (mid - v * sc).toFixed(1);
      d += (i ? 'L' : 'M') + x + ' ' + y;
      const c = Math.abs(raw) >= 1;
      if (c) red += (inClip ? 'L' : 'M') + x + ' ' + y; inClip = c;
    }
    svg.innerHTML = `
      <line x1="0" x2="520" y1="${mid - sc}" y2="${mid - sc}" stroke="rgba(22,21,15,.25)" stroke-dasharray="3 4"/>
      <line x1="0" x2="520" y1="${mid + sc}" y2="${mid + sc}" stroke="rgba(22,21,15,.25)" stroke-dasharray="3 4"/>
      <path class="wavepath" pathLength="1" d="${d}" fill="none" stroke="#16150F" stroke-width="1.2"/>
      <path d="${red}" fill="none" stroke="#D23A1E" stroke-width="2.4"/>
      <line x1="${0.62 * 520}" x2="${0.62 * 520}" y1="4" y2="108" stroke="#B22E12" stroke-dasharray="2 3"/>
      <text x="${0.62 * 520 + 6}" y="14" font-family="ui-monospace,Menlo,monospace" font-size="12" fill="#B22E12">banner</text>
      <text x="4" y="${mid - sc - 4}" font-family="ui-monospace,Menlo,monospace" font-size="12" fill="#4F4D45">full scale</text>`;
  }

  /* =========================================================
     32-BIT FLOAT SCOPES
     ========================================================= */
  function createScopes() {
    const fixed = $('#scopeFixed'), flt = $('#scopeFloat'), trim = $('#trim');
    if (!fixed || !flt || !trim) return;
    const n = 520, W = 800, H = 300, mid = 150, sc = 80;
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
    const raw = new Float32Array(n);
    let mx = 0;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const burst = t < 0.3 ? 0 : Math.exp(-(t - 0.3) * 6) * (1 - Math.exp(-(t - 0.3) * 70));
      const carrier = Math.sin(t * 2 * Math.PI * 30) + 0.4 * Math.sin(t * 2 * Math.PI * 73 + 1);
      raw[i] = (0.1 + 1.5 * burst) * carrier + rnd() * 0.05;
      mx = Math.max(mx, Math.abs(raw[i]));
    }
    const PEAK = 1.78; // 5 dB over full scale
    for (let i = 0; i < n; i++) raw[i] = raw[i] / mx * PEAK;

    const base = id => `
      <defs>
        <clipPath id="${id}-in"><rect x="0" y="${mid - sc}" width="${W}" height="${2 * sc}"/></clipPath>
        <clipPath id="${id}-out"><path d="M0 0H${W}V${mid - sc}H0Z M0 ${mid + sc}H${W}V${H}H0Z"/></clipPath>
      </defs>
      <rect x="0" y="0" width="${W}" height="${mid - sc}" fill="rgba(22,21,15,.07)"/>
      <rect x="0" y="${mid + sc}" width="${W}" height="${H - mid - sc}" fill="rgba(22,21,15,.07)"/>
      <line x1="0" x2="${W}" y1="${mid}" y2="${mid}" stroke="rgba(22,21,15,.15)"/>
      <line x1="0" x2="${W}" y1="${mid - sc}" y2="${mid - sc}" stroke="rgba(22,21,15,.45)" stroke-dasharray="4 4"/>
      <line x1="0" x2="${W}" y1="${mid + sc}" y2="${mid + sc}" stroke="rgba(22,21,15,.45)" stroke-dasharray="4 4"/>
      <text x="10" y="${mid - sc - 8}" font-family="ui-monospace,Menlo,monospace" font-size="20" fill="#4F4D45">0 dBFS</text>`;
    fixed.innerHTML = base('f') + '<path id="fixPath" fill="none" stroke="#16150F" stroke-width="1.4" stroke-linejoin="round"/><path id="fixRed" fill="none" stroke="#D23A1E" stroke-width="3" stroke-linecap="round"/>';
    flt.innerHTML = base('r') + '<path id="fltIn" clip-path="url(#r-in)" fill="none" stroke="#16150F" stroke-width="1.4" stroke-linejoin="round"/><path id="fltOut" clip-path="url(#r-out)" fill="none" stroke="#D23A1E" stroke-width="1.8" stroke-linejoin="round"/>';
    const fixPath = $('#fixPath'), fixRed = $('#fixRed'), fltIn = $('#fltIn'), fltOut = $('#fltOut');
    const out = $('#trimOut'), note = $('#floatNote'), fnote = $('#fixedNote');
    const X = i => (i / (n - 1) * W).toFixed(1), Y = v => (mid - clamp(v, -1.85, 1.85) * sc).toFixed(1);

    let render = function () {
      const db = +trim.value, g = Math.pow(10, -db / 20);
      out.textContent = (db === 0 ? '0.0' : MINUS + db.toFixed(1)) + ' dB';
      let d = '', dr = '', inClip = false, anyOver = false;
      for (let i = 0; i < n; i++) {
        const c = Math.abs(raw[i]) > 1;
        const vf = clamp(raw[i], -1, 1) * g;
        d += (i ? 'L' : 'M') + X(i) + ' ' + Y(vf);
        if (c) { dr += (inClip ? 'L' : 'M') + X(i) + ' ' + Y(vf); }
        inClip = c;
        if (Math.abs(raw[i] * g) > 1) anyOver = true;
      }
      fixPath.setAttribute('d', d); fixRed.setAttribute('d', dr);
      let f = ''; for (let i = 0; i < n; i++) f += (i ? 'L' : 'M') + X(i) + ' ' + Y(raw[i] * g);
      fltIn.setAttribute('d', f); fltOut.setAttribute('d', f);
      note.textContent = anyOver ? 'peaks above full scale, still intact' : 'every peak fits. nothing lost';
      fnote.textContent = 'flat tops stay flat';
      trim.setAttribute('aria-valuetext', out.textContent);
    };
    // label the first flattened peak
    let pk = 0; for (let i = 0; i < n; i++) if (Math.abs(raw[i]) > Math.abs(raw[pk])) pk = i;
    const ax = Math.min(+X(pk), W - 130);
    fixed.insertAdjacentHTML('beforeend', `<text x="${W - 12}" y="${H - 14}" text-anchor="end" font-family="ui-monospace,Menlo,monospace" font-size="20" fill="#B22E12">red = clipped, gone for good</text>`);
    flt.insertAdjacentHTML('beforeend', `<text id="fltLab" x="${W - 12}" y="${H - 14}" text-anchor="end" font-family="ui-monospace,Menlo,monospace" font-size="20" fill="#B22E12">red = above full scale, still in the file</text>`);
    const fltLab = $('#fltLab');
    const baseRender = render;
    render = function () { baseRender(); fltLab.style.opacity = (Math.pow(10, -trim.value / 20) * PEAK > 1) ? 1 : 0; };
    trim.addEventListener('input', () => render());
    render();

    // one gentle, interruptible demonstration when the scope first scrolls into view
    let touched = false, nudged = false;
    const stop = () => { touched = true; };
    ['pointerdown', 'keydown', 'input'].forEach(ev => trim.addEventListener(ev, stop));
    const nudge = () => {
      if (nudged || reduceMQ.matches) return;
      nudged = true;
      const go = (from, to, done) => animate(1100, t => { if (!touched) { trim.value = from + (to - from) * t; render(); } }, done);
      setTimeout(() => { if (!touched) go(0, 6, () => setTimeout(() => { if (!touched) go(6, 0); }, 500)); }, 600);
    };
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { nudge(); io.disconnect(); } }, { threshold: 0.6 });
      io.observe($('.scope-pair'));
    }
  }

  /* =========================================================
     ANATOMY DRAWING
     ========================================================= */
  function drawAnatomy() {
    const svg = $('#anatomySvg'); if (!svg) return;
    const s = 0.45, fx = 70, fy = 50;
    const X = x => fx + x * s, Y = y => fy + y * s;
    const mono = 'font-family="ui-monospace,Menlo,monospace"';
    const ink = '#16150F';
    const dim = (x1, y1, x2, y2, label, rot) => {
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      return `<g stroke="${ink}" stroke-width="1"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>
        <line x1="${x1}" y1="${y1}" x2="${x1 + (rot ? 6 : 0)}" y2="${y1 + (rot ? 0 : -6)}" stroke-width="0"/></g>
        <text ${mono} font-size="15" fill="${ink}" text-anchor="middle" transform="translate(${mx} ${my}) ${rot ? 'rotate(-90) translate(0 -7)' : 'translate(0 -7)'}">${label}</text>`;
    };
    const callouts = [
      [1, X(436), Y(82)], [2, X(510), Y(255)], [3, X(444), Y(520)], [4, X(192), Y(740)], [5, X(336), Y(866)]
    ];
    let cs = '';
    callouts.forEach(([n, px, py]) => {
      cs += `<line x1="${px}" y1="${py}" x2="372" y2="${py}" stroke="${ink}" stroke-width="1"/><circle cx="${px}" cy="${py}" r="3" fill="${ink}"/>
             <circle cx="384" cy="${py}" r="12" fill="#DEDACF" stroke="${ink}"/><text x="384" y="${py + 4.5}" text-anchor="middle" ${mono} font-size="15" fill="${ink}">${n}</text>`;
    });
    svg.innerHTML = `
      <text ${mono} font-size="13" letter-spacing="2" fill="#4F4D45" x="${fx}" y="30">FRONT</text>
      <text ${mono} font-size="13" letter-spacing="2" fill="#4F4D45" x="468" y="30">SIDE</text>
      <rect x="${fx}" y="${fy}" width="${580 * s}" height="${920 * s}" rx="${46 * s}" fill="#CFCBBE" stroke="${ink}" stroke-width="1.6"/>
      <circle cx="${X(190)}" cy="${Y(82)}" r="${46 * s}" fill="#9A978B"/><circle cx="${X(390)}" cy="${Y(82)}" r="${46 * s}" fill="#9A978B"/>
      <rect x="${X(50)}" y="${Y(195)}" width="${480 * s}" height="${120 * s}" rx="4" fill="#3B3A33"/><rect x="${X(58)}" y="${Y(203)}" width="${464 * s}" height="${104 * s}" fill="#C9C8BC"/>
      <circle cx="${X(290)}" cy="${Y(520)}" r="${154 * s}" fill="#3B3A33"/><circle cx="${X(290)}" cy="${Y(520)}" r="${124 * s}" fill="#B48A3C"/><line x1="${X(290)}" y1="${Y(422)}" x2="${X(290)}" y2="${Y(450)}" stroke="#2B1D05" stroke-width="3" stroke-linecap="round"/>
      <rect x="${X(102)}" y="${Y(714)}" width="${376 * s}" height="${52 * s}" rx="${26 * s}" fill="#3B3A33"/><rect x="${X(108)}" y="${Y(708)}" width="${84 * s}" height="${64 * s}" rx="${14 * s}" fill="#1B1B19"/>
      <circle cx="${X(290)}" cy="${Y(866)}" r="${46 * s}" fill="#3B3A33"/><circle cx="${X(290)}" cy="${Y(866)}" r="${31 * s}" fill="#D23A1E"/>
      ${cs}
      <!-- side view -->
      <rect x="440" y="${fy}" width="${14 * 4.5}" height="${920 * s}" rx="10" fill="#CFCBBE" stroke="${ink}" stroke-width="1.6"/>
      <rect x="436" y="${Y(520 - 124)}" width="5" height="${248 * s}" rx="2" fill="#B48A3C" stroke="${ink}" stroke-width="1"/>
      ${dim(fx, 492, fx + 580 * s, 492, '58 mm')}
      ${dim(440, 492, 440 + 63, 492, '14 mm')}
      ${dim(34, fy, 34, fy + 920 * s, '92 mm', true)}
      <g stroke="${ink}" stroke-width="1"><line x1="${fx}" y1="486" x2="${fx}" y2="498"/><line x1="${fx + 580 * s}" y1="486" x2="${fx + 580 * s}" y2="498"/><line x1="440" y1="486" x2="440" y2="498"/><line x1="503" y1="486" x2="503" y2="498"/>
      <line x1="28" y1="${fy}" x2="40" y2="${fy}"/><line x1="28" y1="${fy + 920 * s}" x2="40" y2="${fy + 920 * s}"/></g>`;
  }

  /* =========================================================
     SERIAL PICKER + FORM
     ========================================================= */
  function createReserve() {
    const grid = $('#serialGrid'), input = $('#serialNo'), plate = $('#plate'), btn = $('#holdBtn');
    const hover = $('#hoverNo'), form = $('#orderForm'), msg = $('#formMsg'), email = $('#email');
    if (!grid) return;
    let html = '';
    for (let i = 1; i <= 500; i++) html += `<i data-n="${i}"></i>`;
    grid.innerHTML = html;
    const cells = grid.children;
    let sel = 117;
    const p3 = n => String(n).padStart(3, '0');

    plate.innerHTML = `
      <defs>
        <linearGradient id="pl-al" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E4E5E5"/><stop offset=".5" stop-color="#C9CBCC"/><stop offset="1" stop-color="#B3B5B7"/></linearGradient>
        <filter id="pl-blast" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="9"/><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .9 -.25"/></filter>
      </defs>
      <rect width="420" height="190" rx="14" fill="url(#pl-al)"/>
      <rect width="420" height="190" rx="14" filter="url(#pl-blast)" opacity=".16"/>
      <rect x="1.5" y="1.5" width="417" height="187" rx="12.5" fill="none" stroke="rgba(255,255,255,.7)" stroke-width="2"/>
      <g font-family="ui-monospace,Menlo,monospace" fill="#55534B">
        <text x="32" y="52" font-size="15" letter-spacing="6">TAKTIL R-01</text>
        <text x="388" y="52" font-size="15" letter-spacing="3" text-anchor="end">RUN 001</text>
        <line x1="32" x2="388" y1="72" y2="72" stroke="#55534B" stroke-width="1"/>
        <text id="plateNo" x="32" y="140" font-size="62" font-weight="500" letter-spacing="2" fill="#3F3D36">No. 117</text>
        <text x="388" y="140" font-size="22" text-anchor="end">/ 500</text>
        <text x="32" y="168" font-size="12" letter-spacing="4">ZURICH · MILLED 6061</text>
      </g>`;
    const plateNo = $('#plateNo', plate);

    function select(n, fromInput) {
      n = clamp(Math.round(n) || 1, 1, 500);
      if (cells[sel - 1]) cells[sel - 1].classList.remove('sel');
      sel = n; cells[n - 1].classList.add('sel');
      plateNo.textContent = 'No. ' + p3(n);
      btn.textContent = `Hold No. ${p3(n)} — $490`;
      if (!fromInput) input.value = n;
    }
    grid.addEventListener('click', e => { const n = e.target.dataset && e.target.dataset.n; if (n) select(+n); });
    grid.addEventListener('pointerover', e => { const n = e.target.dataset && e.target.dataset.n; if (n) hover.textContent = 'No. ' + p3(+n); });
    grid.addEventListener('pointerleave', () => { hover.textContent = 'Hover to preview'; });
    input.addEventListener('input', () => { const v = parseInt(input.value, 10); if (v >= 1 && v <= 500) select(v, true); });

    form.addEventListener('submit', e => {
      e.preventDefault();
      const v = parseInt(input.value, 10);
      const okN = v >= 1 && v <= 500;
      const okE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim());
      input.setAttribute('aria-invalid', String(!okN));
      email.setAttribute('aria-invalid', String(!okE));
      if (!okN) { msg.textContent = 'Pick a number between 1 and 500.'; input.focus(); return; }
      if (!okE) { msg.textContent = 'We need an email to tell you when it ships.'; email.focus(); return; }
      try { localStorage.setItem('taktil-r01-reservation', JSON.stringify({ no: v, email: email.value.trim() })); } catch (err) { /* storage optional */ }
      msg.textContent = `No. ${p3(v)} is noted for ${email.value.trim()}. We’ll write to confirm before the Autumn 2026 shipment. Nothing has been charged.`;
      btn.textContent = `No. ${p3(v)} noted`;
    });
    select(117);
  }

  /* =========================================================
     REVEAL ON SCROLL (never leaves content hidden)
     ========================================================= */
  function reveals() {
    $$('.sec-head').forEach(h => Array.from(h.children).forEach((c, i) => { c.classList.add('reveal'); c.style.transitionDelay = (i * 80) + 'ms'; }));
    const items = $$('.reveal');
    const check = () => {
      const h = window.innerHeight;
      for (const el of items) {
        if (el.classList.contains('in')) continue;
        if (el.getBoundingClientRect().top < h * 0.92) el.classList.add('in');
      }
    };
    let ticking = false;
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; check(); }); } };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    window.addEventListener('load', check);
    check();
  }

  /* =========================================================
     INIT
     ========================================================= */
  function init() {
    const hero = createDevice($('#heroDevice'), 'h', { interactive: false });
    hero.intro();

    const main = createDevice($('#mainDevice'), 'm', { interactive: true });
    const polar = createPolar($('#polar'), $('#polarReadout'), $('#patName'));
    const caps = [
      'Cardioid. Hears what you point it at and rejects what is behind: the operator, the fan, the person coughing. The null sits at 180°.',
      'Stereo XY. Two cardioids crossed at 90°, coincident, so left and right arrive in phase and fold down to mono without comb filtering.',
      'Omni. Every angle at the same level: room tone, a market, a whole forest at once. Nothing is rejected, so mind the wind.'
    ];
    const capEl = $('#patCaption'), segs = $$('.segmented button');
    const gainOut = $('#gainOut'), recBtn = $('#recBtn'), recLabel = $('#recLabel');
    const hint = $('#hint');

    const syncPattern = p => {
      polar.setPattern(p);
      capEl.textContent = caps[p];
      segs.forEach((b, i) => { b.setAttribute('aria-checked', String(i === p)); b.tabIndex = i === p ? 0 : -1; });
    };
    const syncGain = i => { gainOut.textContent = `${pad2(i + 1)} / 24`; };
    const syncRec = on => {
      recBtn.setAttribute('aria-pressed', String(on));
      recLabel.textContent = on ? 'Recording. Press to stop' : 'Standby. Press to record';
    };
    main.on('pattern', syncPattern); main.on('gain', syncGain); main.on('rec', syncRec);
    main.on('touch', () => { if (hint) hint.style.opacity = '0.0'; });
    syncPattern(0); syncGain(main.state.gain); syncRec(false);

    segs.forEach((b, i) => {
      b.addEventListener('click', () => main.setPattern(i));
      b.addEventListener('keydown', e => {
        let n = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % 3;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i + 2) % 3;
        if (n !== null) { e.preventDefault(); main.setPattern(n); segs[n].focus(); }
      });
    });
    $('#gainUp').addEventListener('click', () => main.setGain(main.state.gain + 1));
    $('#gainDown').addEventListener('click', () => main.setGain(main.state.gain - 1));
    recBtn.addEventListener('click', () => main.setRec(!main.state.rec));
    const sb = $('#soundBtn');
    sb.addEventListener('click', () => {
      sound.on = !sound.on;
      sb.setAttribute('aria-pressed', String(sound.on));
      $('#soundLabel').textContent = 'Detent click: ' + (sound.on ? 'on' : 'off');
      if (sound.on) clickSound(false);
    });

    drawClipWave();
    createScopes();
    drawAnatomy();
    createReserve();
    reveals();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
