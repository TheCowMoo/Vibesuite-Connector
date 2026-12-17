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

