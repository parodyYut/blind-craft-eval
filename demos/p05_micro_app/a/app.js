/* Cadence — flow, state and interface. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------- data ---------- */

  var I = {
    arrow: '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 10h11m-4-4.500L15.500 10 11 14.500" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    back: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M19 12H6m4-5L5 12l5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    play: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M6 4.500v11l9-5.500z" fill="currentColor"/></svg>',
    stop: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><rect x="5" y="5" width="10" height="10" rx="2" fill="currentColor"/></svg>',
    playBig: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M8 5.500v13l11-6.500z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.500" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1.500" fill="currentColor"/></svg>',
    speaker: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9.500h3.500L12 5.500v13l-4.500-4H4z" fill="currentColor"/><path d="M15.500 9a4.500 4.500 0 010 6M18 6.500a8 8 0 010 11" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round"/></svg>',
    muted: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 9.500h3.500L12 5.500v13l-4.500-4H4z" fill="currentColor"/><path d="M16 9.500l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round"/></svg>',
    minus: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5 10h10" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/></svg>',
    plus: '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5 10h10M10 5v10" stroke="currentColor" stroke-width="1.800" stroke-linecap="round"/></svg>'
  };
  var G = 'viewBox="0 0 28 28" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.600" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

  var LAYERS = [
    { key: 'brown', name: 'Warm Brown Noise', short: 'Brown noise', field: 'Swell — the whole field rolls with it',
      desc: 'A low, rounded hush. The floor of the room.',
      icon: '<svg ' + G + '><path d="M2 14c3-7 5-7 8 0s5 7 8 0 5-7 8 0"/></svg>' },
    { key: 'rain', name: 'Distant Rain', short: 'Rain', field: 'Ripples — one for every drop',
      desc: 'Soft rain on a closed window.',
      icon: '<svg ' + G + '><path d="M8 5l-2 6M15 3l-2 8M21 6l-2 6M10 15l-2 7M17 14l-2 7M23 16l-1.500 6"/></svg>' },
    { key: 'room', name: 'Library Room Tone', short: 'Room tone', field: 'Dust — motes drifting in the light',
      desc: 'Air, carpet and a faint hum from the next room.',
      icon: '<svg ' + G + '><path d="M5 23V9M10 23V5M15 23V11M20 23l4-14M3 23h22"/></svg>' },
    { key: 'pulse', name: 'Sub-Harmonic Pulse', short: 'Pulse', field: 'Rings — one for every beat',
      desc: 'A slow swell you feel more than hear. Headphones carry it best.',
      icon: '<svg ' + G + '><circle cx="14" cy="14" r="2.500"/><circle cx="14" cy="14" r="7"/><circle cx="14" cy="14" r="11.500" opacity=".55"/></svg>' }
  ];

  var MODES = {
    writing: {
      name: 'Deep Writing', geom: 'lines', rate: 0.5, root: 110, bg: [29, 23, 19], ac: [232, 178, 112], theme: '#1d1713',
      blurb: 'Long sentences, no interruptions. Brown noise first, room tone beneath.',
      note: 'Ruled lines on a slow swell, like a breathing page.',
      lines: { start: 'Start anywhere. The first sentence can be bad.', mid: 'Halfway. Keep the draft moving.', last: 'Last minutes. Finish the sentence you are in.' },
      mix: { brown: 62, rain: 24, room: 38, pulse: 30 },
      glyph: '<path d="M3 9h22M3 14c4-3 7 3 11 0s7-3 11 0M3 19h22"/>'
    },
    coding: {
      name: 'Systems Coding', geom: 'lattice', rate: 0.9, root: 98, bg: [20, 24, 26], ac: [124, 200, 198], theme: '#14181a',
      blurb: 'Dense logic, steady time. Room tone and a brisker pulse.',
      note: 'A dot lattice, pushed outward on every beat.',
      lines: { start: 'One problem at a time.', mid: 'Halfway. Stay with the one problem.', last: 'Last minutes. Note where you stopped.' },
      mix: { brown: 46, rain: 8, room: 52, pulse: 48 },
      glyph: '<circle cx="6" cy="6" r="1.400"/><circle cx="14" cy="6" r="1.400"/><circle cx="22" cy="6" r="1.400"/><circle cx="6" cy="14" r="1.400"/><circle cx="14" cy="14" r="2.600"/><circle cx="22" cy="14" r="1.400"/><circle cx="6" cy="22" r="1.400"/><circle cx="14" cy="22" r="1.400"/><circle cx="22" cy="22" r="1.400"/>'
    },
    reading: {
      name: 'Reading & Synthesis', geom: 'rings', rate: 0.35, root: 116.54, bg: [26, 28, 20], ac: [196, 206, 138], theme: '#1a1c14',
      blurb: 'Absorb, connect, annotate. Library air and soft rain.',
      note: 'Growth rings, widening with each slow breath.',
      lines: { start: 'Settle in with the first page.', mid: 'Halfway. Stay with the page.', last: 'Last minutes. Mark what you will return to.' },
      mix: { brown: 30, rain: 36, room: 66, pulse: 12 },
      glyph: '<circle cx="14" cy="14" r="3"/><circle cx="14" cy="14" r="7.500"/><circle cx="14" cy="14" r="12" opacity=".6"/>'
    },
    unwind: {
      name: 'Unwind', geom: 'dunes', rate: 0.25, root: 87.31, bg: [34, 22, 30], ac: [238, 164, 152], theme: '#22161e',
      blurb: 'Leave the work at the door. Rain over a deep, brown hush.',
      note: 'Low ridges under a moon that rises and falls.',
      lines: { start: 'Nothing to finish here.', mid: 'Let it run.', last: 'Almost there. Nothing is waiting.' },
      mix: { brown: 54, rain: 58, room: 24, pulse: 22 },
      glyph: '<circle cx="19" cy="8" r="3.500"/><path d="M2 19c4-4 7-4 11 0s7 4 12 0M2 24c4-4 7-4 11 0s7 4 12 0" opacity=".8"/>'
    }
  };
  var MODE_KEYS = ['writing', 'coding', 'reading', 'unwind'];


  var ORDER = ['mode', 'sound', 'focus', 'reflect'];
  var RING_C = 2 * Math.PI * 140;

  /* ---------- state ---------- */

  var state = {
    mode: 'writing', length: 25, step: 'mode', master: 70, muted: false, previewing: false,
    mixes: {}, feel: null,
    session: { status: 'idle', elapsed: 0, runStart: 0, total: 0, final: 0, kind: 'natural' }
  };
  MODE_KEYS.forEach(function (k) { state.mixes[k] = Object.assign({}, MODES[k].mix); });
  var STORE = 'cadence.v1', saveTimer = 0;
  function loadState() {
    try {
      var d = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!d) return;
      if (MODES[d.mode]) state.mode = d.mode;
      if ([15, 25, 45, 60].indexOf(d.length) >= 0) state.length = d.length;
      if (typeof d.master === 'number') state.master = clamp(Math.round(d.master), 0, 100);
      MODE_KEYS.forEach(function (k) {
        var m = d.mixes && d.mixes[k];
        if (m) ['brown', 'rain', 'room', 'pulse'].forEach(function (l) { if (typeof m[l] === 'number') state.mixes[k][l] = clamp(Math.round(m[l]), 0, 100); });
      });
    } catch (e) {}
  }
  function saveState() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(STORE, JSON.stringify({ mode: state.mode, length: state.length, master: state.master, mixes: state.mixes })); } catch (e) {}
    }, 300);
  }
  loadState();
  function mix() { return state.mixes[state.mode]; }
  function M() { return MODES[state.mode]; }

  var rmq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = !!(rmq && rmq.matches);

  var engine = new window.CadenceAudio();
  var field = new window.CadenceField($('#field'), MODES);
  field.reduced = reduced;

  /* ---------- colour hand-off from the field to CSS ---------- */

  var rootStyle = document.documentElement.style;
  field.onColor = function (bg, ac) {
    rootStyle.setProperty('--bg-rgb', Math.round(bg[0]) + ',' + Math.round(bg[1]) + ',' + Math.round(bg[2]));
    rootStyle.setProperty('--accent-rgb', Math.round(ac[0]) + ',' + Math.round(ac[1]) + ',' + Math.round(ac[2]));
  };
  var themeMeta = $('meta[name="theme-color"]');
  var themeTimer = 0;
  function syncTheme() {
    clearTimeout(themeTimer);
    themeTimer = setTimeout(function () { if (themeMeta) themeMeta.setAttribute('content', M().theme); }, reduced ? 0 : 1300);
  }

  /* ---------- build: modes, lengths, mixer, legend, nudges, feel ---------- */

  var modesEl = $('#modes');
  MODE_KEYS.forEach(function (k, i) {
    var m = MODES[k], lab = document.createElement('label');
    lab.className = 'mode'; lab.title = m.blurb;
    lab.innerHTML = '<input type="radio" name="mode" value="' + k + '"' + (k === state.mode ? ' checked' : '') + '>' +
      '<span class="mode-no">0' + (i + 1) + '</span>' +
      '<span class="mode-body"><span class="mode-name">' + m.name + '</span><span class="mode-desc"><span>' + m.blurb + '</span></span></span>' +
      '<svg class="mode-glyph" viewBox="0 0 28 28" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.500" stroke-linecap="round" aria-hidden="true">' + m.glyph + '</svg>';
    modesEl.appendChild(lab);
  });

  $$('input[name="mode"]', modesEl).forEach(function (i) { i.checked = i.value === state.mode; });

  var segEl = $('#seg');
  [15, 25, 45, 60].forEach(function (n) {
    var lab = document.createElement('label');
    lab.innerHTML = '<input type="radio" name="length" value="' + n + '"' + (n === state.length ? ' checked' : '') + '><span><b>' + n + '</b> min</span>';
    segEl.appendChild(lab);
  });
  $$('input[name="length"]', segEl).forEach(function (i) { i.checked = +i.value === state.length; });

  var rows = {}, nudgeEls = {}, legendEls = {};
  var mixerEl = $('#mixer');
  LAYERS.forEach(function (L, i) {
    var row = document.createElement('div');
    row.className = 'layer reveal'; row.style.setProperty('--i', i + 3);
    row.innerHTML = '<div class="layer-ico" aria-hidden="true">' + L.icon + '</div>' +
      '<div class="layer-text"><label class="layer-name" for="s-' + L.key + '">' + L.name + '</label><p class="layer-desc" id="d-' + L.key + '">' + L.desc + '</p></div>' +
      '<output class="layer-val" for="s-' + L.key + '"></output>' +
      '<input class="slider" id="s-' + L.key + '" type="range" min="0" max="100" step="1" aria-describedby="d-' + L.key + '">';
    mixerEl.appendChild(row);
    rows[L.key] = { row: row, input: $('input', row), out: $('output', row) };
    rows[L.key].input.addEventListener('input', function () { setLayer(L.key, +this.value, true); });

    var li = document.createElement('li');
    li.innerHTML = '<span class="lg-ico" aria-hidden="true">' + L.icon + '</span><span><b>' + L.short + '</b><br>' + L.field + '</span>';
    $('#legend').appendChild(li); legendEls[L.key] = li;

    var nd = document.createElement('div');
    nd.className = 'nudge';
    nd.innerHTML = '<div class="nudge-top"><span>' + L.short + '</span><b></b></div>' +
      '<div class="nudge-row"><button type="button" class="nbtn" aria-label="Lower ' + L.short.toLowerCase() + '">' + I.minus + '</button>' +
      '<div class="nbar" aria-hidden="true"><i></i></div>' +
      '<button type="button" class="nbtn" aria-label="Raise ' + L.short.toLowerCase() + '">' + I.plus + '</button></div>';
    $('#nudges').appendChild(nd);
    var btns = $$('.nbtn', nd);
    btns[0].addEventListener('click', function () { setLayer(L.key, clamp(mix()[L.key] - 8, 0, 100), true); });
    btns[1].addEventListener('click', function () { setLayer(L.key, clamp(mix()[L.key] + 8, 0, 100), true); });
    nudgeEls[L.key] = { el: nd, num: $('b', nd), bar: $('.nbar i', nd) };
  });

  var feelOpts = [
    { v: 'thin', t: 'Too thin' },
    { v: 'right', t: 'Just right' },
    { v: 'much', t: 'Too much' }
  ];
  feelOpts.forEach(function (o) {
    var lab = document.createElement('label');
    lab.innerHTML = '<input type="radio" name="feel" value="' + o.v + '"><span>' + o.t + '</span>';
    $('#feel').appendChild(lab);
  });

  /* ---------- layers ---------- */

  var tweenRaf = 0, legendTimers = {};
  function paintLayer(key, v, setInput) {
    var r = rows[key];
    if (setInput) r.input.value = v;
    r.input.style.setProperty('--f', (v / 100).toFixed(3));
    r.input.setAttribute('aria-valuetext', v + ' percent');
    r.out.textContent = v;
    var n = nudgeEls[key];
    n.num.textContent = v; n.bar.style.transform = 'scaleX(' + (v / 100) + ')';
    r.row.style.setProperty('--lv', (v / 100).toFixed(3));
  }
  function setLayer(key, v, fromUser) {
    if (fromUser) { cancelAnimationFrame(tweenRaf); }
    mix()[key] = v;
    paintLayer(key, v, !fromUser || document.activeElement !== rows[key].input);
    engine.setLevel(key, v);
    field.setLevels(mix());
    saveState();
    if (fromUser) {
      var li = legendEls[key]; li.classList.add('on');
      clearTimeout(legendTimers[key]);
      legendTimers[key] = setTimeout(function () { li.classList.remove('on'); }, 1100);
    }
  }
  function paintAll() { LAYERS.forEach(function (L) { paintLayer(L.key, mix()[L.key], true); engine.setLevel(L.key, mix()[L.key]); }); field.setLevels(mix()); }
  function tweenMix(to) {
    cancelAnimationFrame(tweenRaf);
    var target = Object.assign({}, to), from = {};
    LAYERS.forEach(function (L) { from[L.key] = +rows[L.key].input.value; });
    if (reduced) { Object.assign(mix(), target); paintAll(); return; }
    var t0 = performance.now();
    (function stepFn(now) {
      var p = clamp((now - t0) / 560, 0, 1), e = 1 - Math.pow(1 - p, 3);
      LAYERS.forEach(function (L) { setLayer(L.key, Math.round(from[L.key] + (target[L.key] - from[L.key]) * e), false); });
      if (p < 1) tweenRaf = requestAnimationFrame(stepFn);
    })(t0);
  }

  /* ---------- mode & length ---------- */

  function resetSessionIfStale() {
    var s = state.session;
    if (s.status === 'paused' || s.status === 'done') { s.status = 'idle'; s.elapsed = 0; }
  }

  function applyMode(key, instant) {
    state.mode = key; saveState();
    document.body.dataset.mode = key;
    field.setMode(key, instant);
    engine.setTune(M().root, M().rate);
    $('#field-note-text').textContent = M().note;
    syncTheme();
  }

  function onModeChange(key) {
    if (key === state.mode) return;
    resetSessionIfStale();
    applyMode(key, false);
    tweenMix(mix());
    refreshLabels();
  }

  function setLength(n) {
    if (n === state.length) return;
    state.length = n; saveState();
    resetSessionIfStale();
    refreshLabels();
  }

  function lastNote() {
    try {
      var all = JSON.parse(localStorage.getItem('cadence.notes') || '[]').filter(function (n) { return n.note; });
      for (var i = all.length - 1; i >= 0; i--) if (all[i].mode === state.mode) return all[i];
      return all.length ? all[all.length - 1] : null;
    } catch (e) { return null; }
  }
  function paintLastNote() {
    var el = $('#last-note'), n = lastNote();
    if (!n) { el.hidden = true; return; }
    el.hidden = false;
    el.textContent = 'Last time, ' + (MODES[n.mode] ? MODES[n.mode].name : 'a session') + ': \u201C' + n.note + '\u201D';
  }

  function endTime() {
    var d = new Date(Date.now() + state.length * 60000);
    try { return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
    catch (e) { return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  }

  function refreshLabels() {
    segEl.style.setProperty('--i', [15, 25, 45, 60].indexOf(state.length));
    $('#length-hint').textContent = 'Ends around ' + endTime();
    paintLastNote();
    $('#again').textContent = 'Begin another ' + state.length + ' min';
    $('#reset-mix').setAttribute('aria-label', 'Reset the mix to the ' + M().name + ' defaults');
    $('#focus-meta').textContent = M().name + ' · ' + state.length + ' min';
    var b = $('#begin'), s = state.session;
    if (s.status === 'paused') {
      b.innerHTML = 'Resume <span class="hide-sm">session ·</span> <span class="mono">' + fmt(remaining()) + '</span><span class="hide-sm"> left</span> ' + I.arrow;
    } else {
      b.innerHTML = 'Begin <span class="hide-sm">' + state.length + '-minute session</span><span class="show-sm">' + state.length + ' min</span> ' + I.arrow;
    }
  }

  /* ---------- audio state ---------- */

  function syncAudio(opts) {
    var s = state.session;
    engine.setActive(state.previewing || s.status === 'running', opts);
    paintChip(); paintPreview();
  }
  engine.onchange = function () { paintChip(); };

  function paintChip() {
    var chip = $('#chip'), txt = $('#chip-text'), st = 'off', label = 'Silent';
    if (engine.active && engine.muted) { st = 'muted'; label = 'Muted'; }
    else if (engine.active) { st = 'on'; label = 'Sound on'; }
    chip.dataset.state = st; txt.textContent = label;
  }
  function paintPreview() {
    var b = $('#preview');
    b.setAttribute('aria-pressed', state.previewing ? 'true' : 'false');
    b.classList.toggle('is-on', state.previewing);
    $('.ico', b).innerHTML = state.previewing ? '<span class="eq"><i></i><i></i><i></i></span>' : I.play;
    $('#preview-label').innerHTML = state.previewing ? 'Stop<span class="hide-sm"> preview</span>' : 'Preview<span class="hide-sm"> sound</span>';
  }

  function startAudioOrWarn() {
    if (!engine.ensure()) { toast('Your browser could not start audio. The session still works, silently.'); return false; }
    return true;
  }

  /* ---------- session ---------- */

  var tickTimer = 0;
  function elapsed() {
    var s = state.session;
    return s.elapsed + (s.status === 'running' ? performance.now() - s.runStart : 0);
  }
  function remaining() { return Math.max(0, state.session.total - elapsed()); }
  function fmt(ms) { var s = Math.ceil(ms / 1000); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); }

  var lastTime = '';
  function renderTime() {
    var rem = remaining(), txt = fmt(rem), s = state.session;
    if (txt !== lastTime) {
      lastTime = txt;
      var html = '';
      for (var i = 0; i < txt.length; i++) html += txt[i] === ':' ? '<span class="d c">:</span>' : '<span class="d">' + txt[i] + '</span>';
      $('#time').innerHTML = html;
      var secs = Math.ceil(rem / 1000), mm = Math.floor(secs / 60), ss = secs % 60;
      $('#time').setAttribute('aria-label', mm + ' minute' + (mm === 1 ? '' : 's') + (ss ? ' ' + ss + ' seconds' : '') + ' remaining');
      if (state.step === 'focus') document.title = txt + ' · Cadence';
    }
    var frac = s.total ? clamp(elapsed() / s.total, 0, 1) : 0;
    $('#ring-prog').style.strokeDashoffset = (RING_C * frac).toFixed(2);
    paintStatus(frac);
  }

  var lastStatus = null;
  function paintStatus(frac) {
    var s = state.session, L = M().lines, msg = '', el = elapsed(), rem = remaining();
    var lastWin = s.total <= 25 * 60000 ? 120000 : 300000;
    if (s.status === 'paused') msg = 'Paused. The clock waits for you.';
    else if (el < 60000) msg = L.start;
    else if (frac >= 0.5 && el < s.total * 0.5 + 60000) msg = L.mid;
    else if (rem <= lastWin) msg = L.last;
    if (msg !== lastStatus) {
      lastStatus = msg;
      var node = $('#status');
      node.textContent = msg;
      if (msg && !reduced && node.animate) node.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 500, easing: 'cubic-bezier(.22,1,.36,1)' });
    }
  }

  function tick() {
    if (state.session.status !== 'running') return;
    if (remaining() <= 0) { finishSession('natural'); return; }
    renderTime();
  }

  function paintSessionControls() {
    var s = state.session, paused = s.status === 'paused';
    $('#ring').dataset.state = paused ? 'paused' : 'running';
    var pb = $('#toggle-pause');
    pb.innerHTML = paused ? I.playBig : I.pause;
    pb.setAttribute('aria-label', paused ? 'Resume session' : 'Pause session');
    $('#pause-cap').textContent = paused ? 'Resume' : 'Pause';
    var mb = $('#toggle-mute');
    mb.innerHTML = state.muted ? I.muted : I.speaker;
    mb.setAttribute('aria-pressed', state.muted ? 'true' : 'false');
    mb.setAttribute('aria-label', state.muted ? 'Unmute sound' : 'Mute sound');
    $('#mute-cap').textContent = state.muted ? 'Unmute' : 'Mute';
    field.setQuiet(paused ? 0.55 : 0);
  }

  function beginSession() {
    var s = state.session;
    if (s.status === 'idle' || s.status === 'done') {
      s.total = state.length * 60000; s.elapsed = 0; s.final = 0;
    }
    s.status = 'running'; s.runStart = performance.now();
    state.previewing = false;
    startAudioOrWarn();
    engine.setMuted(state.muted);
    lastTime = ''; lastStatus = null;
    syncAudio();
    clearInterval(tickTimer); tickTimer = setInterval(tick, 250);
    paintSessionControls(); renderTime();
    go('focus');
  }

  function pauseSession() {
    var s = state.session;
    if (s.status !== 'running') return;
    s.elapsed += performance.now() - s.runStart; s.status = 'paused';
    clearInterval(tickTimer);
    syncAudio(); paintSessionControls(); renderTime(); refreshLabels();
  }
  function resumeSession() {
    var s = state.session;
    if (s.status !== 'paused') return;
    s.status = 'running'; s.runStart = performance.now();
    startAudioOrWarn();
    syncAudio();
    clearInterval(tickTimer); tickTimer = setInterval(tick, 250);
    paintSessionControls(); renderTime();
  }

  function finishSession(kind) {
    var s = state.session;
    if (s.status === 'done') return;
    var real = Math.min(elapsed(), s.total);
    var el = kind === 'preview' ? real : real;
    s.elapsed = el; s.final = el; s.kind = kind; s.status = 'done';
    clearInterval(tickTimer);
    if (kind !== 'early') engine.chime();
    state.previewing = false;
    syncAudio({ slow: true });
    state.feel = null;
    renderReflection();
    // close the ring first, then settle into the card
    var ring = $('#ring');
    if (state.step === 'focus' && !reduced) {
      $('#ring-prog').style.strokeDashoffset = '0';
      $('#ring-glow').style.strokeDashoffset = '0';
      ring.classList.add('is-closing');
      setTimeout(function () { ring.classList.remove('is-closing'); go('reflect'); }, 520);
    } else go('reflect');
  }

  function human(ms) {
    var m = Math.round(ms / 60000);
    if (ms < 45000) return 'A few moments';
    return m + (m === 1 ? ' minute' : ' minutes');
  }

  function renderReflection() {
    var s = state.session, kind = s.kind, total = fmt(s.total).replace(/^0/, '');
    $('#r-eyebrow').textContent = kind === 'early' ? 'Ended early' : kind === 'preview' ? 'Preview · this is how it ends' : 'Session complete';
    var h;
    if (kind === 'early') h = s.final < 45000 ? 'Stopped early.' : 'Stopped at ' + human(s.final) + '.';
    else if (kind === 'preview') h = 'This is where ' + state.length + ' minutes ends.';
    else h = state.length + ' minutes, held.';
    $('#h-reflect').textContent = h;
    $('#r-lede').textContent = kind === 'early'
      ? 'Out of ' + total + '. Whatever you got done is yours. The mix you worked in is below.'
      : kind === 'preview' ? 'You skipped the clock, so only the time you actually spent is counted. Nothing here is a record.'
      : M().name + ' for the full ' + state.length + ' minutes. Take a breath before you move on.';
    $('#r-time').textContent = fmt(s.final).replace(/^0/, '');
    $('#r-mode').textContent = M().name;
    $('#r-plan').textContent = state.length + ' min';
    var m = mix(), box = $('#r-mix'); box.innerHTML = '';
    LAYERS.forEach(function (L, i) {
      var d = document.createElement('div');
      d.innerHTML = '<span>' + L.short + '</span><i><b style="--w:' + (m[L.key] / 100) + ';--d:' + (300 + i * 70) + 'ms"></b></i><em>' + m[L.key] + '</em>';
      box.appendChild(d);
    });
    box.classList.remove('is-in');
    $$('input[name="feel"]').forEach(function (i) { i.checked = false; });
    $('#suggest').textContent = ''; $('#apply-feel').hidden = true;
    $('#note').value = '';
  }

  var SUGGEST = {
    thin: 'Next time: brown noise and room tone up a little, rain a touch.',
    right: 'Good. Cadence keeps this mix for {mode} on this device.',
    much: 'Next time: every layer down by ten.'
  };
  function onFeel(v) {
    state.feel = v;
    $('#suggest').textContent = SUGGEST[v].replace('{mode}', M().name);
    $('#apply-feel').hidden = v === 'right';
  }
  function applyFeel() {
    var m = mix(), v = state.feel;
    if (v === 'thin') { m.brown = clamp(m.brown + 8, 0, 100); m.room = clamp(m.room + 8, 0, 100); m.rain = clamp(m.rain + 4, 0, 100); }
    else if (v === 'much') { LAYERS.forEach(function (L) { m[L.key] = clamp(m[L.key] - 10, 0, 100); }); }
    else return;
    paintAll(); saveState();
    $('#apply-feel').hidden = true;
    toast('Mix nudged. It will be waiting in the mixer.');
  }
  function saveNote() {
    var note = $('#note').value.trim();
    if (!note && !state.feel) { toast('Nothing to save yet. Write a line or pick how it felt.'); return; }
    try {
      var all = JSON.parse(localStorage.getItem('cadence.notes') || '[]');
      all.push({ at: new Date().toISOString(), mode: state.mode, minutes: Math.round(state.session.final / 60000), feel: state.feel, note: note });
      localStorage.setItem('cadence.notes', JSON.stringify(all.slice(-50)));
      toast('Saved on this device.'); paintLastNote();
    } catch (e) { toast('Could not save here. Your browser is blocking storage.'); }
  }

  /* ---------- toast ---------- */

  var toastTimer = 0;
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2800);
  }

  /* ---------- step navigation ---------- */

  var busy = false, pending = null;
  function stepEl(n) { return $('#step-' + n); }

  function paintStepper() {
    var idx = Math.min(ORDER.indexOf(state.step), 2), s = state.session;
    $$('.stp').forEach(function (b, i) {
      var cur = state.step === 'reflect' ? false : i === idx;
      b.classList.toggle('is-current', cur);
      b.classList.toggle('is-done', state.step === 'reflect' || i < idx);
      if (cur) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      var locked = i === 2 && (s.status === 'idle' || s.status === 'done') && state.step !== 'focus' && state.step !== 'reflect';
      b.parentNode.classList.toggle('reached', state.step === 'reflect' || i <= idx);
      b.setAttribute('aria-disabled', locked ? 'true' : 'false');
      b.classList.toggle('is-locked', locked);
    });
  }

  function go(name) {
    if (name === state.step) return;
    if (busy) { pending = name; return; }
    var from = state.step, dir = ORDER.indexOf(name) > ORDER.indexOf(from) ? 1 : -1;

    if (from === 'focus' && state.session.status === 'running') pauseSession();
    if (from === 'sound' && name === 'mode') { state.previewing = false; syncAudio(); }
    if (name === 'sound') refreshLabels();
    if (name === 'mode') refreshLabels();

    busy = true;
    state.step = name; document.body.dataset.step = name;
    field.setLayout(name);
    paintStepper();
    if (name !== 'focus') document.title = 'Cadence — Focus soundscape studio';
    document.body.classList.remove('is-idle');

    var fromEl = stepEl(from), toEl = stepEl(name), done = false, anim = null;
    function finish() {
      if (done) return; done = true;
      if (anim) anim.cancel();
      fromEl.hidden = true; toEl.hidden = false;
      toEl.dataset.dir = name === 'reflect' ? 'settle' : dir > 0 ? 'fwd' : 'back';
      if (!reduced) {
        toEl.classList.add('is-entering');
        setTimeout(function () { toEl.classList.remove('is-entering'); }, 900);
      }
      if (name === 'reflect') requestAnimationFrame(function () { requestAnimationFrame(function () { $('#r-mix').classList.add('is-in'); }); });
      window.scrollTo(0, 0);
      var h = $('h1', toEl); if (h) h.focus({ preventScroll: true });
      busy = false;
      if (pending) { var p = pending; pending = null; if (p !== state.step) go(p); }
    }
    if (reduced || !fromEl.animate) { finish(); return; }
    anim = fromEl.animate(
      [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(' + (-dir * 22) + 'px)' }],
      { duration: 220, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }
    );
    anim.onfinish = finish;
    setTimeout(finish, 420);
  }

  /* ---------- events ---------- */

  modesEl.addEventListener('change', function (e) { if (e.target.name === 'mode') onModeChange(e.target.value); });
  segEl.addEventListener('change', function (e) { if (e.target.name === 'length') setLength(+e.target.value); });

  $('#to-sound').addEventListener('click', function () { go('sound'); });
  $('#back-mode').addEventListener('click', function () { go('mode'); });
  $('#begin').addEventListener('click', function () {
    if (state.session.status === 'paused') { resumeSession(); go('focus'); } else beginSession();
  });
  $('#preview').addEventListener('click', function () {
    if (!state.previewing && !startAudioOrWarn()) return;
    state.previewing = !state.previewing;
    syncAudio();
  });
  $('#reset-mix').addEventListener('click', function () {
    tweenMix(MODES[state.mode].mix); toast('Back to the ' + M().name + ' defaults.');
  });

  var master = $('#s-master');
  function paintMaster() {
    master.style.setProperty('--f', (state.master / 100).toFixed(3));
    $('#o-master').textContent = state.master;
    master.setAttribute('aria-valuetext', state.master + ' percent');
  }
  master.addEventListener('input', function () { state.master = +master.value; paintMaster(); engine.setMaster(state.master); saveState(); });

  $('#to-mixer').addEventListener('click', function () { go('sound'); });
  $('#toggle-pause').addEventListener('click', function () {
    if (state.session.status === 'running') pauseSession(); else resumeSession();
  });
  $('#toggle-mute').addEventListener('click', function () {
    state.muted = !state.muted; engine.setMuted(state.muted); paintSessionControls();
  });
  $('#finish-early').addEventListener('click', function () { finishSession('early'); });
  $('#preview-complete').addEventListener('click', function () { finishSession('preview'); });

  $('#feel').addEventListener('change', function (e) { if (e.target.name === 'feel') onFeel(e.target.value); });
  $('#apply-feel').addEventListener('click', applyFeel);
  $('#save-note').addEventListener('click', saveNote);
  $('#again').addEventListener('click', function () { state.session.status = 'idle'; state.session.elapsed = 0; beginSession(); });
  $('#adjust-mix').addEventListener('click', function () { state.session.status = 'idle'; state.session.elapsed = 0; refreshLabels(); go('sound'); });
  $('#change-mode').addEventListener('click', function () { state.session.status = 'idle'; state.session.elapsed = 0; go('mode'); });

  $$('.stp').forEach(function (b) {
    b.addEventListener('click', function () {
      var target = b.dataset.go, s = state.session;
      if (target === 'focus') {
        if (s.status === 'paused') { resumeSession(); go('focus'); }
        else if (s.status === 'running') go('focus');
        else toast('Begin a session from the mixer first.');
        return;
      }
      go(target);
    });
  });

  // Idle calm in the focus view: chrome recedes after a quiet while.
  var idleTimer = 0;
  function wake() {
    document.body.classList.remove('is-idle');
    clearTimeout(idleTimer);
    if (state.step === 'focus' && !reduced) idleTimer = setTimeout(function () { if (state.step === 'focus') document.body.classList.add('is-idle'); }, 15000);
  }
  ['pointermove', 'pointerdown', 'keydown', 'touchstart', 'focusin'].forEach(function (ev) { window.addEventListener(ev, wake, { passive: true }); });

  window.addEventListener('pointermove', function (e) {
    if (!reduced && state.step !== 'focus') field.pointer(e.clientX / window.innerWidth, e.clientY / window.innerHeight);
    else field.pointer(0.5, 0.5);
  }, { passive: true });

  var rsz = 0;
  window.addEventListener('resize', function () { clearTimeout(rsz); rsz = setTimeout(function () { field.resize(); }, 60); });

  function onReduced() {
    reduced = !!(rmq && rmq.matches);
    field.setReduced(reduced);
    if (reduced) document.body.classList.remove('is-idle');
  }
  if (rmq) { if (rmq.addEventListener) rmq.addEventListener('change', onReduced); else if (rmq.addListener) rmq.addListener(onReduced); }

  // Keep the end-time hint honest while the first screen sits open.
  setInterval(function () { if (state.step === 'mode') refreshLabels(); }, 30000);

  /* ---------- init ---------- */

  master.value = state.master; paintMaster();
  applyMode(state.mode, true);
  engine.setMaster(state.master);
  paintAll();
  refreshLabels();
  paintPreview(); paintChip(); paintSessionControls(); paintStepper();
  $('#back-mode').innerHTML = I.back.replace('width="22" height="22"', 'width="18" height="18"');
  $('#to-mixer').innerHTML = I.back;
  if (!reduced) $('#step-mode').classList.add('is-entering');
  setTimeout(function () { $('#step-mode').classList.remove('is-entering'); }, 900);
  var ringEl = $('#ring'), ringAmp = 1;
  field.onBreath = function (v) {
    if (state.step !== 'focus') return;
    var paused = state.session.status === 'paused';
    ringAmp += ((paused ? 0 : 1) - ringAmp) * 0.04;
    ringEl.style.transform = 'scale(' + (1 + 0.016 * v * ringAmp).toFixed(4) + ')';
  };
  field.start();
  document.body.classList.add('ready');

  // Small handle for review and testing.
  window.Cadence = { state: state, go: go, finish: finishSession, engine: engine, field: field };
})();
