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

