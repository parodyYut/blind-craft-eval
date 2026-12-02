/* visuals.js — bespoke inline-SVG visuals for the MacBook Air (M4) deck.
 * Auto-renders on DOMContentLoaded; window.Visuals.render([idOrElement]) re-renders (idempotent).
 * Rules: no `id` attributes inside generated SVG (gradients live in one global #svg-defs, ids g-*),
 * all words come from the container's .vis-labels [data-label] nodes, nothing throws if a container is missing. */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var C = {
    ink: '#0F2A43', ink2: '#3F5367', ink3: '#5B6B7A',
    sky: '#6FA8CF', skyStrong: '#2F6E9E', accent: '#0071E3',
    tier1: '#E6F1F8', tier2: '#CFE5F3', line: '#D3E2EC', surface: '#FFFFFF',
    slab: '#C3D5E2', slabDark: '#9DB6C8'
  };
  /* sampled from page 4 swatch pixels by parts/make_assets.py (assets/swatches.json) */
  var SWATCHES = ['#C7D8E0', '#E3E4E6', '#F0E5D3', '#2E3641'];

  /* ---------- tiny SVG helpers ---------- */
  function S(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    if (attrs) { for (var k in attrs) { if (Object.prototype.hasOwnProperty.call(attrs, k) && attrs[k] != null) n.setAttribute(k, attrs[k]); } }
    if (parent) parent.appendChild(n);
    return n;
  }
  function T(text, attrs, parent) {
    var n = S('text', attrs, parent);
    n.textContent = text;
    return n;
  }
  function G(attrs, parent) { return S('g', attrs, parent); }
  function motion(attrs, kind, delay) {
    attrs = attrs || {};
    attrs['data-motion'] = kind;
    attrs['data-motion-delay'] = String(delay || 0);
    return attrs;
  }
  /* straight arrow with a filled triangular head at (x2,y2) */
  function arrow(parent, x1, y1, x2, y2, color, w, extra) {
    var g = G(extra || null, parent);
    var a = Math.atan2(y2 - y1, x2 - x1), h = 11 + w;
    var bx = x2 - Math.cos(a) * (h * 0.8), by = y2 - Math.sin(a) * (h * 0.8);
    S('line', { x1: x1, y1: y1, x2: bx, y2: by, stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', pathLength: 1 }, g);
    var px = Math.cos(a + Math.PI / 2) * h * 0.42, py = Math.sin(a + Math.PI / 2) * h * 0.42;
    S('path', {
      d: 'M' + x2 + ' ' + y2 + 'L' + (x2 - Math.cos(a) * h + px) + ' ' + (y2 - Math.sin(a) * h + py) +
         'L' + (x2 - Math.cos(a) * h - px) + ' ' + (y2 - Math.sin(a) * h - py) + 'Z',
      fill: color
    }, g);
    return g;
  }
  function labelOf(root, key) {
    var n = root && root.querySelector('[data-label="' + key + '"]');
    return n ? (n.textContent || '').replace(/\s+/g, ' ').trim() : '';
  }
  /* (re)create the single generated <svg class="vis"> inside a host */
  function mount(host, viewBox, cls, preserve) {
    var old = host.querySelectorAll(':scope > svg.vis');
    for (var i = 0; i < old.length; i++) host.removeChild(old[i]);
    var svg = S('svg', {
      'class': 'vis ' + (cls || ''), viewBox: viewBox, focusable: 'false', 'aria-hidden': 'true',
      preserveAspectRatio: preserve || 'xMidYMid meet'
    });
    svg.style.width = '100%'; svg.style.height = 'auto'; svg.style.display = 'block'; svg.style.overflow = 'hidden';
    host.appendChild(svg);
    return svg;
  }

  /* ---------- global defs (one hidden svg, ids prefixed g-) ---------- */
  function ensureDefs() {
    if (document.getElementById('svg-defs') || !document.body) return;
    var svg = S('svg', { id: 'svg-defs', width: 0, height: 0, 'aria-hidden': 'true', focusable: 'false' });
    svg.style.position = 'absolute'; svg.style.width = '0'; svg.style.height = '0'; svg.style.overflow = 'hidden';
    var d = S('defs', null, svg);
    var g1 = S('linearGradient', { id: 'g-slab', x1: 0, y1: 0, x2: 0, y2: 1 }, d);
    S('stop', { offset: '0', 'stop-color': '#E9F1F7' }, g1);
    S('stop', { offset: '0.55', 'stop-color': '#C9DAE6' }, g1);
    S('stop', { offset: '1', 'stop-color': '#A9C0D1' }, g1);
    var g2 = S('linearGradient', { id: 'g-die', x1: 0, y1: 0, x2: 1, y2: 1 }, d);
    S('stop', { offset: '0', 'stop-color': '#4A8BBB' }, g2);
    S('stop', { offset: '1', 'stop-color': '#2F6E9E' }, g2);
    var g3 = S('linearGradient', { id: 'g-screen', x1: 0, y1: 0, x2: 1, y2: 1 }, d);
    S('stop', { offset: '0', 'stop-color': '#EAF4FB' }, g3);
    S('stop', { offset: '1', 'stop-color': '#CFE5F3' }, g3);
    document.body.appendChild(svg);
  }

  /* ---------- glyphs (slide 3 tiles) ---------- */
  function glyphChip(host) {
    var svg = mount(host, '0 0 120 120', 'glyph-svg', 'xMinYMid meet');
    var g = G(motion({}, 'fade', 0), svg);
    var xs = [36, 48, 60, 72, 84];
    var i;
    for (i = 0; i < xs.length; i++) {
      S('line', { x1: xs[i], y1: 14, x2: xs[i], y2: 28, stroke: C.skyStrong, 'stroke-width': 4, 'stroke-linecap': 'round' }, g);
      S('line', { x1: xs[i], y1: 92, x2: xs[i], y2: 106, stroke: C.skyStrong, 'stroke-width': 4, 'stroke-linecap': 'round' }, g);
      S('line', { x1: 14, y1: xs[i], x2: 28, y2: xs[i], stroke: C.skyStrong, 'stroke-width': 4, 'stroke-linecap': 'round' }, g);
      S('line', { x1: 92, y1: xs[i], x2: 106, y2: xs[i], stroke: C.skyStrong, 'stroke-width': 4, 'stroke-linecap': 'round' }, g);
    }
    S('rect', { x: 28, y: 28, width: 64, height: 64, rx: 14, fill: C.surface, stroke: C.skyStrong, 'stroke-width': 4, pathLength: 1, 'data-motion': 'draw', 'data-motion-delay': '1' }, svg);
    var die = S('rect', { x: 40, y: 40, width: 40, height: 40, rx: 8, fill: 'url(#g-die)' }, svg);
    die.setAttribute('data-motion', 'pop'); die.setAttribute('data-motion-delay', '2');
    T('M4', { x: 60, y: 66, 'text-anchor': 'middle', fill: '#FFFFFF', 'font-size': 20, 'font-weight': 700, 'letter-spacing': '-0.02em' }, svg);
  }

  function glyphBattery(host) {
    var svg = mount(host, '0 0 180 80', 'glyph-svg', 'xMinYMid meet');
    S('rect', { x: 3, y: 6, width: 152, height: 68, rx: 18, fill: C.surface, stroke: C.skyStrong, 'stroke-width': 5, pathLength: 1, 'data-motion': 'draw', 'data-motion-delay': '0' }, svg);
    S('rect', { x: 162, y: 28, width: 11, height: 24, rx: 4, fill: C.skyStrong, 'data-motion': 'fade', 'data-motion-delay': '1' }, svg);
    S('rect', { x: 14, y: 17, width: 130, height: 46, rx: 10, fill: 'url(#g-die)', 'data-motion': 'pop', 'data-motion-delay': '2' }, svg);
    /* highlight line on the full-charge fill */
    S('rect', { x: 22, y: 23, width: 114, height: 6, rx: 3, fill: '#FFFFFF', opacity: 0.28 }, svg);
  }

  function glyphThin(host) {
    var svg = mount(host, '0 0 124 66', 'glyph-svg', 'xMinYMid meet');
    /* slab: closed-laptop edge profile; deliberately proportioned to read as "thin" */
    S('rect', { x: 2, y: 20, width: 88, height: 26, rx: 10, fill: 'url(#g-slab)', stroke: C.slabDark, 'stroke-width': 1.6, 'data-motion': 'fade', 'data-motion-delay': '0' }, svg);
    S('line', { x1: 12, y1: 29, x2: 78, y2: 29, stroke: '#FFFFFF', 'stroke-width': 2, opacity: 0.6, 'stroke-linecap': 'round' }, svg);
    /* extension lines + double-headed dimension arrow */
    S('line', { x1: 94, y1: 20, x2: 124, y2: 20, stroke: C.ink3, 'stroke-width': 1.6, 'stroke-dasharray': '3 3' }, svg);
    S('line', { x1: 94, y1: 46, x2: 124, y2: 46, stroke: C.ink3, 'stroke-width': 1.6, 'stroke-dasharray': '3 3' }, svg);
    var a = G(motion({}, 'fade', 2), svg);
    S('line', { x1: 112, y1: 25, x2: 112, y2: 41, stroke: C.skyStrong, 'stroke-width': 2.4, 'stroke-linecap': 'round' }, a);
    S('path', { d: 'M112 20L107 31L117 31Z', fill: C.skyStrong }, a);
    S('path', { d: 'M112 46L107 35L117 35Z', fill: C.skyStrong }, a);
  }

  function renderGlyph(host) {
    var kind = host.getAttribute('data-glyph');
    if (kind === 'chip') glyphChip(host);
    else if (kind === 'battery') glyphBattery(host);
    else if (kind === 'thin') glyphThin(host);
  }

  /* ---------- #swatch-row (slide 2) ---------- */
  function renderSwatches(host) {
    var name = labelOf(host, 'sky');
    var svg = mount(host, '0 0 420 100', 'swatch-svg', 'xMidYMid meet');
    var xs = [60, 160, 260, 360], i;
    for (i = 0; i < SWATCHES.length; i++) {
      var g = G(motion({}, 'pop', 1 + (i > 2 ? 2 : i)), svg);
      if (i === 0) S('circle', { cx: xs[i], cy: 34, r: 30, fill: 'none', stroke: C.accent, 'stroke-width': 3.5 }, g);
      S('circle', { cx: xs[i], cy: 34, r: 24, fill: SWATCHES[i], stroke: i === 1 || i === 2 ? '#B4C3CF' : 'rgba(15,42,67,0.18)', 'stroke-width': 1.5 }, g);
    }
    if (name) T(name, { x: xs[0], y: 88, 'text-anchor': 'middle', fill: C.ink, 'font-size': 20, 'font-weight': 600 }, svg);
  }

  /* ---------- #diagram-privacy (slide 8) ---------- */
  function renderPrivacy(host) {
    var svg = mount(host, '0 0 620 210', 'diagram-svg');
    var lab = { device: labelOf(host, 'device'), cloud: labelOf(host, 'cloud'), arrow: labelOf(host, 'arrow') };
    /* on-device ring */
    S('ellipse', { cx: 110, cy: 88, rx: 104, ry: 76, fill: 'rgba(0,113,227,0.06)', stroke: C.accent, 'stroke-width': 3, 'stroke-dasharray': '9 7', 'data-motion': 'fade', 'data-motion-delay': '0' }, svg);
    /* laptop */
    var lap = G(motion({}, 'fade', 1), svg);
    S('rect', { x: 50, y: 40, width: 120, height: 76, rx: 9, fill: 'url(#g-screen)', stroke: C.ink, 'stroke-width': 3.5 }, lap);
    S('path', { d: 'M30 122H190A3 3 0 0 1 187 128H33A3 3 0 0 1 30 122Z', fill: 'url(#g-slab)', stroke: C.ink, 'stroke-width': 2.5 }, lap);
    /* padlock on screen */
    S('path', { d: 'M99 76V70A11 11 0 0 1 121 70V76', fill: 'none', stroke: C.ink, 'stroke-width': 4, 'stroke-linecap': 'round' }, lap);
    S('rect', { x: 92, y: 76, width: 36, height: 28, rx: 6, fill: C.ink }, lap);
    S('circle', { cx: 110, cy: 88, r: 4, fill: '#FFFFFF' }, lap);
    S('rect', { x: 108.4, y: 88, width: 3.2, height: 9, rx: 1.6, fill: '#FFFFFF' }, lap);
    /* arrow device -> cloud */
    arrow(svg, 222, 100, 430, 100, C.skyStrong, 4, motion({}, 'draw', 2));
    /* cloud: server stack */
    var cl = G(motion({}, 'pop', 3), svg);
    var y, k;
    for (k = 0; k < 3; k++) {
      y = 36 + k * 44;
      S('rect', { x: 448, y: y, width: 124, height: 36, rx: 10, fill: C.surface, stroke: C.skyStrong, 'stroke-width': 3.5 }, cl);
      S('circle', { cx: 468, cy: y + 18, r: 4.5, fill: C.sky }, cl);
      S('circle', { cx: 484, cy: y + 18, r: 4.5, fill: C.sky }, cl);
      S('line', { x1: 508, y1: y + 18, x2: 556, y2: y + 18, stroke: C.tier2, 'stroke-width': 5, 'stroke-linecap': 'round' }, cl);
    }
    /* labels */
    if (lab.arrow) T(lab.arrow, { x: 326, y: 80, 'text-anchor': 'middle', fill: C.ink2, 'font-size': 20, 'font-weight': 500 }, svg);
    if (lab.device) T(lab.device, { x: 110, y: 196, 'text-anchor': 'middle', fill: C.ink, 'font-size': 20, 'font-weight': 600 }, svg);
    if (lab.cloud) T(lab.cloud, { x: 510, y: 196, 'text-anchor': 'middle', fill: C.ink, 'font-size': 20, 'font-weight': 600 }, svg);
  }

  /* ---------- #diagram-audio (slide 10) ---------- */
  function renderAudio(host) {
    var svg = mount(host, '0 0 520 260', 'diagram-svg');
    var lab = { mics: labelOf(host, 'mics'), spatial: labelOf(host, 'spatial') };
    /* top: laptop display top edge + 3 mic dots + radiating arcs */
    var top = G(motion({}, 'fade', 0), svg);
    S('path', { d: 'M24 128V70A18 18 0 0 1 42 52H232A18 18 0 0 1 250 70V128', fill: 'url(#g-screen)', stroke: C.ink, 'stroke-width': 3.5, 'stroke-linecap': 'round' }, top);
    var mx = [96, 137, 178], i;
    for (i = 0; i < 3; i++) {
      var g = G(motion({}, 'pop', 1 + i), svg);
      S('circle', { cx: mx[i], cy: 66, r: 6, fill: C.skyStrong }, g);
      S('path', { d: 'M' + (mx[i] - 12) + ' 36A17 17 0 0 1 ' + (mx[i] + 12) + ' 36', fill: 'none', stroke: C.skyStrong, 'stroke-width': 3, 'stroke-linecap': 'round' }, g);
      S('path', { d: 'M' + (mx[i] - 19) + ' 24A26 26 0 0 1 ' + (mx[i] + 19) + ' 24', fill: 'none', stroke: C.sky, 'stroke-width': 3, 'stroke-linecap': 'round', opacity: 0.8 }, g);
    }
    /* bottom: concentric ellipses = 3-D soundstage */
    var st = G(motion({}, 'fade', 3), svg);
    var rx = [118, 82, 46], ry = [38, 26, 14], op = [0.35, 0.65, 1];
    for (i = 0; i < 3; i++) {
      S('ellipse', { cx: 137, cy: 212, rx: rx[i], ry: ry[i], fill: i === 2 ? 'rgba(47,110,158,0.14)' : 'none', stroke: C.skyStrong, 'stroke-width': 3, opacity: op[i] }, st);
    }
    S('circle', { cx: 137, cy: 212, r: 5, fill: C.ink }, st);
    /* labels */
    if (lab.mics) T(lab.mics, { x: 282, y: 100, fill: C.ink, 'font-size': 20, 'font-weight': 600 }, svg);
    if (lab.spatial) T(lab.spatial, { x: 282, y: 220, fill: C.ink, 'font-size': 20, 'font-weight': 600 }, svg);
  }

  /* ---------- #diagram-eco (slide 11): state classes toggled by CSS on data-state ---------- */
  function renderEco(host) {
    var svg = mount(host, '0 0 720 176', 'diagram-svg');
    var lab = {
      mac: labelOf(host, 'mac'), iphone: labelOf(host, 'iphone'), mirror: labelOf(host, 'mirror'),
      clipboard: labelOf(host, 'clipboard'), find: labelOf(host, 'find')
    };
    /* devices */
    var mac = G(motion({}, 'fade', 0), svg);
    S('rect', { x: 28, y: 14, width: 196, height: 112, rx: 10, fill: 'url(#g-screen)', stroke: C.ink, 'stroke-width': 3.5 }, mac);
    S('path', { d: 'M10 134H242A3 3 0 0 1 239 141H13A3 3 0 0 1 10 134Z', fill: 'url(#g-slab)', stroke: C.ink, 'stroke-width': 2.5 }, mac);
    var ph = G(motion({}, 'fade', 1), svg);
    S('rect', { x: 614, y: 8, width: 76, height: 132, rx: 16, fill: 'url(#g-screen)', stroke: C.ink, 'stroke-width': 3.5 }, ph);
    S('rect', { x: 640, y: 16, width: 24, height: 7, rx: 3.5, fill: C.ink }, ph);
    if (lab.mac) T(lab.mac, { x: 126, y: 170, 'text-anchor': 'middle', fill: C.ink2, 'font-size': 18, 'font-weight': 600 }, svg);
    if (lab.iphone) T(lab.iphone, { x: 652, y: 170, 'text-anchor': 'middle', fill: C.ink2, 'font-size': 18, 'font-weight': 600 }, svg);

    /* mirror: dashed phone-shaped frame on the Mac screen + two-way arrows */
    var m = G({ 'data-state-show': 'mirror' }, svg);
    S('rect', { x: 104, y: 28, width: 44, height: 84, rx: 9, fill: 'rgba(0,113,227,0.10)', stroke: C.accent, 'stroke-width': 3, 'stroke-dasharray': '7 5' }, m);
    arrow(m, 604, 58, 258, 58, C.accent, 4);
    arrow(m, 258, 92, 604, 92, C.accent, 4);
    if (lab.mirror) T(lab.mirror, { 'data-state-label': 'mirror', x: 430, y: 170, 'text-anchor': 'middle', fill: C.ink, 'font-size': 18, 'font-weight': 600 }, svg);

    /* clipboard: text lines travel phone -> Mac and land on the Mac screen */
    var c = G({ 'data-state-show': 'clipboard' }, svg);
    arrow(c, 604, 76, 258, 76, C.skyStrong, 4);
    var lines = [[404, 36, 62], [404, 48, 44], [404, 60, 54]], i;
    S('rect', { x: 394, y: 22, width: 92, height: 38, rx: 8, fill: C.surface, stroke: C.skyStrong, 'stroke-width': 3 }, c);
    for (i = 0; i < 3; i++) S('line', { x1: 406, y1: 32 + i * 9, x2: 406 + lines[i][2] + 8, y2: 32 + i * 9, stroke: C.sky, 'stroke-width': 4, 'stroke-linecap': 'round' }, c);
    for (i = 0; i < 3; i++) S('line', { x1: 52, y1: 52 + i * 12, x2: 52 + [112, 88, 100][i], y2: 52 + i * 12, stroke: C.skyStrong, 'stroke-width': 5, 'stroke-linecap': 'round' }, c);
    if (lab.clipboard) T(lab.clipboard, { 'data-state-label': 'clipboard', x: 430, y: 170, 'text-anchor': 'middle', fill: C.ink, 'font-size': 18, 'font-weight': 600 }, svg);

    /* find: concentric ping rings around a device dot + map pin */
    var f = G({ 'data-state-show': 'find' }, svg);
    var r = [52, 36, 20];
    for (i = 0; i < 3; i++) S('circle', { cx: 430, cy: 82, r: r[i], fill: i === 2 ? 'rgba(0,113,227,0.12)' : 'none', stroke: C.accent, 'stroke-width': 3, opacity: [0.35, 0.6, 1][i] }, f);
    S('circle', { cx: 430, cy: 82, r: 7, fill: C.accent }, f);
    S('path', { d: 'M512 52a14 14 0 0 1 14 14c0 11-14 28-14 28s-14-17-14-28a14 14 0 0 1 14-14Z', fill: C.surface, stroke: C.ink, 'stroke-width': 3 }, f);
    S('circle', { cx: 512, cy: 66, r: 4.5, fill: C.ink }, f);
    if (lab.find) T(lab.find, { 'data-state-label': 'find', x: 430, y: 170, 'text-anchor': 'middle', fill: C.ink, 'font-size': 18, 'font-weight': 600 }, svg);
  }

  /* ---------- #diagram-ports (slide 12): edge profiles of the real page-16 image, schematic ---------- */
  function renderPorts(host) {
    var svg = mount(host, '0 0 680 250', 'diagram-svg ports-svg');
    /* top slab: left edge with MagSafe + two Thunderbolt 4 ports (extends to the right) */
    var a = G(motion({}, 'fade', 0), svg);
    S('path', { d: 'M700 16H48A26 26 0 0 0 22 42V84A26 26 0 0 0 48 110H700Z', fill: 'url(#g-slab)', stroke: C.slabDark, 'stroke-width': 2 }, a);
    S('line', { x1: 24, y1: 38, x2: 700, y2: 38, stroke: C.ink, 'stroke-width': 3 }, a);
    S('path', { d: 'M84 110H190L182 120H92Z', fill: C.slabDark }, a);
    S('rect', { x: 60, y: 62, width: 124, height: 24, rx: 12, fill: '#E9F1F7', stroke: C.ink2, 'stroke-width': 2.5, 'data-port-shape': 'magsafe' }, svg);
    var i;
    for (i = 0; i < 5; i++) S('circle', { cx: 92 + i * 15, cy: 74, r: 2, fill: C.ink3 }, svg);
    S('rect', { x: 238, y: 62, width: 50, height: 24, rx: 12, fill: C.ink, stroke: C.ink, 'stroke-width': 2.5, 'data-port-shape': 'tb4' }, svg);
    S('rect', { x: 330, y: 62, width: 50, height: 24, rx: 12, fill: C.ink, stroke: C.ink, 'stroke-width': 2.5, 'data-port-shape': 'tb4' }, svg);
    /* bottom slab: right edge with headphone jack (extends to the left) */
    var b = G(motion({}, 'fade', 1), svg);
    S('path', { d: 'M-20 148H388A26 26 0 0 1 414 174V216A26 26 0 0 1 388 242H-20Z', fill: 'url(#g-slab)', stroke: C.slabDark, 'stroke-width': 2 }, b);
    S('line', { x1: -20, y1: 170, x2: 412, y2: 170, stroke: C.ink, 'stroke-width': 3 }, b);
    S('path', { d: 'M250 242H356L348 252H258Z', fill: C.slabDark }, b);
    S('circle', { cx: 300, cy: 204, r: 13, fill: C.ink, stroke: C.ink, 'stroke-width': 2.5, 'data-port-shape': 'audio' }, svg);
  }

  /* ---------- orchestration ---------- */
  var MAP = [
    ['.glyph[data-glyph]', renderGlyph],
    ['#swatch-row', renderSwatches],
    ['#diagram-privacy', renderPrivacy],
    ['#diagram-audio', renderAudio],
    ['#diagram-eco', renderEco],
    ['#diagram-ports', renderPorts]
  ];

  function safe(fn, host) {
    try { fn(host); } catch (e) { if (window.console && console.warn) console.warn('Visuals:', e && e.message); }
  }

  function render(target) {
    ensureDefs();
    var root = document, hosts, i, j;
    if (typeof target === 'string') target = document.getElementById(target);
    if (target && target.nodeType === 1) {
      for (i = 0; i < MAP.length; i++) { if (target.matches(MAP[i][0])) safe(MAP[i][1], target); }
      return;
    }
    for (i = 0; i < MAP.length; i++) {
      hosts = root.querySelectorAll(MAP[i][0]);
      for (j = 0; j < hosts.length; j++) safe(MAP[i][1], hosts[j]);
    }
  }

  window.Visuals = { render: render, swatches: SWATCHES };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { render(); });
  else render();
})();
