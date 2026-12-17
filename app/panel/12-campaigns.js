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

