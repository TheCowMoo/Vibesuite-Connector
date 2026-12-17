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

