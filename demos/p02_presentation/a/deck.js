(function () {
  'use strict';
  var stage = document.getElementById('stage');
  var slides = Array.prototype.slice.call(stage.querySelectorAll('.slide'));
  var N = slides.length;
  var counter = document.getElementById('counter');
  var bar = document.querySelector('#progress i');
  var overview = document.getElementById('overview');
  var gridBtn = document.getElementById('grid');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var cur = -1;

  /* ---- fit 1440×810 stage to the window ---- */
  function fit() {
    var s = Math.min(window.innerWidth / 1440, window.innerHeight / 810);
    stage.style.transform = s === 1 ? 'none' : 'scale(' + s + ')';
  }
  window.addEventListener('resize', fit);
  fit();

  /* ---- count-up numbers (final value is already in the markup) ---- */
  function countUp(root) {
    var nodes = root.querySelectorAll('.cnt');
    Array.prototype.forEach.call(nodes, function (el) {
      var end = parseFloat(el.getAttribute('data-count'));
      var suf = el.getAttribute('data-suffix') || '';
      if (reduce.matches || isNaN(end)) { el.textContent = end + suf; return; }
      var t0 = null, dur = 420;
      function step(t) {
        if (t0 === null) t0 = t;
        var p = Math.min(1, (t - t0) / dur);
        var e = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(end * e) + suf;
        if (p < 1) requestAnimationFrame(step); else el.textContent = end + suf;
      }
      el.textContent = '0' + suf;
      requestAnimationFrame(step);
    });
  }

  function show(i, replay) {
    i = Math.max(0, Math.min(N - 1, i));
    if (i === cur && !replay) return;
    stage.style.setProperty('--dir', cur >= 0 && i < cur ? -1 : 1);
    if (cur >= 0) slides[cur].classList.remove('active');
    cur = i;
    var s = slides[i];
    // force a reflow so entrance transitions restart when revisiting
    void s.offsetWidth;
    s.classList.add('active');
    countUp(s);
    counter.textContent = (i + 1) + ' / ' + N;
    bar.style.width = ((i + 1) / N * 100) + '%';
    document.title = 'MacBook Air (M4) — ' + (i + 1) + ' / ' + N;
    if (location.hash !== '#' + (i + 1)) history.replaceState(null, '', '#' + (i + 1));
    var cs = overview.querySelectorAll('button');
    Array.prototype.forEach.call(cs, function (b, k) { b.classList.toggle('cur', k === i); });
  }
  function next() { show(cur + 1); }
  function prev() { show(cur - 1); }

  /* ---- overview grid ---- */
  function buildOverview() {
    var g = document.createElement('div');
    g.className = 'grid';
    slides.forEach(function (sl, k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.style.setProperty('--i', k);
      b.setAttribute('aria-label', 'Go to slide ' + (k + 1));
      var th = document.createElement('div');
      th.className = 'thumb';
      var c = sl.cloneNode(true);
      c.classList.remove('active'); c.classList.add('static');
      th.appendChild(c);
      b.appendChild(th);
      var n = document.createElement('span');
      n.className = 'num'; n.textContent = k + 1;
      b.appendChild(n);
      b.addEventListener('click', function () { toggleOverview(false); show(k); });
      g.appendChild(b);
    });
    overview.appendChild(g);
    scaleThumbs();
  }
  function scaleThumbs() {
    var first = overview.querySelector('button');
    if (!first) return;
    var w = first.getBoundingClientRect().width;
    if (!w) return;
    var s = w / 1440;
    Array.prototype.forEach.call(overview.querySelectorAll('.thumb'), function (t) { t.style.transform = 'scale(' + s + ')'; });
  }
  function toggleOverview(force) {
    var open = typeof force === 'boolean' ? force : overview.hidden;
    overview.hidden = !open;
    gridBtn.setAttribute('aria-pressed', open ? 'true' : 'false');
    if (open) {
      scaleThumbs();
      var c = overview.querySelector('button.cur'); if (c) c.focus({ preventScroll: false });
    }
  }
  window.addEventListener('resize', function () { if (!overview.hidden) scaleThumbs(); });
  buildOverview();

  /* ---- input ---- */
  function press(fn) { return function (e) { fn(); if (e.detail > 0) e.currentTarget.blur(); }; }
  document.getElementById('next').addEventListener('click', press(next));
  document.getElementById('prev').addEventListener('click', press(prev));
  gridBtn.addEventListener('click', press(function () { toggleOverview(); }));
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key;
    if (!overview.hidden) {
      if (k === 'Escape' || k === 'g' || k === 'G') { e.preventDefault(); toggleOverview(false); }
      return;
    }
    if (k === 'ArrowRight' || k === 'PageDown' || k === ' ') { e.preventDefault(); next(); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { e.preventDefault(); prev(); }
    else if (k === 'Home') { e.preventDefault(); show(0); }
    else if (k === 'End') { e.preventDefault(); show(N - 1); }
    else if (k === 'g' || k === 'G' || k === 'Escape') { e.preventDefault(); toggleOverview(true); }
  });
  var tx = null;
  document.addEventListener('touchstart', function (e) { tx = e.touches[0].clientX; }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (tx === null || !overview.hidden) return;
    var dx = e.changedTouches[0].clientX - tx; tx = null;
    if (Math.abs(dx) > 50) { dx < 0 ? next() : prev(); }
  }, { passive: true });
  window.addEventListener('hashchange', function () {
    var n = parseInt(location.hash.slice(1), 10);
    if (!isNaN(n)) show(n - 1);
  });

  var start = parseInt(location.hash.slice(1), 10);
  show(isNaN(start) ? 0 : start - 1, true);
})();
