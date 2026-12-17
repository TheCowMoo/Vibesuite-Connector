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

