  /* ---- AI settings ---- */
  var AI_DEFAULTS = null;

  function aiCard() {
    return '<div class="card"><h3 class="card__title">AI provider</h3>' +
      '<label class="field"><span class="field__label">Provider</span><select id="aiProvider">' +
        '<option value="openai">OpenAI</option>' +
        '<option value="claude">Claude (Anthropic)</option>' +
        '<option value="gemini">Gemini (Google)</option>' +
        '<option value="deepseek">DeepSeek</option>' +
        '<option value="custom">Custom (OpenAI-compatible)</option>' +
      '</select></label>' +
      '<label class="field"><span class="field__label">API key</span><input id="aiKey" type="password" placeholder="Leave blank to keep current" /></label>' +
      '<label class="field"><span class="field__label">Model</span><input id="aiModel" /></label>' +
      '<label class="field"><span class="field__label">Base URL</span><input id="aiBaseUrl" /></label>' +
      '<div class="conn__actions"><button class="btn btn--primary btn--sm" id="aiSave">Save</button> <button class="btn btn--ghost btn--sm" id="aiTest">Test</button></div>' +
      '<p class="muted" id="aiStatus"></p></div>';
  }

  function wireAi() {
    $('#aiProvider').addEventListener('change', function () {
      var d = (AI_DEFAULTS && AI_DEFAULTS[this.value]) || {};
      $('#aiModel').value = d.model || '';
      $('#aiModel').placeholder = d.model || '';
      $('#aiBaseUrl').value = d.baseUrl || '';
      $('#aiBaseUrl').placeholder = d.baseUrl || '';
    });
    $('#aiSave').addEventListener('click', saveAi);
    $('#aiTest').addEventListener('click', testAi);
  }

  function loadAiSettings() {
    return api('/api/ai/settings').then(function (d) {
      AI_DEFAULTS = d.defaults || {};
      if (d.configured) {
        $('#aiProvider').value = d.provider;
        $('#aiModel').value = d.model || '';
        $('#aiBaseUrl').value = d.baseUrl || '';
        $('#aiKey').placeholder = 'Current: ' + d.apiKeyMasked + ' (leave blank to keep)';
        $('#aiStatus').textContent = 'Configured (' + d.apiKeyMasked + ')';
      } else {
        $('#aiStatus').textContent = 'Not configured yet.';
      }
    }).catch(function () { $('#aiStatus').textContent = 'Could not load AI settings.'; });
  }

  function saveAi() {
    var provider = $('#aiProvider').value;
    var d = (AI_DEFAULTS && AI_DEFAULTS[provider]) || {};
    var body = {
      provider: provider,
      apiKey: $('#aiKey').value || undefined,
      model: $('#aiModel').value || d.model || undefined,
      baseUrl: $('#aiBaseUrl').value || d.baseUrl || undefined
    };
    withBusy($('#aiSave'), api('/api/ai/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
      .then(function (r) { $('#aiKey').value = ''; $('#aiStatus').textContent = 'Saved (' + (r.apiKeyMasked || '') + ')'; toast('AI settings saved', 'success'); })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function testAi() {
    $('#aiStatus').textContent = 'Testing…';
    withBusy($('#aiTest'), api('/api/ai/test', { method: 'POST' }))
      .then(function (d) { $('#aiStatus').textContent = 'Test OK — ' + d.reply; toast('AI test OK', 'success'); })
      .catch(function (e) { $('#aiStatus').textContent = 'Test failed — ' + e.message; toast(e.message, 'error'); });
  }

  /* ---- Modal helpers ---- */
  var openStack = [];
  // One saved origin per open modal. A single variable was enough until a dialog could be opened from
  // inside another one (confirm dialogs, campaign detail → automations): closing the inner dialog then
  // overwrote the outer dialog's origin, so the page underneath got focus back instead of the dialog.
  var focusStack = [];

  /**
   * Give every dialog the same three-part shell: fixed head, scrolling body, fixed foot.
   *
   * The markup predates this shell, so the wrapper is created once here instead of editing every
   * modal by hand. Moving nodes keeps listeners, ids and generated placeholders intact.
   */
  function ensureModalBody(modal) {
    if (!modal) return;
    var hasBody = Array.prototype.some.call(modal.children, function (child) {
      return child.classList.contains('modal__body');
    });
    if (hasBody) return;

    var head = null;
    var foot = null;
    Array.prototype.forEach.call(modal.children, function (child) {
      if (child.classList.contains('modal__head')) head = child;
      if (child.classList.contains('modal__foot')) foot = child;
    });

    var body = document.createElement('div');
    body.className = 'modal__body';
    var collecting = !head;
    Array.prototype.slice.call(modal.childNodes).forEach(function (node) {
      if (node === head) { collecting = true; return; }
      if (node === foot) { collecting = false; return; }
      if (collecting) body.appendChild(node);
    });

    if (foot) modal.insertBefore(body, foot);
    else modal.appendChild(body);
  }

  function openModal(id) {
    var el = $('#' + id);
    if (!el) return;
    var modal = el.querySelector('.modal');
    ensureModalBody(modal);
    if (modal) {
      var body = modal.querySelector('.modal__body');
      if (body) body.scrollTop = 0;
    }
    var origin = document.activeElement;
    focusStack.push(origin && origin !== document.body ? origin : null);
    el.hidden = false;
    requestAnimationFrame(function () {
      el.classList.add('is-open');
      var f = el.querySelector('button, [href], input, select, textarea');
      if (f) f.focus();
    });
    openStack.push(id);
    document.body.classList.add('no-scroll');
  }

  function closeModal(id) {
    var el = $('#' + id);
    if (!el) return;
    closeAllMenus();
    var wasOpen = openStack.indexOf(id) !== -1;
    el.classList.remove('is-open');
    setTimeout(function () { el.hidden = true; }, 160);
    openStack = openStack.filter(function (x) { return x !== id; });
    if (!openStack.length) document.body.classList.remove('no-scroll');
    // Only touch the stack for a modal that was actually open, so a stray close cannot swallow the
    // next dialog's origin.
    var back = wasOpen ? focusStack.pop() : null;
    if (back && document.contains(back) && typeof back.focus === 'function') back.focus();
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && openStack.length) { closeModal(openStack[openStack.length - 1]); return; }
    if (e.key === 'Tab' && openStack.length) {
      var el = $('#' + openStack[openStack.length - 1]);
      var f = el.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (!f.length) return;
      var first = f[0];
      var last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
    }
  });

  $$('[data-close]').forEach(function (b) {
    b.addEventListener('click', function () { closeModal(b.dataset.close); });
  });
  $$('.modal').forEach(ensureModalBody);
  $$('.backdrop').forEach(function (m) {
    m.addEventListener('click', function (e) {
      if (e.target === m) closeModal(m.id);
    });
  });

  function closeAllMenus() {
    $$('.menu.is-open').forEach(function (m) { m.classList.remove('is-open'); });
    var sessionMore = document.getElementById('sessionMore');
    if (sessionMore) sessionMore.setAttribute('aria-expanded', 'false');
  }
  function toggleMenu(btn) {
    var wrap = btn.closest('.menu-wrap');
    var menu = wrap && wrap.querySelector('.menu');
    if (!menu) return;
    var willOpen = !menu.classList.contains('is-open');
    closeAllMenus();
    if (willOpen) menu.classList.add('is-open');
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.menu-wrap')) closeAllMenus();
  });

  /**
   * opts.html — trusted markup for the body instead of plain text (callers escape their values).
   * opts.tone — 'danger' (default) or 'primary'. An empty okLabel shows only a Close button.
   */
  function confirmDialog(title, message, okLabel, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var old = $('#confirmBackdrop');
      if (old) old.remove();
      var bd = document.createElement('div');
      bd.className = 'backdrop';
      bd.id = 'confirmBackdrop';
      bd.innerHTML =
        '<div class="modal modal--sm" role="dialog" aria-modal="true" aria-labelledby="confirmTitle">' +
          '<div class="modal__head"><h2 class="modal__title" id="confirmTitle"></h2><button class="icon-btn" id="confirmX" aria-label="Close">&times;</button></div>' +
          '<p class="confirm__msg"></p>' +
          '<div class="modal__foot"><span class="spacer"></span>' +
            '<button class="btn btn--ghost" id="confirmCancel">Cancel</button>' +
            '<button class="btn btn--' + (opts.tone === 'primary' ? 'primary' : 'danger') + '" id="confirmOk"></button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(bd);
      bd.querySelector('#confirmTitle').textContent = title;
      var msgEl = bd.querySelector('.confirm__msg');
      if (opts.html) msgEl.outerHTML = '<div class="confirm__msg">' + opts.html + '</div>';
      else msgEl.textContent = message;
      var okBtn = bd.querySelector('#confirmOk');
      if (okLabel === '') { okBtn.hidden = true; bd.querySelector('#confirmCancel').textContent = 'Close'; }
      else okBtn.textContent = okLabel || 'Delete';
      var done = function (val) {
        closeModal('confirmBackdrop');
        setTimeout(function () { bd.remove(); }, 180);
        resolve(val);
      };
      bd.addEventListener('click', function (e) { if (e.target === bd) done(false); });
      bd.querySelector('#confirmOk').addEventListener('click', function () { done(true); });
      bd.querySelector('#confirmCancel').addEventListener('click', function () { done(false); });
      bd.querySelector('#confirmX').addEventListener('click', function () { done(false); });
      openModal('confirmBackdrop');
    });
  }

