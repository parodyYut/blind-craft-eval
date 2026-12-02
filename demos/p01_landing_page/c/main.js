/* Taktil R-01 — landing page behaviour. No dependencies. */
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('js');

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var NS = 'http://www.w3.org/2000/svg';
  var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var reduced = function () { return mqReduce.matches; };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var pad = function (n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; };
  var MINUS = '\u2212';
  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function ease(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOut(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  /* ------------------------------------------------------------------ reveal + nav */
  (function () {
    var items = $$('.rv, #map');
    if (!('IntersectionObserver' in window)) { items.forEach(function (n) { n.classList.add('in'); }); }
    else {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
      }, { rootMargin: '0px 0px -6% 0px', threshold: 0 });
      items.forEach(function (n) { io.observe(n); });
    }
    var nav = $('#nav');
    // Anything scrolled past without intersecting (anchor jumps, fast flicks) is revealed too: nothing stays hidden.
    var onScroll = function () {
      nav.classList.toggle('is-stuck', window.scrollY > 8);
      var rs = $('#reserve').getBoundingClientRect();
      nav.classList.toggle('nav--dark', rs.top <= 64 && rs.bottom > 64);
      items.forEach(function (n) { if (!n.classList.contains('in') && n.getBoundingClientRect().top < window.innerHeight) n.classList.add('in'); });
    };
    window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  })();

  /* ------------------------------------------------------------------ shared state */
  var PATTERNS = [
    { name: 'Cardioid', strip: 'CARDIOID', A: .5, aL: 0, aR: 0, opR: 0,
      copy: 'Favors what is in front, and turns its back on the cough behind you.', use: 'Interviews \u00b7 Foley \u00b7 a single voice' },
    { name: 'Stereo XY', strip: 'STEREO XY', A: .5, aL: -45, aR: 45, opR: 1,
      copy: 'Two cardioids crossed at 90\u00b0. A steady stereo image that folds to mono without drama.', use: 'Rooms \u00b7 ensembles \u00b7 ambiences' },
    { name: 'Omni', strip: 'OMNI', A: 1, aL: 0, aR: 0, opR: 0,
      copy: 'Equal in every direction. The nearest thing to standing in the room with your own ears.', use: 'Room tone \u00b7 circles of people \u00b7 quiet places' }
  ];
  var state = { gain: 10, pattern: 0, rec: false };
  var touched = false, cue = null;
  function markTouched() { if (!touched) { touched = true; var c = document.getElementById('cue'); if (c) c.classList.add('gone'); } }

  /* optional detent click */
  var actx = null, soundOn = false;
  function click(strong) {
    if (!soundOn) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      var len = Math.floor(actx.sampleRate * (strong ? .03 : .016));
      var buf = actx.createBuffer(1, len, actx.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * .18));
      var src = actx.createBufferSource(); src.buffer = buf;
      var bp = actx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = (strong ? 1100 : 2000) + Math.random() * 300; bp.Q.value = 3;
      var g = actx.createGain(); g.gain.value = strong ? .55 : .3;
      src.connect(bp); bp.connect(g); g.connect(actx.destination); src.start();
    } catch (e) { /* audio is optional */ }
  }
  function haptic() { try { if (navigator.vibrate) navigator.vibrate(6); } catch (e) {} }

  /* ------------------------------------------------------------------ device */
  var wheel = $('#wheel'), wheelHit = $('#wheelHit'), knob = $('#knob'), recBtn = $('#recBtn'), recCap = $('#recCap');
  var tcState = $('#tcState'), tcFmt = $('#tcFmt'), tcPat = $('#tcPat'), tcTime = $('#tcTime'), tcGain = $('#tcGain');
  var roGain = $('#roGain'), roPat = $('#roPat'), roRec = $('#roRec');
  var DETENTS = 24, STEP = 15, A0 = -172.5;
  var gainDb = function (i) { return i * 2; };

  // static decoration: ticks and knurling
  (function () {
    var t = $('#wheelTicks');
    for (var i = 0; i < DETENTS; i++) {
      var a = (A0 + i * STEP) * Math.PI / 180, major = (i % 6 === 0 || i === 23), r1 = 138, r2 = major ? 154 : 148;
      el('line', { x1: Math.sin(a) * r1, y1: -Math.cos(a) * r1, x2: Math.sin(a) * r2, y2: -Math.cos(a) * r2, stroke: '#4F4B42', 'stroke-width': major ? 2.5 : 1.5, 'stroke-linecap': 'round' }, t);
      if (major) {
        var lab = el('text', { x: Math.sin(a) * 172, y: -Math.cos(a) * 172 + 4, 'text-anchor': 'middle' }, t);
        lab.textContent = gainDb(i);
      }
    }
    var k = $('#knurl');
    for (var j = 0; j < 96; j++) el('line', { x1: 0, y1: -116, x2: 0, y2: -128, transform: 'rotate(' + (j * 3.75) + ')' }, k);
    var m = $('#meter');
    for (var s = 0; s < 47; s++) el('rect', { x: 76 + s * 10, y: 128, width: 8, height: 16, 'fill-opacity': .13 }, m);
  })();
  var segs = $$('#meter rect');

  function wheelAngle(i) { return A0 + i * STEP; }
  function setWheelVisual(deg) { wheel.style.transform = 'rotate(' + deg + 'deg)'; }

  var lastLevel = -60, peakSeg = 0, peakAge = 0;
  function drawMeter(lvl) {
    var n = clamp(Math.round((lvl + 60) / 60 * 47), 0, 47);
    if (n >= peakSeg) { peakSeg = n; peakAge = 0; } else if (++peakAge > 4) { peakSeg = Math.max(n, peakSeg - 3); }
    for (var i = 0; i < 47; i++) segs[i].setAttribute('fill-opacity', (i < n || i === peakSeg - 1) ? 1 : .13);
    tcFmt.textContent = lvl > 0 ? 'OVER +' + Math.round(lvl) + ' \u00b7 KEPT' : '32F \u00b7 96K';
  }
  function levelFor(gain, live) {
    var g = gainDb(gain), base = -64 + g * .62;
    if (!live) return base + 6;
    var l = base + (Math.random() - .5) * 7;
    if (Math.random() < .12) l += 8 + Math.random() * (12 + g * .5);
    return l;
  }

  // A partial e-ink refresh: one brief ghosted frame on a state change, never continuous flicker.
  var einkScr = $('#einkScr'), ghostT = 0;
  function ghost() {
    if (reduced()) return;
    einkScr.setAttribute('fill', '#BDB9AA'); clearTimeout(ghostT);
    ghostT = setTimeout(function () { einkScr.setAttribute('fill', '#D9D6C9'); }, 150);
  }
  function renderGain(announce) {
    var g = gainDb(state.gain), txt = 'Detent ' + (state.gain + 1) + ' / 24 \u00b7 +' + g + ' dB';
    roGain.textContent = txt;
    tcGain.textContent = '+' + g + ' dB';
    wheelHit.setAttribute('aria-valuenow', state.gain);
    wheelHit.setAttribute('aria-valuetext', 'Detent ' + (state.gain + 1) + ' of 24, +' + g + ' dB');
    if (announce !== 'quiet') { drawMeter(levelFor(state.gain, state.rec && !reduced())); ghost(); }
  }
  function setGain(i, user) {
    i = clamp(Math.round(i), 0, DETENTS - 1);
    if (user) markTouched();
    if (i === state.gain) return false;
    state.gain = i;
    if (!dragging) setWheelVisual(wheelAngle(i));
    renderGain(true);
    if (user) { click(false); haptic(); }
    return true;
  }

  function setPattern(p, user, dragged) {
    if (user) markTouched();
    var changed = p !== state.pattern;
    state.pattern = p;
    var P = PATTERNS[p];
    if (!togDrag) knob.style.transform = 'translateX(' + (p * 95) + 'px)';
    $$('#toggle [data-pat]').forEach(function (n) {
      var on = +n.getAttribute('data-pat') === p;
      n.setAttribute('aria-checked', on); n.setAttribute('tabindex', on ? '0' : '-1');
    });
    $$('#seg button').forEach(function (b) {
      var on = +b.getAttribute('data-pat') === p; b.setAttribute('aria-checked', on);
    });
    if (tcPat.textContent !== P.strip) ghost();
    tcPat.textContent = P.strip; roPat.textContent = P.name;
    renderPatternCopy(); tweenPolar(P); updateSens();
    if (changed && user) { click(true); haptic(); }
  }

  var tick = null, seconds = 0, secTimer = null;
  function fmtTime(s) { return pad(Math.floor(s / 3600), 2) + ':' + pad(Math.floor(s / 60) % 60, 2) + ':' + pad(s % 60, 2); }
  function setRec(on, user) {
    state.rec = on;
    recCap.classList.toggle('on', on); ghost();
    $('#recLit').style.opacity = on ? .55 : 0;
    recBtn.setAttribute('aria-checked', on);
    tcState.textContent = on ? '\u25CF REC' : 'STANDBY';
    roRec.textContent = on ? 'Recording' : 'Standby';
    clearInterval(secTimer); seconds = 0; tcTime.textContent = fmtTime(0);
    drawMeter(levelFor(state.gain, false));
    if (on) secTimer = setInterval(function () { seconds++; tcTime.textContent = fmtTime(seconds); }, 1000);
    if (user) { markTouched(); click(true); haptic(); }
  }

  /* wheel drag: continuous angle with a soft resistance between detents */
  var dragging = false, cont = 0, lastRaw = 0;
  function rawAngle(e) {
    var r = wheelHit.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    return Math.atan2(e.clientX - cx, -(e.clientY - cy)) * 180 / Math.PI;
  }
  function norm(d) { while (d > 180) d -= 360; while (d < -180) d += 360; return d; }
  wheelHit.addEventListener('pointerdown', function (e) {
    dragging = true; markTouched();
    cont = wheelAngle(state.gain); lastRaw = rawAngle(e); shown = targetDeg = cont;
    wheel.classList.add('is-drag'); wheelHit.classList.add('is-drag');
    try { wheelHit.setPointerCapture(e.pointerId); } catch (x) {}
    e.preventDefault(); wheelHit.focus({ preventScroll: true });
  });
  var shown = 0, targetDeg = 0, dragRaf = 0;
  function lerpWheel() {
    shown += (targetDeg - shown) * .38;
    if (Math.abs(targetDeg - shown) < .05) shown = targetDeg;
    setWheelVisual(shown);
    dragRaf = dragging ? requestAnimationFrame(lerpWheel) : 0;
  }
  wheelHit.addEventListener('pointermove', function (e) {
    if (!dragging) return;
    var raw = rawAngle(e);
    cont = clamp(cont + norm(raw - lastRaw), A0 - 8, -A0 + 8); lastRaw = raw;
    // ~2 degrees of hysteresis: the wheel resists, then drops into the next detent.
    var gi = state.gain;
    while (gi < DETENTS - 1 && cont > wheelAngle(gi) + STEP / 2 + 2) gi++;
    while (gi > 0 && cont < wheelAngle(gi) - STEP / 2 - 2) gi--;
    setGain(gi, true);
    var snap = wheelAngle(state.gain);
    targetDeg = snap + clamp(cont - snap, -STEP / 2, STEP / 2) * .4;
    if (reduced()) { shown = targetDeg; setWheelVisual(shown); }
    else if (!dragRaf) dragRaf = requestAnimationFrame(lerpWheel);
  });
  function endDrag(e) {
    if (!dragging) return;
    dragging = false; cancelAnimationFrame(dragRaf); dragRaf = 0;
    wheel.classList.remove('is-drag'); wheelHit.classList.remove('is-drag');
    setWheelVisual(wheelAngle(state.gain));
    try { wheelHit.releasePointerCapture(e.pointerId); } catch (x) {}
  }
  wheelHit.addEventListener('pointerup', endDrag);
  wheelHit.addEventListener('pointercancel', endDrag);
  wheelHit.addEventListener('keydown', function (e) {
    var d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 4, PageDown: -4 }[e.key];
    if (d) { setGain(state.gain + d, true); e.preventDefault(); }
    else if (e.key === 'Home') { setGain(0, true); e.preventDefault(); }
    else if (e.key === 'End') { setGain(DETENTS - 1, true); e.preventDefault(); }
  });

  /* toggle: click, keys, or slide the knob; a click that skips a position pauses briefly on the middle one */
  var togDrag = false, togMoved = false, slot = $('#toggle rect'), skipT = 0;
  function goPattern(p, user) {
    clearTimeout(skipT);
    if (user && !reduced() && Math.abs(p - state.pattern) === 2) {
      setPattern(1, true); skipT = setTimeout(function () { setPattern(p, true); }, 90);
    } else setPattern(p, user);
  }
  function knobX(e) {
    var r = slot.getBoundingClientRect();
    return clamp(60 + (e.clientX - r.left) / r.width * 270, 100, 290);
  }
  $$('#toggle [data-pat]').forEach(function (n) {
    n.addEventListener('pointerdown', function (e) {
      togDrag = true; togMoved = false;
      try { $('#toggle').setPointerCapture(e.pointerId); } catch (x) {}
    });
    n.addEventListener('click', function () { if (!togMoved) goPattern(+n.getAttribute('data-pat'), true); togMoved = false; });
    n.addEventListener('keydown', function (e) {
      var p = state.pattern, d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (d) { goPattern(clamp(p + d, 0, 2), true); var t = $('#toggle [data-pat="' + state.pattern + '"]'); t.focus(); e.preventDefault(); }
      else if (e.key === ' ' || e.key === 'Enter') { goPattern(+n.getAttribute('data-pat'), true); e.preventDefault(); }
    });
  });
  $('#toggle').addEventListener('pointermove', function (e) {
    if (!togDrag) return;
    var x = knobX(e);
    if (!togMoved && Math.abs(x - (100 + state.pattern * 95)) < 6) return;
    togMoved = true; knob.style.transition = 'none'; knob.style.transform = 'translateX(' + (x - 100) + 'px)';
    var p = clamp(Math.round((x - 100) / 95), 0, 2);
    if (p !== state.pattern) setPattern(p, true, true);
  });
  function togEnd() {
    if (!togDrag) return; togDrag = false;
    knob.style.transition = ''; knob.style.transform = 'translateX(' + (state.pattern * 95) + 'px)';
    setTimeout(function () { togMoved = false; }, 0);
  }
  $('#toggle').addEventListener('pointerup', togEnd);
  $('#toggle').addEventListener('pointercancel', togEnd);
  $$('#seg button').forEach(function (b) {
    b.addEventListener('click', function () { setPattern(+b.getAttribute('data-pat'), true); });
    b.addEventListener('keydown', function (e) {
      var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (d) { setPattern(clamp(state.pattern + d, 0, 2), true); $('#seg [data-pat="' + state.pattern + '"]').focus(); e.preventDefault(); }
    });
  });
  /* record */
  recBtn.addEventListener('click', function () { setRec(!state.rec, true); });
  recBtn.addEventListener('keydown', function (e) { if (e.key === ' ' || e.key === 'Enter') { setRec(!state.rec, true); e.preventDefault(); } });
  /* sound chip */
  var soundBtn = $('#soundBtn');
  soundBtn.addEventListener('click', function () {
    soundOn = !soundOn; soundBtn.setAttribute('aria-pressed', soundOn);
    soundBtn.lastChild.textContent = 'Sound: ' + (soundOn ? 'on' : 'off'); click(true);
  });

  /* e-ink strip refreshes in steps, like the real thing; only while on screen */
  var deviceVisible = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { deviceVisible = es[0].isIntersecting; }, { threshold: 0 }).observe($('#device'));
  }
  // Standby holds a still room-tone level; the meter only moves while recording, at 2 Hz.
  tick = setInterval(function () {
    if (reduced() || !state.rec || !deviceVisible || document.hidden) return;
    drawMeter(levelFor(state.gain, true));
  }, 500);

  /* ------------------------------------------------------------------ polar plot */
  var R = 170, cur = { A: .5, aL: 0, aR: 0, opR: 0 }, polarRaf = 0, srcAng = 40;
  (function () {
    var g = $('#polarGrid');
    [.25, .5, .75, 1].forEach(function (f) { el('circle', { r: R * f }, g); });
    for (var a = 0; a < 360; a += 30) {
      var rad = a * Math.PI / 180;
      el('line', { x1: 0, y1: 0, x2: Math.sin(rad) * R, y2: -Math.cos(rad) * R }, g);
    }
  })();
  function rAt(deg, A, a) { return Math.max(0, A + (1 - A) * Math.cos((deg - a) * Math.PI / 180)); }
  function pathFor(A, a) {
    var d = '';
    for (var i = 0; i <= 180; i++) {
      var deg = i * 2, rad = deg * Math.PI / 180, r = rAt(deg, A, a) * R;
      d += (i ? 'L' : 'M') + (Math.sin(rad) * r).toFixed(2) + ' ' + (-Math.cos(rad) * r).toFixed(2);
    }
    return d + 'Z';
  }
  function drawPolar() {
    $('#pathL').setAttribute('d', pathFor(cur.A, cur.aL));
    $('#pathR').setAttribute('d', pathFor(cur.A, cur.aR));
    $('#pathR').style.opacity = cur.opR;
  }
  function tweenPolar(P) {
    cancelAnimationFrame(polarRaf);
    if (reduced()) { cur = { A: P.A, aL: P.aL, aR: P.aR, opR: P.opR }; drawPolar(); return; }
    var from = { A: cur.A, aL: cur.aL, aR: cur.aR, opR: cur.opR }, t0 = performance.now(), dur = 420;
    (function step(now) {
      var t = clamp((now - t0) / dur, 0, 1), k = ease(t);
      ['A', 'aL', 'aR', 'opR'].forEach(function (key) { cur[key] = from[key] + (P[key] - from[key]) * k; });
      drawPolar();
      if (t < 1) polarRaf = requestAnimationFrame(step);
    })(t0);
  }
  function db(r) {
    if (r < .016) return null;
    return (20 * Math.log10(r));
  }
  function fmtDb(v) {
    if (v === null) return 'null';
    var s = Math.abs(v).toFixed(1);
    return (v < -.049 ? MINUS : (v > .049 ? '+' : '')) + s + ' dB';
  }
  function updateSens() {
    var P = PATTERNS[state.pattern];
    var x = Math.sin(srcAng * Math.PI / 180) * 190, y = -Math.cos(srcAng * Math.PI / 180) * 190;
    $('#srcDot').setAttribute('cx', x); $('#srcDot').setAttribute('cy', y);
    $('#srcRing').setAttribute('cx', x); $('#srcRing').setAttribute('cy', y);
    $('#srcLine').setAttribute('x2', x * .9); $('#srcLine').setAttribute('y2', y * .9);
    $('#src').setAttribute('aria-valuenow', Math.round(srcAng));
    $('#srcAng').textContent = Math.round(srcAng) + '\u00b0';
    var out;
    if (state.pattern === 1) out = 'L ' + fmtDb(db(rAt(srcAng, P.A, P.aL))) + '  R ' + fmtDb(db(rAt(srcAng, P.A, P.aR)));
    else { var v = db(rAt(srcAng, P.A, 0)); out = v === null ? 'Null: nothing in' : fmtDb(v); }
    $('#srcVal').textContent = out;
    $('#lgL').textContent = state.pattern === 1 ? 'Left' : 'Mono';
    $('#lgR').style.display = $('#swR').style.display = state.pattern === 1 ? '' : 'none';
  }
  function renderPatternCopy() {
    var P = PATTERNS[state.pattern], c = $('#patCopy');
    c.textContent = P.copy;
    var s = document.createElement('small'); s.textContent = P.use; c.appendChild(s);
  }
  (function () {
    var svg = $('#polar'), drag = false;
    function setFrom(e) {
      var r = svg.getBoundingClientRect();
      var a = Math.atan2(e.clientX - (r.left + r.width / 2), -(e.clientY - (r.top + r.height / 2))) * 180 / Math.PI;
      srcAng = (a + 360) % 360; updateSens();
    }
    svg.addEventListener('pointerdown', function (e) { drag = true; try { svg.setPointerCapture(e.pointerId); } catch (x) {} setFrom(e); });
    svg.addEventListener('pointermove', function (e) { if (drag) setFrom(e); });
    svg.addEventListener('pointerup', function () { drag = false; });
    svg.addEventListener('pointercancel', function () { drag = false; });
    $('#src').addEventListener('keydown', function (e) {
      var d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 30, PageDown: -30 }[e.key];
      if (d) { srcAng = (srcAng + d + 360) % 360; updateSens(); e.preventDefault(); }
    });
  })();

  /* ------------------------------------------------------------------ float vs fixed */
  (function () {
    var svgA = $('#waveA'), svgB = $('#waveB'), slider = $('#slam'), out = $('#slamOut');
    var COLS = 240, SUB = 8, W = 800, BASE = .35;
    var seed = 20260; function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    var noise = [], slam = [], i, t, maxS = 0;
    for (i = 0; i < COLS * SUB; i++) {
      noise.push(.028 * (rnd() + rnd() + rnd() - 1.5) * 1.6);
      t = i / SUB;
      var v = 0;
      if (t >= 60) v += .12 * Math.exp(-(t - 60) / 2.5) * Math.sin(t * 2.4);
      if (t >= 100) v += Math.exp(-(t - 100) / 15) * Math.sin((t - 100) * 1.55 + .6) * (.8 + .2 * Math.sin(t * .37));
      slam.push(v); maxS = Math.max(maxS, Math.abs(v));
    }
    for (i = 0; i < slam.length; i++) slam[i] /= maxS;

    var H = 56, cyA = 65, cyB = 65, tA = $('#tA'), tB = $('#tB');
    el('line', { x1: 0, y1: cyA, x2: W, y2: cyA, stroke: '#17160F', 'stroke-opacity': .18 }, svgA);
    el('line', { x1: 0, y1: cyB, x2: W, y2: cyB, stroke: '#17160F', 'stroke-opacity': .18 }, svgB);
    var lineA1 = el('line', { x1: 0, x2: W, stroke: '#B8301A', 'stroke-dasharray': '5 5', 'stroke-width': 1.2 }, svgA);
    var lineA2 = el('line', { x1: 0, x2: W, stroke: '#B8301A', 'stroke-dasharray': '5 5', 'stroke-width': 1.2 }, svgA);
    var lineB1 = el('line', { x1: 0, x2: W, stroke: '#17160F', 'stroke-dasharray': '5 5', 'stroke-width': 1.2 }, svgB);
    var lineB2 = el('line', { x1: 0, x2: W, stroke: '#17160F', 'stroke-dasharray': '5 5', 'stroke-width': 1.2 }, svgB);
    var pOkA = el('path', { stroke: '#17160F', 'stroke-width': 2.3, fill: 'none' }, svgA);
    var pClipA = el('path', { stroke: '#B8301A', 'stroke-width': 2.3, fill: 'none' }, svgA);
    var pB = el('path', { stroke: '#17160F', 'stroke-width': 2.3, fill: 'none' }, svgB);

    function render(d) {
      var P = BASE * Math.pow(10, d / 20), peak = 0, c, k, mn, mx, v;
      var cols = [];
      for (c = 0; c < COLS; c++) {
        mn = 1e9; mx = -1e9;
        for (k = 0; k < SUB; k++) { v = noise[c * SUB + k] + P * slam[c * SUB + k]; if (v < mn) mn = v; if (v > mx) mx = v; }
        cols.push([mn, mx]); peak = Math.max(peak, Math.abs(mn), Math.abs(mx));
      }
      var dA = '', dClip = '', dB = '', pxB = H / Math.max(1, peak), x;
      for (c = 0; c < COLS; c++) {
        x = ((c + .5) * W / COLS).toFixed(1);
        var mnA = Math.max(-1, cols[c][0]), mxA = Math.min(1, cols[c][1]);
        var seg = 'M' + x + ' ' + (cyA - mxA * H).toFixed(1) + 'V' + (cyA - mnA * H + .6).toFixed(1);
        if (cols[c][1] > 1 || cols[c][0] < -1) dClip += seg; else dA += seg;
        dB += 'M' + x + ' ' + (cyB - cols[c][1] * pxB).toFixed(1) + 'V' + (cyB - cols[c][0] * pxB + .6).toFixed(1);
      }
      pOkA.setAttribute('d', dA); pClipA.setAttribute('d', dClip); pB.setAttribute('d', dB);
      lineA1.setAttribute('y1', cyA - H); lineA1.setAttribute('y2', cyA - H);
      lineA2.setAttribute('y1', cyA + H); lineA2.setAttribute('y2', cyA + H);
      lineB1.setAttribute('y1', cyB - pxB); lineB1.setAttribute('y2', cyB - pxB);
      lineB2.setAttribute('y1', cyB + pxB); lineB2.setAttribute('y2', cyB + pxB);
      var pk = 20 * Math.log10(peak), pkTxt = (pk >= 0 ? '+' : MINUS) + Math.abs(pk).toFixed(1) + ' dBFS';
      tA.textContent = peak > 1 ? 'CLIPPED \u00b7 peak flattened at 0 dBFS' : 'CLEAN \u00b7 peak ' + pkTxt;
      tA.className = peak > 1 ? 'bad' : '';
      tB.textContent = peak > 1 ? 'KEPT \u00b7 peak ' + pkTxt + ', recoverable in post' : 'peak ' + pkTxt;
      out.textContent = d < .05 ? 'A normal slam' : '+' + (Math.round(d * 10) / 10) + ' dB over a normal slam';
      slider.setAttribute('aria-valuetext', out.textContent + ', peak ' + pkTxt);
    }
    slider.addEventListener('input', function () { userMoved = true; render(+slider.value); });
    // static still for section 01: the same slam, flattened
    (function () {
      var f = $('#clipFig'), P = BASE * Math.pow(10, 14 / 20), c, k, mn, mx, v, d = '', dc = '', cy = 75, h = 62;
      el('line', { x1: 0, y1: cy - h, x2: W, y2: cy - h, stroke: '#B8301A', 'stroke-dasharray': '5 5' }, f);
      el('line', { x1: 0, y1: cy + h, x2: W, y2: cy + h, stroke: '#B8301A', 'stroke-dasharray': '5 5' }, f);
      el('line', { x1: 0, y1: cy, x2: W, y2: cy, stroke: '#17160F', 'stroke-opacity': .18 }, f);
      for (c = 0; c < COLS; c++) {
        mn = 1e9; mx = -1e9;
        for (k = 0; k < SUB; k++) { v = noise[c * SUB + k] + P * slam[c * SUB + k]; if (v < mn) mn = v; if (v > mx) mx = v; }
        var x = ((c + .5) * W / COLS).toFixed(1), seg = 'M' + x + ' ' + (cy - Math.min(1, mx) * h).toFixed(1) + 'V' + (cy - Math.max(-1, mn) * h + .6).toFixed(1);
        if (mx > 1 || mn < -1) dc += seg; else d += seg;
      }
      el('path', { d: d, stroke: '#17160F', 'stroke-width': 2.3, fill: 'none' }, f);
      el('path', { d: dc, stroke: '#B8301A', 'stroke-width': 2.3, fill: 'none' }, f);
    })();
    var userMoved = false;
    slider.addEventListener('pointerdown', function () { userMoved = true; });
    render(14);

    // On first sight, the slider scrubs itself up so the clip happens in front of the reader.
    if ('IntersectionObserver' in window && !reduced()) {
      slider.value = 0; render(0);
      var once = new IntersectionObserver(function (es) {
        if (!es[0].isIntersecting) return;
        once.disconnect();
        // wait for the panel to finish fading in, then sweep
        setTimeout(function () {
          var t0 = performance.now(), dur = 2400;
          (function step(now) {
            if (userMoved) return;
            var k = clamp((now - t0) / dur, 0, 1), v = Math.round(easeInOut(k) * 14 * 10) / 10;
            slider.value = v; render(v);
            if (k < 1) requestAnimationFrame(step);
          })(t0);
        }, 700);
      }, { threshold: .45 });
      once.observe($('#scope'));
    }
  })();

  /* ------------------------------------------------------------------ build: parts <-> marks */
  (function () {
    function mark(n, on) {
      $$('#drawing .mk[data-mark="' + n + '"]').forEach(function (m) { m.classList.toggle('on', on); });
      var li = $('#parts [data-mark="' + n + '"]'); if (li) li.classList.toggle('on', on);
    }
    $$('#parts li').forEach(function (li) {
      var n = li.getAttribute('data-mark');
      li.addEventListener('mouseenter', function () { mark(n, true); });
      li.addEventListener('mouseleave', function () { mark(n, false); });
      li.addEventListener('focus', function () { mark(n, true); });
      li.addEventListener('blur', function () { mark(n, false); });
    });
    $$('#drawing .mk').forEach(function (m) {
      var n = m.getAttribute('data-mark');
      m.addEventListener('mouseenter', function () { mark(n, true); });
      m.addEventListener('mouseleave', function () { mark(n, false); });
    });
  })();

  /* ------------------------------------------------------------------ reserve */
  (function () {
    var map = $('#map'), num = $('#num'), tkN = $('#tkN'), btnN = $('#btnN'), hint = $('#mapHint'), done = $('#done');
    var HINT = hint.textContent, sel = 137, dots = [], ring;
    for (var i = 1; i <= 500; i++) {
      var c = (i - 1) % 25, r = Math.floor((i - 1) / 25);
      var d = el('circle', { cx: 8 + c * 16, cy: 8 + r * 16, r: i % 50 === 0 ? 5.6 : 4.6, 'data-n': i, class: i % 50 === 0 ? 'm' : '' }, map);
      d.style.setProperty('--rd', (r * 22) + 'ms');
      dots.push(d);
    }
    ring = el('circle', { class: 'ring', r: 9 }, map);
    function select(n) {
      n = clamp(Math.round(n) || 1, 1, 500);
      dots[sel - 1].classList.remove('sel'); sel = n; dots[n - 1].classList.add('sel');
      ring.setAttribute('cx', dots[n - 1].getAttribute('cx')); ring.setAttribute('cy', dots[n - 1].getAttribute('cy'));
      tkN.textContent = 'No. ' + pad(n, 4); btnN.textContent = 'No. ' + pad(n, 4);
      if (document.activeElement !== num) num.value = n;
      done.hidden = true;
    }
    map.addEventListener('click', function (e) { var n = e.target.getAttribute && e.target.getAttribute('data-n'); if (n) select(+n); });
    map.addEventListener('mouseover', function (e) { var n = e.target.getAttribute && e.target.getAttribute('data-n'); if (n) hint.textContent = 'No. ' + pad(n, 4) + ' \u00b7 click to choose'; });
    map.addEventListener('mouseleave', function () { hint.textContent = HINT; });
    num.addEventListener('input', function () { if (num.value !== '') select(+num.value); });
    num.addEventListener('blur', function () { num.value = sel; });
    $('#rand').addEventListener('click', function () { select(1 + Math.floor(Math.random() * 500)); });
    $('#form').addEventListener('submit', function (e) {
      e.preventDefault();
      var em = $('#email'), err = $('#emailErr'), ok = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(em.value.trim());
      err.hidden = ok; em.setAttribute('aria-invalid', !ok);
      if (!ok) { em.focus(); return; }
      try { localStorage.setItem('taktil-r01-hold', JSON.stringify({ n: sel })); } catch (x) {}
      done.textContent = 'No. ' + pad(sel, 4) + ' is held for ' + em.value.trim() + '. We\u2019ll write once, when the run opens.';
      done.hidden = false;
    });
    select(137);
    num.value = 137;
  })();

  /* ------------------------------------------------------------------ init + intro */
  setPattern(0, false);
  setRec(false, false);
  if (reduced()) {
    setWheelVisual(wheelAngle(state.gain)); renderGain(true);
  } else {
    // On load the wheel seats itself through four distinct detents: a pause on each, then rest.
    state.gain = 6; setWheelVisual(wheelAngle(6)); renderGain(true);
    var n = 6;
    wheel.style.transitionDuration = '80ms';
    setTimeout(function run() {
      if (touched) { wheel.style.transitionDuration = ''; return; }
      n++; setGain(n, false);
      if (n < 10) setTimeout(run, 150); else setTimeout(function () { wheel.style.transitionDuration = ''; }, 200);
    }, 700);
  }
})();
