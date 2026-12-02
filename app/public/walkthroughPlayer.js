/*
 * Audio-synced walkthrough. Plays the voice-over cues from /static/walkthrough/cues.json in order:
 * for each cue it switches tab, does the cue's on-screen action, spotlights the element, and plays
 * /static/walkthrough/audio/<cue id>.mp3. The audio's own end moves it on, so the sync is exact.
 * A cue whose audio is missing shows its line as a caption for the estimated reading time, so the
 * walkthrough works before the recordings exist.
 *
 * Safety: it only ever opens menus, dialogs and detail views. It never presses anything that
 * sends, saves or deletes; the pre-send summary it opens is closed with Cancel.
 *
 * The pure helpers are exported for unit tests; create() needs a browser.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WalkthroughPlayer = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var WPM = 150;

  /** Dialogs a cue may open, and the real button that opens each (so it is filled in properly). */
  var OPENERS = {
    newCampaign: '#campaignNew',
    wizard: '#newConnectionBtn',
    newList: '#newListBtn',
    newSession: '#newSessionBtn',
    inviteMember: '#newMemberBtn',
    newKnowledge: '#newKnowledgeBtn'
  };

  /** Never clicked by the player, whatever a cue says. */
  var FORBIDDEN = /confirmOk|campSave|campSend|inviteSend|Save\b|Delete|delete|digestTest|sysEmailTest|Dispatch|logout/;

  /** "open-modal:newList" → { type: 'open-modal', arg: 'newList' }. */
  function parseAction(action) {
    var s = String(action || 'spotlight');
    var i = s.indexOf(':');
    return i < 0 ? { type: s, arg: '' } : { type: s.slice(0, i), arg: s.slice(i + 1) };
  }

  function estimateSeconds(text, wpm) {
    var words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
    return Math.max(3, Math.round((words / (wpm || WPM)) * 60));
  }

  /** Flatten chapters into one playable list, dropping cues for tabs this person cannot open. */
  function playableCues(data, canSeeView) {
    var out = [];
    ((data && data.chapters) || []).forEach(function (ch, chIndex) {
      (ch.cues || []).forEach(function (c) {
        if (canSeeView && c.view && !canSeeView(c.view)) return;
        out.push({
          id: c.id, view: c.view, target: c.target, action: c.action || 'spotlight', text: c.text,
          chapter: ch.title, chapterIndex: chIndex
        });
      });
    });
    return out;
  }

  /** Whether a click target is safe for the player to press. */
  function safeToClick(selector) {
    return !FORBIDDEN.test(String(selector || ''));
  }

  function audioUrl(base, id) {
    return String(base || '').replace(/\/?$/, '/') + encodeURIComponent(id) + '.mp3';
  }

  /**
   * What to play for a cue, from audio/manifest.json (written by docs/voiceover/align-audio.mjs):
   *   { url }                — a recording of just this cue;
   *   { url, start, end }    — a slice of a chapter recording;
   *   null                   — no recording yet (show the caption instead).
   * Without a manifest, fall back to <base>/<id>.mp3 and let a 404 drop to captions.
   */
  function audioSource(manifest, base, id) {
    var root = String(base || '').replace(/\/?$/, '/');
    if (!manifest || !manifest.cues) return { url: audioUrl(base, id) };
    var entry = manifest.cues[id];
    if (!entry || !entry.file) return null;
    var url = root + String(entry.file).split('/').map(encodeURIComponent).join('/');
    if (typeof entry.start === 'number' && typeof entry.end === 'number' && entry.end > entry.start) {
      return { url: url, start: entry.start, end: entry.end };
    }
    return { url: url };
  }

  /* ------------------------------------------------------------------ browser player ---- */

  function create(hooks) {
    var state = { open: false, cues: [], index: 0, paused: false, captions: true, timer: null, remaining: 0, startedAt: 0, raf: 0, spot: null, token: 0, manifest: null, segEnd: null, segStart: 0 };
    var audio = typeof Audio === 'function' ? new Audio() : null;
    var rootEl, cutEl, capEl, chapterEl, countEl, playBtn, barFill;

    function el(tag, cls, html) {
      var e = document.createElement(tag);
      if (cls) e.className = cls;
      if (html !== undefined) e.innerHTML = html;
      return e;
    }

    function build() {
      if (rootEl) return;
      rootEl = el('div', 'walk');
      rootEl.setAttribute('role', 'dialog');
      rootEl.setAttribute('aria-label', 'Walkthrough');
      cutEl = el('div', 'walk__cut');
      var bar = el('div', 'walk__bar');
      bar.innerHTML =
        '<div class="walk__meta"><span class="walk__chapter"></span><span class="walk__count"></span></div>' +
        '<p class="walk__caption" aria-live="polite"></p>' +
        '<div class="walk__progress"><span></span></div>' +
        '<div class="walk__controls">' +
          '<button type="button" class="walk__btn" data-walk="prev" aria-label="Previous">&#9664;&#9664;</button>' +
          '<button type="button" class="walk__btn walk__btn--main" data-walk="play" aria-label="Pause">&#10074;&#10074;</button>' +
          '<button type="button" class="walk__btn" data-walk="next" aria-label="Next">&#9654;&#9654;</button>' +
          '<span class="walk__spacer"></span>' +
          '<button type="button" class="walk__btn walk__btn--text" data-walk="cc" aria-pressed="true">Captions</button>' +
          '<button type="button" class="walk__btn walk__btn--text" data-walk="close">Close</button>' +
        '</div>';
      rootEl.appendChild(cutEl);
      rootEl.appendChild(bar);
      capEl = bar.querySelector('.walk__caption');
      chapterEl = bar.querySelector('.walk__chapter');
      countEl = bar.querySelector('.walk__count');
      playBtn = bar.querySelector('[data-walk="play"]');
      barFill = bar.querySelector('.walk__progress span');

      bar.addEventListener('click', function (e) {
        var b = e.target.closest('[data-walk]');
        if (!b) return;
        var what = b.getAttribute('data-walk');
        if (what === 'prev') go(state.index - 1);
        else if (what === 'next') go(state.index + 1);
        else if (what === 'play') togglePause();
        else if (what === 'cc') {
          state.captions = !state.captions;
          b.setAttribute('aria-pressed', String(state.captions));
          rootEl.classList.toggle('walk--no-captions', !state.captions);
        } else if (what === 'close') stop();
      });
      // The page underneath must not be clicked while the walkthrough drives it.
      rootEl.addEventListener('click', function (e) { if (e.target === rootEl || e.target === cutEl) e.stopPropagation(); });
    }

    function onKey(e) {
      if (!state.open) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); }
      else if (e.key === ' ' && !(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName))) { e.preventDefault(); e.stopPropagation(); togglePause(); }
      else if (e.key === 'ArrowRight') { e.stopPropagation(); go(state.index + 1); }
      else if (e.key === 'ArrowLeft') { e.stopPropagation(); go(state.index - 1); }
    }

    function clearTiming() {
      if (state.timer) clearTimeout(state.timer);
      state.timer = null;
      if (audio) { audio.onended = null; audio.onerror = null; audio.ontimeupdate = null; try { audio.pause(); } catch (e) { /* ignore */ } }
    }

    function setPlayIcon() {
      playBtn.innerHTML = state.paused ? '&#9654;' : '&#10074;&#10074;';
      playBtn.setAttribute('aria-label', state.paused ? 'Play' : 'Pause');
    }

    function togglePause() {
      state.paused = !state.paused;
      setPlayIcon();
      var cue = state.cues[state.index];
      if (!cue) return;
      if (state.mode === 'audio' && audio) {
        if (state.paused) audio.pause();
        else {
          if (state.segEnd !== null && (audio.currentTime < state.segStart || audio.currentTime >= state.segEnd)) {
            try { audio.currentTime = state.segStart; } catch (e) { /* ignore */ }
          }
          audio.play().catch(function () { /* blocked: stays paused */ });
        }
      } else if (state.mode === 'timer') {
        if (state.paused) {
          clearTimeout(state.timer);
          state.remaining = Math.max(0, state.remaining - (Date.now() - state.startedAt));
        } else {
          runTimer(state.remaining);
        }
      } else if (!state.paused) {
        play(cue, state.token);
      }
    }

    function runTimer(ms) {
      state.startedAt = Date.now();
      state.remaining = ms;
      clearTimeout(state.timer);
      state.timer = setTimeout(function () { go(state.index + 1); }, ms);
    }

    /* ---- spotlight ---- */

    function visible(e) {
      if (!e) return false;
      var r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }

    function topModal() {
      var ids = hooks.openModalIds ? hooks.openModalIds() : [];
      for (var i = ids.length - 1; i >= 0; i--) {
        var m = document.querySelector('#' + ids[i] + ' .modal');
        if (visible(m)) return m;
      }
      return null;
    }

    function paint() {
      if (!state.open) return;
      if (state.mode === 'audio' && state.segEnd !== null && audio && !audio.paused && audio.currentTime >= state.segEnd) {
        audio.pause();
        var t = state.token;
        state.segEnd = null;
        state.timer = setTimeout(function () { if (t === state.token) go(state.index + 1); }, 350);
      }
      var target = state.spot;
      var rect = null;
      if (target && target.length) {
        target.forEach(function (t) {
          if (!visible(t)) return;
          var r = t.getBoundingClientRect();
          rect = rect
            ? { left: Math.min(rect.left, r.left), top: Math.min(rect.top, r.top), right: Math.max(rect.right, r.right), bottom: Math.max(rect.bottom, r.bottom) }
            : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        });
      }
      if (rect) {
        var pad = 6;
        cutEl.style.display = '';
        cutEl.style.left = (rect.left - pad) + 'px';
        cutEl.style.top = (rect.top - pad) + 'px';
        cutEl.style.width = (rect.right - rect.left + pad * 2) + 'px';
        cutEl.style.height = (rect.bottom - rect.top + pad * 2) + 'px';
      } else {
        cutEl.style.display = 'none';
      }
      rootEl.classList.toggle('walk--dim', !rect);
      state.raf = requestAnimationFrame(paint);
    }

    function spotlight(elements) {
      state.spot = elements.filter(Boolean);
      var first = state.spot[0];
      if (first && first.scrollIntoView) {
        try { first.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' }); } catch (e) { first.scrollIntoView(); }
      }
    }

    /** Resolve with the element once it exists and is visible, or null after `ms`. */
    function waitFor(selector, ms, token) {
      return new Promise(function (resolve) {
        var end = Date.now() + ms;
        (function check() {
          if (token !== state.token) return resolve(null);
          var found = null;
          try { found = document.querySelector(selector); } catch (e) { return resolve(null); }
          if (visible(found)) return resolve(found);
          if (Date.now() > end) return resolve(null);
          setTimeout(check, 80);
        })();
      });
    }

    /* ---- one cue ---- */

    function inOpenModal(selector) {
      var e = null;
      try { e = document.querySelector(selector); } catch (err) { return false; }
      return !!(e && e.closest('.backdrop.is-open'));
    }

    function stage(cue, token) {
      var act = parseAction(cue.action);
      if (hooks.closeMenus) hooks.closeMenus();

      // Stay inside a dialog the previous cue opened when this cue points into it; otherwise tidy up.
      var keepModal = act.type !== 'open-modal' && act.type !== 'click' && inOpenModal(cue.target);
      if (!keepModal && hooks.closeAllModals) hooks.closeAllModals();

      var section = document.getElementById('view-' + cue.view);
      if (!keepModal && section && section.hidden && hooks.showView) hooks.showView(cue.view);

      var delay = keepModal ? 0 : 250;
      return new Promise(function (r) { setTimeout(r, delay); }).then(function () {
        if (token !== state.token) return null;

        if (act.type === 'open-modal') {
          var opener = OPENERS[act.arg] && document.querySelector(OPENERS[act.arg]);
          if (opener && visible(opener)) opener.click();
          else if (hooks.openModal) hooks.openModal(act.arg);
          return waitFor(cue.target, 2500, token);
        }

        if (act.type === 'click') {
          var sel = act.arg || cue.target;
          if (!safeToClick(sel)) return waitFor(cue.target, 1500, token);
          return waitFor(sel, 2000, token).then(function (btn) {
            if (!btn || token !== state.token) return null;
            btn.click();
            return waitFor(cue.target, 3000, token).then(function (t) {
              // A click that opened a dialog: show the dialog rather than the button under it.
              return t && !t.closest('.backdrop.is-open') && topModal() ? topModal() : t;
            });
          });
        }

        if (act.type === 'open-menu') {
          return waitFor(cue.target, 2000, token).then(function (btn) {
            if (!btn || token !== state.token) return null;
            btn.click();
            var wrap = btn.closest('.menu-wrap');
            var menu = wrap && wrap.querySelector('.menu');
            return new Promise(function (r) { setTimeout(function () { r([btn, menu]); }, 120); });
          });
        }

        return waitFor(cue.target, 1500, token);
      }).then(function (found) {
        if (token !== state.token) return;
        var list = Array.isArray(found) ? found : [found];
        if (!list[0]) {
          // Nothing to point at (an empty list, a role without that button): show the dialog or the page heading.
          var modal = topModal();
          var head = section && section.querySelector('.page-head');
          list = [modal || head];
        }
        spotlight(list);
      });
    }

    function play(cue, token) {
      state.mode = null;
      state.segEnd = null;
      var fallback = function () {
        if (token !== state.token) return;
        state.mode = 'timer';
        state.segEnd = null;
        if (!state.paused) runTimer(estimateSeconds(cue.text) * 1000 + 600);
      };
      var src = audioSource(state.manifest, hooks.audioBase, cue.id);
      if (!audio || !src) return fallback();

      var from = typeof src.start === 'number' ? src.start : 0;
      var span = typeof src.end === 'number' ? src.end - from : 0;
      audio.onended = function () { if (token === state.token) state.timer = setTimeout(function () { go(state.index + 1); }, 450); };
      audio.onerror = fallback;
      audio.ontimeupdate = function () {
        if (token !== state.token) return;
        var len = span || audio.duration;
        if (!len) return;
        var done = Math.min(1, Math.max(0, (audio.currentTime - from) / len));
        barFill.style.width = ((state.index + done) / state.cues.length * 100) + '%';
      };

      // A chapter file is loaded once and then sliced: only reload when the file changes.
      var absolute = new URL(src.url, window.location.href).href;
      if (audio.src !== absolute) audio.src = src.url;
      state.mode = 'audio';
      state.segEnd = typeof src.end === 'number' ? src.end : null;
      state.segStart = from;

      var begin = function () {
        if (token !== state.token) return;
        try { audio.currentTime = from; } catch (e) { /* not seekable yet */ }
        if (state.paused) return;
        audio.play().catch(function (err) {
          if (token !== state.token) return;
          // Autoplay blocked (no click yet): wait for Play. Any other failure: caption mode.
          if (err && err.name === 'NotAllowedError') { state.paused = true; setPlayIcon(); }
          else fallback();
        });
      };
      if (audio.readyState >= 1) begin();
      else audio.addEventListener('loadedmetadata', function once() { audio.removeEventListener('loadedmetadata', once); begin(); });
    }

    function go(index) {
      if (!state.open) return;
      if (index < 0) index = 0;
      if (index >= state.cues.length) { stop(); return; }
      clearTiming();
      state.index = index;
      state.token += 1;
      var token = state.token;
      var cue = state.cues[index];

      chapterEl.textContent = cue.chapter;
      countEl.textContent = (index + 1) + ' / ' + state.cues.length;
      capEl.textContent = cue.text;
      barFill.style.width = (index / state.cues.length * 100) + '%';
      rootEl.querySelector('[data-walk="prev"]').disabled = index === 0;

      stage(cue, token).then(function () {
        if (token === state.token) play(cue, token);
      });
    }

    function start(opts) {
      opts = opts || {};
      build();
      if (hooks.beforeStart) hooks.beforeStart();
      var manifest = hooks.manifestUrl
        ? fetch(hooks.manifestUrl, { credentials: 'same-origin', cache: 'no-cache' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .catch(function () { return null; })
        : Promise.resolve(null);
      return Promise.all([
        fetch(hooks.cuesUrl, { credentials: 'same-origin' })
          .then(function (r) { if (!r.ok) throw new Error('walkthrough script not found'); return r.json(); }),
        manifest
      ])
        .then(function (both) {
          var data = both[0];
          state.manifest = both[1];
          state.cues = playableCues(data, hooks.canSeeView);
          if (!state.cues.length) throw new Error('nothing to show');
          state.open = true;
          state.paused = !!opts.paused;
          setPlayIcon();
          document.body.appendChild(rootEl);
          document.body.classList.add('walk-open');
          document.addEventListener('keydown', onKey, true);
          cancelAnimationFrame(state.raf);
          paint();
          var at = 0;
          if (opts.from) state.cues.forEach(function (c, i) { if (c.id === opts.from) at = i; });
          go(at);
        });
    }

    function stop() {
      if (!state.open) return;
      state.open = false;
      state.token += 1;
      clearTiming();
      cancelAnimationFrame(state.raf);
      document.removeEventListener('keydown', onKey, true);
      document.body.classList.remove('walk-open');
      if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
      if (hooks.closeMenus) hooks.closeMenus();
      if (hooks.closeAllModals) hooks.closeAllModals();
      if (hooks.afterStop) hooks.afterStop();
    }

    return {
      start: start,
      stop: stop,
      isOpen: function () { return state.open; },
      _state: state
    };
  }

  return {
    create: create,
    parseAction: parseAction,
    estimateSeconds: estimateSeconds,
    playableCues: playableCues,
    safeToClick: safeToClick,
    audioUrl: audioUrl,
    audioSource: audioSource,
    OPENERS: OPENERS
  };
});
