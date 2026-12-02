(function () {
  var stage = document.getElementById('stage');
  var slides = Array.prototype.slice.call(document.querySelectorAll('.slide'));
  var N = slides.length;
  var counter = document.getElementById('counter');
  var progress = document.getElementById('progress');
  var overview = document.getElementById('overview');
  var grid = document.getElementById('ovGrid');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var cur = -1;
  var rafs = [];

  // stagger index for reveal animations (capped so content settles quickly)
  slides.forEach(function (s) {
    Array.prototype.forEach.call(s.querySelectorAll('.rv'), function (el, i) {
      el.style.setProperty('--i', Math.min(i, 5));
    });
  });

  function fit() {
    var s = Math.min(window.innerWidth / 1440, window.innerHeight / 810);
    stage.style.transform = 'scale(' + s + ')';
    stage.style.left = Math.round((window.innerWidth - 1440 * s) / 2) + 'px';
    stage.style.top = Math.round((window.innerHeight - 810 * s) / 2) + 'px';
  }

  function finalText(el) { return (el.dataset.pre || '') + el.dataset.count + (el.dataset.suf || ''); }

  // count numbers up in step with the bars and rings (same duration and easing family)
  function countUp(slide) {
    rafs.forEach(cancelAnimationFrame); rafs = [];
    Array.prototype.forEach.call(slide.querySelectorAll('[data-count]'), function (el) {
      var target = parseFloat(el.dataset.count);
      if (reduce) { el.textContent = finalText(el); return; }
      var t0 = null, delay = 80, dur = 340;
      el.textContent = (el.dataset.pre || '') + '0' + (el.dataset.suf || '');
      function step(ts) {
        if (t0 === null) t0 = ts;
        var p = Math.min(1, Math.max(0, (ts - t0 - delay) / dur));
        var e = 1 - Math.pow(1 - p, 3);
        el.textContent = (el.dataset.pre || '') + Math.round(target * e) + (el.dataset.suf || '');
        if (p < 1) rafs.push(requestAnimationFrame(step)); else el.textContent = finalText(el);
      }
      rafs.push(requestAnimationFrame(step));
    });
  }

  function show(n, noHash) {
    n = Math.max(0, Math.min(N - 1, n));
    if (n === cur) return;
    stage.setAttribute('data-dir', cur < 0 ? 'none' : (n > cur ? 'fwd' : 'back'));
    slides.forEach(function (s, i) {
      s.classList.toggle('active', i === n);
      s.setAttribute('aria-hidden', i === n ? 'false' : 'true');
    });
    cur = n;
    counter.textContent = (n + 1) + ' / ' + N;
    counter.classList.remove('tick'); void counter.offsetWidth; counter.classList.add('tick');
    progress.style.transform = 'scaleX(' + ((n + 1) / N) + ')';
    countUp(slides[n]);
    if (!noHash) history.replaceState(null, '', '#' + (n + 1));
  }

  function next() { show(cur + 1); }
  function prev() { show(cur - 1); }

  // overview grid
  function buildOverview() {
    grid.innerHTML = '';
    slides.forEach(function (s, i) {
      var b = document.createElement('button');
      b.className = 'ov-item' + (i === cur ? ' cur' : '');
      b.setAttribute('aria-label', 'Go to slide ' + (i + 1) + ': ' + (s.getAttribute('data-title') || ''));
      var num = document.createElement('span');
      num.className = 'num';
      num.textContent = i + 1;
      var sc = document.createElement('div');
      sc.className = 'scale';
      var clone = s.cloneNode(true);
      clone.classList.remove('active');
      Array.prototype.forEach.call(clone.querySelectorAll('[data-count]'), function (el) { el.textContent = finalText(el); });
      sc.appendChild(clone);
      b.appendChild(sc);
      b.appendChild(num);
      b.addEventListener('click', function () { closeOverview(); show(i); });
      grid.appendChild(b);
    });
    scaleThumbs();
  }
  function scaleThumbs() {
    Array.prototype.forEach.call(grid.querySelectorAll('.ov-item'), function (b) {
      b.querySelector('.scale').style.transform = 'scale(' + (b.clientWidth / 1440) + ')';
    });
  }
  function openOverview() {
    buildOverview();
    overview.classList.add('open');
    scaleThumbs();
    var c = grid.querySelector('.cur');
    if (c) { c.focus({ preventScroll: false }); }
  }
  function closeOverview() { overview.classList.remove('open'); }
  function toggleOverview() { overview.classList.contains('open') ? closeOverview() : openOverview(); }

  document.getElementById('prev').addEventListener('click', prev);
  document.getElementById('next').addEventListener('click', next);
  document.getElementById('grid').addEventListener('click', toggleOverview);
  document.getElementById('ovClose').addEventListener('click', closeOverview);

  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key;
    if (overview.classList.contains('open')) {
      if (k === 'Escape' || k === 'g' || k === 'G' || k === 'o' || k === 'O') { closeOverview(); e.preventDefault(); }
      return;
    }
    if (k === 'ArrowRight' || k === 'PageDown' || k === ' ') { next(); e.preventDefault(); }
    else if (k === 'ArrowLeft' || k === 'PageUp') { prev(); e.preventDefault(); }
    else if (k === 'Home') { show(0); e.preventDefault(); }
    else if (k === 'End') { show(N - 1); e.preventDefault(); }
    else if (k === 'g' || k === 'G' || k === 'o' || k === 'O') { toggleOverview(); }
  });

  window.addEventListener('resize', function () { fit(); if (overview.classList.contains('open')) scaleThumbs(); });
  window.addEventListener('hashchange', function () {
    var n = parseInt(location.hash.slice(1), 10);
    if (!isNaN(n) && n - 1 !== cur) show(n - 1, true);
  });

  fit();
  var start = parseInt(location.hash.slice(1), 10);
  show(isNaN(start) ? 0 : start - 1, true);
  window.__deck = { show: show, count: N };
})();
