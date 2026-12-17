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

