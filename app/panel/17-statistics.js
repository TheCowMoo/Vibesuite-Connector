  /* ---- Cross-campaign statistics ---- */
  var statsDays = 30;
  var statsTicket = 0;
  var statsInsightsTicket = 0;

  /**
   * A brand-new account has nothing to chart, and a wall of zeros looks broken rather than new.
   * This is a client-side stand-in: never sent to the server, never stored, and replaced the moment
   * real invitations or sessions exist.
   */
  function sampleDaily(days) {
    var shape = [4, 9, 14, 7, 0, 0, 11, 18, 22, 16, 9, 3, 0, 6, 13, 19, 24, 21, 15, 8, 2, 0, 7, 12, 17, 20, 14, 9, 5, 3];
    var out = [];
    var today = Date.now();
    for (var i = days - 1; i >= 0; i--) {
      out.push({
        date: new Date(today - i * 86400000).toISOString().slice(0, 10),
        sent: shape[(days - 1 - i) % shape.length]
      });
    }
    return out;
  }

  function sampleVerification(total) {
    var checked = Math.round(total * 0.9);
    var deliverable = Math.round(checked * 0.86);
    var undeliverable = Math.round(checked * 0.02);
    var doNotSend = Math.round(checked * 0.005);
    var catchAll = Math.round(checked * 0.07);
    var unknown = Math.max(0, checked - deliverable - undeliverable - doNotSend - catchAll);
    return {
      total: total,
      checked: checked,
      deliverable: deliverable,
      undeliverable: undeliverable,
      doNotSend: doNotSend,
      catchAll: catchAll,
      unknown: unknown,
      unchecked: Math.max(0, total - checked)
    };
  }

  function sampleOverview(days) {
    var daily = sampleDaily(days);
    var invitations = daily.reduce(function (a, d) { return a + d.sent; }, 0);
    var accepted = Math.round(invitations * 0.38);
    var declined = Math.round(invitations * 0.11);
    var tentative = Math.round(invitations * 0.06);
    var first = Math.round(invitations * 0.52);
    var second = Math.round(invitations * 0.31);
    var third = invitations - first - second;
    var mailboxes = [
      {
        name: 'maya@yourcompany.com', sent: first,
        accepted: Math.round(first * 0.41), declined: Math.round(first * 0.09),
        tentative: Math.round(first * 0.06), attended: Math.round(first * 0.3), noShow: 44
      },
      {
        name: 'theo@yourcompany.com', sent: second,
        accepted: Math.round(second * 0.35), declined: Math.round(second * 0.14),
        tentative: Math.round(second * 0.05), attended: Math.round(second * 0.24), noShow: 28
      },
      {
        name: 'sam@yourcompany.com', sent: third,
        accepted: Math.round(third * 0.32), declined: Math.round(third * 0.1),
        tentative: 4, attended: 18, noShow: 12
      }
    ];
    var attendances = mailboxes.reduce(function (a, m) { return a + m.attended; }, 0);
    var noShows = mailboxes.reduce(function (a, m) { return a + m.noShow; }, 0);
    return {
      days: days,
      totals: {
        campaigns: 5,
        activeCampaigns: 2,
        invitations: invitations,
        pending: 214,
        failed: 6,
        sessions: 3,
        attendances: attendances,
        noShows: noShows,
        acceptanceRate: 38,
        responseRate: accepted + tentative
          ? Math.round((accepted / (accepted + tentative)) * 1000) / 10
          : 0,
        attendanceRate: Math.round((attendances / (attendances + noShows)) * 1000) / 10
      },
      rsvp: {
        accepted: accepted,
        declined: declined,
        tentative: tentative,
        noResponse: invitations - accepted - declined - tentative
      },
      verification: sampleVerification(invitations),
      daily: daily,
      byMailbox: mailboxes,
      topCampaigns: (function () {
        var specs = [
          { id: 'sample-1', name: 'October product webinar', status: 'active', share: 0.42, rate: 0.41, maybe: 0.08, fail: 0.02, show: 0.76 },
          { id: 'sample-2', name: 'Partner briefing', status: 'completed', share: 0.26, rate: 0.33, maybe: 0.17, fail: 0.04, show: 0.72 },
          { id: 'sample-3', name: 'Customer roundtable', status: 'completed', share: 0.18, rate: 0.36, maybe: 0.12, fail: 0.01, show: 0.7 },
          { id: 'sample-4', name: 'Beta invitations', status: 'paused', share: 0.09, rate: 0.28, maybe: 0.3, fail: 0.06, show: 0.65 },
          { id: 'sample-5', name: 'Re-engagement', status: 'draft', share: 0.05, rate: 0.2, maybe: 0.35, fail: 0.03, show: 0.5 }
        ];
        return specs.map(function (s) {
          var sent = Math.round(invitations * s.share);
          var accepted = Math.round(sent * s.rate);
          var tentative = Math.round(sent * s.maybe);
          var failed = Math.round(sent * s.fail);
          return {
            id: s.id, name: s.name, status: s.status,
            sent: sent, failed: failed,
            failedRate: sent + failed ? Math.round((failed / (sent + failed)) * 1000) / 10 : 0,
            accepted: accepted, tentative: tentative,
            responseRate: accepted + tentative
              ? Math.round((accepted / (accepted + tentative)) * 1000) / 10
              : 0,
            verification: sampleVerification(sent),
            attended: Math.round(accepted * s.show)
          };
        });
      })()
    };
  }

  /** One shared verdict for the Yes ÷ (Yes + Maybe) KPI. */
  function yesRateVerdict(rate, positive) {
    var api = window.RateTone;
    if (!api) return { tone: 'neutral', label: 'No replies', text: '—' };
    var hasData = Number(positive) > 0;
    var verdict = api.classify(rate, hasData);
    return { tone: verdict.tone, label: verdict.label, text: api.format(rate, hasData) };
  }

  function yesRateChip(rate, positive) {
    var verdict = yesRateVerdict(rate, positive);
    var detail = 'Yes rate ' + verdict.text + ' — ' + verdict.label;
    return '<span class="chip chip--' + verdict.tone + '" title="' + esc(detail) +
      '" aria-label="' + esc(detail) + '">' + esc(verdict.text) + '</span>';
  }

  /** When sending starts (scheduled) or started (once it has begun). Shown on the card and in Details. */
  function campStartChip(c) {
    if (c.status === 'scheduled' && c.scheduledStartAt && !c.startedAt) {
      return '<span class="chip chip--neutral">Starts ' + esc(prettyDateZ(c.scheduledStartAt)) + '</span>';
    }
    if (c.startedAt) return '<span class="chip chip--neutral">Started ' + esc(prettyDateZ(c.startedAt)) + '</span>';
    return '';
  }

  function statCard(label, value, note, tone, valueTone) {
    value = fmtCount(value);
    return '<div class="stat' + (tone ? ' stat--' + tone : '') + '">' +
      '<div class="stat__value' + (valueTone ? ' stat__value--' + valueTone : '') + '">' + value + '</div>' +
      '<div class="stat__label">' + esc(label) + '</div>' +
      (note ? '<div class="stat__label">' + esc(note) + '</div>' : '') +
      '</div>';
  }

  /* ---- Statistics export ---- */
  var CAMPAIGN_EXPORT_SCOPES = ['campaigns', 'campaign-senders', 'campaign-variants'];
  var OVERVIEW_EXPORT_SCOPES = ['summary', 'daily', 'mailboxes'];
  var statsExportCampaignList = [];
  var statsExportSessionList = [];

  function isCampaignExportScope(scope) {
    return CAMPAIGN_EXPORT_SCOPES.indexOf(scope) !== -1;
  }

  function isOverviewExportScope(scope) {
    return OVERVIEW_EXPORT_SCOPES.indexOf(scope) !== -1;
  }

  /** Fetch only the list this scope can filter by; a failure leaves "All" usable. */
  function loadStatsExportLists(scope) {
    var jobs = [];
    if (isCampaignExportScope(scope)) {
      jobs.push(api('/api/campaigns').then(function (r) {
        statsExportCampaignList = r.campaigns || [];
      }).catch(function (e) {
        statsExportCampaignList = [];
        toast('Could not load campaigns to filter by: ' + e.message, 'info');
      }));
    }
    if (scope === 'calls') {
      jobs.push(api('/api/sessions').then(function (r) {
        statsExportSessionList = r.sessions || [];
      }).catch(function (e) {
        statsExportSessionList = [];
        toast('Could not load calls to filter by: ' + e.message, 'info');
      }));
    }
    return Promise.all(jobs);
  }

  function renderStatsExportTargets(scope, selectedId) {
    var wrap = document.getElementById('statsExportTargetWrap');
    var label = document.getElementById('statsExportTargetLabel');
    var select = document.getElementById('statsExportTarget');
    var campaigns = isCampaignExportScope(scope);
    var calls = scope === 'calls';
    if (!campaigns && !calls) {
      wrap.hidden = true;
      select.innerHTML = '';
      return;
    }
    wrap.hidden = false;
    label.textContent = campaigns ? 'Only this campaign' : 'Only this call';
    var items = campaigns ? statsExportCampaignList : statsExportSessionList;
    var options = ['<option value="">' + (campaigns ? 'All campaigns' : 'All calls') + '</option>'];
    items.forEach(function (item) {
      var text = campaigns
        ? (item.name + (item.status ? ' · ' + item.status : ''))
        : (item.title + (item.startTime ? ' · ' + prettyDate(item.startTime) : ''));
      options.push('<option value="' + esc(item.id) + '">' + esc(text) + '</option>');
    });
    select.innerHTML = options.join('');
    if (selectedId) {
      var exists = items.some(function (item) { return item.id === selectedId; });
      if (exists) select.value = selectedId;
    }
  }

  function applyStatsExportDefaults(scope) {
    var period = document.getElementById('statsExportPeriod');
    var allOption = period.querySelector('option[value="all"]');
    var hint = document.getElementById('statsExportHint');
    if (isOverviewExportScope(scope)) {
      allOption.disabled = true;
      period.value = 'page';
      hint.textContent = 'Summary, daily and sending-account exports use the page period (last ' +
        statsDays + ' days). One file per export.';
    } else {
      allOption.disabled = false;
      period.value = 'all';
      hint.textContent = 'Campaign and call exports include every record unless you choose the page period. One file per export.';
    }
  }

  function openStatsExport(options) {
    options = options || {};
    var scope = options.scope || 'summary';
    if (!isOverviewExportScope(scope) && !isCampaignExportScope(scope) && scope !== 'calls') scope = 'summary';
    document.getElementById('statsExportScope').value = scope;
    document.getElementById('statsExportFormat').value = 'csv';
    renderStatsExportTargets(scope, options.campaignId || options.sessionId || '');
    applyStatsExportDefaults(scope);
    openModal('statsExportModal');
    loadStatsExportLists(scope).then(function () {
      renderStatsExportTargets(scope, options.campaignId || options.sessionId || '');
    });
  }

  function onStatsExportScopeChange(scope) {
    renderStatsExportTargets(scope, '');
    applyStatsExportDefaults(scope);
    loadStatsExportLists(scope).then(function () {
      renderStatsExportTargets(scope, '');
    });
  }

  function statsExportUrl() {
    var scope = document.getElementById('statsExportScope').value;
    var period = document.getElementById('statsExportPeriod').value;
    var format = document.getElementById('statsExportFormat').value;
    var target = document.getElementById('statsExportTarget').value;
    var params = new URLSearchParams();
    params.set('scope', scope);
    params.set('period', period === 'all' ? 'all' : String(statsDays));
    params.set('format', format === 'json' ? 'json' : 'csv');
    if (target && isCampaignExportScope(scope)) params.set('campaignId', target);
    if (target && scope === 'calls') params.set('sessionId', target);
    return '/api/stats/export?' + params.toString();
  }

  function downloadStatsExport() {
    var button = document.getElementById('statsExportDownload');
    if (demoMode.on) { toast(DemoData.BLOCKED_MESSAGE, 'info'); return; }
    withBusy(button, fetch(statsExportUrl(), { credentials: 'same-origin' }).then(function (res) {
      if (!res.ok) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          throw new Error(friendly(res.status, data.error || res.statusText));
        });
      }
      var disposition = res.headers.get('Content-Disposition') || '';
      var match = /filename="([^"]+)"/.exec(disposition);
      return res.blob().then(function (blob) {
        var objectUrl = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = objectUrl;
        link.download = match ? match[1] : 'vibesuite-export.csv';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(objectUrl); }, 1000);
        toast('Export downloaded', 'success');
      });
    })).catch(function (e) {
      toast(e.message, 'error');
    });
  }


  /**
   * The Statistics tab reads the same stored analysis as the Assistant tab. It never calls the AI
   * on a period change: Check this period is the only action that spends a request, and the
   * built-in rules still run when no provider is configured.
   */
  function loadStatsInsights() {
    var card = document.getElementById('statsInsightsCard');
    var el = document.getElementById('statsInsights');
    if (!card || !el) return Promise.resolve();

    statsInsightsTicket += 1;
    var ticket = statsInsightsTicket;
    var allowed = !authState.enabled || isAdmin();
    card.hidden = !allowed;
    if (!allowed) {
      el.innerHTML = '';
      return Promise.resolve();
    }

    el.innerHTML = '<div class="skeleton skel-card"></div>';
    return api('/api/advisor')
      .then(function (d) {
        if (ticket !== statsInsightsTicket) return;
        renderStatsInsights(d);
      })
      .catch(function (e) {
        if (ticket !== statsInsightsTicket) return;
        el.innerHTML = '<p class="muted">Could not load suggestions: ' + esc(e.message) + '</p>';
      });
  }

  function renderStatsInsights(d) {
    var el = document.getElementById('statsInsights');
    var a = d && d.analysis;

    if (!a) {
      el.innerHTML = '<div class="empty">' +
        '<div class="empty__icon">' + icon('spark') + '</div>' +
        '<h2 class="empty__title">No suggestions yet</h2>' +
        '<p class="empty__text">Press Check this period to look over the last ' + statsDays +
        ' days. Built-in checks work without an AI provider, and nothing changes until you press Do it.</p></div>' +
        '<div class="conn__actions"><button class="btn btn--ghost btn--sm" data-stats-open-assistant>Open Assistant</button></div>';
      return;
    }

    var recs = a.recommendations || [];
    var open = recs.filter(function (r) { return r.state === 'open'; });
    var resolved = recs.filter(function (r) { return r.state !== 'open'; });
    var days = Number(a.days);
    var hasPeriod = Number.isFinite(days) && days > 0;
    var mismatch = !hasPeriod || days !== statsDays;

    var html =
      '<div class="conn__head">' +
        '<span class="conn__name">' + (hasPeriod ? 'Last ' + days + ' days' : 'Stored analysis') + '</span>' +
        (a.provider
          ? '<span class="chip chip--success">' + esc(a.provider) + ' · ' + esc(a.model || '') + '</span>'
          : '<span class="chip chip--neutral">built-in checks</span>') +
        '<span class="chip chip--neutral">' + esc(relativeTime(a.createdAt)) + '</span>' +
      '</div>' +
      '<p>' + esc(a.summary) + '</p>' +
      (a.note ? '<p class="muted">' + esc(a.note) + '</p>' : '');

    if (mismatch) {
      html += '<div class="sample-banner"><div>' +
        (hasPeriod
          ? 'This analysis covers the last ' + days + ' days, but Statistics is showing the last ' +
            statsDays + ' days. Press Check this period to refresh it.'
          : 'This analysis was saved before periods were recorded. Press Check this period to line it up with the last ' +
            statsDays + ' days.') +
        '</div></div>';
    }

    if (open.length) {
      html += '<h4 class="detail__sub">' + open.length + ' suggestion' + (open.length === 1 ? '' : 's') + '</h4>' +
        open.map(advisorRecCard).join('');
    } else {
      html += '<p class="muted">No open suggestions' + (hasPeriod ? ' for the last ' + days + ' days' : '') + '.</p>';
    }

    if (resolved.length) {
      html += '<p class="muted">' + resolved.length + ' already handled.</p>';
    }

    html += '<div class="conn__actions"><button class="btn btn--ghost btn--sm" data-stats-open-assistant>Open Assistant</button></div>';
    el.innerHTML = html;
  }

  function loadStatsOverview() {
    var kpis = document.getElementById('statsKpis');
    if (!kpis) return Promise.resolve();

    // A slow reply for a period the user already moved away from must not overwrite the newer one.
    statsTicket += 1;
    var ticket = statsTicket;

    var statSkeleton = '<div class="skeleton skel-stat"></div>';
    kpis.innerHTML = statSkeleton + statSkeleton + statSkeleton + statSkeleton;
    document.getElementById('statsBanner').innerHTML = '';
    ['statsDaily', 'statsRsvp', 'statsMailboxes', 'statsCampaigns', 'statsVerification'].forEach(function (id) {
      document.getElementById(id).innerHTML = '<div class="skeleton skel-card"></div>';
    });
    loadStatsInsights();

    return api('/api/stats/overview?days=' + statsDays).then(function (data) {
      if (ticket !== statsTicket) return;
      var empty = data.hasActivity === false ||
        (data.hasActivity === undefined && !data.totals.invitations && !data.totals.sessions);
      renderStatsOverview(empty ? sampleOverview(data.days) : data, empty);
    }).catch(function (e) {
      if (ticket !== statsTicket) return;
      kpis.innerHTML = '';
      document.getElementById('statsBanner').innerHTML =
        '<div class="sample-banner"><div>Could not load statistics: ' + esc(e.message) + '</div></div>';
    });
  }

  function renderStatsOverview(data, sample) {
    var t = data.totals;
    var r = data.rsvp;
    var yes = yesRateVerdict(t.responseRate, r.accepted + r.tentative);
    var yesNote = (r.accepted + r.tentative)
      ? r.accepted + ' yes · ' + r.tentative + ' maybe · KPI >70% · ' + yes.label
      : 'No yes or maybe replies yet';

    document.getElementById('statsBanner').innerHTML = sample
      ? '<div class="sample-banner"><div><strong>Sample data — nothing here is real.</strong> ' +
        'It shows what this page looks like once invitations go out. As soon as your first invitation ' +
        'is sent, your own numbers replace it automatically.</div></div>'
      : '';

    document.getElementById('statsKpis').innerHTML =
      statCard('Invitations sent', t.invitations, t.campaigns + ' in period · ' + t.activeCampaigns + ' active now') +
      statCard('Yes rate', yes.text, yesNote, yes.tone, yes.tone) +
      statCard('Attendances', t.attendances, t.sessions + ' session' + (t.sessions === 1 ? '' : 's') + ' · ' + t.noShows + ' no-shows', 'success') +
      statCard('Still waiting', t.pending, t.failed + ' failed to send', 'warning');

    var daily = data.daily || [];
    var max = daily.reduce(function (m, d) { return Math.max(m, d.sent); }, 1);
    var bars = daily.map(function (d) {
      var height = Math.max(d.sent ? 4 : 1, Math.round((d.sent / max) * 100));
      var title = d.date + ': ' + d.sent + ' invitation' + (d.sent === 1 ? '' : 's');
      return '<div class="chart__col" title="' + esc(title) + '">' +
        '<div class="chart__bar" style="height:' + height + '%' + (d.sent ? '' : ';opacity:.22') + '"></div></div>';
    }).join('');
    document.getElementById('statsDaily').innerHTML = daily.length
      ? '<div class="chart">' + bars + '</div>' +
        '<div class="chart__axis"><span>' + esc(daily[0].date) + '</span><span>' +
        esc(daily[daily.length - 1].date) + '</span></div>'
      : '<p class="muted">Nothing to chart yet.</p>';

    var chart = window.RsvpChart.segments({
      accepted: r.accepted,
      tentative: r.tentative,
      declined: r.declined,
      noResponse: r.noResponse
    });
    var rsvpColors = {
      accepted: 'var(--success)',
      tentative: 'var(--warning)',
      declined: 'var(--danger)',
      noResponse: '#A9B1C2'
    };
    function rsvpLegend(item) {
      var pct = chart.total ? Math.round(item.percent) : 0;
      return '<span><i class="rsvp-dot" style="background:' + rsvpColors[item.key] + '"></i>' +
        esc(item.label) + ' <strong>' + item.count.toLocaleString() + '</strong> (' + pct + '%)</span>';
    }
    var rsvpAria = chart.items.map(function (item) { return item.label + ': ' + item.count; }).join(', ');
    var rsvpSegments = chart.items.filter(function (item) { return item.count > 0; }).map(function (item) {
      var pct = chart.total ? Math.round(item.percent) : 0;
      var dash = item.percent.toFixed(3) + ' ' + (100 - item.percent).toFixed(3);
      return '<circle class="rsvp-ring rsvp-ring--' + item.key + '" cx="60" cy="60" r="42" pathLength="100" ' +
        'stroke-dasharray="' + dash + '" stroke-dashoffset="' + (-item.startPercent).toFixed(3) + '" ' +
        'transform="rotate(-90 60 60)"><title>' + esc(item.label + ': ' + item.count + ' (' + pct + '%)') + '</title></circle>';
    }).join('');
    document.getElementById('statsRsvp').innerHTML = chart.total
      ? '<div class="rsvp-chart">' +
          '<div class="rsvp-chart__donut">' +
            '<svg viewBox="0 0 120 120" role="img" aria-label="' + esc(rsvpAria) + '">' +
              '<circle class="rsvp-ring-track" cx="60" cy="60" r="42" pathLength="100"></circle>' +
              rsvpSegments +
              '<text x="60" y="57" text-anchor="middle" class="rsvp-chart__total">' + chart.total.toLocaleString() + '</text>' +
              '<text x="60" y="72" text-anchor="middle" class="rsvp-chart__caption">invitations</text>' +
            '</svg>' +
          '</div>' +
          '<div class="rsvp-legend">' + chart.items.map(rsvpLegend).join('') + '</div>' +
        '</div>' +
        '<p class="muted stats-note">Answers only — opens and bounces are not tracked yet.</p>'
      : '<p class="muted">No replies yet. RSVP answers appear here as soon as people respond.</p>';

    renderStatsTables(data);
    renderStatsVerification(data);
  }

  function renderStatsVerification(data) {
    var el = document.getElementById('statsVerification');
    var v = data.verification;
    if (!v || !v.total) {
      el.innerHTML = '<p class="muted">No email verification has run for this period. Verify a list first.</p>';
      return;
    }

    function rate(part, whole) {
      return whole ? Math.round((part / whole) * 1000) / 10 : 0;
    }

    var bad = (v.undeliverable || 0) + (v.doNotSend || 0);
    var uncertain = (v.catchAll || 0) + (v.unknown || 0);
    var rows = (data.topCampaigns || []).filter(function (c) {
      return c.verification && c.verification.total;
    }).map(function (c) {
      var x = c.verification;
      var xBad = (x.undeliverable || 0) + (x.doNotSend || 0);
      var xUncertain = (x.catchAll || 0) + (x.unknown || 0);
      return '<tr><td>' + esc(c.name) + '</td>' +
        '<td>' + (x.checked || 0).toLocaleString() + ' / ' + (x.total || 0).toLocaleString() + '</td>' +
        '<td>' + (x.deliverable || 0).toLocaleString() + '</td>' +
        '<td>' + xBad.toLocaleString() + '</td>' +
        '<td>' + xUncertain.toLocaleString() + '</td>' +
        '<td>' + (x.unchecked || 0).toLocaleString() + '</td></tr>';
    }).join('');

    el.innerHTML =
      '<div class="summary">' +
        '<div class="summary__item"><span class="summary__value">' + (v.checked || 0).toLocaleString() + '</span><span class="summary__label">checked of ' + (v.total || 0).toLocaleString() + '</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + (v.deliverable || 0).toLocaleString() + '</span><span class="summary__label">deliverable</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (bad ? 'danger' : 'neutral') + '">' + bad.toLocaleString() + '</span><span class="summary__label">excluded (' + rate(bad, v.checked) + '%)</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (uncertain ? 'warning' : 'neutral') + '">' + uncertain.toLocaleString() + '</span><span class="summary__label">catch-all / unknown</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (v.unchecked ? 'warning' : 'neutral') + '">' + (v.unchecked || 0).toLocaleString() + '</span><span class="summary__label">unchecked (' + rate(v.unchecked, v.total) + '%)</span></div>' +
      '</div>' +
      '<p class="muted">Pre-send Vibesuite mailbox checks, not bounces. Undeliverable rate includes do-not-send; unchecked uses the total audience.</p>' +
      (rows
        ? '<div class="table-scroll"><table class="map"><thead><tr><th>Campaign</th><th>Checked</th><th>Deliverable</th><th>Excluded</th><th>Catch-all / unknown</th><th>Unchecked</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '');
  }

  function renderStatsTables(data) {
    var mailboxRows = (data.byMailbox || []).map(function (m) {
      var name = m.name || connName(m.connectionId);
      return '<tr><td>' + esc(name) + '</td>' +
        '<td>' + m.sent + '</td>' +
        '<td>' + m.accepted + '</td>' +
        '<td>' + m.declined + '</td>' +
        '<td>' + m.tentative + '</td>' +
        '<td>' + m.attended + '</td>' +
        '<td>' + m.noShow + '</td></tr>';
    }).join('');
    document.getElementById('statsMailboxes').innerHTML = mailboxRows
      ? '<div class="table-scroll"><table class="map"><thead><tr>' +
        '<th>Sending account</th><th>Sent</th><th>Yes</th><th>No</th><th>Maybe</th>' +
        '<th>Attended</th><th>No-show</th>' +
        '</tr></thead><tbody>' + mailboxRows + '</tbody></table></div>'
      : '<p class="muted">No invitations went out in this period.</p>';

    var topRows = (data.topCampaigns || []).map(function (c) {
      var positive = Number(c.accepted || 0) + Number(c.tentative || 0);
      return '<tr><td>' + esc(c.name) + '</td><td>' + campStatusChip(c.status) + '</td>' +
        '<td>' + c.sent + '</td><td>' + (c.failed || 0) + ' (' + (c.failedRate || 0) + '%)</td><td>' + c.accepted + '</td>' +
        '<td>' + yesRateChip(c.responseRate, positive) + '</td><td>' + c.attended + '</td></tr>';
    }).join('');
    document.getElementById('statsCampaigns').innerHTML = topRows
      ? '<div class="table-scroll"><table class="map"><thead><tr>' +
        '<th>Campaign</th><th>Status</th><th>Sent</th><th>Failed</th><th>Accepted</th>' +
        '<th title="Yes ÷ (Yes + Maybe); target >70%">Yes rate</th><th>Attended</th>' +
        '</tr></thead><tbody>' + topRows + '</tbody></table></div>'
      : '<p class="muted">No campaigns sent invitations in this period.</p>';
  }

  var statsRangeEl = document.getElementById('statsRange');
  if (statsRangeEl) {
    statsRangeEl.addEventListener('change', function () {
      statsDays = Number(this.value) || 30;
      loadStatsOverview();
    });
  }

  var statsInsightsCheckEl = document.getElementById('statsInsightsCheck');
  if (statsInsightsCheckEl) {
    statsInsightsCheckEl.addEventListener('click', function () {
      var btn = this;
      var days = statsDays;
      withBusy(btn, api('/api/advisor/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days: days })
      }))
        .then(function () {
          toast('Checked the last ' + days + ' days', 'success');
          return loadStatsInsights();
        })
        .catch(function (e) { toast(e.message, 'error'); });
    });
  }

  var statsInsightsEl = document.getElementById('statsInsights');
  if (statsInsightsEl) {
    statsInsightsEl.addEventListener('click', function (e) {
      var link = e.target.closest('[data-advisor-link]');
      if (link) {
        openAdvisorLink(link);
        return;
      }
      if (e.target.closest('[data-stats-open-assistant]')) {
        showView('advisor');
        return;
      }

      var btn = e.target.closest('[data-action]');
      if (!btn) return;
      var id = btn.dataset.id;

      if (btn.dataset.action === 'advisorApply') {
        withBusy(btn, api('/api/advisor/recommendations/' + id + '/apply', { method: 'POST' }))
          .then(function (r) {
            toast('Done: ' + (r.description || 'change saved'), 'success');
            loadStatsOverview();
            loadCampaigns();
            loadSenders();
          })
          .catch(function (err) { toast(err.message, 'error'); });
      } else if (btn.dataset.action === 'advisorDismiss') {
        withBusy(btn, api('/api/advisor/recommendations/' + id + '/dismiss', { method: 'POST' }))
          .then(function () {
            toast('Dismissed', 'success');
            loadStatsInsights();
          })
          .catch(function (err) { toast(err.message, 'error'); });
      }
    });
  }

  var statsExportBtn = document.getElementById('statsExport');
  if (statsExportBtn) {
    statsExportBtn.addEventListener('click', function () { openStatsExport(); });
  }
  var statsExportScopeEl = document.getElementById('statsExportScope');
  if (statsExportScopeEl) {
    statsExportScopeEl.addEventListener('change', function () { onStatsExportScopeChange(this.value); });
  }
  var statsExportDownloadBtn = document.getElementById('statsExportDownload');
  if (statsExportDownloadBtn) {
    statsExportDownloadBtn.addEventListener('click', downloadStatsExport);
  }
  var campaignExportBtn = document.getElementById('campaignExport');
  if (campaignExportBtn) {
    campaignExportBtn.addEventListener('click', function () {
      if (currentCampaignId) openStatsExport({ scope: 'campaigns', campaignId: currentCampaignId });
    });
  }

