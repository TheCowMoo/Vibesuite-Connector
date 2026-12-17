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

