/* GENERATED FILE. Edit the files in app/panel/ and run `npm run build:panel`; changes made here are overwritten. */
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

  /* ---- Navigation ---- */
  function showView(name) {
    if (isViewer() && (VIEWER_HIDDEN_VIEWS[name] || name === 'team' || name === 'senders'
        || name === 'advisor' || name === 'deliverability')) {
      name = 'stats';
    }
    if (name === 'settings' && !isStaff()) name = homeView();
    if (name === 'team' && authState.enabled && !isAdmin()) name = 'connections';
    if (name === 'senders' && authState.enabled && !isAdmin()) name = 'connections';
    if (name === 'advisor' && authState.enabled && !isAdmin()) name = 'connections';
    if (name === 'deliverability' && authState.enabled && !isAdmin()) name = 'connections';
    if (name === 'deliverability' && authState.workspace && authState.workspace.plan
        && authState.workspace.plan.limits && !authState.workspace.plan.limits.deliverabilityEnabled) {
      toast('Deliverability checks are not included in your plan.', 'error');
      name = 'connections';
    }
    $$('.rail__link').forEach(function (b) { b.classList.toggle('is-active', b.dataset.view === name); });
    closeNavMenu();
    revealActiveNavLink();
    $('#view-connections').hidden = name !== 'connections';
    $('#view-lists').hidden = name !== 'lists';
    $('#view-knowledge').hidden = name !== 'knowledge';
    $('#view-invites').hidden = name !== 'invites';
    $('#view-stats').hidden = name !== 'stats';
    $('#view-attendance').hidden = name !== 'attendance';
    $('#view-campaign-crm').hidden = name !== 'campaign-crm';
    $('#view-deliverability').hidden = name !== 'deliverability';
    $('#view-advisor').hidden = name !== 'advisor';
    $('#view-campaigns').hidden = name !== 'campaigns';
    $('#view-senders').hidden = name !== 'senders';
    $('#view-team').hidden = name !== 'team';
    $('#view-settings').hidden = name !== 'settings';
    if (name === 'settings') loadInfo();
    if (name === 'lists') loadLists();
    if (name === 'knowledge') loadKnowledge();
    if (name === 'invites') loadInvitesView();
    if (name === 'stats') loadStatsOverview();
    if (name === 'attendance') loadAttendance();
    if (name === 'campaign-crm') loadCampaignCrmView();
    if (name === 'deliverability') loadDeliverability();
    if (name === 'advisor') loadAdvisor();
    if (name === 'campaigns') loadCampaigns();
    if (name === 'senders') loadSenders();
    if (name === 'team') loadTeam();
  }
  $$('.rail__link').forEach(function (btn) {
    btn.addEventListener('click', function () { showView(btn.dataset.view); });
  });

  /*
   * Phones and tablets: the pages sit in a strip that scrolls sideways, which hides most of them.
   * The Menu button opens the same links as a full list, with their group headings. The strip
   * itself stays, so the guided tour can still point at a page link.
   */
  function navMenuOpen() { return document.body.classList.contains('nav-open'); }
  function setNavMenu(open) {
    var toggle = document.getElementById('navToggle');
    var backdrop = document.getElementById('navBackdrop');
    var rail = document.querySelector('.rail');
    if (!toggle || !backdrop || !rail || open === navMenuOpen()) return;
    // The list leaves the page flow when it opens; hold the strip's height so the page does not jump.
    rail.style.minHeight = open ? rail.offsetHeight + 'px' : '';
    document.body.classList.toggle('nav-open', open);
    backdrop.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
    if (!open) revealActiveNavLink();
  }
  function closeNavMenu() { setNavMenu(false); }
  /** Keep the current page's link in view in the sideways strip. */
  function revealActiveNavLink() {
    var nav = document.getElementById('railNav');
    var active = nav && nav.querySelector('.rail__link.is-active');
    if (!nav || !active || navMenuOpen() || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = Math.max(0, active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2);
  }
  (function () {
    var toggle = document.getElementById('navToggle');
    var backdrop = document.getElementById('navBackdrop');
    if (!toggle || !backdrop) return;
    toggle.addEventListener('click', function () { setNavMenu(!navMenuOpen()); });
    backdrop.addEventListener('click', closeNavMenu);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeNavMenu(); });
    window.addEventListener('resize', function () { if (window.innerWidth > 900) closeNavMenu(); });
  })();

  /* ---- Status helpers ---- */
  var STATUS = {
    active: { label: 'Working', cls: 'chip--success' },
    pending_google: { label: 'Waiting for Google', cls: 'chip--warning' },
    disconnected: { label: 'Not connected', cls: 'chip--neutral' }
  };
  function statusChip(status) {
    var s = STATUS[status] || { label: status, cls: 'chip--neutral' };
    return '<span class="chip ' + s.cls + '">' + esc(s.label) + '</span>';
  }
  function badge(label) {
    return '<span class="badge">' + esc(label) + '</span>';
  }

  /* ---- Icons (monoline, no emoji) ---- */
  var ICONS = {
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
    link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
    sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/></svg>',
    video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/></svg>',
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/><circle cx="12" cy="12" r="2.5"/></svg>'
  };
  function icon(name) { return ICONS[name] || ''; }
  function menuBtn(action, label, glyph, id, danger) {
    return '<button class="menu__item' + (danger ? ' menu__item--danger' : '') + '" data-action="' + action + '" data-id="' + esc(id) + '">' + icon(glyph) + '<span>' + esc(label) + '</span></button>';
  }
  function skeletonCards(n) {
    var out = '';
    for (var i = 0; i < (n || 3); i++) out += '<div class="skeleton skel-card"></div>';
    return out;
  }
  function withBusy(btn, promise) {
    if (!btn) return promise;
    var original = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add('btn--busy');
    btn.innerHTML = '<span class="spinner"></span>';
    return promise.finally(function () {
      btn.disabled = false;
      btn.classList.remove('btn--busy');
      btn.innerHTML = original;
    });
  }

  /* ---- Stats ---- */
  function renderStats() {
    var cs = state.connections;
    var items = [
      { label: 'Active', value: cs.filter(function (c) { return c.status === 'active'; }).length, tone: 'success' },
      { label: 'Awaiting Google', value: cs.filter(function (c) { return c.status === 'pending_google'; }).length, tone: 'warning' },
      { label: 'Disconnected', value: cs.filter(function (c) { return c.status === 'disconnected'; }).length, tone: 'neutral' },
      { label: 'Total', value: cs.length, tone: 'navy' }
    ];
    $('#stats').innerHTML = items.map(function (it) {
      return '<div class="stat stat--' + it.tone + '"><div class="stat__value">' + it.value + '</div><div class="stat__label">' + it.label + '</div></div>';
    }).join('');
  }

  /* ---- List ---- */
  function renderList() {
    var list = $('#list');
    var empty = $('#empty');
    var cs = state.connections;
    empty.hidden = cs.length !== 0;
    list.innerHTML = '';

    cs.forEach(function (c) {
      var privileged = isAdmin() || !authState.enabled;
      var googleAuth = c.googleAuthType === 'service_account' ? 'Service account' : 'OAuth';
      var ghlAuth = c.ghlAuthType === 'api_token' ? 'API token' : 'OAuth';

      var primary = '';
      if (privileged && c.status === 'pending_google') {
        primary = '<a class="btn btn--accent btn--sm" href="/oauth/google/start?connectionId=' + encodeURIComponent(c.id) + '">Connect Google</a>';
      }

      var items = '';
      if (privileged) {
        items += '<a class="menu__item" href="/oauth/google/start?connectionId=' + encodeURIComponent(c.id) + '">' + icon('calendar') + '<span>Reconnect Google</span></a>';
        if (c.ghlAuthType === 'oauth') {
          items += '<a class="menu__item" href="/oauth/ghl/start?connectionId=' + encodeURIComponent(c.id) + '">' + icon('link') + '<span>Connect Vibesuite</span></a>';
        }
        items += menuBtn('verifyEmailTest', 'Test email verification', 'check', c.id);
        items += menuBtn('delete', 'Delete', 'trash', c.id, true);
      }

      var card = document.createElement('div');
      card.className = 'conn';
      card.innerHTML =
        '<div class="conn__main">' +
          '<div class="conn__head"><span class="conn__name">' + esc(c.name) + '</span>' + statusChip(c.status) + '</div>' +
          '<div class="conn__meta">' +
            '<span class="conn__cal">' + icon('calendar') + esc(c.googleCalendarId) + '</span>' +
            badge('Google · ' + googleAuth) + badge('Vibesuite · ' + ghlAuth) +
          '</div>' +
        '</div>' +
        '<div class="conn__actions">' +
          primary +
          '<button class="btn btn--outline btn--sm" data-action="detail" data-id="' + esc(c.id) + '">Details</button>' +
          (privileged
            ? '<button class="btn btn--outline btn--sm" data-action="edit" data-id="' + esc(c.id) + '">Edit</button>' +
              '<button class="btn btn--ghost btn--sm" data-action="automations" data-id="' + esc(c.id) + '">Automations</button>' +
              '<button class="btn btn--ghost btn--sm" data-action="bootstrap" data-id="' + esc(c.id) + '">Bootstrap</button>' +
              '<div class="menu-wrap">' +
                '<button class="btn btn--menu btn--sm" data-menu-btn aria-label="More actions" aria-haspopup="menu" title="More actions">' + icon('more') + '</button>' +
                '<div class="menu" data-menu role="menu">' + items + '</div>' +
              '</div>'
            : '') +
        '</div>';
      list.appendChild(card);
    });
  }

  /* ---- Load ---- */
  function load() {
    $('#stats').innerHTML = '<div class="skeleton skel-stat"></div><div class="skeleton skel-stat"></div><div class="skeleton skel-stat"></div><div class="skeleton skel-stat"></div>';
    $('#list').innerHTML = skeletonCards(3);
    return api('/api/connections').then(function (data) {
      state.connections = data.connections || [];
      renderStats();
      renderList();
    }).catch(function (err) { toast(err.message, 'error'); });
  }

  /* ---- Wizard ---- */
  var WIZARD_STEPS = 3;
  var wizardStep = 1;

  function setWizardStep(n) {
    wizardStep = n;
    $$('.step').forEach(function (s) { s.classList.toggle('is-active', Number(s.dataset.step) === n); });
    $$('.step-panel').forEach(function (p) { p.hidden = Number(p.dataset.panel) !== n; });
    $('#wizardBack').hidden = n === 1;
    $('#wizardNext').textContent = n === WIZARD_STEPS ? 'Link Google account' : 'Next';
    var checked = $('input[name="ghlAuthType"]:checked');
    $('#ghlTokenField').hidden = checked && checked.value === 'oauth';
  }

  function openWizard() {
    $('#wizardForm').reset();
    setWizardStep(1);
    openModal('wizard');
  }

  $$('input[name="ghlAuthType"]').forEach(function (r) {
    r.addEventListener('change', function () {
      $('#ghlTokenField').hidden = r.checked && r.value === 'oauth';
    });
  });

  $('#wizardNext').addEventListener('click', function () {
    var fd = new FormData($('#wizardForm'));
    if (wizardStep === 1 && !fd.get('googleCalendarId')) { toast('Google Calendar ID is required', 'error'); return; }
    if (wizardStep < WIZARD_STEPS) { setWizardStep(wizardStep + 1); return; }

    var ghlAuthType = fd.get('ghlAuthType') || 'api_token';
    var body = {
      name: fd.get('name') || undefined,
      googleCalendarId: fd.get('googleCalendarId'),
      ghlLocationId: fd.get('ghlLocationId') || undefined,
      ghlAuthType: ghlAuthType,
      ghlApiToken: ghlAuthType === 'api_token' ? (fd.get('ghlApiToken') || undefined) : undefined,
      webhookUrls: {
        yes: fd.get('webhookYes') || undefined,
        maybe: fd.get('webhookMaybe') || undefined,
        no: fd.get('webhookNo') || undefined
      }
    };
    api('/api/connections', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function () { closeModal('wizard'); toast('Google account linked', 'success'); return load(); })
      .catch(function (err) { toast(err.message, 'error'); });
  });

  $('#wizardBack').addEventListener('click', function () { setWizardStep(wizardStep - 1); });

  /* ---- Detail ---- */
  function mappingTable() {
    var rows = [
      ['accepted', 'confirmed', 'rsvp-yes', 'Send the confirmation email', 'success'],
      ['tentative', 'tentative', 'rsvp-maybe', 'Send the follow-up email', 'warning'],
      ['declined', 'cancelled', 'rsvp-no + DND', 'Stop all messages', 'danger'],
      ['needsAction', 'pending', 'rsvp-pending', 'Nothing changes', 'neutral']
    ];
    return '<table class="map"><thead><tr><th>They replied</th><th>Vibesuite status</th><th>Tags</th><th>What happens next</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><span class="dot dot--' + r[4] + '"></span>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td><td>' + esc(r[3]) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function openDetail(id) {
    var c = state.connections.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    var googleAuth = c.googleAuthType === 'service_account' ? 'Service account' : 'OAuth';
    var ghlAuth = c.ghlAuthType === 'api_token' ? 'API token' : 'OAuth';
    var webhooks = c.webhookUrls || {};
    var rows = [
      ['Calendar ID', c.googleCalendarId],
      ['Google auth', googleAuth],
      ['Vibesuite sign-in', ghlAuth],
      ['Vibesuite location ID', c.ghlLocationId || '—'],
      ['Webhook — Yes', webhooks.yes || '—'],
      ['Webhook — Maybe', webhooks.maybe || '—'],
      ['Webhook — No', webhooks.no || '—'],
      ['Watch expires', c.watchExpiresAt ? fullDate(c.watchExpiresAt) : '—'],
      ['Created', fullDate(c.createdAt)]
    ];
    $('#detailBody').innerHTML =
      '<div class="detail__head">' + esc(c.name) + ' ' + statusChip(c.status) + '</div>' +
      '<table class="kv">' + rows.map(function (r) { return '<tr><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</table>' +
      '<h3 class="detail__sub">What a reply does in Vibesuite</h3>' + mappingTable();
    openModal('detail');
  }

  /* ---- GHL email verification probe ---- */
  var verifyEmailTestId = null;

  function openVerifyEmailTest(id) {
    var c = state.connections.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    verifyEmailTestId = id;
    document.getElementById('verifyEmailTestIntro').textContent =
      'Checks one address through Vibesuite before a list-wide run. It uses the Vibesuite location on this account' +
      (c.ghlLocationId ? ' (' + c.ghlLocationId + ')' : ' — no location id is set') + '.';
    document.getElementById('verifyEmailTestAddress').value = '';
    var out = document.getElementById('verifyEmailTestResult');
    out.hidden = true;
    out.className = 'invite-result';
    out.innerHTML = '';
    openModal('verifyEmailTest');
  }

  function renderVerifyEmailResult(v) {
    var out = document.getElementById('verifyEmailTestResult');
    out.hidden = false;
    var tone = v.result === 'deliverable'
      ? 'success'
      : v.result === 'catch_all' || v.result === 'unknown'
        ? 'warning'
        : 'error';
    out.className = 'invite-result invite-result--' + tone;
    var reasons = (v.reasons || []).join(', ');
    out.innerHTML =
      '<strong>' + esc(v.address) + ' — ' + esc(v.result) + '</strong>' +
      '<div>Risk: ' + esc(v.risk) + (reasons ? ' · ' + esc(reasons) : '') + '</div>' +
      '<div class="muted">' +
        (v.isEmailValid ? 'Vibesuite says this address is valid.' : 'Vibesuite does not consider this address valid.') +
      '</div>';
  }

  document.getElementById('verifyEmailTestRun').addEventListener('click', function () {
    if (!verifyEmailTestId) return;
    var email = document.getElementById('verifyEmailTestAddress').value.trim();
    if (!email) {
      toast('Enter an email address', 'error');
      return;
    }
    var btn = this;
    withBusy(btn, api('/api/connections/' + verifyEmailTestId + '/email-verification/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email }),
    }))
      .then(function (r) { renderVerifyEmailResult(r.verification || {}); })
      .catch(function (err) {
        var out = document.getElementById('verifyEmailTestResult');
        out.hidden = false;
        out.className = 'invite-result invite-result--error';
        out.textContent = err.message;
      });
  });

  /* ---- Edit ---- */
  var editId = null;

  function openEdit(id) {
    var c = state.connections.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    editId = id;
    var rg = $('#editReconnectGoogle');
    if (rg) rg.href = '/oauth/google/start?connectionId=' + encodeURIComponent(id);
    var f = $('#editForm');
    f.reset();
    $('[name="name"]', f).value = c.name || '';
    $('[name="googleCalendarId"]', f).value = c.googleCalendarId || '';
    $('[name="ghlLocationId"]', f).value = c.ghlLocationId || '';
    var authType = c.ghlAuthType === 'oauth' ? 'oauth' : 'api_token';
    $$('input[name="ghlAuthType"]', f).forEach(function (r) { r.checked = r.value === authType; });
    $('[name="ghlApiToken"]', f).value = '';
    var w = c.webhookUrls || {};
    $('[name="webhookYes"]', f).value = w.yes || '';
    $('[name="webhookMaybe"]', f).value = w.maybe || '';
    $('[name="webhookNo"]', f).value = w.no || '';
    toggleEditToken();
    var hookCount = ['yes', 'maybe', 'no'].filter(function (k) { return !!w[k]; }).length;
    $('#editAdvancedHint').textContent = !c.ghlLocationId
      ? 'Not set up yet'
      : (authType === 'oauth' ? 'Signed in' : 'Private token') + ' · ' +
        (hookCount ? hookCount + ' reply webhook' + (hookCount === 1 ? '' : 's') : 'no webhooks');
    // Open the fold straight away when Vibesuite still needs setting up.
    setFold($('#editForm [data-fold]'), !c.ghlLocationId);
    openModal('edit');
  }

  /* ---- "Advanced" folds: a [data-fold] button toggles the element named by aria-controls ---- */
  function setFold(toggle, open) {
    if (!toggle) return;
    var body = document.getElementById(toggle.getAttribute('aria-controls'));
    if (body) body.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    var state = toggle.querySelector('.advanced-toggle__state');
    if (state) state.textContent = open ? 'Hide' : 'Show';
  }
  document.addEventListener('click', function (e) {
    var toggle = e.target.closest && e.target.closest('[data-fold]');
    if (!toggle) return;
    e.preventDefault();
    setFold(toggle, toggle.getAttribute('aria-expanded') !== 'true');
  });

  function toggleEditToken() {
    var checked = $('#editForm input[name="ghlAuthType"]:checked');
    $('#editTokenField').hidden = !checked || checked.value === 'oauth';
  }

  $$('#editForm input[name="ghlAuthType"]').forEach(function (r) {
    r.addEventListener('change', toggleEditToken);
  });

  $('#editSave').addEventListener('click', function () {
    var fd = new FormData($('#editForm'));
    var ghlAuthType = fd.get('ghlAuthType') || 'api_token';
    var body = {
      name: fd.get('name') || undefined,
      googleCalendarId: fd.get('googleCalendarId') || undefined,
      ghlLocationId: fd.get('ghlLocationId') || undefined,
      ghlAuthType: ghlAuthType,
      ghlApiToken: ghlAuthType === 'api_token' ? (fd.get('ghlApiToken') || undefined) : undefined,
      webhookUrls: {
        yes: fd.get('webhookYes') || undefined,
        maybe: fd.get('webhookMaybe') || undefined,
        no: fd.get('webhookNo') || undefined
      }
    };
    api('/api/connections/' + editId, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function () { closeModal('edit'); toast('Google account updated', 'success'); return load(); })
      .catch(function (err) { toast(err.message, 'error'); });
  });

  /* ---- Automations ---- */
  var automationsId = null;
  /** Non-null when the after-call editor is editing this call, not the account template. */
  var automationsSessionId = null;
  /** The setup whose template is open (null for a call's copy or a new setup). */
  var automationsSetup = null;
  var automationsSetupBorrowedId = null;
  var automationsSessionFromSetup = false;
  var automationsWebhookOnly = false;
  var editingRules = [];
  var CATALOG = [];
  var currentScope = 'calendar';
  var currentRulesEl = null;
  var editingWorkflows = [];
  var editingWorkflowRules = [];
  var editingAiWorkflow = { enabled: false, mode: 'preview', confidenceThreshold: 0.7, maxAttendees: 25 };
  var pendingWorkflowSeed = null;
  var sessionWorkflowPreview = null;
  var attendanceAdvancedOpen = false;

  function loadCatalog() {
    return api('/api/integrations').then(function (d) {
      CATALOG = d.integrations || [];
    });
  }

  function fieldMeta(fieldKey) {
    for (var i = 0; i < CATALOG.length; i++) {
      if (currentScope && CATALOG[i].scope !== currentScope) continue;
      var found = CATALOG[i].fields.filter(function (f) { return f.key === fieldKey; })[0];
      if (found) return found;
    }
    return null;
  }

  function fieldOperators(fieldKey) {
    var f = fieldMeta(fieldKey);
    return (f && f.operators && f.operators.length) ? f.operators : ['equals'];
  }

  function operatorLabel(op) { return op.replace(/_/g, ' '); }

  function newRule() {
    var defaultField = currentScope === 'attendance' ? 'attendanceStatus' : 'responseStatus';
    return {
      id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: '',
      enabled: true,
      conditions: [{ field: defaultField, operator: 'equals', value: '' }],
      webhookUrl: ''
    };
  }

  var automationsOriginalRuleIds = [];

  /**
   * Another account's rules after copying `rules` to it: rules from this account (same id) are
   * replaced, rules removed here (`removedIds`) are dropped, new ones are added, and rules the
   * account set up on its own are kept in place.
   */
  function mergeCopiedRules(existing, rules, removedIds) {
    var byId = {};
    rules.forEach(function (r) { byId[r.id] = r; });
    var kept = (existing || []).filter(function (r) { return !byId[r.id] && removedIds.indexOf(r.id) === -1; });
    return kept.concat(rules.map(function (r) { return JSON.parse(JSON.stringify(r)); }));
  }

  function openAutomations(id) {
    var c = state.connections.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    automationsId = id;
    editingRules = (c.rules || []).map(function (r) { return JSON.parse(JSON.stringify(r)); });
    currentScope = 'calendar';
    currentRulesEl = $('#rulesList');

    var mode = c.ghlDeliveryMode || 'both';
    $$('#automationsBody input[name="deliveryMode"]').forEach(function (r) { r.checked = r.value === mode; });

    // "Also apply to my other Google accounts": offered whenever there is another account to copy to.
    automationsOriginalRuleIds = (c.rules || []).map(function (r) { return r.id; });
    var others = state.connections.filter(function (x) { return x.id !== id; }).length;
    $('#automationsApplyAllWrap').hidden = others === 0;
    $('#automationsApplyAll').checked = false;
    $('#automationsApplyAllHint').hidden = true;
    $('#automationsApplyAllCount').textContent = '(' + others + ' more)';

    (CATALOG.length ? Promise.resolve() : loadCatalog()).then(function () {
      renderRules();
      loadSnapshot(id);
      openModal('automations');
    });
  }

  function renderRules() {
    var el = currentRulesEl || $('#rulesList');
    var rules = editingRules;
    el.innerHTML = '';
    if (rules.length === 0) {
      el.innerHTML = currentScope === 'attendance'
        ? '<p class="muted">No webhook rules yet.</p>'
        : '<p class="muted">No rules yet — add one below.</p>';
    }
    rules.forEach(function (rule) { el.appendChild(ruleEl(rule)); });
    if (currentScope === 'attendance') refreshAttendanceActionsSummary();
  }

  function ruleEl(rule) {
    var box = document.createElement('div');
    box.className = 'rule';

    var head = document.createElement('div');
    head.className = 'rule__head';

    var title = document.createElement('span');
    title.className = 'rule__title';
    title.textContent = currentScope === 'attendance' ? 'Webhook rule' : 'Rule';

    var en = document.createElement('input');
    en.type = 'checkbox';
    en.checked = !!rule.enabled;
    en.title = 'Enabled';
    en.addEventListener('change', function () {
      rule.enabled = en.checked;
      if (currentScope === 'attendance') refreshAttendanceActionsSummary();
    });

    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'icon-btn';
    del.textContent = '×';
    del.title = 'Delete rule';
    del.addEventListener('click', function () {
      editingRules = editingRules.filter(function (r) { return r.id !== rule.id; });
      renderRules();
    });

    head.appendChild(title);
    head.appendChild(en);
    head.appendChild(del);
    box.appendChild(head);

    var nameLabel = document.createElement('label');
    nameLabel.className = 'field';
    nameLabel.innerHTML = '<span class="field__label">Rule name</span>';
    var nameInput = document.createElement('input');
    nameInput.value = rule.name || '';
    nameInput.placeholder = currentScope === 'attendance' ? 'e.g. Send to Zapier' : 'e.g. Webinar accepted';
    nameInput.addEventListener('input', function () { rule.name = nameInput.value; });
    nameLabel.appendChild(nameInput);
    box.appendChild(nameLabel);

    var condTitle = document.createElement('p');
    condTitle.className = 'rule__cond-title';
    condTitle.textContent = 'If all of these are true:';
    box.appendChild(condTitle);

    var condList = document.createElement('div');
    condList.className = 'cond-list';
    rule.conditions.forEach(function (cond, idx) {
      condList.appendChild(conditionEl(rule, cond, idx));
    });
    box.appendChild(condList);

    var addCond = document.createElement('button');
    addCond.type = 'button';
    addCond.className = 'btn btn--ghost btn--sm';
    addCond.textContent = '+ Add condition';
    addCond.addEventListener('click', function () {
      rule.conditions.push({ field: currentScope === 'attendance' ? 'attendanceStatus' : 'responseStatus', operator: 'equals', value: '' });
      renderRules();
    });
    box.appendChild(addCond);

    var urlLabel = document.createElement('label');
    urlLabel.className = 'field';
    urlLabel.innerHTML = '<span class="field__label">Then fire this webhook</span>';
    var urlInput = document.createElement('input');
    urlInput.value = rule.webhookUrl || '';
    urlInput.placeholder = 'https://services.leadconnectorhq.com/hooks/…';
    urlInput.addEventListener('input', function () { rule.webhookUrl = urlInput.value; });
    urlLabel.appendChild(urlInput);
    box.appendChild(urlLabel);

    return box;
  }

  function conditionEl(rule, cond, idx, onChange) {
    var rerender = onChange || renderRules;
    var row = document.createElement('div');
    row.className = 'cond';

    var fieldSel = document.createElement('select');
    CATALOG.forEach(function (integration) {
      if (currentScope && integration.scope !== currentScope) return;
      var og = document.createElement('optgroup');
      og.label = integration.label;
      integration.fields.forEach(function (f) {
        var o = document.createElement('option');
        o.value = f.key;
        o.textContent = f.label;
        og.appendChild(o);
      });
      fieldSel.appendChild(og);
    });
    fieldSel.value = cond.field;
    fieldSel.addEventListener('change', function () {
      cond.field = fieldSel.value;
      cond.operator = fieldOperators(cond.field)[0];
      cond.value = '';
      rerender();
    });

    var opSel = document.createElement('select');
    fieldOperators(cond.field).forEach(function (op) {
      var o = document.createElement('option');
      o.value = op;
      o.textContent = operatorLabel(op);
      opSel.appendChild(o);
    });
    opSel.value = cond.operator;
    opSel.addEventListener('change', function () { cond.operator = opSel.value; });

    var meta = fieldMeta(cond.field);
    var valueControl;
    if (meta && meta.values) {
      valueControl = document.createElement('select');
      var blank = document.createElement('option');
      blank.value = '';
      blank.textContent = '— pick value —';
      valueControl.appendChild(blank);
      meta.values.forEach(function (v) {
        var o = document.createElement('option');
        o.value = v;
        o.textContent = meta.valueLabels && meta.valueLabels[v] ? meta.valueLabels[v] : v;
        valueControl.appendChild(o);
      });
      valueControl.value = cond.value || '';
      valueControl.addEventListener('change', function () { cond.value = valueControl.value; });
    } else {
      valueControl = document.createElement('input');
      valueControl.value = cond.value || '';
      valueControl.placeholder = meta && meta.sample ? 'e.g. ' + meta.sample : 'value';
      valueControl.addEventListener('input', function () { cond.value = valueControl.value; });
    }

    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'icon-btn';
    del.textContent = '×';
    del.title = 'Remove condition';
    del.addEventListener('click', function () {
      rule.conditions.splice(idx, 1);
      rerender();
    });

    row.appendChild(fieldSel);
    row.appendChild(opSel);
    row.appendChild(valueControl);
    row.appendChild(del);
    return row;
  }

  function newWorkflow() {
    return {
      id: 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      workflowId: '',
      name: '',
      criteria: ''
    };
  }

  function newWorkflowRule(seed) {
    var pollCondition = seed && seed.pollQuestion
      ? [{ question: seed.pollQuestion, operator: 'equals', answer: seed.pollAnswer || '' }]
      : [];
    return {
      id: 'wr' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: seed && seed.pollQuestion ? 'Poll: ' + seed.pollQuestion : '',
      enabled: true,
      conditions: seed && seed.pollQuestion ? [] : [{ field: 'attendanceStatus', operator: 'equals', value: 'attended' }],
      pollConditions: pollCondition,
      workflowId: editingWorkflows.length ? editingWorkflows[0].workflowId : '',
      eventStartTime: 'now'
    };
  }

  function renderWorkflows() {
    var el = document.getElementById('attendanceWorkflowsList');
    if (!el) return;
    el.innerHTML = '';
    if (!editingWorkflows.length) {
      el.innerHTML = '<p class="muted">No workflows connected yet.</p>';
      refreshAttendanceActionsSummary();
      return;
    }
    editingWorkflows.forEach(function (w) { el.appendChild(workflowRowEl(w)); });
    refreshAttendanceActionsSummary();
  }

  function workflowRowEl(w) {
    var box = document.createElement('div');
    box.className = 'rule';

    var head = document.createElement('div');
    head.className = 'rule__head';
    var title = document.createElement('span');
    title.className = 'rule__title';
    title.textContent = 'Workflow';
    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'icon-btn';
    del.textContent = '×';
    del.title = 'Remove workflow';
    del.addEventListener('click', function () {
      editingWorkflows = editingWorkflows.filter(function (x) { return x.id !== w.id; });
      renderWorkflows();
      renderWorkflowRules();
    });
    head.appendChild(title);
    head.appendChild(del);
    box.appendChild(head);

    var nameLabel = document.createElement('label');
    nameLabel.className = 'field';
    nameLabel.innerHTML = '<span class="field__label">Workflow name</span>';
    var nameInput = document.createElement('input');
    nameInput.value = w.name || '';
    nameInput.placeholder = 'e.g. Webinar — Pro plan';
    nameInput.addEventListener('input', function () {
      w.name = nameInput.value;
      renderWorkflowRules();
    });
    nameLabel.appendChild(nameInput);
    box.appendChild(nameLabel);

    var idLabel = document.createElement('label');
    idLabel.className = 'field';
    idLabel.innerHTML = '<span class="field__label">Workflow ID</span>';
    var idInput = document.createElement('input');
    idInput.value = w.workflowId || '';
    idInput.placeholder = 'Paste the ID from the workflow URL';
    idInput.addEventListener('input', function () {
      var previous = w.workflowId;
      w.workflowId = idInput.value.trim();
      editingWorkflowRules.forEach(function (r) {
        if (r.workflowId === previous) r.workflowId = w.workflowId;
      });
      renderWorkflowRules();
    });
    idLabel.appendChild(idInput);
    box.appendChild(idLabel);

    var criteriaLabel = document.createElement('label');
    criteriaLabel.className = 'field';
    criteriaLabel.innerHTML = '<span class="field__label">When should AI pick this?</span>';
    var criteria = document.createElement('textarea');
    criteria.rows = 3;
    criteria.value = w.criteria || '';
    criteria.placeholder = 'e.g. Pick this when the attendee answered “Pro” on the pricing poll or asked about SSO.';
    criteria.addEventListener('input', function () { w.criteria = criteria.value; });
    criteriaLabel.appendChild(criteria);
    box.appendChild(criteriaLabel);

    return box;
  }

  function renderWorkflowRules() {
    var el = document.getElementById('attendanceWorkflowRulesList');
    if (!el) return;
    el.innerHTML = '';
    if (!editingWorkflowRules.length) {
      el.innerHTML = '<p class="muted">No rules yet.</p>';
      refreshAttendanceActionsSummary();
      return;
    }
    editingWorkflowRules.forEach(function (rule) { el.appendChild(workflowRuleEl(rule)); });
    refreshAttendanceActionsSummary();
  }

  function workflowRuleEl(rule) {
    var box = document.createElement('div');
    box.className = 'rule';

    var head = document.createElement('div');
    head.className = 'rule__head';
    var title = document.createElement('span');
    title.className = 'rule__title';
    title.textContent = 'Workflow rule';
    var en = document.createElement('input');
    en.type = 'checkbox';
    en.checked = !!rule.enabled;
    en.title = 'Enabled';
    en.addEventListener('change', function () {
      rule.enabled = en.checked;
      refreshAttendanceActionsSummary();
    });
    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'icon-btn';
    del.textContent = '×';
    del.title = 'Delete workflow rule';
    del.addEventListener('click', function () {
      editingWorkflowRules = editingWorkflowRules.filter(function (r) { return r.id !== rule.id; });
      renderWorkflowRules();
    });
    head.appendChild(title);
    head.appendChild(en);
    head.appendChild(del);
    box.appendChild(head);

    var nameLabel = document.createElement('label');
    nameLabel.className = 'field';
    nameLabel.innerHTML = '<span class="field__label">Rule name</span>';
    var nameInput = document.createElement('input');
    nameInput.value = rule.name || '';
    nameInput.placeholder = 'e.g. Pro-plan buyers → onboarding';
    nameInput.addEventListener('input', function () { rule.name = nameInput.value; });
    nameLabel.appendChild(nameInput);
    box.appendChild(nameLabel);

    var workflowLabel = document.createElement('label');
    workflowLabel.className = 'field';
    workflowLabel.innerHTML = '<span class="field__label">Then add to</span>';
    var workflowSel = document.createElement('select');
    workflowSel.innerHTML = '<option value="">— pick a workflow —</option>' + editingWorkflows.map(function (w) {
      var label = w.name || w.workflowId || 'Untitled workflow';
      return '<option value="' + esc(w.workflowId) + '">' + esc(label) + '</option>';
    }).join('');
    workflowSel.value = rule.workflowId || '';
    workflowSel.addEventListener('change', function () { rule.workflowId = workflowSel.value; });
    workflowLabel.appendChild(workflowSel);
    if (!editingWorkflows.length) {
      var noWf = document.createElement('span');
      noWf.className = 'field__hint';
      noWf.textContent = 'Add a workflow above first.';
      workflowLabel.appendChild(noWf);
    }
    box.appendChild(workflowLabel);

    var eventLabel = document.createElement('label');
    eventLabel.className = 'field';
    eventLabel.innerHTML = '<span class="field__label">Start workflow at</span>';
    var eventSel = document.createElement('select');
    eventSel.innerHTML = '<option value="now">Now</option><option value="session_start">When the call started</option>';
    eventSel.value = rule.eventStartTime === 'session_start' ? 'session_start' : 'now';
    eventSel.addEventListener('change', function () { rule.eventStartTime = eventSel.value; });
    eventLabel.appendChild(eventSel);
    box.appendChild(eventLabel);

    var condTitle = document.createElement('p');
    condTitle.className = 'rule__cond-title';
    condTitle.textContent = 'If all of these are true:';
    box.appendChild(condTitle);

    var condList = document.createElement('div');
    condList.className = 'cond-list';
    (rule.conditions || []).forEach(function (cond, idx) {
      condList.appendChild(conditionEl(rule, cond, idx, renderWorkflowRules));
    });
    box.appendChild(condList);

    var addCond = document.createElement('button');
    addCond.type = 'button';
    addCond.className = 'btn btn--ghost btn--sm';
    addCond.textContent = '+ Add condition';
    addCond.addEventListener('click', function () {
      rule.conditions = rule.conditions || [];
      rule.conditions.push({ field: 'attendanceStatus', operator: 'equals', value: '' });
      renderWorkflowRules();
    });
    box.appendChild(addCond);

    var pollTitle = document.createElement('p');
    pollTitle.className = 'rule__cond-title';
    pollTitle.textContent = 'And these poll answers:';
    box.appendChild(pollTitle);

    var pollList = document.createElement('div');
    pollList.className = 'cond-list';
    (rule.pollConditions || []).forEach(function (cond, idx) {
      pollList.appendChild(pollConditionEl(rule, cond, idx));
    });
    box.appendChild(pollList);

    var addPoll = document.createElement('button');
    addPoll.type = 'button';
    addPoll.className = 'btn btn--ghost btn--sm';
    addPoll.textContent = '+ Add poll condition';
    addPoll.addEventListener('click', function () {
      rule.pollConditions = rule.pollConditions || [];
      rule.pollConditions.push({ question: '', operator: 'equals', answer: '' });
      renderWorkflowRules();
    });
    box.appendChild(addPoll);

    if (!(rule.conditions || []).length && !(rule.pollConditions || []).length) {
      var catchAll = document.createElement('p');
      catchAll.className = 'muted';
      catchAll.style.fontSize = '0.8rem';
      catchAll.textContent = 'This rule matches everyone. Put it last.';
      box.appendChild(catchAll);
    }

    return box;
  }

  function pollConditionEl(rule, cond, idx) {
    var row = document.createElement('div');
    row.className = 'cond cond--poll';

    var question = document.createElement('input');
    question.className = 'poll-q';
    question.value = cond.question || '';
    question.placeholder = 'Poll question';
    question.addEventListener('input', function () { cond.question = question.value; });

    var op = document.createElement('select');
    op.className = 'poll-op';
    [
      ['equals', 'answer is'],
      ['contains', 'answer contains'],
      ['not_equals', 'answer is not'],
      ['not_contains', 'answer does not contain'],
      ['answered', 'answered'],
      ['not_answered', 'did not answer']
    ].forEach(function (pair) {
      var o = document.createElement('option');
      o.value = pair[0];
      o.textContent = pair[1];
      op.appendChild(o);
    });
    op.value = cond.operator || 'equals';

    var answer = document.createElement('input');
    answer.className = 'poll-a';
    answer.value = cond.answer || '';
    answer.placeholder = 'Answer';
    var needsAnswer = function (operator) {
      return operator !== 'answered' && operator !== 'not_answered';
    };
    answer.disabled = !needsAnswer(op.value);
    answer.addEventListener('input', function () { cond.answer = answer.value; });

    op.addEventListener('change', function () {
      cond.operator = op.value;
      answer.disabled = !needsAnswer(op.value);
      renderWorkflowRules();
    });

    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'icon-btn';
    del.textContent = '×';
    del.title = 'Remove poll condition';
    del.addEventListener('click', function () {
      rule.pollConditions.splice(idx, 1);
      renderWorkflowRules();
    });

    row.appendChild(question);
    row.appendChild(op);
    row.appendChild(answer);
    row.appendChild(del);
    return row;
  }

  function loadSnapshot(id) {
    var el = $('#snapshot');
    el.textContent = 'Loading…';
    api('/api/connections/' + id + '/snapshot')
      .then(function (d) {
        el.textContent = d.snapshot ? JSON.stringify(d.snapshot, null, 2) : 'Nothing yet — change a reply in Google Calendar and an example will appear here.';
      })
      .catch(function () { el.textContent = 'No sample available.'; });
  }

  $('#automationsApplyAll').addEventListener('change', function () {
    var hint = $('#automationsApplyAllHint');
    hint.hidden = !this.checked;
    if (this.checked && hint.scrollIntoView) hint.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });

  $('#addRuleBtn').addEventListener('click', function () {
    editingRules.push(newRule());
    renderRules();
  });

  $('#automationsSave').addEventListener('click', function () {
    var checked = $('#automationsBody input[name="deliveryMode"]:checked');
    var mode = (checked && checked.value) || 'both';
    var body = { ghlDeliveryMode: mode, rules: editingRules };
    var patch = function (connId, b) {
      return api('/api/connections/' + connId, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
    };
    var applyAll = $('#automationsApplyAll').checked;
    var keptIds = editingRules.map(function (r) { return r.id; });
    var removedIds = automationsOriginalRuleIds.filter(function (rid) { return keptIds.indexOf(rid) === -1; });
    var others = applyAll ? state.connections.filter(function (x) { return x.id !== automationsId; }) : [];
    var saveBtn = $('#automationsSave');
    saveBtn.disabled = true;
    patch(automationsId, body)
      .then(function () {
        // One account failing (e.g. no Vibesuite token for "Only update Vibesuite directly") must not stop the rest.
        return Promise.all(others.map(function (o) {
          return patch(o.id, { ghlDeliveryMode: mode, rules: mergeCopiedRules(o.rules, editingRules, removedIds) })
            .then(function () { return null; }, function (err) { return (o.name || o.calendarId || 'An account') + ': ' + err.message; });
        }));
      })
      .then(function (failures) {
        failures = (failures || []).filter(Boolean);
        closeModal('automations');
        if (failures.length) {
          toast('Saved here and on ' + (others.length - failures.length) + ' of ' + others.length + ' other accounts. Not saved: ' + failures.join('; '), 'error');
        } else {
          toast(others.length ? 'Automations saved on all ' + (others.length + 1) + ' Google accounts' : 'Automations saved', 'success');
        }
        return load();
      })
      .catch(function (err) { toast(err.message, 'error'); })
      .then(function () { saveBtn.disabled = false; });
  });

  /* ---- List actions (event delegation) ---- */
  $('#list').addEventListener('click', function (e) {
    var menuBtn = e.target.closest('[data-menu-btn]');
    if (menuBtn) { e.stopPropagation(); toggleMenu(menuBtn); return; }
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var id = btn.dataset.id;
    var action = btn.dataset.action;
    closeAllMenus();
    if (action === 'bootstrap') {
      withBusy(btn, api('/api/connections/' + id + '/bootstrap', { method: 'POST' }))
        .then(function () { toast('Setup started', 'success'); return load(); })
        .catch(function (err) { toast(err.message, 'error'); });
    } else if (action === 'detail') {
      openDetail(id);
    } else if (action === 'edit') {
      openEdit(id);
    } else if (action === 'automations') {
      openAutomations(id);
    } else if (action === 'verifyEmailTest') {
      openVerifyEmailTest(id);
    } else if (action === 'delete') {
      confirmDialog('Remove this Google account?', 'Replies from this calendar will stop syncing to Vibesuite. You can link it again later.', 'Remove').then(function (ok) {
        if (!ok) return;
        api('/api/connections/' + id, { method: 'DELETE' })
          .then(function () { toast('Google account removed', 'success'); return load(); })
          .catch(function (err) { toast(err.message, 'error'); });
      });
    }
  });

  /* ---- Invites ---- */
  var inviteConnections = [];
  var inviteLists = [];
  var inviteRecipientCount = 0;
  var inviteAlreadyInvited = 0;

  function inviteChip(status) {
    if (status === 'sent') return '<span class="chip chip--success">Sent</span>';
    if (status === 'partial') return '<span class="chip chip--warning">Partial</span>';
    if (status === 'failed') return '<span class="chip chip--danger">Failed</span>';
    return '<span class="chip chip--neutral">' + esc(status) + '</span>';
  }

  function relativeTime(ts) { return CampaignText.timeAgo(ts, Date.now(), FormatDate.formatDate); }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /** 1180 → "1,180"; anything that is not a number is shown as it is. */
  function fmtCount(value) {
    return typeof value === 'number' && isFinite(value) ? value.toLocaleString() : esc(String(value == null ? '' : value));
  }

  function pill(label, value, tone) {
    return '<span class="pill pill--' + tone + '">' + fmtCount(value) + ' ' + esc(label) + '</span>';
  }

  function loadInvitesView() {
    var tz = document.getElementById('inviteTimezone');
    if (tz && !tz.value) {
      tz.value = FormatDate.currentZone();
    }
    document.getElementById('inviteHistory').innerHTML = skeletonCards(3);
    return Promise.all([
      api('/api/connections').then(function (d) {
        inviteConnections = (d.connections || []).filter(function (c) { return c.status === 'active'; });
      }),
      api('/api/lists').then(function (d) {
        inviteLists = (d.lists || []).filter(function (l) { return l.hasResult; });
      }),
      loadInviteHistory()
    ]).then(function () {
      renderInvitePrereqs();
      renderInviteConnections();
      renderInviteLists();
      renderInviteEventPreview();
      syncInviteValidity();
    }).catch(function (e) { toast(e.message, 'error'); });
  }

  var inviteAccountsRendered = false;
  var inviteCapacityTotal = 0;
  var inviteCapacityKnown = false;   // false until /capacity answers, so "pending" never reads as "no room"
  var inviteCapacityAccounts = [];   // last per-account result, used to name the actual blocker

  /** The ticked accounts, in the order they appear on screen. */
  function selectedInviteAccountIds() {
    var out = [];
    $$('#inviteAccountList input[data-account]').forEach(function (cb) { if (cb.checked) out.push(cb.dataset.account); });
    return out;
  }

  function renderInviteConnections() {
    var el = document.getElementById('inviteAccountList');
    if (!el) return;

    if (!inviteConnections.length) {
      el.innerHTML = '<p class="muted">No active Google accounts yet.</p>';
      inviteAccountsRendered = true;
      return;
    }

    // Tick everything on the very first render — spreading the list is the whole point — but honour
    // whatever the operator chose on every later render, which happens each time the view opens.
    var prev = selectedInviteAccountIds();
    var keepPrev = inviteAccountsRendered;
    inviteAccountsRendered = true;

    el.innerHTML = inviteConnections.map(function (c) {
      var on = keepPrev ? prev.indexOf(c.id) !== -1 : true;
      return '<label class="daychk"><input type="checkbox" data-account="' + esc(c.id) + '"' + (on ? ' checked' : '') + ' />' +
        '<span>' + esc(c.name) + '<span class="muted" data-cap="' + esc(c.id) + '"></span></span></label>';
    }).join('') + '<p class="muted" id="inviteCapacity"></p>';

    $$('#inviteAccountList input[data-account]').forEach(function (cb) {
      cb.addEventListener('change', function () { refreshInviteCapacity(); syncInviteValidity(); });
    });

    refreshInviteCapacity();
  }

  /**
   * How much each ticked account can still send right now.
   *
   * These are the same per-mailbox caps campaigns consume, so an account can legitimately have no
   * room left. Far better to see that here than to have the send quietly do nothing.
   */
  function refreshInviteCapacity() {
    $$('#inviteAccountList [data-cap]').forEach(function (n) { n.textContent = ''; });
    var note = document.getElementById('inviteCapacity');
    var ids = selectedInviteAccountIds();

    if (!ids.length) {
      if (note) note.textContent = 'Tick at least one account to send from.';
      inviteCapacityTotal = 0;
      inviteCapacityKnown = false;
      inviteCapacityAccounts = [];
      syncInviteValidity();
      return;
    }

    // "Not answered yet" must not look like "no room", or one slow request greys the button out.
    inviteCapacityKnown = false;
    if (note) note.textContent = 'Checking what each account can send…';

    api('/api/invites/capacity', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ connectionIds: ids }) })
      .then(function (d) {
        var total = 0;
        var accounts = d.accounts || [];

        accounts.forEach(function (a) {
          var node = document.querySelector('#inviteAccountList [data-cap="' + a.connectionId + '"]');
          if (node) {
            node.textContent = a.allowance ? ' — ' + a.allowance + ' left today' : ' — ' + (a.reason || 'cannot send now');
          }
          total += a.allowance || 0;
        });

        inviteCapacityAccounts = accounts;
        inviteCapacityTotal = total;
        inviteCapacityKnown = true;

        if (note) {
          note.textContent = total
            ? 'About ' + total + ' can go out right now across the ticked accounts.'
            : 'None of the ticked accounts can send at the moment — see the reasons above.';
        }
        syncInviteValidity();
      })
      .catch(function (e) {
        // Stay "unknown" rather than "zero": a failed check must not disable the button.
        inviteCapacityKnown = false;
        inviteCapacityAccounts = [];
        if (note) note.textContent = 'Could not check capacity: ' + e.message;
        syncInviteValidity();
      });
  }

  function renderInviteLists() {
    var sel = document.getElementById('inviteList');
    var prev = sel.value;
    sel.innerHTML = '';
    if (!inviteLists.length) {
      sel.innerHTML = '<option value="">No contact lists ready yet</option>';
      sel.disabled = true;
      return;
    }
    sel.disabled = false;
    sel.innerHTML = '<option value="">Select a list…</option>';
    inviteLists.forEach(function (l) {
      var o = document.createElement('option');
      o.value = l.id;
      o.textContent = l.name;
      sel.appendChild(o);
    });
    if (prev && inviteLists.some(function (l) { return l.id === prev; })) sel.value = prev;
  }

  function selectedInviteSegments() {
    var all = document.getElementById('inviteSegAll');
    if (all && all.checked) return [];
    return $$('#inviteSegments .invite-seg:checked').map(function (cb) { return cb.value; });
  }

  function renderInviteSegments(result) {
    var wrap = document.getElementById('inviteSegments');
    wrap.innerHTML = '';
    var segs = (result && Array.isArray(result.segments)) ? result.segments : [];
    if (!segs.length) {
      wrap.innerHTML = '<p class="muted">This list hasn’t been sorted into groups yet — press Sort into groups on the Contact lists page.</p>';
      return;
    }
    var box = document.createElement('div');
    box.className = 'seg-pick';
    var all = document.createElement('label');
    all.className = 'seg-pick__row seg-pick__all';
    all.innerHTML = '<input type="checkbox" id="inviteSegAll" checked /> <span class="seg-pick__name">All groups</span><span class="seg-pick__count">' + segs.length + ' groups</span>';
    box.appendChild(all);
    segs.forEach(function (s) {
      var rows = typeof s.count === 'number' ? s.count : (Array.isArray(s.rows) ? s.rows.length : 0);
      var lab = document.createElement('label');
      lab.className = 'seg-pick__row';
      lab.dataset.seg = s.name;
      lab.innerHTML = '<input type="checkbox" class="invite-seg" value="' + esc(s.name) + '" /> <span class="seg-pick__name">' + esc(s.name) + '</span><span class="seg-pick__count">' + rows + ' rows · <span class="seg-pick__emails"></span></span>';
      box.appendChild(lab);
    });
    wrap.appendChild(box);

    all.querySelector('input').addEventListener('change', function () {
      var on = all.querySelector('input').checked;
      $$('#inviteSegments .invite-seg').forEach(function (cb) { cb.checked = false; cb.disabled = on; });
      $$('#inviteSegments .seg-pick__row[data-seg]').forEach(function (r) { r.classList.toggle('is-disabled', on); });
      refreshInvitePreview();
    });
    $$('#inviteSegments .invite-seg').forEach(function (cb) {
      cb.addEventListener('change', refreshInvitePreview);
    });
  }

  function refreshInvitePreview() {
    var listId = document.getElementById('inviteList').value;
    var el = document.getElementById('inviteRecipients');
    if (!listId) {
      el.innerHTML = '<span class="muted">Pick a contact list to see who will be invited.</span>';
      inviteRecipientCount = 0;
      inviteAlreadyInvited = 0;
      updateInviteSegmentCounts(null);
      renderReinviteBlock([], []);
      syncInviteValidity();
      return;
    }
    api('/api/invites/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ listId: listId, segments: selectedInviteSegments() }) })
      .then(function (d) {
        inviteRecipientCount = d.emails.length;
        inviteAlreadyInvited = (d.alreadyInvited || []).length;
        updateInviteSegmentCounts(d.perSegment);
        var html = pill('people', d.emails.length, d.emails.length ? 'ok' : 'danger');
        if (d.duplicatesRemoved) html += pill('duplicates', d.duplicatesRemoved, 'neutral');
        if (d.invalid && d.invalid.length) html += pill('invalid', d.invalid.length, 'warn');
        if (d.alreadyInvited && d.alreadyInvited.length) html += pill('already invited', d.alreadyInvited.length, 'warn');
        if (!d.emails.length) {
          html += ' <span class="muted" style="font-size:0.85rem">' +
            (inviteAlreadyInvited ? 'Nobody new to invite — everyone here has already been invited.' : 'Nobody new to invite.') +
            '</span>';
        }
        el.innerHTML = html;
        renderReinviteBlock(d.alreadyInvited || [], d.previouslyInvited || []);
        syncInviteValidity();
      })
      .catch(function (e) { el.textContent = 'Preview failed: ' + e.message; syncInviteValidity(); });
  }

  /**
   * "Previously invited" block: how many, which event, and a deliberate opt-in to invite them again.
   *
   * Hidden entirely when nobody on this list has been invited yet, so a first send sees no extra
   * noise. Re-inviting is never the default — those people get a second invitation email.
   */
  function renderReinviteBlock(emails, labelled) {
    var wrap = document.getElementById('inviteReinviteWrap');
    if (!wrap) return;

    var note = document.getElementById('inviteReinviteNote');
    var list = document.getElementById('invitePrevList');

    if (!emails.length) {
      wrap.hidden = true;
      if (note) note.textContent = '';
      if (list) list.innerHTML = '';
      return;
    }

    wrap.hidden = false;
    if (note) {
      note.textContent = emails.length + (emails.length === 1 ? ' person was' : ' people were') +
        ' already invited to this list. Ticking the box invites them again — they will get a second invitation.';
    }

    var labelFor = {};
    labelled.forEach(function (p) { labelFor[p.email] = p.label; });

    var shown = emails.slice(0, 25).map(function (email) {
      return '<div>' + esc(email) + ' — ' + esc(labelFor[email] || 'previously invited') + '</div>';
    }).join('');
    var more = emails.length > 25 ? '<div>…and ' + (emails.length - 25) + ' more</div>' : '';
    if (list) list.innerHTML = shown + more;
  }

  function updateInviteSegmentCounts(perSegment) {
    $$('#inviteSegments .seg-pick__row[data-seg]').forEach(function (row) {
      var cnt = row.querySelector('.seg-pick__emails');
      if (!cnt) return;
      if (!perSegment) { cnt.textContent = ''; return; }
      var m = perSegment.filter(function (s) { return s.name === row.dataset.seg; })[0];
      cnt.textContent = m ? (m.emails.length + ' emails') : '0 emails';
    });
  }

  function renderInviteEventPreview() {
    var el = document.getElementById('inviteEventPreview');
    var start = document.getElementById('inviteStart').value;
    var end = document.getElementById('inviteEnd').value;
    var tz = document.getElementById('inviteTimezone').value.trim();
    if (!start || !end) { el.className = 'invite-event-preview'; el.textContent = 'Add a start and end time.'; return; }
    var min = Math.round((new Date(end) - new Date(start)) / 60000);
    if (min <= 0) { el.className = 'invite-event-preview is-invalid'; el.textContent = 'End must be after start.'; return; }
    var fmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    var parts = [];
    try { parts.push(fmt.format(new Date(start))); parts.push('–'); parts.push(fmt.format(new Date(end))); } catch (e) {}
    parts.push('· ' + min + ' min');
    if (tz) parts.push('· ' + tz);
    var isPast = new Date(start) < new Date();
    el.className = 'invite-event-preview' + (isPast ? ' is-warn' : '');
    el.textContent = parts.join(' ');
    if (isPast) el.textContent += ' — start is in the past';
  }

  function autoEnd() {
    var start = document.getElementById('inviteStart').value;
    var endEl = document.getElementById('inviteEnd');
    if (!start) return;
    if (endEl.value && endEl.dataset.auto !== '1') return;
    var d = new Date(start);
    if (isNaN(d.getTime())) return;
    d.setMinutes(d.getMinutes() + 60);
    endEl.value = d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    endEl.dataset.auto = '1';
  }

  /** One rule for the re-invite opt-in, shared by the button state and the click handler. */
  function reinviteTicked() {
    var box = document.getElementById('inviteReinvite');
    return !!(box && box.checked);
  }

  /**
   * The round plan for the composer: how many per round, how many rounds, and when the next one is.
   * This is an estimate — each account's mailbox cap can shrink a round — so it says "up to".
   */
  function refreshInviteBatchPreview() {
    var el = document.getElementById('inviteBatchPreview');
    if (!el) return;
    var box = document.getElementById('inviteBatch');
    if (!box || !box.checked) {
      el.textContent = '';
      return;
    }

    var accounts = selectedInviteAccountIds().length;
    var batch = Number(document.getElementById('inviteBatchSize').value) || 0;
    var hours = Math.max(0, Number(document.getElementById('inviteBatchDelay').value) || 0);
    var reach = inviteRecipientCount + (reinviteTicked() ? inviteAlreadyInvited : 0);
    if (!accounts || !batch) {
      el.textContent = 'Pick accounts and a recipients-per-event value to see the round plan.';
      return;
    }
    if (!reach) {
      el.textContent = 'Pick a list with people to invite to see the round plan.';
      return;
    }

    var perRound = accounts * batch;
    var rounds = Math.max(1, Math.ceil(reach / perRound));
    var next = prettyDate(Date.now() + hours * 3600000);
    var text = accounts + ' account' + (accounts === 1 ? '' : 's') + ' × ' + batch + ' = up to ' + perRound +
      ' per round · ' + rounds + ' round' + (rounds === 1 ? '' : 's') + ' · next round ' + next + '.';

    var start = document.getElementById('inviteStart').value;
    var stop = start ? new Date(start).getTime() : NaN;
    if (Number.isFinite(stop)) {
      var fit = hours > 0 ? Math.max(0, Math.floor((stop - Date.now()) / (hours * 3600000)) + 1) : rounds;
      if (rounds > fit) {
        text += ' Only about ' + fit + ' round' + (fit === 1 ? '' : 's') + ' fit before the event starts.';
      }
    }
    el.textContent = text;
  }

  function syncInviteValidity() {
    var btn = document.getElementById('inviteSend');
    var why = document.getElementById('inviteWhy');
    var reasons = [];

    if (!selectedInviteAccountIds().length) reasons.push('pick a Google account');
    if (!document.getElementById('inviteList').value) reasons.push('choose a contact list');
    if (!document.getElementById('inviteSummary').value.trim()) reasons.push('add an event title');

    var start = document.getElementById('inviteStart').value;
    var end = document.getElementById('inviteEnd').value;
    if (!start || !end) reasons.push('set start and end times');
    else if (new Date(end) <= new Date(start)) reasons.push('make the end later than the start');

    // Reach mirrors what the click handler will actually send: fresh people, plus the already-invited
    // ones when the opt-in is ticked. Those two used to disagree, which left the button greyed with
    // no way to satisfy it — so when the box is the answer, say so.
    var reach = inviteRecipientCount + (reinviteTicked() ? inviteAlreadyInvited : 0);
    if (!reach) {
      reasons.push(inviteAlreadyInvited
        ? 'tick "also invite people who were already invited"'
        : 'pick a list with people to invite');
    }

    // Only block on capacity once we actually know it, and name which account is the problem.
    if (inviteCapacityKnown && !inviteCapacityTotal) {
      var blocked = inviteCapacityAccounts
        .filter(function (a) { return !a.allowance; })
        .map(function (a) { return a.name + ': ' + (a.reason || 'cannot send'); });
      reasons.push('an account with room to send' + (blocked.length ? ' (' + blocked.join('; ') + ')' : ''));
    }

    btn.disabled = reasons.length > 0;

    // A disabled button shows no tooltip in any browser, so the reason has to be readable text.
    if (why) {
      if (reasons.length) {
        why.textContent = 'Before you can send: ' + reasons.join(' · ');
        why.classList.add('invite-actions__note--blocking');
      } else {
        why.textContent = 'Guest list is hidden from invitees';
        why.classList.remove('invite-actions__note--blocking');
      }
    }
    refreshInviteBatchPreview();
  }

  function renderInviteSummaryStrip(invites) {
    var el = document.getElementById('inviteSummaryStrip');
    var sent = invites.filter(function (i) { return i.status === 'sent' || i.status === 'partial'; }).length;
    var reached = invites.reduce(function (a, i) { return a + (i.recipientCount || 0); }, 0);
    var last = invites.length ? relativeTime(invites[0].createdAt) : '—';
    el.innerHTML =
      '<div class="summary__item"><span class="summary__value">' + sent + '</span><span class="summary__label">invites sent</span></div>' +
      '<div class="summary__item"><span class="summary__value">' + reached + '</span><span class="summary__label">people reached</span></div>' +
      '<div class="summary__item"><span class="summary__value">' + last + '</span><span class="summary__label">last sent</span></div>';
  }

  /** One account's name, or "3 accounts" for a split send. Safe on records written before this. */
  function inviteAccountLabel(inv) {
    var used = (inv.senders || []).filter(function (s) { return s.sent > 0; });
    if (used.length > 1) return used.length + ' accounts';
    if (used.length === 1) return used[0].connectionName;
    return inv.connectionName || '—';
  }

  function renderInviteResult(r) {
    var el = document.getElementById('inviteResult');
    el.hidden = false;
    var links = ((r.invite && r.invite.batches) || []).map(function (b) {
      return b.htmlLink ? '<a href="' + esc(b.htmlLink) + '" target="_blank" rel="noopener">open event</a>' : '';
    }).filter(Boolean).join(', ');
    var unplaced = (r.skipped && r.skipped.unplaced) || 0;
    var verifyNote = '';
    if (r.excludedByVerification) {
      verifyNote += r.excludedByVerification + ' address' + (r.excludedByVerification === 1 ? '' : 'es') +
        ' skipped by email verification. ';
    }
    if (r.verificationWarnings && r.verificationWarnings.length) {
      verifyNote += esc(r.verificationWarnings.join(' ')) + ' ';
    }
    var verifyWarn = !!(r.excludedByVerification || (r.verificationWarnings && r.verificationWarnings.length));

    if (r.schedule) {
      el.className = 'invite-result ' + (verifyWarn ? 'invite-result--warning' : 'invite-result--success');
      var scheduled = 'Sent to ' + r.sent + ' now. ' + r.schedule.remainingCount +
        ' more will be invited in rounds of up to ' + r.schedule.batchSize + ' per account; next round ' +
        prettyDate(r.schedule.nextAt) + '.';
      if (r.batchWarning) scheduled += ' ' + esc(r.batchWarning) + '.';
      el.innerHTML = scheduled + ' ' + verifyNote + (links ? ' — ' + links : '');
      return;
    }

    if (r.ok && !unplaced) {
      el.className = 'invite-result ' + (verifyWarn ? 'invite-result--warning' : 'invite-result--success');
      el.innerHTML = 'Sent to ' + r.sent + ' recipient' + (r.sent === 1 ? '' : 's') + (links ? ' — ' + links : '') +
        '. ' + verifyNote;
      return;
    }

    // Anything short of "all of them went" gets the eye-catching styling, including the case where
    // there was simply no headroom left — those people have not been invited and do need a retry.
    el.className = 'invite-result invite-result--error';
    var bits = [];
    if (r.sent) bits.push(r.sent + ' went out');
    if (r.failed) bits.push(r.failed + ' failed');
    if (unplaced) bits.push(unplaced + ' not sent — no room left today, try again later');
    var why = (r.invite && r.invite.error) ? esc(r.invite.error) + '. ' : '';
    var warning = r.batchWarning ? esc(r.batchWarning) + '. ' : '';
    el.innerHTML = warning + why + verifyNote + (bits.join(', ') || 'nothing went through') + (links ? ' — ' + links : '') + '.';
  }

  function renderInvitePrereqs() {
    var pre = document.getElementById('invitePrereqs');
    var composer = document.getElementById('inviteComposer');
    var problem = null;
    if (!inviteConnections.length) {
      problem = { title: 'No Google accounts linked', text: 'You need at least one active Google account to send invites from.', cta: 'Go to Google accounts', view: 'connections' };
    } else if (!inviteLists.length) {
      problem = { title: 'No contact lists ready', text: 'Upload your contacts and sort them into groups first, then come back here to invite them.', cta: 'Go to Contact lists', view: 'lists' };
    }
    if (problem) {
      pre.hidden = false;
      composer.hidden = true;
      document.getElementById('invitePrereqsTitle').textContent = problem.title;
      document.getElementById('invitePrereqsText').textContent = problem.text;
      var cta = document.getElementById('invitePrereqsCta');
      cta.textContent = problem.cta;
      cta.hidden = false;
      cta.onclick = function () { showView(problem.view); };
    } else {
      pre.hidden = true;
      composer.hidden = false;
    }
  }

  function loadInviteHistory() {
    return Promise.all([
      api('/api/invites').then(function (d) { return d.invites || []; }).catch(function () { return []; }),
      api('/api/invites/schedules').then(function (d) { return d.schedules || []; }).catch(function () { return []; })
    ]).then(function (r) { renderInviteHistory(r[0], r[1]); });
  }

  function renderScheduleTable(schedules) {
    function chip(status) {
      if (status === 'scheduled') return '<span class="chip chip--success">Scheduled</span>';
      if (status === 'paused') return '<span class="chip chip--warning">Paused</span>';
      if (status === 'completed') return '<span class="chip chip--neutral">Finished</span>';
      return '<span class="chip chip--danger">Cancelled</span>';
    }

    var rows = schedules.map(function (s) {
      var id = esc(s.id);
      var actions = '';
      if (s.status === 'scheduled') {
        actions = '<button class="btn btn--ghost btn--sm" data-action="pauseSchedule" data-id="' + id + '">Pause</button>' +
          ' <button class="btn btn--ghost btn--sm" data-action="cancelSchedule" data-id="' + id + '">Cancel</button>';
      } else if (s.status === 'paused') {
        actions = '<button class="btn btn--ghost btn--sm" data-action="resumeSchedule" data-id="' + id + '">Resume</button>' +
          ' <button class="btn btn--ghost btn--sm" data-action="cancelSchedule" data-id="' + id + '">Cancel</button>';
      }
      var next = (s.status === 'scheduled' || s.status === 'paused') ? prettyDate(s.nextAt) : '—';
      var delay = s.delayMs ? Math.round(s.delayMs / 3600000) + ' h' : 'back-to-back';
      var rounds = (s.rounds || []).length;
      return '<tr>' +
        '<td><strong>' + esc(s.event.summary) + '</strong><div class="muted" style="font-size:0.8rem">' + esc(s.listName) + '</div></td>' +
        '<td>' + s.remainingCount + '</td>' +
        '<td>' + s.batchSize + ' / account</td>' +
        '<td>' + esc(delay) + '</td>' +
        '<td>' + esc(next) + '</td>' +
        '<td>' + rounds + '</td>' +
        '<td>' + chip(s.status) + (s.error ? '<div class="muted" style="font-size:0.75rem">' + esc(s.error) + '</div>' : '') + '</td>' +
        '<td>' + actions + '</td>' +
        '</tr>';
    }).join('');

    return '<div class="table-scroll"><table class="map" aria-label="Scheduled batches"><thead><tr>' +
      '<th>What</th><th>Left</th><th>Per round</th><th>Delay</th><th>Next</th><th>Rounds</th><th>Status</th><th></th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function renderInviteHistory(invites, schedules) {
    var el = document.getElementById('inviteHistory');
    renderInviteSummaryStrip(invites);
    var scheduled = schedules || [];
    if (!invites.length && !scheduled.length) {
      el.innerHTML = '<div class="empty"><div class="empty__icon">' + icon('send') + '</div><h2 class="empty__title">No invitations yet</h2><p class="empty__text">Send your first invitation and it will show up here.</p></div>';
      return;
    }

    var rows = invites.map(function (inv) {
      var links = inv.batches && inv.batches.length
        ? inv.batches.map(function (b) { return b.htmlLink ? '<a class="btn btn--outline btn--sm" href="' + esc(b.htmlLink) + '" target="_blank" rel="noopener">Open event</a>' : ''; }).join(' ')
        : '';
      var err = inv.error ? '<div class="muted" style="font-size:0.75rem; margin-top:0.2rem">' + esc(inv.error) + '</div>' : '';
      return '<tr>' +
        '<td><strong>' + esc(inv.summary) + '</strong><div class="muted" style="font-size:0.8rem">' + esc(inv.listName) + '</div></td>' +
        '<td>' + esc(inviteAccountLabel(inv)) + '</td>' +
        '<td>' + inv.recipientCount + '</td>' +
        '<td>' + inviteChip(inv.status) + err + '</td>' +
        '<td title="' + esc(fullDate(inv.createdAt)) + '">' + relativeTime(inv.createdAt) + '</td>' +
        '<td>' + links + ' <button class="btn btn--ghost btn--sm" data-action="deleteInvite" data-id="' + esc(inv.id) + '" aria-label="Delete invite record">Delete</button></td>' +
        '</tr>';
    }).join('');

    var history = invites.length
      ? '<table class="map" aria-label="Invite history"><thead><tr><th>What</th><th>Google account</th><th>People</th><th>Status</th><th>Sent</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>'
      : '<p class="muted">No completed invitation history yet.</p>';

    el.innerHTML = history +
      (scheduled.length
        ? '<h3 class="detail__sub">Scheduled batches</h3>' + renderScheduleTable(scheduled)
        : '');
  }

  function goToInvite(listId) {
    showView('invites');
    loadInvitesView().then(function () {
      document.getElementById('inviteList').value = listId || '';
      var list = inviteLists.filter(function (l) { return l.id === listId; })[0];
      if (list) document.getElementById('inviteSummary').value = list.name;
      document.getElementById('inviteList').dispatchEvent(new Event('change'));
    });
  }

  document.getElementById('inviteList').addEventListener('change', function () {
    var id = this.value;
    if (!id) {
      document.getElementById('inviteSegments').innerHTML = '<p class="muted">Choose a list to see its groups.</p>';
      document.getElementById('inviteRecipients').textContent = 'Pick a contact list to see who will be invited.';
      // This path writes the preview directly, so the counts feeding the button must be cleared here too.
      inviteRecipientCount = 0;
      inviteAlreadyInvited = 0;
      renderReinviteBlock([], []);
      syncInviteValidity();
      return;
    }
    api('/api/lists/' + id).then(function (d) {
      var list = d.list;
      renderInviteSegments(list && list.result);
      if (!document.getElementById('inviteSummary').value.trim()) {
        document.getElementById('inviteSummary').value = (list && list.name) || '';
      }
      refreshInvitePreview();
    }).catch(function (e) { toast(e.message, 'error'); });
  });

  document.getElementById('invitePreview').addEventListener('click', refreshInvitePreview);
  document.getElementById('inviteBatch').addEventListener('change', function () {
    document.getElementById('inviteBatchFields').hidden = !this.checked;
    refreshInviteBatchPreview();
  });
  ['inviteBatchSize', 'inviteBatchDelay'].forEach(function (id) {
    document.getElementById(id).addEventListener('input', refreshInviteBatchPreview);
  });

  document.getElementById('inviteDraftAi').addEventListener('click', function () {
    var listId = document.getElementById('inviteList').value;
    withBusy(this, api('/api/invites/copy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ listId: listId }) }))
      .then(function (d) {
        if (d.summary) document.getElementById('inviteSummary').value = d.summary;
        if (d.description) setRichTextareaValue('inviteDescription', d.description, true);
        toast('Draft ready', 'success');
      })
      .catch(function (e) { toast(e.message, 'error'); });
  });

  document.getElementById('inviteSend').addEventListener('click', function () {
    var connectionIds = selectedInviteAccountIds();
    var listId = document.getElementById('inviteList').value;
    var summary = document.getElementById('inviteSummary').value.trim();
    var start = document.getElementById('inviteStart').value;
    var end = document.getElementById('inviteEnd').value;
    if (!connectionIds.length) { toast('Tick at least one Google account first', 'error'); return; }
    if (!listId) { toast('Choose a contact list', 'error'); return; }
    if (!summary) { toast('Event title is required', 'error'); return; }
    if (!start || !end) { toast('Add a start and end time', 'error'); return; }
    if (new Date(end) <= new Date(start)) { toast('End must be after start', 'error'); return; }

    var batching = document.getElementById('inviteBatch').checked;
    var batchSize = 0;
    var batchHours = 0;
    if (batching) {
      batchSize = Number(document.getElementById('inviteBatchSize').value);
      batchHours = Number(document.getElementById('inviteBatchDelay').value);
      if (!Number.isFinite(batchSize) || batchSize < 1 || batchSize > 1000) {
        toast('Recipients per event must be between 1 and 1000', 'error');
        return;
      }
      if (!Number.isFinite(batchHours) || batchHours < 0) {
        toast('The wait between rounds must be zero or more', 'error');
        return;
      }
      if (new Date(start).getTime() <= Date.now()) {
        toast('The event must start in the future to send invitations in batches', 'error');
        return;
      }
    }

    api('/api/invites/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ listId: listId, segments: selectedInviteSegments() }) })
      .then(function (p) {
        var already = (p.alreadyInvited || []).length;
        var reinvite = reinviteTicked();
        var reach = p.emails.length + (reinvite ? already : 0);

        if (!reach) { toast('Nobody left to invite — they have all been invited already, or the emails are not valid', 'error'); return; }

        var accounts = connectionIds.length === 1 ? '1 Google account' : connectionIds.length + ' Google accounts';
        var extra = reinvite && already
          ? ' It also re-invites ' + already + ' who were already invited, so they will get a second invitation.'
          : '';
        if (batching) {
          extra += ' It sends up to ' + batchSize + ' per account now, then one more round every ' + batchHours +
            ' hours until everyone is invited or the event starts.';
        }
        return confirmDialog('Send invites?', 'This emails a real calendar invite to ' + reach + ' recipient(s), split across ' + accounts + '.' + extra + ' It cannot be undone.', 'Send')
          .then(function (ok) {
            if (!ok) return;
            var body = {
              connectionIds: connectionIds,
              listId: listId,
              segments: selectedInviteSegments(),
              force: reinvite || undefined,
              batchSize: batching ? Math.floor(batchSize) : undefined,
              delayMinutes: batching ? Math.round(batchHours * 60) : undefined,
              event: {
                summary: summary,
                description: document.getElementById('inviteDescription').value,
                location: document.getElementById('inviteLocation').value,
                start: start,
                end: end,
                timeZone: document.getElementById('inviteTimezone').value || undefined
              }
            };
            return withBusy(document.getElementById('inviteSend'), api('/api/invites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
              .then(function (r) {
                var unplaced = (r.skipped && r.skipped.unplaced) || 0;
                if (r.schedule) {
                  toast('Sent ' + r.sent + ' now — ' + r.schedule.remainingCount + ' more scheduled; next round ' +
                    prettyDate(r.schedule.nextAt), r.batchWarning ? 'error' : 'success');
                } else if (r.batchWarning) {
                  toast('Sent ' + r.sent + ', but ' + r.batchWarning, 'error');
                } else if (r.ok && !unplaced) {
                  toast('Invitations sent (' + r.sent + ' people)', 'success');
                } else if (r.sent) {
                  var why = (r.invite && r.invite.error) ? r.invite.error : "some didn't go through";
                  var tail = unplaced ? ' ' + unplaced + ' had no room left today, so they were left for next time.' : '';
                  toast('Partly sent: ' + r.sent + ' went out — ' + why + tail, 'error');
                } else {
                  var reason = (r.invite && r.invite.error) ? r.invite.error : 'nothing went through';
                  toast('Invite failed: ' + reason, 'error');
                }
                renderInviteResult(r);
                loadInviteHistory();
                refreshInvitePreview();
                refreshInviteCapacity();
              })
              .catch(function (e) { toast(e.message, 'error'); });
          });
      })
      .catch(function (e) { toast(e.message, 'error'); });
  });

  document.getElementById('inviteHistory').addEventListener('click', function (e) {
    var scheduleBtn = e.target.closest('[data-action="pauseSchedule"],[data-action="resumeSchedule"],[data-action="cancelSchedule"]');
    if (scheduleBtn) {
      var action = scheduleBtn.dataset.action;
      var command = action === 'pauseSchedule' ? 'pause' : action === 'resumeSchedule' ? 'resume' : 'cancel';
      withBusy(scheduleBtn, api('/api/invites/schedules/' + scheduleBtn.dataset.id + '/' + command, { method: 'POST' }))
        .then(function () { toast('Scheduled batch updated', 'success'); loadInviteHistory(); })
        .catch(function (err) { toast(err.message, 'error'); });
      return;
    }

    var btn = e.target.closest('[data-action="deleteInvite"]');
    if (!btn) return;
    confirmDialog('Delete invite record?', 'This only removes the history entry — the calendar event and invitations remain in Google.', 'Delete').then(function (ok) {
      if (!ok) return;
      api('/api/invites/' + btn.dataset.id, { method: 'DELETE' })
        .then(function () { toast('Record deleted', 'success'); loadInviteHistory(); })
        .catch(function (err) { toast(err.message, 'error'); });
    });
  });

  document.getElementById('listResultInvite').addEventListener('click', function () {
    if (currentListResultId) goToInvite(currentListResultId);
  });

  document.getElementById('inviteStart').addEventListener('input', function () {
    autoEnd();
    renderInviteEventPreview();
    syncInviteValidity();
  });
  document.getElementById('inviteEnd').addEventListener('input', function () {
    this.dataset.auto = '0';
    renderInviteEventPreview();
    syncInviteValidity();
  });
  document.getElementById('inviteTimezone').addEventListener('input', function () {
    renderInviteEventPreview();
    syncInviteValidity();
  });
  document.getElementById('inviteSummary').addEventListener('input', syncInviteValidity);
  var inviteReinviteBox = document.getElementById('inviteReinvite');
  if (inviteReinviteBox) inviteReinviteBox.addEventListener('change', syncInviteValidity);

  /* ---- Attendance ---- */
  var attendanceSessions = [];
  var currentSessionId = null;
  var currentSessionData = null;
  var currentAttendanceData = null;
  var sessionDetailTab = 'people';
  var expandedPeople = {};
  var RESULT_LABELS = {
    attended: 'Attended',
    partial: 'Brief visit',
    no_show: 'No-show',
    not_invited: 'Walk-in'
  };
  var RESULT_ORDER = ['attended', 'partial', 'no_show', 'not_invited'];

  function replaceSessionRecord(updated) {
    if (!updated) return;
    var index = attendanceSessions.findIndex(function (s) { return s.id === updated.id; });
    if (index >= 0) attendanceSessions[index] = updated;
    currentSessionData = updated;
  }

  function resultLabel(status) {
    return RESULT_LABELS[status] || status || '—';
  }

  function sessionChip(status) {
    if (status === 'synced') return '<span class="chip chip--success">Ready</span>';
    if (status === 'failed') return '<span class="chip chip--danger">Failed</span>';
    return '<span class="chip chip--neutral">Waiting</span>';
  }

  function providerLabel(p) {
    if (p === 'google_meet') return 'Google Meet';
    if (p === 'webinargeek') return 'WebinarGeek';
    return 'Zoom';
  }

  /* ---- After-call setups: what happens to attendees, separate from the Google account ---- */
  var callSetups = [];
  var callSetupUsage = {};

  function loadCallSetups() {
    return api('/api/call-setups').then(function (d) {
      callSetups = d.setups || [];
      callSetupUsage = d.usage || {};
      return callSetups;
    });
  }

  function callSetupById(id) {
    if (!id) return null;
    return callSetups.filter(function (x) { return x.id === id; })[0] || null;
  }

  function connectionName(id) {
    var c = (state.connections || []).filter(function (x) { return x.id === id; })[0];
    return c ? c.name : 'a linked Google account';
  }

  function callSetupDetail(setup) {
    if (setup.method === 'webhook') {
      var labels = resultWebhookLabels(setup.resultWebhooks);
      var bits = [];
      if (labels.length) bits.push('Webhooks: ' + labels.join(', '));
      if (setup.actions && setup.actions.roster && setup.actions.roster.url) bits.push('Call report webhook');
      return bits.join(' · ') || 'No webhook URLs yet';
    }
    if (setup.credentialsConnectionId) return 'Vibesuite login from ' + connectionName(setup.credentialsConnectionId);
    return setup.ghlLocationId ? 'Location ' + setup.ghlLocationId : 'No location yet';
  }

  function renderCallSetupsList() {
    var el = document.getElementById('callSetupsList');
    if (!el) return;
    if (!callSetups.length) {
      el.innerHTML = '<p class="muted">No setups yet. Create one, then choose it when you add a call.</p>';
      return;
    }
    el.innerHTML = callSetups.map(function (setup) {
      var used = callSetupUsage[setup.id] || 0;
      return '<div class="conn">' +
        '<div class="conn__main">' +
          '<div class="conn__head"><span class="conn__name">' + esc(setup.name) + '</span>' +
            '<span class="chip chip--neutral">' + (setup.method === 'webhook' ? 'Webhooks' : 'Vibesuite API') + '</span></div>' +
          '<div class="conn__meta">' +
            badge(used ? 'Used by ' + used + ' call' + (used === 1 ? '' : 's') : 'Not used yet') +
            badge(callSetupDetail(setup)) +
          '</div>' +
        '</div>' +
        '<div class="conn__actions">' +
          '<button type="button" class="btn btn--ghost btn--sm" data-setup-action="edit" data-setup-id="' + esc(setup.id) + '">Edit</button>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-setup-action="delete" data-setup-id="' + esc(setup.id) + '">Delete</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function openCallSetups() {
    renderCallSetupsList();
    openModal('callSetups');
    loadCallSetups().then(renderCallSetupsList).catch(function (e) { toast(e.message, 'error'); });
  }

  function loadAttendance() {
    document.getElementById('sessionsList').innerHTML = skeletonCards(3);
    return Promise.all([
      api('/api/sessions'),
      loadCallSetups().catch(function () { return callSetups; })
    ]).then(function (results) {
      var d = results[0];
      attendanceSessions = d.sessions || [];
      renderAttendanceSummary(attendanceSessions);
      renderSessions(attendanceSessions);
    }).catch(function (e) { toast(e.message, 'error'); });
  }

  function renderAttendanceSummary(sessions) {
    var el = document.getElementById('attendanceSummaryStrip');
    var synced = sessions.filter(function (s) { return s.status === 'synced'; }).length;
    el.innerHTML =
      '<div class="summary__item"><span class="summary__value">' + sessions.length + '</span><span class="summary__label">calls</span></div>' +
      '<div class="summary__item"><span class="summary__value">' + synced + '</span><span class="summary__label">results ready</span></div>';
  }

  function renderSessions(sessions) {
    var el = document.getElementById('sessionsList');
    el.innerHTML = '';
    if (!sessions.length) {
      el.innerHTML = '<div class="empty"><div class="empty__icon">' + icon('video') + '</div><h2 class="empty__title">No calls yet</h2><p class="empty__text">Add a call to see who joined and send the results.</p><button class="btn btn--accent" id="emptySessionsCta">+ Add call</button></div>';
      document.getElementById('emptySessionsCta').addEventListener('click', openNewSession);
      return;
    }
    sessions.forEach(function (s) {
      var box = document.createElement('div');
      box.className = 'conn';
      box.innerHTML =
        '<div class="conn__main">' +
          '<div class="conn__head"><span class="conn__name">' + esc(s.title) + '</span>' + sessionChip(s.status) + '</div>' +
          '<div class="conn__meta">' +
            '<span class="conn__cal">' + icon('video') + esc(providerLabel(s.provider)) + ' ' + esc(s.sessionType || 'meeting') + ' · ' + esc(s.externalId) + '</span>' +
            badge(prettyDateZ(s.startTime)) +
            badge(sessionActionSource(s)
              ? 'Actions: ' + sessionActionSource(s).name
              : (hasSessionResultWebhooks(s) ? 'Post-call webhooks' : 'No after-call setup')) +
          '</div>' +
          (s.error ? '<div class="muted" style="font-size:0.8rem">' + esc(s.error) + '</div>' : '') +
          ((s.warnings || []).length
            ? '<div class="muted" style="font-size:0.8rem">' + s.warnings.map(function (w) { return esc(w); }).join(' ') + '</div>'
            : '') +
        '</div>' +
        '<div class="conn__actions">' +
          '<button class="btn btn--primary btn--sm" data-action="syncSession" data-id="' + esc(s.id) + '">Sync</button>' +
          '<button class="btn btn--ghost btn--sm" data-action="openSession" data-id="' + esc(s.id) + '">View results</button>' +
          '<button class="btn btn--danger btn--sm" data-action="deleteSession" data-id="' + esc(s.id) + '">Delete</button>' +
        '</div>';
      el.appendChild(box);
    });
  }

  function syncSession(id, btn) {
    var button = btn || document.querySelector('#sessionsList [data-action="syncSession"][data-id="' + id + '"]');
    withBusy(button, api('/api/sessions/' + id + '/sync', { method: 'POST' }))
      .then(function (r) {
        // Pending means Zoom has no report yet; saying "synced (0 attended)" would be a lie.
        if (r.status === 'pending') {
          toast('Zoom has no report for this call yet — it will retry automatically.', 'info');
        } else {
          var unlisted = (r.report.attendedNotInvited || []).length;
          toast('Results synced (' + r.report.attendedCount + ' attended, ' + r.report.noShowCount + ' no-show' +
            (unlisted ? ', ' + unlisted + ' walk-in' + (unlisted === 1 ? '' : 's') : '') + ')', 'success');
        }
        loadAttendance();
        if (currentSessionId === id && !document.getElementById('sessionDetail').hidden) openSession(id);
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function openSession(id, tab) {
    currentSessionId = id;
    sessionWorkflowPreview = null;
    sessionDetailTab = tab || 'people';
    expandedPeople = {};
    api('/api/sessions/' + id).then(function (d) {
      currentSessionData = d.session;
      currentAttendanceData = d.attendance || null;
      renderSessionDetail(d.session, d.attendance);
      // Re-rendering an already-open detail must not stack a second copy on the modal stack.
      if (document.getElementById('sessionDetail').hidden) openModal('sessionDetail');
    }).catch(function (e) { toast(e.message, 'error'); });
  }

  var editingSessionId = null;
  var editSessionActionOriginal = '';
  var editSessionListLoaded = false;

  function openEditSession() {
    if (!currentSessionId) return;
    editingSessionId = currentSessionId;
    var session = attendanceSessions.filter(function (s) { return s.id === editingSessionId; })[0];

    function fill(s) {
      document.getElementById('editSessionType').value = s.sessionType || 'meeting';
      document.getElementById('editSessionId').value = s.externalId || '';
      document.getElementById('editSessionNote').textContent = s.status === 'pending'
        ? 'Saving resets the sync and tries again immediately.'
        : '';
      editSessionListLoaded = false;
      var connSel = document.getElementById('editSessionConnection');
      connSel.innerHTML = '<option value="">None</option>' + (state.connections || []).map(function (c) {
        return '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>';
      }).join('');
      connSel.value = s.connectionId || '';
      var actionSel = document.getElementById('editSessionActionSetup');
      var legacyConn = sessionActionConnection(s);
      actionSel.innerHTML = '<option value="">None</option>' +
        (legacyConn ? '<option value="__legacy">' + esc(legacyConn.name) + ' (older account template)</option>' : '') +
        callSetups.map(function (setup) {
          return '<option value="' + esc(setup.id) + '">' + esc(setup.name) + '</option>';
        }).join('');
      editSessionActionOriginal = s.attendanceActionSetupId || (legacyConn ? '__legacy' : '');
      actionSel.value = editSessionActionOriginal;
      api('/api/lists').then(function (d) {
        var listSel = document.getElementById('editSessionList');
        listSel.innerHTML = '<option value="">None</option>' + (d.lists || []).map(function (l) {
          return '<option value="' + esc(l.id) + '">' + esc(l.name) + '</option>';
        }).join('');
        listSel.value = s.listId || '';
        editSessionListLoaded = true;
      }).catch(function () { /* leave the picker unusable rather than clearing the stored list */ });
      var wrap = document.getElementById('editSessionHostWrap');
      var sel = document.getElementById('editSessionHost');
      api('/api/zoom/accounts').then(function (d) {
        var accounts = d.accounts || [];
        wrap.hidden = accounts.length === 0;
        sel.innerHTML = '<option value="">Automatic</option>' + accounts.map(function (a) {
          return '<option value="' + esc(a.userId) + '">' + esc(a.email || a.userId) + '</option>';
        }).join('');
        sel.value = s.zoomUserId || '';
      }).catch(function () { /* the picker stays on Automatic */ });
      openModal('editSession');
    }

    if (session) {
      fill(session);
      return;
    }
    api('/api/sessions/' + editingSessionId).then(function (d) {
      fill(d.session);
    }).catch(function (e) { toast(e.message, 'error'); });
  }

  function saveEditSession() {
    if (!editingSessionId) return;
    var id = editingSessionId;
    var actionValue = document.getElementById('editSessionActionSetup').value;
    var actionChanged = actionValue !== (editSessionActionOriginal || '');
    var body = {
      sessionType: document.getElementById('editSessionType').value,
      externalId: document.getElementById('editSessionId').value.trim()
    };
    if (actionChanged && actionValue !== '__legacy') body.attendanceActionSetupId = actionValue || null;
    // Only send the host when the picker actually loaded; otherwise an API hiccup would clear it.
    if (!document.getElementById('editSessionHostWrap').hidden) {
      body.zoomUserId = document.getElementById('editSessionHost').value || null;
    }
    if (editSessionListLoaded) {
      body.listId = document.getElementById('editSessionList').value || null;
    }
    body.connectionId = document.getElementById('editSessionConnection').value || null;

    var session = attendanceSessions.filter(function (s) { return s.id === id; })[0];
    var save = function () {
      withBusy(document.getElementById('editSessionSave'), api('/api/sessions/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
        .then(function () {
          closeModal('editSession');
          toast('Saved — trying again', 'info');
          // Editing exists to un-stick a call, so re-sync now instead of waiting for the hourly poll.
          return api('/api/sessions/' + id + '/sync', { method: 'POST' }).catch(function (e) {
            toast('Saved, but the sync failed: ' + e.message, 'error');
            return null;
          });
        })
        .then(function (r) {
          if (r && r.status === 'pending') toast('Zoom still has no report for this call.', 'info');
          else if (r) toast('Synced — ' + r.report.attendedCount + ' attended', 'success');
          loadAttendance();
          setTimeout(function () { openSession(id); }, 200);
        })
        .catch(function (e) { toast(e.message, 'error'); });
    };

    if (actionChanged && session && session.attendanceActions) {
      confirmDialog(
        actionValue ? 'Reload after-call actions?' : 'Turn off after-call actions?',
        actionValue
          ? 'Changing the setup replaces this call\'s custom tags, workflows and rules with that setup\'s current actions.'
          : 'This call will no longer tag people, add them to workflows or send webhooks after the call.',
        actionValue ? 'Reload and save' : 'Turn off and save'
      ).then(function (ok) { if (ok) save(); });
      return;
    }
    save();
  }

  function afterCallSummaryLine(session) {
    var conn = sessionActionSource(session);
    var actions = conn ? (sessionActionSettings(session) || {}) : {};
    var parts = [];
    if (conn && conn.webhookOnly) {
      parts.push('Webhooks via ' + conn.name);
      if (actions.roster && actions.roster.url) parts.push('Call report webhook on');
      var onlyHooks = (actions.rules || []).filter(function (r) { return r.enabled !== false; });
      if (onlyHooks.length) parts.push(onlyHooks.length + ' per-person webhook' + (onlyHooks.length === 1 ? '' : 's'));
    } else if (conn) {
      var mode = actions.deliveryMode || 'both';
      parts.push('Actions via ' + conn.name);
      parts.push(mode === 'webhook' ? 'Tags off' : 'Tags on');
      var rules = (actions.workflowRules || []).filter(function (r) { return r.enabled !== false; });
      if (rules.length) parts.push(rules.length + ' workflow rule' + (rules.length === 1 ? '' : 's'));
      else if ((actions.workflows || []).length) parts.push('No workflow rules');
      else parts.push('No workflows');
      var ai = actions.aiWorkflow;
      if (ai && ai.enabled && (actions.workflows || []).length) {
        parts.push('AI: ' + (ai.mode === 'auto' ? 'automatic' : 'review first'));
      }
      if (actions.roster && actions.roster.url) parts.push('Call report webhook on');
      var hooks = (actions.rules || []).filter(function (r) { return r.enabled !== false; });
      if (mode !== 'api' && hooks.length) parts.push(hooks.length + ' per-person webhook' + (hooks.length === 1 ? '' : 's'));
    }
    var webhookLabels = resultWebhookLabels(session.attendanceResultWebhooks);
    if (webhookLabels.length) parts.push('Webhooks: ' + webhookLabels.join(', '));
    if (!parts.length) {
      return conn ? 'No after-call actions configured.' : 'Choose an after-call setup or add post-call webhooks.';
    }
    return parts.join(' · ');
  }

  function sessionStatusHTML(session) {
    var meta = [];
    if (session.lastDispatchedAt) meta.push('Last run ' + prettyDate(session.lastDispatchedAt));
    if (session.rosterSentAt) meta.push('Call report sent ' + prettyDate(session.rosterSentAt));
    var error = session.rosterError
      ? '<div class="session-status__error">Call report failed: ' + esc(session.rosterError) + '</div>'
      : '';
    var conn = sessionActionSource(session);
    var webhooks = '<button type="button" class="link-btn" data-session-action="webhooks">Post-call webhooks</button>';
    var manage = conn
      ? '<button type="button" class="link-btn" data-session-action="manage">Manage actions</button>'
      : '<button type="button" class="link-btn" data-session-action="edit">Choose after-call setup</button>';

    return '<div class="session-status">' +
      '<div>' +
        '<div class="session-status__title">After-call actions</div>' +
        '<div class="session-status__line">' + esc(afterCallSummaryLine(session)) + '</div>' +
        (meta.length ? '<div class="session-status__meta">' + esc(meta.join(' · ')) + '</div>' : '') +
        error +
      '</div>' +
      '<div class="conn__actions">' + webhooks + manage + '</div>' +
    '</div>';
  }

  function configureSessionPrimary(session, attendance) {
    var btn = document.getElementById('sessionDispatch');
    if (!btn) return;
    var conn = sessionActionSource(session);
    if (!attendance) {
      btn.textContent = 'Sync';
      btn.dataset.sessionAction = 'sync';
      return;
    }
    if (!conn && !hasSessionResultWebhooks(session)) {
      btn.textContent = 'Set up actions';
      btn.dataset.sessionAction = 'edit';
      return;
    }
    btn.textContent = session.lastDispatchedAt ? 'Send again' : 'Send results';
    btn.dataset.sessionAction = 'dispatch';
  }

  function sessionTabsHTML(attendance) {
    var people = (attendance.attended || []).length + (attendance.attendedNotInvited || []).length + (attendance.noShow || []).length;
    var tabs = [
      ['people', 'People', people],
      ['polls', 'Polls & Q&A', ''],
      ['registration', 'Registration', (attendance.registrantDetails || []).length],
      ['workflows', 'Workflows', (sessionWorkflowPreview && sessionWorkflowPreview.assignments ? sessionWorkflowPreview.assignments.length : '')]
    ];
    return '<div class="session-tabs" role="tablist">' + tabs.map(function (tab) {
      var active = sessionDetailTab === tab[0];
      var count = tab[2] !== '' && tab[2] !== undefined ? ' <span class="session-tab__count">' + tab[2] + '</span>' : '';
      return '<button type="button" class="session-tab' + (active ? ' is-active' : '') + '" data-session-tab="' + tab[0] + '" role="tab" aria-selected="' + (active ? 'true' : 'false') + '">' + tab[1] + count + '</button>';
    }).join('') + '</div>';
  }

  function personKey(p) {
    return String(p.email || p.name || '').toLowerCase();
  }

  function allResultRows(attendance) {
    var rows = [];
    (attendance.attended || []).forEach(function (p) {
      rows.push({ person: p, result: p.status === 'partial' ? 'partial' : 'attended' });
    });
    (attendance.attendedNotInvited || []).forEach(function (p) {
      rows.push({ person: p, result: 'not_invited' });
    });
    (attendance.noShow || []).forEach(function (email) {
      rows.push({ person: { email: email, status: 'no_show' }, result: 'no_show' });
    });
    rows.sort(function (a, b) {
      var ai = RESULT_ORDER.indexOf(a.result);
      var bi = RESULT_ORDER.indexOf(b.result);
      if (ai !== bi) return ai - bi;
      return String(a.person.email || a.person.name || '').localeCompare(String(b.person.email || b.person.name || ''));
    });
    return rows;
  }

  function detailGroup(title, items) {
    if (!items.length) return '';
    return '<div class="person-detail__group"><div class="person-detail__title">' + title + '</div><ul class="person-detail__list">' +
      items.map(function (item) { return '<li>' + item + '</li>'; }).join('') + '</ul></div>';
  }

  function detailLine(label, value) {
    if (value === undefined || value === null || value === '') return '';
    return '<div class="person-detail__fact"><span>' + esc(label) + '</span><strong>' + esc(value) + '</strong></div>';
  }

  function personDetailHTML(p, result) {
    var b = p.behavior;
    var h = result === 'not_invited' ? '<p class="muted">Joined without being on the invited list.</p>' : '';
    if (!b) return h + '<p class="muted">No Zoom behavior for this person — they did not join.</p>';

    var polls = (b.pollAnswers || []).map(function (a) { return esc(a.question) + ': ' + esc(a.answer); });
    var qa = (b.qa || []).map(function (q) { return esc(q.question) + (q.answer ? ' → ' + esc(q.answer) : ''); });
    var reg = (b.registrationAnswers || []).map(function (a) { return esc(a.question) + ': ' + esc(a.answer); });

    var share = [];
    if (b.shareDesktop) share.push('desktop');
    if (b.shareApplication) share.push('application');

    var facts = [
      detailLine('Joined', p.joinedAt ? prettyDate(p.joinedAt) : ''),
      detailLine('Left', p.leftAt ? prettyDate(p.leftAt) : ''),
      detailLine('Joined late', b.joinedLateMinutes !== undefined ? b.joinedLateMinutes + ' min' : ''),
      detailLine('Left early', b.leftEarlyMinutes !== undefined ? b.leftEarlyMinutes + ' min' : ''),
      detailLine('Attended', b.attendedPortionPct !== undefined ? b.attendedPortionPct + '%' : ''),
      detailLine('Device', b.device),
      detailLine('Location', b.location),
      detailLine('Network', b.networkType),
      detailLine('Camera', b.camera),
      detailLine('Microphone', b.microphone),
      detailLine('Shared', share.join(', '))
    ].filter(Boolean).join('');

    var groups = detailGroup('Poll answers', polls) + detailGroup('Q&A', qa) + detailGroup('Registration', reg);
    if (!groups && !facts) return h + '<p class="muted">No extra details.</p>';
    return h + '<div class="person-detail__grid">' +
      (groups ? '<div>' + groups + '</div>' : '') +
      (facts ? '<div class="person-detail__facts">' + facts + '</div>' : '') +
      '</div>';
  }

  function personRowHTML(p, result) {
    var key = personKey(p);
    var open = !!expandedPeople[key];
    var b = p.behavior || {};
    var name = p.name || p.email || '—';
    var email = p.name && p.email ? p.email : '';
    var polls = b.pollQuestionCount ? String(b.pollAnsweredCount || 0) + '/' + b.pollQuestionCount : '—';
    var qa = b.qaAskedCount !== undefined ? String(b.qaAskedCount) : '—';
    var reg = b.registrationAnswerCount !== undefined ? String(b.registrationAnswerCount) : '—';
    var duration = p.durationSec !== undefined ? Math.round(p.durationSec / 60) + ' min' : '—';
    var engagement = p.attentivenessScore !== undefined ? String(p.attentivenessScore) : '—';

    var row = '<tr class="person-row' + (open ? ' is-open' : '') + '">' +
      '<td><button type="button" class="person-toggle" data-person-toggle="' + esc(key) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
        '<span class="person-toggle__name">' + esc(name) + '</span>' +
        (email ? '<span class="person-toggle__email">' + esc(email) + '</span>' : '') +
      '</button></td>' +
      '<td><span class="result-chip result-chip--' + result + '">' + esc(resultLabel(result)) + '</span></td>' +
      '<td>' + duration + '</td><td>' + engagement + '</td><td>' + polls + '</td><td>' + qa + '</td><td>' + reg + '</td></tr>';

    if (open) row += '<tr class="person-detail"><td colspan="7">' + personDetailHTML(p, result) + '</td></tr>';
    return row;
  }

  function callNotesHTML(attendance) {
    var h = '';
    var stats = attendance.sessionStats || {};
    var statKeys = Object.keys(stats);
    if (statKeys.length) {
      h += '<details class="mini-details"><summary>Call details</summary><table class="map"><tbody>' +
        statKeys.map(function (k) { return '<tr><th>' + esc(k) + '</th><td>' + esc(stats[k]) + '</td></tr>'; }).join('') +
        '</tbody></table></details>';
    }
    if ((attendance.absentees || []).length) {
      h += '<details class="mini-details"><summary>Also listed absent by Zoom (' + attendance.absentees.length + ')</summary>' +
        '<p class="muted">' + attendance.absentees.map(function (e) { return esc(e); }).join(' · ') + '</p></details>';
    }
    return h;
  }

  function peopleTabHTML(attendance) {
    var rows = allResultRows(attendance);
    if (!rows.length) return '<p class="muted">No one joined this call.</p>';
    return '<div class="table-scroll"><table class="map people-table"><thead><tr>' +
      '<th>Person</th><th>Result</th><th>Time</th><th>Engagement</th><th>Polls</th><th>Q&amp;A</th><th>Registration</th>' +
      '</tr></thead><tbody>' +
      rows.map(function (row) { return personRowHTML(row.person, row.result); }).join('') +
      '</tbody></table></div>' + callNotesHTML(attendance);
  }

  function pollsTabHTML(attendance) {
    var hasPolls = (attendance.pollSummary || []).length || (attendance.polls || []).length;
    var hasQa = (attendance.qa || []).length;
    if (!hasPolls && !hasQa) return '<p class="muted">No polls or Q&amp;A for this call.</p>';
    var pollHtml = pollSummaryHTML(attendance);
    if (!pollHtml && (attendance.polls || []).length) {
      pollHtml = '<p class="muted">Poll rows are present, but this report predates the poll summary. Sync again to group the answers.</p>';
    }
    return pollHtml + qaTableHTML(attendance);
  }

  function registrationTabHTML(attendance) {
    return registrationTableHTML(attendance) || '<p class="muted">No registration answers for this call.</p>';
  }

  function rerenderSessionDetail(keepScroll) {
    var body = document.querySelector('#sessionDetail .modal__body');
    var top = body ? body.scrollTop : 0;
    renderSessionDetail(currentSessionData, currentAttendanceData);
    if (body) body.scrollTop = keepScroll ? top : 0;
  }

  function renderSessionDetail(session, attendance) {
    document.getElementById('sessionDetailTitle').textContent = session.title || 'Call details';
    var sourceLabels = {
      campaign: 'Campaign',
      invitation: 'Calendar invite',
      list: 'Contact list',
      none: 'Not linked'
    };
    var meta = [
      providerLabel(session.provider) + ' ' + (session.sessionType || 'meeting'),
      FormatDate.formatRange(session.startTime, session.endTime, { zone: true })
    ];
    if (session.externalId) meta.push('ID ' + session.externalId);
    if (attendance && attendance.invitedSource) {
      meta.push('Who was invited: ' + (sourceLabels[attendance.invitedSource] || attendance.invitedSource));
    }

    var body = '<div class="detail__head">' + esc(session.title) + ' ' + sessionChip(session.status) + '</div>' +
      '<div class="session-meta">' + esc(meta.join(' · ')) + '</div>' +
      (session.error ? '<p class="session-meta session-meta--error">' + esc(session.error) + '</p>' : '') +
      ((session.warnings || []).length
        ? '<p class="session-meta">' + session.warnings.map(function (w) { return esc(w); }).join(' · ') + '</p>'
        : '');

    if (!attendance) {
      body += '<p class="muted">' + (session.status === 'pending'
        ? 'Zoom has no report for this call yet. It retries automatically for 24 hours after the call ends.'
        : 'No results synced yet — press Sync.') + '</p>';
      if (session.status !== 'synced' && session.syncDiagnostics) {
        body += '<h3 class="detail__sub">What the last sync tried</h3>' + syncDiagnosticsTable(session.syncDiagnostics);
      }
      document.getElementById('sessionDetailBody').innerHTML = body;
      configureSessionPrimary(session, null);
      return;
    }

    var partialCount = (attendance.attended || []).filter(function (p) { return p.status === 'partial'; }).length;
    var walkIns = (attendance.attendedNotInvited || []).length;
    body += '<div class="summary" style="margin:0.7rem 0 1rem">' +
      '<div class="summary__item"><span class="summary__value">' + fmtCount(attendance.invitedCount) + '</span><span class="summary__label">invited</span></div>' +
      '<div class="summary__item"><span class="summary__value">' + fmtCount(Math.max(0, attendance.attendedCount - partialCount)) + '</span><span class="summary__label">attended</span></div>' +
      '<div class="summary__item"><span class="summary__value">' + fmtCount(partialCount) + '</span><span class="summary__label">brief visits</span></div>' +
      '<div class="summary__item"><span class="summary__value">' + fmtCount(attendance.noShowCount) + '</span><span class="summary__label">no-shows</span></div>' +
      '<div class="summary__item"><span class="summary__value">' + fmtCount(walkIns) + '</span><span class="summary__label">walk-ins</span></div>' +
      '<div class="summary__item"><span class="summary__value">' + Math.round((attendance.attendanceRate || 0) * 100) + '%</span><span class="summary__label">attendance</span></div>' +
      '</div>';

    body += sessionStatusHTML(session);
    body += sessionTabsHTML(attendance);

    var tabBody = '';
    if (sessionDetailTab === 'polls') tabBody = pollsTabHTML(attendance);
    else if (sessionDetailTab === 'registration') tabBody = registrationTabHTML(attendance);
    else if (sessionDetailTab === 'workflows') tabBody = workflowSectionHTML(session, attendance);
    else tabBody = peopleTabHTML(attendance);
    body += '<div id="sessionTabBody" role="tabpanel">' + tabBody + '</div>';

    if (session.status !== 'synced' && session.syncDiagnostics) {
      body += '<h3 class="detail__sub">What the last sync tried</h3>' + syncDiagnosticsTable(session.syncDiagnostics);
    }

    document.getElementById('sessionDetailBody').innerHTML = body;
    configureSessionPrimary(session, attendance);
    if (sessionDetailTab === 'workflows' && sessionWorkflowPreview) {
      renderSessionWorkflowPreview(sessionWorkflowPreview);
    }
  }
  function syncDiagnosticsTable(d) {
    function status(v) { return v === undefined ? 'not tried' : String(v); }
    var rows = (d.attempts || []).map(function (a) {
      return '<tr><td>' + esc(a.type) + '</td><td>' + esc(a.host || 'server-to-server') + '</td>' +
        '<td>' + esc(status(a.reportStatus)) + '</td><td>' + esc(status(a.pastStatus)) + '</td>' +
        '<td>' + esc(a.detail || '—') + '</td></tr>';
    }).join('');

    var sweep = (d.hostSweep || []).length
      ? '<p class="muted">Other hosts checked: ' + d.hostSweep.map(function (p) {
        return esc(p.host) + ' (' + esc(p.type) + ' → ' + p.status + ')';
      }).join(', ') + '</p>'
      : '';

    return '<p class="muted">' + esc(prettyDate(d.at)) + ' · tried as ' + esc(d.sessionType) +
      (d.host ? ' from ' + esc(d.host) : '') + '.</p>' +
      '<div class="table-scroll"><table class="map"><thead><tr><th>Type</th><th>Host</th><th>Report</th><th>Fallback</th><th>Zoom said</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>' + sweep;
  }

  function sessionConnection(session) {
    if (!session.connectionId) return null;
    return (state.connections || []).filter(function (c) { return c.id === session.connectionId; })[0] || null;
  }

  /** Calls from before setups: the Google account whose action template they copied. */
  function sessionActionConnection(session) {
    if (session.attendanceActionSetupId) return null;
    var id = session.attendanceActionConnectionId || (session.attendanceActions ? session.connectionId : null);
    if (!id) return null;
    return (state.connections || []).filter(function (c) { return c.id === id; })[0] || null;
  }

  /** Where a call's after-call actions come from: its setup, or (older calls) a Google account. */
  function sessionActionSource(session) {
    var setup = callSetupById(session.attendanceActionSetupId);
    if (setup) return { name: setup.name, setup: setup, webhookOnly: setup.method === 'webhook' };
    var conn = sessionActionConnection(session);
    if (conn) return { name: conn.name, conn: conn, webhookOnly: false };
    return null;
  }

  var RESULT_WEBHOOK_LABELS = {
    attended: 'Attended',
    partial: 'Brief visit',
    noShow: 'No-show',
    notInvited: 'Walk-in'
  };

  function resultWebhookLabels(webhooks) {
    if (!webhooks) return [];
    return ['attended', 'partial', 'noShow', 'notInvited'].filter(function (key) {
      return !!webhooks[key];
    }).map(function (key) {
      return RESULT_WEBHOOK_LABELS[key];
    });
  }

  function hasSessionResultWebhooks(session) {
    return resultWebhookLabels(session && session.attendanceResultWebhooks).length > 0;
  }

  /** The call's own copy, else its setup's actions, else (older calls) the account template. */
  function sessionActionSettings(session) {
    if (session.attendanceActions) return session.attendanceActions;
    var setup = callSetupById(session.attendanceActionSetupId);
    if (setup) return setup.actions;
    var conn = sessionActionConnection(session);
    if (!conn) return null;
    return {
      deliveryMode: conn.attendanceDeliveryMode || 'both',
      tags: conn.attendanceTags,
      customFieldId: conn.attendanceCustomFieldId,
      workflows: conn.attendanceWorkflows || [],
      workflowRules: conn.attendanceWorkflowRules || [],
      aiWorkflow: conn.attendanceAiWorkflow || { enabled: false, mode: 'preview', confidenceThreshold: 0.7, maxAttendees: 25 },
      rules: conn.attendanceRules || [],
      roster: conn.attendanceRoster,
      rosterTokenSet: !!conn.attendanceRosterTokenSet
    };
  }

  function workflowStatusChip(status) {
    if (status === 'applied') return '<span class="chip chip--success">Added</span>';
    if (status === 'failed') return '<span class="chip chip--danger">Failed</span>';
    return '<span class="chip chip--neutral">Skipped</span>';
  }

  function workflowAssignmentsTable(assignments) {
    if (!assignments.length) return '<p class="muted">No workflows added from this call yet.</p>';
    var rows = assignments.slice(0, 200).map(function (a) {
      var detail = [a.reason, a.error].filter(Boolean).join(' · ');
      var confidence = a.confidence !== undefined ? ' · ' + Math.round(a.confidence * 100) + '%' : '';
      return '<tr><td>' + esc(a.email || a.name || '—') + '</td><td>' + esc(a.workflowName || a.workflowId) + '</td>' +
        '<td>' + esc(workflowSourceLabel(a.source)) + confidence + '</td><td>' + workflowStatusChip(a.status) + '</td>' +
        '<td>' + esc(detail) + '</td><td>' + esc(prettyDate(a.at)) + '</td></tr>';
    }).join('');
    return '<div class="table-scroll"><table class="map"><thead><tr><th>Person</th><th>Workflow</th><th>Source</th><th>Status</th><th>Detail</th><th>When</th></tr></thead><tbody>' +
      rows + '</tbody></table></div>' +
      (assignments.length > 200 ? '<p class="muted">Showing the newest 200 of ' + assignments.length + ' attempts.</p>' : '');
  }

  function workflowSectionHTML(session, attendance) {
    var conn = sessionActionSource(session);
    var actions = sessionActionSettings(session);
    var workflows = actions && actions.workflows ? actions.workflows : [];
    var h = '';

    if (!conn) {
      return '<p class="muted">Choose an after-call setup for this call to run workflows.</p>';
    }
    if (conn.webhookOnly) {
      return '<p class="muted">This call\'s setup sends webhooks only. Choose a setup that uses the Vibesuite API to add people to workflows.</p>';
    }
    if (!workflows.length) {
      return '<p class="muted">No workflows are connected for this call.</p>' +
        '<button class="btn btn--outline btn--sm" data-workflow-action="openAutomations">Manage actions</button>';
    }

    h += '<p class="muted">Rules run first. AI fills in people no rule matched. One workflow per person per call.</p>';
    h += '<div class="conn__actions">' +
      '<button class="btn btn--primary btn--sm" data-workflow-action="preview">Review workflow matches</button>' +
      '<button class="btn btn--ghost btn--sm" data-workflow-action="openAutomations">Manage actions</button>' +
      '</div>';

    h += '<div class="sender__grid" style="margin-top:0.75rem">' +
      '<label class="field"><span class="field__label">Add someone manually</span><input id="sessionWorkflowEmail" placeholder="email@example.com" /></label>' +
      '<label class="field"><span class="field__label">Workflow</span><select id="sessionWorkflowManualSelect">' +
        workflows.map(function (w) {
          return '<option value="' + esc(w.workflowId) + '">' + esc(w.name || w.workflowId) + '</option>';
        }).join('') +
      '</select></label>' +
      '<label class="field"><span class="field__label">&nbsp;</span><button class="btn btn--outline btn--sm" data-workflow-action="manual">Add to workflow</button></label>' +
      '</div>';

    h += '<div id="sessionWorkflowPreview"></div>';
    h += '<h4 class="detail__sub">Assignment history</h4>';
    h += workflowAssignmentsTable(session.workflowAssignments || []);
    return h;
  }

  function pollSummaryHTML(attendance) {
    var polls = attendance.pollSummary || [];
    if (!polls.length) return '';
    var h = '<h3 class="detail__sub">Poll answers</h3>';
    polls.forEach(function (poll) {
      var answers = poll.answers || [];
      h += '<div class="rule" style="margin-bottom:0.6rem"><div class="rule__head"><span class="rule__title">' +
        esc(poll.question) + '</span><span class="muted">' + poll.respondents + ' answered</span></div>';
      if (!answers.length) {
        h += '<p class="muted">No answers recorded.</p>';
      } else {
        h += '<div class="table-scroll"><table class="map"><thead><tr><th>Answer</th><th>Count</th><th></th></tr></thead><tbody>' +
          answers.map(function (a) {
            return '<tr><td>' + esc(a.answer) + '</td><td>' + a.count + '</td><td>' +
              '<button class="btn btn--ghost btn--sm" data-poll-question="' + esc(poll.question) + '" data-poll-answer="' + esc(a.answer) + '">Make this a rule</button>' +
              '</td></tr>';
          }).join('') + '</tbody></table></div>';
      }
      h += '</div>';
    });
    return h;
  }

  function qaTableHTML(attendance) {
    var qa = attendance.qa || [];
    if (!qa.length) return '';
    return '<h3 class="detail__sub">Q&amp;A (' + qa.length + ')</h3>' +
      '<div class="table-scroll"><table class="map"><thead><tr><th>Person</th><th>Question</th><th>Answer</th></tr></thead><tbody>' +
      qa.map(function (q) {
        return '<tr><td>' + esc(q.name || q.email || '—') + '</td><td>' + esc(q.question || '—') + '</td><td>' + esc(q.answer || '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function registrationTableHTML(attendance) {
    var rows = attendance.registrantDetails || [];
    if (!rows.length) return '';
    return '<h3 class="detail__sub">Registration answers (' + rows.length + ')</h3>' +
      '<div class="table-scroll"><table class="map"><thead><tr><th>Name</th><th>Email</th><th>Answers</th></tr></thead><tbody>' +
      rows.map(function (row) {
        var name = row.name || [row.first_name, row.last_name].filter(Boolean).join(' ');
        var questions = row.custom_questions || row.customQuestions || row.questions || [];
        var answers = Array.isArray(questions) ? questions.map(function (q) {
          var title = q.title || q.name || q.question || '';
          var value = q.value !== undefined ? q.value : q.answer;
          return title + ': ' + (Array.isArray(value) ? value.join(', ') : (value || ''));
        }).join(' | ') : '';
        return '<tr><td>' + esc(name || '—') + '</td><td>' + esc(row.email || '—') + '</td><td>' + esc(answers || '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function dispatchSession(btn) {
    if (!currentSessionId) return;
    var button = btn || document.getElementById('sessionDispatch');
    withBusy(button, api('/api/sessions/' + currentSessionId + '/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    }))
      .then(function (r) {
        var parts = [];
        if (r.dispatched) parts.push(r.dispatched + ' people');
        if (r.failed) parts.push(r.failed + ' failed');
        if (r.workflows && r.workflows.applied) parts.push(r.workflows.applied + ' workflow' + (r.workflows.applied === 1 ? '' : 's'));
        if (r.workflows && r.workflows.failed) parts.push(r.workflows.failed + ' workflow failed');
        if (r.workflowError) parts.push('workflow error');
        if (r.webhooks && r.webhooks.sent) parts.push(r.webhooks.sent + ' webhook' + (r.webhooks.sent === 1 ? '' : 's') + ' sent');
        if (r.webhooks && r.webhooks.failed) parts.push(r.webhooks.failed + ' webhook' + (r.webhooks.failed === 1 ? '' : 's') + ' failed');
        if (r.roster && r.roster.error) parts.push('call report failed');
        else if (r.roster && !r.roster.skipped) parts.push('call report sent');
        var bad = r.failed || (r.workflows && r.workflows.failed) || (r.webhooks && r.webhooks.failed) || r.workflowError || (r.roster && r.roster.error);
        toast(parts.length ? 'Sent: ' + parts.join(' · ') : 'Nothing new to send', bad ? 'error' : 'success');
        openSession(currentSessionId);
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function sendRoster(btn) {
    if (!currentSessionId) return;
    var button = btn || document.getElementById('sessionRoster');
    withBusy(button, api('/api/sessions/' + currentSessionId + '/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rosterOnly: true, forceRoster: true })
    }))
      .then(function (r) {
        var roster = r.roster || {};
        if (roster.error) toast('Call report failed: ' + roster.error, 'error');
        else if (roster.reason === 'no_connection') toast('Link this call to a Google account first', 'error');
        else if (roster.reason === 'empty') toast('Nothing to send for this call yet', 'info');
        else if (roster.skipped) toast('No call report webhook is configured for this account', 'info');
        else toast('Call report sent (' + roster.sent + ' request' + (roster.sent === 1 ? '' : 's') + ')', 'success');
        openSession(currentSessionId);
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function workflowSourceLabel(source) {
    if (source === 'rule') return 'Rule';
    if (source === 'ai') return 'AI';
    if (source === 'manual') return 'Manual';
    return source || '—';
  }

  function renderSessionWorkflowPreview(preview) {
    var el = document.getElementById('sessionWorkflowPreview');
    if (!el) return;
    var p = preview || {};
    var h = '<div class="rule" style="margin-top:0.75rem">' +
      '<div class="rule__head"><span class="rule__title">Workflow matches</span><span class="muted">' +
      (p.assignments ? p.assignments.length : 0) + ' match' + ((p.assignments ? p.assignments.length : 0) === 1 ? '' : 'es') + '</span></div>';

    if (p.error) h += '<p class="muted" style="color:var(--danger)">' + esc(p.error) + '</p>';
    if ((p.rejected || []).length) {
      h += '<p class="muted">Ignored: ' + esc(p.rejected.join('; ')) + '</p>';
    }

    if (!p.assignments || !p.assignments.length) {
      h += '<p class="muted">No matches. Add a workflow rule or turn on AI matching in After-call actions.</p>';
    } else {
      h += '<p class="muted">Rules run first. AI matches below the chosen confidence are shown but cannot be applied here. Already-applied workflows are skipped.</p>' +
        '<div class="table-scroll"><table class="map"><thead><tr><th></th><th>Person</th><th>Workflow</th><th>Source</th><th>AI confidence</th><th>Why</th></tr></thead><tbody>' +
        p.assignments.map(function (a) {
          var selectable = !!a.workflowId && (a.source === 'rule' || a.eligible);
          var checkbox = selectable
            ? '<input type="checkbox" aria-label="Apply this workflow to ' + esc(a.email || 'this person') + '" data-wf-email="' + esc(a.email || '') + '" data-wf-id="' + esc(a.workflowId) + '" checked />'
            : '—';
          var confidence = a.confidence !== undefined ? Math.round(a.confidence * 100) + '%' : '—';
          var why = a.reason || (a.workflowId ? '' : 'No clear fit');
          return '<tr><td>' + checkbox + '</td><td>' + esc(a.email || a.name || '—') + '</td>' +
            '<td>' + esc(a.workflowName || a.workflowId || '—') + '</td><td>' + esc(workflowSourceLabel(a.source)) + '</td>' +
            '<td>' + confidence + '</td><td>' + esc(why) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<div class="conn__actions"><button class="btn btn--primary btn--sm" data-workflow-action="apply">Add selected to workflows</button>' +
        '<button class="btn btn--ghost btn--sm" data-workflow-action="cancelPreview">Cancel</button></div>';
    }
    h += '</div>';
    el.innerHTML = h;
  }

  function previewSessionWorkflows(btn) {
    if (!currentSessionId) return;
    withBusy(btn, api('/api/sessions/' + currentSessionId + '/workflows/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    }))
      .then(function (r) {
        sessionWorkflowPreview = r.preview || null;
        renderSessionWorkflowPreview(r.preview);
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function applySessionWorkflowSelection(btn) {
    if (!currentSessionId) return;
    var selected = $$('#sessionWorkflowPreview input[data-wf-email]:checked').map(function (cb) {
      return { email: cb.getAttribute('data-wf-email'), workflowId: cb.getAttribute('data-wf-id') };
    });
    if (!selected.length) {
      toast('Select at least one match', 'error');
      return;
    }

    withBusy(btn, api('/api/sessions/' + currentSessionId + '/workflows/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selected: selected })
    }))
      .then(function (r) {
        var parts = [r.applied + ' added'];
        if (r.skipped) parts.push(r.skipped + ' skipped');
        if (r.failed) parts.push(r.failed + ' failed');
        toast(parts.join(' · '), r.failed ? 'error' : (r.applied ? 'success' : 'info'));
        openSession(currentSessionId, 'workflows');
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function manualAssignSessionWorkflow(btn) {
    if (!currentSessionId) return;
    var email = document.getElementById('sessionWorkflowEmail').value.trim();
    var workflowId = document.getElementById('sessionWorkflowManualSelect').value;
    if (!email || !workflowId) {
      toast('Enter an email and pick a workflow', 'error');
      return;
    }

    function send(force) {
      return withBusy(btn, api('/api/sessions/' + currentSessionId + '/workflows/assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, workflowId: workflowId, force: force })
      })).then(function (r) {
        var a = r.assignment || {};
        if (a.status === 'applied') {
          toast('Added to ' + (a.workflowName || a.workflowId), 'success');
          openSession(currentSessionId, 'workflows');
          return;
        }
        if (a.status === 'skipped' && /different workflow/i.test(a.error || '')) {
          confirmDialog('Add a second workflow?', 'This person already has a workflow for this call. Vibesuite may run both. Continue?', 'Add anyway').then(function (ok) {
            if (ok) send(true).catch(function (e) { toast(e.message, 'error'); });
          });
          return;
        }
        toast(a.error || ('Workflow ' + a.status), a.status === 'failed' ? 'error' : 'info');
      });
    }

    send(false).catch(function (e) { toast(e.message, 'error'); });
  }

  function openSessionWorkflowAutomations(seed, options) {
    var session = attendanceSessions.filter(function (s) { return s.id === currentSessionId; })[0];
    var open = function (s) {
      if (!s) return;
      var go = function () {
        var src = sessionActionSource(s);
        if (!src) {
          toast(s.attendanceActionSetupId
            ? 'The after-call setup for this call was not found'
            : 'Choose an after-call setup for this call first', 'error');
          return;
        }
        openAttendanceAutomations({ session: s, setup: src.setup, conn: src.conn }, seed, options);
      };
      if (s.attendanceActionSetupId && !callSetupById(s.attendanceActionSetupId)) {
        loadCallSetups().then(go).catch(function (e) { toast(e.message, 'error'); });
        return;
      }
      go();
    };
    if (session) {
      open(session);
      return;
    }
    if (!currentSessionId) return;
    api('/api/sessions/' + currentSessionId).then(function (d) {
      open(d.session);
    }).catch(function (e) { toast(e.message, 'error'); });
  }

  function openSessionResultWebhooks() {
    if (!currentSessionId) return;
    var fill = function (session) {
      var form = document.getElementById('sessionResultWebhooksForm');
      form.reset();
      var webhooks = session.attendanceResultWebhooks || {};
      ['attended', 'partial', 'noShow', 'notInvited'].forEach(function (key) {
        form.elements[key].value = webhooks[key] || '';
      });
      openModal('sessionResultWebhooks');
    };
    if (currentSessionData && currentSessionData.id === currentSessionId) {
      fill(currentSessionData);
      return;
    }
    api('/api/sessions/' + currentSessionId).then(function (d) {
      fill(d.session);
    }).catch(function (e) { toast(e.message, 'error'); });
  }

  function saveSessionResultWebhooks() {
    if (!currentSessionId) return;
    var id = currentSessionId;
    var form = document.getElementById('sessionResultWebhooksForm');
    var body = {};
    ['attended', 'partial', 'noShow', 'notInvited'].forEach(function (key) {
      body[key] = form.elements[key].value.trim();
    });
    withBusy(document.getElementById('sessionResultWebhooksSave'), api('/api/sessions/' + id + '/result-webhooks', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }))
      .then(function (r) {
        replaceSessionRecord(r.session);
        closeModal('sessionResultWebhooks');
        toast('Post-call webhooks saved', 'success');
        return loadAttendance().then(function () {
          if (currentSessionId === id) openSession(id);
        });
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function createRuleFromPoll(question, answer) {
    openSessionWorkflowAutomations({ pollQuestion: question, pollAnswer: answer });
  }

  document.getElementById('sessionDetailBody').addEventListener('click', function (e) {
    var tab = e.target.closest('[data-session-tab]');
    if (tab) {
      sessionDetailTab = tab.getAttribute('data-session-tab');
      rerenderSessionDetail(false);
      return;
    }

    var person = e.target.closest('[data-person-toggle]');
    if (person) {
      var key = person.getAttribute('data-person-toggle');
      expandedPeople[key] = !expandedPeople[key];
      rerenderSessionDetail(true);
      return;
    }

    var sessionAction = e.target.closest('[data-session-action]');
    if (sessionAction) {
      var sa = sessionAction.getAttribute('data-session-action');
      if (sa === 'sync') syncSession(currentSessionId, sessionAction);
      else if (sa === 'edit') openEditSession();
      else if (sa === 'manage') openSessionWorkflowAutomations(null, { advanced: true });
      else if (sa === 'webhooks') openSessionResultWebhooks();
      else if (sa === 'dispatch') dispatchSession(sessionAction);
      return;
    }

    var pollBtn = e.target.closest('[data-poll-question]');
    if (pollBtn) {
      createRuleFromPoll(pollBtn.getAttribute('data-poll-question'), pollBtn.getAttribute('data-poll-answer'));
      return;
    }

    var btn = e.target.closest('[data-workflow-action]');
    if (!btn) return;
    var action = btn.getAttribute('data-workflow-action');
    if (action === 'preview') previewSessionWorkflows(btn);
    else if (action === 'apply') applySessionWorkflowSelection(btn);
    else if (action === 'manual') manualAssignSessionWorkflow(btn);
    else if (action === 'openAutomations') openSessionWorkflowAutomations();
    else if (action === 'cancelPreview') {
      sessionWorkflowPreview = null;
      var preview = document.getElementById('sessionWorkflowPreview');
      if (preview) preview.innerHTML = '';
    }
  });

  function openNewSession() {
    document.getElementById('newSessionForm').reset();
    populateSessionSelects();

    // A blank date pair is a dead end on a phone; start at the next full hour, one hour long.
    var start = new Date(Date.now() + 3600000);
    start.setMinutes(0, 0, 0);
    document.getElementById('sessionStart').value = campLocalInput(start);
    document.getElementById('sessionEnd').value = campLocalInput(new Date(start.getTime() + 3600000));

    refreshTimeLimits();
    refreshTimeHints();
    openModal('newSession');
  }

  function populateSessionSelects() {
    var connSel = document.getElementById('sessionConnection');
    connSel.innerHTML = '<option value="">None</option>';
    state.connections.forEach(function (c) {
      var o = document.createElement('option');
      o.value = c.id;
      o.textContent = c.name;
      connSel.appendChild(o);
    });
    var fillSetups = function () {
      var setupSel = document.getElementById('sessionActionSetup');
      var picked = setupSel.value;
      setupSel.innerHTML = '<option value="">None</option>' + callSetups.map(function (setup) {
        return '<option value="' + esc(setup.id) + '">' + esc(setup.name) + '</option>';
      }).join('');
      if (picked && callSetupById(picked)) setupSel.value = picked;
      else if (callSetups.length === 1) setupSel.value = callSetups[0].id;
    };
    fillSetups();
    loadCallSetups().then(fillSetups).catch(function () {});
    renderSessionZoomHosts();
    api('/api/zoom/accounts').then(function (d) {
      zoomAccounts = d.accounts || [];
      renderSessionZoomHosts();
    }).catch(function () {});
    api('/api/invites').then(function (d) {
      var invSel = document.getElementById('sessionInvite');
      invSel.innerHTML = '<option value="">None</option>';
      (d.invites || []).forEach(function (i) {
        var o = document.createElement('option');
        o.value = i.id;
        o.textContent = i.summary;
        invSel.appendChild(o);
      });
    }).catch(function () {});
  }

  /**
   * Which authorised Zoom host owns this call.
   *
   * The pool is global; this is the override for a session created outside a campaign. Campaigns
   * stamp their chosen host onto their linked session instead.
   */
  function renderSessionZoomHosts() {
    var sel = document.getElementById('sessionZoomHost');
    var wrap = document.getElementById('sessionZoomHostWrap');
    if (!sel || !wrap) return;

    // The pool is global: a session created outside a campaign still needs to name whose Zoom to read.
    var accounts = zoomAccounts || [];

    wrap.hidden = accounts.length === 0;
    sel.innerHTML = accounts
      .map(function (a) { return '<option value="' + esc(a.userId) + '">' + esc(a.email || a.userId) + '</option>'; })
      .join('') || '<option value="">Automatic</option>';
  }

  function saveNewSession() {
    var fd = new FormData(document.getElementById('newSessionForm'));
    var body = {
      provider: fd.get('provider'),
      sessionType: fd.get('sessionType'),
      externalId: fd.get('externalId'),
      title: fd.get('title'),
      startTime: fd.get('startTime'),
      endTime: fd.get('endTime'),
      connectionId: fd.get('connectionId') || undefined,
      attendanceActionSetupId: fd.get('attendanceActionSetupId') || undefined,
      zoomUserId: fd.get('zoomUserId') || undefined,
      joinUrl: fd.get('joinUrl') || undefined,
      inviteId: fd.get('inviteId') || undefined
    };
    if (!body.externalId || !body.title || !body.startTime || !body.endTime) { toast('Meeting ID, title, start and end are required', 'error'); return; }
    api('/api/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function () { closeModal('newSession'); toast('Call added', 'success'); loadAttendance(); })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  document.getElementById('newSessionBtn').addEventListener('click', openNewSession);
  document.getElementById('newSessionSave').addEventListener('click', saveNewSession);
  document.getElementById('sessionResultWebhooksSave').addEventListener('click', saveSessionResultWebhooks);
  document.getElementById('sessionDispatch').addEventListener('click', function () {
    var action = this.dataset.sessionAction || 'dispatch';
    if (action === 'sync') syncSession(currentSessionId, this);
    else if (action === 'edit') openEditSession();
    else dispatchSession(this);
  });
  document.getElementById('sessionRoster').addEventListener('click', function () {
    closeAllMenus();
    sendRoster(this);
  });
  document.getElementById('sessionExport').addEventListener('click', function () {
    closeAllMenus();
    if (currentSessionId) openStatsExport({ scope: 'calls', sessionId: currentSessionId });
  });
  document.getElementById('sessionMore').addEventListener('click', function () {
    toggleMenu(this);
    this.setAttribute('aria-expanded', this.closest('.menu-wrap').querySelector('.menu').classList.contains('is-open') ? 'true' : 'false');
  });
  document.getElementById('sessionManageActions').addEventListener('click', function () {
    closeAllMenus();
    openSessionWorkflowAutomations(null, { advanced: true });
  });
  document.getElementById('sessionEdit').addEventListener('click', openEditSession);
  document.getElementById('editSessionSave').addEventListener('click', saveEditSession);
  document.getElementById('callSetupsBtn').addEventListener('click', openCallSetups);
  document.getElementById('callSetupNew').addEventListener('click', function () {
    closeModal('callSetups');
    openAttendanceAutomations({});
  });
  document.getElementById('callSetupsList').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-setup-action]');
    if (!btn) return;
    var setup = callSetupById(btn.getAttribute('data-setup-id'));
    if (!setup) return;
    if (btn.getAttribute('data-setup-action') === 'edit') {
      closeModal('callSetups');
      openAttendanceAutomations({ setup: setup });
      return;
    }
    var used = callSetupUsage[setup.id] || 0;
    if (used) {
      toast(used + (used === 1 ? ' call uses' : ' calls use') + ' this setup. Choose another setup for ' + (used === 1 ? 'it' : 'them') + ' first.', 'error');
      return;
    }
    confirmDialog('Delete “' + setup.name + '”?', 'No call uses this setup. This cannot be undone.', 'Delete').then(function (ok) {
      if (!ok) return;
      api('/api/call-setups/' + encodeURIComponent(setup.id), { method: 'DELETE' })
        .then(function () { toast('Setup deleted', 'success'); return loadCallSetups(); })
        .then(renderCallSetupsList)
        .catch(function (err) { toast(err.message, 'error'); });
    });
  });

  document.getElementById('sessionsList').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var id = btn.dataset.id;
    if (btn.dataset.action === 'syncSession') syncSession(id);
    else if (btn.dataset.action === 'openSession') openSession(id);
    else if (btn.dataset.action === 'deleteSession') {
      confirmDialog('Delete this call?', 'The call and its attendance report will be removed. You can undo for a few seconds.', 'Delete').then(function (ok) {
        if (!ok) return;
        deleteWithUndo({
          key: 'session:' + id,
          url: '/api/sessions/' + encodeURIComponent(id),
          label: 'Call deleted',
          find: function () { return pendingDeleteCard('deleteSession', id); },
          done: loadAttendance
        });
      });
    }
  });

  function setAttendanceAdvanced(open) {
    attendanceAdvancedOpen = !!open;
    var body = document.getElementById('attAdvancedBody');
    var toggle = document.getElementById('attAdvancedToggle');
    var state = document.getElementById('attAdvancedState');
    if (body) body.hidden = !attendanceAdvancedOpen;
    if (toggle) toggle.setAttribute('aria-expanded', attendanceAdvancedOpen ? 'true' : 'false');
    if (state) state.textContent = attendanceAdvancedOpen ? 'Hide' : 'Show';
  }

  function aiThresholdChoice(value) {
    var threshold = Number(value);
    if (!isFinite(threshold)) return '0.7';
    if (threshold >= 0.8) return '0.9';
    if (threshold >= 0.6) return '0.7';
    return '0.5';
  }

  function refreshAiControls() {
    var enabled = document.getElementById('attAiEnabled');
    var controls = document.getElementById('attAiControls');
    if (enabled && controls) controls.hidden = !enabled.checked;
  }

  function refreshAttendanceActionsSummary() {
    var summary = document.getElementById('attendanceActionsSummary');
    if (!summary) return;
    var checked = document.querySelector('#attendanceAutomationsBody input[name="attendanceDeliveryMode"]:checked');
    var mode = automationsWebhookOnly ? 'webhook' : ((checked && checked.value) || 'both');
    var parts = [automationsWebhookOnly ? 'Webhooks only' : mode === 'webhook' ? 'Tags off' : 'Tags on'];
    var rules = automationsWebhookOnly ? [] : editingWorkflowRules.filter(function (r) { return r.enabled !== false; });
    if (automationsWebhookOnly) { /* workflows need the Vibesuite API */ }
    else if (rules.length) parts.push(rules.length + ' workflow rule' + (rules.length === 1 ? '' : 's'));
    else if (editingWorkflows.length) parts.push('No workflow rules');
    else parts.push('No workflows');
    var ai = document.getElementById('attAiEnabled');
    if (!automationsWebhookOnly && ai && ai.checked && editingWorkflows.length) {
      parts.push('AI: ' + (document.getElementById('attAiMode').value === 'auto' ? 'automatic' : 'review first'));
    }
    var roster = document.getElementById('attRosterUrl');
    var hooks = editingRules.filter(function (r) { return r.enabled !== false; });
    if (roster && roster.value.trim()) parts.push('Call report webhook on');
    if (mode !== 'api' && hooks.length) parts.push(hooks.length + ' per-person webhook' + (hooks.length === 1 ? '' : 's'));
    summary.textContent = parts.join(' · ');

    var hint = document.getElementById('attAdvancedHint');
    if (hint) {
      var advanced = [];
      if (mode === 'api') advanced.push('tags via API only');
      else if (mode === 'webhook' && !automationsWebhookOnly) advanced.push('tags via webhooks only');
      if (hooks.length) advanced.push(hooks.length + ' webhook rule' + (hooks.length === 1 ? '' : 's'));
      hint.textContent = advanced.length ? advanced.join(' · ') : 'Defaults';
    }
  }

  function attendanceSettingsFromConnection(c) {
    return {
      deliveryMode: c.attendanceDeliveryMode || 'both',
      tags: c.attendanceTags,
      customFieldId: c.attendanceCustomFieldId,
      workflows: c.attendanceWorkflows || [],
      workflowRules: c.attendanceWorkflowRules || [],
      aiWorkflow: c.attendanceAiWorkflow || { enabled: false, mode: 'preview', confidenceThreshold: 0.7, maxAttendees: 25 },
      rules: c.attendanceRules || [],
      roster: c.attendanceRoster,
      rosterTokenSet: !!c.attendanceRosterTokenSet
    };
  }

  function currentSetupMethod() {
    var r = document.querySelector('#setupConnectionSection input[name="setupMethod"]:checked');
    return r && r.value === 'webhook' ? 'webhook' : 'api';
  }

  function refreshSetupTokenFields() {
    var own = document.getElementById('setupOwnToken').checked;
    document.getElementById('setupTokenFields').hidden = !!automationsSetupBorrowedId && !own;
  }

  /** Webhook-only setups have no Vibesuite login, so tags, workflows and AI are hidden. */
  function applyWebhookOnlyLayout() {
    var only = automationsWebhookOnly;
    document.getElementById('attApiOnlySections').hidden = only;
    document.getElementById('attDeliveryModeWrap').hidden = only;
    document.getElementById('setupApiFields').hidden = only;
    document.getElementById('attRosterHeading').textContent = only
      ? 'Send the call report to a webhook (optional)'
      : '3. Send the call report to a webhook (optional)';
    var rosterHint = document.getElementById('attRosterHint');
    if (!rosterHint.dataset.full) rosterHint.dataset.full = rosterHint.textContent;
    rosterHint.textContent = only
      ? 'One POST per call with everyone in the report (attended, brief visit, no-show and walk-in) in one flat list.'
      : rosterHint.dataset.full;
    document.getElementById('setupWebhooksHint').textContent = only
      ? 'One POST per person to the URL for their result, for example a Vibesuite inbound webhook. Leave a field blank to turn that result off.'
      : 'Optional. One POST per person to the URL for their result, alongside the tags and workflows below.';
  }

  function fillSetupConnection(setup) {
    document.getElementById('setupName').value = setup ? setup.name : '';
    var method = setup ? setup.method : 'api';
    $$('#setupConnectionSection input[name="setupMethod"]').forEach(function (r) { r.checked = r.value === method; });
    document.getElementById('setupLocationId').value = (setup && setup.ghlLocationId) || '';
    document.getElementById('setupApiToken').value = '';
    document.getElementById('setupApiToken').placeholder = setup && setup.ghlApiTokenSet ? 'Leave blank to keep the stored token' : '';
    document.getElementById('setupApiTokenHint').textContent = setup && setup.ghlApiTokenSet ? 'A token is stored.' : '';
    automationsSetupBorrowedId = (setup && setup.credentialsConnectionId) || null;
    var note = document.getElementById('setupBorrowedNote');
    note.hidden = !automationsSetupBorrowedId;
    note.textContent = automationsSetupBorrowedId
      ? 'Uses the Vibesuite login from the Google account “' + connectionName(automationsSetupBorrowedId) + '”.'
      : '';
    document.getElementById('setupOwnTokenWrap').hidden = !automationsSetupBorrowedId;
    document.getElementById('setupOwnToken').checked = false;
    refreshSetupTokenFields();
    var hooks = (setup && setup.resultWebhooks) || {};
    document.getElementById('setupHookAttended').value = hooks.attended || '';
    document.getElementById('setupHookPartial').value = hooks.partial || '';
    document.getElementById('setupHookNoShow').value = hooks.noShow || '';
    document.getElementById('setupHookNotInvited').value = hooks.notInvited || '';
  }

  /**
   * One editor for after-call actions. ctx.session edits that call's own copy; otherwise it edits
   * the template of ctx.setup, or creates a new setup when ctx.setup is absent.
   */
  function openAttendanceAutomations(ctx, seed, options) {
    ctx = ctx || {};
    var session = ctx.session || null;
    var setup = ctx.setup || null;
    var c = ctx.conn || null;
    var editingSetup = !session;
    automationsSessionId = session ? session.id : null;
    automationsSetup = editingSetup ? setup : null;
    automationsSessionFromSetup = !!(session && setup);
    var sourceName = setup ? setup.name : c ? c.name : 'New setup';
    var source = session && session.attendanceActions ? session.attendanceActions
      : setup ? setup.actions
      : c ? attendanceSettingsFromConnection(c)
      : { deliveryMode: 'both', workflows: [], workflowRules: [], rules: [] };
    document.getElementById('attendanceAutomationsTitle').textContent = session
      ? 'After-call actions · ' + session.title
      : setup ? 'After-call setup · ' + setup.name : 'New after-call setup';
    var scope = document.getElementById('attendanceActionsScope');
    var scopeActions = document.getElementById('attendanceActionsScopeActions');
    if (scope) {
      scope.textContent = session
        ? (setup
          ? 'This is a copy for this call only, taken from the setup “' + setup.name + '”. Changes here do not change the setup.'
          : 'This is a copy for this call only. Tags, workflows and the report webhook run through ' + c.name + '.')
        : setup
          ? 'Calls you add or switch to this setup from now on get these actions. Calls already using it keep their own copies.'
          : 'Name the setup, choose how results reach Vibesuite, then choose what happens after each call.';
    }
    if (scopeActions) scopeActions.hidden = !session;
    document.getElementById('attendanceLoadAccountTemplate').textContent = setup
      ? 'Reset to the setup\'s actions'
      : 'Copy current account template';
    document.getElementById('attendanceAutomationsSave').textContent = session
      ? 'Save for this call'
      : setup ? 'Save setup' : 'Create setup';
    document.getElementById('setupConnectionSection').hidden = !editingSetup;
    if (editingSetup) fillSetupConnection(setup);
    automationsWebhookOnly = editingSetup ? currentSetupMethod() === 'webhook' : !!(setup && setup.method === 'webhook');
    applyWebhookOnlyLayout();
    pendingWorkflowSeed = seed || null;
    editingRules = (source.rules || []).map(function (r) { return JSON.parse(JSON.stringify(r)); });
    editingWorkflows = (source.workflows || []).map(function (w) { return JSON.parse(JSON.stringify(w)); });
    editingWorkflowRules = (source.workflowRules || []).map(function (r) { return JSON.parse(JSON.stringify(r)); });
    editingAiWorkflow = Object.assign(
      { enabled: false, mode: 'preview', confidenceThreshold: 0.7, maxAttendees: 25 },
      source.aiWorkflow || {}
    );
    currentScope = 'attendance';
    currentRulesEl = document.getElementById('attendanceRulesList');

    var mode = source.deliveryMode || 'both';
    $$('#attendanceAutomationsBody input[name="attendanceDeliveryMode"]').forEach(function (r) { r.checked = r.value === mode; });

    var tags = source.tags || {};
    document.getElementById('attTagAttended').value = tags.attended || '';
    document.getElementById('attTagPartial').value = tags.partial || '';
    document.getElementById('attTagNoShow').value = tags.noShow || '';
    document.getElementById('attTagNotInvited').value = tags.notInvited || '';
    document.getElementById('attCustomField').value = source.customFieldId || '';

    document.getElementById('attAiEnabled').checked = !!editingAiWorkflow.enabled;
    document.getElementById('attAiMode').value = editingAiWorkflow.mode === 'auto' ? 'auto' : 'preview';
    document.getElementById('attAiThreshold').value = aiThresholdChoice(editingAiWorkflow.confidenceThreshold);
    document.getElementById('attAiMax').value = String(editingAiWorkflow.maxAttendees ?? 25);
    refreshAiControls();
    setAttendanceAdvanced(!!(options && options.advanced));

    var roster = source.roster || {};
    document.getElementById('attRosterUrl').value = roster.url || '';
    document.getElementById('attRosterShape').value = roster.shape === 'session' || roster.shape === 'segments' ? roster.shape : 'flat';
    document.getElementById('attRosterToken').value = '';
    document.getElementById('attRosterClearToken').checked = false;
    document.getElementById('attRosterTokenState').textContent = source.rosterTokenSet
      ? 'A bearer token is stored. Leave the field blank to keep it.'
      : 'No bearer token is stored.';

    (CATALOG.length ? Promise.resolve() : loadCatalog()).then(function () {
      renderRules();
      renderWorkflows();
      var seeded = !!(pendingWorkflowSeed && pendingWorkflowSeed.pollQuestion);
      if (seeded) {
        editingWorkflowRules.push(newWorkflowRule(pendingWorkflowSeed));
      }
      renderWorkflowRules();
      refreshAttendanceActionsSummary();
      pendingWorkflowSeed = null;
      document.getElementById('attendanceSnapshot').textContent = JSON.stringify({
        event: 'attendance.result', sessionId: 'sess_…', provider: 'zoom', title: session ? session.title : sourceName,
        campaignId: 'camp_…', campaignName: 'Nov 10 webinar',
        segment: 'no_show', invited: false, invitedSource: 'campaign',
        email: 'person@example.com', status: 'no_show',
        segmentCounts: { invited: 142, attended: 65, partial: 33, noShow: 44, notInvited: 17, attendanceRate: 69 },
        pollAnswers: [{ question: 'Which plan?', answer: 'Pro' }],
        qa: [{ question: 'Does it support SSO?', answer: 'Yes' }],
        registrationAnswers: [{ question: 'Company size', answer: '50–200' }],
        timestamp: new Date().toISOString()
      }, null, 2);
      document.getElementById('attendanceRosterSnapshot').textContent = JSON.stringify({
        event: 'attendance.call', version: 1, sessionId: 'sess_…', sessionTitle: session ? session.title : sourceName,
        campaignId: 'camp_…', campaignName: 'Nov 10 webinar',
        provider: 'zoom', invitedSource: 'campaign',
        counts: { invited: 142, attended: 65, partial: 33, noShow: 44, notInvited: 17, attendanceRate: 69 },
        count: 159,
        people: [
          { email: 'ada@example.com', name: 'Ada', result: 'attended', status: 'attended', minutes: 45 },
          { email: 'absent@example.com', name: null, result: 'no_show', status: 'no_show', minutes: null }
        ],
        generatedAt: new Date().toISOString(),
        revision: 'sha256:…'
      }, null, 2);
      openModal('attendanceAutomations');
      if (seeded) {
        setTimeout(function () {
          var list = document.getElementById('attendanceWorkflowRulesList');
          if (list) list.scrollIntoView({ block: 'center' });
        }, 60);
      } else if (options && options.advanced) {
        setTimeout(function () {
          var advanced = document.getElementById('attAdvancedToggle');
          if (advanced) advanced.scrollIntoView({ block: 'center' });
        }, 60);
      }
    });
  }

  document.getElementById('attendanceAddWorkflowBtn').addEventListener('click', function () {
    editingWorkflows.push(newWorkflow());
    renderWorkflows();
    renderWorkflowRules();
  });

  document.getElementById('attendanceAddWorkflowRuleBtn').addEventListener('click', function () {
    editingWorkflowRules.push(newWorkflowRule());
    renderWorkflowRules();
  });

  document.getElementById('attendanceAddRuleBtn').addEventListener('click', function () {
    editingRules.push(newRule());
    renderRules();
  });

  document.getElementById('attAiEnabled').addEventListener('change', function () {
    refreshAiControls();
    refreshAttendanceActionsSummary();
  });
  document.getElementById('attAiMode').addEventListener('change', refreshAttendanceActionsSummary);
  document.getElementById('attAdvancedToggle').addEventListener('click', function () {
    setAttendanceAdvanced(!attendanceAdvancedOpen);
  });
  document.getElementById('attRosterUrl').addEventListener('input', refreshAttendanceActionsSummary);
  $$('#attendanceAutomationsBody input[name="attendanceDeliveryMode"]').forEach(function (radio) {
    radio.addEventListener('change', refreshAttendanceActionsSummary);
  });
  $$('#setupConnectionSection input[name="setupMethod"]').forEach(function (radio) {
    radio.addEventListener('change', function () {
      automationsWebhookOnly = currentSetupMethod() === 'webhook';
      applyWebhookOnlyLayout();
      refreshAttendanceActionsSummary();
    });
  });
  document.getElementById('setupOwnToken').addEventListener('change', refreshSetupTokenFields);

  document.getElementById('attendanceAutomationsSave').addEventListener('click', function () {
    var checked = document.querySelector('#attendanceAutomationsBody input[name="attendanceDeliveryMode"]:checked');
    var mode = automationsWebhookOnly ? 'webhook' : ((checked && checked.value) || 'both');
    var editingSetup = !automationsSessionId;
    var setupName = document.getElementById('setupName').value.trim();
    if (editingSetup && !setupName) {
      toast('Give the setup a name', 'error');
      document.getElementById('setupName').focus();
      return;
    }

    var workflows = editingWorkflows.map(function (w) {
      var workflowId = (w.workflowId || '').trim();
      return {
        id: w.id,
        workflowId: workflowId,
        name: (w.name || '').trim() || workflowId,
        criteria: (w.criteria || '').trim() || undefined
      };
    }).filter(function (w) { return w.workflowId || w.name; });

    var missingWorkflow = workflows.filter(function (w) { return !w.workflowId || !w.name; })[0];
    if (missingWorkflow) {
      toast('Each workflow needs a name and an ID', 'error');
      return;
    }

    var workflowIds = Object.create(null);
    workflows.forEach(function (w) { workflowIds[w.workflowId] = true; });

    var rules = editingWorkflowRules.map(function (r) {
      return {
        id: r.id,
        name: (r.name || '').trim(),
        enabled: r.enabled !== false,
        conditions: (r.conditions || []).map(function (c) {
          return { field: c.field, operator: c.operator, value: c.value || '' };
        }),
        pollConditions: (r.pollConditions || []).map(function (c) {
          return { question: (c.question || '').trim(), operator: c.operator, answer: (c.answer || '').trim() || undefined };
        }),
        workflowId: (r.workflowId || '').trim(),
        eventStartTime: r.eventStartTime === 'session_start' ? 'session_start' : 'now'
      };
    }).filter(function (r) {
      return r.name || r.workflowId || r.conditions.length || r.pollConditions.length;
    });

    var badRule = rules.filter(function (r) { return !r.name || !r.workflowId; })[0];
    if (badRule) {
      toast('Each workflow rule needs a name and a workflow', 'error');
      return;
    }
    var badPoll = rules.filter(function (r) {
      return r.pollConditions.some(function (c) {
        return !c.question || (c.operator !== 'answered' && c.operator !== 'not_answered' && !c.answer);
      });
    })[0];
    if (badPoll) {
      toast('Each poll condition needs a question and, unless it is answered / did not answer, an answer', 'error');
      return;
    }
    var orphan = rules.filter(function (r) { return !workflowIds[r.workflowId]; })[0];
    if (orphan) {
      toast('Rule “' + orphan.name + '” points at a workflow that is not in the list', 'error');
      return;
    }

    var threshold = parseFloat(document.getElementById('attAiThreshold').value);
    if (!isFinite(threshold) || threshold < 0 || threshold > 1) {
      toast('AI confidence threshold must be between 0 and 1', 'error');
      return;
    }
    var maxAttendees = parseInt(document.getElementById('attAiMax').value, 10);
    if (!isFinite(maxAttendees) || maxAttendees < 0) {
      toast('AI max attendees must be 0 or more', 'error');
      return;
    }
    var aiEnabled = document.getElementById('attAiEnabled').checked && !automationsWebhookOnly;
    if (aiEnabled && !workflows.length) {
      toast('Add at least one workflow before enabling AI routing', 'error');
      return;
    }

    var body = {
      attendanceDeliveryMode: mode,
      attendanceRules: editingRules,
      attendanceWorkflows: workflows,
      attendanceWorkflowRules: rules,
      attendanceAiWorkflow: {
        enabled: aiEnabled,
        mode: document.getElementById('attAiMode').value === 'auto' ? 'auto' : 'preview',
        confidenceThreshold: threshold,
        maxAttendees: maxAttendees
      },
      attendanceTags: {
        attended: document.getElementById('attTagAttended').value.trim(),
        partial: document.getElementById('attTagPartial').value.trim(),
        noShow: document.getElementById('attTagNoShow').value.trim(),
        notInvited: document.getElementById('attTagNotInvited').value.trim()
      },
      attendanceCustomFieldId: document.getElementById('attCustomField').value.trim(),
      attendanceRoster: {
        url: document.getElementById('attRosterUrl').value.trim(),
        shape: document.getElementById('attRosterShape').value,
        token: document.getElementById('attRosterToken').value.trim()
      },
      clearAttendanceRosterToken: document.getElementById('attRosterClearToken').checked
    };
    var sessionId = automationsSessionId;
    var setupBeingEdited = automationsSetup;
    if (editingSetup) {
      body.name = setupName;
      body.method = currentSetupMethod();
      if (body.method === 'api' && (!automationsSetupBorrowedId || document.getElementById('setupOwnToken').checked)) {
        body.ghlLocationId = document.getElementById('setupLocationId').value.trim();
        body.ghlApiToken = document.getElementById('setupApiToken').value.trim();
        if (automationsSetupBorrowedId) body.credentialsConnectionId = null;
      }
      body.resultWebhooks = {
        attended: document.getElementById('setupHookAttended').value.trim(),
        partial: document.getElementById('setupHookPartial').value.trim(),
        noShow: document.getElementById('setupHookNoShow').value.trim(),
        notInvited: document.getElementById('setupHookNotInvited').value.trim()
      };
    }
    var endpoint = sessionId
      ? '/api/sessions/' + sessionId + '/attendance-actions'
      : setupBeingEdited ? '/api/call-setups/' + encodeURIComponent(setupBeingEdited.id) : '/api/call-setups';
    var method = sessionId ? 'PUT' : setupBeingEdited ? 'PATCH' : 'POST';
    withBusy(document.getElementById('attendanceAutomationsSave'), api(endpoint, {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }))
      .then(function (r) {
        closeModal('attendanceAutomations');
        if (sessionId) {
          replaceSessionRecord(r.session);
          toast('After-call actions saved for this call', 'success');
          return loadAttendance().then(function () {
            if (currentSessionId === sessionId) openSession(sessionId);
          });
        }
        toast(setupBeingEdited ? 'Setup saved' : 'Setup created. Choose it when you add or edit a call.', 'success');
        openCallSetups();
      })
      .catch(function (err) { toast(err.message, 'error'); });
  });

  document.getElementById('attendanceLoadAccountTemplate').addEventListener('click', function () {
    if (!automationsSessionId) return;
    var sessionId = automationsSessionId;
    withBusy(this, api('/api/sessions/' + sessionId + '/attendance-actions/from-account', { method: 'POST' }))
      .then(function (r) {
        replaceSessionRecord(r.session);
        closeModal('attendanceAutomations');
        toast(automationsSessionFromSetup ? 'This call is back to the setup\'s actions' : 'Copied the account template to this call', 'success');
        return loadAttendance().then(function () {
          if (currentSessionId === sessionId) openSession(sessionId);
        });
      })
      .catch(function (err) { toast(err.message, 'error'); });
  });

  function videoCard() {
    return '<div class="card"><h3 class="card__title">Video conferencing</h3>' +
      '<p class="muted">Connect Zoom to cross-reference attendance. Google Meet and WebinarGeek are coming soon.</p>' +
      '<label class="field"><span class="field__label">How Zoom is connected</span>' +
        '<select id="zoomAuthMode">' +
          '<option value="user">Zoom hosts shared across campaigns (General App)</option>' +
          '<option value="s2s">One Zoom account for everything (server-to-server)</option>' +
        '</select></label>' +
      '<div id="zoomS2sFields">' +
        '<label class="field"><span class="field__label">Zoom — Account ID</span><input id="zoomAccountId" /></label>' +
        '<label class="field"><span class="field__label">Zoom — Client ID</span><input id="zoomClientId" /></label>' +
        '<label class="field"><span class="field__label">Zoom — Client secret</span><input id="zoomClientSecret" type="password" placeholder="Leave blank to keep current" /></label>' +
      '</div>' +
      '<div id="zoomHosts"></div>' +
      '<p class="muted" id="videoStatus"></p>' +
      '<div class="conn__actions"><button class="btn btn--ghost btn--sm" id="videoTest">Test</button><button class="btn btn--primary btn--sm" id="videoSave">Save</button></div>' +
      '</div>';
  }

  /** The authorised hosts last loaded, so Test can name a real one. */
  var zoomAccountPool = [];

  function renderZoomAccounts(accounts, opts) {
    zoomAccountPool = accounts;
    var el = document.getElementById('zoomHosts');
    if (!el) return;

    var mode = (opts && opts.mode) || 'user';
    var ready = !!(opts && opts.userOAuthReady);

    // Never offer a Connect button that would land on a half-configured OAuth route: without the
    // General App credentials the browser gets an error page, which reads like a broken integration.
    var footer;
    if (mode !== 'user') {
      footer = '<p class="muted">Server-to-server uses the credentials above. Switch to the General App mode to authorise hosts.</p>';
    } else if (!ready) {
      footer = '<p class="muted">Zoom sign-in is not switched on for this server yet. Whoever looks after the server needs to create a General App in the Zoom App Marketplace and add its Client ID and Client Secret to the server settings.</p>';
    }

    var rows = accounts.map(function (a) {
      var chip = a.reportAccess === 'granted'
        ? '<span class="chip chip--success">Reports OK — polls, Q&amp;A and absentees available</span>'
        : a.reportAccess === 'denied'
          ? '<span class="chip chip--warning">Attendance only — Zoom refused report access</span>'
          : '<span class="chip chip--neutral">Report access unknown</span>';
      var detail = a.reportDetail
        ? '<div class="muted" style="font-size:0.78rem">Zoom said: ' + esc(a.reportDetail) + '</div>'
        : '';
      var missing = a.reportMissingScopes || [];
      var instruction = missing.length
        ? '<div class="muted" style="font-size:0.8rem">Add in Zoom → Scopes: ' +
          missing.map(function (s) {
            return '<code>' + esc(s) + '</code> ' +
              '<button class="btn btn--ghost btn--sm" data-copy="' + esc(s) + '">Copy</button>';
          }).join(' ') + '</div>'
        : '';

      // Per-endpoint verdicts, as a matrix: tells "add a scope" apart from "this call had no polls".
      // All four rows always render — an endpoint that was never checked has to be visible as
      // "not checked", otherwise the table quietly implies Zoom has nothing to say about it.
      var caps = a.capabilities || {};
      var CAP_ROWS = [
        { key: 'participants', label: 'Participants' },
        { key: 'absentees', label: 'Absentees' },
        { key: 'polls', label: 'Polls' },
        { key: 'qa', label: 'Q&A' }
      ];
      var capChecked = 0;
      var capRows = CAP_ROWS.map(function (row) {
        var c = caps[row.key];
        var text;
        var cls = 'chip--neutral';
        if (!c) {
          text = 'not checked';
        } else {
          if (c.checkedAt && c.checkedAt > capChecked) capChecked = c.checkedAt;
          if (c.status === 'available') { text = 'available'; cls = 'chip--success'; }
          else if (c.status === 'empty') { text = 'nothing on that call'; }
          else if (c.status === 'missing') { text = 'no such report for that call'; }
          else if (c.status === 'denied') { text = 'refused'; cls = 'chip--warning'; }
          else { text = 'could not check'; }
        }

        var scopes = (c && c.missingScopes) || [];
        var scopeCell = scopes.length
          ? scopes.map(function (s) {
            return '<code>' + esc(s) + '</code> ' +
              '<button class="btn btn--ghost btn--sm" data-copy="' + esc(s) + '">Copy</button>';
          }).join(' ')
          : '<span class="muted">—</span>';

        return '<tr><td>' + esc(row.label) + '</td>' +
          '<td><span class="chip ' + cls + '">' + esc(text) + '</span></td>' +
          '<td>' + scopeCell + '</td></tr>';
      }).join('');

      var capBlock = '<div class="cap-block">' +
        '<div class="table-scroll"><table class="map cap-table">' +
        '<thead><tr><th>Report</th><th>Result</th><th>Scope to add</th></tr></thead>' +
        '<tbody>' + capRows + '</tbody></table></div>' +
        (capChecked ? '<p class="muted cap-table__note">Last checked ' + esc(prettyDate(capChecked)) + '.</p>' : '') +
        '</div>';

      return '<div class="conn__meta"><span class="conn__cal">' + esc(a.email || a.userId) + '</span>' + chip +
        '<button class="btn btn--ghost btn--sm" data-zoom-probe="' + esc(a.userId) + '">Check access</button>' +
        '<button class="btn btn--ghost btn--sm" data-zoom-disconnect="' + esc(a.userId) + '">Disconnect</button></div>' +
        instruction +
        capBlock +
        detail;
    }).join('');

    var connect = (mode === 'user' && ready)
      ? '<div class="conn__actions"><a class="btn btn--outline btn--sm" href="/oauth/zoom/start">Connect Zoom</a></div>'
      : '';

    el.innerHTML =
      '<p class="muted">Authorised Zoom hosts. One host can run any number of campaigns; each campaign picks its own.</p>' +
      (rows || '<p class="muted">No Zoom account connected yet.</p>') +
      connect +
      (footer || '');
  }

  function wireVideo() {
    var modeSel = document.getElementById('zoomAuthMode');
    var s2sFields = document.getElementById('zoomS2sFields');

    function applyMode() {
      if (s2sFields) s2sFields.hidden = modeSel.value === 'user';
    }

    function modeHint() {
      return modeSel.value === 'user'
        ? 'Zoom hosts are shared: authorise them below, then pick one per campaign.'
        : 'Server-to-server uses the account credentials above.';
    }

    var userOAuthReady = false;

    function loadHosts() {
      return api('/api/zoom/accounts').then(function (r) {
        renderZoomAccounts(r.accounts || [], { mode: modeSel.value, userOAuthReady: userOAuthReady });
      }).catch(function () {});
    }

    api('/api/video/settings').then(function (d) {
      userOAuthReady = !!d.zoomUserOAuthConfigured;
      modeSel.value = d.zoomAuthMode || 'user';
      applyMode();
      if (d.zoom) {
        document.getElementById('zoomAccountId').value = d.zoom.accountId || '';
        document.getElementById('zoomClientId').value = d.zoom.clientId || '';
        document.getElementById('zoomClientSecret').placeholder = d.zoom.clientSecretMasked ? ('Current: ' + d.zoom.clientSecretMasked) : 'Leave blank to keep current';
        document.getElementById('videoStatus').textContent = modeSel.value === 'user' ? modeHint() : 'Zoom configured.';
      } else {
        document.getElementById('videoStatus').textContent = modeSel.value === 'user' ? modeHint() : 'Zoom not configured yet.';
      }
      return loadHosts();
    }).catch(function () { loadHosts(); });

    modeSel.addEventListener('change', function () {
      applyMode();
      document.getElementById('videoStatus').textContent = modeHint();
      loadHosts();
    });

    document.getElementById('zoomHosts').addEventListener('click', function (e) {
      var copyBtn = e.target.closest('[data-copy]');
      if (copyBtn) {
        var value = copyBtn.dataset.copy;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(value)
            .then(function () { toast('Copied ' + value, 'success'); })
            .catch(function () { toast(value, 'success'); });
        } else {
          toast(value, 'success');
        }
        return;
      }

      var disconnectBtn = e.target.closest('[data-zoom-disconnect]');
      var probeBtn = e.target.closest('[data-zoom-probe]');
      if (!disconnectBtn && !probeBtn) return;

      var btn = disconnectBtn || probeBtn;
      var userId = disconnectBtn ? disconnectBtn.dataset.zoomDisconnect : probeBtn.dataset.zoomProbe;
      var base = '/api/zoom/accounts/' + encodeURIComponent(userId);

      if (disconnectBtn) {
        confirmDialog('Disconnect this Zoom account?', 'Campaigns using it will stop syncing attendance until a host is connected again.', 'Disconnect')
          .then(function (ok) {
            if (!ok) return;
            withBusy(btn, api(base, { method: 'DELETE' }))
              .then(function () { toast('Zoom account disconnected', 'success'); loadHosts(); })
              .catch(function (err) { toast(err.message, 'error'); });
          });
        return;
      }

      withBusy(btn, api(base + '/probe', { method: 'POST' }))
        .then(function (r) {
          var caps = r.capabilities || {};
          var keys = Object.keys(caps);
          var denied = keys.filter(function (k) { return caps[k].status === 'denied'; });
          var working = keys.filter(function (k) { return caps[k].status === 'available' || caps[k].status === 'empty'; });

          var message;
          var tone;
          if (!keys.length) {
            message = r.detail || 'Report access is not verified yet';
            tone = 'info';
          } else if (denied.length) {
            message = denied.length + ' of ' + keys.length + ' report endpoints refused — see the scopes under the host';
            tone = 'error';
          } else if (working.length) {
            message = working.length + ' of ' + keys.length + ' report endpoints available';
            tone = 'success';
          } else {
            message = r.detail || 'Report access is not verified yet';
            tone = 'info';
          }

          toast(message, tone);
          loadHosts();
        })
        .catch(function (err) { toast(err.message, 'error'); });
    });

    document.getElementById('videoSave').addEventListener('click', function () {
      var mode = modeSel.value;
      var body = { zoomAuthMode: mode };
      if (mode === 's2s') {
        body.zoom = {
          accountId: document.getElementById('zoomAccountId').value,
          clientId: document.getElementById('zoomClientId').value,
          clientSecret: document.getElementById('zoomClientSecret').value || undefined
        };
      }
      withBusy(this, api('/api/video/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
        .then(function () {
          document.getElementById('zoomClientSecret').value = '';
          toast('Video settings saved', 'success');
          loadHosts();
        })
        .catch(function (e) { toast(e.message, 'error'); });
    });

    document.getElementById('videoTest').addEventListener('click', function () {
      var body = {};
      if (modeSel.value === 'user') {
        var first = zoomAccountPool[0];
        if (first) body.zoomUserId = first.userId;
      }
      withBusy(this, api('/api/video/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
        .then(function (r) {
          if (r.ok) { document.getElementById('videoStatus').textContent = 'Zoom connection OK.'; toast('Zoom test OK', 'success'); }
          else { document.getElementById('videoStatus').textContent = 'Test failed — ' + (r.detail || 'unknown'); toast('Zoom test failed: ' + (r.detail || ''), 'error'); }
        })
        .catch(function (e) { toast(e.message, 'error'); });
    });
  }

  /* ---- Settings ---- */
  // The accent colour can be picked from a swatch or typed as a code; each keeps the other in step.
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t || !t.id) return;
    if (t.id === 'wsBrandAccentPick') {
      var text = document.getElementById('wsBrandAccent');
      if (text) text.value = t.value.toUpperCase();
    } else if (t.id === 'wsBrandAccent' && /^#[0-9a-f]{6}$/i.test(t.value.trim())) {
      var pick = document.getElementById('wsBrandAccentPick');
      if (pick) pick.value = t.value.trim();
    }
  });
  function loadInfo() {
    $('#settingsCards').innerHTML = '<div class="skeleton skel-card" style="height:180px"></div><div class="skeleton skel-card" style="height:180px"></div>';
    return api('/api/info').then(function (info) {
      var cards = workspaceBrandingCard() + workspacePlanCard();
      if (isAdmin()) cards += aiCard() + videoCard() + securityCard(info) + workspaceLifecycleCard();
      $('#settingsCards').innerHTML = cards;
      wireWorkspaceSettings();
      loadWorkspaceUsage();
      loadWorkspaceLifecycle();
      if (isAdmin()) {
        wireAi();
        loadAiSettings();
        wireVideo();
      }
    }).catch(function (err) { $('#settingsCards').innerHTML = '<div class="card"><p class="muted">' + esc(err.message) + '</p></div>'; });
  }

  function workspaceBrandingCard() {
    var workspace = authState.workspace;
    if (!workspace) {
      return '<div class="card" id="workspaceSettingsCard"><h3 class="card__title">Workspace &amp; branding</h3>' +
        '<p class="muted">Sign in to manage a client workspace.</p></div>';
    }
    var branding = workspace.branding || {};
    var canEdit = isAdmin();
    return '<div class="card" id="workspaceSettingsCard">' +
      '<h3 class="card__title">Workspace &amp; branding</h3>' +
      '<p class="muted">This name, logo and accent colour are shown to everyone in <strong>' + esc(workspace.name) + '</strong>.</p>' +
      '<div class="sender__grid">' +
        '<label class="field"><span class="field__label">Workspace name</span><input id="wsBrandName" value="' + esc(workspace.name) + '"' + (canEdit ? '' : ' disabled') + ' /></label>' +
        '<label class="field"><span class="field__label">Logo URL</span><input id="wsBrandLogo" placeholder="https://…" value="' + esc(branding.logoUrl || '') + '"' + (canEdit ? '' : ' disabled') + ' /></label>' +
        '<div class="field"><label class="field__label" for="wsBrandAccent">Accent colour</label>' +
          '<div class="color-field">' +
            '<input type="color" id="wsBrandAccentPick" aria-label="Pick the accent colour" value="' +
              esc(/^#[0-9a-f]{6}$/i.test(branding.accentColor || '') ? branding.accentColor : '#0D163D') + '"' + (canEdit ? '' : ' disabled') + ' />' +
            '<input id="wsBrandAccent" placeholder="#0D163D" maxlength="7" value="' + esc(branding.accentColor || '') + '"' + (canEdit ? '' : ' disabled') + ' />' +
          '</div></div>' +
        '<label class="field"><span class="field__label">Invite email from name</span><input id="wsBrandFromName" placeholder="Client name" value="' + esc(branding.fromName || '') + '"' + (canEdit ? '' : ' disabled') + ' /></label>' +
      '</div>' +
      (canEdit
        ? '<div class="conn__actions"><button class="btn btn--primary btn--sm" id="wsBrandSave">Save workspace</button></div>'
        : '<p class="muted">Only a workspace owner or admin can change branding.</p>') +
      '</div>';
  }

  function workspacePlanCard() {
    var workspace = authState.workspace;
    if (!workspace) return '';
    var plan = workspace.plan || {};
    var canBill = !!(authState.user && workspace.billingOwnerId === authState.user.id);
    var tiers = [
      ['trial', 'Trial'], ['starter', 'Starter'], ['growth', 'Growth'],
      ['agency', 'Agency'], ['custom', 'Custom']
    ];
    return '<div class="card"><h3 class="card__title">Plan &amp; usage</h3>' +
      '<p class="muted">Current plan: <strong>' + esc(plan.tier || 'trial') + '</strong>. Plan changes are manual in this version.</p>' +
      '<div id="wsUsage" class="muted">Loading usage…</div>' +
      (canBill
        ? '<div class="conn__actions"><label class="field" style="margin:0;min-width:180px"><span class="field__label">Plan</span><select id="wsPlanTier">' +
          tiers.map(function (tier) {
            return '<option value="' + tier[0] + '"' + (plan.tier === tier[0] ? ' selected' : '') + '>' + tier[1] + '</option>';
          }).join('') +
          '</select></label><button class="btn btn--outline btn--sm" id="wsPlanSave">Save plan</button></div>'
        : '<p class="muted">The agency billing owner controls this workspace’s plan.</p>') +
      (isOwner() ? '<div class="conn__actions"><button class="btn btn--danger btn--sm" id="wsArchive">Archive workspace</button></div>' : '') +
      '</div>';
  }
  function loadWorkspaceUsage() {
    var el = document.getElementById('wsUsage');
    var workspace = authState.workspace;
    if (!el || !workspace) return;
    api('/api/workspaces/' + encodeURIComponent(workspace.id) + '/usage')
      .then(function (d) {
        var limits = d.limits || {};
        var usage = d.usage || {};
        var counts = d.counts || {};
        el.innerHTML = '<div class="summary">' +
          '<div class="summary__item"><span class="summary__value">' + (usage.invitationsSent || 0).toLocaleString() + ' / ' + (limits.monthlyInvitations || 0).toLocaleString() + '</span><span class="summary__label">invitations this month</span></div>' +
          '<div class="summary__item"><span class="summary__value">' + (counts.connections || 0) + ' / ' + (limits.maxConnections || 0) + '</span><span class="summary__label">sending accounts</span></div>' +
          '<div class="summary__item"><span class="summary__value">' + (counts.members || 0) + ' / ' + (limits.maxMembers || 0) + '</span><span class="summary__label">team members</span></div>' +
          '<div class="summary__item"><span class="summary__value">' + (counts.activeCampaigns || 0) + ' / ' + (limits.maxActiveCampaigns || 0) + '</span><span class="summary__label">active campaigns</span></div>' +
          '</div>' +
          '<p class="muted" style="margin-top:10px">AI ' + (limits.aiEnabled ? 'included' : 'not included') +
          ' · Deliverability ' + (limits.deliverabilityEnabled ? 'included' : 'not included') +
          ' · Branding ' + (limits.customBranding ? 'included' : 'name only') + '</p>';
      })
      .catch(function (e) { el.textContent = e.message; });
  }

  function workspaceLifecycleCard() {
    var workspace = authState.workspace;
    if (!workspace) return '';
    return '<div class="card" id="workspaceLifecycleCard">' +
      '<h3 class="card__title">Data, audit &amp; archived workspaces</h3>' +
      '<p class="muted">Download a JSON copy of this workspace’s lists, campaigns, calls, documents and history. Credentials, OAuth tokens and invite links are never included.</p>' +
      '<div class="conn__actions"><button class="btn btn--outline btn--sm" id="wsExport">Export workspace data</button></div>' +
      '<p class="field__label" style="margin-top:18px">Recent workspace activity</p>' +
      '<div id="wsAudit" class="muted">Loading…</div>' +
      '<p class="field__label" style="margin-top:18px">Archived workspaces</p>' +
      '<div id="wsArchived" class="muted">Loading…</div>' +
      '</div>';
  }

  function loadWorkspaceLifecycle() {
    var workspace = authState.workspace;
    if (!workspace || !isAdmin()) return;

    var auditEl = document.getElementById('wsAudit');
    if (auditEl) {
      api('/api/workspaces/' + encodeURIComponent(workspace.id) + '/audit')
        .then(function (d) {
          var rows = (d.audit || []).slice(0, 12);
          auditEl.innerHTML = rows.length
            ? '<div class="audit-list">' + rows.map(function (row) {
                return '<div class="audit-row"><span class="audit-row__action">' + esc(String(row.action || '').replace(/_/g, ' ')) + '</span>' +
                  '<span class="audit-row__detail">' + esc(row.detail || '') + '</span>' +
                  '<span class="audit-row__when">' + esc(prettyDate(row.at)) + '</span></div>';
              }).join('') + '</div>'
            : '<span class="muted">No activity yet.</span>';
        })
        .catch(function (e) { auditEl.textContent = e.message; });
    }

    var archivedEl = document.getElementById('wsArchived');
    if (archivedEl) {
      api('/api/workspaces?includeArchived=1')
        .then(function (d) {
          var archived = (d.workspaces || []).filter(function (w) { return w.status === 'archived'; });
          archivedEl.innerHTML = archived.length
            ? archived.map(function (w) {
                var owner = w.role === 'owner';
                return '<div class="audit-row"><span class="audit-row__action">' + esc(w.name) + '</span>' +
                  '<span class="audit-row__detail">archived — data retained until purged</span>' +
                  '<span class="audit-row__when">' +
                    (owner ? '<button class="btn btn--ghost btn--sm" data-ws-restore="' + esc(w.id) + '">Restore</button>' +
                      '<button class="btn btn--danger btn--sm" data-ws-delete="' + esc(w.id) + '" data-ws-name="' + esc(w.name) + '">Delete</button>' : 'owner only') +
                  '</span></div>';
              }).join('')
            : '<span class="muted">No archived workspaces.</span>';
        })
        .catch(function (e) { archivedEl.textContent = e.message; });
    }

    var exportBtn = document.getElementById('wsExport');
    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        withBusy(exportBtn, api('/api/workspaces/' + encodeURIComponent(workspace.id) + '/export'))
          .then(function (data) {
            var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            var url = URL.createObjectURL(blob);
            var link = document.createElement('a');
            link.href = url;
            link.download = (workspace.slug || 'workspace') + '-export-' + new Date().toISOString().slice(0, 10) + '.json';
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
            toast('Workspace export downloaded', 'success');
          })
          .catch(function (e) { toast(e.message, 'error'); });
      });
    }


    var card = document.getElementById('workspaceLifecycleCard');
    if (card) {
      card.addEventListener('click', function (e) {
        var restore = e.target.closest('[data-ws-restore]');
        if (restore) {
          withBusy(restore, api('/api/workspaces/' + encodeURIComponent(restore.dataset.wsRestore) + '/restore', { method: 'POST' }))
            .then(function () {
              toast('Workspace restored', 'success');
              window.location.reload();
            })
            .catch(function (err) { toast(err.message, 'error'); });
          return;
        }
        var del = e.target.closest('[data-ws-delete]');
        if (del) openWorkspaceDelete(del.dataset.wsDelete, del.dataset.wsName);
      });
    }
  }

  function openWorkspaceDelete(id, name) {
    pendingWorkspaceDelete = { id: id, name: name };
    var form = document.getElementById('workspaceDeleteForm');
    if (form) form.reset();
    var label = document.getElementById('workspaceDeleteNameLabel');
    if (label) label.textContent = name;
    var input = document.getElementById('workspaceDeleteName');
    if (input) input.placeholder = name;
    openModal('workspaceDelete');
  }

  function wireWorkspaceDelete() {
    var save = document.getElementById('workspaceDeleteConfirm');
    if (!save) return;
    save.addEventListener('click', function () {
      if (!pendingWorkspaceDelete) return;
      var typed = String(document.getElementById('workspaceDeleteName').value || '').trim();
      if (typed !== pendingWorkspaceDelete.name) {
        toast('Type the workspace name exactly to confirm', 'error');
        return;
      }
      withBusy(save, api('/api/workspaces/' + encodeURIComponent(pendingWorkspaceDelete.id), {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmName: typed })
      }))
        .then(function () {
          pendingWorkspaceDelete = null;
          toast('Workspace permanently deleted', 'success');
          window.location.reload();
        })
        .catch(function (e) { toast(e.message, 'error'); });
    });
  }

  function wireWorkspaceSettings() {

    var save = document.getElementById('wsBrandSave');
    if (save) {
      save.addEventListener('click', function () {
        var workspace = authState.workspace;
        if (!workspace) return;
        var body = {
          name: document.getElementById('wsBrandName').value.trim(),
          branding: {
            logoUrl: document.getElementById('wsBrandLogo').value.trim(),
            accentColor: document.getElementById('wsBrandAccent').value.trim(),
            fromName: document.getElementById('wsBrandFromName').value.trim()
          }
        };
        withBusy(save, api('/api/workspaces/' + encodeURIComponent(workspace.id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }))
          .then(function (d) {
            authState.workspace = d.workspace;
            authState.workspaces = (authState.workspaces || []).map(function (w) {
              return w.id === d.workspace.id ? d.workspace : w;
            });
            renderWorkspaceChrome();
            toast('Workspace updated', 'success');
          })
          .catch(function (e) { toast(e.message, 'error'); });
      });
    }

    var planSave = document.getElementById('wsPlanSave');
    if (planSave) {
      planSave.addEventListener('click', function () {
        var workspace = authState.workspace;
        if (!workspace) return;
        withBusy(planSave, api('/api/workspaces/' + encodeURIComponent(workspace.id) + '/plan', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tier: document.getElementById('wsPlanTier').value })
        }))
          .then(function (d) {
            authState.workspace = d.workspace;
            authState.workspaces = (authState.workspaces || []).map(function (w) {
              return w.id === d.workspace.id ? d.workspace : w;
            });
            renderWorkspaceChrome();
            loadInfo();
            toast('Plan updated', 'success');
          })
          .catch(function (e) { toast(e.message, 'error'); });
      });
    }

    var archive = document.getElementById('wsArchive');
    if (archive) {
      archive.addEventListener('click', function () {
        var workspace = authState.workspace;
        if (!workspace) return;
        confirmDialog(
          'Archive this workspace?',
          'Its data stays stored, but nobody can enter it until it is restored. This is intended for clients you have finished working with.',
          'Archive'
        ).then(function (ok) {
          if (!ok) return;
          withBusy(archive, api('/api/workspaces/' + encodeURIComponent(workspace.id) + '/archive', { method: 'POST' }))
            .then(function () {
              toast('Workspace archived', 'success');
              window.location.reload();
            })
            .catch(function (e) { toast(e.message, 'error'); });
        });
      });
    }
  }

  function securityCard(info) {
    var ok = !!info.encryptionAtRest;
    var msg = ok
      ? 'Stored credentials are encrypted at rest (AES-256-GCM).'
      : 'CREDENTIALS_ENCRYPTION_KEY is not set — stored tokens are not encrypted.';
    return '<div class="card"><h3 class="card__title">Security</h3>' +
      '<p class="muted"><span class="dot ' + (ok ? 'dot--success' : 'dot--danger') + '"></span>' + esc(msg) + '</p>' +
      '<p class="muted">Google’s change notifications are checked against a secret token for each Google account.</p></div>';
  }

  /* ---- Lists & Knowledge ---- */
  var listPollTimer = null;
  var listStatuses = {};
  var listVerifyStatuses = {};
  var listVerifyConfig = { costPer1000: 2.5, maxPerRun: 10000 };
  var listUploadConfig = { maxUploadMb: 100, maxRows: 100000, chunkMb: 4 };
  var listSelectedFile = null;
  var listUploading = false;
  var currentLists = [];

  function loadLists(options) {
    if (!options || !options.quiet) $('#listsList').innerHTML = skeletonCards(3);
    return api('/api/lists')
      .then(function (d) {
        if (d.verificationConfig) listVerifyConfig = d.verificationConfig;
        if (d.uploadConfig) listUploadConfig = d.uploadConfig;
        updateListUploadHint();
        renderLists(d.lists || []);
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function scheduleListPoll() {
    if (listPollTimer) return;
    listPollTimer = setTimeout(function () {
      listPollTimer = null;
      loadLists({ quiet: true });
    }, 2000);
  }

  function listVerificationChip(v) {
    if (!v) return '<span class="chip chip--neutral">Not verified</span>';
    if (v.status === 'queued' || v.status === 'running') {
      var pct = v.total ? Math.max(1, Math.min(100, Math.round(((v.checked || 0) / v.total) * 100))) : 0;
      return '<span class="chip chip--warning">Verifying ' + pct + '%</span>';
    }
    if (v.status === 'failed') return '<span class="chip chip--danger">Verification failed</span>';
    if (v.status === 'cancelled') return '<span class="chip chip--neutral">Verification cancelled</span>';
    var bad = (v.undeliverable || 0) + (v.doNotSend || 0);
    if (bad > 0) return '<span class="chip chip--danger">' + bad + ' not deliverable</span>';
    var uncertain = (v.catchAll || 0) + (v.unknown || 0);
    if (uncertain > 0) return '<span class="chip chip--warning">' + uncertain + ' uncertain</span>';
    if ((v.checked || 0) > 0 && !v.unchecked) return '<span class="chip chip--success">Verified</span>';
    if ((v.checked || 0) > 0) return '<span class="chip chip--warning">' + v.unchecked + ' unchecked</span>';
    return '<span class="chip chip--neutral">Not verified</span>';
  }

  function listVerificationProgress(v) {
    if (!v || (v.status !== 'queued' && v.status !== 'running')) return '';
    var total = v.total || 0;
    var checked = v.checked || 0;
    var pct = total ? Math.max(1, Math.min(100, Math.round((checked / total) * 100))) : 0;
    return '<div class="gauge"><div class="gauge__bar"><span style="width:' + pct + '%"></span></div>' +
      '<div class="gauge__label">Verified <strong>' + checked.toLocaleString() + '</strong> of ' +
      total.toLocaleString() + ' · ' + (v.billableChecks || 0).toLocaleString() + ' Vibesuite checks · ~$' +
      Number(v.estimatedCostUsd || 0).toFixed(2) + '</div></div>';
  }

  function listVerificationSummary(v) {
    if (!v || !(v.checked || 0)) return '';
    var bits = [(v.deliverable || 0).toLocaleString() + ' deliverable'];
    if (v.undeliverable) bits.push(v.undeliverable.toLocaleString() + ' undeliverable');
    if (v.doNotSend) bits.push(v.doNotSend.toLocaleString() + ' do-not-send');
    if (v.catchAll) bits.push(v.catchAll.toLocaleString() + ' catch-all');
    if (v.unknown) bits.push(v.unknown.toLocaleString() + ' unknown');
    if (v.unchecked) bits.push(v.unchecked.toLocaleString() + ' unchecked');
    return '<div class="conn__meta"><span class="muted">' + esc(bits.join(' · ')) + '</span></div>';
  }

  function renderLists(lists) {
    currentLists = lists;
    var el = $('#listsList');
    el.innerHTML = '';
    if (!lists.length) {
      el.innerHTML = '<div class="empty"><div class="empty__icon">' + icon('list') + '</div><h2 class="empty__title">No contact lists yet</h2><p class="empty__text">Upload your contacts and let the AI sort them into groups.</p><button class="btn btn--accent" id="emptyListsCta">New contact list</button></div>';
      $('#emptyListsCta').addEventListener('click', function () { $('#newListForm').reset(); openModal('newList'); });
      return;
    }
    el.innerHTML = '<div class="summary">' +
      '<div class="summary__item"><span class="summary__value">' + lists.length + '</span><span class="summary__label">lists</span></div>' +
      '<div class="summary__item"><span class="summary__value">' + lists.filter(function (l) { return l.hasResult; }).length + '</span><span class="summary__label">sorted</span></div>' +
      '</div>';

    var active = false;
    lists.forEach(function (l) {
      var seg = l.segmentation || {};
      var v = l.verification || null;
      var state = seg.status;
      var running = state === 'queued' || state === 'running';
      var failed = state === 'failed';
      var cancelled = state === 'cancelled';
      var total = seg.totalRows || l.rowCount || 0;
      var processed = seg.processedRows || 0;
      var pct = total > 0 ? Math.max(1, Math.min(100, Math.round((processed / total) * 100))) : 0;
      var rowsLabel = l.rowCount ? l.rowCount.toLocaleString() + ' contacts' : 'contact count unknown';
      var chip = running ? '<span class="chip chip--warning">Sorting</span>'
        : failed ? '<span class="chip chip--danger">Sort failed</span>'
        : cancelled ? '<span class="chip chip--neutral">Sort cancelled</span>'
        : l.hasResult ? '<span class="chip chip--success">Sorted</span>'
        : '<span class="chip chip--neutral">Not sorted yet</span>';
      var verifyRunning = !!(v && (v.status === 'queued' || v.status === 'running'));
      var verifyChip = listVerificationChip(v);
      var verifyProgress = listVerificationProgress(v);
      var verifySummary = listVerificationSummary(v);
      var verifyError = v && v.error
        ? '<div class="conn__meta"><span class="muted" style="color:var(--danger)">' + esc(v.error) + '</span></div>'
        : '';
      var verifyWarning = v && v.warnings && v.warnings.length
        ? '<div class="conn__meta"><span class="muted">' + esc(v.warnings.join(' ')) + '</span></div>'
        : '';
      var progress = running
        ? '<div class="gauge"><div class="gauge__bar"><span style="width:' + pct + '%"></span></div>' +
          '<div class="gauge__label">Sorted <strong>' + processed.toLocaleString() + '</strong> of ' + total.toLocaleString() +
          ' · ' + (seg.processedBatches || 0) + '/' + (seg.totalBatches || '?') + ' batches</div></div>'
        : '';
      var error = failed && seg.error ? '<div class="conn__meta"><span class="muted">' + esc(seg.error) + '</span></div>' : '';
      var box = document.createElement('div');
      box.className = 'conn';
      box.innerHTML =
        '<div class="conn__main">' +
          '<div class="conn__head"><span class="conn__name">' + esc(l.name) + '</span>' + chip + verifyChip + '</div>' +
          '<div class="conn__meta"><span>' + esc(l.criteria || 'No criteria') + '</span><span>' + esc(rowsLabel) + '</span></div>' +
          progress + error + verifyProgress + verifySummary + verifyError + verifyWarning +
        '</div>' +
        '<div class="conn__actions">' +
          '<button class="btn btn--primary btn--sm" data-action="segment" data-id="' + esc(l.id) + '" data-rows="' + (l.rowCount || 0) + '"' + (running ? ' disabled' : '') + '>' +
            (running ? 'Sorting…' : failed ? 'Try again' : 'Sort into groups') + '</button>' +
          (running ? '<button class="btn btn--ghost btn--sm" data-action="cancelSegment" data-id="' + esc(l.id) + '">Cancel</button>' : '') +
          (l.hasResult
            ? (verifyRunning
                ? '<button class="btn btn--ghost btn--sm" data-action="cancelVerify" data-id="' + esc(l.id) + '">Cancel verify</button>'
                : '<button class="btn btn--outline btn--sm" data-action="verifyList" data-id="' + esc(l.id) + '">' +
                  (v && v.checked ? 'Verify again' : 'Verify emails') + '</button>')
            : '') +
          (l.hasResult ? '<button class="btn btn--accent btn--sm" data-action="sendInvite" data-id="' + esc(l.id) + '">Send invite</button>' : '') +
          '<button class="btn btn--ghost btn--sm" data-action="viewResult" data-id="' + esc(l.id) + '">View</button>' +
          '<button class="btn btn--danger btn--sm" data-action="deleteList" data-id="' + esc(l.id) + '">Delete</button>' +
        '</div>';
      el.appendChild(box);

      var previous = listStatuses[l.id];
      if ((previous === 'queued' || previous === 'running') && state === 'done') {
        toast('List sorted into groups', 'success');
      } else if ((previous === 'queued' || previous === 'running') && state === 'failed') {
        toast('List sort failed: ' + (seg.error || 'unknown error'), 'error');
      }
      listStatuses[l.id] = state;

      var previousVerify = listVerifyStatuses[l.id];
      if ((previousVerify === 'queued' || previousVerify === 'running') && v && v.status === 'done') {
        var bad = (v.undeliverable || 0) + (v.doNotSend || 0);
        toast(
          'Email verification finished: ' + (v.checked || 0).toLocaleString() + ' checked' +
            (bad ? ', ' + bad + ' excluded' : ''),
          bad ? 'error' : 'success'
        );
      } else if ((previousVerify === 'queued' || previousVerify === 'running') && v && v.status === 'failed') {
        toast('Email verification failed: ' + (v.error || 'unknown error'), 'error');
      }
      listVerifyStatuses[l.id] = v ? v.status : null;

      if (running || verifyRunning) active = true;
    });

    if (active) scheduleListPoll();
  }

  function segmentList(id) {
    var btn = $('#listsList [data-action="segment"][data-id="' + id + '"]');
    var rows = btn ? parseInt(btn.dataset.rows || '0', 10) || 0 : 0;

    function run() {
      withBusy(btn, api('/api/lists/' + id + '/segment', { method: 'POST' }))
        .then(function (r) {
          if (r && r.result) {
            toast('Sorted into groups', 'success');
            loadLists();
            viewListResult(id);
            return;
          }
          if (r && r.segmentation) {
            listStatuses[id] = r.segmentation.status;
            toast('Sorting ' + (r.segmentation.totalRows || rows).toLocaleString() + ' contacts in the background', 'success');
          }
          loadLists({ quiet: true });
        })
        .catch(function (e) { toast('Could not sort list: ' + e.message, 'error'); });
    }

    if (rows > 2000) {
      var batches = Math.max(1, Math.ceil(rows / 500));
      confirmDialog(
        'Sort ' + rows.toLocaleString() + ' contacts?',
        'This will make about ' + batches + ' AI requests and can take several minutes. You can leave this page; progress is saved.',
        'Start sorting'
      ).then(function (ok) { if (ok) run(); });
      return;
    }
    run();
  }

  function cancelListSort(id) {
    api('/api/lists/' + id + '/segment/cancel', { method: 'POST' })
      .then(function (r) {
        if (r && r.segmentation) listStatuses[id] = r.segmentation.status;
        toast('Sort cancelled', 'success');
        loadLists({ quiet: true });
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  /* ---- List email verification ---- */
  var verifyListId = null;

  function openVerifyList(id) {
    var l = currentLists.filter(function (x) { return x.id === id; })[0];
    if (!l) return;
    verifyListId = id;

    var v = l.verification || {};
    var total = v.total || l.rowCount || 0;
    var unchecked = v.status ? (v.unchecked || 0) : total;
    var conns = (state.connections || []).filter(function (c) { return !!c.ghlLocationId; });
    var sel = document.getElementById('verifyListConnection');
    sel.innerHTML = conns.length
      ? conns.map(function (c) {
          return '<option value="' + esc(c.id) + '">' + esc(c.name) + ' — ' + esc(c.ghlLocationId) + '</option>';
        }).join('')
      : '<option value="">No Google account is linked to a Vibesuite location yet</option>';
    if (v.connectionId && conns.some(function (c) { return c.id === v.connectionId; })) {
      sel.value = v.connectionId;
    }

    document.getElementById('verifyListIntro').textContent =
      'Checks this list’s email addresses through Vibesuite before sending. This is a pre-send check, not a bounce.';
    var cap = Number(listVerifyConfig.maxPerRun || 10000);
    var costPer1000 = Number(listVerifyConfig.costPer1000 || 2.5);
    var checks = Math.min(unchecked, cap);
    document.getElementById('verifyListEstimate').textContent =
      unchecked.toLocaleString() + ' unverified addresses. Up to ' + checks.toLocaleString() +
      ' checks will run now (per-run cap ' + cap.toLocaleString() + '), estimated $' +
      ((checks * costPer1000) / 1000).toFixed(2) + ' at $' + costPer1000 +
      '/1,000. Cached results are free.';
    var out = document.getElementById('verifyListResult');
    out.hidden = true;
    out.className = 'invite-result';
    out.innerHTML = '';
    document.getElementById('verifyListStart').disabled = !conns.length || !unchecked;
    openModal('verifyList');
  }

  function startVerifyList() {
    if (!verifyListId) return;
    var connectionId = document.getElementById('verifyListConnection').value;
    if (!connectionId) {
      toast('No Google account is linked to a Vibesuite location yet', 'error');
      return;
    }
    var btn = document.getElementById('verifyListStart');
    withBusy(btn, api('/api/lists/' + verifyListId + '/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connectionId: connectionId }),
    }))
      .then(function (r) {
        var v = r.verification || {};
        listVerifyStatuses[verifyListId] = v.status;
        closeModal('verifyList');
        toast('Verification queued for ' + (v.total || 0).toLocaleString() + ' addresses', 'success');
        loadLists({ quiet: true });
      })
      .catch(function (e) {
        var out = document.getElementById('verifyListResult');
        out.hidden = false;
        out.className = 'invite-result invite-result--error';
        out.textContent = e.message;
      });
  }

  function cancelEmailVerification(id) {
    api('/api/lists/' + id + '/verify/cancel', { method: 'POST' })
      .then(function (r) {
        if (r && r.verification) listVerifyStatuses[id] = r.verification.status;
        toast('Verification cancelled', 'success');
        loadLists({ quiet: true });
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  document.getElementById('verifyListStart').addEventListener('click', startVerifyList);

  var currentListResultId = null;
  function viewListResult(id) {
    currentListResultId = id;
    api('/api/lists/' + id).then(function (d) {
      var r = d.list && d.list.result;
      $('#listResultBody').innerHTML = renderSegments(r);
      openModal('listResult');
    }).catch(function (e) { toast(e.message, 'error'); });
  }

  function renderSegments(result) {
    if (!result) return '<p class="muted">Not sorted yet — press Sort into groups.</p>';
    var segs = result.segments;
    if (!Array.isArray(segs) || !segs.length) {
      return '<pre class="snapshot">' + esc(JSON.stringify(result, null, 2)) + '</pre>';
    }
    return segs.map(function (seg, i) {
      var rows = Array.isArray(seg.rows) ? seg.rows : [];
      var count = typeof seg.count === 'number' ? seg.count : rows.length;
      var previewNote = count > rows.length
        ? '<p class="muted">Showing first ' + rows.length + ' of ' + count.toLocaleString() + ' rows.</p>'
        : '';
      var objectRows = rows.length > 0 && rows[0] !== null && typeof rows[0] === 'object';
      var keys = objectRows ? Object.keys(rows[0]) : (rows.length ? ['Row'] : []);
      var table = '';
      if (keys.length) {
        table = '<table class="map"><thead><tr>' +
          keys.map(function (k) { return '<th>' + esc(k) + '</th>'; }).join('') +
          '</tr></thead><tbody>' +
          rows.map(function (row) {
            return '<tr>' + keys.map(function (k) {
              var v = (row !== null && typeof row === 'object') ? row[k] : row;
              return '<td>' + esc(typeof v === 'object' ? JSON.stringify(v) : String(v == null ? '' : v)) + '</td>';
            }).join('') + '</tr>';
          }).join('') + '</tbody></table>';
      }
      return '<div class="seg" data-open="false">' +
        '<div class="seg__head"><span class="seg__chev">' + icon('chevron') + '</span><span class="seg__name">' + esc(seg.name || ('Group ' + (i + 1))) + '</span><span class="seg__count">' + count.toLocaleString() + ' rows</span></div>' +
        '<div class="seg__reason">' + esc(seg.reason || '') + '</div>' +
        '<div class="seg__rows">' + table + previewNote + '</div>' +
        '</div>';
    }).join('');
  }

  function loadKnowledge() {
    $('#knowledgeList').innerHTML = skeletonCards(3);
    return api('/api/knowledge').then(function (d) { renderKnowledge(d.docs || []); }).catch(function (e) { toast(e.message, 'error'); });
  }

  function renderKnowledge(docs) {
    var el = $('#knowledgeList');
    el.innerHTML = '';
    if (!docs.length) {
      el.innerHTML = '<div class="empty"><div class="empty__icon">' + icon('book') + '</div><h2 class="empty__title">No documents yet</h2><p class="empty__text">Add notes the AI can read before it writes for you.</p><button class="btn btn--accent" id="emptyKnowledgeCta">Add document</button></div>';
      $('#emptyKnowledgeCta').addEventListener('click', function () { $('#newKnowledgeForm').reset(); openModal('newKnowledge'); });
      return;
    }
    docs.forEach(function (d) {
      var box = document.createElement('div');
      box.className = 'conn';
      box.innerHTML =
        '<div class="conn__main">' +
          '<div class="conn__head"><span class="conn__name">' + esc(d.name) + '</span></div>' +
          '<div class="conn__meta"><span>' + d.size + ' chars</span></div>' +
          (d.snippet ? '<p class="snippet">' + esc(d.snippet) + '</p>' : '') +
        '</div>' +
        '<div class="conn__actions"><button class="btn btn--danger btn--sm" data-action="deleteKnowledge" data-id="' + esc(d.id) + '">Delete</button></div>';
      el.appendChild(box);
    });
  }

  function readFileText(file, textarea) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () { textarea.value = String(reader.result || ''); };
    reader.readAsText(file);
  }

  function wireDropzone(dropId, inputId, fileNameId, textareaSel) {
    var drop = $('#' + dropId);
    var input = $('#' + inputId);
    var nameEl = $('#' + fileNameId);
    if (!drop || !input) return;
    input.addEventListener('change', function () {
      readFileText(input.files && input.files[0], $(textareaSel));
      if (nameEl) nameEl.textContent = (input.files && input.files[0]) ? input.files[0].name : '';
    });
    drop.addEventListener('click', function () { input.click(); });
    drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-drag'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('is-drag'); });
    });
    drop.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      readFileText(f, $(textareaSel));
      if (nameEl) nameEl.textContent = f.name;
    });
  }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(1).replace('.0', '') + ' GB';
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1).replace('.0', '') + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }

  function listUploadLimitBytes() {
    return Math.max(1, Number(listUploadConfig.maxUploadMb) || 100) * 1024 * 1024;
  }

  function setListUploadProgress(text) {
    var hint = $('#listUploadHint');
    if (hint) hint.textContent = text;
  }

  function updateListUploadHint() {
    var hint = $('#listUploadHint');
    if (!hint || listUploading) return;
    var maxMb = Math.max(1, Number(listUploadConfig.maxUploadMb) || 100);
    var maxRows = Math.max(1, Number(listUploadConfig.maxRows) || 100000);
    var chunkMb = Math.max(1, Number(listUploadConfig.chunkMb) || 4);
    if (listSelectedFile) {
      if (listSelectedFile.size > listUploadLimitBytes()) {
        hint.textContent = 'This file is ' + formatBytes(listSelectedFile.size) +
          '. The upload limit is ' + maxMb + ' MB.';
      } else {
        hint.textContent = listSelectedFile.name + ' · ' + formatBytes(listSelectedFile.size) +
          '. Uploads in ' + chunkMb + ' MB chunks.';
      }
      return;
    }
    hint.textContent = 'Files up to ' + maxMb + ' MB and ' + maxRows.toLocaleString() +
      ' rows. Large files upload automatically in ' + chunkMb + ' MB chunks.';
  }

  function setListSelectedFile(file) {
    listSelectedFile = file || null;
    var nameEl = $('#listFileName');
    var input = $('#listFile');
    var textarea = $('#newListForm [name="content"]');
    if (nameEl) {
      nameEl.textContent = listSelectedFile
        ? listSelectedFile.name + ' · ' + formatBytes(listSelectedFile.size)
        : '';
    }
    if (listSelectedFile && textarea) textarea.value = '';
    if (!listSelectedFile && input) input.value = '';
    updateListUploadHint();
  }

  function wireListDropzone() {
    var drop = $('#listDrop');
    var input = $('#listFile');
    var textarea = $('#newListForm [name="content"]');
    if (!drop || !input) return;
    input.addEventListener('change', function () {
      setListSelectedFile(input.files && input.files[0]);
    });
    if (textarea) {
      textarea.addEventListener('input', function () {
        if (textarea.value && listSelectedFile) setListSelectedFile(null);
      });
    }
    drop.addEventListener('click', function () { input.click(); });
    drop.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-drag'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('is-drag'); });
    });
    drop.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      input.value = '';
      setListSelectedFile(f);
    });
  }


  function readBlobArrayBuffer(blob) {
    if (blob.arrayBuffer) return blob.arrayBuffer();
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error || new Error('Could not read the file.')); };
      reader.readAsArrayBuffer(blob);
    });
  }

  /**
   * Send a File/Blob as small text chunks. The streaming decoder keeps a multi-byte UTF-8
   * character intact when it straddles two byte slices.
   */
  function uploadListBlob(blob, fileName, name, criteria) {
    var maxBytes = listUploadLimitBytes();
    if (!blob || !blob.size) return Promise.reject(new Error('List data is required'));
    if (blob.size > maxBytes) {
      return Promise.reject(new Error(
        'This list is ' + formatBytes(blob.size) + '. The upload limit is ' +
        (Number(listUploadConfig.maxUploadMb) || 100) + ' MB.'
      ));
    }
    if (typeof TextDecoder === 'undefined') {
      return Promise.reject(new Error('This browser cannot read the file in chunks. Try a current browser.'));
    }

    var chunkBytes = Math.max(1, Number(listUploadConfig.chunkMb) || 4) * 1024 * 1024;
    var totalChunks = Math.max(1, Math.ceil(blob.size / chunkBytes));
    var uploadId = null;
    var completed = false;
    // Preserve a leading BOM so the assembled byte count matches the File.size we declared.
    var decoder = new TextDecoder('utf-8', { ignoreBOM: true });
    listUploading = true;

    setListUploadProgress('Starting upload…');
    return api('/api/list-uploads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name || undefined,
        criteria: criteria || undefined,
        fileName: fileName || undefined,
        totalBytes: blob.size,
        totalChunks: totalChunks
      })
    }).then(function (start) {
      uploadId = start.uploadId;
      var index = 0;

      function sendChunk(chunkIndex, text, attempt) {
        return api('/api/list-uploads/' + encodeURIComponent(uploadId) + '/chunks/' + chunkIndex, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: text })
        }).catch(function (err) {
          // Chunk PUTs are idempotent; retry a transient failure before abandoning the upload.
          if (attempt >= 2) throw err;
          return new Promise(function (resolve) {
            setTimeout(resolve, 750 * (attempt + 1));
          }).then(function () {
            return sendChunk(chunkIndex, text, attempt + 1);
          });
        });
      }

      function sendNext() {
        if (index >= totalChunks) {
          setListUploadProgress('Finishing list…');
          return api('/api/list-uploads/' + encodeURIComponent(uploadId) + '/complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}'
          }).then(function (result) {
            completed = true;
            return result;
          });
        }

        var startByte = index * chunkBytes;
        var endByte = Math.min(startByte + chunkBytes, blob.size);
        var isLast = index === totalChunks - 1;
        setListUploadProgress('Uploading chunk ' + (index + 1) + ' of ' + totalChunks + '…');

        return readBlobArrayBuffer(blob.slice(startByte, endByte)).then(function (buffer) {
          // Decode as a stream unless this is the final chunk, which also flushes the decoder.
          var text = decoder.decode(new Uint8Array(buffer), { stream: !isLast });
          return sendChunk(index, text, 0);
        }).then(function () {
          index += 1;
          return sendNext();
        });
      }

      return sendNext();
    }).catch(function (err) {
      if (uploadId && !completed) {
        api('/api/list-uploads/' + encodeURIComponent(uploadId), { method: 'DELETE' })
          .catch(function () {});
      }
      throw err;
    }).finally(function () {
      listUploading = false;
      updateListUploadHint();
    });
  }

  function handleListCreated(r) {
    closeModal('newList');
    setListSelectedFile(null);
    var rows = r && r.list && r.list.rowCount;
    toast(typeof rows === 'number' ? rows.toLocaleString() + ' contacts added' : 'List created', 'success');
    loadLists();
  }

  wireListDropzone();
  wireDropzone('knowledgeDrop', 'knowledgeFile', 'knowledgeFileName', '#newKnowledgeForm [name="content"]');

  $('#newListBtn').addEventListener('click', function () {
    $('#newListForm').reset();
    setListSelectedFile(null);
    openModal('newList');
  });
  $('#newKnowledgeBtn').addEventListener('click', function () { $('#newKnowledgeForm').reset(); openModal('newKnowledge'); });

  $('#newListSave').addEventListener('click', function () {
    var btn = this;
    var fd = new FormData($('#newListForm'));
    var name = String(fd.get('name') || '').trim();
    var criteria = String(fd.get('criteria') || '');
    var content = String(fd.get('content') || '');
    var file = listSelectedFile;
    var pastedBlob = (!file && content) ? new Blob([content], { type: 'text/plain' }) : null;

    if (!file && !content.trim()) {
      toast('List data is required', 'error');
      return;
    }

    var request;
    if (file) {
      request = uploadListBlob(file, file.name, name, criteria);
    } else if (pastedBlob && pastedBlob.size > 8 * 1024 * 1024) {
      // A large pasted list gets the same chunked path instead of one giant JSON body.
      request = uploadListBlob(pastedBlob, '', name, criteria);
    } else {
      request = api('/api/lists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name || undefined,
          criteria: criteria || undefined,
          content: content
        })
      });
    }

    withBusy(btn, request)
      .then(handleListCreated)
      .catch(function (e) {
        updateListUploadHint();
        toast(e.message, 'error');
      });
  });

  $('#newKnowledgeSave').addEventListener('click', function () {
    var fd = new FormData($('#newKnowledgeForm'));
    var body = { name: fd.get('name') || undefined, content: fd.get('content') };
    if (!body.content) { toast('Content is required', 'error'); return; }
    api('/api/knowledge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function () { closeModal('newKnowledge'); toast('Document added', 'success'); loadKnowledge(); })
      .catch(function (e) { toast(e.message, 'error'); });
  });

  $('#listsList').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var id = btn.dataset.id;
    if (btn.dataset.action === 'segment') segmentList(id);
    else if (btn.dataset.action === 'cancelSegment') cancelListSort(id);
    else if (btn.dataset.action === 'verifyList') openVerifyList(id);
    else if (btn.dataset.action === 'cancelVerify') cancelEmailVerification(id);
    else if (btn.dataset.action === 'sendInvite') goToInvite(id);
    else if (btn.dataset.action === 'viewResult') viewListResult(id);
    else if (btn.dataset.action === 'deleteList') {
      confirmDialog('Delete list?', 'This list and its groups will be removed. You can undo for a few seconds.', 'Delete').then(function (ok) {
        if (!ok) return;
        deleteWithUndo({
          key: 'list:' + id,
          url: '/api/lists/' + encodeURIComponent(id),
          label: 'List deleted',
          find: function () { return pendingDeleteCard('deleteList', id); },
          done: loadLists
        });
      });
    }
  });

  $('#knowledgeList').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'deleteKnowledge') {
      confirmDialog('Delete document?', 'This document will be removed from the knowledge base.', 'Delete').then(function (ok) {
        if (!ok) return;
        api('/api/knowledge/' + btn.dataset.id, { method: 'DELETE' }).then(function () { toast('Document deleted', 'success'); loadKnowledge(); }).catch(function (err) { toast(err.message, 'error'); });
      });
    }
  });

  $('#listResultBody').addEventListener('click', function (e) {
    var head = e.target.closest('.seg__head');
    if (!head) return;
    var seg = head.closest('.seg');
    if (seg) seg.dataset.open = seg.dataset.open === 'true' ? 'false' : 'true';
  });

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

  /* ---- Auth & Team ---- */
  var authState = { enabled: false, authenticated: false, user: null };
  var pendingWorkspaceDelete = null;
  var authMode = 'login';
  var inviteToken = null;
  var signupToken = null;
  var signupInfo = null;
  var resetToken = null;
  var teamData = null;
  var resetUserPasswordId = null;

  function isAdmin() {
    var role = currentRole();
    return role === 'owner' || role === 'admin';
  }

  function currentRole() {
    if (!authState.enabled) return 'owner';
    return authState.role || (authState.user && authState.user.role) || 'member';
  }

  /**
   * Platform staff (PLATFORM_STAFF_EMAILS on the server) run the hosted service and see workspaces
   * and Settings. Everyone else is a client. With auth off, or an older server, everyone is staff.
   */
  function isStaff() {
    if (!authState.enabled) return true;
    return authState.platformStaff !== false;
  }

  function isViewer() {
    return authState.enabled && currentRole() === 'viewer';
  }

  var ROLE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer (view only)' };
  function roleLabel(role) {
    return ROLE_LABELS[role] || role;
  }

  // Viewers are client stakeholders: they see results, not the set-up screens they cannot change.
  var VIEWER_HIDDEN_VIEWS = { invites: true, connections: true, lists: true, knowledge: true, settings: true };
  function homeView() {
    return isViewer() ? 'stats' : 'campaigns';
  }

  /**
   * A `?view=stats` link (the weekly results email uses one) opens that page once, then the
   * parameter is dropped so a reload goes back to the normal home page. showView still applies
   * the role rules, so a link cannot open a page the person may not see.
   */
  function linkedView() {
    var params;
    try { params = new URLSearchParams(window.location.search); } catch (e) { return ''; }
    var view = params.get('view') || '';
    if (!view || !/^[a-z-]+$/.test(view) || !document.getElementById('view-' + view)) return '';
    params.delete('view');
    var rest = params.toString();
    try {
      history.replaceState(null, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
    } catch (e) { /* ignore */ }
    return view;
  }

  function isOwner() {
    return currentRole() === 'owner';
  }

  function initials(name) {
    var parts = String(name || '?').trim().split(/\s+/);
    var a = (parts[0] || '?')[0] || '?';
    var b = parts.length > 1 ? (parts[parts.length - 1][0] || '') : '';
    return (a + b).toUpperCase();
  }

  function bootstrapAuth() {
    var params = new URLSearchParams(window.location.search);
    var pathname = window.location.pathname.replace(/\/+$/, '');
    var isResetPath = pathname === '/reset-password';
    var isForgotPath = pathname === '/forgot-password';
    var isSignupPath = pathname === '/signup';
    resetToken = isResetPath ? params.get('token') : null;
    signupToken = isSignupPath ? params.get('token') : null;
    inviteToken = isResetPath || isForgotPath || isSignupPath ? null : params.get('token');
    return api('/api/auth/me')
      .then(function (d) {
        authState = d;
        if (isResetPath) {
          showAuthGate('reset');
          if (!resetToken) {
            var err = document.getElementById('authError');
            err.textContent = 'This reset link is incomplete. Request a new one.';
            err.hidden = false;
          }
          return;
        }
        if (isForgotPath) {
          showAuthGate('forgot');
          return;
        }
        if (isSignupPath) {
          if (!signupToken) {
            showAuthGate('signup');
            return;
          }
          return loadSignupInfo(signupToken)
            .then(function () { showAuthGate('signup'); })
            .catch(function (e) {
              showAuthGate('signup');
              var err = document.getElementById('authError');
              err.textContent = e.message || 'This signup link is invalid or has expired.';
              err.hidden = false;
            });
        }
        if (d.needsSetup) return showAuthGate('setup');
        if (inviteToken) {
          return loadInviteBranding(inviteToken).then(function () { showAuthGate('invite'); });
        }
        if (d.enabled && !d.authenticated) return showAuthGate('login');
        startPanel();
      })
      .catch(function () {
        // /api/auth/me unreachable → assume auth is off and open the panel.
        startPanel();
      });
  }

  function startPanel() {
    document.getElementById('authGate').hidden = true;
    var wrap = document.getElementById('accountWrap');
    wrap.hidden = !authState.user;
    if (authState.user) {
      document.getElementById('accountName').textContent = (authState.user.name || authState.user.email) + ' · ' + roleLabel(currentRole());
      document.getElementById('accountBtn').textContent = initials(authState.user.name || authState.user.email);
    }
    renderWorkspaceChrome();
    document.body.dataset.role = currentRole();
    var privileged = isAdmin() || !authState.enabled;
    $$('.rail__link[data-role="admin"]').forEach(function (b) { b.hidden = !privileged; });
    $$('[data-admin]').forEach(function (b) { b.hidden = !privileged; });
    var viewer = isViewer();
    $$('[data-viewer-hidden]').forEach(function (el) { el.hidden = viewer; });
    // Clients never see platform settings or workspace management.
    var staff = isStaff();
    $$('[data-staff-only]').forEach(function (el) { if (!staff) el.hidden = true; });
    var group = document.getElementById('railWorkspaceGroup');
    if (group) {
      group.textContent = staff ? 'Workspace' : 'Your team';
      // A client member has no Team or Settings link, so the heading would label nothing.
      if (!staff && !privileged) group.hidden = true;
    }
    document.getElementById('viewOnlyBadge').hidden = !viewer;
    var connectionSub = document.querySelector('#view-connections .page-head__sub');
    if (connectionSub && !privileged && authState.enabled) {
      connectionSub.textContent = 'An admin links Google accounts. Ask them to link one for you.';
    }
    var deliverabilityLink = document.querySelector('.rail__link[data-view="deliverability"]');
    if (deliverabilityLink && authState.workspace && authState.workspace.plan
        && authState.workspace.plan.limits && !authState.workspace.plan.limits.deliverabilityEnabled) {
      deliverabilityLink.hidden = true;
    }
    // /?demo=1 shows the sample business (for sales demos) until "Leave sample data" is pressed.
    try {
      if (new URLSearchParams(window.location.search).has('demo')) enterDemo({ boot: true });
    } catch (e) { /* old browser: no demo link */ }
    loadCatalog();
    load();
    showView(linkedView() || homeView());
    // /?walkthrough=1 (e.g. in an onboarding email) opens the narrated walkthrough, paused on the
    // first line: browsers only allow sound after the viewer presses something, so they press Play.
    try {
      var walkParams = new URLSearchParams(window.location.search);
      if (walkParams.has('walkthrough')) {
        walkParams.delete('walkthrough');
        var rest = walkParams.toString();
        history.replaceState(null, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
        setTimeout(function () { startWalkthrough({ paused: true }); }, 400);
        authState.showWelcome = false; // already watching: don't ask as well
      }
    } catch (e) { /* old browser: no deep link */ }
    if (authState.enabled && authState.authenticated && !authState.workspace) openWorkspaceCreate();
    else if (authState.showWelcome) setTimeout(offerWelcome, 700);
  }

  function workspaceInitials(name) {
    var parts = String(name || 'W').trim().split(/\s+/);
    return ((parts[0] || 'W')[0] || 'W').toUpperCase();
  }

  function applyWorkspaceBranding(workspace) {
    var branding = (workspace && workspace.branding) || {};
    // The navy top bar needs the white wordmark; the white sign-in card uses the colour one.
    var alt = workspace ? workspace.name : 'Vibesuite Connect';
    var image = document.querySelector('.brand__logo');
    if (image) {
      image.src = branding.logoUrl || '/static/logo-light.png';
      image.alt = alt;
    }
    var authLogo = document.querySelector('.auth-logo');
    if (authLogo) {
      authLogo.src = branding.logoUrl || '/static/logo.png';
      authLogo.alt = alt;
    }
    document.title = workspace ? workspace.name + ' — Vibesuite Connect' : 'Vibesuite Connect';
    var accent = String(branding.accentColor || '');
    if (/^#[0-9a-f]{6}$/i.test(accent)) {
      document.documentElement.style.setProperty('--royal', accent);
    } else {
      document.documentElement.style.removeProperty('--royal');
    }
  }

  function loadInviteBranding(token) {
    return api('/api/auth/invite-info?token=' + encodeURIComponent(token))
      .then(function (d) {
        if (d.workspace) applyWorkspaceBranding({ name: d.workspace.name, branding: d.workspace.branding });
      })
      .catch(function () { /* branding is optional */ });
  }

  /**
   * Read-only validation of a signup link. This call never consumes the token, so link scanners and
   * refreshes cannot burn the invitation before the person submits the form.
   */
  function loadSignupInfo(token) {
    return api('/api/auth/signup-info?token=' + encodeURIComponent(token))
      .then(function (d) {
        signupInfo = d;
        if (d.workspace) applyWorkspaceBranding({ name: d.workspace.name, branding: d.workspace.branding });
        return d;
      })
      .catch(function (e) {
        signupInfo = null;
        throw e;
      });
  }

  function renderWorkspaceChrome() {
    var wrap = document.getElementById('workspaceWrap');
    if (!wrap) return;
    var workspace = authState.workspace;
    var enabled = !!(authState.enabled && authState.user && workspace);
    wrap.hidden = !enabled || !isStaff();
    if (!enabled) {
      applyWorkspaceBranding(null);
      return;
    }

    document.getElementById('workspaceName').textContent = workspace.name;
    var mark = document.getElementById('workspaceMark');
    if (workspace.branding && workspace.branding.logoUrl) {
      mark.innerHTML = '<img src="' + esc(workspace.branding.logoUrl) + '" alt="" />';
    } else {
      mark.textContent = workspaceInitials(workspace.name);
    }
    applyWorkspaceBranding(workspace);

    var menu = document.getElementById('workspaceMenu');
    var list = (authState.workspaces || []).slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    menu.innerHTML =
      '<div class="menu__head">Your workspaces</div>' +
      list.map(function (w) {
        var active = workspace.id === w.id;
        return '<button class="menu__item" role="menuitem" data-workspace-id="' + esc(w.id) + '">' +
          '<span class="workspace-btn__mark" style="width:22px;height:22px;font-size:0.68rem">' +
          (w.branding && w.branding.logoUrl
            ? '<img src="' + esc(w.branding.logoUrl) + '" alt="" />'
            : esc(workspaceInitials(w.name))) +
          '</span><span>' + esc(w.name) + '</span>' +
          '<span class="workspace-role">' + esc(w.role) + '</span>' +
          (active ? '<span class="chip chip--success">current</span>' : '') +
          '</button>';
      }).join('') +
      '<button class="menu__item" role="menuitem" data-workspace-create>+ New workspace</button>' +
      (isAdmin() ? '<button class="menu__item" role="menuitem" data-workspace-settings>Workspace settings</button>' : '');
  }

  function openWorkspaceCreate() {
    var form = document.getElementById('workspaceCreateForm');
    if (form) form.reset();
    document.getElementById('workspaceCreateSave').disabled = false;
    $$('#workspaceCreate [data-close="workspaceCreate"]').forEach(function (button) {
      button.hidden = !authState.workspace;
    });
    loadWorkspaceArchivedGate();
    openModal('workspaceCreate');
  }

  function loadWorkspaceArchivedGate() {
    var gate = document.getElementById('workspaceArchivedGate');
    if (!gate) return;
    if (authState.workspace) {
      gate.hidden = true;
      return;
    }
    gate.hidden = false;
    var list = document.getElementById('workspaceArchivedList');
    list.innerHTML = '<span class="muted">Loading…</span>';
    api('/api/workspaces?includeArchived=1')
      .then(function (d) {
        var archived = (d.workspaces || []).filter(function (w) { return w.status === 'archived'; });
        list.innerHTML = archived.length
          ? archived.map(function (w) {
              return '<div class="audit-row"><span class="audit-row__action">' + esc(w.name) + '</span>' +
                '<span class="audit-row__detail">archived — restore it to enter again</span>' +
                '<span class="audit-row__when">' +
                  (w.role === 'owner'
                    ? '<button class="btn btn--ghost btn--sm" data-ws-restore="' + esc(w.id) + '">Restore</button>' +
                      '<button class="btn btn--danger btn--sm" data-ws-delete="' + esc(w.id) + '" data-ws-name="' + esc(w.name) + '">Delete</button>'
                    : 'owner only') +
                '</span></div>';
            }).join('')
          : '<span class="muted">No archived workspaces.</span>';
      })
      .catch(function (e) { list.innerHTML = '<span class="muted">' + esc(e.message) + '</span>'; });

    if (!gate.dataset.wired) {
      gate.dataset.wired = '1';
      gate.addEventListener('click', function (e) {
        var restore = e.target.closest('[data-ws-restore]');
        if (restore) {
          withBusy(restore, api('/api/workspaces/' + encodeURIComponent(restore.dataset.wsRestore) + '/restore', { method: 'POST' }))
            .then(function () { window.location.reload(); })
            .catch(function (err) { toast(err.message, 'error'); });
          return;
        }
        var del = e.target.closest('[data-ws-delete]');
        if (del) openWorkspaceDelete(del.dataset.wsDelete, del.dataset.wsName);
      });
    }
  }

  function createWorkspaceFromForm() {
    var form = document.getElementById('workspaceCreateForm');
    var fd = new FormData(form);
    var name = String(fd.get('name') || '').trim();
    if (!name) { toast('Give the workspace a name', 'error'); return; }
    var body = {
      name: name,
      branding: {
        logoUrl: String(fd.get('logoUrl') || '').trim() || undefined,
        accentColor: String(fd.get('accentColor') || '').trim() || undefined
      }
    };
    withBusy(document.getElementById('workspaceCreateSave'), api('/api/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }))
      .then(function () {
        toast('Workspace created — switching to it', 'success');
        window.location.reload();
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function switchWorkspace(id) {
    if (!id || (authState.workspace && authState.workspace.id === id)) {
      closeAllMenus();
      return;
    }
    api('/api/workspaces/' + encodeURIComponent(id) + '/switch', { method: 'POST' })
      .then(function () { window.location.reload(); })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function showAuthGate(mode) {
    authMode = mode;
    document.getElementById('authGate').hidden = false;
    document.getElementById('authError').hidden = true;
    var message = document.getElementById('authMessage');
    if (message) {
      message.hidden = true;
      message.textContent = '';
    }
    var form = document.getElementById('authForm');
    form.reset();
    form.hidden = false;

    var reset = mode === 'reset';
    var forgot = mode === 'forgot';
    var signup = mode === 'signup';
    var needsName = mode === 'setup' || mode === 'invite' || signup;
    var needsEmail = mode !== 'invite' && !reset;
    var needsPassword = !forgot;
    var needsConfirm = mode === 'setup' || mode === 'invite' || reset || signup;

    document.getElementById('authNameWrap').hidden = !needsName;
    document.getElementById('authEmailWrap').hidden = !needsEmail;
    document.getElementById('authPasswordWrap').hidden = !needsPassword;
    document.getElementById('authConfirmWrap').hidden = !needsConfirm;
    document.getElementById('authForgotLink').hidden = mode !== 'login';
    document.getElementById('authBackLink').hidden = mode !== 'forgot' && mode !== 'reset' && !signup;

    var emailInput = form.querySelector('[name="email"]');
    var nameInput = form.querySelector('[name="name"]');
    var confirmInput = form.querySelector('[name="confirmPassword"]');
    emailInput.readOnly = signup;
    if (signup) {
      emailInput.value = signupInfo ? signupInfo.email : '';
      emailInput.setAttribute('aria-readonly', 'true');
      if (nameInput) nameInput.value = (signupInfo && signupInfo.name) || '';
    } else {
      emailInput.removeAttribute('aria-readonly');
    }

    var emailHint = document.getElementById('authEmailHint');
    emailHint.hidden = !signup;
    emailHint.textContent = signup ? 'This address is fixed by your signup link.' : '';

    var passwordHint = document.getElementById('authPasswordHint');
    passwordHint.hidden = !signup;
    passwordHint.textContent = signup
      ? 'At least 12 characters. It cannot be your name or email.'
      : '';

    var toggle = document.getElementById('authTogglePassword');
    toggle.hidden = !signup;
    toggle.textContent = 'Show passwords';

    var titles = {
      login: 'Sign in',
      setup: 'Create your owner account',
      invite: 'Accept your invite',
      signup: 'Create your account',
      forgot: 'Reset your password',
      reset: 'Set a new password'
    };
    var signupExpiry = signupInfo && signupInfo.expiresAt
      ? fullDate(signupInfo.expiresAt)
      : '';
    var subs = {
      login: 'Welcome back.',
      setup: 'First-run setup — this disappears once an account exists.',
      invite: 'Set a password to join the team.',
      signup: signupInfo && signupInfo.workspace
        ? 'Set a password to finish creating your ' + signupInfo.workspace.name +
          ' account. This link works once' + (signupExpiry ? ' and expires ' + signupExpiry : '') + '.'
        : 'This signup link is invalid or has expired.',
      forgot: 'Enter your account email and we will send a reset link if email delivery is configured.',
      reset: 'Choose a new password. This link works once.'
    };
    document.getElementById('authTitle').textContent = titles[mode];
    document.getElementById('authSub').textContent = subs[mode];
    document.getElementById('authSubmit').textContent =
      mode === 'login' ? 'Sign in' :
      mode === 'setup' ? 'Create account' :
      mode === 'invite' ? 'Join team' :
      mode === 'signup' ? 'Create account' :
      mode === 'forgot' ? 'Send reset link' : 'Set new password';

    var password = form.querySelector('[name="password"]');
    password.setAttribute('autocomplete', mode === 'login' ? 'current-password' : 'new-password');
    password.setAttribute('placeholder', mode === 'login' ? '' : 'At least 12 characters');
    password.type = 'password';
    if (confirmInput) confirmInput.type = 'password';

    var invalidSignup = signup && !signupInfo;
    if (invalidSignup) {
      form.hidden = true;
      document.getElementById('authSubmit').hidden = true;
      toggle.hidden = true;
      var err = document.getElementById('authError');
      err.textContent = signupToken
        ? 'This signup link is invalid or has expired.'
        : 'This signup link is incomplete. Ask for a new one.';
      err.hidden = false;
    } else {
      document.getElementById('authSubmit').hidden = false;
    }
  }

  function submitAuth() {
    var fd = new FormData(document.getElementById('authForm'));
    var errEl = document.getElementById('authError');
    var messageEl = document.getElementById('authMessage');
    errEl.hidden = true;
    if (messageEl) {
      messageEl.hidden = true;
      messageEl.textContent = '';
    }

    var email = String(fd.get('email') || '').trim();
    var name = String(fd.get('name') || '').trim();
    var password = String(fd.get('password') || '');
    var confirmPassword = String(fd.get('confirmPassword') || '');

    if (authMode === 'forgot') {
      if (!email) {
        errEl.textContent = 'Enter your account email.';
        errEl.hidden = false;
        return;
      }
      withBusy(document.getElementById('authSubmit'), api('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email })
      }))
        .then(function () {
          if (messageEl) {
            messageEl.textContent = 'If an account exists and email delivery is configured, a reset link has been sent. If nothing arrives, ask an owner/admin to generate one from Team.';
            messageEl.hidden = false;
          }
        })
        .catch(function (e) {
          errEl.textContent = e.message;
          errEl.hidden = false;
        });
      return;
    }

    if (authMode === 'reset') {
      if (!resetToken) {
        errEl.textContent = 'This reset link is incomplete. Request a new one.';
        errEl.hidden = false;
        return;
      }
      if (password.length < 12) {
        errEl.textContent = 'Password must be at least 12 characters.';
        errEl.hidden = false;
        return;
      }
      if (password !== confirmPassword) {
        errEl.textContent = 'The two passwords do not match.';
        errEl.hidden = false;
        return;
      }
      withBusy(document.getElementById('authSubmit'), api('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetToken, newPassword: password })
      }))
        .then(function () {
          history.replaceState(null, '', '/');
          resetToken = null;
          toast('Password updated — please sign in', 'success');
          showAuthGate('login');
        })
        .catch(function (e) {
          errEl.textContent = e.message;
          errEl.hidden = false;
        });
      return;
    }

    if (authMode === 'signup') {
      if (!signupToken || !signupInfo) {
        errEl.textContent = 'This signup link is invalid or has expired.';
        errEl.hidden = false;
        return;
      }
      if (!name) {
        errEl.textContent = 'Enter your name.';
        errEl.hidden = false;
        return;
      }
      if (password.length < 12) {
        errEl.textContent = 'Password must be at least 12 characters.';
        errEl.hidden = false;
        return;
      }
      if (password !== confirmPassword) {
        errEl.textContent = 'The two passwords do not match.';
        errEl.hidden = false;
        return;
      }
      withBusy(document.getElementById('authSubmit'), api('/api/auth/accept-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: signupToken,
          name: name,
          password: password,
          confirmPassword: confirmPassword
        })
      }))
        .then(function (r) {
          authState = {
            enabled: !!authState.enabled,
            authenticated: true,
            user: r.user,
            role: r.role,
            workspace: r.workspace || null,
            workspaces: r.workspaces || [],
            platformStaff: !!r.platformStaff,
            showWelcome: !!r.showWelcome,
            needsSetup: false
          };
          history.replaceState(null, '', '/');
          signupToken = null;
          signupInfo = null;
          toast('Welcome, ' + (r.user.name || r.user.email), 'success');
          startPanel();
        })
        .catch(function (e) {
          errEl.textContent = e.message;
          errEl.hidden = false;
        });
      return;
    }

    if ((authMode === 'setup' || authMode === 'invite') && password !== confirmPassword) {
      errEl.textContent = 'The two passwords do not match.';
      errEl.hidden = false;
      return;
    }
    if ((authMode === 'setup' || authMode === 'invite') && password.length < 12) {
      errEl.textContent = 'Password must be at least 12 characters.';
      errEl.hidden = false;
      return;
    }

    var path = authMode === 'login'
      ? '/api/auth/login'
      : authMode === 'setup'
        ? '/api/auth/setup'
        : '/api/auth/accept-invite';
    var body = authMode === 'login'
      ? { email: email, password: password }
      : authMode === 'setup'
        ? { email: email, name: name, password: password }
        : { token: inviteToken, name: name, password: password };

    withBusy(document.getElementById('authSubmit'), api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
      .then(function (r) {
        authState = {
          enabled: true,
          authenticated: true,
          user: r.user,
          role: r.role,
          workspace: r.workspace || null,
          workspaces: r.workspaces || [],
          platformStaff: !!r.platformStaff,
          showWelcome: !!r.showWelcome,
          needsSetup: false
        };
        if (inviteToken) {
          history.replaceState(null, '', '/');
          inviteToken = null;
        }
        toast('Welcome, ' + (r.user.name || r.user.email), 'success');
        startPanel();
      })
      .catch(function (e) {
        errEl.textContent = e.message;
        errEl.hidden = false;
      });
  }

  function roleChip(role) {
    var tone = role === 'owner' ? 'chip--warning' : role === 'admin' ? 'chip--success' : 'chip--neutral';
    return '<span class="chip ' + tone + '">' + esc(role) + '</span>';
  }

  function loadTeam() {
    document.getElementById('teamMembers').innerHTML = skeletonCards(3);
    return api('/api/team')
      .then(function (d) {
        teamData = d;
        renderTeamMembers(d.users || []);
        renderTeamInvites(d.invites || []);
        renderTeamAudit(d.audit || []);
        document.getElementById('teamWebhookUrl').value = (d.settings && d.settings.inviteWebhookUrl) || '';
        if (isStaff()) loadSystemEmail();
        loadDigest();
      })
      .catch(function (e) {
        document.getElementById('teamMembers').innerHTML = '<div class="card"><p class="muted">' + esc(e.message) + '</p></div>';
      });
  }

  /* ---- System email (Vibesuite) ----
   * Platform email only: team invites and account notices. Calendar invitations are untouched. */

  var systemEmailDefaults = { subject: '', body: '' };

  function loadSystemEmail() {
    return api('/api/team/system-email')
      .then(function (d) {
        systemEmailDefaults = d.defaults || systemEmailDefaults;

        document.getElementById('sysEmailLocation').value = d.locationId || '';
        document.getElementById('sysEmailFrom').value = d.fromEmail || '';
        document.getElementById('sysEmailFromName').value = d.fromName || '';
        document.getElementById('sysEmailSubject').value = (d.template && d.template.subject) || systemEmailDefaults.subject;
        document.getElementById('sysEmailBody').value = (d.template && d.template.body) || systemEmailDefaults.body;

        var token = document.getElementById('sysEmailToken');
        token.value = '';
        token.placeholder = d.apiTokenMasked
          ? 'Saved (' + d.apiTokenMasked + ') — leave blank to keep'
          : 'Paste the private integration token';

        renderSystemEmailChips(d.placeholders || []);
        setSystemEmailStatus(d);
      })
      .catch(function (e) {
        setSystemEmailStatus({ configured: false });
        toast(e.message, 'error');
      });
  }

  function setSystemEmailStatus(d) {
    var el = document.getElementById('sysEmailStatus');
    if (!el) return;
    el.textContent = d.configured
      ? 'Sending as ' + (d.fromName ? d.fromName + ' <' + d.fromEmail + '>' : d.fromEmail) + '.'
      : 'Not connected — invites fall back to the webhook below, or only produce a copyable link.';
  }

  function renderSystemEmailChips(placeholders) {
    var el = document.getElementById('sysEmailChips');
    if (!el) return;
    el.innerHTML = '<span class="muted" style="font-size:0.8rem">Insert: </span>' +
      placeholders.map(function (p) {
        return '<button type="button" class="btn btn--ghost btn--sm" data-chip="' + esc(p) + '">{{' + esc(p) + '}}</button>';
      }).join(' ');
    $$('#sysEmailChips [data-chip]').forEach(function (btn) {
      btn.addEventListener('click', function () { insertSystemEmailChip(btn.dataset.chip); });
    });
  }

  /** Drop the placeholder at the cursor, so nobody has to type braces from memory. */
  function insertSystemEmailChip(name) {
    var ta = document.getElementById('sysEmailBody');
    var token = '{{' + name + '}}';
    var start = ta.selectionStart || 0;
    var end = ta.selectionEnd || 0;
    ta.value = ta.value.slice(0, start) + token + ta.value.slice(end);
    ta.selectionStart = ta.selectionEnd = start + token.length;
    ta.focus();
  }

  function saveSystemEmail() {
    var body = {
      apiToken: document.getElementById('sysEmailToken').value,
      locationId: document.getElementById('sysEmailLocation').value.trim(),
      fromEmail: document.getElementById('sysEmailFrom').value.trim(),
      fromName: document.getElementById('sysEmailFromName').value.trim(),
      subjectTemplate: document.getElementById('sysEmailSubject').value,
      bodyTemplate: document.getElementById('sysEmailBody').value
    };
    api('/api/team/system-email', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (d) {
        toast('System email saved', 'success');
        var token = document.getElementById('sysEmailToken');
        token.value = '';
        if (d.apiTokenMasked) token.placeholder = 'Saved (' + d.apiTokenMasked + ') — leave blank to keep';
        setSystemEmailStatus(d);
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function testSystemEmail(btn) {
    withBusy(btn, api('/api/team/system-email/test', { method: 'POST' }))
      .then(function (r) {
        if (r.ok) {
          toast('Test email sent to ' + r.to + ' via ' + (r.via === 'ghl' ? 'Vibesuite' : 'the fallback webhook'), 'success');
        } else {
          toast('Test failed: ' + (r.detail || 'unknown error'), 'error');
        }
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function previewSystemEmail() {
    api('/api/team/system-email/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subjectTemplate: document.getElementById('sysEmailSubject').value,
        bodyTemplate: document.getElementById('sysEmailBody').value
      })
    })
      .then(function (d) {
        var el = document.getElementById('sysEmailResult');
        el.hidden = false;
        el.className = 'invite-result invite-result--success';
        el.innerHTML = '<div class="muted" style="font-size:0.8rem;margin-bottom:0.5rem">Subject: ' + esc(d.subject) + '</div>' + d.html;
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function resetSystemEmailTemplate() {
    document.getElementById('sysEmailSubject').value = systemEmailDefaults.subject || '';
    document.getElementById('sysEmailBody').value = systemEmailDefaults.body || '';
    document.getElementById('sysEmailResult').hidden = true;
    toast('Template reset — press Save to keep it', 'success');
  }

  function renderTeamMembers(users) {
    var el = document.getElementById('teamMembers');
    el.innerHTML = '';
    users.forEach(function (u) {
      var me = authState.user && authState.user.id === u.id;
      var myRole = currentRole();
      var manageable = !me && (myRole === 'owner' || (myRole === 'admin' && (u.role === 'member' || u.role === 'viewer')));
      var roleOptions = myRole === 'owner' ? ['viewer', 'member', 'admin', 'owner'] : ['viewer', 'member'];
      var box = document.createElement('div');
      box.className = 'conn';
      box.innerHTML =
        '<div class="conn__main">' +
          '<div class="conn__head"><span class="conn__name">' + esc(u.name) + (me ? ' <span class="muted" style="font-size:0.8rem">(you)</span>' : '') + '</span>' +
            roleChip(u.role) + (u.status === 'disabled' ? '<span class="chip chip--danger">disabled</span>' : '') + '</div>' +
          '<div class="conn__meta"><span>' + esc(u.email) + '</span>' +
            badge('Last login: ' + (u.lastLoginAt ? prettyDate(u.lastLoginAt) : 'never')) + '</div>' +
        '</div>' +
        '<div class="conn__actions">' +
          (manageable
            ? '<select data-role-for="' + esc(u.id) + '" aria-label="Role">' +
                roleOptions.map(function (r) {
                  return '<option value="' + r + '"' + (r === u.role ? ' selected' : '') + '>' + esc(roleLabel(r)) + '</option>';
                }).join('') +
              '</select>' +
              '<button class="btn btn--outline btn--sm" data-action="resetUserPassword" data-id="' + esc(u.id) + '">Reset password</button>' +
              '<button class="btn btn--ghost btn--sm" data-action="revokeUserSessions" data-id="' + esc(u.id) + '">Sign out everywhere</button>' +
              '<button class="btn btn--ghost btn--sm" data-action="toggleUser" data-id="' + esc(u.id) + '" data-status="' +
                (u.status === 'disabled' ? 'active' : 'disabled') + '">' + (u.status === 'disabled' ? 'Enable' : 'Disable') + '</button>' +
              '<button class="btn btn--danger btn--sm" data-action="removeUser" data-id="' + esc(u.id) + '">Remove</button>'
            : '<span class="muted" style="font-size:0.8rem">' +
                (me ? 'Use the account menu to change your password.' : 'A higher role is required to manage this account.') +
              '</span>') +
        '</div>';
      el.appendChild(box);
    });
  }

  function openUserPasswordReset(id) {
    var user = (teamData && teamData.users || []).filter(function (u) { return u.id === id; })[0];
    if (!user) return;
    resetUserPasswordId = id;
    document.getElementById('resetUserPasswordIntro').textContent =
      'Generate a one-time password reset link for ' + user.email + '.';
    var result = document.getElementById('resetUserPasswordResult');
    result.hidden = true;
    result.innerHTML = '';
    openModal('resetUserPassword');
  }

  function submitUserPasswordReset(sendEmail, btn) {
    if (!resetUserPasswordId) return;
    var result = document.getElementById('resetUserPasswordResult');
    withBusy(btn, api('/api/team/users/' + resetUserPasswordId + '/password-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sendEmail: sendEmail })
    }))
      .then(function (r) {
        result.hidden = false;
        var delivery = r.delivery;
        var tone = delivery && !delivery.ok ? 'warning' : 'success';
        result.className = 'invite-result invite-result--' + tone;
        var deliveryText = sendEmail
          ? delivery
            ? delivery.ok
              ? 'Email sent via ' + (delivery.via === 'ghl' ? 'Vibesuite' : delivery.via) + '.'
              : 'Email could not be sent: ' + (delivery.detail || 'unknown error') + '. Copy the link below instead.'
            : 'Email delivery was not attempted.'
          : 'Link generated. No email was sent.';
        result.innerHTML =
          '<div>' + esc(deliveryText) + '</div>' +
          '<div class="invite-link"><input readonly value="' + esc(r.resetUrl) + '" aria-label="Password reset link" />' +
            '<button type="button" class="btn btn--ghost btn--sm" data-copy-reset>Copy link</button></div>' +
          '<div class="muted">Expires ' + esc(prettyDate(r.expiresAt)) + '.</div>';
      })
      .catch(function (e) {
        result.hidden = false;
        result.className = 'invite-result invite-result--error';
        result.textContent = e.message;
      });
  }

  document.getElementById('resetUserGenerate').addEventListener('click', function () {
    submitUserPasswordReset(false, this);
  });
  document.getElementById('resetUserSend').addEventListener('click', function () {
    submitUserPasswordReset(true, this);
  });
  document.getElementById('resetUserPasswordResult').addEventListener('click', function (e) {
    var copy = e.target.closest('[data-copy-reset]');
    if (!copy) return;
    var input = copy.parentElement.querySelector('input');
    if (input) copyText(input.value);
  });

  function renderTeamInvites(invites) {
    var el = document.getElementById('teamInvites');
    if (!invites.length) {
      el.innerHTML = '<p class="muted">No pending invites.</p>';
      return;
    }
    el.innerHTML = '';
    invites.forEach(function (i) {
      var box = document.createElement('div');
      box.className = 'conn';
      box.innerHTML =
        '<div class="conn__main">' +
          '<div class="conn__head"><span class="conn__name">' + esc(i.email) + '</span>' + roleChip(i.role) + '</div>' +
          '<div class="conn__meta"><span>Invited by ' + esc(i.invitedBy) + '</span>' +
            badge('Expires ' + FormatDate.formatDate(i.expiresAt)) + '</div>' +
          // The link is only known right after it is made. Later there is nothing to show, so say
          // how to get a new one instead of leaving an empty box with a Copy button.
          (i.inviteUrl
            ? '<div class="invite-link"><input readonly value="' + esc(i.inviteUrl) + '" aria-label="Invite link" />' +
                '<button class="btn btn--ghost btn--sm" data-action="copyInvite" data-url="' + esc(i.inviteUrl) + '">Copy</button></div>'
            : '<p class="invite-link__none">The link was shown when this invitation was made. Press Resend to email a new one.</p>') +
        '</div>' +
        '<div class="conn__actions">' +
          '<button class="btn btn--ghost btn--sm" data-action="resendInvite" data-id="' + esc(i.id) + '">Resend</button>' +
          '<button class="btn btn--danger btn--sm" data-action="revokeInvite" data-id="' + esc(i.id) + '">Revoke</button>' +
        '</div>';
      el.appendChild(box);
    });
  }

  function renderTeamAudit(events) {
    var el = document.getElementById('teamAudit');
    if (!events.length) {
      el.innerHTML = '<p class="muted">No activity yet.</p>';
      return;
    }
    el.innerHTML = '<table class="map" aria-label="Activity"><thead><tr><th>When</th><th>What</th><th>Who</th><th>Detail</th></tr></thead><tbody>' +
      events.map(function (e) {
        return '<tr><td title="' + esc(fullDate(e.at)) + '">' + relativeTime(e.at) + '</td>' +
          '<td>' + esc(e.action) + '</td><td>' + esc(e.actor || '—') + '</td><td>' + esc(e.detail || '—') + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function copyText(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(function () { toast('Link copied', 'success'); })
        .catch(function () { toast('Copy failed — select and copy manually', 'error'); });
    } else {
      toast('Copy not supported — select and copy manually', 'error');
    }
  }

  function openInviteMember() {
    var form = document.getElementById('inviteMemberForm');
    form.reset();
    var owner = isOwner();
    var role = form.querySelector('[name="role"]');
    Array.prototype.forEach.call(role.options, function (option) {
      if (option.value === 'admin' || option.value === 'owner') {
        option.hidden = !owner;
        option.disabled = !owner;
      }
    });
    if (!owner) role.value = 'member';
    var r = document.getElementById('inviteMemberResult');
    r.hidden = true;
    r.innerHTML = '';
    openModal('inviteMember');
  }

  function submitInvite() {
    var fd = new FormData(document.getElementById('inviteMemberForm'));
    var body = { email: fd.get('email'), name: fd.get('name') || undefined, role: fd.get('role') };
    if (!body.email) { toast('Email is required', 'error'); return; }

    withBusy(document.getElementById('inviteMemberSave'), api('/api/team/invites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
      .then(function (r) {
        if (r.addedExisting) {
          var added = document.getElementById('inviteMemberResult');
          added.hidden = false;
          added.className = 'invite-result invite-result--success';
          added.innerHTML = '<div><strong>' + esc(r.invite.email) + '</strong> was already a panel user and has been added to your team as ' + esc(r.invite.role) + '.</div>';
          toast('Added to your team', 'success');
          loadTeam();
          return;
        }
        var ok = r.webhook && r.webhook.ok;
        var note = ok ? 'Webhook sent.' : 'Webhook: ' + ((r.webhook && r.webhook.detail) || 'not configured');
        var box = document.getElementById('inviteMemberResult');
        box.hidden = false;
        box.className = 'invite-result ' + (ok ? 'invite-result--success' : 'invite-result--error');
        box.innerHTML = '<div>Invite created for <strong>' + esc(r.invite.email) + '</strong> (' + esc(r.invite.role) + '). ' + esc(note) + '</div>' +
          '<div class="invite-link"><input readonly value="' + esc(r.inviteUrl) + '" aria-label="Invite link" />' +
          '<button class="btn btn--ghost btn--sm" data-action="copyInvite" data-url="' + esc(r.inviteUrl) + '">Copy</button></div>';
        toast('Invite created', 'success');
        loadTeam();
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  document.getElementById('newMemberBtn').addEventListener('click', openInviteMember);
  document.getElementById('inviteMemberSave').addEventListener('click', submitInvite);

  document.getElementById('inviteMemberResult').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action="copyInvite"]');
    if (btn) copyText(btn.dataset.url);
  });

  document.getElementById('teamMembers').addEventListener('change', function (e) {
    var sel = e.target.closest('[data-role-for]');
    if (!sel) return;
    api('/api/team/users/' + sel.dataset.roleFor, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: sel.value }) })
      .then(function () { toast('Role updated', 'success'); loadTeam(); })
      .catch(function (err) { toast(err.message, 'error'); loadTeam(); });
  });

  document.getElementById('teamMembers').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var id = btn.dataset.id;
    if (btn.dataset.action === 'resetUserPassword') {
      openUserPasswordReset(id);
    } else if (btn.dataset.action === 'revokeUserSessions') {
      confirmDialog('Sign this user out everywhere?', 'Every active session for this account will end. They can sign in again with their current password.', 'Sign out everywhere')
        .then(function (ok) {
          if (!ok) return;
          api('/api/team/users/' + id + '/sessions/revoke', { method: 'POST' })
            .then(function () { toast('Sessions revoked', 'success'); })
            .catch(function (err) { toast(err.message, 'error'); });
        });
    } else if (btn.dataset.action === 'toggleUser') {
      api('/api/team/users/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: btn.dataset.status }) })
        .then(function () { toast('Updated', 'success'); loadTeam(); })
        .catch(function (err) { toast(err.message, 'error'); });
    } else if (btn.dataset.action === 'removeUser') {
      confirmDialog('Remove member?', 'They lose access immediately.', 'Remove').then(function (ok) {
        if (!ok) return;
        api('/api/team/users/' + id, { method: 'DELETE' })
          .then(function () { toast('Member removed', 'success'); loadTeam(); })
          .catch(function (err) { toast(err.message, 'error'); });
      });
    }
  });

  document.getElementById('teamInvites').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'copyInvite') { copyText(btn.dataset.url); return; }
    if (btn.dataset.action === 'resendInvite') {
      withBusy(btn, api('/api/team/invites/' + btn.dataset.id + '/resend', { method: 'POST' }))
        .then(function (r) {
          toast(r.webhook && r.webhook.ok ? 'Invite re-sent' : 'Link ready (webhook: ' + ((r.webhook && r.webhook.detail) || 'not configured') + ')', 'success');
          loadTeam();
        })
        .catch(function (err) { toast(err.message, 'error'); });
    } else if (btn.dataset.action === 'revokeInvite') {
      confirmDialog('Revoke invite?', 'The invite link will stop working.', 'Revoke').then(function (ok) {
        if (!ok) return;
        api('/api/team/invites/' + btn.dataset.id, { method: 'DELETE' })
          .then(function () { toast('Invite revoked', 'success'); loadTeam(); })
          .catch(function (err) { toast(err.message, 'error'); });
      });
    }
  });

  document.getElementById('teamWebhookSave').addEventListener('click', function () {
    var url = document.getElementById('teamWebhookUrl').value.trim();
    withBusy(this, api('/api/team/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ inviteWebhookUrl: url }) }))
      .then(function () { toast('Invite delivery saved', 'success'); })
      .catch(function (e) { toast(e.message, 'error'); });
  });

  document.getElementById('teamWebhookTest').addEventListener('click', function () {
    withBusy(this, api('/api/team/settings/test', { method: 'POST' }))
      .then(function (r) {
        document.getElementById('teamWebhookStatus').textContent = r.ok ? 'Test delivered.' : 'Test failed — ' + (r.detail || 'unknown');
        toast(r.ok ? 'Webhook test OK' : 'Webhook test failed', r.ok ? 'success' : 'error');
      })
      .catch(function (e) { toast(e.message, 'error'); });
  });

  /* ---- Weekly results email ---- */

  (function initDigestControls() {
    var hour = document.getElementById('digestHour');
    for (var h = 0; h < 24; h++) {
      var label = (h % 12 === 0 ? 12 : h % 12) + ':00 ' + (h < 12 ? 'AM' : 'PM');
      hour.insertAdjacentHTML('beforeend', '<option value="' + h + '">' + label + '</option>');
    }
    var zones = [];
    try { zones = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : []; } catch (e) { zones = []; }
    document.getElementById('digestTzList').innerHTML = zones.map(function (z) {
      return '<option value="' + esc(z) + '"></option>';
    }).join('');
  })();

  function renderDigestRecipients(list) {
    var el = document.getElementById('digestRecipients');
    if (!list || !list.length) {
      el.textContent = 'Nobody would get it yet: invite a client as View only, or tick "Also send it to owners and admins".';
      return;
    }
    el.textContent = 'Goes to ' + list.length + (list.length === 1 ? ' person: ' : ' people: ') +
      list.slice(0, 5).join(', ') + (list.length > 5 ? ' and ' + (list.length - 5) + ' more' : '') + '.';
  }

  function loadDigest() {
    return api('/api/team/digest')
      .then(function (d) {
        var s = d.settings || {};
        document.getElementById('digestEnabled').checked = !!s.enabled;
        document.getElementById('digestWeekday').value = String(s.weekday === undefined ? 1 : s.weekday);
        document.getElementById('digestHour').value = String(s.hour === undefined ? 9 : s.hour);
        var tz = s.timeZone;
        if (!tz || (tz === 'UTC' && !s.enabled)) {
          tz = FormatDate.currentZone();
        }
        document.getElementById('digestTz').value = tz;
        document.getElementById('digestIncludeAdmins').checked = !!s.includeAdmins;
        renderDigestRecipients(d.recipients);
      })
      .catch(function (e) { document.getElementById('digestRecipients').textContent = e.message; });
  }

  document.getElementById('digestSave').addEventListener('click', function () {
    var body = {
      enabled: document.getElementById('digestEnabled').checked,
      weekday: Number(document.getElementById('digestWeekday').value),
      hour: Number(document.getElementById('digestHour').value),
      timeZone: document.getElementById('digestTz').value.trim() || 'UTC',
      includeAdmins: document.getElementById('digestIncludeAdmins').checked
    };
    withBusy(this, api('/api/team/digest', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
      .then(function (r) {
        renderDigestRecipients(r.recipients);
        toast(body.enabled ? 'Weekly results email is on' : 'Weekly results email is off', 'success');
      })
      .catch(function (e) {
        if (e.details) showServerFieldErrors(e, { weekday: 'digestWeekday', hour: 'digestHour', timeZone: 'digestTz' }, document.getElementById('digestCard'));
        else toast(e.message, 'error');
      });
  });

  document.getElementById('digestTest').addEventListener('click', function () {
    withBusy(this, api('/api/team/digest/test', { method: 'POST' }))
      .then(function (r) {
        toast(r.ok ? 'Sent to ' + r.to : 'Could not send: ' + (r.detail || 'check the system email settings above'), r.ok ? 'success' : 'error');
      })
      .catch(function (e) { toast(e.message, 'error'); });
  });

  document.getElementById('sysEmailSave').addEventListener('click', saveSystemEmail);
  document.getElementById('sysEmailReset').addEventListener('click', resetSystemEmailTemplate);
  document.getElementById('sysEmailPreview').addEventListener('click', previewSystemEmail);
  document.getElementById('sysEmailTest').addEventListener('click', function () { testSystemEmail(this); });

  document.getElementById('workspaceBtn').addEventListener('click', function (e) {
    e.stopPropagation();
    toggleMenu(this);
  });

  document.getElementById('workspaceMenu').addEventListener('click', function (e) {
    var target = e.target.closest('[data-workspace-id],[data-workspace-create],[data-workspace-settings]');
    if (!target) return;
    if (target.dataset.workspaceId) {
      switchWorkspace(target.dataset.workspaceId);
      return;
    }
    closeAllMenus();
    if (target.hasAttribute('data-workspace-create')) {
      openWorkspaceCreate();
    } else if (target.hasAttribute('data-workspace-settings')) {
      showView('settings');
      var card = document.getElementById('workspaceSettingsCard');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  document.getElementById('workspaceCreateSave').addEventListener('click', createWorkspaceFromForm);
  wireWorkspaceDelete();

  document.getElementById('accountBtn').addEventListener('click', function (e) {
    e.stopPropagation();
    toggleMenu(this);
  });

  // The ? button had no handler, so its menu (tour, walkthrough, How it works) never opened.
  document.querySelector('#helpWrap [data-menu-btn]').addEventListener('click', function (e) {
    e.stopPropagation();
    toggleMenu(this);
  });

  document.querySelector('#accountWrap .menu').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    closeAllMenus();
    if (btn.dataset.action === 'logout') {
      api('/api/auth/logout', { method: 'POST' })
        .then(function () {
          authState = { enabled: true, authenticated: false, user: null };
          showAuthGate('login');
        })
        .catch(function (err) { toast(err.message, 'error'); });
    } else if (btn.dataset.action === 'changePassword') {
      document.getElementById('changePasswordForm').reset();
      openModal('changePassword');
    }
  });

  document.getElementById('changePasswordSave').addEventListener('click', function () {
    var fd = new FormData(document.getElementById('changePasswordForm'));
    var newPassword = String(fd.get('newPassword') || '');
    var confirmPassword = String(fd.get('confirmPassword') || '');
    if (newPassword.length < 12) {
      toast('Password must be at least 12 characters', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast('The two passwords do not match', 'error');
      return;
    }
    var body = { currentPassword: fd.get('currentPassword'), newPassword: newPassword };
    withBusy(this, api('/api/auth/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
      .then(function () {
        closeModal('changePassword');
        toast('Password updated — please sign in again', 'success');
        authState = { enabled: true, authenticated: false, user: null };
        showAuthGate('login');
      })
      .catch(function (e) { toast(e.message, 'error'); });
  });

  document.getElementById('authSubmit').addEventListener('click', submitAuth);
  document.getElementById('authForm').addEventListener('submit', function (e) {
    e.preventDefault();
    submitAuth();
  });
  document.getElementById('authForgotLink').addEventListener('click', function () { showAuthGate('forgot'); });
  document.getElementById('authTogglePassword').addEventListener('click', function () {
    var form = document.getElementById('authForm');
    var fields = ['password', 'confirmPassword']
      .map(function (name) { return form.querySelector('[name="' + name + '"]'); })
      .filter(Boolean);
    if (!fields.length) return;
    var show = fields[0].type === 'password';
    fields.forEach(function (field) { field.type = show ? 'text' : 'password'; });
    this.textContent = show ? 'Hide passwords' : 'Show passwords';
  });
  document.getElementById('authBackLink').addEventListener('click', function () {
    history.replaceState(null, '', '/');
    signupToken = null;
    signupInfo = null;
    showAuthGate('login');
  });

  /* ---- Senders ---- */
  var senderData = [];

  function daysCheckboxes(selected) {
    var days = [['0', 'S'], ['1', 'M'], ['2', 'T'], ['3', 'W'], ['4', 'T'], ['5', 'F'], ['6', 'S']];
    return days
      .map(function (d) {
        return '<label class="daychk"><input type="checkbox" data-day="' + d[0] + '"' +
          (selected.indexOf(Number(d[0])) !== -1 ? ' checked' : '') + ' /><span>' + d[1] + '</span></label>';
      })
      .join('');
  }

  function loadSenders() {
    document.getElementById('sendersList').innerHTML = skeletonCards(2);
    return Promise.all([
      api('/api/senders'),
      api('/api/deliverability').catch(function () { return null; })
    ])
      .then(function (results) {
        senderData = results[0].senders || [];
        if (results[1]) deliverabilityData = results[1];
        renderSenders(senderData);
      })
      .catch(function (e) {
        document.getElementById('sendersList').innerHTML = '<div class="card"><p class="muted">' + esc(e.message) + '</p></div>';
      });
  }

  function renderSenders(senders) {
    var el = document.getElementById('sendersList');
    el.innerHTML = '';
    if (!senders.length) {
      el.innerHTML = '<div class="empty"><div class="empty__icon">' + icon('send') + '</div><h2 class="empty__title">No sending accounts yet</h2><p class="empty__text">Link a Google account and it will show up here so you can set its limits.</p></div>';
      return;
    }

    senders.forEach(function (s) {
      var p = s.profile;
      var t = s.today;

      var chips = p.enabled ? '<span class="chip chip--success">sending</span>' : '<span class="chip chip--neutral">paused</span>';
      if (t.cooling) chips += '<span class="chip chip--danger">resting</span>';
      if (p.enabled && !t.inWindow) chips += '<span class="chip chip--warning">outside sending hours</span>';
      if (p.mode === 'ramp' && t.rampDayIndex) chips += '<span class="chip chip--neutral">warm-up day ' + t.rampDayIndex + '</span>';

      var pct = t.capToday > 0 ? Math.min(100, Math.round((t.sentToday / t.capToday) * 100)) : 0;

      var domainInfo = senderDomainInfo(s.connectionId);
      var domainMeta = domainInfo
        ? (DELIVERY_STATUS[domainInfo.status] || { label: domainInfo.status, tone: 'neutral' })
        : null;
      var domainChip = domainInfo
        ? '<button type="button" class="chip chip--' + domainMeta.tone + ' domain-link" data-action="openDeliverability" data-domain="' +
            esc(domainInfo.domain) + '">' + esc(domainInfo.domain) + ' · ' + esc(domainMeta.label) + '</button>'
        : '<button type="button" class="chip chip--neutral domain-link" data-action="openDeliverability">Domain health</button>';

      var box = document.createElement('div');
      box.className = 'conn sender';
      box.innerHTML =
        '<div class="conn__main">' +
          '<div class="conn__head"><span class="conn__name">' + esc(s.name) + '</span>' + chips + '</div>' +
          '<div class="conn__meta"><span class="conn__cal">' + icon('send') + esc(s.calendarId) + '</span>' + domainChip + '</div>' +
          '<div class="gauge"><div class="gauge__bar"><span style="width:' + pct + '%"></span></div>' +
            '<div class="gauge__label">Sent today <strong>' + t.sentToday + '</strong> of ' + t.capToday +
              ' · ' + t.headroom + ' still available · ' + t.sentThisHour + ' this hour' +
              (t.failedToday ? ' · ' + t.failedToday + " didn't go through" : '') + '</div></div>' +
          '<div class="sender__grid">' +
            '<label class="field"><span class="field__label">How it sends</span><select data-f="mode">' +
              '<option value="flat"' + (p.mode === 'flat' ? ' selected' : '') + '>Steady</option>' +
              '<option value="ramp"' + (p.mode === 'ramp' ? ' selected' : '') + '>Warm up slowly</option></select></label>' +
            '<label class="field"><span class="field__label">Max per day</span><input type="number" min="1" max="5000" data-f="dailyCap" value="' + p.dailyCap + '" /><span class="field__hint">One blast per account, up to this many recipients.</span></label>' +
            '<label class="field"><span class="field__label">Pause between batches (ms)</span><input type="number" min="0" max="600000" data-f="minDelayMs" value="' + (p.minDelayMs === undefined ? '' : p.minDelayMs) + '" /></label>' +
            '<label class="field"><span class="field__label">Sending domain</span><input data-f="sendingDomain" placeholder="Auto-detect" value="' + esc(p.sendingDomain || '') + '" /><span class="field__hint">Blank means auto-detect.</span></label>' +
            '<label class="field"><span class="field__label">DKIM selector</span><input data-f="dkimSelector" placeholder="google" value="' + esc(p.dkimSelector || '') + '" /><span class="field__hint">Blank probes common Google selectors.</span></label>' +
          '</div>' +
          '<div class="sender__ramp"' + (p.mode === 'ramp' ? '' : ' hidden') + '>' +
            '<div class="sender__grid">' +
              '<label class="field"><span class="field__label">Start with (per day)</span><input type="number" min="1" max="5000" data-f="rampStart" value="' + (p.ramp ? p.ramp.startDailyCap : 50) + '" /></label>' +
              '<label class="field"><span class="field__label">Add each day</span><input type="number" min="0" max="5000" data-f="rampInc" value="' + (p.ramp ? p.ramp.incrementPerDay : 50) + '" /></label>' +
              '<label class="field"><span class="field__label">Up to (per day)</span><input type="number" min="1" max="5000" data-f="rampMax" value="' + (p.ramp ? p.ramp.maxDailyCap : 800) + '" /></label>' +
              '<label class="field"><span class="field__label">Warm-up started on</span><input type="date" data-f="rampStartDate" value="' + (p.ramp ? p.ramp.startDate : new Date().toISOString().slice(0, 10)) + '" /></label>' +
            '</div>' +
          '</div>' +
          '<div class="sender__grid">' +
            '<label class="field"><span class="field__label">Send from (hour)</span><input type="number" min="0" max="23" data-f="winStart" value="' + p.window.startHour + '" /></label>' +
            '<label class="field"><span class="field__label">Send until (hour)</span><input type="number" min="0" max="23" data-f="winEnd" value="' + p.window.endHour + '" /></label>' +
            '<label class="field"><span class="field__label">Time zone</span><input data-f="winTz" list="tzList" value="' + esc(p.window.timeZone) + '" /></label>' +
            '<div class="field"><span class="field__label">Days</span><div class="daychks">' + daysCheckboxes(p.window.days || []) + '</div></div>' +
          '</div>' +
        '</div>' +
        '<div class="conn__actions">' +
          '<button class="btn btn--ghost btn--sm" data-action="toggleSender" data-id="' + esc(s.connectionId) + '" data-enabled="' + (p.enabled ? '1' : '0') + '">' + (p.enabled ? 'Pause' : 'Resume') + '</button>' +
          '<button class="btn btn--outline btn--sm" data-action="sendNowSender" data-id="' + esc(s.connectionId) + '">Send now</button>' +
          '<button class="btn btn--primary btn--sm" data-action="saveSender" data-id="' + esc(s.connectionId) + '">Save</button>' +
        '</div>';
      el.appendChild(box);
    });
  }

  function readSenderCard(card) {
    function num(sel, fallback) {
      var e = card.querySelector(sel);
      if (!e) return fallback;
      var raw = String(e.value).trim();
      if (raw === '') return fallback;
      var v = Number(raw);
      return Number.isFinite(v) ? v : fallback;
    }
    function str(sel, fallback) {
      var e = card.querySelector(sel);
      var v = e ? String(e.value).trim() : '';
      return v || fallback;
    }

    var days = $$('[data-day]', card)
      .filter(function (c) { return c.checked; })
      .map(function (c) { return Number(c.dataset.day); });

    var mode = str('[data-f="mode"]', 'flat');
    var body = {
      mode: mode,
      dailyCap: num('[data-f="dailyCap"]', 800),
      minDelayMs: num('[data-f="minDelayMs"]', undefined),
      sendingDomain: str('[data-f="sendingDomain"]', ''),
      dkimSelector: str('[data-f="dkimSelector"]', ''),
      window: {
        startHour: num('[data-f="winStart"]', 9),
        endHour: num('[data-f="winEnd"]', 17),
        days: days,
        timeZone: str('[data-f="winTz"]', 'UTC')
      }
    };

    if (mode === 'ramp') {
      body.ramp = {
        startDailyCap: num('[data-f="rampStart"]', 50),
        incrementPerDay: num('[data-f="rampInc"]', 50),
        maxDailyCap: num('[data-f="rampMax"]', 800),
        startDate: str('[data-f="rampStartDate"]', new Date().toISOString().slice(0, 10))
      };
    }
    return body;
  }

  /** Server validation paths → `data-f` inputs on a sender card. */
  var SENDER_FIELD_MAP = {
    mode: 'mode',
    dailyCap: 'dailyCap',
    minDelayMs: 'minDelayMs',
    sendingDomain: 'sendingDomain',
    dkimSelector: 'dkimSelector',
    'window.startHour': 'winStart',
    'window.endHour': 'winEnd',
    'window.timeZone': 'winTz',
    window: 'winStart',
    'ramp.startDailyCap': 'rampStart',
    'ramp.incrementPerDay': 'rampInc',
    'ramp.maxDailyCap': 'rampMax',
    'ramp.startDate': 'rampStartDate',
    ramp: 'rampStart'
  };

  document.getElementById('sendersList').addEventListener('change', function (e) {
    var sel = e.target.closest('[data-f="mode"]');
    if (!sel) return;
    var card = sel.closest('.sender');
    var ramp = card && card.querySelector('.sender__ramp');
    if (ramp) ramp.hidden = sel.value !== 'ramp';
  });

  document.getElementById('sendersList').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var id = btn.dataset.id;
    var card = btn.closest('.sender');

    if (btn.dataset.action === 'saveSender' && card) {
      withBusy(btn, api('/api/senders/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(readSenderCard(card)) }))
        .then(function () { toast('Saved', 'success'); loadSenders(); })
        .catch(function (err) {
          if (err.details) showServerFieldErrors(err, SENDER_FIELD_MAP, card);
          else toast(err.message, 'error');
        });
    } else if (btn.dataset.action === 'sendNowSender') {
      withBusy(btn, api('/api/senders/' + id + '/send-now', { method: 'POST' }))
        .then(function (r) {
          if (r.sent) {
            toast('Sent ' + r.sent + (r.failed ? '. ' + r.failed + " didn't go through" : '') +
              (r.reason ? ' — ' + reasonLabel(r.reason) : ''), 'success');
          } else {
            toast('Nothing sent — ' + (reasonLabel(r.reason) || 'nothing was waiting'), 'error');
          }
          loadSenders();
        })
        .catch(function (err) { toast(err.message, 'error'); });
    } else if (btn.dataset.action === 'openDeliverability') {
      showView('deliverability');
    } else if (btn.dataset.action === 'toggleSender') {
      var action = btn.dataset.enabled === '1' ? 'pause' : 'resume';
      withBusy(btn, api('/api/senders/' + id + '/' + action, { method: 'POST' }))
        .then(function () { toast(action === 'pause' ? 'That account is paused' : 'That account is sending again', 'success'); loadSenders(); })
        .catch(function (err) { toast(err.message, 'error'); });
    }
  });

  /* ---- Deliverability (domain reputation) ---- */
  var deliverabilityData = null;
  var DELIVERY_STATUS = {
    healthy: { label: 'Healthy', tone: 'success' },
    warning: { label: 'Needs attention', tone: 'warning' },
    critical: { label: 'Critical', tone: 'danger' },
    provider_managed: { label: 'Managed by Google', tone: 'neutral' },
    unchecked: { label: 'Not checked', tone: 'neutral' }
  };
  var CHECK_TONES = { pass: 'success', warn: 'warning', fail: 'danger', unavailable: 'neutral', info: 'neutral' };

  function deliveryChip(status) {
    var meta = DELIVERY_STATUS[status] || { label: status, tone: 'neutral' };
    return '<span class="chip chip--' + meta.tone + '">' + esc(meta.label) + '</span>';
  }

  function deliveryStat(label, value, tone) {
    return '<div class="stat stat--' + tone + '"><div class="stat__value">' + value +
      '</div><div class="stat__label">' + esc(label) + '</div></div>';
  }

  function loadDeliverability(force) {
    var list = document.getElementById('deliverabilityList');
    var summary = document.getElementById('deliverabilitySummary');
    if (list && !deliverabilityData) list.innerHTML = skeletonCards(2);
    if (summary && !deliverabilityData) {
      summary.innerHTML = '<div class="skeleton skel-stat"></div><div class="skeleton skel-stat"></div><div class="skeleton skel-stat"></div><div class="skeleton skel-stat"></div>';
    }

    var request = force
      ? api('/api/deliverability/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) })
      : api('/api/deliverability');

    return request.then(function (data) {
      deliverabilityData = data;
      renderDeliverability(data);
      refreshCampDomainWarn();
      return data;
    }).catch(function (err) {
      if (list) list.innerHTML = '<div class="card"><p class="muted">' + esc(err.message) + '</p></div>';
      if (summary) summary.innerHTML = '';
    });
  }

  function renderDeliverability(data) {
    var domains = data.domains || [];
    var summary = data.summary || {};

    document.getElementById('deliverabilitySummary').innerHTML =
      deliveryStat('Domains', summary.total || 0, 'navy') +
      deliveryStat('Healthy', summary.healthy || 0, 'success') +
      deliveryStat('Needs attention', summary.warning || 0, 'warning') +
      deliveryStat('Critical', summary.critical || 0, 'danger') +
      deliveryStat('Not checked', summary.unchecked || 0, 'neutral') +
      (summary.providerManaged ? deliveryStat('Managed by Google', summary.providerManaged, 'neutral') : '');

    var list = document.getElementById('deliverabilityList');
    list.innerHTML = domains.length
      ? domains.map(domainCardHtml).join('')
      : '<div class="empty"><div class="empty__icon">' + icon('send') + '</div>' +
        '<h2 class="empty__title">No sending domains yet</h2>' +
        '<p class="empty__text">Link a Google account and its domain will appear here, ready to check.</p>' +
        '<button class="btn btn--accent" id="deliverabilityEmptyCta">+ Link a Google account</button></div>';

    renderDeliverabilityUnresolved(data.unresolved || []);
  }

  /** The domain behind a sending account, for the chip on its Sending accounts card. */
  function senderDomainInfo(connectionId) {
    if (!deliverabilityData) return null;
    var found = null;
    (deliverabilityData.domains || []).forEach(function (d) {
      (d.accounts || []).forEach(function (a) {
        if (a.connectionId === connectionId) found = { domain: d.domain, status: d.status };
      });
    });
    return found;
  }

  function domainCardHtml(d) {
    var checked = d.checkedAt ? 'Last checked ' + relativeTime(d.checkedAt) : 'Not checked yet';
    var accounts = (d.accounts || []).map(function (a) { return esc(a.name); }).join(', ');
    var badges = (d.checks || []).map(function (c) {
      return '<span class="chip chip--' + (CHECK_TONES[c.status] || 'neutral') + '" title="' + esc(c.summary) + '">' + esc(c.label) + '</span>';
    }).join('');
    var findings = (d.findings || []).map(function (f) {
      return '<li class="finding finding--' + esc(f.severity) + '"><span>' + esc(f.text) + '</span>' +
        (f.fix ? '<span class="finding__fix">' + esc(f.fix) + '</span>' : '') + '</li>';
    }).join('');
    var raw = d.raw
      ? '<details class="domain-raw"><summary>Raw DNS records</summary><pre>' + esc(JSON.stringify(d.raw, null, 2)) + '</pre></details>'
      : '';

    return '<div class="conn domain-card" data-domain="' + esc(d.domain) + '">' +
      '<div class="conn__main">' +
        '<div class="conn__head"><span class="conn__name">' + esc(d.domain) + '</span>' + deliveryChip(d.status) +
          '<span class="chip chip--neutral">' + (d.accounts || []).length + ' account' + ((d.accounts || []).length === 1 ? '' : 's') + '</span>' +
        '</div>' +
        '<div class="conn__meta"><span>' + esc(checked) + '</span>' + (accounts ? '<span class="conn__cal">' + accounts + '</span>' : '') + '</div>' +
        (d.providerManaged
          ? '<p class="muted domain-note">This is a consumer mailbox. Google manages its DNS, so these checks are shown for information only.</p>'
          : '') +
        (badges ? '<div class="domain-checks">' + badges + '</div>' : '') +
        (findings ? '<ul class="domain-findings">' + findings + '</ul>' : '') +
        raw +
      '</div>' +
      '<div class="conn__actions">' +
        '<button class="btn btn--outline btn--sm" data-action="checkDomain" data-domain="' + esc(d.domain) + '">Check now</button>' +
      '</div>' +
    '</div>';
  }

  function renderDeliverabilityUnresolved(unresolved) {
    var el = document.getElementById('deliverabilityUnresolved');
    if (!unresolved.length) { el.innerHTML = ''; return; }
    el.innerHTML = '<h2 class="section-title">Accounts without a sending domain</h2>' +
      '<div class="card">' +
      unresolved.map(function (u) {
        return '<div class="domain-unresolved"><div><strong>' + esc(u.name) + '</strong>' +
          '<p class="muted">' + esc(u.reason) + '</p></div>' +
          '<button class="btn btn--ghost btn--sm" data-action="setSendingDomain" data-id="' + esc(u.connectionId) + '">' +
          'Set sending domain in Sending limits</button></div>';
      }).join('') + '</div>';
  }

  function checkDeliveryDomain(domain, btn) {
    withBusy(btn, api('/api/deliverability/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain: domain })
    }))
      .then(function (data) {
        deliverabilityData = data;
        renderDeliverability(data);
        refreshCampDomainWarn();
        toast(domain + ' checked', 'success');
      })
      .catch(function (err) { toast(err.message, 'error'); });
  }

  /**
   * A non-blocking line in the campaign wizard: the plan still renders and sending is never
   * stopped by a DNS finding. It only points the operator at the page that explains the fix.
   */
  function refreshCampDomainWarn() {
    var el = document.getElementById('campDomainWarn');
    if (!el) return;
    var ids = selectedCampSenderIds();
    if (!deliverabilityData || !ids.length) { el.hidden = true; el.innerHTML = ''; return; }

    var byConnection = {};
    (deliverabilityData.domains || []).forEach(function (d) {
      (d.accounts || []).forEach(function (a) {
        byConnection[a.connectionId] = { domain: d.domain, status: d.status, findings: d.findings || [] };
      });
    });

    var seen = {};
    var issues = [];
    ids.forEach(function (id) {
      var info = byConnection[id];
      if (!info || (info.status !== 'critical' && info.status !== 'warning') || seen[info.domain]) return;
      seen[info.domain] = true;
      issues.push(info);
    });

    if (!issues.length) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = issues.map(function (info) {
      var texts = (info.findings || [])
        .filter(function (f) { return f.severity !== 'info'; })
        .slice(0, 2)
        .map(function (f) { return f.text.replace(/\.$/, ''); });
      return '<div><strong>' + esc(info.domain) + '</strong> needs attention' +
        (texts.length ? ': ' + esc(texts.join(', ')) : '') + '. ' +
        '<button type="button" class="linkbtn" data-action="reviewDeliverability">Review Deliverability</button></div>';
    }).join('');
  }

  document.getElementById('deliverabilityList').addEventListener('click', function (e) {
    if (e.target.closest('#deliverabilityEmptyCta')) { openWizard(); return; }
    var btn = e.target.closest('[data-action="checkDomain"]');
    if (!btn) return;
    checkDeliveryDomain(btn.dataset.domain, btn);
  });

  document.getElementById('deliverabilityUnresolved').addEventListener('click', function (e) {
    if (e.target.closest('[data-action="setSendingDomain"]')) showView('senders');
  });

  document.getElementById('deliverabilityCheckAll').addEventListener('click', function () {
    withBusy(this, loadDeliverability(true))
      .then(function (data) { if (data) toast('Checked ' + ((data.domains || []).length) + ' domain(s)', 'success'); })
      .catch(function (err) { toast(err.message, 'error'); });
  });

  document.getElementById('campDomainWarn').addEventListener('click', function (e) {
    if (!e.target.closest('[data-action="reviewDeliverability"]')) return;
    closeModal('newCampaign');
    showView('deliverability');
  });

  /* ---- Campaigns ---- */
  var campaignData = [];
  var campLists = [];
  var campSessions = [];
  var campConnections = [];
  /** Authorised Zoom hosts, shared across campaigns. */
  var zoomAccounts = [];
  var currentCampaignId = null;
  var currentCampaign = null;
  var currentCampaignPlan = null;
  var currentCampaignStats = null;
  var currentCampaignVerification = null;
  var campaignDetailTab = 'overview';
  var campaignSendNotice = null;
  var campCopyVariants = [];
  var editCopyVariants = [];
  var testCopyVariantId = null;
  var copyCoachSuggestions = [];
  var copyCoachEvidence = null;
  var copyCoachPatterns = null;
  var copyCoachWebResearch = null;

  /* ---- Campaign CRM ---- */
  var CRM_TAB_LIMIT = 10;
  var CRM_FULL_LIMIT = 50;
  var crmCampaigns = [];

  function newCrmState(campaignId, limit) {
    return {
      campaignId: campaignId || null,
      query: { offset: 0, limit: limit },
      data: null,
      loading: false,
      error: '',
      seq: 0,
      expanded: {},
      searchTimer: null,
    };
  }

  var crmTabState = newCrmState(null, CRM_TAB_LIMIT);
  var crmFullState = newCrmState(null, CRM_FULL_LIMIT);
  var crmExportDraft = null;

  /** Excel-style label: 1=A, 26=Z, 27=AA, 28=AB, … */
  function variantLabel(n) {
    var out = '';
    var value = Math.max(1, Math.floor(n));
    while (value > 0) {
      var rem = (value - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      value = Math.floor((value - 1) / 26);
    }
    return out;
  }

  /** A=1, Z=26, AA=27… so A/B/C/D and AA/AB sort the way an operator expects. */
  function variantRank(id) {
    var rank = 0;
    var text = String(id || '').toUpperCase();
    for (var i = 0; i < text.length; i += 1) {
      var code = text.charCodeAt(i);
      if (code < 65 || code > 90) continue;
      rank = rank * 26 + (code - 64);
    }
    return rank;
  }

  /** Next unused alternate id. Variant A is the main subject/description fields, so start at B. */
  function nextVariantId(used) {
    var taken = {};
    (used || []).forEach(function (v) { if (v && v.id) taken[String(v.id).toUpperCase()] = true; });
    for (var n = 2; n < 20000; n += 1) {
      var id = variantLabel(n);
      if (!taken[id]) return id;
    }
    return null;
  }

  function campStatusChip(status) {
    var tone = { draft: 'neutral', active: 'success', paused: 'warning', completed: 'neutral', scheduled: 'neutral', ended: 'neutral' };
    var words = { draft: 'Not started', active: 'Sending', paused: 'Paused', completed: 'Finished', scheduled: 'Scheduled', ended: 'Ended' };
    return '<span class="chip chip--' + (tone[status] || 'neutral') + '">' + esc(words[status] || status) + '</span>';
  }

  /**
   * The campaign split as whole percentages that add up to 100.
   *
   * `share` is a relative weight, so old campaigns stored as 1 / 2 / 1 still describe
   * 25 / 50 / 25. Kept in step with `sharePercents()` on the server.
   */
  function campSharePercents(senders) { return CampaignText.sharePercents(senders); }

  function splitLabel(senders) { return CampaignText.splitLabel(senders); }


  // Accepts an ISO/date string *or* an epoch number: "Tue 3 Dec, 2:00 PM". See formatDate.js.
  function prettyDate(value) { return FormatDate.formatDateTime(value); }
  /** Same, plus the viewer's time zone — for moments people plan around (event start, sends, stops). */
  function prettyDateZ(value) { return FormatDate.formatDateTime(value, { zone: true }); }
  /** Exact timestamp for tooltips and detail rows, always with the time and zone. */
  function fullDate(value) { return FormatDate.formatDateTime(value, { zone: true, time: 'always' }); }

  /* Plain words for the short status codes the server sends back. */
  var REASON_LABELS = {
    'paused': 'this account is paused',
    'cooling down': 'this account is resting',
    'outside send window': 'outside sending hours',
    'daily cap reached': 'already at the daily limit',
    'inter-batch delay': 'waiting for the pause between batches',
    'nothing queued': 'nothing waiting to send',
    'connection missing': 'that Google account is no longer linked'
  };

  function reasonLabel(reason) {
    if (!reason) return '';
    return REASON_LABELS[reason] || reason;
  }

  function connName(id) {
    var c = (state.connections || []).filter(function (x) { return x.id === id; })[0];
    return c ? c.name : String(id).slice(0, 8);
  }

  function campListName(id) {
    var l = (campLists || []).filter(function (x) { return x.id === id; })[0];
    return l ? l.name : 'unknown list';
  }

  function loadCampaigns() {
    document.getElementById('campaignsList').innerHTML = skeletonCards(2);
    return Promise.all([api('/api/campaigns'), api('/api/lists'), api('/api/sessions'), api('/api/connections'), api('/api/zoom/accounts')])
      .then(function (r) {
        campaignData = r[0].campaigns || [];
        campLists = r[1].lists || [];
        campSessions = r[2].sessions || [];
        campConnections = r[3].connections || [];
        zoomAccounts = r[4].accounts || [];
        renderCampaigns(campaignData);
      })
      .catch(function (e) {
        document.getElementById('campaignsList').innerHTML = '<div class="card"><p class="muted">' + esc(e.message) + '</p></div>';
      });
  }

  /**
   * Card actions. Only the action for the current state stays visible; everything occasional — Zoom
   * host, stop time, ending, deleting — moves into the overflow menu the rest of the app already uses.
   * Seven buttons per card made every campaign look equally urgent and put Delete next to Send.
   */
  function campaignActions(c) {
    var id = esc(c.id);
    var out = '';
    var items = '';

    if (c.status === 'draft') {
      out += '<button class="btn btn--primary btn--sm" data-action="campStart" data-id="' + id + '">Begin sending</button>';
      out += '<button class="btn btn--outline btn--sm" data-action="campSchedule" data-id="' + id + '">Schedule</button>';
    } else if (c.status === 'scheduled') {
      out += '<button class="btn btn--primary btn--sm" data-action="campStart" data-id="' + id + '">Begin now</button>';
      out += '<button class="btn btn--ghost btn--sm" data-action="campUnschedule" data-id="' + id + '">Cancel schedule</button>';
    } else if (c.status === 'active') {
      out += '<button class="btn btn--outline btn--sm" data-action="campPause" data-id="' + id + '">Pause</button>';
      out += '<button class="btn btn--ghost btn--sm" data-action="campSend" data-id="' + id + '">Send a batch</button>';
    } else if (c.status === 'paused') {
      out += '<button class="btn btn--primary btn--sm" data-action="campResume" data-id="' + id + '">Resume</button>';
      out += '<button class="btn btn--ghost btn--sm" data-action="campSend" data-id="' + id + '">Send a batch</button>';
    }

    if (campaignFullyEditable(c)) {
      items += menuBtn('campEdit', 'Edit campaign', 'sliders', c.id);
    }
    var live = c.status !== 'completed' && c.status !== 'ended';
    if (live) {
      items += menuBtn('campZoomHost', c.zoomUserId ? 'Change Zoom host' : 'Add Zoom host', 'video', c.id);
      items += menuBtn('campDeadline', c.sendByAt ? 'Change stop time' : 'Add stop time', 'calendar', c.id);
    }
    if (c.status === 'draft' || c.status === 'scheduled' || c.status === 'paused') {
      items += menuBtn('campRounds', c.eventBatchSize ? 'Edit sending rounds' : 'Send in rounds', 'calendar', c.id);
    }
    if (c.status === 'active' || c.status === 'paused') {
      items += menuBtn('campEnd', 'End sending', 'x', c.id, true);
    }
    items += menuBtn('campDelete', 'Delete', 'trash', c.id, true);

    out += '<button class="btn btn--ghost btn--sm" data-action="campPeople" data-id="' + id + '">People</button>';
    out += '<button class="btn btn--ghost btn--sm" data-action="campDetail" data-id="' + id + '">Details</button>';
    out += '<div class="menu-wrap">' +
      '<button class="btn btn--menu btn--sm" data-menu-btn aria-label="More actions" aria-haspopup="menu" title="More actions">' + icon('more') + '</button>' +
      '<div class="menu" data-menu role="menu">' + items + '</div>' +
      '</div>';
    return out;
  }

  /**
   * What stops a campaign existing at all, in the order the operator has to fix it. The
   * campaigns tab is the landing view, so this is often the first thing a new install sees —
   * it has to name what is missing and offer a way to go and fix it.
   */
  function campaignPrereq() {
    var conns = campConnections.length ? campConnections : (state.connections || []);
    var usable = conns.filter(function (c) { return c.status === 'active'; });
    if (!usable.length) {
      return { title: 'No Google accounts linked yet', text: 'A campaign sends from your own Google accounts. Link one first, then come back and create the campaign.', cta: 'Go to Google accounts', view: 'connections' };
    }
    var ready = campLists.filter(function (l) { return l.hasResult; });
    if (!ready.length) {
      return { title: 'No contact lists ready yet', text: 'Upload your contacts and let the AI sort them into groups. A campaign picks its audience from a sorted list.', cta: 'Go to Contact lists', view: 'lists' };
    }
    return null;
  }

  function workspaceOnboardingCard() {
    var hasAccount = campConnections.some(function (c) { return c.status === 'active'; });
    var hasList = campLists.some(function (l) { return l.hasResult; });
    var hasCall = campSessions.length > 0;
    var steps = [
      { done: hasAccount, title: 'Link a Google account', text: 'Each mailbox sends from its own Google calendar so replies and RSVPs land correctly.', view: 'connections', cta: 'Google accounts' },
      { done: hasList, title: 'Upload and sort a contact list', text: 'Invite a list group by group and verify emails before anything is sent.', view: 'lists', cta: 'Contact lists' },
      { done: hasCall, title: 'Add a call or webinar (optional)', text: 'Link the Zoom or WebinarGeek session so attendance and no-shows are tracked.', view: 'attendance', cta: 'Calls' }
    ];
    if (isAdmin()) {
      steps.push({ done: false, title: 'Invite the client as a viewer', text: 'Viewers can see all your results, but cannot change or send anything.', view: 'team', cta: 'Team' });
    }
    return '<div class="card onboarding">' +
      '<div><h3 class="card__title">Set up ' + esc((authState.workspace && authState.workspace.name) || 'this workspace') + '</h3>' +
      '<p class="muted">You are in a private client workspace. Everything below belongs only to this workspace — no other client can see it.</p></div>' +
      steps.map(function (step, i) {
        return '<div class="onboarding__step' + (step.done ? ' is-done' : '') + '">' +
          '<span class="onboarding__mark">' + (step.done ? '✓' : (i + 1)) + '</span>' +
          '<div class="onboarding__body"><div class="onboarding__title">' + esc(step.title) + '</div>' +
          '<div class="onboarding__text">' + esc(step.text) + '</div>' +
          '<div class="onboarding__actions"><button class="btn btn--outline btn--sm" data-onboarding-view="' + esc(step.view) + '">' + esc(step.cta) + '</button></div></div>' +
          '</div>';
      }).join('') +
      '<div class="conn__actions"><button class="btn btn--primary" id="onboardingNewCampaign">Create your first campaign</button></div>' +
      '</div>';
  }

  function wireWorkspaceOnboarding() {
    var newCampaign = document.getElementById('onboardingNewCampaign');
    if (newCampaign) newCampaign.onclick = openCampaignWizard;
    $$('[data-onboarding-view]').forEach(function (button) {
      button.onclick = function () { showView(button.dataset.onboardingView); };
    });
  }

  /** The card's plain-text line: when it started or starts, what comes next, and how it sends. */
  function campFacts(c) {
    var facts = [];
    if (c.status === 'scheduled' && c.scheduledStartAt && !c.startedAt) facts.push('Starts ' + prettyDate(c.scheduledStartAt));
    else if (c.startedAt) facts.push('Started ' + prettyDate(c.startedAt));
    if (c.nextBatchAt) facts.push('Next round ' + prettyDate(c.nextBatchAt));
    if (c.sendByAt) facts.push('Stops ' + prettyDate(c.sendByAt));
    facts.push(splitLabel(c.senders));
    if (c.copyVariants && c.copyVariants.length > 1) {
      facts.push('Copy ' + c.copyVariants.map(function (v) { return v.id; }).join('/'));
    }
    if (c.zoomUserId) facts.push('Zoom: ' + zoomAccountLabel(c.zoomUserId));
    return facts;
  }

  function renderCampaigns(camps) {
    var el = document.getElementById('campaignsList');
    el.innerHTML = '';

    var blocker = campaignPrereq();
    if (blocker) {
      el.innerHTML = '<div class="empty"><div class="empty__icon">' + icon('alert') + '</div>' +
        '<h2 class="empty__title">' + esc(blocker.title) + '</h2>' +
        '<p class="empty__text">' + esc(blocker.text) + '</p>' +
        '<button class="btn btn--accent" id="campaignPrereqCta">' + esc(blocker.cta) + '</button></div>';
      document.getElementById('campaignPrereqCta').onclick = function () { showView(blocker.view); };
      return;
    }

    if (!camps.length) {
      el.innerHTML = workspaceOnboardingCard();
      wireWorkspaceOnboarding();
      return;
    }

    camps.forEach(function (c) {
      var counts = c.counts || { total: 0, sent: 0, pending: 0, failed: 0 };
      var done = counts.total ? Math.round((counts.sent / counts.total) * 100) : 0;
      var mailboxes = (c.senders || []).filter(function (s) { return s.enabled; }).length;

      var box = document.createElement('div');
      box.className = 'conn campaign';
      box.innerHTML =
        '<div class="conn__main">' +
          // Tags are for status only. Dates and settings read as one plain line; the event line
          // above it names the time zone once, so it is not repeated after every date.
          '<div class="conn__head"><span class="conn__name">' + esc(c.name) + '</span>' + campStatusChip(c.status) +
            (counts.failed ? '<span class="chip chip--danger">' + counts.failed + " didn't go through</span>" : '') + '</div>' +
          '<div class="conn__meta"><span class="conn__cal">' + icon('calendar') + esc(campListName(c.listId)) + '</span>' +
            '<span class="conn__cal">' + esc(prettyDateZ(c.event.start)) + '</span></div>' +
          '<div class="camp-facts">' + campFacts(c).map(function (fact) {
            return '<span class="camp-fact">' + esc(fact) + '</span>';
          }).join('') + '</div>' +
          '<div class="gauge"><div class="gauge__bar"><span style="width:' + done + '%"></span></div>' +
            '<div class="gauge__label">Sent <strong>' + fmtCount(counts.sent) + '</strong> of ' + fmtCount(counts.total) +
              ' · ' + fmtCount(counts.pending) + ' still waiting · ' + mailboxes + ' ' + (mailboxes === 1 ? 'account' : 'accounts') + '</div></div>' +
        '</div>' +
        '<div class="conn__actions">' + campaignActions(c) + '</div>';
      el.appendChild(box);
    });
  }

  function campLocalInput(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /* ---- Shared date/time affordances ----
   * Native datetime-local inputs are serviceable but give no feedback: you cannot tell whether
   * "25/10/2026 17:00" is tomorrow or last month, and nothing stops an end before its start. These
   * helpers add a relative hint under every date field, keep `min` honest, and make the end follow
   * the start when it would otherwise be invalid.
   */
  var TIME_HINT_IDS = [
    'inviteStart', 'inviteEnd',
    'campStart', 'campEnd', 'campStartAt', 'campStopBy',
    'campScheduleStart', 'campScheduleStop', 'campDeadlineAt',
    'sessionStart', 'sessionEnd',
  ];

  function parseTimeInput(value) {
    if (!value) return null;
    var t = new Date(value).getTime();
    return Number.isNaN(t) ? null : t;
  }

  function relativeTimeLabel(ts) { return CampaignText.timeFromNow(ts); }

  function refreshTimeHints() {
    TIME_HINT_IDS.forEach(function (id) {
      var input = document.getElementById(id);
      var hint = document.querySelector('[data-hint-for="' + id + '"]');
      if (!input || !hint) return;
      var ts = parseTimeInput(input.value);
      hint.textContent = ts === null ? '' : prettyDateZ(ts) + ' · ' + relativeTimeLabel(ts);
    });
  }

  function refreshTimeLimits() {
    var now = Date.now();
    ['inviteStart', 'campStart', 'campStartAt', 'campStopBy', 'campScheduleStart', 'campDeadlineAt']
      .forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.min = campLocalInput(new Date(now));
      });

    [['campStart', 'campEnd'], ['inviteStart', 'inviteEnd'],
      ['campScheduleStart', 'campScheduleStop'], ['sessionStart', 'sessionEnd']]
      .forEach(function (pair) {
        var startEl = document.getElementById(pair[0]);
        var endEl = document.getElementById(pair[1]);
        if (!startEl || !endEl) return;
        var start = parseTimeInput(startEl.value);
        if (start !== null) endEl.min = campLocalInput(new Date(start));
      });
  }

  function ensureEndAfterStart(startId, endId, durationMs) {
    var startEl = document.getElementById(startId);
    var endEl = document.getElementById(endId);
    if (!startEl || !endEl) return;
    var start = parseTimeInput(startEl.value);
    if (start === null) return;
    var end = parseTimeInput(endEl.value);
    if (end === null || end <= start) endEl.value = campLocalInput(new Date(start + durationMs));
  }

  /** "+1 day" style shortcuts: same time tomorrow at 17:00, or relative to what is already typed. */
  function applyTimePreset(targetId, days) {
    var input = document.getElementById(targetId);
    if (!input) return;
    var base = parseTimeInput(input.value);
    var next = new Date((base === null ? Date.now() : base) + days * 86400000);
    next.setHours(17, 0, 0, 0);
    input.value = campLocalInput(next);
    refreshTimeLimits();
    refreshTimeHints();
  }

  TIME_HINT_IDS.forEach(function (id) {
    var input = document.getElementById(id);
    if (!input) return;
    input.addEventListener('change', function () {
      if (id === 'campStart') ensureEndAfterStart('campStart', 'campEnd', 3600000);
      if (id === 'inviteStart') ensureEndAfterStart('inviteStart', 'inviteEnd', 3600000);
      if (id === 'inviteStart') refreshInviteBatchPreview();
      if (id === 'sessionStart') ensureEndAfterStart('sessionStart', 'sessionEnd', 3600000);
      refreshTimeLimits();
      refreshTimeHints();
    });
    // Typing a date should update the relative hint without waiting for blur.
    input.addEventListener('input', refreshTimeHints);
  });

  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-preset-days]') : null;
    if (!btn) return;
    var row = btn.closest('[data-preset-target]');
    if (!row) return;
    e.preventDefault();
    applyTimePreset(row.dataset.presetTarget, Number(btn.dataset.presetDays));
  });


  function campSenderRows() {
    var box = document.getElementById('campSenders');
    return box ? $$('.camp-sender', box) : [];
  }

  function checkedCampSenderRows() {
    return campSenderRows().filter(function (row) {
      var pick = row.querySelector('[data-pick]');
      return !!(pick && pick.checked);
    });
  }

  function campSenderPercent(row) {
    var input = row.querySelector('[data-percent]');
    var n = input ? Number(input.value) : 0;
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function setCampSenderPercent(row, n) {
    var input = row.querySelector('[data-percent]');
    if (input) input.value = String(Math.max(0, Math.min(100, Math.round(n))));
  }

  /** Split `total` whole units across weights, deterministic by largest remainder. */
  function campApportion(total, weights) {
    var positive = weights.map(function (w) { return Math.max(0, Number(w) || 0); });
    if (!positive.some(function (w) { return w > 0; })) {
      positive = positive.map(function () { return 1; });
    }
    var sum = positive.reduce(function (a, w) { return a + w; }, 0);
    if (!sum || total <= 0) return positive.map(function () { return 0; });
    var raw = positive.map(function (w) { return (w / sum) * total; });
    var out = raw.map(function (v) { return Math.floor(v); });
    var used = out.reduce(function (a, n) { return a + n; }, 0);
    var order = raw.map(function (v, i) { return { i: i, frac: v - Math.floor(v) }; })
      .filter(function (item) { return positive[item.i] > 0; })
      .sort(function (a, b) { return b.frac - a.frac || a.i - b.i; });
    for (var k = 0; used < total && order.length; k++) {
      out[order[k % order.length].i] += 1;
      used += 1;
    }
    return out;
  }

  function renderCampSenderRows() {
    var el = document.getElementById('campSenders');
    var conns = campConnections.length ? campConnections : (state.connections || []);
    if (!conns.length) {
      el.innerHTML = '<p class="muted">No Google accounts linked yet — link one first.</p>';
      syncCampSplitEvenButton();
      refreshCampDomainWarn();
      return;
    }
    el.innerHTML = conns.map(function (c) {
      return '<div class="camp-sender" data-conn="' + esc(c.id) + '">' +
        '<label class="daychk"><input type="checkbox" data-pick checked />' +
          '<span title="' + esc(c.googleCalendarId || '') + '">' + esc(c.name) + '</span></label>' +
        '<span class="camp-sender__pct">' +
          '<input type="number" min="0" max="100" step="1" value="0" data-percent ' +
            'aria-label="Share of the audience for ' + esc(c.name) + '" /><span>%</span></span>' +
        '<span class="camp-sender__people" data-people>— people</span>' +
        '<span class="camp-sender__max">' +
          '<input type="number" min="0" step="1" data-quota placeholder="Max" ' +
            'title="Maximum people from this account (optional)" ' +
            'aria-label="Maximum people from ' + esc(c.name) + '" /></span>' +
      '</div>';
    }).join('');
    campSenderRows().forEach(syncCampSenderRow);
    applyCampShareEvenly(checkedCampSenderRows());
    syncCampSplitEvenButton();
    applyCampSenderAllocation(null);
    refreshCampDomainWarn();
  }

  /** Give every checked row at least 1% and keep their existing ratios. */
  function applyCampShareLayout(rows) {
    if (!rows.length) return;
    if (rows.length === 1) {
      setCampSenderPercent(rows[0], 100);
      return;
    }
    var base = 1;
    var extraTotal = Math.max(0, 100 - base * rows.length);
    var weights = rows.map(function (row) {
      var value = campSenderPercent(row);
      return value > 0 ? value : 1;
    });
    var extras = campApportion(extraTotal, weights);
    rows.forEach(function (row, i) {
      setCampSenderPercent(row, base + extras[i]);
    });
  }

  /** Reset to an equal split, ignoring the current percentages. */
  function applyCampShareEvenly(rows) {
    if (!rows.length) return;
    if (rows.length === 1) {
      setCampSenderPercent(rows[0], 100);
      return;
    }
    var base = 1;
    var extraTotal = Math.max(0, 100 - base * rows.length);
    var extras = campApportion(extraTotal, rows.map(function () { return 1; }));
    rows.forEach(function (row, i) {
      setCampSenderPercent(row, base + extras[i]);
    });
  }

  function syncCampSenderRow(row) {
    var pick = row.querySelector('[data-pick]');
    var percent = row.querySelector('[data-percent]');
    var quota = row.querySelector('[data-quota]');
    var people = row.querySelector('[data-people]');
    var on = !!(pick && pick.checked);
    row.classList.toggle('is-off', !on);
    if (percent) percent.disabled = !on;
    if (quota) quota.disabled = !on;
    if (people && !on) {
      people.textContent = 'not sending';
      people.title = '';
    }
  }

  function syncCampSplitEvenButton() {
    var btn = document.getElementById('campSplitEven');
    if (btn) btn.disabled = checkedCampSenderRows().length < 2;
  }

  /** Show the same per-account allocation the backend will freeze. */
  function applyCampSenderAllocation(plan) {
    var allocation = (plan && plan.allocation) || {};
    var hasPlan = !!(plan && plan.total);
    campSenderRows().forEach(function (row) {
      var people = row.querySelector('[data-people]');
      if (!people) return;
      var pick = row.querySelector('[data-pick]');
      if (!pick || !pick.checked) {
        people.textContent = 'not sending';
        people.title = '';
        return;
      }
      if (!hasPlan) {
        people.textContent = '— people';
        people.title = '';
        return;
      }
      var n = allocation[row.dataset.conn];
      if (n === undefined || n === null) {
        people.textContent = '— people';
        people.title = '';
        return;
      }
      var pct = campSenderPercent(row);
      var expected = Math.round((plan.total * pct) / 100);
      var quota = Number(row.querySelector('[data-quota]').value);
      var capped = Number.isFinite(quota) && quota > 0 && expected > n;
      people.textContent = n + (n === 1 ? ' person' : ' people') + (capped ? ' (max)' : '');
      people.title = capped
        ? 'Capped at ' + n + '; the rest goes to the other checked accounts.'
        : 'People assigned to this account.';
    });
  }

  function onCampSenderToggle(row) {
    var pick = row.querySelector('[data-pick]');
    syncCampSenderRow(row);
    if (pick && pick.checked) {
      var people = row.querySelector('[data-people]');
      if (people) people.textContent = '— people';
      if (campSenderPercent(row) <= 0) {
        var others = checkedCampSenderRows().filter(function (r) { return r !== row; });
        var average = others.length
          ? Math.round(others.reduce(function (a, r) { return a + campSenderPercent(r); }, 0) / others.length)
          : 100;
        setCampSenderPercent(row, Math.max(1, average));
      }
    }
    applyCampShareLayout(checkedCampSenderRows());
    syncCampSplitEvenButton();
    applyCampSenderAllocation(null);
  }

  function onCampSenderPercentChange(input) {
    var row = input.closest('.camp-sender');
    if (!row) return;
    var raw = Number(input.value);
    if (!Number.isFinite(raw) || raw <= 0) {
      var pick = row.querySelector('[data-pick]');
      if (pick) pick.checked = false;
      input.value = '0';
      syncCampSenderRow(row);
      applyCampShareLayout(checkedCampSenderRows());
      syncCampSplitEvenButton();
      applyCampSenderAllocation(null);
      return;
    }
    var rows = checkedCampSenderRows();
    var others = rows.filter(function (r) { return r !== row; });
    if (!others.length) {
      input.value = '100';
      applyCampSenderAllocation(null);
      return;
    }
    var maxValue = 100 - others.length;
    var value = Math.max(1, Math.min(maxValue, Math.round(raw)));
    input.value = String(value);
    var rest = 100 - value;
    var extras = campApportion(rest - others.length, others.map(campSenderPercent));
    others.forEach(function (other, i) {
      setCampSenderPercent(other, 1 + extras[i]);
    });
    applyCampSenderAllocation(null);
  }

  function loadCampaignSegments() {
    var id = document.getElementById('campList').value;
    var el = document.getElementById('campSegments');
    if (!id) {
      el.innerHTML = '<span class="muted">no list selected</span>';
      refreshCampAudience();
      return;
    }
    el.innerHTML = '<span class="muted">loading…</span>';
    api('/api/lists/' + id)
      .then(function (d) {
        var segs = (d.list && d.list.result && d.list.result.segments) || [];
        el.innerHTML = segs.length
          ? segs.map(function (s) {
              var n = typeof s.count === 'number' ? s.count : (Array.isArray(s.rows) ? s.rows.length : 0);
              return '<label class="daychk"><input type="checkbox" data-seg="' + esc(s.name) + '" /><span>' + esc(s.name) + ' (' + n + ')</span></label>';
            }).join('')
          : '<span class="muted">This list hasn’t been sorted into groups yet — press Sort into groups on the Contact lists page.</span>';
        $$('#campSegments input[data-seg]').forEach(function (cb) {
          if (campPendingSegments && campPendingSegments.indexOf(cb.dataset.seg) !== -1) cb.checked = true;
          cb.addEventListener('change', refreshCampAudience);
        });
        campPendingSegments = null;
        refreshCampAudience();
      })
      .catch(function () {
        el.innerHTML = '<span class="muted">Could not load groups.</span>';
        refreshCampAudience();
      });
  }

  function selectedCampaignSegments() {
    var out = [];
    $$('#campSegments input[data-seg]').forEach(function (cb) { if (cb.checked) out.push(cb.dataset.seg); });
    return out;
  }

  function selectedCampSenderIds() {
    var out = [];
    $$('.camp-sender', document.getElementById('campSenders')).forEach(function (row) {
      var pick = row.querySelector('[data-pick]');
      if (pick && pick.checked) out.push(row.dataset.conn);
    });
    return out;
  }

  /** Local calendar date, so the planner's day 1 is the operator's today, not UTC's. */
  function campDay(date) {
    var d = new Date(date);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /**
   * What the pace will look like, before the campaign exists.
   *
   * Same `buildAudience()` + `planSchedule()` the server uses when it actually starts, so the days
   * and the finish date shown here are what the send will follow. `campPlanSeq` drops out-of-order
   * responses — typing in a date field can fire several requests.
   */
  var campPlanSeq = 0;

  function campActiveVariantCount() {
    return document.getElementById('campVariantsOn').checked ? 1 + campCopyVariants.length : 1;
  }

  function campBatchSettings() {
    if (!document.getElementById('campBatch').checked) return null;
    var mode = document.getElementById('campBatchMode').value === 'per_account' ? 'per_account' : 'per_variant';
    var size = Math.max(1, Math.min(1000, Math.floor(Number(document.getElementById('campBatchSize').value) || 300)));
    var hours = Math.max(0, Number(document.getElementById('campBatchDelay').value) || 0);
    var variants = campActiveVariantCount();
    return {
      mode: mode,
      size: size,
      hours: hours,
      variants: variants,
      perAccount: mode === 'per_variant' ? size * variants : size,
      accounts: 0
    };
  }

  /* ---- Sending in rounds: one plain-language description shared by the builder, the modal and the detail view ---- */
  var ROUNDS_OFF_TEXT = CampaignText.ROUNDS_OFF_TEXT;

  function roundsSizeLabel(mode, variants) { return CampaignText.roundsSizeLabel(mode, variants); }

  function roundsWaitText(hours) { return CampaignText.roundsWaitText(hours); }

  function roundsDescription(mode, size, variants, hours) { return CampaignText.roundsDescription(mode, size, variants, hours); }

  function refreshCampBatchUi() {
    var on = document.getElementById('campBatch').checked;
    var fields = document.getElementById('campBatchFields');
    if (fields) fields.hidden = !on;
    var variants = campActiveVariantCount();
    var modeEl = document.getElementById('campBatchMode');
    var mode = modeEl ? modeEl.value : 'per_variant';
    // The per-version/per-account choice only matters when more than one version is being tested.
    var modeWrap = document.getElementById('campBatchModeWrap');
    if (modeWrap) modeWrap.hidden = variants <= 1;
    var label = document.getElementById('campBatchSizeLabel');
    if (label) label.textContent = roundsSizeLabel(mode, variants);
    var hint = document.getElementById('campBatchHint');
    if (!hint) return;
    if (!on) {
      hint.textContent = ROUNDS_OFF_TEXT;
      return;
    }
    var settings = campBatchSettings();
    hint.textContent = roundsDescription(settings.mode, settings.size, settings.variants, settings.hours) +
      ' Max per day still applies.';
  }

  function refreshCampPlan() {
    refreshCampBatchUi();
    refreshCampDomainWarn();
    var el = document.getElementById('campPlan');
    if (!el) return;

    var listId = document.getElementById('campList').value;
    var senderRows = checkedCampSenderRows();
    var connectionIds = senderRows.map(function (row) { return row.dataset.conn; });
    if (!listId || !connectionIds.length) {
      el.innerHTML = '<span class="muted">Pick a contact list and at least one sending account to see the pace.</span>';
      applyCampSenderAllocation(null);
      return;
    }

    var startRaw = document.getElementById('campStartAt').value;
    var startMode = document.getElementById('campStartMode').value;
    var stopRaw = document.getElementById('campStopBy').value;

    var senders = senderRows.map(function (row) {
      var entry = { connectionId: row.dataset.conn, enabled: true, share: campSenderPercent(row) };
      var quota = Number(row.querySelector('[data-quota]').value);
      if (Number.isFinite(quota) && quota > 0) entry.quota = Math.floor(quota);
      return entry;
    });

    var body = {
      listId: listId,
      segments: selectedCampaignSegments(),
      connectionIds: connectionIds,
      senders: senders,
      startDate: campDay(startMode === 'later' && startRaw ? new Date(startRaw) : new Date()),
      includeAlreadyInvited: document.getElementById('campIncludeInvited').checked
    };
    if (stopRaw) body.stopBy = new Date(stopRaw).getTime();

    var seq = ++campPlanSeq;
    var batchInfo = campBatchSettings();
    if (batchInfo) batchInfo.accounts = connectionIds.length;
    api('/api/campaigns/plan-preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (p) {
        if (seq !== campPlanSeq || !el) return;
        applyCampSenderAllocation(p);
        el.innerHTML = campPlanHtml(p, batchInfo);
      })
      .catch(function (e) {
        if (seq !== campPlanSeq || !el) return;
        applyCampSenderAllocation(null);
        el.innerHTML = '<span class="muted">Could not estimate the pace: ' + esc(e.message) + '</span>';
      });
  }

  function campPlanHtml(p, batchInfo) {
    if (!p || !p.total) {
      return '<span class="muted">Nobody to invite on this list with these groups.</span>';
    }

    var html = pill('people', p.total, 'ok');
    var unassignedNote = '';
    if (Number(p.unassigned) > 0) {
      unassignedNote = '<br><span style="color:var(--warning)">Your Max limits leave <strong>' + p.unassigned +
        '</strong> ' + (p.unassigned === 1 ? 'person' : 'people') +
        ' unassigned. Raise a Max or add another account.</span>';
    }
    if (!p.totalDays) {
      return html + ' <span class="muted">Nothing can send at the moment — check the <strong>Sending limits</strong> page.</span>' + unassignedNote;
    }

    html += ' <span class="muted">About <strong>' + p.totalDays + '</strong> ' + (p.totalDays === 1 ? 'day' : 'days') +
      ' at roughly ' + p.dailyCapacity + ' a day — done by ' + esc(prettyDate(p.finishDate)) + '.</span>';
    html += unassignedNote;

    if (batchInfo) {
      var perRound = Math.max(1, batchInfo.perAccount * Math.max(1, batchInfo.accounts));
      var rounds = Math.max(1, Math.ceil(p.total / perRound));
      var lastStart = new Date(p.finishDate + 'T12:00:00').getTime() + (rounds - 1) * batchInfo.hours * 3600000;
      html += '<br><span class="muted">Rounds: ' +
        esc(roundsDescription(batchInfo.mode, batchInfo.size, batchInfo.variants, batchInfo.hours)) +
        ' About <strong>' + rounds + '</strong> round' + (rounds === 1 ? '' : 's') +
        '; the last one starts around ' + esc(prettyDate(lastStart)) + ' (depending on each account’s limits).</span>';

      var shortCaps = (p.senderCaps || []).filter(function (cap) {
        var allocated = p.allocation && p.allocation[cap.connectionId] ? p.allocation[cap.connectionId] : 0;
        var limit = Number(cap.capToday || cap.dailyCap || 0);
        return allocated > 0 && limit > 0 && limit < batchInfo.perAccount;
      });
      if (shortCaps.length) {
        html += '<br><span style="color:var(--warning)">' + shortCaps.map(function (cap) {
          return esc(connName(cap.connectionId)) + ' can send ' + Number(cap.capToday || cap.dailyCap || 0) + '/day';
        }).join(', ') + '. A full round needs <strong>' + batchInfo.perAccount +
          '</strong> per account, so their rounds will be smaller. Raise <strong>Max per day</strong>' +
          (batchInfo.mode === 'per_variant' && batchInfo.variants > 1 ? ' or test fewer versions' : '') + '.</span>';
      }
    }

    if (p.byDeadline !== null && p.byDeadline !== undefined) {
      html += p.shortfall > 0
        ? '<br><span style="color:var(--warning)">Your stop time would leave <strong>' + p.shortfall + '</strong> of ' + p.total + ' uninvited.</span>'
        : '<br><span class="muted">Everyone fits in before your stop time.</span>';
    }

    return html;
  }

  /**
   * Show what a campaign would actually reach, before it is created.
   *
   * A campaign draws its audience from `list:{id}:invited`, which is shared with the one-off
   * Invitations tab — so a list that has already been used comes back partly, or entirely, empty.
   * Saying so here is the difference between a clear answer and a bare "no recipients" error after
   * you press Begin sending.
   *
   * Reuses /api/invites/preview on purpose: it runs the same buildAudience() the campaign start
   * does, so the numbers shown and the numbers frozen cannot disagree.
   */
  function refreshCampAudience() {
    var el = document.getElementById('campAudience');
    if (!el) return;
    // The pace depends on the same inputs as the audience, so both are refreshed from one place.
    refreshCampPlan();
    var listId = document.getElementById('campList').value;
    if (!listId) {
      el.innerHTML = '<span class="muted">Pick a contact list to see who will be invited.</span>';
      return;
    }
    api('/api/invites/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ listId: listId, segments: selectedCampaignSegments() }) })
      .then(function (d) {
        var includeBox = document.getElementById('campIncludeInvited');
        var also = !!(includeBox && includeBox.checked);
        var already = (d.alreadyInvited || []).length;
        var reach = d.emails.length + (also ? already : 0);

        var html = pill('people', reach, reach ? 'ok' : 'danger');
        if (d.duplicatesRemoved) html += pill('duplicates', d.duplicatesRemoved, 'neutral');
        if (d.invalid && d.invalid.length) html += pill('invalid', d.invalid.length, 'warn');
        if (already) html += pill('already invited', already, 'warn');
        if (!reach) {
          html += ' <span class="muted" style="font-size:0.85rem">' +
            (already ? 'Everyone on this list has already been invited.' : 'Nobody new to invite on this list.') + '</span>';
        } else if (also && already) {
          html += ' <span class="muted" style="font-size:0.85rem">Includes ' + already + ' repeat invitation(s).</span>';
        }
        el.innerHTML = html;
      })
      .catch(function (e) { el.textContent = 'Could not check this list: ' + e.message; });
  }

  function zoomAccountLabel(userId) {
    var a = (zoomAccounts || []).filter(function (x) { return x.userId === userId; })[0];
    return a ? (a.email || a.userId) : String(userId).slice(0, 8);
  }

  function zoomAccountOptions(selected) {
    return (zoomAccounts || []).map(function (a) {
      return '<option value="' + esc(a.userId) + '"' + (a.userId === selected ? ' selected' : '') + '>' +
        esc(a.email || a.userId) + '</option>';
    }).join('');
  }

  /** Same rule as the server schema: only http(s) links are accepted. */
  function isHttpUrl(value) {
    return /^https?:\/\/\S+$/i.test(String(value || '').trim());
  }

  /** Long registration URLs would blow up a variant card; the title carries the full value. */
  function linkLabel(url) {
    var text = String(url || '');
    return text.length > 64 ? text.slice(0, 61) + '…' : text;
  }

  function nextCampVariantId() {
    return nextVariantId(campCopyVariants);
  }

  function renderCampVariants() {
    var box = document.getElementById('campVariantsList');
    var add = document.getElementById('campAddVariant');
    var hint = document.getElementById('campVariantsHint');
    var on = document.getElementById('campVariantsOn').checked;
    var aLink = document.getElementById('campVariantALinkWrap');
    box.hidden = !on;
    if (aLink) aLink.hidden = !on;
    box.innerHTML = on ? campCopyVariants.slice().sort(function (a, b) {
      return variantRank(a.id) - variantRank(b.id);
    }).map(function (v) {
      return '<div class="camp-variant" data-variant-box="' + esc(v.id) + '">' +
        '<div class="field__label-row"><span class="field__label">Variant ' + esc(v.id) + ' subject</span>' +
        '<button type="button" class="btn btn--ghost btn--sm" data-remove-variant="' + esc(v.id) + '">Remove</button></div>' +
        '<input data-variant-summary="' + esc(v.id) + '" value="' + esc(v.summary || '') + '" placeholder="Subject for variant ' + esc(v.id) + '" />' +
        '<textarea class="rich-text" data-variant-desc="' + esc(v.id) + '" rows="2" placeholder="Description for variant ' + esc(v.id) + '"></textarea>' +
        '<label class="field"><span class="field__label">Variant ' + esc(v.id) + ' Zoom registration link (optional)</span>' +
        '<input data-variant-link="' + esc(v.id) + '" value="' + esc(v.registrationUrl || '') + '" placeholder="Leave blank to use the linked call" /></label>' +
        '</div>';
    }).join('') : '';
    if (on) {
      campCopyVariants.forEach(function (v) {
        var textarea = box.querySelector('[data-variant-desc="' + v.id + '"]');
        if (textarea) textarea.value = v.description || '';
      });
    }
    enhanceRichTextareas(box);
    var next = nextCampVariantId();
    add.hidden = !on;
    add.textContent = next ? 'Add variant ' + next : 'Add another variant';
    if (hint) {
      var total = campCopyVariants.length + 1;
      hint.hidden = !on || total < 8;
      hint.textContent = on && total >= 8
        ? total + ' copy variants — each active variant creates one calendar event per sending account.'
        : '';
    }
  }

  function syncCampVariantsFromInputs() {
    $$('#campVariantsList [data-variant-summary]').forEach(function (input) {
      var id = input.dataset.variantSummary;
      var row = campCopyVariants.filter(function (v) { return v.id === id; })[0];
      if (!row) return;
      row.summary = input.value;
      var desc = document.querySelector('#campVariantsList [data-variant-desc="' + id + '"]');
      row.description = desc ? desc.value : '';
      var link = document.querySelector('#campVariantsList [data-variant-link="' + id + '"]');
      row.registrationUrl = link ? link.value.trim() : '';
    });
  }

  function addCampVariant() {
    syncCampVariantsFromInputs();
    var id = nextCampVariantId();
    if (!id) return;
    campCopyVariants.push({ id: id, summary: '', description: '', registrationUrl: '' });
    renderCampVariants();
    refreshCampPlan();
    var input = document.querySelector('#campVariantsList [data-variant-summary="' + id + '"]');
    if (input) input.focus();
  }

  function resetCampVariants() {
    campCopyVariants = [];
    document.getElementById('campVariantsOn').checked = false;
    var aLink = document.getElementById('campVariantALink');
    if (aLink) aLink.value = '';
    renderCampVariants();
  }

  /** Everything about a campaign can change until sending begins; then the audience is frozen. */
  function campaignFullyEditable(c) {
    return !!c && (c.status === 'draft' || c.status === 'scheduled') && !c.startedAt;
  }

  /** The id of the campaign the builder is editing, or null when it is creating one. */
  var editingCampaignId = null;
  var editingCampaignStatus = null;
  /** Groups to tick once the list's groups have loaded (editing only). */
  var campPendingSegments = null;

  /** Event times are stored as the builder's local "YYYY-MM-DDTHH:mm"; older ones may be ISO. */
  function campEventInput(value) {
    var text = String(value || '');
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(text)) return text.slice(0, 16);
    var d = new Date(text);
    return isNaN(d.getTime()) ? '' : campLocalInput(d);
  }

  /**
   * The campaign's time zone is a list to pick from, not a box to type a zone name into: a typo
   * there used to reach Google as an invalid zone. The list is every zone the browser knows.
   */
  function setCampTimeZone(zone) {
    var select = document.getElementById('campTz');
    if (!select) return;
    if (!select.dataset.filled) {
      select.dataset.filled = '1';
      var zones = [];
      try { zones = Intl.supportedValuesOf('timeZone'); } catch (e) { zones = []; }
      zones.forEach(function (name) { ensureOption(select, name, name.replace(/_/g, ' ')); });
    }
    var value = zone || 'UTC';
    ensureOption(select, value, value.replace(/_/g, ' '));
    select.value = value;
  }

  function ensureOption(select, value, label) {
    if (!value) return;
    var exists = Array.prototype.some.call(select.options, function (o) { return o.value === value; });
    if (!exists) {
      var o = document.createElement('option');
      o.value = value;
      o.textContent = label;
      select.appendChild(o);
    }
    select.value = value;
  }

  /** Put the campaign's own accounts, percentages and caps back on the sender rows. */
  function applyCampSenders(senders) {
    var byId = {};
    senders.forEach(function (s) { if (s.enabled !== false) byId[s.connectionId] = s; });
    var rows = campSenderRows();
    var picked = rows.filter(function (row) { return !!byId[row.dataset.conn]; });
    if (!picked.length) return;
    var percents = campApportion(100, picked.map(function (row) {
      var share = Number(byId[row.dataset.conn].share);
      return Number.isFinite(share) && share > 0 ? share : 1;
    }));
    rows.forEach(function (row) {
      var sender = byId[row.dataset.conn];
      row.querySelector('[data-pick]').checked = !!sender;
      row.querySelector('[data-quota]').value = sender && sender.quota ? String(sender.quota) : '';
      setCampSenderPercent(row, sender ? percents[picked.indexOf(row)] : 0);
      syncCampSenderRow(row);
    });
    syncCampSplitEvenButton();
    applyCampSenderAllocation(null);
    refreshCampDomainWarn();
  }

  function openCampaignWizard(camp) {
    // Also used directly as a click handler, so an event object means "new campaign".
    if (!camp || !camp.id) camp = null;
    editingCampaignId = camp ? camp.id : null;
    editingCampaignStatus = camp ? camp.status : null;
    campPendingSegments = camp ? (camp.segments || []).slice() : null;
    document.getElementById('newCampaignTitle').textContent = camp ? 'Edit campaign' : 'New campaign';
    document.getElementById('campSave').textContent = camp ? 'Save changes' : 'Create campaign';
    document.getElementById('campList').innerHTML = campLists.length
      ? campLists.map(function (l) {
          return '<option value="' + esc(l.id) + '">' + esc(l.name) + (l.hasResult ? '' : ' — not sorted into groups yet') + '</option>';
        }).join('')
      : '<option value="">No lists yet</option>';

    document.getElementById('campSession').innerHTML = '<option value="">None</option>' +
      campSessions.map(function (s) {
        return '<option value="' + esc(s.id) + '">' + esc(s.title || s.externalId) + '</option>';
      }).join('');

    document.getElementById('campZoomHost').innerHTML = '<option value="">Not set</option>' + zoomAccountOptions();

    document.getElementById('campName').value = '';
    document.getElementById('campSummary').value = '';
    setRichTextareaValue('campDesc', '', true);
    setCampTimeZone(FormatDate.currentZone());

    var start = new Date(Date.now() + 86400000);
    start.setHours(10, 0, 0, 0);
    document.getElementById('campStart').value = campLocalInput(start);
    document.getElementById('campEnd').value = campLocalInput(new Date(start.getTime() + 3600000));
    document.getElementById('campIncludeInvited').checked = false;
    document.getElementById('campStartMode').value = 'now';
    document.getElementById('campStartAt').value = '';
    document.getElementById('campStopBy').value = '';
    document.getElementById('campStartAtWrap').hidden = true;
    document.getElementById('campBatch').checked = false;
    document.getElementById('campBatchMode').value = 'per_variant';
    document.getElementById('campBatchSize').value = '300';
    document.getElementById('campBatchDelay').value = '24';
    document.getElementById('campBatchFields').hidden = true;
    resetCampVariants();
    refreshCampBatchUi();

    if (camp) fillCampaignWizard(camp);

    renderCampSenderRows();
    if (camp) applyCampSenders(camp.senders || []);
    loadCampaignSegments();
    if (!deliverabilityData) loadDeliverability();
    else refreshCampDomainWarn();

    var tzHint = document.getElementById('campTzHint');
    if (tzHint) {
      tzHint.textContent = 'Event times are in your local timezone (' +
        ((Intl.DateTimeFormat().resolvedOptions().timeZone) || 'UTC') +
        '). The calendar invite itself uses the timezone field above.';
    }
    refreshTimeLimits();
    refreshTimeHints();

    openModal('newCampaign');
  }

  /**
   * Save the builder over an existing, not-yet-started campaign. Optional fields the builder left
   * empty are sent as null so they are really cleared. A future start goes through /schedule, which
   * owns that validation; switching back to "start when I press Begin" returns it to a draft.
   */
  function saveCampaignEdits(btn, body, startMode, scheduledStartAt, sendByAt) {
    var id = editingCampaignId;
    delete body.status;
    body.sessionId = body.sessionId || null;
    body.zoomUserId = body.zoomUserId || null;
    if (!body.copyVariants) body.copyVariants = null;
    if (!body.eventBatchSize) {
      body.eventBatchSize = null;
      body.batchDelayMinutes = null;
      body.batchSizeMode = null;
    }
    if (startMode === 'later') {
      delete body.sendByAt;
    } else {
      body.sendByAt = sendByAt === undefined ? null : sendByAt;
      if (editingCampaignStatus === 'scheduled') {
        body.status = 'draft';
        body.scheduledStartAt = null;
      }
    }

    var done = function (message, kind) {
      closeModal('newCampaign');
      toast(message, kind || 'success');
      editingCampaignId = null;
      loadCampaigns();
      if (currentCampaignId === id && !document.getElementById('campaignDetail').hidden) openCampaignDetail(id);
    };

    withBusy(btn, api('/api/campaigns/' + encodeURIComponent(id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }))
      .then(function () {
        if (startMode !== 'later') {
          done('Campaign saved');
          return null;
        }
        var sched = { startAt: scheduledStartAt };
        if (sendByAt !== undefined) sched.sendByAt = sendByAt;
        return api('/api/campaigns/' + encodeURIComponent(id) + '/schedule', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(sched)
        })
          .then(function () { done('Campaign saved and scheduled'); })
          .catch(function (e) { done('Saved, but could not schedule: ' + e.message, 'error'); });
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  /** Copy a stored campaign into the builder's fields (everything but the sender rows and groups). */
  function fillCampaignWizard(camp) {
    var ev = camp.event || {};
    document.getElementById('campName').value = camp.name || '';
    ensureOption(document.getElementById('campList'), camp.listId, 'Current list');
    document.getElementById('campSummary').value = ev.summary || '';
    setRichTextareaValue('campDesc', ev.description || '', false);
    if (ev.timeZone) setCampTimeZone(ev.timeZone);
    document.getElementById('campStart').value = campEventInput(ev.start);
    document.getElementById('campEnd').value = campEventInput(ev.end);
    ensureOption(document.getElementById('campSession'), camp.sessionId, 'Linked call');
    ensureOption(document.getElementById('campZoomHost'), camp.zoomUserId, zoomAccountLabel(camp.zoomUserId || ''));
    document.getElementById('campIncludeInvited').checked = !!camp.includeAlreadyInvited;

    var later = camp.status === 'scheduled' && !!camp.scheduledStartAt;
    document.getElementById('campStartMode').value = later ? 'later' : 'now';
    document.getElementById('campStartAt').value = later ? campLocalInput(new Date(camp.scheduledStartAt)) : '';
    document.getElementById('campStartAtWrap').hidden = !later;
    document.getElementById('campStopBy').value = camp.sendByAt ? campLocalInput(new Date(camp.sendByAt)) : '';

    var batching = !!camp.eventBatchSize;
    document.getElementById('campBatch').checked = batching;
    // Same reading as the rounds editor: rounds saved before the mode existed were per account.
    document.getElementById('campBatchMode').value =
      camp.batchSizeMode === 'per_account' || (batching && !camp.batchSizeMode) ? 'per_account' : 'per_variant';
    document.getElementById('campBatchSize').value = String(camp.eventBatchSize || 300);
    document.getElementById('campBatchDelay').value = String(
      camp.batchDelayMinutes === undefined ? 24 : Math.round(camp.batchDelayMinutes / 60)
    );
    document.getElementById('campBatchFields').hidden = !batching;

    var variants = camp.copyVariants || [];
    var variantA = variants.filter(function (v) { return v.id === 'A'; })[0];
    campCopyVariants = variants.filter(function (v) { return v.id !== 'A'; }).map(function (v) {
      return { id: v.id, summary: v.summary || '', description: v.description || '', registrationUrl: v.registrationUrl || '' };
    });
    document.getElementById('campVariantsOn').checked = campCopyVariants.length > 0;
    document.getElementById('campVariantALink').value = (variantA && variantA.registrationUrl) || '';
    renderCampVariants();
    refreshCampBatchUi();
  }

  function saveCampaign(btn) {
    var name = document.getElementById('campName').value.trim();
    var summary = document.getElementById('campSummary').value.trim();
    var listId = document.getElementById('campList').value;
    var start = document.getElementById('campStart').value;
    var end = document.getElementById('campEnd').value;

    clearFieldErrors(document.getElementById('newCampaign'));
    if (!name) { fieldFail('campName', 'Give this campaign a name'); return; }
    if (!listId) { fieldFail('campList', 'Pick a contact list'); return; }
    if (!summary) { fieldFail('campSummary', 'Add a subject line'); return; }
    if (!start) { fieldFail('campStart', 'Add when the event starts'); return; }
    if (!end) { fieldFail('campEnd', 'Add when the event ends'); return; }
    if (new Date(end).getTime() <= new Date(start).getTime()) { fieldFail('campEnd', 'The event must end after it starts'); return; }

    var senders = [];
    var shareTotal = 0;
    var shareValues = [];
    var badSender = false;
    checkedCampSenderRows().forEach(function (row) {
      var share = campSenderPercent(row);
      if (share < 1) { badSender = true; return; }
      var s = { connectionId: row.dataset.conn, enabled: true, priority: 5, share: share };
      var quota = Number(row.querySelector('[data-quota]').value);
      if (Number.isFinite(quota) && quota > 0) s.quota = Math.floor(quota);
      senders.push(s);
      shareTotal += share;
      shareValues.push(share);
    });
    if (badSender) {
      fieldFail('campSenders', 'Give each checked account at least 1%, or uncheck it');
      return;
    }
    if (!senders.length) { fieldFail('campSenders', 'Pick at least one Google account to send from'); return; }
    if (shareTotal !== 100) {
      fieldFail('campSenders', 'The account split must add up to 100% — use Split evenly to reset it');
      return;
    }
    var evenSplit = Math.min.apply(null, shareValues) > 0 &&
      Math.max.apply(null, shareValues) - Math.min.apply(null, shareValues) <= 1;

    var segments = $$('[data-seg]', document.getElementById('campSegments'))
      .filter(function (c) { return c.checked; })
      .map(function (c) { return c.dataset.seg; });

    // Start and stop are read up front: the old code returned early for "right away" and never
    // looked at the stop time at all, so the deadline was silently dropped.
    var startMode = document.getElementById('campStartMode').value;
    var startAtRaw = document.getElementById('campStartAt').value;
    var stopRaw = document.getElementById('campStopBy').value;

    var scheduledStartAt;
    var sendByAt;
    if (startMode === 'later') {
      if (!startAtRaw) { fieldFail('campStartAt', 'Pick a start time, or choose "As soon as I press Begin sending"'); return; }
      scheduledStartAt = new Date(startAtRaw).getTime();
      if (!Number.isFinite(scheduledStartAt) || scheduledStartAt <= Date.now()) {
        fieldFail('campStartAt', 'The start time must be in the future');
        return;
      }
    }
    if (stopRaw) {
      sendByAt = new Date(stopRaw).getTime();
      if (!Number.isFinite(sendByAt) || sendByAt <= Date.now()) {
        fieldFail('campStopBy', 'The stop time must be in the future');
        return;
      }
      if (scheduledStartAt !== undefined && sendByAt <= scheduledStartAt) {
        fieldFail('campStopBy', 'The stop time must be after the start time');
        return;
      }
    }

    var body = {
      name: name,
      status: 'draft',
      listId: listId,
      segments: segments,
      sessionId: document.getElementById('campSession').value || undefined,
      zoomUserId: document.getElementById('campZoomHost').value || undefined,
      event: {
        summary: summary,
        description: document.getElementById('campDesc').value.trim() || undefined,
        start: start,
        end: end,
        timeZone: document.getElementById('campTz').value.trim() || 'UTC'
      },
      senders: senders,
      distribution: { mode: evenSplit ? 'even' : 'weighted' },
      includeAlreadyInvited: document.getElementById('campIncludeInvited').checked,
      sendByAt: sendByAt
    };

    var batching = document.getElementById('campBatch').checked;
    if (batching) {
      var batchSize = Number(document.getElementById('campBatchSize').value);
      var batchHours = Number(document.getElementById('campBatchDelay').value);
      if (!Number.isFinite(batchSize) || batchSize < 1 || batchSize > 1000) {
        fieldFail('campBatchSize', 'People per round must be between 1 and 1,000');
        return;
      }
      if (!Number.isFinite(batchHours) || batchHours < 0) {
        fieldFail('campBatchDelay', 'The wait between rounds must be zero or more');
        return;
      }
      body.eventBatchSize = Math.floor(batchSize);
      body.batchDelayMinutes = Math.round(batchHours * 60);
      body.batchSizeMode = document.getElementById('campBatchMode').value === 'per_account' ? 'per_account' : 'per_variant';
    }

    if (document.getElementById('campVariantsOn').checked) {
      syncCampVariantsFromInputs();
      if (!campCopyVariants.length) {
        toast('Add at least one alternate variant, or turn copy variants off', 'error');
        return;
      }
      for (var vi = 0; vi < campCopyVariants.length; vi++) {
        if (!String(campCopyVariants[vi].summary || '').trim()) {
          toast('Variant ' + campCopyVariants[vi].id + ' needs a subject', 'error');
          return;
        }
        var variantLink = String(campCopyVariants[vi].registrationUrl || '').trim();
        if (variantLink && !isHttpUrl(variantLink)) {
          toast('Variant ' + campCopyVariants[vi].id + ' needs an http(s) registration link, or leave it blank', 'error');
          return;
        }
      }
      var variantALink = document.getElementById('campVariantALink').value.trim();
      if (variantALink && !isHttpUrl(variantALink)) {
        fieldFail('campVariantALink', 'Use a full link starting with https://, or leave it blank');
        return;
      }
      body.copyVariants = [{
        id: 'A',
        summary: summary,
        description: body.event.description,
        registrationUrl: variantALink || undefined
      }].concat(campCopyVariants.map(function (v) {
        var link = String(v.registrationUrl || '').trim();
        return {
          id: v.id,
          summary: String(v.summary).trim(),
          description: String(v.description || '').trim() || undefined,
          registrationUrl: link || undefined
        };
      }));
    }

    if (editingCampaignId) {
      saveCampaignEdits(btn, body, startMode, scheduledStartAt, sendByAt);
      return;
    }

    withBusy(btn, api('/api/campaigns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
      .then(function (r) {
        var created = r && r.campaign;

        // Scheduled: hand the start time to the scheduler. The stop time is already on the campaign,
        // so even a failed scheduling call leaves the draft bounded.
        if (startMode !== 'later' || !created) {
          closeModal('newCampaign');
          toast(sendByAt ? 'Campaign created — it will stop on ' + prettyDateZ(sendByAt) : 'Campaign created', 'success');
          loadCampaigns();
          return null;
        }

        var sched = { startAt: scheduledStartAt };
        if (sendByAt !== undefined) sched.sendByAt = sendByAt;

        return api('/api/campaigns/' + created.id + '/schedule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sched) })
          .then(function () {
            closeModal('newCampaign');
            toast('Campaign scheduled', 'success');
            loadCampaigns();
          })
          .catch(function (e) {
            closeModal('newCampaign');
            toast('Saved as a draft — could not schedule: ' + e.message, 'error');
            loadCampaigns();
          });
      })
      .catch(function (e) {
        if (e.details) showServerFieldErrors(e, CAMPAIGN_FIELD_MAP, document.getElementById('newCampaign'));
        else toast(e.message, 'error');
      });
  }

  /** Server validation paths → builder inputs (see fieldErrors.js; longest prefix wins). */
  var CAMPAIGN_FIELD_MAP = {
    name: 'campName',
    listId: 'campList',
    segments: 'campSegments',
    'event.summary': 'campSummary',
    'event.description': 'campDesc',
    'event.start': 'campStart',
    'event.end': 'campEnd',
    'event.timeZone': 'campTz',
    event: 'campStart',
    copyVariants: 'campVariantALink',
    senders: 'campSenders',
    sendByAt: 'campStopBy',
    scheduledStartAt: 'campStartAt',
    eventBatchSize: 'campBatchSize',
    batchDelayMinutes: 'campBatchDelay',
    sessionId: 'campSession',
    zoomUserId: 'campZoomHost'
  };

  var scheduleCampaignId = null;
  var deadlineCampaignId = null;
  var campRoundsCampaignId = null;

  function openCampSchedule(id) {
    scheduleCampaignId = id;
    var camp = campaignData.filter(function (c) { return c.id === id; })[0];

    var start = new Date(Date.now() + 3600000);
    start.setMinutes(0, 0, 0);
    document.getElementById('campScheduleStart').value = campLocalInput(start);
    document.getElementById('campScheduleStop').value = camp && camp.sendByAt ? campLocalInput(new Date(camp.sendByAt)) : '';
    refreshTimeLimits();
    refreshTimeHints();
    openModal('campScheduleModal');
  }

  function saveCampSchedule(btn) {
    if (!scheduleCampaignId) return;
    var start = document.getElementById('campScheduleStart').value;
    var stop = document.getElementById('campScheduleStop').value;
    if (!start) { toast('Pick a start time', 'error'); return; }

    var body = { startAt: new Date(start).getTime() };
    if (stop) body.sendByAt = new Date(stop).getTime();

    withBusy(btn, api('/api/campaigns/' + scheduleCampaignId + '/schedule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
      .then(function () {
        closeModal('campScheduleModal');
        toast('Campaign scheduled', 'success');
        scheduleCampaignId = null;
        loadCampaigns();
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function openCampDeadline(id) {
    var camp = campaignData.filter(function (c) { return c.id === id; })[0];
    deadlineCampaignId = id;
    document.getElementById('campDeadlineAt').value = camp && camp.sendByAt ? campLocalInput(new Date(camp.sendByAt)) : '';
    refreshTimeLimits();
    refreshTimeHints();
    openModal('campDeadlineModal');
  }

  function saveCampDeadline(btn) {
    if (!deadlineCampaignId) return;
    var raw = document.getElementById('campDeadlineAt').value;
    var body = { sendByAt: raw ? new Date(raw).getTime() : null };
    var id = deadlineCampaignId;

    withBusy(btn, api('/api/campaigns/' + id + '/deadline', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
      .then(function () {
        closeModal('campDeadlineModal');
        toast(raw ? 'Stop time saved' : 'Stop time removed', 'success');
        deadlineCampaignId = null;
        loadCampaigns();
        if (currentCampaignId === id) openCampaignDetail(id);
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function refreshCampRoundsModal() {
    var enabled = document.getElementById('campRoundsEnabled').checked;
    var fields = document.getElementById('campRoundsFields');
    if (fields) fields.hidden = !enabled;
    var modeEl = document.getElementById('campRoundsMode');
    var mode = modeEl ? modeEl.value : 'per_variant';
    var camp = campaignData.filter(function (c) { return c.id === campRoundsCampaignId; })[0];
    var variants = camp && camp.copyVariants && camp.copyVariants.length ? camp.copyVariants.length : 1;
    var modeWrap = document.getElementById('campRoundsModeWrap');
    if (modeWrap) modeWrap.hidden = variants <= 1;
    var label = document.getElementById('campRoundsSizeLabel');
    if (label) label.textContent = roundsSizeLabel(mode, variants);
    var hint = document.getElementById('campRoundsHint');
    if (!hint) return;
    if (!enabled) {
      hint.textContent = ROUNDS_OFF_TEXT;
      return;
    }
    var size = Math.max(1, Math.min(1000, Math.floor(Number(document.getElementById('campRoundsSize').value) || 300)));
    var hours = Math.max(0, Number(document.getElementById('campRoundsDelay').value) || 0);
    hint.textContent = roundsDescription(mode, size, variants, hours) + ' Max per day still applies.' +
      ' Saving restarts the wait; the next round goes out the next time the campaign runs.';
  }

  function openCampRounds(id) {
    var camp = campaignData.filter(function (c) { return c.id === id; })[0];
    if (!camp) return;
    campRoundsCampaignId = id;
    var enabled = !!camp.eventBatchSize;
    document.getElementById('campRoundsEnabled').checked = enabled;
    document.getElementById('campRoundsMode').value =
      camp.batchSizeMode === 'per_account' || (enabled && !camp.batchSizeMode) ? 'per_account' : 'per_variant';
    document.getElementById('campRoundsSize').value = String(camp.eventBatchSize || 300);
    document.getElementById('campRoundsDelay').value = String(
      camp.batchDelayMinutes === undefined ? 24 : Math.round(camp.batchDelayMinutes / 60),
    );
    refreshCampRoundsModal();
    openModal('campRoundsModal');
  }

  function saveCampRounds(btn) {
    var id = campRoundsCampaignId;
    if (!id) return;
    var enabled = document.getElementById('campRoundsEnabled').checked;
    var body;
    if (enabled) {
      var size = Number(document.getElementById('campRoundsSize').value);
      var hours = Number(document.getElementById('campRoundsDelay').value);
      if (!Number.isFinite(size) || size < 1 || size > 1000) {
        toast('People per round must be between 1 and 1,000', 'error');
        return;
      }
      if (!Number.isFinite(hours) || hours < 0) {
        toast('The wait between rounds must be zero or more', 'error');
        return;
      }
      body = {
        eventBatchSize: Math.floor(size),
        batchDelayMinutes: Math.round(hours * 60),
        batchSizeMode: document.getElementById('campRoundsMode').value === 'per_account' ? 'per_account' : 'per_variant',
        resetBatchTimers: true,
      };
    } else {
      body = { eventBatchSize: null, batchDelayMinutes: null, batchSizeMode: null };
    }

    withBusy(btn, api('/api/campaigns/' + id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }))
      .then(function () {
        closeModal('campRoundsModal');
        toast(enabled ? 'Sending rounds saved' : 'Sending rounds turned off — sending all at once', 'success');
        campRoundsCampaignId = null;
        loadCampaigns();
        if (currentCampaignId === id) openCampaignDetail(id);
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  var campZoomId = null;

  function openCampZoomHost(id) {
    campZoomId = id;
    var camp = campaignData.filter(function (c) { return c.id === id; })[0];

    var sel = document.getElementById('campZoomSelect');
    sel.innerHTML = '<option value="">Not set</option>' + zoomAccountOptions(camp && camp.zoomUserId);
    if (camp && camp.zoomUserId) sel.value = camp.zoomUserId;

    document.getElementById('campZoomNote').textContent = zoomAccounts.length
      ? 'The chosen host is stamped onto this campaign\'s linked video call, so attendance is read from it.'
      : 'No Zoom account is connected yet. Use Connect Zoom, then pick it here.';
    document.getElementById('campZoomConnect').href = '/oauth/zoom/start?campaignId=' + encodeURIComponent(id);

    openModal('campZoomModal');
  }

  function saveCampZoomHost(btn) {
    if (!campZoomId) return;
    var value = document.getElementById('campZoomSelect').value || null;
    var id = campZoomId;

    withBusy(btn, api('/api/campaigns/' + id + '/zoom', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ zoomUserId: value })
    }))
      .then(function () {
        closeModal('campZoomModal');
        toast(value ? 'Zoom host saved' : 'Zoom host cleared', 'success');
        campZoomId = null;
        loadCampaigns();
        if (currentCampaignId === id) openCampaignDetail(id);
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function openCampaignDetail(id, tab) {
    currentCampaignId = id;
    currentCampaign = null;
    currentCampaignPlan = null;
    currentCampaignStats = null;
    currentCampaignVerification = null;
    campaignDetailTab = tab === 'people' ? 'people' : 'overview';
    if (crmTabState.campaignId !== id) crmTabState = newCrmState(id, CRM_TAB_LIMIT);
    document.getElementById('campaignDetailBody').innerHTML = skeletonCards(1);
    openModal('campaignDetail');
    return Promise.all([
      api('/api/campaigns/' + id),
      api('/api/campaigns/' + id + '/plan'),
      api('/api/campaigns/' + id + '/stats').catch(function () { return null; })
    ])
      .then(function (r) {
        currentCampaign = r[0].campaign;
        currentCampaignPlan = r[1];
        currentCampaignStats = r[2] && r[2].stats;
        currentCampaignVerification = r[2] && r[2].verification;
        renderCampaignDetail(currentCampaign, currentCampaignPlan, currentCampaignStats);
        if (campaignDetailTab === 'people') loadCampaignCrmTab();
      })
      .catch(function (e) {
        document.getElementById('campaignDetailBody').innerHTML = '<p class="muted">' + esc(e.message) + '</p>';
      });
  }

  function campaignVariantsFor(c) {
    if (c.copyVariants && c.copyVariants.length) return c.copyVariants;
    return [{ id: 'A', summary: c.event.summary, description: c.event.description }];
  }

  function campaignVariantsHtml(c) {
    var variants = campaignVariantsFor(c);
    var testable = c.status !== 'completed' && c.status !== 'ended';
    var cards = variants.map(function (v) {
      return '<div class="camp-variant">' +
        '<div class="field__label-row"><span class="field__label">Variant ' + esc(v.id) + '</span>' +
        (testable ? '<button class="btn btn--ghost btn--sm" data-test-variant="' + esc(v.id) + '">Send test copy</button>' : '') +
        '</div>' +
        '<div><strong>' + esc(v.summary) + '</strong></div>' +
        (v.description ? '<div class="muted rich-preview">' + richValueToHtml(v.description) + '</div>' : '') +
        (v.registrationUrl
          ? '<div class="muted" title="' + esc(v.registrationUrl) + '">Registration link: ' + esc(linkLabel(v.registrationUrl)) + '</div>'
          : '') +
        '</div>';
    }).join('');
    var editable = campaignFullyEditable(c);
    return '<div class="field__label-row"><h3 class="detail__sub" style="margin:0">Copy' +
      (variants.length > 1 ? ' variants' : '') + '</h3>' +
      (editable
        ? '<span><button class="btn btn--ghost btn--sm" data-edit-copy>Edit copy</button>' +
          '<button class="btn btn--outline btn--sm" data-edit-campaign>Edit campaign</button></span>'
        : '') +
      '</div>' + cards +
      '<p class="muted">' + (variants.length > 1 ? 'Each variant creates its own calendar event. ' : '') +
      'A test copy is a real calendar invite marked [TEST]; it never enters the queue or stats.</p>';
  }

  /**
   * What to tell the operator about a campaign's pace. A draft has nothing frozen and no queue yet,
   * so it needs its own wording — the "check Sending accounts" line is only true once a campaign is
   * actually running. Before this, every not-yet-started campaign was told to go and debug its
   * sending accounts, which was the wrong diagnosis entirely.
   */
  function campaignPlanText(c, plan) {
    var total = plan && plan.total ? plan.total : 0;
    var days = plan && plan.totalDays ? plan.totalDays : 0;
    var dayWord = days === 1 ? 'day' : 'days';
    var counts = c.counts || { total: 0, sent: 0, pending: 0, failed: 0 };

    // Terminal states first: their pace no longer means anything, so they must not fall through to
    // the running/draft wording below.
    if (c.status === 'ended') {
      return 'Ended on purpose. <strong>' + counts.sent + '</strong> ' + (counts.sent === 1 ? 'person was' : 'people were') + ' invited' +
        (counts.pending
          ? ', and <strong>' + counts.pending + '</strong> ' + (counts.pending === 1 ? 'was' : 'were') + ' never invited — they stay uninvited, so a new campaign would pick them up.'
          : ', and nobody was left out.');
    }

    if (c.status === 'completed') {
      return 'Finished — everyone in the audience has been invited.';
    }

    // Whether the pace reaches everyone before the stop time. The server computes this against
    // timestamps (`plan.byDeadline`); doing the date maths here put a deadline late in the local
    // evening on the next UTC day and made the warning wrong by one.
    var shortfall = (c.sendByAt && plan && plan.byDeadline !== null && plan.byDeadline !== undefined && plan.total)
      ? plan.total - plan.byDeadline
      : 0;

    // A scheduled campaign has no frozen audience yet, so its pace is a projection, not progress.
    if (c.status === 'scheduled') {
      var scheduled = 'Scheduled to start ' +
        (c.scheduledStartAt ? esc(prettyDateZ(c.scheduledStartAt)) : 'a time that has not been set') +
        (c.sendByAt ? ', stopping ' + esc(prettyDateZ(c.sendByAt)) : '') +
        '. Nobody is invited before then, and the audience is fixed at that moment.';
      if (shortfall > 0) {
        scheduled += ' At this pace only about <strong>' + plan.byDeadline + '</strong> of <strong>' + total +
          '</strong> would go out before the stop time.';
      }
      return scheduled;
    }

    if (shortfall > 0) {
      return 'At this pace only about <strong>' + plan.byDeadline + '</strong> of <strong>' + total +
        '</strong> will go out before the stop time (' + esc(prettyDate(c.sendByAt)) +
        '). Raise the account limits or move the stop time.';
    }

    if (c.status === 'draft') {
      if (!total) {
        return 'Not started yet, and this list has nobody to invite. Either everyone has already been invited, or the list has not been sorted into groups yet.';
      }
      if (!days) {
        return 'Not started yet. <strong>' + total + '</strong> are ready to invite, but nothing can send at the moment — check the <strong>Sending limits</strong> page.';
      }
      return 'Not started yet. <strong>' + total + '</strong> ' + (total === 1 ? 'person' : 'people') +
        ' are ready to invite — about <strong>' + days + '</strong> ' + dayWord + ', done by ' + esc(prettyDate(plan.finishDate)) + '.';
    }

    if (days) {
      return 'At this pace it will finish in about <strong>' + days + '</strong> ' + dayWord +
        ' — around ' + plan.dailyCapacity + ' a day, done by ' + esc(prettyDate(plan.finishDate)) + '.';
    }
    return 'Nothing can send right now — check the <strong>Sending limits</strong> page. An account may be paused, resting, or outside its sending hours.';
  }

  /**
   * Describe the bulk-round shape separately from the daily-cap estimate: the operator needs to see
   * whether 300 means "per variant event" or "total per account" before they approve the campaign.
   */
  function campaignBatchText(c) {
    if (!c.eventBatchSize) return '';
    var variants = c.copyVariants && c.copyVariants.length ? c.copyVariants.length : 1;
    var mode = c.batchSizeMode === 'per_variant' ? 'per_variant' : 'per_account';
    var hours = c.batchDelayMinutes ? c.batchDelayMinutes / 60 : 0;
    return '<p class="muted">Sending in rounds: ' + esc(roundsDescription(mode, c.eventBatchSize, variants, hours)) + '</p>';
  }

  function renderCampaignDetail(c, plan, stats) {
    currentCampaign = c;
    document.getElementById('campaignDetailTitle').textContent = c.name;
    var counts = c.counts || { total: 0, sent: 0, pending: 0, failed: 0 };

    var planText = campaignPlanText(c, plan);

    var percents = campSharePercents(c.senders);
    var rows = (c.perSender || []).map(function (p) {
      var share = p.enabled && percents[p.connectionId] !== undefined ? percents[p.connectionId] + '%' : '—';
      var perNext = p.nextBatchAt || (c.eventBatchSize ? c.nextBatchAt : undefined);
      var batchLive = c.eventBatchSize && (c.status === 'active' || c.status === 'paused');
      var nextRound = batchLive
        ? (perNext && perNext > Date.now() ? prettyDate(perNext) : 'Due now')
        : '—';
      return '<tr><td>' + esc(connName(p.connectionId)) + '</td><td>' + share + '</td><td>' + p.sent + '</td><td>' + p.queued +
        '</td><td>' + p.failed + '</td><td>' + esc(nextRound) + '</td><td>' + (p.enabled ? 'yes' : 'no') + '</td></tr>';
    }).join('');

    var tabs = [
      { id: 'overview', label: 'Overview', count: '' },
      { id: 'people', label: 'People', count: counts.total }
    ];
    var tabBar = '<div class="session-tabs" role="tablist">' + tabs.map(function (tab) {
      var active = campaignDetailTab === tab.id;
      var count = tab.count !== '' && tab.count !== undefined
        ? ' <span class="session-tab__count">' + tab.count + '</span>'
        : '';
      return '<button type="button" class="session-tab' + (active ? ' is-active' : '') +
        '" data-campaign-tab="' + tab.id + '" role="tab" aria-selected="' + (active ? 'true' : 'false') + '">' +
        tab.label + count + '</button>';
    }).join('') + '</div>';

    var overview =
      '<div class="summary">' +
        '<div class="summary__item"><span class="summary__value">' + fmtCount(counts.total) + '</span><span class="summary__label">people</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + fmtCount(counts.sent) + '</span><span class="summary__label">sent</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + fmtCount(counts.pending) + '</span><span class="summary__label">still waiting</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + fmtCount(counts.failed) + '</span><span class="summary__label">didn\'t go through</span></div>' +
      '</div>' +
      '<p class="muted">' + planText + '</p>' +
      campaignBatchText(c) +
      campaignVariantsHtml(c) +
      (c.lastError ? '<p class="muted" style="color:var(--danger)">' + esc(c.lastError) + '</p>' : '') +
      '<h3 class="detail__sub">Progress by account</h3>' +
      '<table class="map"><thead><tr><th>Account</th><th>Share</th><th>Sent</th><th>Waiting</th><th>Couldn\'t send</th><th>Next round</th><th>On</th></tr></thead><tbody>' +
        (rows || '<tr><td colspan="7" class="muted">Nothing sent yet.</td></tr>') + '</tbody></table>' +
      campaignStatsHtml(stats) +
      campaignVerificationHtml(currentCampaignVerification);

    var peopleContent;
    if (crmTabState.error) {
      peopleContent = '<p class="muted">' + esc(crmTabState.error) + '</p>';
    } else if (crmTabState.data && crmTabState.campaignId === c.id) {
      peopleContent = crmHtml(crmTabState.data, 'tab', crmTabState);
    } else {
      peopleContent = '<p class="muted">Loading people…</p>';
    }

    var sendNotice = campaignSendNotice && campaignSendNotice.id === c.id
      ? '<div class="invite-result invite-result--error" role="alert" style="margin:0.75rem 0 0">' +
          esc(campaignSendNotice.text) + '</div>'
      : '';
    var failedNotice = counts.failed
      ? '<div class="crm-warning" style="margin-top:0.75rem">' + counts.failed + ' invitation' +
          (counts.failed === 1 ? '' : 's') + " didn't go through. " +
          '<button type="button" class="link-btn" data-open-crm-failed>See who failed and why</button></div>'
      : '';

    document.getElementById('campaignDetailBody').innerHTML =
      '<div class="conn__head">' + campStatusChip(c.status) +
        '<span class="chip chip--neutral">' + esc(splitLabel(c.senders)) + '</span>' +
        '<span class="chip chip--neutral">' + esc(campListName(c.listId)) + '</span>' +
        (c.includeAlreadyInvited ? '<span class="chip chip--warning">includes repeat invitations</span>' : '') +
        campStartChip(c) +
        (c.zoomUserId ? '<span class="chip chip--neutral">Zoom host: ' + esc(zoomAccountLabel(c.zoomUserId)) + '</span>' : '') +
        (c.sendByAt ? '<span class="chip chip--neutral">Stop by ' + esc(prettyDateZ(c.sendByAt)) + '</span>' : '') + '</div>' +
      sendNotice +
      failedNotice +
      tabBar +
      (campaignDetailTab === 'people'
        ? '<div data-crm-scope="tab" id="crmTabRoot">' + peopleContent + '</div>'
        : overview);
  }

  /* ---- Campaign CRM renderers ---- */
  function crmStateFor(scope) {
    return scope === 'full' ? crmFullState : crmTabState;
  }

  function crmQueryString(state, overrides) {
    var params = new URLSearchParams();
    var query = Object.assign({}, state.query, overrides || {});
    ['q', 'rsvp', 'zoom', 'send', 'sender', 'variant', 'followUp', 'sort'].forEach(function (key) {
      if (query[key]) params.set(key, query[key]);
    });
    params.set('offset', query.offset || 0);
    params.set('limit', query.limit || 50);
    return params.toString();
  }

  function crmRsvpLabel(value) {
    if (value === 'accepted') return 'Yes';
    if (value === 'declined') return 'No';
    if (value === 'tentative') return 'Maybe';
    if (value === 'needsAction') return 'No reply';
    return 'Not sent';
  }

  var CRM_REPLY_CHOICES = [
    { value: 'accepted', label: 'Yes', summaryKey: 'accepted' },
    { value: 'tentative', label: 'Maybe', summaryKey: 'tentative' },
    { value: 'declined', label: 'No', summaryKey: 'declined' },
    { value: 'no_reply', label: 'No reply', summaryKey: 'noReply' },
    { value: 'none', label: 'Not sent', summaryKey: 'none' }
  ];

  function crmReplyValues(value) {
    var chosen = String(value || '').split(',').map(function (part) {
      return part.trim();
    });
    return CRM_REPLY_CHOICES.map(function (choice) { return choice.value; }).filter(function (choice) {
      return chosen.indexOf(choice) !== -1;
    });
  }

  function crmReplyQuery(values) {
    return CRM_REPLY_CHOICES.map(function (choice) { return choice.value; }).filter(function (choice) {
      return values.indexOf(choice) !== -1;
    }).join(',');
  }

  function crmReplyCheckboxesHtml(summary, selected, attribute) {
    var chosen = crmReplyValues(selected);
    var counts = summary && summary.rsvp ? summary.rsvp : {};
    return '<div class="daychks crm-reply__choices">' + CRM_REPLY_CHOICES.map(function (choice) {
      var count = counts[choice.summaryKey];
      return '<label class="daychk"><input type="checkbox" ' + attribute + '="' + choice.value + '"' +
        (chosen.indexOf(choice.value) !== -1 ? ' checked' : '') + ' />' +
        '<span>' + esc(choice.label) +
        (typeof count === 'number' ? ' (' + count + ')' : '') + '</span></label>';
    }).join('') + '</div>';
  }

  function crmReplyPresetsHtml(attribute) {
    return '<div class="crm-reply__presets">' +
      '<button type="button" class="link-btn" ' + attribute + '="yes-maybe">Yes + Maybe</button>' +
      '<button type="button" class="link-btn" ' + attribute + '="yes">Yes only</button>' +
      '<button type="button" class="link-btn" ' + attribute + '="clear">Clear</button>' +
      '</div>';
  }

  function crmFollowUpLabel(value) {
    if (value === 'todo') return 'To contact';
    if (value === 'contacted') return 'Contacted';
    if (value === 'done') return 'Done';
    return 'None';
  }

  function crmZoomLabel(value) {
    if (value === 'attended') return 'Attended';
    if (value === 'partial') return 'Brief visit';
    if (value === 'didnt_join') return "Didn't join";
    if (value === 'walk_in') return 'Walk-in';
    if (value === 'not_tracked') return 'Not tracked';
    return 'Not invited';
  }

  function crmSendLabel(value) {
    if (value === 'sent') return 'Sent';
    if (value === 'failed') return 'Failed';
    if (value === 'walk_in') return 'Walk-in';
    return 'Waiting';
  }

  function crmChip(label, tone) {
    return '<span class="chip chip--' + tone + '">' + esc(label) + '</span>';
  }

  function crmRsvpChip(row) {
    if (row.rsvp === 'accepted') return crmChip('Yes', 'success');
    if (row.rsvp === 'declined') return crmChip('No', 'danger');
    if (row.rsvp === 'tentative') return crmChip('Maybe', 'warning');
    if (row.rsvp === 'needsAction') return crmChip('No reply', 'neutral');
    return crmChip('Not sent', 'neutral');
  }

  function crmVerificationChip(row) {
    var v = row.verification;
    if (!v) return crmChip('Not checked', 'neutral');
    var title = (v.reasons || []).join(', ');
    var label = v.result === 'deliverable'
      ? 'Deliverable'
      : v.result === 'undeliverable'
        ? 'Undeliverable'
        : v.result === 'do_not_send'
          ? 'Do not send'
          : v.result === 'catch_all'
            ? 'Catch-all'
            : 'Unknown';
    var tone = v.result === 'deliverable'
      ? 'success'
      : v.result === 'undeliverable' || v.result === 'do_not_send'
        ? 'danger'
        : v.result === 'catch_all'
          ? 'warning'
          : 'neutral';
    return '<span class="chip chip--' + tone + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(label) + '</span>';
  }

  function crmZoomChip(row) {
    if (row.zoom === 'attended') return crmChip('Attended', 'success');
    if (row.zoom === 'partial') return crmChip('Brief visit', 'warning');
    if (row.zoom === 'didnt_join') return crmChip("Didn't join", 'danger');
    if (row.zoom === 'walk_in') return crmChip('Walk-in', 'warning');
    if (row.zoom === 'not_tracked') return crmChip('Not tracked', 'neutral');
    return crmChip('Not invited', 'neutral');
  }

  function crmFollowUpChip(row) {
    var status = row.note && row.note.followUp ? row.note.followUp : 'none';
    if (status === 'todo') return crmChip('To contact', 'warning');
    if (status === 'contacted') return crmChip('Contacted', 'neutral');
    if (status === 'done') return crmChip('Done', 'success');
    return crmChip('None', 'neutral');
  }

  function crmSendChip(row) {
    if (row.sendStatus === 'failed') return crmChip('Failed', 'danger');
    if (row.sendStatus === 'pending') return crmChip('Waiting', 'warning');
    if (row.sendStatus === 'walk_in') return crmChip('Walk-in', 'warning');
    return crmChip('Sent', 'neutral');
  }

  function crmSendErrorText(error) {
    if (!error) return '';
    // The backend already has a specific service-account message; keep it rather than
    // rewriting it as an OAuth reconnect.
    if (/service account/i.test(error)) return error;
    if (/invalid_grant/i.test(error)) return 'Google authorization expired — reconnect this account';
    return error;
  }

  function crmGoogleReconnectHtml(row) {
    if (!row.connectionId || !row.sendError || !/invalid_grant/i.test(row.sendError)) return '';
    return '<p class="crm-reconnect"><a class="link-btn" href="/oauth/google/start?connectionId=' +
      encodeURIComponent(row.connectionId) + '">Reconnect Google</a>' +
      ' <span class="muted">If this is a service account, check its key and domain-wide delegation.</span></p>';
  }

  function crmPersonName(row) {
    return row.name || row.email || 'Unknown person';
  }

  function crmSummaryItem(value, label) {
    return '<div class="summary__item"><span class="summary__value">' + fmtCount(value) +
      '</span><span class="summary__label">' + label + '</span></div>';
  }

  function crmSummaryHtml(summary) {
    if (!summary) return '';
    return '<div class="summary crm-summary">' +
      crmSummaryItem(summary.people, 'people') +
      crmSummaryItem(summary.sent, 'sent') +
      crmSummaryItem(summary.rsvp.accepted, 'said yes') +
      crmSummaryItem(summary.rsvp.declined, 'said no') +
      crmSummaryItem(summary.rsvp.tentative, 'maybe') +
      crmSummaryItem(summary.rsvp.noReply, 'no reply') +
      crmSummaryItem(summary.zoom.attended, 'attended') +
      crmSummaryItem(summary.zoom.partial, 'brief visits') +
      crmSummaryItem(summary.zoom.didntJoin, "didn't join") +
      crmSummaryItem(summary.zoom.notTracked, 'not tracked') +
      crmSummaryItem(summary.zoom.walkIns, 'walk-ins') +
      crmSummaryItem(summary.followUp.open, 'open follow-ups') +
      '</div>';
  }

  function crmWarningsHtml(warnings) {
    if (!warnings || !warnings.length) return '';
    return '<div class="crm-warnings">' + warnings.map(function (warning) {
      return '<div class="crm-warning">' + esc(warning) + '</div>';
    }).join('') + '</div>';
  }

  function crmSessionHtml(data) {
    var session = data.session;
    if (!session) return '';
    var parts = ['<span class="chip chip--neutral">' + esc(session.provider || 'Call') + '</span>'];
    parts.push('<span class="muted">' + esc(session.title || 'Linked call') + '</span>');
    if (session.startTime) parts.push('<span class="muted">' + esc(prettyDateZ(session.startTime)) + '</span>');
    parts.push('<button type="button" class="link-btn" data-crm-open-call>Open call results</button>');
    return '<div class="crm-session">' + parts.join(' · ') + '</div>';
  }

  function crmSelectHtml(label, key, options, current) {
    return '<label class="field"><span class="field__label">' + label + '</span>' +
      '<select data-crm-filter="' + key + '">' + options.map(function (option) {
        return '<option value="' + esc(option.value) + '"' +
          (String(current || '') === String(option.value) ? ' selected' : '') + '>' +
          esc(option.label) + '</option>';
      }).join('') + '</select></label>';
  }

  function crmFiltersHtml(data, state) {
    var q = state.query;
    var zoomOptions = [
      { value: '', label: 'All Zoom results' },
      { value: 'attended', label: 'Attended' },
      { value: 'partial', label: 'Brief visit' },
      { value: 'didnt_join', label: "Didn't join" },
      { value: 'walk_in', label: 'Walk-in' },
      { value: 'not_tracked', label: 'Not tracked' },
      { value: 'not_invited', label: 'Not invited' }
    ];
    var sendOptions = [
      { value: '', label: 'All send states' },
      { value: 'sent', label: 'Sent' },
      { value: 'pending', label: 'Waiting' },
      { value: 'failed', label: 'Failed' },
      { value: 'walk_in', label: 'Walk-in' }
    ];
    var followOptions = [
      { value: '', label: 'All follow-ups' },
      { value: 'none', label: 'None' },
      { value: 'todo', label: 'To contact' },
      { value: 'contacted', label: 'Contacted' },
      { value: 'done', label: 'Done' }
    ];
    var senderOptions = [{ value: '', label: 'All sending accounts' }].concat(
      (data.filters.senders || []).map(function (sender) {
        return { value: sender.connectionId, label: sender.name };
      }),
    );
    var variantOptions = [{ value: '', label: 'All copy variants' }].concat(
      (data.filters.variants || []).map(function (variant) {
        return { value: variant, label: variant };
      }),
    );
    var sortOptions = [
      { value: 'name', label: 'Sort by name' },
      { value: 'rsvp', label: 'Sort by reply' },
      { value: 'zoom', label: 'Sort by Zoom result' },
      { value: 'sent', label: 'Sort by sent date' }
    ];

    // Search stays in view; everything else folds away so the contacts are not pushed off the
    // first screen. The fold remembers whether it was open, and says how many filters are on.
    var activeFilters = ['rsvp', 'zoom', 'send', 'followUp', 'sender', 'variant'].filter(function (key) { return !!q[key]; }).length;
    return '<div class="crm-filters">' +
      '<label class="field"><span class="field__label">Search</span>' +
        '<input data-crm-filter="q" value="' + esc(q.q || '') + '" placeholder="Name, email or company" /></label>' +
      '<details class="crm-more" data-crm-more' + (state.filtersOpen ? ' open' : '') + '>' +
        '<summary class="crm-more__toggle">' + icon('sliders') + 'Filters and sorting' +
          (activeFilters ? '<span class="chip chip--neutral">' + activeFilters + ' on</span>' : '') + '</summary>' +
        '<div class="crm-more__grid">' +
          '<div class="field crm-reply" role="group" aria-label="Reply">' +
            '<span class="field__label">Reply</span>' +
            crmReplyCheckboxesHtml(data.summary, q.rsvp, 'data-crm-rsvp') +
            crmReplyPresetsHtml('data-crm-rsvp-preset') +
            '<span class="field__hint">None selected = all replies.</span>' +
          '</div>' +
          crmSelectHtml('Zoom', 'zoom', zoomOptions, q.zoom) +
          crmSelectHtml('Send', 'send', sendOptions, q.send) +
          crmSelectHtml('Follow-up', 'followUp', followOptions, q.followUp) +
          crmSelectHtml('Sending account', 'sender', senderOptions, q.sender) +
          crmSelectHtml('Copy', 'variant', variantOptions, q.variant) +
          crmSelectHtml('Order', 'sort', sortOptions, q.sort || 'name') +
        '</div>' +
      '</details>' +
      '</div>';
  }

  // `toggle` does not bubble, so listen while it travels down.
  document.addEventListener('toggle', function (e) {
    var fold = e.target;
    if (!fold || !fold.matches || !fold.matches('[data-crm-more]')) return;
    crmStateFor(fold.closest('#crmTabRoot') ? 'tab' : 'full').filtersOpen = fold.open;
  }, true);

  function crmToolbarHtml(mode) {
    var actions = ['<button type="button" class="btn btn--ghost btn--sm" data-crm-refresh>Refresh</button>'];
    if (mode === 'tab') {
      actions.push('<button type="button" class="btn btn--ghost btn--sm" data-crm-export>Export CSV</button>');
      actions.push('<button type="button" class="btn btn--outline btn--sm" data-crm-open-full>Open all contacts</button>');
    }
    return '<div class="crm-toolbar">' +
      '<div class="conn__actions">' + actions.join('') + '</div></div>';
  }

  /** "What happened" — checked, invited, replied, Vibesuite, call (see contactTimeline.js). */
  function crmTimelineHtml(row) {
    var steps = ContactTimeline.buildContactTimeline(row);
    if (!steps.length) return '';
    var items = steps.map(function (s) {
      return '<li class="timeline__step timeline__step--' + s.tone + '">' +
        '<span class="timeline__dot" aria-hidden="true"></span>' +
        '<div class="timeline__body"><div class="timeline__head"><strong>' + esc(s.title) + '</strong>' +
          (typeof s.at === 'number' ? '<span class="timeline__when" title="' + esc(fullDate(s.at)) + '">' + esc(prettyDate(s.at)) + '</span>' : '') +
        '</div>' + (s.detail ? '<div class="timeline__detail">' + esc(s.detail) + '</div>' : '') + '</div></li>';
    }).join('');
    return '<div class="crm-detail__section"><div class="crm-detail__title">What happened</div>' +
      '<ol class="timeline">' + items + '</ol>' +
      (row.rsvpHistory && row.rsvpHistory.length
        ? '<p class="muted" style="font-size:0.76rem">Reply times are when our sync noticed the change, not Google’s exact reply time.</p>'
        : '') +
      '</div>';
  }

  function crmFact(label, value) {
    return detailLine(label, value);
  }

  function crmCampaignFactsHtml(row) {
    var sent = row.sentAt ? prettyDate(row.sentAt) : '';
    var facts = [
      crmFact('Send status', crmSendLabel(row.sendStatus)),
      crmFact('Sent', sent),
      crmFact('Sending account', row.senderName),
      crmFact('Copy', row.variant),
      crmFact('Reply', crmRsvpLabel(row.rsvp)),
      crmFact('Zoom result', crmZoomLabel(row.zoom)),
      crmFact('Event ID', row.eventId),
      crmFact('Send error', crmSendErrorText(row.sendError)),
      crmFact('Company', row.company),
      crmFact('Phone', row.phone)
    ].filter(Boolean).join('');
    return '<div class="crm-detail__section"><div class="crm-detail__title">Campaign</div>' +
      (row.walkIn ? '<p class="muted">Joined without being on this campaign’s invited list.</p>' : '') +
      (facts ? facts : '<p class="muted">No campaign details.</p>') +
      crmGoogleReconnectHtml(row) +
      '</div>';
  }

  function crmNoteHtml(row) {
    var status = row.note && row.note.followUp ? row.note.followUp : 'none';
    var note = row.note && row.note.note ? row.note.note : '';
    var updated = row.note && row.note.updatedAt
      ? 'Last updated ' + prettyDate(row.note.updatedAt) + (row.note.updatedBy ? ' by ' + row.note.updatedBy : '')
      : 'No note yet.';
    var options = [
      ['none', 'No follow-up'],
      ['todo', 'To contact'],
      ['contacted', 'Contacted'],
      ['done', 'Done']
    ].map(function (pair) {
      return '<option value="' + pair[0] + '"' + (status === pair[0] ? ' selected' : '') + '>' + pair[1] + '</option>';
    }).join('');
    return '<div class="crm-note" data-crm-key="' + esc(row.key) + '">' +
      '<div class="crm-note__row"><span class="field__label">Note and follow-up</span>' +
        '<select data-crm-followup>' + options + '</select>' +
        '<button type="button" class="btn btn--primary btn--sm" data-crm-save-note>Save note</button></div>' +
      '<textarea data-crm-note maxlength="2000" placeholder="Internal note for this campaign…">' + esc(note) + '</textarea>' +
      '<span class="crm-note__meta">' + esc(updated) + '</span></div>';
  }

  function crmZoomDetailHtml(row) {
    if (row.zoom === 'not_invited') {
      return '<p class="muted">No invitation was delivered to this person, so there is no Zoom result.</p>';
    }
    if (row.zoom === 'not_tracked') {
      return '<p class="muted">The linked Zoom report has no row for this person. Sync the call again to complete the match.</p>';
    }
    var result = row.walkIn ? 'not_invited'
      : row.zoom === 'partial' ? 'partial'
        : row.zoom === 'attended' ? 'attended'
          : 'no_show';
    return personDetailHTML(row, result);
  }

  function crmRowDetailHtml(row) {
    return '<div class="crm-detail__grid">' +
      '<div>' + crmTimelineHtml(row) + crmCampaignFactsHtml(row) + crmNoteHtml(row) + '</div>' +
      '<div class="crm-detail__section"><div class="crm-detail__title">Zoom behavior</div>' +
        crmZoomDetailHtml(row) + '</div>' +
      '</div>';
  }

  function crmActivityText(row) {
    var bits = [];
    if (row.durationSec !== undefined) bits.push(Math.round(row.durationSec / 60) + ' min');
    if (row.behavior && row.behavior.pollQuestionCount) {
      bits.push((row.behavior.pollAnsweredCount || 0) + '/' + row.behavior.pollQuestionCount + ' polls');
    }
    if (row.behavior && row.behavior.qaAskedCount) bits.push(row.behavior.qaAskedCount + ' Q&A');
    if (row.behavior && row.behavior.registrationAnswerCount) bits.push(row.behavior.registrationAnswerCount + ' reg');
    return bits.length ? bits.join(' · ') : '—';
  }

  function crmTableHtml(data, state) {
    if (!data.rows.length) {
      var filtered = ['q', 'rsvp', 'zoom', 'send', 'sender', 'variant', 'followUp'].some(function (key) {
        return !!(state.query && state.query[key]);
      });
      var message = data.summary.people === 0 && data.summary.zoom.walkIns === 0
        ? 'This campaign has no frozen audience yet. People appear here after Begin sending.'
        : filtered
          ? 'No people match these filters.'
          : 'No people to show.';
      return '<div class="crm-empty">' + esc(message) +
        (filtered ? ' <button type="button" class="link-btn" data-crm-reset>Clear filters</button>' : '') + '</div>';
    }

    var rows = data.rows.map(function (row) {
      var open = !!(state.expanded && state.expanded[row.key]);
      var name = crmPersonName(row);
      var meta = [];
      if (row.name && row.email) meta.push(row.email);
      if (row.company) meta.push(row.company);
      var activity = crmActivityText(row);
      var sent = row.sentAt ? '<span class="crm-person__meta">' + esc(prettyDate(row.sentAt)) + '</span>' : '';
      if (row.sendStatus === 'failed' && row.sendError) {
        sent += '<span class="crm-error" title="' + esc(row.sendError) + '">' +
          esc(crmSendErrorText(row.sendError)) + '</span>';
      }
      var html = '<tr class="person-row' + (open ? ' is-open' : '') + '">' +
        '<td><button type="button" class="person-toggle" data-crm-row="' + esc(row.key) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
          '<span class="person-toggle__name">' + esc(name) + '</span>' +
          (meta.length ? '<span class="crm-person__meta">' + esc(meta.join(' · ')) + '</span>' : '') +
        '</button></td>' +
        '<td>' + crmRsvpChip(row) + '</td>' +
        '<td>' + crmVerificationChip(row) + '</td>' +
        '<td>' + crmZoomChip(row) + '</td>' +
        '<td>' + crmFollowUpChip(row) + '</td>' +
        '<td>' + esc(row.senderName || '—') + '</td>' +
        '<td>' + esc(row.variant || '—') + '</td>' +
        '<td>' + crmSendChip(row) + sent + '</td>' +
        '<td class="crm-activity">' + esc(activity) + '</td>' +
        '</tr>';
      if (open) html += '<tr class="crm-detail"><td colspan="9">' + crmRowDetailHtml(row) + '</td></tr>';
      return html;
    }).join('');

    return '<div class="table-scroll"><table class="map crm-table"><thead><tr>' +
      '<th>Person</th><th>Reply</th><th>Verified</th><th>Zoom</th><th>Follow-up</th><th>Sender</th><th>Copy</th><th>Sent</th><th>Activity</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function crmPagerHtml(data) {
    if (!data.total) return '';
    var start = data.offset + 1;
    var end = Math.min(data.offset + data.rows.length, data.total);
    var prev = data.offset > 0;
    var next = data.offset + data.limit < data.total;
    return '<div class="crm-pager">' +
      '<span class="crm-pager__info">Showing ' + start + '–' + end + ' of ' + data.total + '</span>' +
      '<div class="conn__actions">' +
        '<button type="button" class="btn btn--ghost btn--sm" data-crm-page="prev"' + (prev ? '' : ' disabled') + '>Previous</button>' +
        '<button type="button" class="btn btn--ghost btn--sm" data-crm-page="next"' + (next ? '' : ' disabled') + '>Next</button>' +
      '</div></div>';
  }

  function crmHtml(data, mode, state) {
    return crmSessionHtml(data) +
      crmWarningsHtml(data.warnings) +
      crmSummaryHtml(data.summary) +
      crmToolbarHtml(mode) +
      crmFiltersHtml(data, state) +
      crmTableHtml(data, state) +
      crmPagerHtml(data);
  }

  function updateCrmExportButton() {
    var btn = document.getElementById('crmExport');
    if (btn) btn.disabled = !crmFullState.campaignId || !crmFullState.data;
  }

  function renderCrm(scope) {
    var state = crmStateFor(scope);
    var root = scope === 'tab' ? document.getElementById('crmTabRoot') : document.getElementById('crmFullBody');
    if (!root) return;

    var restore = null;
    var active = document.activeElement;
    if (active && active.matches && active.matches('[data-crm-filter="q"]') && root.contains(active)) {
      restore = { start: active.selectionStart, end: active.selectionEnd };
    }

    var body;
    if (state.error) body = '<p class="muted">' + esc(state.error) + '</p>';
    else if (state.data) body = crmHtml(state.data, scope === 'full' ? 'full' : 'tab', state);
    else body = '<p class="muted">Loading people…</p>';

    if (scope === 'tab') {
      root.innerHTML = body;
    } else {
      root.innerHTML = '<div data-crm-scope="full">' + body + '</div>';
      updateCrmExportButton();
    }

    if (restore) {
      var input = root.querySelector('[data-crm-filter="q"]');
      if (input) {
        input.focus();
        try { input.setSelectionRange(restore.start, restore.end); } catch (e) { /* input type */ }
      }
    }
  }

  function loadCrm(scope, force) {
    var state = crmStateFor(scope);
    if (!state.campaignId) {
      state.loading = false;
      renderCrm(scope);
      return Promise.resolve();
    }
    if (!force && state.data && state.data.campaign && state.data.campaign.id === state.campaignId) {
      renderCrm(scope);
      return Promise.resolve();
    }

    state.loading = true;
    state.error = '';
    renderCrm(scope);
    var seq = ++state.seq;
    var url = '/api/campaigns/' + encodeURIComponent(state.campaignId) + '/crm?' + crmQueryString(state);
    return api(url)
      .then(function (data) {
        if (seq !== state.seq) return;
        state.loading = false;
        state.data = data;
        renderCrm(scope);
      })
      .catch(function (err) {
        if (seq !== state.seq) return;
        state.loading = false;
        state.data = null;
        state.error = err.message;
        renderCrm(scope);
      });
  }

  function loadCampaignCrmTab() {
    if (!currentCampaignId) return;
    if (crmTabState.campaignId !== currentCampaignId || !crmTabState.data) {
      crmTabState = newCrmState(currentCampaignId, CRM_TAB_LIMIT);
    }
    loadCrm('tab', false);
  }

  function setCampaignDetailTab(tab) {
    campaignDetailTab = tab === 'people' ? 'people' : 'overview';
    if (currentCampaign) renderCampaignDetail(currentCampaign, currentCampaignPlan, currentCampaignStats);
    if (campaignDetailTab === 'people') loadCampaignCrmTab();
  }

  /** Jump from the campaign failure count to the failed rows, with the reason visible. */
  function openCampaignFailedPeople() {
    if (!currentCampaignId) return;
    if (crmTabState.campaignId !== currentCampaignId) crmTabState = newCrmState(currentCampaignId, CRM_TAB_LIMIT);
    crmTabState.query = { offset: 0, limit: CRM_TAB_LIMIT, send: 'failed' };
    crmTabState.expanded = {};
    campaignDetailTab = 'people';
    if (currentCampaign) renderCampaignDetail(currentCampaign, currentCampaignPlan, currentCampaignStats);
    loadCrm('tab', true);
  }

  function fillCrmCampaignPicker() {
    var pick = document.getElementById('crmCampaignPick');
    if (!pick) return;
    if (!crmCampaigns.length) {
      pick.innerHTML = '<option value="">No campaigns yet</option>';
      pick.disabled = true;
      return;
    }
    pick.disabled = false;
    pick.innerHTML = crmCampaigns.map(function (camp) {
      return '<option value="' + esc(camp.id) + '">' + esc(camp.name) + '</option>';
    }).join('');
    if (crmFullState.campaignId) pick.value = crmFullState.campaignId;
  }

  function loadCampaignCrmView() {
    var body = document.getElementById('crmFullBody');
    var pick = document.getElementById('crmCampaignPick');
    if (!body || !pick) return;
    var exportBtn = document.getElementById('crmExport');
    if (exportBtn) exportBtn.disabled = true;
    body.innerHTML = '<p class="muted">Loading campaigns…</p>';

    return api('/api/campaigns')
      .then(function (data) {
        crmCampaigns = data.campaigns || [];
        var hadCampaign = crmFullState.campaignId;
        var stillExists = hadCampaign && crmCampaigns.some(function (camp) { return camp.id === hadCampaign; });
        if (!stillExists) {
          var first = crmCampaigns.length ? crmCampaigns[0].id : null;
          // The sample opens on the campaign whose call has results, so there is someone to follow up.
          if (demoMode.on && crmCampaigns.some(function (camp) { return camp.id === DemoData.preferredCrmCampaignId; })) {
            first = DemoData.preferredCrmCampaignId;
          }
          crmFullState = newCrmState(first, CRM_FULL_LIMIT);
        }
        if (!crmCampaigns.length) {
          fillCrmCampaignPicker();
          body.innerHTML = '<div class="crm-empty">No campaigns yet. Create one to see its people here.</div>';
          updateCrmExportButton();
          return null;
        }
        fillCrmCampaignPicker();
        return loadCrm('full', !stillExists);
      })
      .catch(function (err) {
        crmFullState.data = null;
        body.innerHTML = '<p class="muted">Could not load campaigns: ' + esc(err.message) + '</p>';
        updateCrmExportButton();
      });
  }

  function openCampaignCrm(campaignId) {
    crmFullState = newCrmState(campaignId, CRM_FULL_LIMIT);
    if (!document.getElementById('campaignDetail').hidden) closeModal('campaignDetail');
    showView('campaign-crm');
  }

  function crmExportActiveFilters(state) {
    var query = state.query || {};
    var bits = [];
    if (query.q) bits.push('Search: ' + query.q);
    if (query.zoom) bits.push('Zoom: ' + crmZoomLabel(query.zoom));
    if (query.send) bits.push('Send: ' + crmSendLabel(query.send));
    if (query.followUp) bits.push('Follow-up: ' + crmFollowUpLabel(query.followUp));
    if (query.variant) bits.push('Copy: ' + query.variant);
    if (query.sender) {
      var sender = null;
      if (state.data && state.data.filters && state.data.filters.senders) {
        sender = state.data.filters.senders.filter(function (entry) {
          return entry.connectionId === query.sender;
        })[0];
      }
      bits.push('Sending account: ' + (sender ? sender.name : query.sender));
    }
    return bits;
  }

  function renderCrmExportChooser() {
    var draft = crmExportDraft;
    if (!draft) return;
    var state = crmStateFor(draft.scope);
    var campaign = document.getElementById('crmExportCampaign');
    if (campaign) {
      campaign.textContent = state.data && state.data.campaign && state.data.campaign.name
        ? state.data.campaign.name
        : 'Campaign';
    }
    var choices = document.getElementById('crmExportReplyChoices');
    if (choices) {
      choices.innerHTML = state.data
        ? crmReplyCheckboxesHtml(state.data.summary, draft.rsvp, 'data-crm-export-rsvp')
        : '';
    }
    var presets = document.getElementById('crmExportReplyPresets');
    if (presets) presets.innerHTML = crmReplyPresetsHtml('data-crm-export-preset');
    var hint = document.getElementById('crmExportHint');
    if (hint) {
      var active = state.data ? crmExportActiveFilters(state) : [];
      hint.textContent = 'Leave every reply unchecked to include all replies. ' +
        (active.length
          ? 'Also applying — ' + active.join(' · ') + '.'
          : 'No other table filters are active.');
    }
  }

  function updateCrmExportCount(text) {
    var out = document.getElementById('crmExportCount');
    if (out) out.textContent = text;
  }

  function refreshCrmExportCount() {
    var draft = crmExportDraft;
    if (!draft) return;
    var state = crmStateFor(draft.scope);
    var seq = ++draft.seq;
    updateCrmExportCount('Counting…');
    var query = crmQueryString(state, { rsvp: draft.rsvp, offset: 0, limit: 1 });
    api('/api/campaigns/' + encodeURIComponent(draft.campaignId) + '/crm?' + query)
      .then(function (data) {
        if (crmExportDraft !== draft || draft.seq !== seq) return;
        var total = data.total || 0;
        updateCrmExportCount(total.toLocaleString() +
          (total === 1 ? ' person matches' : ' people match') +
          ' these filters. The CSV includes every match, not just this page.');
      })
      .catch(function () {
        if (crmExportDraft !== draft || draft.seq !== seq) return;
        updateCrmExportCount('The count could not be loaded. The download will still use these filters.');
      });
  }

  function scheduleCrmExportCount() {
    var draft = crmExportDraft;
    if (!draft) return;
    clearTimeout(draft.timer);
    draft.seq += 1;
    updateCrmExportCount('Counting…');
    draft.timer = setTimeout(refreshCrmExportCount, 250);
  }

  function openCrmExport(scope) {
    var state = crmStateFor(scope);
    if (!state.campaignId || !state.data) return;
    crmExportDraft = {
      scope: scope,
      campaignId: state.campaignId,
      rsvp: state.query.rsvp || '',
      seq: 0,
      timer: null
    };
    renderCrmExportChooser();
    refreshCrmExportCount();
    openModal('crmExportModal');
  }

  function handleCrmExportClick(e) {
    if (!crmExportDraft) return;
    if (e.target.closest('[data-close="crmExportModal"]')) {
      crmExportDraft = null;
      return;
    }
    var preset = e.target.closest('[data-crm-export-preset]');
    if (!preset) return;
    var kind = preset.dataset.crmExportPreset;
    crmExportDraft.rsvp = kind === 'yes-maybe'
      ? 'accepted,tentative'
      : kind === 'yes' ? 'accepted' : '';
    renderCrmExportChooser();
    scheduleCrmExportCount();
  }

  function handleCrmExportChange(e) {
    var box = e.target.closest('[data-crm-export-rsvp]');
    if (!box || !crmExportDraft) return;
    var group = document.getElementById('crmExportReplyChoices');
    if (!group || !group.contains(box)) return;
    var checked = group.querySelectorAll('[data-crm-export-rsvp]:checked');
    var values = Array.prototype.map.call(checked, function (entry) { return entry.value; });
    crmExportDraft.rsvp = crmReplyQuery(values);
    scheduleCrmExportCount();
  }

  function downloadCrmExport() {
    var draft = crmExportDraft;
    if (!draft) return;
    var state = crmStateFor(draft.scope);
    clearTimeout(draft.timer);
    var url = '/api/campaigns/' + encodeURIComponent(draft.campaignId) + '/crm/export?' +
      crmQueryString(state, { rsvp: draft.rsvp, offset: 0 });
    var link = document.createElement('a');
    link.href = url;
    link.download = '';
    document.body.appendChild(link);
    link.click();
    link.remove();
    crmExportDraft = null;
    closeModal('crmExportModal');
  }

  function saveCrmNote(button, scope) {
    var block = button.closest('.crm-note');
    var state = crmStateFor(scope);
    if (!block || !state.campaignId) return;
    var key = block.dataset.crmKey;
    var select = block.querySelector('[data-crm-followup]');
    var textarea = block.querySelector('[data-crm-note]');
    if (!key || !select || !textarea) return;

    withBusy(button, api('/api/campaigns/' + encodeURIComponent(state.campaignId) + '/crm/notes', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        personKey: key,
        followUp: select.value,
        note: textarea.value
      })
    }))
      .then(function () {
        state.expanded[key] = true;
        toast('Note saved', 'success');
        return loadCrm(scope, true);
      })
      .catch(function (err) { toast(err.message, 'error'); });
  }

  function setCrmReplyFilter(scope, values) {
    var state = crmStateFor(scope);
    var rsvp = crmReplyQuery(values);
    if (rsvp) state.query.rsvp = rsvp;
    else delete state.query.rsvp;
    state.query.offset = 0;
    state.expanded = {};
    clearTimeout(state.searchTimer);
    state.searchTimer = null;
    loadCrm(scope, true);
  }

  function handleCrmClick(e, scope) {
    var state = crmStateFor(scope);
    var failedPeople = e.target.closest('[data-open-crm-failed]');
    if (failedPeople) {
      openCampaignFailedPeople();
      return;
    }

    var exportButton = e.target.closest('[data-crm-export]');
    if (exportButton) {
      openCrmExport(scope);
      return;
    }

    var replyPreset = e.target.closest('[data-crm-rsvp-preset]');
    if (replyPreset) {
      var preset = replyPreset.dataset.crmRsvpPreset;
      setCrmReplyFilter(scope, preset === 'yes-maybe'
        ? ['accepted', 'tentative']
        : preset === 'yes' ? ['accepted'] : []);
      return;
    }

    var tab = e.target.closest('[data-campaign-tab]');
    if (tab) {
      setCampaignDetailTab(tab.dataset.campaignTab);
      return;
    }

    var openFull = e.target.closest('[data-crm-open-full]');
    if (openFull) {
      openCampaignCrm(state.campaignId);
      return;
    }

    var rowButton = e.target.closest('[data-crm-row]');
    if (rowButton) {
      var key = rowButton.dataset.crmRow;
      if (state.expanded[key]) delete state.expanded[key];
      else state.expanded[key] = true;
      renderCrm(scope);
      return;
    }

    var page = e.target.closest('[data-crm-page]');
    if (page) {
      if (page.dataset.crmPage === 'prev') {
        state.query.offset = Math.max(0, (state.query.offset || 0) - (state.query.limit || 50));
      } else if (!state.data || state.query.offset + state.query.limit < state.data.total) {
        state.query.offset = (state.query.offset || 0) + (state.query.limit || 50);
      }
      loadCrm(scope, true);
      return;
    }

    var save = e.target.closest('[data-crm-save-note]');
    if (save) {
      saveCrmNote(save, scope);
      return;
    }

    var reset = e.target.closest('[data-crm-reset]');
    if (reset) {
      state.query = { offset: 0, limit: state.query.limit };
      state.expanded = {};
      loadCrm(scope, true);
      return;
    }

    var refresh = e.target.closest('[data-crm-refresh]');
    if (refresh) {
      loadCrm(scope, true);
      return;
    }

    var openCall = e.target.closest('[data-crm-open-call]');
    if (openCall && state.data && state.data.session) {
      var sessionId = state.data.session.id;
      if (scope === 'tab') closeModal('campaignDetail');
      showView('attendance');
      openSession(sessionId);
    }
  }

  function handleCrmFilterChange(e, scope) {
    var reply = e.target.closest('[data-crm-rsvp]');
    if (reply) {
      var group = reply.closest('.crm-reply');
      var checked = group ? group.querySelectorAll('[data-crm-rsvp]:checked') : [];
      var values = Array.prototype.map.call(checked, function (box) { return box.value; });
      setCrmReplyFilter(scope, values);
      return;
    }

    var el = e.target.closest('[data-crm-filter]');
    if (!el) return;
    var state = crmStateFor(scope);
    clearTimeout(state.searchTimer);
    state.searchTimer = null;
    state.query[el.dataset.crmFilter] = el.value;
    state.query.offset = 0;
    state.expanded = {};
    loadCrm(scope, true);
  }

  function handleCrmFilterInput(e, scope) {
    var el = e.target.closest('[data-crm-filter="q"]');
    if (!el) return;
    var state = crmStateFor(scope);
    state.query.q = el.value;
    state.query.offset = 0;
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(function () {
      loadCrm(scope, true);
    }, 300);
  }

  function campaignStatsHtml(stats) {
    if (!stats || !stats.funnel) return '';
    var f = stats.funnel;
    var withAtt = !!stats.hasAttendance;
    var yes = yesRateVerdict(f.responseRate, f.accepted + f.tentative);

    var html = '<h3 class="detail__sub">What happened</h3>' +
      '<div class="summary">' +
        '<div class="summary__item"><span class="summary__value">' + f.sent + '</span><span class="summary__label">invited (' + f.rsvpRate + '% replied)</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + f.accepted + '</span><span class="summary__label">said yes (' + f.acceptanceRate + '% of sent)</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (f.failedRate ? 'danger' : 'neutral') + '">' + (f.failedRate || 0) + '%</span><span class="summary__label">failed to send (' + f.failed + ' of ' + (f.sent + f.failed) + ' attempted)</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + f.declined + '</span><span class="summary__label">said no</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + f.tentative + '</span><span class="summary__label">maybe</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + f.noResponse + '</span><span class="summary__label">no reply</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + yes.tone + '">' + esc(yes.text) + '</span><span class="summary__label">yes rate (yes ÷ yes + maybe) · KPI >70% · ' + esc(yes.label) + '</span></div>' +
      '</div>';

    if (withAtt) {
      html += '<div class="summary">' +
        '<div class="summary__item"><span class="summary__value">' + f.attended + '</span><span class="summary__label">showed up (' + f.attendanceRate + '% of yes)</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + f.noShow + '</span><span class="summary__label">didn\'t show</span></div>' +
      '</div>';
    } else {
      html += '<p class="muted">Who showed up appears once the linked video call has been synced in the <strong>Calls</strong> tab.</p>';
    }

    var head = '<tr><th>Account</th><th>Sent</th><th>Failed %</th><th>Yes</th><th>No</th><th>Maybe</th><th>No reply</th>' + (withAtt ? '<th>Showed up</th>' : '') + '</tr>';
    var body = (stats.perSender || []).map(function (x) {
      var attempted = x.sent + x.failed;
      var failedRate = attempted ? Math.round((x.failed / attempted) * 1000) / 10 : 0;
      return '<tr><td>' + esc(connName(x.connectionId)) + '</td><td>' + x.sent + '</td><td>' + failedRate + '</td><td>' + x.accepted +
        '</td><td>' + x.declined + '</td><td>' + x.tentative + '</td><td>' + x.noResponse + '</td>' +
        (withAtt ? '<td>' + x.attended + '</td>' : '') + '</tr>';
    }).join('');

    return html + '<h3 class="detail__sub">What happened, per sending account</h3>' +
      '<table class="map"><thead>' + head + '</thead><tbody>' +
      (body || '<tr><td colspan="' + (withAtt ? 8 : 7) + '" class="muted">Nothing sent yet.</td></tr>') + '</tbody></table>' +
      campaignVariantStatsHtml(stats);
  }

  function campaignVerificationHtml(v) {
    if (!v || !v.total) return '';
    var bad = (v.undeliverable || 0) + (v.doNotSend || 0);
    var uncertain = (v.catchAll || 0) + (v.unknown || 0);
    var tone = bad ? 'danger' : uncertain || v.unchecked ? 'warning' : 'success';
    var label = bad
      ? bad.toLocaleString() + ' excluded'
      : v.checked
        ? 'checked'
        : 'not verified yet';
    var rates = v.rates || {};
    return '<h3 class="detail__sub">Email verification <span class="chip chip--' + tone + '">' + esc(label) + '</span></h3>' +
      '<div class="summary">' +
        '<div class="summary__item"><span class="summary__value">' + (v.checked || 0).toLocaleString() + '</span><span class="summary__label">checked of ' + (v.total || 0).toLocaleString() + '</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + (v.deliverable || 0).toLocaleString() + '</span><span class="summary__label">deliverable</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (bad ? 'danger' : 'neutral') + '">' + bad.toLocaleString() + '</span><span class="summary__label">undeliverable / do-not-send</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (uncertain ? 'warning' : 'neutral') + '">' + uncertain.toLocaleString() + '</span><span class="summary__label">catch-all / unknown</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (v.unchecked ? 'warning' : 'neutral') + '">' + (v.unchecked || 0).toLocaleString() + '</span><span class="summary__label">unchecked</span></div>' +
      '</div>' +
      '<p class="muted">Pre-send Vibesuite mailbox check, not a bounce. ' +
        (rates.undeliverable !== undefined ? rates.undeliverable + '% undeliverable · ' : '') +
        (rates.catchAll !== undefined ? rates.catchAll + '% catch-all · ' : '') +
        (rates.unknown !== undefined ? rates.unknown + '% unknown · ' : '') +
        (rates.unchecked !== undefined ? rates.unchecked + '% unchecked.' : '') +
      '</p>';
  }

  function campaignVariantStatsHtml(stats) {
    if (!stats || !stats.variants || stats.variants.length < 2) return '';
    var withAtt = !!stats.hasAttendance;
    var pct = function (n) { return (Number(n) || 0) + '%'; };
    // The comparison columns come first, so they stay in view on narrow screens.
    var head = '<tr><th>Version</th><th class="num">Sent</th><th class="num">Said yes %</th><th class="num">Yes rate</th>' +
      '<th class="num">Replied</th><th class="num">Yes</th><th class="num">No</th><th class="num">Maybe</th>' +
      '<th class="num">No reply</th>' + (withAtt ? '<th class="num">Showed up</th>' : '') +
      '<th class="num">Failed %</th></tr>';
    // The version with the highest share of Yes replies, marked only when it clearly leads.
    var best = stats.variants.reduce(function (top, v) {
      return !top || v.acceptanceRate > top.acceptanceRate ? v : top;
    }, null);
    var tie = stats.variants.filter(function (v) { return best && v.acceptanceRate === best.acceptanceRate; }).length > 1;
    var body = stats.variants.map(function (v) {
      var lead = best === v && !tie && v.accepted > 0;
      return '<tr' + (lead ? ' class="is-lead"' : '') + '><td><strong>' + esc(v.variant) + '</strong>' +
        (lead ? ' <span class="lead-mark" title="Highest share of Yes replies so far">most yeses</span>' : '') + '</td>' +
        '<td class="num">' + fmtCount(v.sent) + '</td>' +
        '<td class="num"><strong>' + pct(v.acceptanceRate) + '</strong></td>' +
        '<td class="num">' + yesRateChip(v.responseRate, v.accepted + v.tentative) + '</td>' +
        '<td class="num">' + pct(v.rsvpRate) + '</td>' +
        '<td class="num">' + fmtCount(v.accepted) + '</td><td class="num">' + fmtCount(v.declined) + '</td>' +
        '<td class="num">' + fmtCount(v.tentative) + '</td><td class="num">' + fmtCount(v.noResponse) + '</td>' +
        (withAtt ? '<td class="num">' + fmtCount(v.attended) + '</td>' : '') +
        '<td class="num">' + pct(v.failedRate) + '</td></tr>';
    }).join('');
    return '<h3 class="detail__sub">How each version of the invite did</h3>' +
      '<p class="muted">Each row is one version of your invite, sent to an equal share of the audience. ' +
      'Compare <strong>Said yes %</strong> to see which version gets the most sign-ups. Hover the ' +
      '<span class="info-tip" aria-hidden="true" style="cursor:default">i</span> next to any column to see what it means.</p>' +
      '<div class="table-scroll"><table class="map variant-table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
  }

  function openTestCopy(variantId) {
    var c = currentCampaign;
    if (!c) return;
    var variants = campaignVariantsFor(c);
    var variant = variants.filter(function (v) { return v.id === variantId; })[0] || variants[0];
    testCopyVariantId = variant.id;

    document.getElementById('testCopyIntro').textContent =
      'Variant ' + variant.id + ' — ' + variant.summary + '. This sends a real Google Calendar invite marked [TEST]. ' +
      'It does not enter the queue, consume campaign stats, or mark anyone invited. ' +
      (variant.registrationUrl
        ? 'Registration link: ' + variant.registrationUrl + '.'
        : 'It uses the linked call link.');
    document.getElementById('testCopySender').innerHTML = c.senders.filter(function (s) { return s.enabled; })
      .map(function (s) {
        return '<option value="' + esc(s.connectionId) + '">' + esc(connName(s.connectionId)) + '</option>';
      }).join('');
    document.getElementById('testCopyEmails').value = '';
    var result = document.getElementById('testCopyResult');
    result.hidden = true;
    result.innerHTML = '';
    openModal('testCopyModal');
  }

  function nextEditVariantId() {
    return nextVariantId(editCopyVariants);
  }

  function renderEditCopyVariants() {
    var list = document.getElementById('editCopyVariantsList');
    list.innerHTML = editCopyVariants.slice().sort(function (a, b) {
      return variantRank(a.id) - variantRank(b.id);
    }).map(function (v) {
      return '<div class="camp-variant" data-edit-box="' + esc(v.id) + '">' +
        '<div class="field__label-row"><span class="field__label">Variant ' + esc(v.id) + ' subject</span>' +
        '<button type="button" class="btn btn--ghost btn--sm" data-remove-edit-variant="' + esc(v.id) + '">Remove</button></div>' +
        '<input data-edit-summary="' + esc(v.id) + '" value="' + esc(v.summary || '') + '" />' +
        '<textarea class="rich-text" data-edit-desc="' + esc(v.id) + '" rows="2"></textarea>' +
        '<label class="field"><span class="field__label">Variant ' + esc(v.id) + ' Zoom registration link (optional)</span>' +
        '<input data-edit-link="' + esc(v.id) + '" value="' + esc(v.registrationUrl || '') + '" placeholder="Leave blank to use the linked call" /></label>' +
        '</div>';
    }).join('');
    editCopyVariants.forEach(function (v) {
      var textarea = list.querySelector('[data-edit-desc="' + v.id + '"]');
      if (textarea) textarea.value = v.description || '';
    });
    enhanceRichTextareas(list);
    var next = nextEditVariantId();
    var add = document.getElementById('editCopyAdd');
    add.hidden = false;
    add.textContent = next ? 'Add variant ' + next : 'Add another variant';
  }

  function syncEditCopyVariants() {
    $$('#editCopyVariantsList [data-edit-summary]').forEach(function (input) {
      var id = input.dataset.editSummary;
      var row = editCopyVariants.filter(function (v) { return v.id === id; })[0];
      if (!row) return;
      row.summary = input.value;
      var desc = document.querySelector('#editCopyVariantsList [data-edit-desc="' + id + '"]');
      row.description = desc ? desc.value : '';
      var link = document.querySelector('#editCopyVariantsList [data-edit-link="' + id + '"]');
      row.registrationUrl = link ? link.value.trim() : '';
    });
  }

  function addEditCopyVariant() {
    syncEditCopyVariants();
    var id = nextEditVariantId();
    if (!id) return;
    editCopyVariants.push({ id: id, summary: '', description: '', registrationUrl: '' });
    renderEditCopyVariants();
  }

  function openEditCopy() {
    var c = currentCampaign;
    if (!c || c.startedAt || (c.status !== 'draft' && c.status !== 'scheduled')) return;
    copyCoachSuggestions = [];
    copyCoachEvidence = null;
    copyCoachPatterns = null;
    copyCoachWebResearch = null;
    var webToggle = document.getElementById('copyCoachWebResearch');
    if (webToggle) webToggle.checked = false;
    var coachResults = document.getElementById('copyCoachResults');
    if (coachResults) {
      coachResults.hidden = true;
      coachResults.innerHTML = '';
    }
    var variants = campaignVariantsFor(c);
    var primary = variants.filter(function (v) { return v.id === 'A'; })[0] || variants[0];
    document.getElementById('editCopySummary').value = primary.summary || '';
    setRichTextareaValue('editCopyDesc', primary.description || '', false);
    document.getElementById('editCopyLinkA').value = primary.registrationUrl || '';
    editCopyVariants = variants.filter(function (v) { return v.id !== primary.id; }).map(function (v) {
      return {
        id: v.id,
        summary: v.summary,
        description: v.description || '',
        registrationUrl: v.registrationUrl || ''
      };
    });
    renderEditCopyVariants();
    openModal('editCopyModal');
  }

  function saveEditCopy(btn) {
    var c = currentCampaign;
    if (!c) return;
    syncEditCopyVariants();
    var summary = document.getElementById('editCopySummary').value.trim();
    var description = document.getElementById('editCopyDesc').value.trim();
    if (!summary) {
      toast('Variant A needs a subject', 'error');
      return;
    }
    for (var i = 0; i < editCopyVariants.length; i++) {
      if (!String(editCopyVariants[i].summary || '').trim()) {
        toast('Variant ' + editCopyVariants[i].id + ' needs a subject', 'error');
        return;
      }
      var variantLink = String(editCopyVariants[i].registrationUrl || '').trim();
      if (variantLink && !isHttpUrl(variantLink)) {
        toast('Variant ' + editCopyVariants[i].id + ' needs an http(s) registration link, or leave it blank', 'error');
        return;
      }
    }
    var variantALink = document.getElementById('editCopyLinkA').value.trim();
    if (variantALink && !isHttpUrl(variantALink)) {
      toast('Variant A needs an http(s) registration link, or leave it blank', 'error');
      return;
    }

    var copyVariants = [{
      id: 'A',
      summary: summary,
      description: description || undefined,
      registrationUrl: variantALink || undefined
    }].concat(editCopyVariants.map(function (v) {
      var link = String(v.registrationUrl || '').trim();
      return {
        id: v.id,
        summary: String(v.summary).trim(),
        description: String(v.description || '').trim() || undefined,
        registrationUrl: link || undefined
      };
    }));

    var body = {
      event: {
        summary: summary,
        description: description || undefined,
        location: c.event.location,
        start: c.event.start,
        end: c.event.end,
        timeZone: c.event.timeZone
      },
      copyVariants: copyVariants
    };

    withBusy(btn, api('/api/campaigns/' + c.id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }))
      .then(function () {
        closeModal('editCopyModal');
        toast('Campaign copy saved', 'success');
        openCampaignDetail(c.id);
        loadCampaigns();
      })
      .catch(function (err) { toast(err.message, 'error'); });
  }

  function copyCoachConfidenceChip(confidence) {
    var value = confidence === 'high' || confidence === 'medium' ? confidence : 'low';
    var tone = value === 'high' ? 'success' : value === 'medium' ? 'warning' : 'neutral';
    return '<span class="chip chip--' + tone + '">' + value + ' confidence</span>';
  }

  function copyCoachSampleLabel(label) {
    if (label === 'none') return 'no sends';
    if (label === 'small') return 'small sample';
    if (label === 'directional') return 'directional';
    return 'larger sample';
  }

  function copyCoachWebSourceItems(ids) {
    var sources = (copyCoachWebResearch && copyCoachWebResearch.sources) || [];
    var byId = {};
    sources.forEach(function (source) { byId[source.id] = source; });
    return (ids || []).map(function (id) {
      var source = byId[id];
      if (!source) return '';
      return '<li><a href="' + esc(source.url) + '" target="_blank" rel="noopener noreferrer">' +
        esc(source.title || source.url) + '</a></li>';
    }).filter(Boolean).join('');
  }

  function renderCopyCoachResults(data) {
    var el = document.getElementById('copyCoachResults');
    copyCoachSuggestions = (data && data.suggestions) || [];
    copyCoachEvidence = (data && data.evidence) || null;
    copyCoachPatterns = (data && data.patterns) || null;
    copyCoachWebResearch = (data && data.webResearch) || null;
    el.hidden = false;

    var evidence = copyCoachEvidence || {};
    var variants = evidence.variants || [];
    var rows = variants.map(function (v) {
      return '<tr><td><strong>' + esc(v.id) + '</strong></td>' +
        '<td>' + (v.sent || 0).toLocaleString() + '</td>' +
        '<td>' + (v.accepted || 0).toLocaleString() + '</td>' +
        '<td>' + (v.acceptanceRate || 0) + '%</td>' +
        '<td>' + (v.yesRate || 0) + '%</td>' +
        '<td>' + (evidence.hasAttendance ? (v.showUpRate || 0) + '%' : '—') + '</td>' +
        '<td>' + (evidence.hasAttendance ? (v.attended || 0) + ' / ' + (v.sent || 0) : '—') + '</td>' +
        '<td>' + esc(copyCoachSampleLabel(v.sampleLabel)) + '</td></tr>';
    }).join('');
    var quality = (evidence.dataQuality || []).map(function (note) {
      return '<li>' + esc(note) + '</li>';
    }).join('');

    var evidenceHtml = '<div class="copy-evidence"><h4>What the AI saw</h4>' +
      (rows
        ? '<div class="table-scroll"><table><thead><tr><th>Variant</th><th>Sent</th><th>Accepted</th><th>Accept %</th><th>Yes %</th><th>Show-up %</th><th>Attended / sent</th><th>Sample</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '<p class="muted">No variant performance yet.</p>') +
      (quality ? '<div class="copy-suggestion__meta"><strong>Data quality</strong><ul>' + quality + '</ul></div>' : '') +
      '<p class="muted" style="margin-top:0.6rem">Current-campaign evidence outranks general guidance. Missing attendance is not zero.</p></div>';

    var patterns = (copyCoachPatterns && copyCoachPatterns.patterns) || [];
    var patternRows = patterns.map(function (p) {
      function side(s) {
        return (s.variants || 0).toLocaleString() + ' variants · ' +
          (s.sent || 0).toLocaleString() + ' sent · ' +
          (s.acceptanceRate || 0) + '% accept · ' +
          (s.showUpRate === null || s.showUpRate === undefined ? '—' : s.showUpRate + '%') + ' show-up';
      }
      return '<tr><td>' + esc(p.label) + '</td><td>' + side(p.present) + '</td><td>' + side(p.absent) + '</td></tr>';
    }).join('');
    var patternsHtml = '<div class="copy-evidence"><h4>What has worked before</h4>' +
      (patternRows
        ? '<div class="table-scroll"><table><thead><tr><th>Pattern</th><th>When present</th><th>When absent</th></tr></thead><tbody>' + patternRows + '</tbody></table></div>' +
          '<p class="muted" style="margin-top:0.5rem">' + esc((copyCoachPatterns && copyCoachPatterns.note) || 'Observational only.') + '</p>'
        : '<p class="muted">Not enough historical variant data yet. Current-campaign evidence is used instead.</p>') +
      '</div>';

    var webHtml = '';
    if (copyCoachWebResearch) {
      var webSources = (copyCoachWebResearch.sources || []).map(function (source) {
        return '<li><a href="' + esc(source.url) + '" target="_blank" rel="noopener noreferrer">' +
          esc(source.title || source.url) + '</a>' + (source.snippet ? ' — ' + esc(source.snippet) : '') + '</li>';
      }).join('');
      webHtml = '<div class="copy-evidence"><h4>Web research</h4>' +
        (webSources
          ? '<ul>' + webSources + '</ul><p class="muted">Sources are supplementary and may conflict with your own evidence. Current-campaign data takes priority.</p>'
          : '<p class="muted">' + esc(copyCoachWebResearch.error || 'No web sources were returned.') + '</p>') +
        '</div>';
    }

    if (!copyCoachSuggestions.length) {
      el.innerHTML = evidenceHtml + patternsHtml + webHtml +
        '<p class="muted">The AI did not find a change worth making from this evidence. That is a valid result — keep the current copy and collect more data.</p>';
      return;
    }

    var cards = copyCoachSuggestions.map(function (s) {
      var warnings = (s.warnings || []).map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
      var evidenceItems = (s.evidence || []).map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('');
      var tradeoffs = (s.tradeoffs || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
      var sources = copyCoachWebSourceItems(s.sourceIds || []);
      var label = s.mode === 'challenger' ? 'New variant' : 'Rewrite';
      return '<div class="copy-suggestion" data-suggestion-card="' + esc(s.id) + '">' +
        '<div class="copy-suggestion__head"><strong>' + label + '</strong>' + copyCoachConfidenceChip(s.confidence) + '</div>' +
        '<div class="copy-suggestion__subject">' + esc(s.summary) + ' <span class="muted">(' + (s.subjectChars || 0) + ' chars)</span></div>' +
        '<p class="copy-suggestion__desc">' + esc(s.description).replace(/\n/g, '<br>') + '</p>' +
        '<div class="copy-suggestion__meta"><strong>Why</strong><div>' + esc(s.rationale) + '</div>' +
          (evidenceItems ? '<strong>Evidence</strong><ul>' + evidenceItems + '</ul>' : '') +
          (tradeoffs ? '<strong>Trade-offs</strong><ul>' + tradeoffs + '</ul>' : '') +
          (sources ? '<strong>Sources</strong><ul>' + sources + '</ul>' : '') +
        '</div>' +
        (warnings ? '<ul class="copy-suggestion__warnings">' + warnings + '</ul>' : '') +
        '<div class="copy-suggestion__actions">' +
          '<button type="button" class="btn btn--primary btn--sm" data-copy-use="' + esc(s.id) + '">Use as A</button>' +
          '<button type="button" class="btn btn--outline btn--sm" data-copy-add="' + esc(s.id) + '">Add as variant</button>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-copy-discard="' + esc(s.id) + '">Discard</button>' +
        '</div>' +
      '</div>';
    }).join('');

    el.innerHTML = evidenceHtml + patternsHtml + webHtml + cards;
  }

  function requestCopySuggestions(mode, btn) {
    if (!currentCampaignId || !currentCampaign) return;
    var objective = document.getElementById('copyCoachObjective').value || 'balanced';
    var researchWeb = !!document.getElementById('copyCoachWebResearch').checked;
    var results = document.getElementById('copyCoachResults');
    results.hidden = false;
    results.innerHTML = '<div class="copy-evidence"><p class="muted">Reading the saved copy and latest campaign evidence…</p></div>';
    withBusy(btn, api('/api/campaigns/' + currentCampaignId + '/copy-suggestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: mode, objective: objective, count: 3, researchWeb: researchWeb })
    }))
      .then(function (data) { renderCopyCoachResults(data); })
      .catch(function (err) {
        results.innerHTML = '<div class="invite-result invite-result--error copy-coach__error">' + esc(err.message) + '</div>';
      });
  }

  function findCopyCoachSuggestion(id) {
    return copyCoachSuggestions.filter(function (s) { return s.id === id; })[0] || null;
  }

  function useCopyCoachSuggestion(id) {
    var s = findCopyCoachSuggestion(id);
    if (!s) return;
    document.getElementById('editCopySummary').value = s.summary;
    setRichTextareaValue('editCopyDesc', s.description, true);
    $$('.copy-suggestion').forEach(function (card) { card.classList.remove('is-used'); });
    var card = document.querySelector('[data-suggestion-card="' + id + '"]');
    if (card) card.classList.add('is-used');
    toast('Suggestion copied into Variant A — review it, then Save copy.', 'success');
  }

  function addCopyCoachVariant(id) {
    var s = findCopyCoachSuggestion(id);
    if (!s) return;
    syncEditCopyVariants();
    var next = nextEditVariantId();
    if (!next) {
      toast('No free variant id is available', 'error');
      return;
    }
    editCopyVariants.push({ id: next, summary: s.summary, description: s.description, registrationUrl: '' });
    renderEditCopyVariants();
    var box = document.querySelector('[data-edit-box="' + next + '"]');
    if (box) box.scrollIntoView({ block: 'nearest' });
    toast('Added as Variant ' + next + ' — review it, then Save copy.', 'success');
  }

  function discardCopyCoachSuggestion(id) {
    copyCoachSuggestions = copyCoachSuggestions.filter(function (s) { return s.id !== id; });
    renderCopyCoachResults({
      suggestions: copyCoachSuggestions,
      evidence: copyCoachEvidence,
      patterns: copyCoachPatterns,
      webResearch: copyCoachWebResearch
    });
  }

  $('#copyCoachSuggest').addEventListener('click', function () { requestCopySuggestions('improve', this); });
  $('#copyCoachChallenger').addEventListener('click', function () { requestCopySuggestions('challenger', this); });
  $('#copyCoachResults').addEventListener('click', function (e) {
    var use = e.target.closest('[data-copy-use]');
    if (use) { useCopyCoachSuggestion(use.dataset.copyUse); return; }
    var add = e.target.closest('[data-copy-add]');
    if (add) { addCopyCoachVariant(add.dataset.copyAdd); return; }
    var discard = e.target.closest('[data-copy-discard]');
    if (discard) discardCopyCoachSuggestion(discard.dataset.copyDiscard);
  });

  $('#campaignNew').addEventListener('click', openCampaignWizard);
  $('#campList').addEventListener('change', loadCampaignSegments);
  var campIncludeBox = document.getElementById('campIncludeInvited');
  if (campIncludeBox) campIncludeBox.addEventListener('change', refreshCampAudience);
  $('#campSave').addEventListener('click', function () { saveCampaign(this); });
  $('#campScheduleSave').addEventListener('click', function () { saveCampSchedule(this); });
  $('#campDeadlineSave').addEventListener('click', function () { saveCampDeadline(this); });
  $('#campRoundsSave').addEventListener('click', function () { saveCampRounds(this); });
  $('#campRoundsEnabled').addEventListener('change', refreshCampRoundsModal);
  $('#campRoundsMode').addEventListener('change', refreshCampRoundsModal);
  ['campRoundsSize', 'campRoundsDelay'].forEach(function (id) {
    var field = document.getElementById(id);
    if (field) field.addEventListener('input', refreshCampRoundsModal);
  });
  $('#campZoomSave').addEventListener('click', function () { saveCampZoomHost(this); });
  $('#campStartMode').addEventListener('change', function () {
    document.getElementById('campStartAtWrap').hidden = this.value !== 'later';
    refreshCampPlan();
  });
  $('#campBatch').addEventListener('change', function () {
    refreshCampBatchUi();
    refreshCampPlan();
  });
  var campBatchMode = document.getElementById('campBatchMode');
  if (campBatchMode) campBatchMode.addEventListener('change', refreshCampPlan);
  ['campBatchSize', 'campBatchDelay'].forEach(function (id) {
    var field = document.getElementById(id);
    if (!field) return;
    field.addEventListener('input', refreshCampBatchUi);
    field.addEventListener('change', refreshCampPlan);
  });
  $('#campVariantsOn').addEventListener('change', function () {
    if (this.checked && !campCopyVariants.length) {
      campCopyVariants.push({ id: 'B', summary: '', description: '', registrationUrl: '' });
    }
    renderCampVariants();
    refreshCampPlan();
  });
  $('#campAddVariant').addEventListener('click', addCampVariant);
  var campVariantsList = document.getElementById('campVariantsList');
  campVariantsList.addEventListener('input', syncCampVariantsFromInputs);
  campVariantsList.addEventListener('click', function (e) {
    var remove = e.target.closest('[data-remove-variant]');
    if (!remove) return;
    syncCampVariantsFromInputs();
    campCopyVariants = campCopyVariants.filter(function (v) { return v.id !== remove.dataset.removeVariant; });
    if (!campCopyVariants.length) document.getElementById('campVariantsOn').checked = false;
    renderCampVariants();
    refreshCampPlan();
  });
  ['campStartAt', 'campStopBy'].forEach(function (id) {
    var field = document.getElementById(id);
    if (field) field.addEventListener('change', refreshCampPlan);
  });
  var campSenderBox = document.getElementById('campSenders');
  if (campSenderBox) {
    campSenderBox.addEventListener('change', function (e) {
      var row = e.target.closest ? e.target.closest('.camp-sender') : null;
      if (row && e.target.matches('[data-pick]')) onCampSenderToggle(row);
      else if (row && e.target.matches('[data-percent]')) onCampSenderPercentChange(e.target);
      refreshCampPlan();
    });
  }
  var campSplitEven = document.getElementById('campSplitEven');
  if (campSplitEven) {
    campSplitEven.addEventListener('click', function () {
      applyCampShareEvenly(checkedCampSenderRows());
      syncCampSplitEvenButton();
      applyCampSenderAllocation(null);
      refreshCampPlan();
    });
  }

  function campaignSendBlockReason(reason) {
    var labels = {
      'paused': 'sending account is paused',
      'outside send window': 'outside its sending hours',
      'daily cap reached': 'daily cap reached',
      'cooling down': 'cooling down after errors',
      'connection missing': 'Google account is missing',
      'nothing queued': 'nothing is queued for it',
      'inter-batch delay': 'waiting for the next batch',
      'campaign sender disabled': 'sending account is off for this campaign',
      'Google account is not connected': 'Google account is not connected — reconnect it',
      'no enabled sending accounts': 'no sending account is enabled for this campaign',
      'no invitations were sent': 'no invitations were sent'
    };
    return labels[reason] || String(reason || 'unknown reason');
  }

  function campaignSendBlockedText(result) {
    var blocks = result && result.blocked;
    if (!blocks || !blocks.length) {
      blocks = (result && result.perSender ? result.perSender : [])
        .filter(function (p) { return p.sent === 0 && p.failed === 0 && p.reason; })
        .map(function (p) { return { connectionId: p.connectionId, reason: p.reason }; });
    }
    var seen = {};
    var parts = [];
    (blocks || []).forEach(function (block) {
      var reason = campaignSendBlockReason(block.reason);
      var key = String(block.connectionId || '') + '|' + reason;
      if (seen[key]) return;
      seen[key] = true;
      parts.push((block.connectionId ? connName(block.connectionId) + ': ' : '') + reason);
    });
    return parts.join(' · ');
  }

  $('#campSendNow').addEventListener('click', function () {
    if (!currentCampaignId) return;
    var id = currentCampaignId;
    withBusy(this, api('/api/campaigns/' + id + '/send', { method: 'POST' }))
      .then(function (r) {
        var blocked = campaignSendBlockedText(r);
        var failedText = r.failed ? r.failed + " didn't go through" : '';
        if (r.sent === 0) {
          var bits = [];
          if (failedText) bits.push(failedText);
          if (blocked) bits.push(blocked);
          var message = 'This batch sent nothing' + (bits.length
            ? ' — ' + bits.join(' · ')
            : ' — no sending account was ready. Check its switch, sending hours and daily cap.');
          campaignSendNotice = { id: id, text: message };
          toast(message, 'error');
        } else {
          campaignSendNotice = null;
          if (r.failed) {
            toast('Sent ' + r.sent + '. ' + failedText + (blocked ? ' — ' + blocked : ''), 'error');
          } else {
            toast('Sent ' + r.sent, 'success');
          }
        }
        openCampaignDetail(id);
        loadCampaigns();
      })
      .catch(function (e) {
        campaignSendNotice = { id: id, text: e.message };
        toast(e.message, 'error');
        if (currentCampaignId === id && currentCampaign) {
          renderCampaignDetail(currentCampaign, currentCampaignPlan, currentCampaignStats);
        } else {
          openCampaignDetail(id);
        }
      });
  });

  document.getElementById('campaignDetailBody').addEventListener('click', function (e) {
    var edit = e.target.closest('[data-edit-copy]');
    if (edit) {
      openEditCopy();
      return;
    }
    if (e.target.closest('[data-edit-campaign]')) {
      if (currentCampaign) openCampaignWizard(currentCampaign);
      return;
    }
    var btn = e.target.closest('[data-test-variant]');
    if (!btn) return;
    openTestCopy(btn.dataset.testVariant);
  });
  document.getElementById('campaignDetailBody').addEventListener('click', function (e) {
    handleCrmClick(e, 'tab');
  });
  document.getElementById('campaignDetailBody').addEventListener('change', function (e) {
    handleCrmFilterChange(e, 'tab');
  });
  document.getElementById('campaignDetailBody').addEventListener('input', function (e) {
    handleCrmFilterInput(e, 'tab');
  });
  var campaignPeopleBtn = document.getElementById('campaignPeople');
  if (campaignPeopleBtn) {
    campaignPeopleBtn.addEventListener('click', function () {
      if (currentCampaignId) setCampaignDetailTab('people');
    });
  }

  var campaignCrmView = document.getElementById('view-campaign-crm');
  if (campaignCrmView) {
    campaignCrmView.addEventListener('click', function (e) { handleCrmClick(e, 'full'); });
    campaignCrmView.addEventListener('change', function (e) { handleCrmFilterChange(e, 'full'); });
    campaignCrmView.addEventListener('input', function (e) { handleCrmFilterInput(e, 'full'); });
  }
  var crmCampaignPick = document.getElementById('crmCampaignPick');
  if (crmCampaignPick) {
    crmCampaignPick.addEventListener('change', function () {
      crmFullState = newCrmState(this.value || null, CRM_FULL_LIMIT);
      loadCrm('full', true);
    });
  }
  var crmExportBtn = document.getElementById('crmExport');
  if (crmExportBtn) crmExportBtn.addEventListener('click', function () { openCrmExport('full'); });
  var crmExportModal = document.getElementById('crmExportModal');
  if (crmExportModal) {
    crmExportModal.addEventListener('click', handleCrmExportClick);
    crmExportModal.addEventListener('change', handleCrmExportChange);
  }
  var crmExportDownloadBtn = document.getElementById('crmExportDownload');
  if (crmExportDownloadBtn) crmExportDownloadBtn.addEventListener('click', downloadCrmExport);

  $('#editCopyAdd').addEventListener('click', addEditCopyVariant);
  var editCopyList = document.getElementById('editCopyVariantsList');
  editCopyList.addEventListener('input', syncEditCopyVariants);
  editCopyList.addEventListener('click', function (e) {
    var remove = e.target.closest('[data-remove-edit-variant]');
    if (!remove) return;
    syncEditCopyVariants();
    editCopyVariants = editCopyVariants.filter(function (v) { return v.id !== remove.dataset.removeEditVariant; });
    renderEditCopyVariants();
  });
  $('#editCopySave').addEventListener('click', function () { saveEditCopy(this); });

  $('#testCopySend').addEventListener('click', function () {
    if (!currentCampaignId || !testCopyVariantId) return;
    var emails = document.getElementById('testCopyEmails').value.split(/[\s,;]+/).filter(Boolean);
    if (!emails.length) {
      toast('Add at least one test email address', 'error');
      return;
    }
    var body = {
      variantId: testCopyVariantId,
      emails: emails,
      connectionId: document.getElementById('testCopySender').value
    };
    var result = document.getElementById('testCopyResult');
    withBusy(this, api('/api/campaigns/' + currentCampaignId + '/test-copy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }))
      .then(function (r) {
        result.hidden = false;
        result.className = 'invite-result invite-result--success';
        result.innerHTML = 'Test copy sent to ' + esc((r.sentTo || []).join(', ')) + '.' +
          (r.htmlLink ? ' <a href="' + esc(r.htmlLink) + '" target="_blank" rel="noopener">Open test event</a>' : '');
        toast('Test copy sent', 'success');
      })
      .catch(function (err) {
        result.hidden = false;
        result.className = 'invite-result invite-result--error';
        result.textContent = err.message;
        toast(err.message, 'error');
      });
  });

  $('#campaignsList').addEventListener('click', function (e) {
    var toggle = e.target.closest('[data-menu-btn]');
    if (toggle) { e.stopPropagation(); toggleMenu(toggle); return; }

    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    closeAllMenus();
    var id = btn.dataset.id;
    var action = btn.dataset.action;

    if (action === 'campDetail') { openCampaignDetail(id); return; }
    if (action === 'campPeople') { openCampaignDetail(id, 'people'); return; }

    if (action === 'campDelete') {
      var doomed = campaignData.filter(function (x) { return x.id === id; })[0];
      var sentSoFar = doomed && doomed.counts ? doomed.counts.sent || 0 : 0;
      confirmDialog(
        'Delete this campaign?',
        (sentSoFar ? sentSoFar + ' invitations already sent stay in people’s calendars. ' : '') +
          'Its statistics and contact notes will be removed. You can undo for a few seconds.',
        'Delete'
      ).then(function (ok) {
        if (!ok) return;
        deleteWithUndo({
          key: 'campaign:' + id,
          url: '/api/campaigns/' + encodeURIComponent(id),
          label: 'Campaign deleted',
          find: function () { return pendingDeleteCard('campDelete', id); },
          done: loadCampaigns
        });
      });
      return;
    }

    if (action === 'campEdit') {
      var editTarget = campaignData.filter(function (x) { return x.id === id; })[0];
      if (editTarget) openCampaignWizard(editTarget);
      return;
    }
    if (action === 'campSchedule') { openCampSchedule(id); return; }
    if (action === 'campDeadline') { openCampDeadline(id); return; }
    if (action === 'campRounds') { openCampRounds(id); return; }
    if (action === 'campZoomHost') { openCampZoomHost(id); return; }

    if (action === 'campEnd') {
      var target = campaignData.filter(function (x) { return x.id === id; })[0];
      var pending = (target && target.counts && target.counts.pending) || 0;
      var warn = pending
        ? pending + ' people have not been invited yet, and will not be. They stay uninvited, so you would start a new campaign for them.'
        : 'Everyone has already been invited, so this just closes the campaign.';
      confirmDialog('End this campaign?', warn + ' This cannot be undone, and invitations already sent are not recalled.', 'End sending')
        .then(function (ok) {
          if (!ok) return;
          withBusy(btn, api('/api/campaigns/' + id + '/end', { method: 'POST' }))
            .then(function () { toast('Campaign ended', 'success'); loadCampaigns(); })
            .catch(function (err) { toast(err.message, 'error'); });
        });
      return;
    }

    if (action === 'campStart' && !btn.dataset.confirmed) {
      confirmCampaignStart(id, btn);
      return;
    }
    if (btn) delete btn.dataset.confirmed;

    var routes = {
      campStart: { path: 'start', msg: 'Started sending' },
      campSend: { path: 'send', msg: 'Batch sent' },
      campPause: { path: 'pause', msg: 'Paused' },
      campResume: { path: 'resume', msg: 'Sending again' },
      campUnschedule: { path: 'unschedule', msg: 'Schedule cancelled' }
    };
    var route = routes[action];
    if (!route) return;

    var opts = { method: 'POST' };

    withBusy(btn, api('/api/campaigns/' + id + '/' + route.path, opts))
      .then(function (r) {
        var extra = '';
        if (r && typeof r.sent === 'number') extra = ' — ' + r.sent + ' sent' + (r.failed ? '. ' + r.failed + " didn't go through" : '');
        else if (r && typeof r.recipients === 'number') {
          extra = ' — ' + r.recipients + ' people added to the queue';
          if (r.reInviting) extra += ' (' + r.reInviting + ' are repeat invitations)';
          else if (r.alreadyInvited) extra += ' (' + r.alreadyInvited + ' were skipped as already invited)';
          if (r.excludedByVerification) {
            extra += ' · ' + r.excludedByVerification + ' skipped by email verification';
          }
          if (r.verificationWarnings && r.verificationWarnings.length) {
            extra += ' · ' + r.verificationWarnings[0];
          }
        }
        var tone = r && (r.excludedByVerification || (r.verificationWarnings && r.verificationWarnings.length))
          ? 'info'
          : 'success';
        toast(route.msg + extra, tone);
        loadCampaigns();
      })
      .catch(function (err) { toast(err.message, 'error'); });
  });

  /**
   * One click on Begin sending starts real invitations, so show what is about to happen first:
   * audience, count, accounts, pace and anything suspicious (see campaignSummary.js).
   */
  function confirmCampaignStart(id, btn) {
    var c = campaignData.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    withBusy(btn, api('/api/campaigns/' + encodeURIComponent(id) + '/plan'))
      .then(function (plan) {
        var senderNames = (c.senders || [])
          .filter(function (s) { return s.enabled !== false; })
          .map(function (s) { return connName(s.connectionId); });
        var session = (campSessions || []).filter(function (x) { return x.id === c.sessionId; })[0];
        var summary = CampaignSummary.buildSendSummary(c, {
          plan: plan,
          listName: campListName(c.listId),
          senderNames: senderNames,
          sessionTitle: session ? session.title : '',
          zoomHost: c.zoomUserId ? zoomAccountLabel(c.zoomUserId) : '',
          fmt: prettyDateZ
        });
        var html =
          '<dl class="send-summary">' + summary.rows.map(function (r) {
            return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>';
          }).join('') + '</dl>' +
          (summary.warnings.length
            ? '<ul class="send-summary__warn">' + summary.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>'
            : '') +
          (summary.blocked ? '' : '<p class="muted">Invitations already sent can’t be recalled. You can pause at any time.</p>');
        return confirmDialog(summary.title, '', summary.okLabel, { html: html, tone: 'primary' });
      })
      .then(function (ok) {
        if (!ok) return;
        // The list may have re-rendered while the dialog was open; click the live button.
        var live = document.body.contains(btn)
          ? btn
          : document.querySelector('[data-action="campStart"][data-id="' + CSS.escape(id) + '"]');
        if (!live) return;
        live.dataset.confirmed = '1';
        live.click();
      })
      .catch(function (err) { toast(err.message, 'error'); });
  }

  /* ---- Advisor ---- */
  var advisorThread = [];

  function advisorSeverityChip(s) {
    var map = { critical: 'danger', warning: 'warning', info: 'neutral' };
    var words = { critical: 'important', warning: 'worth a look', info: 'for your info' };
    return '<span class="chip chip--' + (map[s] || 'neutral') + '">' + esc(words[s] || s) + '</span>';
  }

  function loadAdvisor() {
    document.getElementById('advisorBody').innerHTML = skeletonCards(2);
    return api('/api/advisor')
      .then(function (d) { renderAdvisor(d); })
      .catch(function (e) {
        document.getElementById('advisorBody').innerHTML = '<div class="card"><p class="muted">' + esc(e.message) + '</p></div>';
      });
  }

  function advisorLinkAttrs(link) {
    if (!link || !link.view) return '';
    var attrs = ' data-advisor-link="1" data-link-view="' + esc(link.view) + '"';
    if (link.campaignId) attrs += ' data-link-campaign="' + esc(link.campaignId) + '"';
    if (link.sessionId) attrs += ' data-link-session="' + esc(link.sessionId) + '"';
    if (link.listId) attrs += ' data-link-list="' + esc(link.listId) + '"';
    return attrs;
  }

  function advisorRecCard(r) {
    return '<div class="card advisor">' +
      '<div class="conn__head"><span class="conn__name">' + esc(r.title) + '</span>' + advisorSeverityChip(r.severity) + '</div>' +
      '<p>' + esc(r.rationale) + '</p>' +
      (r.impact ? '<p class="muted">' + esc(r.impact) + '</p>' : '') +
      (r.actionLabel ? '<p class="muted">What this will change: <strong>' + esc(r.actionLabel) + '</strong></p>' : '') +
      (!r.action && !r.actionLabel ? '<p class="muted">Information only — nothing changes.</p>' : '') +
      '<div class="conn__actions">' +
        (r.action ? '<button class="btn btn--primary btn--sm" data-action="advisorApply" data-id="' + esc(r.id) + '">Do it</button>' : '') +
        (r.link ? '<button class="btn btn--outline btn--sm"' + advisorLinkAttrs(r.link) + '>' + esc(r.link.label || 'Open') + '</button>' : '') +
        '<button class="btn btn--ghost btn--sm" data-action="advisorDismiss" data-id="' + esc(r.id) + '">Ignore</button>' +
      '</div></div>';
  }

  function openAdvisorLink(btn) {
    var view = btn.getAttribute('data-link-view');
    var campaignId = btn.getAttribute('data-link-campaign');
    var sessionId = btn.getAttribute('data-link-session');

    if (view === 'campaign' && campaignId) {
      showView('campaigns');
      openCampaignDetail(campaignId);
      return;
    }
    if (view === 'campaign-crm' && campaignId) {
      openCampaignCrm(campaignId);
      return;
    }
    if (view === 'campaign-copy' && campaignId) {
      showView('campaigns');
      openCampaignDetail(campaignId).then(function () {
        if (currentCampaignId !== campaignId || !currentCampaign) return;
        var c = currentCampaign;
        if ((c.status === 'draft' || c.status === 'scheduled') && !c.startedAt) openEditCopy();
        else toast('Copy Coach is only available for draft or scheduled campaigns.', 'info');
      });
      return;
    }
    if (view === 'call' && sessionId) {
      showView('attendance');
      openSession(sessionId);
      return;
    }
    if (view === 'lists') {
      showView('lists');
      return;
    }
    if (view === 'senders') {
      showView('senders');
      return;
    }
    showView(homeView());
  }

  function renderAdvisor(d) {
    var el = document.getElementById('advisorBody');
    var a = d && d.analysis;

    if (!a) {
      el.innerHTML = '<div class="empty"><div class="empty__icon">' + icon('spark') + '</div>' +
        '<h2 class="empty__title">Nothing checked yet</h2>' +
        '<p class="empty__text">Press Check my setup to look over your accounts and your results. Only totals are used — never contact details.</p></div>';
      return;
    }

    var recs = a.recommendations || [];
    var open = recs.filter(function (r) { return r.state === 'open'; });
    var resolved = recs.filter(function (r) { return r.state !== 'open'; });

    var html =
      '<div class="card">' +
        '<div class="conn__head"><span class="conn__name">What I found</span>' +
          (a.provider ? '<span class="chip chip--success">' + esc(a.provider) + ' · ' + esc(a.model || '') + '</span>' : '<span class="chip chip--neutral">built-in checks</span>') +
          '<span class="chip chip--neutral">' + esc(relativeTime(a.createdAt)) + '</span></div>' +
        '<p>' + esc(a.summary) + '</p>' +
        (a.note ? '<p class="muted">' + esc(a.note) + '</p>' : '') +
      '</div>';

    html += '<h3 class="detail__sub">Suggestions (' + open.length + ' open)</h3>';
    html += open.length
      ? open.map(advisorRecCard).join('')
      : '<div class="card"><p class="muted">Nothing needs changing right now.</p></div>';

    if (resolved.length) {
      html += '<h3 class="detail__sub">Done</h3><div class="card">' +
        resolved.map(function (r) {
          return '<div class="advisor__row"><span class="chip chip--' + (r.state === 'applied' ? 'success' : 'neutral') + '">' + (r.state === 'applied' ? 'done' : 'ignored') + '</span>' +
            '<span>' + esc(r.title) + '</span>' +
            (r.actionLabel ? '<span class="muted">' + esc(r.actionLabel) + '</span>' : '') + '</div>';
        }).join('') + '</div>';
    }

    html += '<h3 class="detail__sub">Ask a question</h3>' +
      '<div class="card">' +
        '<div class="advisor__thread" id="advisorThread"></div>' +
        '<label class="field"><span class="field__label">Question</span>' +
          '<input id="advisorQuestion" placeholder="e.g. how long until campaign 1 finishes?" /></label>' +
        '<div class="conn__actions"><button class="btn btn--outline btn--sm" id="advisorAsk">Ask</button></div>' +
      '</div>';

    html += '<details class="card"><summary>What we sent the AI</summary>' +
      '<table class="map"><thead><tr><th>Item</th><th>Sent?</th><th>Note</th></tr></thead><tbody>' +
      (d.appendix || []).map(function (row) {
        return '<tr><td>' + esc(row.field) + '</td><td>' + (row.included ? 'yes' : '<strong>no</strong>') + '</td>' +
          '<td class="muted">' + esc(row.note) + '</td></tr>';
      }).join('') + '</tbody></table></details>';

    if ((d.log || []).length) {
      html += '<h3 class="detail__sub">Changes you\'ve applied</h3><div class="card">' +
        d.log.map(function (e) {
          return '<div class="advisor__row"><span class="chip chip--' + (e.ok ? 'success' : 'danger') + '">' + (e.ok ? 'done' : 'failed') + '</span>' +
            '<span>' + esc(e.description || e.title) + '</span>' +
            '<span class="muted">' + esc(relativeTime(e.at)) + (e.actor ? ' · ' + esc(e.actor) : '') + '</span></div>';
        }).join('') + '</div>';
    }

    el.innerHTML = html;
    paintAdvisorThread();
  }

  function paintAdvisorThread() {
    var el = document.getElementById('advisorThread');
    if (!el) return;
    el.innerHTML = advisorThread.map(function (m) {
      return '<div class="advisor__msg advisor__msg--' + m.role + '">' + esc(m.text) + '</div>';
    }).join('');
  }

  function appendAdvisorMessage(role, text) {
    advisorThread.push({ role: role, text: text });
    paintAdvisorThread();
  }

  function askAdvisorQuestion() {
    var input = document.getElementById('advisorQuestion');
    if (!input) return;
    var q = String(input.value || '').trim();
    if (!q) return;
    input.value = '';
    appendAdvisorMessage('you', q);

    var btn = document.getElementById('advisorAsk');
    withBusy(btn, api('/api/advisor/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q }) }))
      .then(function (r) { appendAdvisorMessage('advisor', r.answer || '(no answer returned)'); })
      .catch(function (err) { appendAdvisorMessage('advisor', 'Error: ' + err.message); });
  }

  $('#advisorAnalyze').addEventListener('click', function () {
    var btn = this;
    withBusy(btn, api('/api/advisor/analyze', { method: 'POST' }))
      .then(function () {
        advisorThread = [];
        toast('Done — here is what I found', 'success');
        return loadAdvisor();
      })
      .catch(function (e) { toast(e.message, 'error'); });
  });

  $('#advisorBody').addEventListener('click', function (e) {
    if (e.target.closest('#advisorAsk')) {
      askAdvisorQuestion();
      return;
    }

    var link = e.target.closest('[data-advisor-link]');
    if (link) {
      openAdvisorLink(link);
      return;
    }

    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var id = btn.dataset.id;

    if (btn.dataset.action === 'advisorApply') {
      withBusy(btn, api('/api/advisor/recommendations/' + id + '/apply', { method: 'POST' }))
        .then(function (r) {
          toast('Done: ' + (r.description || 'change saved'), 'success');
          loadAdvisor();
          loadCampaigns();
          loadSenders();
        })
        .catch(function (err) { toast(err.message, 'error'); });
    } else if (btn.dataset.action === 'advisorDismiss') {
      withBusy(btn, api('/api/advisor/recommendations/' + id + '/dismiss', { method: 'POST' }))
        .then(function () { toast('Dismissed', 'success'); loadAdvisor(); })
        .catch(function (err) { toast(err.message, 'error'); });
    }
  });

  /* ---- How it works (single source of truth for the tour too) ---- */
  var HELP_STEPS = [
    {
      title: 'Start here: a campaign',
      body: 'A campaign is one event, the people to invite, and the accounts that send it, all in one place. Everything else here feeds into it.'
    },
    {
      title: 'Link a Google account',
      body: 'Connect the Google account you want to send from. We keep an eye on its calendar, so every reply comes straight back to us.'
    },
    {
      title: 'Add your contacts',
      body: 'Upload a spreadsheet or paste a list of people, then tell the AI how to group them — for example hot, warm and cold.'
    },
    {
      title: 'Set what each account may send',
      body: 'Give each account a limit per day and per hour, choose which hours it may send, and warm a brand new account up slowly.'
    },
    {
      title: 'Send to a big list safely',
      body: 'A campaign shares one contact list across several accounts and spreads the sending over days, so it never looks like spam.'
    },
    {
      title: 'Watch who replies',
      body: 'Yes, No and Maybe come back on their own, and are copied into Vibesuite with the status and tags you picked.'
    },
    {
      title: 'See who turned up',
      body: 'Link a call and we match joiners against the people you invited. After the call, Send results labels them, adds them to workflows, or sends the call report to your webhook.'
    },
    {
      title: 'Send a one-off invitation',
      body: 'For a single event you can skip the campaign and invite one contact list from one account straight away.'
    },
    {
      title: 'Teach the AI your words',
      body: 'Add notes and documents so anything the AI writes back sounds like you.'
    },
    {
      title: 'Ask the Assistant',
      body: 'The Assistant looks at your own numbers and suggests small changes. Nothing changes until you press Do it.'
    },
    {
      title: 'Bring your team in',
      body: 'Invite the people who need access and choose whether they are an owner, an admin, a member, or a viewer (view only — best for clients).'
    }
  ];

  /* Each tour stop reuses the matching How-it-works text, so the two can never drift. */
  var TOUR_STEPS = [
    { help: 0, view: 'campaigns', target: '#campaignNew', placement: 'bottom' },
    { help: 1, view: 'connections', target: '#newConnectionBtn', placement: 'bottom' },
    { help: 2, view: 'lists', target: '#newListBtn', placement: 'bottom' },
    { help: 3, view: 'senders', target: '#sendersList', placement: 'bottom', adminOnly: true },
    { help: 4, view: 'campaigns', target: '[data-view="campaigns"]', placement: 'right' },
    { help: 5, view: 'invites', target: '[data-view="invites"]', placement: 'right' },
    { help: 6, view: 'attendance', target: '[data-view="attendance"]', placement: 'right' },
    { help: 7, view: 'invites', target: '#inviteSend', placement: 'top' },
    { help: 8, view: 'knowledge', target: '#newKnowledgeBtn', placement: 'bottom' },
    { help: 9, view: 'advisor', target: '#advisorAnalyze', placement: 'bottom', adminOnly: true },
    { help: 10, view: 'team', target: '#newMemberBtn', placement: 'bottom', adminOnly: true }
  ];

  function openHowItWorks() {
    closeAllMenus();
    document.getElementById('howItWorksBody').innerHTML = HELP_STEPS.map(function (s, i) {
      return '<div class="help-step"><span class="help-step__num">' + (i + 1) + '</span><div>' +
        '<div class="help-step__title">' + esc(s.title) + '</div>' +
        '<p class="help-step__body">' + esc(s.body) + '</p></div></div>';
    }).join('');
    openModal('howItWorks');
  }

  /* ---- Guided tour ---- */
  var TOUR_KEY = 'vs.tour.v1';
  var tourState = { index: 0, steps: [], open: false, view: null, handler: null };

  function tourAlreadySeen() {
    try { return localStorage.getItem(TOUR_KEY) === 'done'; } catch (e) { return true; }
  }

  function rememberTour() {
    try { localStorage.setItem(TOUR_KEY, 'done'); } catch (e) { /* private mode: just do not remember */ }
  }

  function tourPlace(rect, placement) {
    var pad = 6;
    var cut = document.getElementById('tourCut');
    var card = document.getElementById('tourCard');

    cut.style.left = (rect.left - pad) + 'px';
    cut.style.top = (rect.top - pad) + 'px';
    cut.style.width = (rect.width + pad * 2) + 'px';
    cut.style.height = (rect.height + pad * 2) + 'px';

    var cw = card.offsetWidth || 330;
    var ch = card.offsetHeight || 190;
    var vw = window.innerWidth;
    var vh = window.innerHeight;
    var gap = 14;

    // The rail is vertical, so most stops want the card beside the target, not below it. Below the
    // mobile breakpoint the rail lies flat along the top, so "beside" becomes "below" again.
    if (placement === 'right' && vw <= 900) placement = 'bottom';

    if (placement === 'right' || placement === 'left') {
      var side = placement === 'right' ? rect.right + gap : rect.left - cw - gap;
      // Flip to the other side rather than letting the card run off the edge.
      if (side + cw > vw - 10) side = rect.left - cw - gap;
      if (side < 10) side = rect.right + gap;

      card.style.left = Math.min(Math.max(10, side), Math.max(10, vw - cw - 10)) + 'px';
      card.style.top = Math.min(Math.max(10, rect.top + rect.height / 2 - ch / 2), Math.max(10, vh - ch - 10)) + 'px';
      return;
    }

    var top = placement === 'top' ? rect.top - ch - gap : rect.bottom + gap;
    if (top < 10) top = rect.bottom + gap;
    if (top + ch > vh - 10) top = Math.max(10, rect.top - ch - gap);

    card.style.top = top + 'px';
    card.style.left = Math.min(Math.max(10, rect.left + rect.width / 2 - cw / 2), vw - cw - 10) + 'px';
  }

  function tourPaint() {
    var step = tourState.steps[tourState.index];
    if (!step) { tourStop(); return; }

    var help = HELP_STEPS[step.help] || { title: '', body: '' };
    document.getElementById('tourCount').textContent = 'Step ' + (tourState.index + 1) + ' of ' + tourState.steps.length;
    document.getElementById('tourTitle').textContent = help.title;
    document.getElementById('tourBody').textContent = help.body;
    document.getElementById('tourPrev').disabled = tourState.index === 0;
    document.getElementById('tourNext').textContent = tourState.index === tourState.steps.length - 1 ? 'Done' : 'Next';

    var el = document.querySelector(step.target);
    var rect = el ? el.getBoundingClientRect() : null;

    // Nothing to point at — the tab is hidden for this role, or the panel is empty. Move on
    // quietly instead of floating a tooltip in the middle of nowhere.
    if (!rect || !rect.width || !rect.height) {
      if (tourState.index >= tourState.steps.length - 1) { tourStop(); return; }
      tourState.index += 1;
      tourAdvance();
      return;
    }

    try { el.scrollIntoView({ block: 'center', inline: 'center' }); } catch (e) { /* ignore */ }
    tourPlace(el.getBoundingClientRect(), step.placement);
  }

  function tourAdvance() {
    var step = tourState.steps[tourState.index];
    if (!step) { tourStop(); return; }

    // Switch tabs before measuring, then measure on the next frame so layout has settled.
    if (step.view && tourState.view !== step.view) {
      tourState.view = step.view;
      showView(step.view);
    }
    requestAnimationFrame(function () {
      if (tourState.open) tourPaint();
    });
  }

  function tourGoto(index) {
    if (index < 0) return;
    if (index >= tourState.steps.length) { tourStop(); return; }
    tourState.index = index;
    tourAdvance();
  }

  function tourStart(force) {
    if (!force && tourAlreadySeen()) return;

    closeAllMenus();
    var privileged = isAdmin() || !authState.enabled;
    tourState.steps = TOUR_STEPS.filter(function (s) { return !s.adminOnly || privileged; });
    tourState.index = 0;
    tourState.view = null;
    tourState.open = true;

    document.getElementById('tourRoot').hidden = false;

    tourState.handler = function () { if (tourState.open) tourPaint(); };
    window.addEventListener('resize', tourState.handler);
    window.addEventListener('scroll', tourState.handler, true);

    tourAdvance();
  }

  function tourStop() {
    if (!tourState.open) return;
    tourState.open = false;
    document.getElementById('tourRoot').hidden = true;

    if (tourState.handler) {
      window.removeEventListener('resize', tourState.handler);
      window.removeEventListener('scroll', tourState.handler, true);
      tourState.handler = null;
    }
    rememberTour();
  }

  function refreshTourCta() {
    var cta = document.getElementById('emptyTourCta');
    if (cta) cta.hidden = tourAlreadySeen();
  }

  document.addEventListener('keydown', function (e) {
    if (!tourState.open) return;
    if (e.key === 'Escape') { tourStop(); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); tourGoto(tourState.index + 1); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); tourGoto(tourState.index - 1); }
  });

  $('#tourNext').addEventListener('click', function () { tourGoto(tourState.index + 1); });
  $('#tourPrev').addEventListener('click', function () { tourGoto(tourState.index - 1); });
  $('#tourSkip').addEventListener('click', tourStop);
  $('#tourStart').addEventListener('click', function () { tourStart(true); });
  $('#helpHowItWorks').addEventListener('click', openHowItWorks);
  $('#howItWorksTour').addEventListener('click', function () { closeModal('howItWorks'); tourStart(true); });
  $('#emptyTourCta').addEventListener('click', function () { tourStart(true); });

  /** Whether this person's menu shows a tab (the walkthrough skips tabs they cannot open). */
  function canSeeView(view) {
    var link = document.querySelector('.rail__link[data-view="' + view + '"]');
    return !!link && !link.hidden;
  }

  /* ---- First sign-in welcome ----
   * Offered once per person (the answer is stored on their user record by /api/auth/welcome), so a
   * new client is invited to the walkthrough on first sign-in and never nagged after that. */
  function answerWelcome() {
    authState.showWelcome = false;
    closeModal('welcome');
    api('/api/auth/welcome', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      .catch(function () { /* worst case the offer shows once more next time */ });
  }

  function offerWelcome() {
    if (!authState.showWelcome || demoMode.on || walkthroughOpen()) return;
    // Length for this person's version (viewers skip the setup tabs), and whether it will use sample data.
    fetch('/static/walkthrough/cues.json', { credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var secs = WalkthroughPlayer.playableCues(data, canSeeView).reduce(function (sum, c) {
          return sum + WalkthroughPlayer.estimateSeconds(c.text) + 1;
        }, 0);
        document.getElementById('welcomeMinutes').textContent = String(Math.max(1, Math.round(secs / 60)));
      })
      .catch(function () { /* keep the default */ });
    api('/api/campaigns')
      .then(function (d) { document.getElementById('welcomeSample').hidden = (d.campaigns || []).length > 0; })
      .catch(function () { /* leave the note hidden */ });
    openModal('welcome');
  }

  document.getElementById('welcomeWatch').addEventListener('click', function () { answerWelcome(); startWalkthrough(); });
  document.getElementById('welcomeTour').addEventListener('click', function () { answerWelcome(); tourStart(true); });
  document.getElementById('welcomeLater').addEventListener('click', function () {
    answerWelcome();
    toast('You can watch the walkthrough any time from the ? at the top.', 'info');
  });
  document.getElementById('welcomeClose').addEventListener('click', function () { answerWelcome(); });

  /* ---- Audio walkthroughs (walkthroughPlayer.js) ----
   * Narrated versions of the tour: the voice-over cues drive the screen, and each recording's end
   * moves it on. The full client walkthrough lives in public/walkthrough/, the short admin overview
   * in public/walkthrough/overview/ (scripts: docs/voiceover/). */
  function makeWalkthrough(base) {
    return WalkthroughPlayer.create({
      cuesUrl: base + 'cues.json',
      audioBase: base + 'audio/',
      manifestUrl: base + 'audio/manifest.json',
      showView: showView,
      openModal: openModal,
      openModalIds: function () { return openStack.slice(); },
      closeMenus: closeAllMenus,
      closeAllModals: function () {
        // The pre-send summary is a confirm dialog: answer it with Cancel so nothing is sent.
        var cancel = document.getElementById('confirmCancel');
        if (cancel && openStack.indexOf('confirmBackdrop') !== -1) cancel.click();
        openStack.slice().reverse().forEach(function (id) { closeModal(id); });
      },
      canSeeView: canSeeView,
      beforeStart: function () { tourStop(); closeAllMenus(); },
      afterStop: function () {
        // Sample data switched on just for the walkthrough goes away with it.
        if (demoMode.on && demoMode.fromWalkthrough) { leaveDemo(); return; }
        showView(homeView());
      }
    });
  }
  var walkthrough = makeWalkthrough('/static/walkthrough/');
  var overviewWalk = makeWalkthrough('/static/walkthrough/overview/');

  function walkthroughOpen() {
    return walkthrough.isOpen() || overviewWalk.isOpen();
  }

  /**
   * An account with no campaigns yet would walk through empty pages, so the walkthrough brings in
   * the sample business for its duration. Accounts with their own data see their own data.
   */
  function startWalkthrough(opts, player) {
    player = player || walkthrough;
    if (walkthroughOpen()) return; // the open one blocks the page, so this is only a double click
    var ready = demoMode.on
      ? Promise.resolve()
      : api('/api/campaigns')
        .then(function (d) { if (!(d.campaigns || []).length) enterDemo({ fromWalkthrough: true }); })
        .catch(function () { /* can't tell: walk through whatever is there */ });
    ready.then(function () { return player.start(opts); }).catch(function (err) {
      toast('The walkthrough could not start: ' + err.message, 'error');
    });
  }

  function showDemoBanner() {
    if (document.getElementById('demoBanner')) return;
    var bar = document.createElement('div');
    bar.id = 'demoBanner';
    bar.className = 'demo-banner';
    bar.setAttribute('role', 'status');
    // Wide screens: a pill in the top bar. Phones: a slim bar under the top bar, so it never covers the menus.
    bar.innerHTML = '<span><strong>Sample data</strong><span class="demo-banner__more"> · made-up business, nothing is saved or sent</span></span>' +
      '<button type="button" class="btn btn--ghost btn--sm" id="demoLeave" aria-label="Leave sample data">' +
      '<span class="demo-banner__more">Leave sample data</span><span class="demo-banner__short">Leave</span></button>';
    var topbar = document.querySelector('.topbar');
    if (topbar && topbar.parentNode) topbar.parentNode.insertBefore(bar, topbar.nextSibling);
    else document.body.appendChild(bar);
    document.getElementById('demoLeave').addEventListener('click', function () {
      demoMode.fromWalkthrough = false; // leave once, below, not again from the walkthrough's stop
      if (walkthrough.isOpen()) walkthrough.stop();
      if (overviewWalk.isOpen()) overviewWalk.stop();
      leaveDemo();
    });
  }

  /** Switch to the sample business. `boot` is set when the page is still starting up and loads everything itself. */
  function enterDemo(opts) {
    opts = opts || {};
    demoMode.on = true;
    demoMode.fromWalkthrough = !!opts.fromWalkthrough;
    FormatDate.setDisplayZone(DemoData.timeZone); // leaveDemo reloads the page, which resets it
    crmFullState = newCrmState(null, CRM_FULL_LIMIT);
    crmTabState = newCrmState(null, CRM_TAB_LIMIT);
    deliverabilityData = null;
    showDemoBanner();
    if (!opts.boot) load();
  }

  /** Back to the real account. A fresh page load guarantees no sample record lingers in memory. */
  function leaveDemo() {
    var params = new URLSearchParams(window.location.search);
    params.delete('demo');
    var rest = params.toString();
    window.location.replace(window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
  }

  $('#walkStart').addEventListener('click', function () { closeAllMenus(); startWalkthrough(); });
  // The two-minute overview is for owners and admins (the menu item is marked data-admin).
  $('#overviewStart').addEventListener('click', function () { closeAllMenus(); startWalkthrough(null, overviewWalk); });
  $('#howItWorksWalk').addEventListener('click', function () { closeModal('howItWorks'); startWalkthrough(); });

  /* ---- Cross-campaign statistics ---- */
  var statsDays = 30;
  var statsTicket = 0;
  var statsInsightsTicket = 0;

  /**
   * A brand-new account has nothing to chart, and a wall of zeros looks broken rather than new.
   * This is a client-side stand-in: never sent to the server, never stored, and replaced the moment
   * real invitations or sessions exist.
   */
  function sampleDaily(days) {
    var shape = [4, 9, 14, 7, 0, 0, 11, 18, 22, 16, 9, 3, 0, 6, 13, 19, 24, 21, 15, 8, 2, 0, 7, 12, 17, 20, 14, 9, 5, 3];
    var out = [];
    var today = Date.now();
    for (var i = days - 1; i >= 0; i--) {
      out.push({
        date: new Date(today - i * 86400000).toISOString().slice(0, 10),
        sent: shape[(days - 1 - i) % shape.length]
      });
    }
    return out;
  }

  function sampleVerification(total) {
    var checked = Math.round(total * 0.9);
    var deliverable = Math.round(checked * 0.86);
    var undeliverable = Math.round(checked * 0.02);
    var doNotSend = Math.round(checked * 0.005);
    var catchAll = Math.round(checked * 0.07);
    var unknown = Math.max(0, checked - deliverable - undeliverable - doNotSend - catchAll);
    return {
      total: total,
      checked: checked,
      deliverable: deliverable,
      undeliverable: undeliverable,
      doNotSend: doNotSend,
      catchAll: catchAll,
      unknown: unknown,
      unchecked: Math.max(0, total - checked)
    };
  }

  function sampleOverview(days) {
    var daily = sampleDaily(days);
    var invitations = daily.reduce(function (a, d) { return a + d.sent; }, 0);
    var accepted = Math.round(invitations * 0.38);
    var declined = Math.round(invitations * 0.11);
    var tentative = Math.round(invitations * 0.06);
    var first = Math.round(invitations * 0.52);
    var second = Math.round(invitations * 0.31);
    var third = invitations - first - second;
    var mailboxes = [
      {
        name: 'maya@yourcompany.com', sent: first,
        accepted: Math.round(first * 0.41), declined: Math.round(first * 0.09),
        tentative: Math.round(first * 0.06), attended: Math.round(first * 0.3), noShow: 44
      },
      {
        name: 'theo@yourcompany.com', sent: second,
        accepted: Math.round(second * 0.35), declined: Math.round(second * 0.14),
        tentative: Math.round(second * 0.05), attended: Math.round(second * 0.24), noShow: 28
      },
      {
        name: 'sam@yourcompany.com', sent: third,
        accepted: Math.round(third * 0.32), declined: Math.round(third * 0.1),
        tentative: 4, attended: 18, noShow: 12
      }
    ];
    var attendances = mailboxes.reduce(function (a, m) { return a + m.attended; }, 0);
    var noShows = mailboxes.reduce(function (a, m) { return a + m.noShow; }, 0);
    return {
      days: days,
      totals: {
        campaigns: 5,
        activeCampaigns: 2,
        invitations: invitations,
        pending: 214,
        failed: 6,
        sessions: 3,
        attendances: attendances,
        noShows: noShows,
        acceptanceRate: 38,
        responseRate: accepted + tentative
          ? Math.round((accepted / (accepted + tentative)) * 1000) / 10
          : 0,
        attendanceRate: Math.round((attendances / (attendances + noShows)) * 1000) / 10
      },
      rsvp: {
        accepted: accepted,
        declined: declined,
        tentative: tentative,
        noResponse: invitations - accepted - declined - tentative
      },
      verification: sampleVerification(invitations),
      daily: daily,
      byMailbox: mailboxes,
      topCampaigns: (function () {
        var specs = [
          { id: 'sample-1', name: 'October product webinar', status: 'active', share: 0.42, rate: 0.41, maybe: 0.08, fail: 0.02, show: 0.76 },
          { id: 'sample-2', name: 'Partner briefing', status: 'completed', share: 0.26, rate: 0.33, maybe: 0.17, fail: 0.04, show: 0.72 },
          { id: 'sample-3', name: 'Customer roundtable', status: 'completed', share: 0.18, rate: 0.36, maybe: 0.12, fail: 0.01, show: 0.7 },
          { id: 'sample-4', name: 'Beta invitations', status: 'paused', share: 0.09, rate: 0.28, maybe: 0.3, fail: 0.06, show: 0.65 },
          { id: 'sample-5', name: 'Re-engagement', status: 'draft', share: 0.05, rate: 0.2, maybe: 0.35, fail: 0.03, show: 0.5 }
        ];
        return specs.map(function (s) {
          var sent = Math.round(invitations * s.share);
          var accepted = Math.round(sent * s.rate);
          var tentative = Math.round(sent * s.maybe);
          var failed = Math.round(sent * s.fail);
          return {
            id: s.id, name: s.name, status: s.status,
            sent: sent, failed: failed,
            failedRate: sent + failed ? Math.round((failed / (sent + failed)) * 1000) / 10 : 0,
            accepted: accepted, tentative: tentative,
            responseRate: accepted + tentative
              ? Math.round((accepted / (accepted + tentative)) * 1000) / 10
              : 0,
            verification: sampleVerification(sent),
            attended: Math.round(accepted * s.show)
          };
        });
      })()
    };
  }

  /** One shared verdict for the Yes ÷ (Yes + Maybe) KPI. */
  function yesRateVerdict(rate, positive) {
    var api = window.RateTone;
    if (!api) return { tone: 'neutral', label: 'No replies', text: '—' };
    var hasData = Number(positive) > 0;
    var verdict = api.classify(rate, hasData);
    return { tone: verdict.tone, label: verdict.label, text: api.format(rate, hasData) };
  }

  function yesRateChip(rate, positive) {
    var verdict = yesRateVerdict(rate, positive);
    var detail = 'Yes rate ' + verdict.text + ' — ' + verdict.label;
    return '<span class="chip chip--' + verdict.tone + '" title="' + esc(detail) +
      '" aria-label="' + esc(detail) + '">' + esc(verdict.text) + '</span>';
  }

  /** When sending starts (scheduled) or started (once it has begun). Shown on the card and in Details. */
  function campStartChip(c) {
    if (c.status === 'scheduled' && c.scheduledStartAt && !c.startedAt) {
      return '<span class="chip chip--neutral">Starts ' + esc(prettyDateZ(c.scheduledStartAt)) + '</span>';
    }
    if (c.startedAt) return '<span class="chip chip--neutral">Started ' + esc(prettyDateZ(c.startedAt)) + '</span>';
    return '';
  }

  function statCard(label, value, note, tone, valueTone) {
    value = fmtCount(value);
    return '<div class="stat' + (tone ? ' stat--' + tone : '') + '">' +
      '<div class="stat__value' + (valueTone ? ' stat__value--' + valueTone : '') + '">' + value + '</div>' +
      '<div class="stat__label">' + esc(label) + '</div>' +
      (note ? '<div class="stat__label">' + esc(note) + '</div>' : '') +
      '</div>';
  }

  /* ---- Statistics export ---- */
  var CAMPAIGN_EXPORT_SCOPES = ['campaigns', 'campaign-senders', 'campaign-variants'];
  var OVERVIEW_EXPORT_SCOPES = ['summary', 'daily', 'mailboxes'];
  var statsExportCampaignList = [];
  var statsExportSessionList = [];

  function isCampaignExportScope(scope) {
    return CAMPAIGN_EXPORT_SCOPES.indexOf(scope) !== -1;
  }

  function isOverviewExportScope(scope) {
    return OVERVIEW_EXPORT_SCOPES.indexOf(scope) !== -1;
  }

  /** Fetch only the list this scope can filter by; a failure leaves "All" usable. */
  function loadStatsExportLists(scope) {
    var jobs = [];
    if (isCampaignExportScope(scope)) {
      jobs.push(api('/api/campaigns').then(function (r) {
        statsExportCampaignList = r.campaigns || [];
      }).catch(function (e) {
        statsExportCampaignList = [];
        toast('Could not load campaigns to filter by: ' + e.message, 'info');
      }));
    }
    if (scope === 'calls') {
      jobs.push(api('/api/sessions').then(function (r) {
        statsExportSessionList = r.sessions || [];
      }).catch(function (e) {
        statsExportSessionList = [];
        toast('Could not load calls to filter by: ' + e.message, 'info');
      }));
    }
    return Promise.all(jobs);
  }

  function renderStatsExportTargets(scope, selectedId) {
    var wrap = document.getElementById('statsExportTargetWrap');
    var label = document.getElementById('statsExportTargetLabel');
    var select = document.getElementById('statsExportTarget');
    var campaigns = isCampaignExportScope(scope);
    var calls = scope === 'calls';
    if (!campaigns && !calls) {
      wrap.hidden = true;
      select.innerHTML = '';
      return;
    }
    wrap.hidden = false;
    label.textContent = campaigns ? 'Only this campaign' : 'Only this call';
    var items = campaigns ? statsExportCampaignList : statsExportSessionList;
    var options = ['<option value="">' + (campaigns ? 'All campaigns' : 'All calls') + '</option>'];
    items.forEach(function (item) {
      var text = campaigns
        ? (item.name + (item.status ? ' · ' + item.status : ''))
        : (item.title + (item.startTime ? ' · ' + prettyDate(item.startTime) : ''));
      options.push('<option value="' + esc(item.id) + '">' + esc(text) + '</option>');
    });
    select.innerHTML = options.join('');
    if (selectedId) {
      var exists = items.some(function (item) { return item.id === selectedId; });
      if (exists) select.value = selectedId;
    }
  }

  function applyStatsExportDefaults(scope) {
    var period = document.getElementById('statsExportPeriod');
    var allOption = period.querySelector('option[value="all"]');
    var hint = document.getElementById('statsExportHint');
    if (isOverviewExportScope(scope)) {
      allOption.disabled = true;
      period.value = 'page';
      hint.textContent = 'Summary, daily and sending-account exports use the page period (last ' +
        statsDays + ' days). One file per export.';
    } else {
      allOption.disabled = false;
      period.value = 'all';
      hint.textContent = 'Campaign and call exports include every record unless you choose the page period. One file per export.';
    }
  }

  function openStatsExport(options) {
    options = options || {};
    var scope = options.scope || 'summary';
    if (!isOverviewExportScope(scope) && !isCampaignExportScope(scope) && scope !== 'calls') scope = 'summary';
    document.getElementById('statsExportScope').value = scope;
    document.getElementById('statsExportFormat').value = 'csv';
    renderStatsExportTargets(scope, options.campaignId || options.sessionId || '');
    applyStatsExportDefaults(scope);
    openModal('statsExportModal');
    loadStatsExportLists(scope).then(function () {
      renderStatsExportTargets(scope, options.campaignId || options.sessionId || '');
    });
  }

  function onStatsExportScopeChange(scope) {
    renderStatsExportTargets(scope, '');
    applyStatsExportDefaults(scope);
    loadStatsExportLists(scope).then(function () {
      renderStatsExportTargets(scope, '');
    });
  }

  function statsExportUrl() {
    var scope = document.getElementById('statsExportScope').value;
    var period = document.getElementById('statsExportPeriod').value;
    var format = document.getElementById('statsExportFormat').value;
    var target = document.getElementById('statsExportTarget').value;
    var params = new URLSearchParams();
    params.set('scope', scope);
    params.set('period', period === 'all' ? 'all' : String(statsDays));
    params.set('format', format === 'json' ? 'json' : 'csv');
    if (target && isCampaignExportScope(scope)) params.set('campaignId', target);
    if (target && scope === 'calls') params.set('sessionId', target);
    return '/api/stats/export?' + params.toString();
  }

  function downloadStatsExport() {
    var button = document.getElementById('statsExportDownload');
    if (demoMode.on) { toast(DemoData.BLOCKED_MESSAGE, 'info'); return; }
    withBusy(button, fetch(statsExportUrl(), { credentials: 'same-origin' }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          throw new Error(friendly(res.status, data.error || res.statusText));
        });
      }
      var disposition = res.headers.get('Content-Disposition') || '';
      var match = /filename="([^"]+)"/.exec(disposition);
      return res.blob().then(function (blob) {
        var objectUrl = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = objectUrl;
        link.download = match ? match[1] : 'vibesuite-export.csv';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(objectUrl); }, 1000);
        toast('Export downloaded', 'success');
      });
    })).catch(function (e) {
      toast(e.message, 'error');
    });
  }


  /**
   * The Statistics tab reads the same stored analysis as the Assistant tab. It never calls the AI
   * on a period change: Check this period is the only action that spends a request, and the
   * built-in rules still run when no provider is configured.
   */
  function loadStatsInsights() {
    var card = document.getElementById('statsInsightsCard');
    var el = document.getElementById('statsInsights');
    if (!card || !el) return Promise.resolve();

    statsInsightsTicket += 1;
    var ticket = statsInsightsTicket;
    var allowed = !authState.enabled || isAdmin();
    card.hidden = !allowed;
    if (!allowed) {
      el.innerHTML = '';
      return Promise.resolve();
    }

    el.innerHTML = '<div class="skeleton skel-card"></div>';
    return api('/api/advisor')
      .then(function (d) {
        if (ticket !== statsInsightsTicket) return;
        renderStatsInsights(d);
      })
      .catch(function (e) {
        if (ticket !== statsInsightsTicket) return;
        el.innerHTML = '<p class="muted">Could not load suggestions: ' + esc(e.message) + '</p>';
      });
  }

  function renderStatsInsights(d) {
    var el = document.getElementById('statsInsights');
    var a = d && d.analysis;

    if (!a) {
      el.innerHTML = '<div class="empty">' +
        '<div class="empty__icon">' + icon('spark') + '</div>' +
        '<h2 class="empty__title">No suggestions yet</h2>' +
        '<p class="empty__text">Press Check this period to look over the last ' + statsDays +
        ' days. Built-in checks work without an AI provider, and nothing changes until you press Do it.</p></div>' +
        '<div class="conn__actions"><button class="btn btn--ghost btn--sm" data-stats-open-assistant>Open Assistant</button></div>';
      return;
    }

    var recs = a.recommendations || [];
    var open = recs.filter(function (r) { return r.state === 'open'; });
    var resolved = recs.filter(function (r) { return r.state !== 'open'; });
    var days = Number(a.days);
    var hasPeriod = Number.isFinite(days) && days > 0;
    var mismatch = !hasPeriod || days !== statsDays;

    var html =
      '<div class="conn__head">' +
        '<span class="conn__name">' + (hasPeriod ? 'Last ' + days + ' days' : 'Stored analysis') + '</span>' +
        (a.provider
          ? '<span class="chip chip--success">' + esc(a.provider) + ' · ' + esc(a.model || '') + '</span>'
          : '<span class="chip chip--neutral">built-in checks</span>') +
        '<span class="chip chip--neutral">' + esc(relativeTime(a.createdAt)) + '</span>' +
      '</div>' +
      '<p>' + esc(a.summary) + '</p>' +
      (a.note ? '<p class="muted">' + esc(a.note) + '</p>' : '');

    if (mismatch) {
      html += '<div class="sample-banner"><div>' +
        (hasPeriod
          ? 'This analysis covers the last ' + days + ' days, but Statistics is showing the last ' +
            statsDays + ' days. Press Check this period to refresh it.'
          : 'This analysis was saved before periods were recorded. Press Check this period to line it up with the last ' +
            statsDays + ' days.') +
        '</div></div>';
    }

    if (open.length) {
      html += '<h4 class="detail__sub">' + open.length + ' suggestion' + (open.length === 1 ? '' : 's') + '</h4>' +
        open.map(advisorRecCard).join('');
    } else {
      html += '<p class="muted">No open suggestions' + (hasPeriod ? ' for the last ' + days + ' days' : '') + '.</p>';
    }

    if (resolved.length) {
      html += '<p class="muted">' + resolved.length + ' already handled.</p>';
    }

    html += '<div class="conn__actions"><button class="btn btn--ghost btn--sm" data-stats-open-assistant>Open Assistant</button></div>';
    el.innerHTML = html;
  }

  function loadStatsOverview() {
    var kpis = document.getElementById('statsKpis');
    if (!kpis) return Promise.resolve();

    // A slow reply for a period the user already moved away from must not overwrite the newer one.
    statsTicket += 1;
    var ticket = statsTicket;

    var statSkeleton = '<div class="skeleton skel-stat"></div>';
    kpis.innerHTML = statSkeleton + statSkeleton + statSkeleton + statSkeleton;
    document.getElementById('statsBanner').innerHTML = '';
    ['statsDaily', 'statsRsvp', 'statsMailboxes', 'statsCampaigns', 'statsVerification'].forEach(function (id) {
      document.getElementById(id).innerHTML = '<div class="skeleton skel-card"></div>';
    });
    loadStatsInsights();

    return api('/api/stats/overview?days=' + statsDays).then(function (data) {
      if (ticket !== statsTicket) return;
      var empty = data.hasActivity === false ||
        (data.hasActivity === undefined && !data.totals.invitations && !data.totals.sessions);
      renderStatsOverview(empty ? sampleOverview(data.days) : data, empty);
    }).catch(function (e) {
      if (ticket !== statsTicket) return;
      kpis.innerHTML = '';
      document.getElementById('statsBanner').innerHTML =
        '<div class="sample-banner"><div>Could not load statistics: ' + esc(e.message) + '</div></div>';
    });
  }

  function renderStatsOverview(data, sample) {
    var t = data.totals;
    var r = data.rsvp;
    var yes = yesRateVerdict(t.responseRate, r.accepted + r.tentative);
    var yesNote = (r.accepted + r.tentative)
      ? r.accepted + ' yes · ' + r.tentative + ' maybe · KPI >70% · ' + yes.label
      : 'No yes or maybe replies yet';

    document.getElementById('statsBanner').innerHTML = sample
      ? '<div class="sample-banner"><div><strong>Sample data — nothing here is real.</strong> ' +
        'It shows what this page looks like once invitations go out. As soon as your first invitation ' +
        'is sent, your own numbers replace it automatically.</div></div>'
      : '';

    document.getElementById('statsKpis').innerHTML =
      statCard('Invitations sent', t.invitations, t.campaigns + ' in period · ' + t.activeCampaigns + ' active now') +
      statCard('Yes rate', yes.text, yesNote, yes.tone, yes.tone) +
      statCard('Attendances', t.attendances, t.sessions + ' session' + (t.sessions === 1 ? '' : 's') + ' · ' + t.noShows + ' no-shows', 'success') +
      statCard('Still waiting', t.pending, t.failed + ' failed to send', 'warning');

    var daily = data.daily || [];
    var max = daily.reduce(function (m, d) { return Math.max(m, d.sent); }, 1);
    var bars = daily.map(function (d) {
      var height = Math.max(d.sent ? 4 : 1, Math.round((d.sent / max) * 100));
      var title = d.date + ': ' + d.sent + ' invitation' + (d.sent === 1 ? '' : 's');
      return '<div class="chart__col" title="' + esc(title) + '">' +
        '<div class="chart__bar" style="height:' + height + '%' + (d.sent ? '' : ';opacity:.22') + '"></div></div>';
    }).join('');
    document.getElementById('statsDaily').innerHTML = daily.length
      ? '<div class="chart">' + bars + '</div>' +
        '<div class="chart__axis"><span>' + esc(daily[0].date) + '</span><span>' +
        esc(daily[daily.length - 1].date) + '</span></div>'
      : '<p class="muted">Nothing to chart yet.</p>';

    var chart = window.RsvpChart.segments({
      accepted: r.accepted,
      tentative: r.tentative,
      declined: r.declined,
      noResponse: r.noResponse
    });
    var rsvpColors = {
      accepted: 'var(--success)',
      tentative: 'var(--warning)',
      declined: 'var(--danger)',
      noResponse: '#A9B1C2'
    };
    function rsvpLegend(item) {
      var pct = chart.total ? Math.round(item.percent) : 0;
      return '<span><i class="rsvp-dot" style="background:' + rsvpColors[item.key] + '"></i>' +
        esc(item.label) + ' <strong>' + item.count.toLocaleString() + '</strong> (' + pct + '%)</span>';
    }
    var rsvpAria = chart.items.map(function (item) { return item.label + ': ' + item.count; }).join(', ');
    var rsvpSegments = chart.items.filter(function (item) { return item.count > 0; }).map(function (item) {
      var pct = chart.total ? Math.round(item.percent) : 0;
      var dash = item.percent.toFixed(3) + ' ' + (100 - item.percent).toFixed(3);
      return '<circle class="rsvp-ring rsvp-ring--' + item.key + '" cx="60" cy="60" r="42" pathLength="100" ' +
        'stroke-dasharray="' + dash + '" stroke-dashoffset="' + (-item.startPercent).toFixed(3) + '" ' +
        'transform="rotate(-90 60 60)"><title>' + esc(item.label + ': ' + item.count + ' (' + pct + '%)') + '</title></circle>';
    }).join('');
    document.getElementById('statsRsvp').innerHTML = chart.total
      ? '<div class="rsvp-chart">' +
          '<div class="rsvp-chart__donut">' +
            '<svg viewBox="0 0 120 120" role="img" aria-label="' + esc(rsvpAria) + '">' +
              '<circle class="rsvp-ring-track" cx="60" cy="60" r="42" pathLength="100"></circle>' +
              rsvpSegments +
              '<text x="60" y="57" text-anchor="middle" class="rsvp-chart__total">' + chart.total.toLocaleString() + '</text>' +
              '<text x="60" y="72" text-anchor="middle" class="rsvp-chart__caption">invitations</text>' +
            '</svg>' +
          '</div>' +
          '<div class="rsvp-legend">' + chart.items.map(rsvpLegend).join('') + '</div>' +
        '</div>' +
        '<p class="muted stats-note">Answers only — opens and bounces are not tracked yet.</p>'
      : '<p class="muted">No replies yet. RSVP answers appear here as soon as people respond.</p>';

    renderStatsTables(data);
    renderStatsVerification(data);
  }

  function renderStatsVerification(data) {
    var el = document.getElementById('statsVerification');
    var v = data.verification;
    if (!v || !v.total) {
      el.innerHTML = '<p class="muted">No email verification has run for this period. Verify a list first.</p>';
      return;
    }

    function rate(part, whole) {
      return whole ? Math.round((part / whole) * 1000) / 10 : 0;
    }

    var bad = (v.undeliverable || 0) + (v.doNotSend || 0);
    var uncertain = (v.catchAll || 0) + (v.unknown || 0);
    var rows = (data.topCampaigns || []).filter(function (c) {
      return c.verification && c.verification.total;
    }).map(function (c) {
      var x = c.verification;
      var xBad = (x.undeliverable || 0) + (x.doNotSend || 0);
      var xUncertain = (x.catchAll || 0) + (x.unknown || 0);
      return '<tr><td>' + esc(c.name) + '</td>' +
        '<td>' + (x.checked || 0).toLocaleString() + ' / ' + (x.total || 0).toLocaleString() + '</td>' +
        '<td>' + (x.deliverable || 0).toLocaleString() + '</td>' +
        '<td>' + xBad.toLocaleString() + '</td>' +
        '<td>' + xUncertain.toLocaleString() + '</td>' +
        '<td>' + (x.unchecked || 0).toLocaleString() + '</td></tr>';
    }).join('');

    el.innerHTML =
      '<div class="summary">' +
        '<div class="summary__item"><span class="summary__value">' + (v.checked || 0).toLocaleString() + '</span><span class="summary__label">checked of ' + (v.total || 0).toLocaleString() + '</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + (v.deliverable || 0).toLocaleString() + '</span><span class="summary__label">deliverable</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (bad ? 'danger' : 'neutral') + '">' + bad.toLocaleString() + '</span><span class="summary__label">excluded (' + rate(bad, v.checked) + '%)</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (uncertain ? 'warning' : 'neutral') + '">' + uncertain.toLocaleString() + '</span><span class="summary__label">catch-all / unknown</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (v.unchecked ? 'warning' : 'neutral') + '">' + (v.unchecked || 0).toLocaleString() + '</span><span class="summary__label">unchecked (' + rate(v.unchecked, v.total) + '%)</span></div>' +
      '</div>' +
      '<p class="muted">Pre-send Vibesuite mailbox checks, not bounces. Undeliverable rate includes do-not-send; unchecked uses the total audience.</p>' +
      (rows
        ? '<div class="table-scroll"><table class="map"><thead><tr><th>Campaign</th><th>Checked</th><th>Deliverable</th><th>Excluded</th><th>Catch-all / unknown</th><th>Unchecked</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '');
  }

  function renderStatsTables(data) {
    var mailboxRows = (data.byMailbox || []).map(function (m) {
      var name = m.name || connName(m.connectionId);
      return '<tr><td>' + esc(name) + '</td>' +
        '<td>' + m.sent + '</td>' +
        '<td>' + m.accepted + '</td>' +
        '<td>' + m.declined + '</td>' +
        '<td>' + m.tentative + '</td>' +
        '<td>' + m.attended + '</td>' +
        '<td>' + m.noShow + '</td></tr>';
    }).join('');
    document.getElementById('statsMailboxes').innerHTML = mailboxRows
      ? '<div class="table-scroll"><table class="map"><thead><tr>' +
        '<th>Sending account</th><th>Sent</th><th>Yes</th><th>No</th><th>Maybe</th>' +
        '<th>Attended</th><th>No-show</th>' +
        '</tr></thead><tbody>' + mailboxRows + '</tbody></table></div>'
      : '<p class="muted">No invitations went out in this period.</p>';

    var topRows = (data.topCampaigns || []).map(function (c) {
      var positive = Number(c.accepted || 0) + Number(c.tentative || 0);
      return '<tr><td>' + esc(c.name) + '</td><td>' + campStatusChip(c.status) + '</td>' +
        '<td>' + c.sent + '</td><td>' + (c.failed || 0) + ' (' + (c.failedRate || 0) + '%)</td><td>' + c.accepted + '</td>' +
        '<td>' + yesRateChip(c.responseRate, positive) + '</td><td>' + c.attended + '</td></tr>';
    }).join('');
    document.getElementById('statsCampaigns').innerHTML = topRows
      ? '<div class="table-scroll"><table class="map"><thead><tr>' +
        '<th>Campaign</th><th>Status</th><th>Sent</th><th>Failed</th><th>Accepted</th>' +
        '<th title="Yes ÷ (Yes + Maybe); target >70%">Yes rate</th><th>Attended</th>' +
        '</tr></thead><tbody>' + topRows + '</tbody></table></div>'
      : '<p class="muted">No campaigns sent invitations in this period.</p>';
  }

  var statsRangeEl = document.getElementById('statsRange');
  if (statsRangeEl) {
    statsRangeEl.addEventListener('change', function () {
      statsDays = Number(this.value) || 30;
      loadStatsOverview();
    });
  }

  var statsInsightsCheckEl = document.getElementById('statsInsightsCheck');
  if (statsInsightsCheckEl) {
    statsInsightsCheckEl.addEventListener('click', function () {
      var btn = this;
      var days = statsDays;
      withBusy(btn, api('/api/advisor/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days: days })
      }))
        .then(function () {
          toast('Checked the last ' + days + ' days', 'success');
          return loadStatsInsights();
        })
        .catch(function (e) { toast(e.message, 'error'); });
    });
  }

  var statsInsightsEl = document.getElementById('statsInsights');
  if (statsInsightsEl) {
    statsInsightsEl.addEventListener('click', function (e) {
      var link = e.target.closest('[data-advisor-link]');
      if (link) {
        openAdvisorLink(link);
        return;
      }
      if (e.target.closest('[data-stats-open-assistant]')) {
        showView('advisor');
        return;
      }

      var btn = e.target.closest('[data-action]');
      if (!btn) return;
      var id = btn.dataset.id;

      if (btn.dataset.action === 'advisorApply') {
        withBusy(btn, api('/api/advisor/recommendations/' + id + '/apply', { method: 'POST' }))
          .then(function (r) {
            toast('Done: ' + (r.description || 'change saved'), 'success');
            loadStatsOverview();
            loadCampaigns();
            loadSenders();
          })
          .catch(function (err) { toast(err.message, 'error'); });
      } else if (btn.dataset.action === 'advisorDismiss') {
        withBusy(btn, api('/api/advisor/recommendations/' + id + '/dismiss', { method: 'POST' }))
          .then(function () {
            toast('Dismissed', 'success');
            loadStatsInsights();
          })
          .catch(function (err) { toast(err.message, 'error'); });
      }
    });
  }

  var statsExportBtn = document.getElementById('statsExport');
  if (statsExportBtn) {
    statsExportBtn.addEventListener('click', function () { openStatsExport(); });
  }
  var statsExportScopeEl = document.getElementById('statsExportScope');
  if (statsExportScopeEl) {
    statsExportScopeEl.addEventListener('change', function () { onStatsExportScopeChange(this.value); });
  }
  var statsExportDownloadBtn = document.getElementById('statsExportDownload');
  if (statsExportDownloadBtn) {
    statsExportDownloadBtn.addEventListener('click', downloadStatsExport);
  }
  var campaignExportBtn = document.getElementById('campaignExport');
  if (campaignExportBtn) {
    campaignExportBtn.addEventListener('click', function () {
      if (currentCampaignId) openStatsExport({ scope: 'campaigns', campaignId: currentCampaignId });
    });
  }

  /* ---- Init ---- */
  enhanceRichTextareas(document);
  refreshTourCta();
  $('#newConnectionBtn').addEventListener('click', openWizard);
  $('#emptyCta').addEventListener('click', openWizard);
  bootstrapAuth();
})();
