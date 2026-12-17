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

