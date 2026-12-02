/* motion.js — Worker D. Deck navigation, slide transitions, overview, interactive widgets.
   Vanilla ES2019, strict, one IIFE, no dependencies. Every node lookup is guarded (partial builds are fine). */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  root.classList.add('js');

  var W = 1440, H = 810;
  var STACK_MAX = 720;

  function $(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  var mql = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = !!(mql && mql.matches);
  function onRM(e) { reduced = !!e.matches; if (reduced) finishAllCounters(); }
  if (mql) {
    if (mql.addEventListener) mql.addEventListener('change', onRM);
    else if (mql.addListener) mql.addListener(onRM);
  }

  var slides = [];
  var index = 0;              // 1-based; 0 = not yet shown
  var count = 0;
  var stack = false;
  var overviewOpen = false;
  var overviewBuilt = false;
  var leaveTimers = [];

  /* ---------------------------------------------------------------- scaling */
  function applyScale() {
    var s = stack ? 1 : Math.min(window.innerWidth / W, window.innerHeight / H);
    s = Math.round(s * 10000) / 10000;
    root.style.setProperty('--stage-scale', String(s));
  }

  /* ---------------------------------------------------------------- counters */
  var counters = new Map(); // el -> {raf, timer}
  function finalText(el) {
    var f = el.getAttribute('data-count-final');
    if (f === null) { f = el.textContent; el.setAttribute('data-count-final', f); }
    return f;
  }
  function stopCounter(el) {
    var st = counters.get(el);
    if (st) {
      if (st.raf) cancelAnimationFrame(st.raf);
      if (st.timer) clearTimeout(st.timer);
      counters.delete(el);
    }
    el.textContent = finalText(el);
  }
  function finishAllCounters() {
    counters.forEach(function (_, el) { stopCounter(el); });
  }
  function runCounter(el, animate) {
    stopCounter(el);
    if (!animate) return;
    var target = parseFloat(el.getAttribute('data-count-to'));
    var fin = finalText(el);
    if (!isFinite(target) || !isFinite(parseFloat(fin))) return;
    var dp = (String(el.getAttribute('data-count-to')).split('.')[1] || '').length;
    var DELAY = 40, DUR = 360;
    var st = { raf: 0, timer: 0 };
    counters.set(el, st);
    el.textContent = (0).toFixed(dp);
    var t0 = 0;
    function frame(now) {
      if (!t0) t0 = now;
      var t = (now - t0) / DUR;
      if (t >= 1) { stopCounter(el); return; }
      var e = 1 - Math.pow(1 - t, 3);
      el.textContent = (target * e).toFixed(dp);
      st.raf = requestAnimationFrame(frame);
    }
    st.timer = setTimeout(function () { st.timer = 0; st.raf = requestAnimationFrame(frame); }, DELAY);
    // Safety net: if rAF is throttled, the final string is restored anyway.
    setTimeout(function () { if (counters.get(el) === st) stopCounter(el); }, DELAY + DUR + 80);
  }
  function countersFor(slide, animate) {
    $$('[data-motion="count"]', slide).forEach(function (el) { runCounter(el, animate); });
  }

  /* ---------------------------------------------------------------- UI sync */
  var elCur, elTotal, elProgress, elBar, btnPrev, btnNext, btnOv;

  function updateUI() {
    if (elCur) elCur.textContent = String(index);
    if (elTotal) elTotal.textContent = String(count);
    if (elProgress) {
      elProgress.setAttribute('aria-valuenow', String(index));
      elProgress.setAttribute('aria-valuemax', String(count));
    }
    if (elBar) elBar.style.transform = 'scaleX(' + (count > 1 ? (index - 1) / (count - 1) : 1) + ')';
    if (btnPrev) btnPrev.disabled = index <= 1;
    if (btnNext) btnNext.disabled = index >= count;
  }

  function hashFor(n) { return '#slide-' + (n < 10 ? '0' : '') + n; }
  function syncHash(n) {
    try {
      if (window.history && history.replaceState) history.replaceState(null, '', hashFor(n));
    } catch (e) { /* file:// or sandboxed */ }
  }

  /* ---------------------------------------------------------------- show slide */
  function clearLeaving() {
    leaveTimers.forEach(clearTimeout);
    leaveTimers = [];
  }

  function show(n, opts) {
    opts = opts || {};
    n = clamp(Math.round(n) || 1, 1, count || 1);
    if (!count || (n === index && !opts.force)) return;
    var oldSlide = slides[index - 1] || null;
    var newSlide = slides[n - 1];
    index = n;

    if (stack) {
      slides.forEach(function (s) { s.classList.toggle('is-active', s === newSlide); });
      if (!opts.fromScroll && newSlide && newSlide.scrollIntoView) {
        newSlide.scrollIntoView({ block: 'start' });
      }
    } else {
      clearLeaving();
      slides.forEach(function (s) {
        if (s !== newSlide && s !== oldSlide) s.classList.remove('is-active', 'is-leaving');
      });
      if (oldSlide && oldSlide !== newSlide) {
        $$('[data-motion="count"]', oldSlide).forEach(stopCounter);
        oldSlide.classList.remove('is-active');
        if (reduced || opts.instant) {
          oldSlide.classList.remove('is-leaving');
        } else {
          oldSlide.classList.add('is-leaving');
          var done = function () { oldSlide.classList.remove('is-leaving'); };
          oldSlide.addEventListener('animationend', function h(e) {
            if (e.target !== oldSlide) return;
            oldSlide.removeEventListener('animationend', h);
            done();
          });
          leaveTimers.push(setTimeout(done, 200));
        }
      }
      if (newSlide.classList.contains('is-leaving')) {
        // re-activated mid-fade: restart its entry animations
        newSlide.classList.remove('is-leaving');
        newSlide.style.display = 'none';
        void newSlide.offsetWidth;
        newSlide.style.display = '';
      }
      newSlide.classList.add('is-active');
    }

    countersFor(newSlide, !(reduced || stack || opts.instant));
    positionIndicator(true);
    updateUI();
    if (!opts.noHash) syncHash(n);
    try {
      doc.dispatchEvent(new CustomEvent('deck:change', { detail: { index: n, id: newSlide.id } }));
    } catch (e) { /* old browsers */ }
  }

  function go(n) { show(n); }
  function next() { show(index + 1); }
  function prev() { show(index - 1); }

  /* ---------------------------------------------------------------- mode (stage / stack) */
  function applyMode() {
    var want = window.innerWidth <= STACK_MAX;
    var changed = want !== stack;
    stack = want;
    doc.body.classList.toggle('is-stack', stack);
    if (changed) {
      clearLeaving();
      slides.forEach(function (s) {
        s.classList.remove('is-leaving');
        s.classList.toggle('is-static', stack);
        s.classList.toggle('is-active', s === slides[index - 1]);
      });
      if (stack) {
        slides.forEach(function (s) { countersFor(s, false); });
      } else if (slides[index - 1]) {
        slides[index - 1].classList.add('is-active');
      }
    }
    applyScale();
  }

  var scrollTick = false;
  function onScrollStack() {
    if (!stack || scrollTick) return;
    scrollTick = true;
    requestAnimationFrame(function () {
      scrollTick = false;
      var best = index, lim = window.innerHeight * 0.4;
      for (var i = 0; i < slides.length; i++) {
        if (slides[i].getBoundingClientRect().top <= lim) best = i + 1;
      }
      if (best !== index) show(best, { fromScroll: true });
    });
  }

  /* ---------------------------------------------------------------- overview */
  var ovEl, ovGrid, ovClose;

  function buildOverview() {
    if (overviewBuilt || !ovGrid) return;
    overviewBuilt = true;
    ovGrid.textContent = '';
    slides.forEach(function (s, i) {
      var n = i + 1;
      var clone = s.cloneNode(true);
      /* ids are kept on purpose: layout CSS is keyed by #slide-NN and widget ids. The original
         slides come first in document order, so $('#id') lookups still resolve to them. */
      $$('[aria-controls],[aria-labelledby]', clone).forEach(function (x) {
        x.removeAttribute('aria-controls'); x.removeAttribute('aria-labelledby');
      });
      $$('[data-motion="count"]', clone).forEach(function (x) {
        var f = x.getAttribute('data-count-final');
        if (f !== null) x.textContent = f;
      });
      clone.classList.remove('is-active', 'is-leaving');
      clone.classList.add('is-static');
      clone.setAttribute('inert', '');
      clone.setAttribute('aria-hidden', 'true');

      var li = doc.createElement('li');
      li.style.setProperty('--i', String(i));
      var b = doc.createElement('button');
      b.type = 'button';
      b.className = 'ov-thumb';
      b.setAttribute('data-go', String(n));
      var t = $('.title', s);
      b.setAttribute('aria-label', n + (t ? '. ' + t.textContent.trim() : ''));
      var frame = doc.createElement('span');
      frame.className = 'ov-frame';
      frame.appendChild(clone);
      var num = doc.createElement('span');
      num.className = 'ov-num';
      num.setAttribute('aria-hidden', 'true');
      num.textContent = String(n);
      b.appendChild(frame);
      b.appendChild(num);
      li.appendChild(b);
      ovGrid.appendChild(li);
    });
  }

  function sizeThumbs() {
    if (!ovGrid) return;
    var f = $('.ov-frame', ovGrid);
    if (!f) return;
    var w = f.clientWidth;
    if (w > 0) ovGrid.style.setProperty('--ov-scale', String(Math.round(w / W * 10000) / 10000));
  }

  function thumbs() { return ovGrid ? $$('.ov-thumb', ovGrid) : []; }

  function openOverview() {
    if (!ovEl || overviewOpen) return;
    buildOverview();
    overviewOpen = true;
    ovEl.hidden = false;
    doc.body.classList.add('is-overview');
    if (btnOv) btnOv.setAttribute('aria-expanded', 'true');
    var sf = $('#stage-frame');
    if (sf) sf.setAttribute('inert', '');
    thumbs().forEach(function (t, i) {
      if (i + 1 === index) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current');
    });
    sizeThumbs();
    var cur = thumbs()[index - 1];
    if (cur && cur.focus) cur.focus();
  }

  function closeOverview(restoreFocus) {
    if (!ovEl || !overviewOpen) return;
    overviewOpen = false;
    ovEl.hidden = true;
    doc.body.classList.remove('is-overview');
    if (btnOv) btnOv.setAttribute('aria-expanded', 'false');
    var sf = $('#stage-frame');
    if (sf) sf.removeAttribute('inert');
    if (restoreFocus !== false && btnOv && btnOv.focus) btnOv.focus();
  }

  function toggleOverview(force) {
    var want = typeof force === 'boolean' ? force : !overviewOpen;
    if (want) openOverview(); else closeOverview();
  }

  /* ---------------------------------------------------------------- keyboard */
  function isTextEntry(t) {
    if (!t || !t.closest) return false;
    return !!t.closest('input,textarea,select,[contenteditable="true"]');
  }
  function isControl(t) {
    return !!(t && t.closest && t.closest('button,a[href],input,select,textarea,summary,[role="tab"],[role="radio"],[role="button"]'));
  }

  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTextEntry(e.target)) return;
    var k = e.key;

    if (k === 'g' || k === 'G') {
      e.preventDefault();
      toggleOverview();
      return;
    }

    if (overviewOpen) {
      var ts = thumbs();
      var ci = ts.indexOf(doc.activeElement);
      var ni = -1;
      if (k === 'Escape') { e.preventDefault(); closeOverview(); return; }
      if (k === 'ArrowRight') ni = ci < 0 ? index - 1 : ci + 1;
      else if (k === 'ArrowLeft') ni = ci < 0 ? index - 1 : ci - 1;
      else if (k === 'ArrowDown') ni = ci < 0 ? index - 1 : ci + 4;
      else if (k === 'ArrowUp') ni = ci < 0 ? index - 1 : ci - 4;
      else if (k === 'Home') ni = 0;
      else if (k === 'End') ni = ts.length - 1;
      if (ni >= 0 && ts.length) {
        e.preventDefault();
        ts[clamp(ni, 0, ts.length - 1)].focus();
      }
      return;
    }

    switch (k) {
      case 'ArrowRight':
        e.preventDefault(); next(); break;
      case 'ArrowLeft':
        e.preventDefault(); prev(); break;
      case 'PageDown':
        if (stack) return;
        e.preventDefault(); next(); break;
      case 'PageUp':
        if (stack) return;
        e.preventDefault(); prev(); break;
      case ' ':
      case 'Spacebar':
        if (stack || isControl(e.target)) return;
        e.preventDefault(); if (e.shiftKey) prev(); else next(); break;
      case 'Enter':
        if (stack || isControl(e.target)) return;
        e.preventDefault(); next(); break;
      case 'Home':
        if (stack) return;
        e.preventDefault(); go(1); break;
      case 'End':
        if (stack) return;
        e.preventDefault(); go(count); break;
      default:
    }
  }

  /* ---------------------------------------------------------------- size toggle (slide 5) */
  var sizeState = '13';
  function setSize(size, focusSeg) {
    sizeState = size;
    var segs = $$('#size-toggle .seg[data-size]');
    segs.forEach(function (s) {
      var on = s.getAttribute('data-size') === size;
      s.setAttribute('aria-checked', on ? 'true' : 'false');
      s.tabIndex = on ? 0 : -1;
      if (on && focusSeg && s.focus) s.focus();
    });
    $$('.size-card[data-size-card]').forEach(function (c) {
      c.classList.toggle('is-focus', c.getAttribute('data-size-card') === size);
    });
    $$('#chart-sizes .chart-row[data-row]').forEach(function (r) {
      r.classList.toggle('is-focus', r.getAttribute('data-row') === 'm' + size);
    });
    var v = $('#vis-s05');
    if (v) v.setAttribute('data-size-active', size);
  }
  function initSize() {
    var grp = $('#size-toggle');
    if (!grp) return;
    grp.addEventListener('click', function (e) {
      var s = e.target.closest ? e.target.closest('.seg[data-size]') : null;
      if (s) setSize(s.getAttribute('data-size'), false);
    });
    grp.addEventListener('keydown', function (e) {
      var segs = $$('.seg[data-size]', grp);
      if (!segs.length) return;
      var i = segs.findIndex(function (s) { return s.getAttribute('aria-checked') === 'true'; });
      if (i < 0) i = 0;
      var ni = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') ni = (i + 1) % segs.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ni = (i - 1 + segs.length) % segs.length;
      else if (e.key === 'Home') ni = 0;
      else if (e.key === 'End') ni = segs.length - 1;
      if (ni < 0) return;
      e.preventDefault();
      e.stopPropagation();
      setSize(segs[ni].getAttribute('data-size'), true);
    });
    setSize(sizeState, false);
  }

  /* ---------------------------------------------------------------- eco tabs (slide 11) */
  var tabIndicator = null;
  function positionIndicator(instant) {
    var list = $('#eco-tabs');
    if (!list) return;
    var sel = $('[role="tab"][aria-selected="true"]', list);
    if (!sel || !sel.offsetWidth) return; // slide not displayed: measure on next activation
    if (!tabIndicator) {
      tabIndicator = doc.createElement('span');
      tabIndicator.className = 'tab-indicator';
      tabIndicator.setAttribute('aria-hidden', 'true');
      list.appendChild(tabIndicator);
      instant = true;
    }
    if (instant) tabIndicator.classList.add('is-instant');
    tabIndicator.style.setProperty('--x', sel.offsetLeft + 'px');
    tabIndicator.style.setProperty('--y', (sel.offsetTop + sel.offsetHeight - 3) + 'px');
    tabIndicator.style.setProperty('--w', String(sel.offsetWidth));
    if (instant) {
      void tabIndicator.offsetWidth;
      tabIndicator.classList.remove('is-instant');
    }
  }
  function setTab(name, focusTab) {
    var list = $('#eco-tabs');
    if (!list) return;
    $$('[role="tab"][data-tab]', list).forEach(function (t) {
      var on = t.getAttribute('data-tab') === name;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
      if (on && focusTab && t.focus) t.focus();
    });
    $$('[data-tab-panel]').forEach(function (p) {
      p.hidden = p.getAttribute('data-tab-panel') !== name;
    });
    var d = $('#diagram-eco');
    if (d) d.setAttribute('data-state', name);
    positionIndicator(false);
  }
  function initTabs() {
    var list = $('#eco-tabs');
    if (!list) return;
    list.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[role="tab"][data-tab]') : null;
      if (t) setTab(t.getAttribute('data-tab'), false);
    });
    list.addEventListener('keydown', function (e) {
      var tabs = $$('[role="tab"][data-tab]', list);
      if (!tabs.length) return;
      var i = tabs.findIndex(function (t) { return t.getAttribute('aria-selected') === 'true'; });
      if (i < 0) i = 0;
      var ni = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') ni = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') ni = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') ni = 0;
      else if (e.key === 'End') ni = tabs.length - 1;
      if (ni < 0) return;
      e.preventDefault();
      e.stopPropagation();
      setTab(tabs[ni].getAttribute('data-tab'), true);
    });
    var cur = $('[role="tab"][aria-selected="true"]', list);
    setTab(cur ? cur.getAttribute('data-tab') : 'mirror', false);
  }

  /* ---------------------------------------------------------------- port chips (slide 12) */
  var portFlags = {}; // port -> {hover, focus, sticky}
  function applyPort(port) {
    var f = portFlags[port] || {};
    var hot = !!(f.hover || f.focus || f.sticky);
    $$('.port-chip[data-port="' + port + '"], [data-port-shape="' + port + '"]').forEach(function (el) {
      el.classList.toggle('is-hot', hot);
    });
  }
  function setPortFlag(el, flag, val) {
    var port = el.getAttribute('data-port') || el.getAttribute('data-port-shape');
    if (!port) return;
    (portFlags[port] = portFlags[port] || {})[flag] = val;
    applyPort(port);
  }
  function portTarget(t) {
    return t && t.closest ? t.closest('.port-chip[data-port], [data-port-shape]') : null;
  }
  function initPorts() {
    doc.addEventListener('mouseover', function (e) {
      var el = portTarget(e.target);
      if (el && !(e.relatedTarget && el.contains(e.relatedTarget))) setPortFlag(el, 'hover', true);
    });
    doc.addEventListener('mouseout', function (e) {
      var el = portTarget(e.target);
      if (el && !(e.relatedTarget && el.contains(e.relatedTarget))) setPortFlag(el, 'hover', false);
    });
    doc.addEventListener('focusin', function (e) {
      var el = portTarget(e.target);
      if (el) setPortFlag(el, 'focus', true);
    });
    doc.addEventListener('focusout', function (e) {
      var el = portTarget(e.target);
      if (el) setPortFlag(el, 'focus', false);
    });
    doc.addEventListener('click', function (e) {
      var el = portTarget(e.target);
      if (!el) return;
      var port = el.getAttribute('data-port') || el.getAttribute('data-port-shape');
      var f = portFlags[port] = portFlags[port] || {};
      f.sticky = !f.sticky;
      applyPort(port);
    });
  }

  /* ---------------------------------------------------------------- touch swipe */
  function initTouch() {
    var stage = $('#stage');
    if (!stage) return;
    var sx = 0, sy = 0, tracking = false;
    stage.addEventListener('touchstart', function (e) {
      tracking = false;
      if (stack || overviewOpen || !e.touches || e.touches.length !== 1) return;
      if (e.target.closest && e.target.closest('#size-toggle,#eco-tabs,#overview')) return;
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; tracking = true;
    }, { passive: true });
    stage.addEventListener('touchend', function (e) {
      if (!tracking || !e.changedTouches || !e.changedTouches.length) return;
      tracking = false;
      var dx = e.changedTouches[0].clientX - sx;
      var dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) { if (dx < 0) next(); else prev(); }
    }, { passive: true });
  }

  /* ---------------------------------------------------------------- init */
  function parseHash() {
    var m = /^#(?:slide-)?(\d{1,2})$/.exec(window.location.hash || '');
    return m ? parseInt(m[1], 10) : 0;
  }

  function init() {
    slides = $$('#slides > .slide');
    if (!slides.length) slides = $$('.slide');
    count = slides.length;

    var deck = $('#deck');
    if (deck && !count) count = parseInt(deck.getAttribute('data-slide-count'), 10) || 0;

    elCur = $('#counter-cur'); elTotal = $('#counter-total');
    elProgress = $('#progress'); elBar = $('#progress-bar');
    btnPrev = $('#btn-prev'); btnNext = $('#btn-next'); btnOv = $('#btn-overview');
    ovEl = $('#overview'); ovGrid = $('#overview-grid'); ovClose = $('#btn-overview-close');

    // finalize counter strings before any animation can touch them
    $$('[data-motion="count"]').forEach(finalText);

    if (btnPrev) btnPrev.addEventListener('click', function () { prev(); });
    if (btnNext) btnNext.addEventListener('click', function () { next(); });
    if (btnOv) btnOv.addEventListener('click', function () { toggleOverview(); });
    if (ovClose) ovClose.addEventListener('click', function () { closeOverview(); });
    if (ovGrid) ovGrid.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-go]') : null;
      if (!t) return;
      var n = parseInt(t.getAttribute('data-go'), 10);
      closeOverview(false);
      show(n);
      if (btnOv && btnOv.focus && !stack) btnOv.focus();
    });

    doc.addEventListener('keydown', onKey);
    window.addEventListener('resize', function () {
      applyMode();
      if (overviewOpen) sizeThumbs();
      positionIndicator(true);
    });
    window.addEventListener('hashchange', function () {
      var n = parseHash();
      if (n) show(n);
    });
    window.addEventListener('scroll', onScrollStack, { passive: true });
    doc.addEventListener('scroll', onScrollStack, { passive: true, capture: true });
    if (doc.fonts && doc.fonts.ready && doc.fonts.ready.then) {
      doc.fonts.ready.then(function () { positionIndicator(true); }, function () {});
    }
    window.addEventListener('load', function () { positionIndicator(true); });

    initSize();
    initTabs();
    initPorts();
    initTouch();

    applyMode();
    var start = clamp(parseHash() || 1, 1, count || 1);
    if (count) show(start, { force: true, noHash: !parseHash() });
    if (stack && start > 1 && slides[start - 1]) slides[start - 1].scrollIntoView({ block: 'start' });
  }

  window.Deck = {
    go: go,
    next: next,
    prev: prev,
    toggleOverview: toggleOverview,
    get index() { return index; },
    get count() { return count; }
  };

  try {
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
    else init();
  } catch (err) {
    // Never leave the deck without a visible slide.
    if (window.console && console.error) console.error(err);
    var s1 = doc.querySelector('.slide');
    if (s1) s1.classList.add('is-active', 'is-static');
  }
})();
