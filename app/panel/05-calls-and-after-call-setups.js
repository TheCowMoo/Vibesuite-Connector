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

