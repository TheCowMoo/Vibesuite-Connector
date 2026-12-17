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

