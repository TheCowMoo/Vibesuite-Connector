(function () {
  'use strict';

  var state = { connections: [] };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return (s == null ? '' : String(s)).replace(/[&<>"]/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m];
    });
  }
  /* ---- Rich text editors ---- */
  var RICH_TAG_MAP = {
    B: 'b', STRONG: 'strong', I: 'i', EM: 'em', U: 'u',
    S: 's', STRIKE: 's', DEL: 's', BR: 'br', P: 'p', DIV: 'div',
    UL: 'ul', OL: 'ol', LI: 'li', A: 'a'
  };
  var RICH_DROP_TAGS = { SCRIPT: 1, STYLE: 1, IFRAME: 1, OBJECT: 1, EMBED: 1, TEMPLATE: 1, SVG: 1, MATH: 1 };
  var RICH_KNOWN_TAG_RE = /<\/?(?:b|strong|i|em|u|s|strike|del|br|p|div|ul|ol|li|a|span|script|style|iframe|object|embed|template|svg|math|img|h[1-6]|blockquote|hr)\b[^>]*>/i;
  var RICH_ENTITY_RE = /&(?:amp|lt|gt|quot|nbsp|#\d+|#x[0-9a-f]+);/i;

  function richHref(raw) {
    var href = String(raw || '').trim();
    if (/^(https?:\/\/|mailto:|tel:)/i.test(href)) return href;
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return '';
    if (/^\/\/[\w.-]+\.[a-z]{2,}(?:[/:?#]|$)/i.test(href)) return 'https:' + href;
    if (/^[\w.-]+\.[a-z]{2,}(?:[/:?#]|$)/i.test(href)) return 'https://' + href;
    return '';
  }

  function richSanitizeNode(node) {
    var out = document.createDocumentFragment();
    Array.prototype.slice.call(node.childNodes).forEach(function (child) {
      if (child.nodeType === 3) {
        out.appendChild(document.createTextNode(child.nodeValue));
        return;
      }
      if (child.nodeType !== 1) return;
      var tag = RICH_TAG_MAP[child.tagName];
      if (!tag) {
        if (!RICH_DROP_TAGS[child.tagName]) out.appendChild(richSanitizeNode(child));
        return;
      }
      if (tag === 'br') {
        out.appendChild(document.createElement('br'));
        return;
      }
      var clean = document.createElement(tag);
      if (tag === 'a') {
        var href = richHref(child.getAttribute('href'));
        if (!href) {
          out.appendChild(richSanitizeNode(child));
          return;
        }
        clean.setAttribute('href', href);
        clean.setAttribute('rel', 'noopener noreferrer');
      }
      clean.appendChild(richSanitizeNode(child));
      out.appendChild(clean);
    });
    return out;
  }

  function richSanitizeHtml(value) {
    var template = document.createElement('template');
    template.innerHTML = String(value || '');
    var wrap = document.createElement('div');
    wrap.appendChild(richSanitizeNode(template.content));
    return wrap.innerHTML;
  }

  function richPlainToHtml(value) {
    return String(value == null ? '' : value)
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map(function (line) { return esc(line); })
      .join('<br>');
  }

  function richValueToHtml(value) {
    var text = String(value == null ? '' : value);
    if (!text) return '';
    if (!RICH_KNOWN_TAG_RE.test(text) && !RICH_ENTITY_RE.test(text)) {
      return richPlainToHtml(text);
    }
    return richSanitizeHtml(text);
  }

  function richSetEmpty(editor) {
    editor.classList.toggle('is-empty', !editor.textContent.trim());
  }


  function richButton(command, label, title) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'rich-btn';
    button.dataset.richCmd = command;
    button.title = title;
    button.setAttribute('aria-label', title);
    button.innerHTML = label;
    return button;
  }

  function richToolbar() {
    var bar = document.createElement('div');
    bar.className = 'rich-toolbar';
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Text formatting');
    bar.appendChild(richButton('bold', '<strong>B</strong>', 'Bold'));
    bar.appendChild(richButton('italic', '<em>I</em>', 'Italic'));
    bar.appendChild(richButton('underline', '<u>U</u>', 'Underline'));
    bar.appendChild(richSeparator());
    bar.appendChild(richButton('insertUnorderedList', '• List', 'Bulleted list'));
    bar.appendChild(richButton('insertOrderedList', '1. List', 'Numbered list'));
    bar.appendChild(richSeparator());
    bar.appendChild(richButton('link', 'Link', 'Insert or edit link'));
    bar.appendChild(richButton('clear', 'Clear', 'Clear formatting'));
    bar.appendChild(richSeparator());
    bar.appendChild(richButton('undo', '↶', 'Undo'));
    bar.appendChild(richButton('redo', '↷', 'Redo'));
    return bar;
  }

  function richSeparator() {
    var separator = document.createElement('span');
    separator.className = 'rich-separator';
    separator.setAttribute('aria-hidden', 'true');
    return separator;
  }

  function richSync(textarea, editor, notify) {
    var html = editor.innerHTML;
    if (!editor.textContent.trim()) html = '';
    textarea.value = html;
    richSetEmpty(editor);
    if (notify) textarea.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function richSelection(editor) {
    var selection = window.getSelection();
    if (!selection || !selection.rangeCount) return null;
    var range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return null;
    return range.cloneRange();
  }

  function richRestoreSelection(editor, range) {
    editor.focus();
    if (!range) return;
    var selection = window.getSelection();
    if (!selection) return;
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function richInsertLink(editor) {
    var range = richSelection(editor);
    var raw = window.prompt('Link URL (https://, mailto:, or tel:)', 'https://');
    if (raw == null) return;
    var href = richHref(raw);
    if (!href) {
      toast('Use an http(s), mailto:, or tel: link', 'error');
      return;
    }
    richRestoreSelection(editor, range);
    if (!range || range.collapsed) {
      document.execCommand('insertHTML', false, '<a href="' + esc(href) + '">' + esc(href) + '</a>');
    } else {
      document.execCommand('createLink', false, href);
    }
    richSync(editor._richTextarea, editor, true);
  }

  function richApplyCommand(editor, command) {
    editor.focus();
    if (command === 'link') {
      richInsertLink(editor);
      return;
    }
    if (command === 'clear') {
      document.execCommand('removeFormat', false, null);
      document.execCommand('unlink', false, null);
    } else {
      document.execCommand(command, false, null);
    }
    richSync(editor._richTextarea, editor, true);
  }

  function enhanceRichTextarea(textarea) {
    if (!textarea || textarea.dataset.richReady === '1') return;
    var parent = textarea.parentNode;
    if (!parent) return;
    textarea.dataset.richReady = '1';

    var wrap = document.createElement('div');
    wrap.className = 'rich-wrap';
    var toolbar = richToolbar();
    var editor = document.createElement('div');
    editor.className = 'rich-editor';
    editor.contentEditable = 'true';
    editor.setAttribute('role', 'textbox');
    editor.setAttribute('aria-multiline', 'true');
    editor.setAttribute('aria-label', textarea.placeholder || 'Description');
    editor.dataset.placeholder = textarea.placeholder || '';
    var rows = Number(textarea.rows) || 3;
    editor.style.minHeight = Math.max(70, rows * 22) + 'px';
    editor._richTextarea = textarea;
    textarea._richEditor = editor;

    parent.insertBefore(wrap, textarea);
    wrap.appendChild(toolbar);
    wrap.appendChild(editor);
    wrap.appendChild(textarea);
    textarea.hidden = true;

    editor.innerHTML = richValueToHtml(textarea.value);
    textarea.value = editor.innerHTML;
    richSetEmpty(editor);

    editor.addEventListener('input', function () { richSync(textarea, editor, true); });
    editor.addEventListener('blur', function () { richSync(textarea, editor, true); });
    editor.addEventListener('paste', function (event) {
      event.preventDefault();
      var clipboard = event.clipboardData || window.clipboardData;
      var text = clipboard ? clipboard.getData('text/plain') : '';
      if (!text) return;
      if (!document.execCommand('insertText', false, text)) {
        document.execCommand('insertHTML', false, richPlainToHtml(text));
      }
      richSync(textarea, editor, true);
    });

    toolbar.addEventListener('mousedown', function (event) {
      if (event.target.closest('[data-rich-cmd]')) event.preventDefault();
    });
    toolbar.addEventListener('click', function (event) {
      var button = event.target.closest('[data-rich-cmd]');
      if (!button) return;
      richApplyCommand(editor, button.dataset.richCmd);
    });
  }

  function enhanceRichTextareas(root) {
    $$('textarea.rich-text:not([data-rich-ready])', root || document).forEach(enhanceRichTextarea);
  }

  /* ---- Hover help: a small "i" next to stats explains what the number means ---- */
  var infoPop = null;
  var infoPopFor = null;

  function infoTipHtml(text) {
    return '<button type="button" class="info-tip" data-info="' + esc(text) + '" aria-label="What this means: ' + esc(text) + '">i</button>';
  }

  /** Add an "i" to every table header and stat label the glossary knows, once per element. */
  function annotateStatHelp(root) {
    if (!window.StatHelp) return;
    $$('th, .summary__label, .stat > .stat__label:nth-child(2)', root || document).forEach(function (el) {
      if (el.dataset.helpDone) return;
      el.dataset.helpDone = '1';
      if (el.querySelector('.info-tip')) return;
      var text = window.StatHelp.helpFor(el.textContent);
      if (!text) return;
      el.removeAttribute('title');
      attachInfoTip(el, text);
    });
  }

  /** Append the "i", glued to the label's last word so it never wraps onto a line of its own. */
  function attachInfoTip(el, text) {
    var last = null;
    for (var n = el.lastChild; n; n = n.previousSibling) {
      if (n.nodeType === 3 && n.nodeValue.trim()) { last = n; break; }
      if (n.nodeType === 1) break;
    }
    if (!last) {
      el.insertAdjacentHTML('beforeend', infoTipHtml(text));
      return;
    }
    var value = last.nodeValue.replace(/\s+$/, '');
    var cut = value.lastIndexOf(' ') + 1;
    var glue = document.createElement('span');
    glue.className = 'info-tip-glue';
    glue.textContent = value.slice(cut);
    glue.insertAdjacentHTML('beforeend', infoTipHtml(text));
    last.nodeValue = value.slice(0, cut);
    el.insertBefore(glue, last.nextSibling);
  }

  function showInfoPop(btn) {
    if (!infoPop) {
      infoPop = document.createElement('div');
      infoPop.className = 'info-pop';
      infoPop.setAttribute('role', 'tooltip');
      infoPop.hidden = true;
      document.body.appendChild(infoPop);
    }
    if (infoPopFor && infoPopFor !== btn) infoPopFor.setAttribute('aria-expanded', 'false');
    infoPopFor = btn;
    btn.setAttribute('aria-expanded', 'true');
    infoPop.textContent = btn.getAttribute('data-info');
    infoPop.hidden = false;
    // Below the icon and kept on screen; above it when there is no room below.
    var r = btn.getBoundingClientRect();
    var w = infoPop.offsetWidth;
    var h = infoPop.offsetHeight;
    var left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    var top = r.bottom + 8;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 8);
    infoPop.style.left = left + 'px';
    infoPop.style.top = top + 'px';
  }

  function hideInfoPop() {
    if (infoPop) infoPop.hidden = true;
    if (infoPopFor) infoPopFor.setAttribute('aria-expanded', 'false');
    infoPopFor = null;
  }

  document.addEventListener('mouseover', function (e) {
    var btn = e.target.closest && e.target.closest('button.info-tip');
    if (btn) showInfoPop(btn);
  });
  document.addEventListener('mouseout', function (e) {
    var btn = e.target.closest && e.target.closest('button.info-tip');
    if (btn && btn === infoPopFor && document.activeElement !== btn) hideInfoPop();
  });
  document.addEventListener('focusin', function (e) {
    if (e.target.matches && e.target.matches('button.info-tip')) showInfoPop(e.target);
  });
  document.addEventListener('focusout', function (e) {
    if (e.target === infoPopFor) hideInfoPop();
  });
  // A tap on a touch screen toggles it; the click must not also sort a table or open a row.
  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('button.info-tip');
    if (!btn) {
      if (infoPopFor) hideInfoPop();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (infoPopFor === btn && infoPop && !infoPop.hidden) hideInfoPop();
    else showInfoPop(btn);
  }, true);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && infoPopFor) hideInfoPop(); });
  window.addEventListener('scroll', hideInfoPop, true);

  // Stats are rendered all over the panel; annotate whatever appears, at most once per frame.
  var statHelpQueued = false;
  new MutationObserver(function () {
    if (statHelpQueued) return;
    statHelpQueued = true;
    requestAnimationFrame(function () {
      statHelpQueued = false;
      annotateStatHelp(document);
    });
  }).observe(document.body, { childList: true, subtree: true });

  function setRichTextareaValue(target, value, plain) {
    var textarea = typeof target === 'string' ? document.getElementById(target) : target;
    if (!textarea) return;
    var text = String(value == null ? '' : value);
    var html = plain ? richPlainToHtml(text) : richValueToHtml(text);
    if (textarea._richEditor) {
      textarea._richEditor.innerHTML = html;
      richSync(textarea, textarea._richEditor, true);
    } else {
      textarea.value = text;
    }
  }


  function friendly(status, raw) {
    var text = FriendlyError.friendlyError(status, raw, { role: currentRole() });
    if (!isStaff()) text = clientWording(text);
    return text;
  }

  /**
   * Clients never hear about workspaces, agency plans or Settings they cannot open. Server messages
   * are written for the people running the platform, so reword them for everyone else.
   */
  function clientWording(text) {
    return String(text)
      .replace(/(Set it|Connect one|connect it) in Settings → [^.,]+/g, 'Contact our team to set this up')
      .replace(/\bThis workspace\b/g, 'Your account')
      .replace(/\b(this|that) workspace\b/gi, 'your account')
      .replace(/\ba workspace must keep\b/gi, 'Your team must keep')
      .replace(/\bon the \w+ plan\b/g, 'on your plan');
  }

  /* ---- Sample data (demoData.js) ----
   * For demos and the walkthrough on an empty account. While it is on, reads come from the sample
   * business and every write is refused here, so nothing can be sent, saved or deleted. */
  var demoMode = { on: false, fromWalkthrough: false };

  function demoAnswer(path, opts) {
    if (!demoMode.on) return null;
    var answer = DemoData.respond((opts && opts.method) || 'GET', path);
    if (!answer) return null;
    if (answer.blocked) {
      var err = new Error(DemoData.BLOCKED_MESSAGE);
      err.status = 0;
      return Promise.reject(err);
    }
    return Promise.resolve(answer.data);
  }

  function api(path, opts) {
    var sample = demoAnswer(path, opts);
    if (sample) return sample;
    return fetch(path, opts).catch(function () {
      throw new Error(friendly(0, ''));
    }).then(function (res) {

      if (res.status === 413) {
        throw new Error('That request is too large. For a large contact list, use the file picker so it uploads in chunks.');
      }
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          // A session that expires mid-use sends the person back to sign in instead of
          // leaving every button failing. Auth endpoints report their own 401s.
          if (res.status === 401 && authState.enabled && authState.authenticated && path.indexOf('/api/auth/') !== 0) {
            authState.authenticated = false;
            showAuthGate('login');
          }
          var err = new Error(friendly(res.status, data.error || res.statusText));
          err.status = res.status;
          err.raw = data.error;
          err.details = data.details;
          throw err;
        }
        return data;
      });
    });
  }

  /* ---- Inline field errors ---- */

  /** The `.field` wrapper an input sits in, or the element itself for custom groups. */
  function fieldWrap(el) {
    return (el.closest && el.closest('.field')) || el;
  }

  function clearFieldErrors(root) {
    $$('.field--error', root || document).forEach(function (w) {
      w.classList.remove('field--error');
      var note = w.querySelector(':scope > .field__error');
      if (note) note.remove();
    });
    $$('[aria-invalid="true"]', root || document).forEach(function (el) { el.removeAttribute('aria-invalid'); });
  }

  /** An input by id, or by `data-f` inside `root` (sender cards repeat the same fields per account). */
  function findField(id, root) {
    var el = document.getElementById(id);
    if (el && (!root || root.contains(el))) return el;
    return root ? root.querySelector('[data-f="' + id + '"]') : null;
  }

  /** Mark one input as wrong, with the reason underneath it. */
  function markFieldError(id, message, root) {
    var el = findField(id, root);
    if (!el) return false;
    var wrap = fieldWrap(el);
    wrap.classList.add('field--error');
    el.setAttribute('aria-invalid', 'true');
    var note = wrap.querySelector(':scope > .field__error');
    if (!note) {
      note = document.createElement('span');
      note.className = 'field__error';
      note.id = (el.id || id + '_' + Math.random().toString(36).slice(2, 8)) + '__error';
      note.setAttribute('role', 'alert');
      wrap.appendChild(note);
    }
    note.textContent = message;
    el.setAttribute('aria-describedby', note.id);
    return true;
  }

  /** Client-side check failed: mark the field, focus it, and toast the same words. */
  function fieldFail(id, message) {
    clearFieldErrors();
    markFieldError(id, message);
    var el = document.getElementById(id);
    if (el && el.focus) {
      el.focus({ preventScroll: true });
      if (el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    toast(message, 'error');
  }

  /**
   * Server rejected a form: highlight each field it named. `map` is { "dotted.path": inputId }.
   * Returns true if at least one field was marked, so the caller can keep the toast short.
   */
  function showServerFieldErrors(err, map, root) {
    clearFieldErrors(root);
    var r = FieldErrors.resolveFieldErrors(err && err.details, map);
    r.fields.forEach(function (f) { markFieldError(f.id, f.message, root); });
    if (r.fields.length) {
      var first = findField(r.fields[0].id, root);
      if (first && first.focus) first.focus({ preventScroll: true });
      if (first && first.scrollIntoView) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
      var more = r.fields.length > 1 ? ' (and ' + (r.fields.length - 1) + ' more)' : '';
      toast(r.fields[0].message.replace(/\.$/, '') + more + ' — see the highlighted field.', 'error');
      return true;
    }
    toast(r.unmatched[0] || (err && err.message) || 'Something went wrong.', 'error');
    return false;
  }

  /*
   * Phone layout for data tables. On narrow screens `.map` tables stack each row into a card
   * (styles.css), and each cell shows its column name from `data-label`. Tables are rendered as
   * strings all over the panel, so one observer labels them all instead of every renderer.
   */
  function labelTable(table) {
    var heads = $$('thead th', table).map(function (th) { return th.textContent.trim(); });
    if (!heads.length) return;
    $$('tbody tr', table).forEach(function (tr) {
      var col = 0;
      Array.prototype.forEach.call(tr.children, function (td) {
        if (!td.hasAttribute('data-label') && heads[col]) td.setAttribute('data-label', heads[col]);
        col += Number(td.getAttribute('colspan')) || 1;
      });
    });
    table.classList.add('map--labelled');
  }
  var labelQueued = false;
  function labelTablesSoon() {
    if (labelQueued) return;
    labelQueued = true;
    requestAnimationFrame(function () {
      labelQueued = false;
      $$('table.map').forEach(labelTable);
    });
  }
  if (window.MutationObserver) {
    new MutationObserver(labelTablesSoon).observe(document.body, { childList: true, subtree: true });
  }

  // Typing in a flagged field clears its flag.
  document.addEventListener('input', function (e) {
    var wrap = e.target.closest && e.target.closest('.field--error');
    if (!wrap) return;
    wrap.classList.remove('field--error');
    var note = wrap.querySelector(':scope > .field__error');
    if (note) note.remove();
    e.target.removeAttribute('aria-invalid');
  });
  document.addEventListener('change', function (e) {
    var wrap = e.target.closest && e.target.closest('.field--error');
    if (wrap) {
      wrap.classList.remove('field--error');
      var note = wrap.querySelector(':scope > .field__error');
      if (note) note.remove();
    }
  });

  /**
   * opts.action / opts.onAction — a button in the toast (e.g. Undo); pressing it dismisses the toast.
   * opts.duration — milliseconds before it goes away (default 3.4 s).
   */
  function toast(message, type, opts) {
    type = type || 'info';
    opts = opts || {};
    message = FriendlyError.brand(message);
    var glyph = type === 'success' ? 'check' : (type === 'error' ? 'alert' : 'info');
    var t = document.createElement('div');
    t.className = 'toast toast--' + type;
    t.innerHTML = icon(glyph) + '<span class="toast__msg"></span>' +
      (opts.action ? '<button class="toast__action" type="button"></button>' : '') +
      '<button class="toast__close" aria-label="Dismiss">' + icon('x') + '</button>';
    t.querySelector('.toast__msg').textContent = message;
    if (opts.action) {
      var actionBtn = t.querySelector('.toast__action');
      actionBtn.textContent = opts.action;
      actionBtn.addEventListener('click', function () {
        dismissToast(t);
        if (opts.onAction) opts.onAction();
      });
    }
    t.querySelector('.toast__close').addEventListener('click', function () { dismissToast(t); });
    $('#toasts').appendChild(t);
    requestAnimationFrame(function () { t.classList.add('is-visible'); });
    setTimeout(function () { dismissToast(t); }, opts.duration || 3400);
    return t;
  }

  /* ---- Undo for deletes ----
   * The item disappears at once, and the real DELETE goes out only after the Undo window. Leaving
   * the page inside the window still deletes (keepalive request on pagehide), so nothing a person
   * removed comes back unexpectedly. */

  var UNDO_MS = 10000;
  var pendingDeletes = {};

  /** Hide (or show again) whatever `find()` returns; re-run after each re-render. */
  function setPendingHidden(entry, hidden) {
    var el = entry.find();
    if (!el) return;
    if (hidden) el.setAttribute('data-pending-delete', '');
    else el.removeAttribute('data-pending-delete');
  }

  function reapplyPendingDeletes() {
    Object.keys(pendingDeletes).forEach(function (k) { setPendingHidden(pendingDeletes[k], true); });
  }

  /**
   * @param o.key     unique id, e.g. 'campaign:123'
   * @param o.url     DELETE endpoint
   * @param o.label   "Campaign “Dec webinar” deleted"
   * @param o.find    () => the element to hide (looked up again after re-renders)
   * @param o.done    called after the server confirms
   */
  function deleteWithUndo(o) {
    if (demoMode.on) { toast(DemoData.BLOCKED_MESSAGE, 'info'); return; }
    if (pendingDeletes[o.key]) return;
    var entry = { url: o.url, find: o.find };
    pendingDeletes[o.key] = entry;
    setPendingHidden(entry, true);

    entry.timer = setTimeout(function () {
      delete pendingDeletes[o.key];
      api(o.url, { method: 'DELETE' })
        .then(function () { if (o.done) o.done(); })
        .catch(function (err) {
          setPendingHidden(entry, false);
          toast('Could not delete: ' + err.message, 'error');
        });
    }, UNDO_MS);

    toast(o.label, 'success', {
      action: 'Undo',
      duration: UNDO_MS,
      onAction: function () {
        if (!pendingDeletes[o.key]) return;
        clearTimeout(entry.timer);
        delete pendingDeletes[o.key];
        setPendingHidden(entry, false);
        toast('Restored', 'info');
      }
    });
  }

  function pendingDeleteCard(action, id) {
    var btn = document.querySelector('[data-action="' + action + '"][data-id="' + CSS.escape(id) + '"]');
    return btn ? btn.closest('.conn, .card, tr') : null;
  }

  window.addEventListener('pagehide', function () {
    Object.keys(pendingDeletes).forEach(function (k) {
      var entry = pendingDeletes[k];
      clearTimeout(entry.timer);
      try { fetch(entry.url, { method: 'DELETE', keepalive: true, credentials: 'same-origin' }); } catch (e) { /* best effort */ }
      delete pendingDeletes[k];
    });
  });
  if (window.MutationObserver) {
    new MutationObserver(function () {
      if (Object.keys(pendingDeletes).length) reapplyPendingDeletes();
    }).observe(document.body, { childList: true, subtree: true });
  }
  function dismissToast(t) {
    t.classList.remove('is-visible');
    setTimeout(function () { t.remove(); }, 200);
  }

