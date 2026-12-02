(function () {
  'use strict';
  var stage = document.getElementById('stage');
  var slides = Array.prototype.slice.call(stage.querySelectorAll('.slide'));
  var counter = document.getElementById('counter');
  var progress = document.getElementById('progress');
  var overview = document.getElementById('overview');
  var ovGrid = document.getElementById('ovGrid');
  var gridBtn = document.getElementById('gridBtn');
  var N = slides.length;
  var cur = 0;

  // 16:9 fit: keep the 1440x810 canvas crisp, scale to the window
  function fit() {
    var s = Math.min(window.innerWidth / 1440, window.innerHeight / 810);
    stage.style.setProperty('--s', s);
  }
  window.addEventListener('resize', fit);
  fit();

  function show(i, instant) {
    i = Math.max(0, Math.min(N - 1, i));
    cur = i;
    slides.forEach(function (el, k) {
      el.classList.toggle('active', k === i);
      el.classList.toggle('past', k < i);
      el.setAttribute('aria-hidden', k === i ? 'false' : 'true');
    });
    counter.textContent = (i + 1) + ' / ' + N;
    progress.style.width = ((i + 1) / N * 100) + '%';
    try { history.replaceState(null, '', '#' + (i + 1)); } catch (err) {}
    var cells = ovGrid.children;
    for (var c = 0; c < cells.length; c++) cells[c].classList.toggle('current', c === i);
  }
  function next() { if (cur < N - 1) show(cur + 1); }
  function prev() { if (cur > 0) show(cur - 1); }

  // overview grid (clones of the real slides, scaled down)
  function buildOverview() {
    ovGrid.innerHTML = '';
    slides.forEach(function (el, k) {
      var cell = document.createElement('button');
      cell.className = 'ov-cell';
      cell.setAttribute('aria-label', 'Go to slide ' + (k + 1));
      var clone = document.createElement('div');
      clone.className = 'clone';
      var copy = el.cloneNode(true);
      copy.removeAttribute('aria-hidden');
      copy.classList.add('active');
      clone.appendChild(copy);
      var n = document.createElement('span');
      n.className = 'ov-n';
      n.textContent = k + 1;
      cell.appendChild(clone);
      cell.appendChild(n);
      cell.addEventListener('click', function () { toggleOverview(false); show(k); });
      ovGrid.appendChild(cell);
    });
    scaleThumbs();
  }
  function scaleThumbs() {
    var cells = ovGrid.children;
    for (var c = 0; c < cells.length; c++) {
      var w = cells[c].clientWidth || 320;
      cells[c].firstChild.style.transform = 'scale(' + (w / 1440) + ')';
    }
  }
  function toggleOverview(force) {
    var open = typeof force === 'boolean' ? force : overview.hidden;
    overview.hidden = !open;
    gridBtn.setAttribute('aria-pressed', open ? 'true' : 'false');
    if (open) {
      scaleThumbs();
      var c = ovGrid.children[cur];
      if (c) c.focus({ preventScroll: false });
    }
  }
  window.addEventListener('resize', function () { if (!overview.hidden) scaleThumbs(); });

  document.getElementById('next').addEventListener('click', next);
  document.getElementById('prev').addEventListener('click', prev);
  gridBtn.addEventListener('click', function () { toggleOverview(); });

  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var open = !overview.hidden;
    switch (e.key) {
      case 'ArrowRight': case 'PageDown': case ' ':
        if (open) return; e.preventDefault(); next(); break;
      case 'ArrowLeft': case 'PageUp':
        if (open) return; e.preventDefault(); prev(); break;
      case 'Home': e.preventDefault(); show(0); break;
      case 'End': e.preventDefault(); show(N - 1); break;
      case 'g': case 'G': e.preventDefault(); toggleOverview(); break;
      case 'Escape': if (open) { e.preventDefault(); toggleOverview(false); } break;
    }
  });

  // touch swipe
  var tx = null;
  stage.addEventListener('touchstart', function (e) { tx = e.touches[0].clientX; }, { passive: true });
  stage.addEventListener('touchend', function (e) {
    if (tx === null) return;
    var dx = e.changedTouches[0].clientX - tx; tx = null;
    if (Math.abs(dx) > 50) { dx < 0 ? next() : prev(); }
  }, { passive: true });

  buildOverview();
  var start = parseInt((location.hash || '').replace('#', ''), 10);
  show(isNaN(start) ? 0 : start - 1);
})();
