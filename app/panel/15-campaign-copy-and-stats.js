  function handleCrmFilterChange(e, scope) {
    var reply = e.target.closest('[data-crm-rsvp]');
    if (reply) {
      var group = reply.closest('.crm-reply');
      var checked = group ? group.querySelectorAll('[data-crm-rsvp]:checked') : [];
      var values = Array.prototype.map.call(checked, function (box) { return box.value; });
      setCrmReplyFilter(scope, values);
      return;
    }

    var el = e.target.closest('[data-crm-filter]');
    if (!el) return;
    var state = crmStateFor(scope);
    clearTimeout(state.searchTimer);
    state.searchTimer = null;
    state.query[el.dataset.crmFilter] = el.value;
    state.query.offset = 0;
    state.expanded = {};
    loadCrm(scope, true);
  }

  function handleCrmFilterInput(e, scope) {
    var el = e.target.closest('[data-crm-filter="q"]');
    if (!el) return;
    var state = crmStateFor(scope);
    state.query.q = el.value;
    state.query.offset = 0;
    clearTimeout(state.searchTimer);
    state.searchTimer = setTimeout(function () {
      loadCrm(scope, true);
    }, 300);
  }

  function campaignStatsHtml(stats) {
    if (!stats || !stats.funnel) return '';
    var f = stats.funnel;
    var withAtt = !!stats.hasAttendance;
    var yes = yesRateVerdict(f.responseRate, f.accepted + f.tentative);

    var html = '<h3 class="detail__sub">What happened</h3>' +
      '<div class="summary">' +
        '<div class="summary__item"><span class="summary__value">' + f.sent + '</span><span class="summary__label">invited (' + f.rsvpRate + '% replied)</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + f.accepted + '</span><span class="summary__label">said yes (' + f.acceptanceRate + '% of sent)</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (f.failedRate ? 'danger' : 'neutral') + '">' + (f.failedRate || 0) + '%</span><span class="summary__label">failed to send (' + f.failed + ' of ' + (f.sent + f.failed) + ' attempted)</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + f.declined + '</span><span class="summary__label">said no</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + f.tentative + '</span><span class="summary__label">maybe</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + f.noResponse + '</span><span class="summary__label">no reply</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + yes.tone + '">' + esc(yes.text) + '</span><span class="summary__label">yes rate (yes ÷ yes + maybe) · KPI >70% · ' + esc(yes.label) + '</span></div>' +
      '</div>';

    if (withAtt) {
      html += '<div class="summary">' +
        '<div class="summary__item"><span class="summary__value">' + f.attended + '</span><span class="summary__label">showed up (' + f.attendanceRate + '% of yes)</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + f.noShow + '</span><span class="summary__label">didn\'t show</span></div>' +
      '</div>';
    } else {
      html += '<p class="muted">Who showed up appears once the linked video call has been synced in the <strong>Calls</strong> tab.</p>';
    }

    var head = '<tr><th>Account</th><th>Sent</th><th>Failed %</th><th>Yes</th><th>No</th><th>Maybe</th><th>No reply</th>' + (withAtt ? '<th>Showed up</th>' : '') + '</tr>';
    var body = (stats.perSender || []).map(function (x) {
      var attempted = x.sent + x.failed;
      var failedRate = attempted ? Math.round((x.failed / attempted) * 1000) / 10 : 0;
      return '<tr><td>' + esc(connName(x.connectionId)) + '</td><td>' + x.sent + '</td><td>' + failedRate + '</td><td>' + x.accepted +
        '</td><td>' + x.declined + '</td><td>' + x.tentative + '</td><td>' + x.noResponse + '</td>' +
        (withAtt ? '<td>' + x.attended + '</td>' : '') + '</tr>';
    }).join('');

    return html + '<h3 class="detail__sub">What happened, per sending account</h3>' +
      '<table class="map"><thead>' + head + '</thead><tbody>' +
      (body || '<tr><td colspan="' + (withAtt ? 8 : 7) + '" class="muted">Nothing sent yet.</td></tr>') + '</tbody></table>' +
      campaignVariantStatsHtml(stats);
  }

  function campaignVerificationHtml(v) {
    if (!v || !v.total) return '';
    var bad = (v.undeliverable || 0) + (v.doNotSend || 0);
    var uncertain = (v.catchAll || 0) + (v.unknown || 0);
    var tone = bad ? 'danger' : uncertain || v.unchecked ? 'warning' : 'success';
    var label = bad
      ? bad.toLocaleString() + ' excluded'
      : v.checked
        ? 'checked'
        : 'not verified yet';
    var rates = v.rates || {};
    return '<h3 class="detail__sub">Email verification <span class="chip chip--' + tone + '">' + esc(label) + '</span></h3>' +
      '<div class="summary">' +
        '<div class="summary__item"><span class="summary__value">' + (v.checked || 0).toLocaleString() + '</span><span class="summary__label">checked of ' + (v.total || 0).toLocaleString() + '</span></div>' +
        '<div class="summary__item"><span class="summary__value">' + (v.deliverable || 0).toLocaleString() + '</span><span class="summary__label">deliverable</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (bad ? 'danger' : 'neutral') + '">' + bad.toLocaleString() + '</span><span class="summary__label">undeliverable / do-not-send</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (uncertain ? 'warning' : 'neutral') + '">' + uncertain.toLocaleString() + '</span><span class="summary__label">catch-all / unknown</span></div>' +
        '<div class="summary__item"><span class="summary__value summary__value--' + (v.unchecked ? 'warning' : 'neutral') + '">' + (v.unchecked || 0).toLocaleString() + '</span><span class="summary__label">unchecked</span></div>' +
      '</div>' +
      '<p class="muted">Pre-send Vibesuite mailbox check, not a bounce. ' +
        (rates.undeliverable !== undefined ? rates.undeliverable + '% undeliverable · ' : '') +
        (rates.catchAll !== undefined ? rates.catchAll + '% catch-all · ' : '') +
        (rates.unknown !== undefined ? rates.unknown + '% unknown · ' : '') +
        (rates.unchecked !== undefined ? rates.unchecked + '% unchecked.' : '') +
      '</p>';
  }

  function campaignVariantStatsHtml(stats) {
    if (!stats || !stats.variants || stats.variants.length < 2) return '';
    var withAtt = !!stats.hasAttendance;
    var pct = function (n) { return (Number(n) || 0) + '%'; };
    // The comparison columns come first, so they stay in view on narrow screens.
    var head = '<tr><th>Version</th><th class="num">Sent</th><th class="num">Said yes %</th><th class="num">Yes rate</th>' +
      '<th class="num">Replied</th><th class="num">Yes</th><th class="num">No</th><th class="num">Maybe</th>' +
      '<th class="num">No reply</th>' + (withAtt ? '<th class="num">Showed up</th>' : '') +
      '<th class="num">Failed %</th></tr>';
    // The version with the highest share of Yes replies, marked only when it clearly leads.
    var best = stats.variants.reduce(function (top, v) {
      return !top || v.acceptanceRate > top.acceptanceRate ? v : top;
    }, null);
    var tie = stats.variants.filter(function (v) { return best && v.acceptanceRate === best.acceptanceRate; }).length > 1;
    var body = stats.variants.map(function (v) {
      var lead = best === v && !tie && v.accepted > 0;
      return '<tr' + (lead ? ' class="is-lead"' : '') + '><td><strong>' + esc(v.variant) + '</strong>' +
        (lead ? ' <span class="lead-mark" title="Highest share of Yes replies so far">most yeses</span>' : '') + '</td>' +
        '<td class="num">' + fmtCount(v.sent) + '</td>' +
        '<td class="num"><strong>' + pct(v.acceptanceRate) + '</strong></td>' +
        '<td class="num">' + yesRateChip(v.responseRate, v.accepted + v.tentative) + '</td>' +
        '<td class="num">' + pct(v.rsvpRate) + '</td>' +
        '<td class="num">' + fmtCount(v.accepted) + '</td><td class="num">' + fmtCount(v.declined) + '</td>' +
        '<td class="num">' + fmtCount(v.tentative) + '</td><td class="num">' + fmtCount(v.noResponse) + '</td>' +
        (withAtt ? '<td class="num">' + fmtCount(v.attended) + '</td>' : '') +
        '<td class="num">' + pct(v.failedRate) + '</td></tr>';
    }).join('');
    return '<h3 class="detail__sub">How each version of the invite did</h3>' +
      '<p class="muted">Each row is one version of your invite, sent to an equal share of the audience. ' +
      'Compare <strong>Said yes %</strong> to see which version gets the most sign-ups. Hover the ' +
      '<span class="info-tip" aria-hidden="true" style="cursor:default">i</span> next to any column to see what it means.</p>' +
      '<div class="table-scroll"><table class="map variant-table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
  }

  function openTestCopy(variantId) {
    var c = currentCampaign;
    if (!c) return;
    var variants = campaignVariantsFor(c);
    var variant = variants.filter(function (v) { return v.id === variantId; })[0] || variants[0];
    testCopyVariantId = variant.id;

    document.getElementById('testCopyIntro').textContent =
      'Variant ' + variant.id + ' — ' + variant.summary + '. This sends a real Google Calendar invite marked [TEST]. ' +
      'It does not enter the queue, consume campaign stats, or mark anyone invited. ' +
      (variant.registrationUrl
        ? 'Registration link: ' + variant.registrationUrl + '.'
        : 'It uses the linked call link.');
    document.getElementById('testCopySender').innerHTML = c.senders.filter(function (s) { return s.enabled; })
      .map(function (s) {
        return '<option value="' + esc(s.connectionId) + '">' + esc(connName(s.connectionId)) + '</option>';
      }).join('');
    document.getElementById('testCopyEmails').value = '';
    var result = document.getElementById('testCopyResult');
    result.hidden = true;
    result.innerHTML = '';
    openModal('testCopyModal');
  }

  function nextEditVariantId() {
    return nextVariantId(editCopyVariants);
  }

  function renderEditCopyVariants() {
    var list = document.getElementById('editCopyVariantsList');
    list.innerHTML = editCopyVariants.slice().sort(function (a, b) {
      return variantRank(a.id) - variantRank(b.id);
    }).map(function (v) {
      return '<div class="camp-variant" data-edit-box="' + esc(v.id) + '">' +
        '<div class="field__label-row"><span class="field__label">Variant ' + esc(v.id) + ' subject</span>' +
        '<button type="button" class="btn btn--ghost btn--sm" data-remove-edit-variant="' + esc(v.id) + '">Remove</button></div>' +
        '<input data-edit-summary="' + esc(v.id) + '" value="' + esc(v.summary || '') + '" />' +
        '<textarea class="rich-text" data-edit-desc="' + esc(v.id) + '" rows="2"></textarea>' +
        '<label class="field"><span class="field__label">Variant ' + esc(v.id) + ' Zoom registration link (optional)</span>' +
        '<input data-edit-link="' + esc(v.id) + '" value="' + esc(v.registrationUrl || '') + '" placeholder="Leave blank to use the linked call" /></label>' +
        '</div>';
    }).join('');
    editCopyVariants.forEach(function (v) {
      var textarea = list.querySelector('[data-edit-desc="' + v.id + '"]');
      if (textarea) textarea.value = v.description || '';
    });
    enhanceRichTextareas(list);
    var next = nextEditVariantId();
    var add = document.getElementById('editCopyAdd');
    add.hidden = false;
    add.textContent = next ? 'Add variant ' + next : 'Add another variant';
  }

  function syncEditCopyVariants() {
    $$('#editCopyVariantsList [data-edit-summary]').forEach(function (input) {
      var id = input.dataset.editSummary;
      var row = editCopyVariants.filter(function (v) { return v.id === id; })[0];
      if (!row) return;
      row.summary = input.value;
      var desc = document.querySelector('#editCopyVariantsList [data-edit-desc="' + id + '"]');
      row.description = desc ? desc.value : '';
      var link = document.querySelector('#editCopyVariantsList [data-edit-link="' + id + '"]');
      row.registrationUrl = link ? link.value.trim() : '';
    });
  }

  function addEditCopyVariant() {
    syncEditCopyVariants();
    var id = nextEditVariantId();
    if (!id) return;
    editCopyVariants.push({ id: id, summary: '', description: '', registrationUrl: '' });
    renderEditCopyVariants();
  }

  function openEditCopy() {
    var c = currentCampaign;
    if (!c || c.startedAt || (c.status !== 'draft' && c.status !== 'scheduled')) return;
    copyCoachSuggestions = [];
    copyCoachEvidence = null;
    copyCoachPatterns = null;
    copyCoachWebResearch = null;
    var webToggle = document.getElementById('copyCoachWebResearch');
    if (webToggle) webToggle.checked = false;
    var coachResults = document.getElementById('copyCoachResults');
    if (coachResults) {
      coachResults.hidden = true;
      coachResults.innerHTML = '';
    }
    var variants = campaignVariantsFor(c);
    var primary = variants.filter(function (v) { return v.id === 'A'; })[0] || variants[0];
    document.getElementById('editCopySummary').value = primary.summary || '';
    setRichTextareaValue('editCopyDesc', primary.description || '', false);
    document.getElementById('editCopyLinkA').value = primary.registrationUrl || '';
    editCopyVariants = variants.filter(function (v) { return v.id !== primary.id; }).map(function (v) {
      return {
        id: v.id,
        summary: v.summary,
        description: v.description || '',
        registrationUrl: v.registrationUrl || ''
      };
    });
    renderEditCopyVariants();
    openModal('editCopyModal');
  }

  function saveEditCopy(btn) {
    var c = currentCampaign;
    if (!c) return;
    syncEditCopyVariants();
    var summary = document.getElementById('editCopySummary').value.trim();
    var description = document.getElementById('editCopyDesc').value.trim();
    if (!summary) {
      toast('Variant A needs a subject', 'error');
      return;
    }
    for (var i = 0; i < editCopyVariants.length; i++) {
      if (!String(editCopyVariants[i].summary || '').trim()) {
        toast('Variant ' + editCopyVariants[i].id + ' needs a subject', 'error');
        return;
      }
      var variantLink = String(editCopyVariants[i].registrationUrl || '').trim();
      if (variantLink && !isHttpUrl(variantLink)) {
        toast('Variant ' + editCopyVariants[i].id + ' needs an http(s) registration link, or leave it blank', 'error');
        return;
      }
    }
    var variantALink = document.getElementById('editCopyLinkA').value.trim();
    if (variantALink && !isHttpUrl(variantALink)) {
      toast('Variant A needs an http(s) registration link, or leave it blank', 'error');
      return;
    }

    var copyVariants = [{
      id: 'A',
      summary: summary,
      description: description || undefined,
      registrationUrl: variantALink || undefined
    }].concat(editCopyVariants.map(function (v) {
      var link = String(v.registrationUrl || '').trim();
      return {
        id: v.id,
        summary: String(v.summary).trim(),
        description: String(v.description || '').trim() || undefined,
        registrationUrl: link || undefined
      };
    }));

    var body = {
      event: {
        summary: summary,
        description: description || undefined,
        location: c.event.location,
        start: c.event.start,
        end: c.event.end,
        timeZone: c.event.timeZone
      },
      copyVariants: copyVariants
    };

    withBusy(btn, api('/api/campaigns/' + c.id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }))
      .then(function () {
        closeModal('editCopyModal');
        toast('Campaign copy saved', 'success');
        openCampaignDetail(c.id);
        loadCampaigns();
      })
      .catch(function (err) { toast(err.message, 'error'); });
  }

  function copyCoachConfidenceChip(confidence) {
    var value = confidence === 'high' || confidence === 'medium' ? confidence : 'low';
    var tone = value === 'high' ? 'success' : value === 'medium' ? 'warning' : 'neutral';
    return '<span class="chip chip--' + tone + '">' + value + ' confidence</span>';
  }

  function copyCoachSampleLabel(label) {
    if (label === 'none') return 'no sends';
    if (label === 'small') return 'small sample';
    if (label === 'directional') return 'directional';
    return 'larger sample';
  }

  function copyCoachWebSourceItems(ids) {
    var sources = (copyCoachWebResearch && copyCoachWebResearch.sources) || [];
    var byId = {};
    sources.forEach(function (source) { byId[source.id] = source; });
    return (ids || []).map(function (id) {
      var source = byId[id];
      if (!source) return '';
      return '<li><a href="' + esc(source.url) + '" target="_blank" rel="noopener noreferrer">' +
        esc(source.title || source.url) + '</a></li>';
    }).filter(Boolean).join('');
  }

  function renderCopyCoachResults(data) {
    var el = document.getElementById('copyCoachResults');
    copyCoachSuggestions = (data && data.suggestions) || [];
    copyCoachEvidence = (data && data.evidence) || null;
    copyCoachPatterns = (data && data.patterns) || null;
    copyCoachWebResearch = (data && data.webResearch) || null;
    el.hidden = false;

    var evidence = copyCoachEvidence || {};
    var variants = evidence.variants || [];
    var rows = variants.map(function (v) {
      return '<tr><td><strong>' + esc(v.id) + '</strong></td>' +
        '<td>' + (v.sent || 0).toLocaleString() + '</td>' +
        '<td>' + (v.accepted || 0).toLocaleString() + '</td>' +
        '<td>' + (v.acceptanceRate || 0) + '%</td>' +
        '<td>' + (v.yesRate || 0) + '%</td>' +
        '<td>' + (evidence.hasAttendance ? (v.showUpRate || 0) + '%' : '—') + '</td>' +
        '<td>' + (evidence.hasAttendance ? (v.attended || 0) + ' / ' + (v.sent || 0) : '—') + '</td>' +
        '<td>' + esc(copyCoachSampleLabel(v.sampleLabel)) + '</td></tr>';
    }).join('');
    var quality = (evidence.dataQuality || []).map(function (note) {
      return '<li>' + esc(note) + '</li>';
    }).join('');

    var evidenceHtml = '<div class="copy-evidence"><h4>What the AI saw</h4>' +
      (rows
        ? '<div class="table-scroll"><table><thead><tr><th>Variant</th><th>Sent</th><th>Accepted</th><th>Accept %</th><th>Yes %</th><th>Show-up %</th><th>Attended / sent</th><th>Sample</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '<p class="muted">No variant performance yet.</p>') +
      (quality ? '<div class="copy-suggestion__meta"><strong>Data quality</strong><ul>' + quality + '</ul></div>' : '') +
      '<p class="muted" style="margin-top:0.6rem">Current-campaign evidence outranks general guidance. Missing attendance is not zero.</p></div>';

    var patterns = (copyCoachPatterns && copyCoachPatterns.patterns) || [];
    var patternRows = patterns.map(function (p) {
      function side(s) {
        return (s.variants || 0).toLocaleString() + ' variants · ' +
          (s.sent || 0).toLocaleString() + ' sent · ' +
          (s.acceptanceRate || 0) + '% accept · ' +
          (s.showUpRate === null || s.showUpRate === undefined ? '—' : s.showUpRate + '%') + ' show-up';
      }
      return '<tr><td>' + esc(p.label) + '</td><td>' + side(p.present) + '</td><td>' + side(p.absent) + '</td></tr>';
    }).join('');
    var patternsHtml = '<div class="copy-evidence"><h4>What has worked before</h4>' +
      (patternRows
        ? '<div class="table-scroll"><table><thead><tr><th>Pattern</th><th>When present</th><th>When absent</th></tr></thead><tbody>' + patternRows + '</tbody></table></div>' +
          '<p class="muted" style="margin-top:0.5rem">' + esc((copyCoachPatterns && copyCoachPatterns.note) || 'Observational only.') + '</p>'
        : '<p class="muted">Not enough historical variant data yet. Current-campaign evidence is used instead.</p>') +
      '</div>';

    var webHtml = '';
    if (copyCoachWebResearch) {
      var webSources = (copyCoachWebResearch.sources || []).map(function (source) {
        return '<li><a href="' + esc(source.url) + '" target="_blank" rel="noopener noreferrer">' +
          esc(source.title || source.url) + '</a>' + (source.snippet ? ' — ' + esc(source.snippet) : '') + '</li>';
      }).join('');
      webHtml = '<div class="copy-evidence"><h4>Web research</h4>' +
        (webSources
          ? '<ul>' + webSources + '</ul><p class="muted">Sources are supplementary and may conflict with your own evidence. Current-campaign data takes priority.</p>'
          : '<p class="muted">' + esc(copyCoachWebResearch.error || 'No web sources were returned.') + '</p>') +
        '</div>';
    }

    if (!copyCoachSuggestions.length) {
      el.innerHTML = evidenceHtml + patternsHtml + webHtml +
        '<p class="muted">The AI did not find a change worth making from this evidence. That is a valid result — keep the current copy and collect more data.</p>';
      return;
    }

    var cards = copyCoachSuggestions.map(function (s) {
      var warnings = (s.warnings || []).map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('');
      var evidenceItems = (s.evidence || []).map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('');
      var tradeoffs = (s.tradeoffs || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
      var sources = copyCoachWebSourceItems(s.sourceIds || []);
      var label = s.mode === 'challenger' ? 'New variant' : 'Rewrite';
      return '<div class="copy-suggestion" data-suggestion-card="' + esc(s.id) + '">' +
        '<div class="copy-suggestion__head"><strong>' + label + '</strong>' + copyCoachConfidenceChip(s.confidence) + '</div>' +
        '<div class="copy-suggestion__subject">' + esc(s.summary) + ' <span class="muted">(' + (s.subjectChars || 0) + ' chars)</span></div>' +
        '<p class="copy-suggestion__desc">' + esc(s.description).replace(/\n/g, '<br>') + '</p>' +
        '<div class="copy-suggestion__meta"><strong>Why</strong><div>' + esc(s.rationale) + '</div>' +
          (evidenceItems ? '<strong>Evidence</strong><ul>' + evidenceItems + '</ul>' : '') +
          (tradeoffs ? '<strong>Trade-offs</strong><ul>' + tradeoffs + '</ul>' : '') +
          (sources ? '<strong>Sources</strong><ul>' + sources + '</ul>' : '') +
        '</div>' +
        (warnings ? '<ul class="copy-suggestion__warnings">' + warnings + '</ul>' : '') +
        '<div class="copy-suggestion__actions">' +
          '<button type="button" class="btn btn--primary btn--sm" data-copy-use="' + esc(s.id) + '">Use as A</button>' +
          '<button type="button" class="btn btn--outline btn--sm" data-copy-add="' + esc(s.id) + '">Add as variant</button>' +
          '<button type="button" class="btn btn--ghost btn--sm" data-copy-discard="' + esc(s.id) + '">Discard</button>' +
        '</div>' +
      '</div>';
    }).join('');

    el.innerHTML = evidenceHtml + patternsHtml + webHtml + cards;
  }

  function requestCopySuggestions(mode, btn) {
    if (!currentCampaignId || !currentCampaign) return;
    var objective = document.getElementById('copyCoachObjective').value || 'balanced';
    var researchWeb = !!document.getElementById('copyCoachWebResearch').checked;
    var results = document.getElementById('copyCoachResults');
    results.hidden = false;
    results.innerHTML = '<div class="copy-evidence"><p class="muted">Reading the saved copy and latest campaign evidence…</p></div>';
    withBusy(btn, api('/api/campaigns/' + currentCampaignId + '/copy-suggestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: mode, objective: objective, count: 3, researchWeb: researchWeb })
    }))
      .then(function (data) { renderCopyCoachResults(data); })
      .catch(function (err) {
        results.innerHTML = '<div class="invite-result invite-result--error copy-coach__error">' + esc(err.message) + '</div>';
      });
  }

  function findCopyCoachSuggestion(id) {
    return copyCoachSuggestions.filter(function (s) { return s.id === id; })[0] || null;
  }

  function useCopyCoachSuggestion(id) {
    var s = findCopyCoachSuggestion(id);
    if (!s) return;
    document.getElementById('editCopySummary').value = s.summary;
    setRichTextareaValue('editCopyDesc', s.description, true);
    $$('.copy-suggestion').forEach(function (card) { card.classList.remove('is-used'); });
    var card = document.querySelector('[data-suggestion-card="' + id + '"]');
    if (card) card.classList.add('is-used');
    toast('Suggestion copied into Variant A — review it, then Save copy.', 'success');
  }

  function addCopyCoachVariant(id) {
    var s = findCopyCoachSuggestion(id);
    if (!s) return;
    syncEditCopyVariants();
    var next = nextEditVariantId();
    if (!next) {
      toast('No free variant id is available', 'error');
      return;
    }
    editCopyVariants.push({ id: next, summary: s.summary, description: s.description, registrationUrl: '' });
    renderEditCopyVariants();
    var box = document.querySelector('[data-edit-box="' + next + '"]');
    if (box) box.scrollIntoView({ block: 'nearest' });
    toast('Added as Variant ' + next + ' — review it, then Save copy.', 'success');
  }

  function discardCopyCoachSuggestion(id) {
    copyCoachSuggestions = copyCoachSuggestions.filter(function (s) { return s.id !== id; });
    renderCopyCoachResults({
      suggestions: copyCoachSuggestions,
      evidence: copyCoachEvidence,
      patterns: copyCoachPatterns,
      webResearch: copyCoachWebResearch
    });
  }

  $('#copyCoachSuggest').addEventListener('click', function () { requestCopySuggestions('improve', this); });
  $('#copyCoachChallenger').addEventListener('click', function () { requestCopySuggestions('challenger', this); });
  $('#copyCoachResults').addEventListener('click', function (e) {
    var use = e.target.closest('[data-copy-use]');
    if (use) { useCopyCoachSuggestion(use.dataset.copyUse); return; }
    var add = e.target.closest('[data-copy-add]');
    if (add) { addCopyCoachVariant(add.dataset.copyAdd); return; }
    var discard = e.target.closest('[data-copy-discard]');
    if (discard) discardCopyCoachSuggestion(discard.dataset.copyDiscard);
  });

  $('#campaignNew').addEventListener('click', openCampaignWizard);
  $('#campList').addEventListener('change', loadCampaignSegments);
  var campIncludeBox = document.getElementById('campIncludeInvited');
  if (campIncludeBox) campIncludeBox.addEventListener('change', refreshCampAudience);
  $('#campSave').addEventListener('click', function () { saveCampaign(this); });
  $('#campScheduleSave').addEventListener('click', function () { saveCampSchedule(this); });
  $('#campDeadlineSave').addEventListener('click', function () { saveCampDeadline(this); });
  $('#campRoundsSave').addEventListener('click', function () { saveCampRounds(this); });
  $('#campRoundsEnabled').addEventListener('change', refreshCampRoundsModal);
  $('#campRoundsMode').addEventListener('change', refreshCampRoundsModal);
  ['campRoundsSize', 'campRoundsDelay'].forEach(function (id) {
    var field = document.getElementById(id);
    if (field) field.addEventListener('input', refreshCampRoundsModal);
  });
  $('#campZoomSave').addEventListener('click', function () { saveCampZoomHost(this); });
  $('#campStartMode').addEventListener('change', function () {
    document.getElementById('campStartAtWrap').hidden = this.value !== 'later';
    refreshCampPlan();
  });
  $('#campBatch').addEventListener('change', function () {
    refreshCampBatchUi();
    refreshCampPlan();
  });
  var campBatchMode = document.getElementById('campBatchMode');
  if (campBatchMode) campBatchMode.addEventListener('change', refreshCampPlan);
  ['campBatchSize', 'campBatchDelay'].forEach(function (id) {
    var field = document.getElementById(id);
    if (!field) return;
    field.addEventListener('input', refreshCampBatchUi);
    field.addEventListener('change', refreshCampPlan);
  });
  $('#campVariantsOn').addEventListener('change', function () {
    if (this.checked && !campCopyVariants.length) {
      campCopyVariants.push({ id: 'B', summary: '', description: '', registrationUrl: '' });
    }
    renderCampVariants();
    refreshCampPlan();
  });
  $('#campAddVariant').addEventListener('click', addCampVariant);
  var campVariantsList = document.getElementById('campVariantsList');
  campVariantsList.addEventListener('input', syncCampVariantsFromInputs);
  campVariantsList.addEventListener('click', function (e) {
    var remove = e.target.closest('[data-remove-variant]');
    if (!remove) return;
    syncCampVariantsFromInputs();
    campCopyVariants = campCopyVariants.filter(function (v) { return v.id !== remove.dataset.removeVariant; });
    if (!campCopyVariants.length) document.getElementById('campVariantsOn').checked = false;
    renderCampVariants();
    refreshCampPlan();
  });
  ['campStartAt', 'campStopBy'].forEach(function (id) {
    var field = document.getElementById(id);
    if (field) field.addEventListener('change', refreshCampPlan);
  });
  var campSenderBox = document.getElementById('campSenders');
  if (campSenderBox) {
    campSenderBox.addEventListener('change', function (e) {
      var row = e.target.closest ? e.target.closest('.camp-sender') : null;
      if (row && e.target.matches('[data-pick]')) onCampSenderToggle(row);
      else if (row && e.target.matches('[data-percent]')) onCampSenderPercentChange(e.target);
      refreshCampPlan();
    });
  }
  var campSplitEven = document.getElementById('campSplitEven');
  if (campSplitEven) {
    campSplitEven.addEventListener('click', function () {
      applyCampShareEvenly(checkedCampSenderRows());
      syncCampSplitEvenButton();
      applyCampSenderAllocation(null);
      refreshCampPlan();
    });
  }

  function campaignSendBlockReason(reason) {
    var labels = {
      'paused': 'sending account is paused',
      'outside send window': 'outside its sending hours',
      'daily cap reached': 'daily cap reached',
      'cooling down': 'cooling down after errors',
      'connection missing': 'Google account is missing',
      'nothing queued': 'nothing is queued for it',
      'inter-batch delay': 'waiting for the next batch',
      'campaign sender disabled': 'sending account is off for this campaign',
      'Google account is not connected': 'Google account is not connected — reconnect it',
      'no enabled sending accounts': 'no sending account is enabled for this campaign',
      'no invitations were sent': 'no invitations were sent'
    };
    return labels[reason] || String(reason || 'unknown reason');
  }

  function campaignSendBlockedText(result) {
    var blocks = result && result.blocked;
    if (!blocks || !blocks.length) {
      blocks = (result && result.perSender ? result.perSender : [])
        .filter(function (p) { return p.sent === 0 && p.failed === 0 && p.reason; })
        .map(function (p) { return { connectionId: p.connectionId, reason: p.reason }; });
    }
    var seen = {};
    var parts = [];
    (blocks || []).forEach(function (block) {
      var reason = campaignSendBlockReason(block.reason);
      var key = String(block.connectionId || '') + '|' + reason;
      if (seen[key]) return;
      seen[key] = true;
      parts.push((block.connectionId ? connName(block.connectionId) + ': ' : '') + reason);
    });
    return parts.join(' · ');
  }

  $('#campSendNow').addEventListener('click', function () {
    if (!currentCampaignId) return;
    var id = currentCampaignId;
    withBusy(this, api('/api/campaigns/' + id + '/send', { method: 'POST' }))
      .then(function (r) {
        var blocked = campaignSendBlockedText(r);
        var failedText = r.failed ? r.failed + " didn't go through" : '';
        if (r.sent === 0) {
          var bits = [];
          if (failedText) bits.push(failedText);
          if (blocked) bits.push(blocked);
          var message = 'This batch sent nothing' + (bits.length
            ? ' — ' + bits.join(' · ')
            : ' — no sending account was ready. Check its switch, sending hours and daily cap.');
          campaignSendNotice = { id: id, text: message };
          toast(message, 'error');
        } else {
          campaignSendNotice = null;
          if (r.failed) {
            toast('Sent ' + r.sent + '. ' + failedText + (blocked ? ' — ' + blocked : ''), 'error');
          } else {
            toast('Sent ' + r.sent, 'success');
          }
        }
        openCampaignDetail(id);
        loadCampaigns();
      })
      .catch(function (e) {
        campaignSendNotice = { id: id, text: e.message };
        toast(e.message, 'error');
        if (currentCampaignId === id && currentCampaign) {
          renderCampaignDetail(currentCampaign, currentCampaignPlan, currentCampaignStats);
        } else {
          openCampaignDetail(id);
        }
      });
  });

  document.getElementById('campaignDetailBody').addEventListener('click', function (e) {
    var edit = e.target.closest('[data-edit-copy]');
    if (edit) {
      openEditCopy();
      return;
    }
    if (e.target.closest('[data-edit-campaign]')) {
      if (currentCampaign) openCampaignWizard(currentCampaign);
      return;
    }
    var btn = e.target.closest('[data-test-variant]');
    if (!btn) return;
    openTestCopy(btn.dataset.testVariant);
  });
  document.getElementById('campaignDetailBody').addEventListener('click', function (e) {
    handleCrmClick(e, 'tab');
  });
  document.getElementById('campaignDetailBody').addEventListener('change', function (e) {
    handleCrmFilterChange(e, 'tab');
  });
  document.getElementById('campaignDetailBody').addEventListener('input', function (e) {
    handleCrmFilterInput(e, 'tab');
  });
  var campaignPeopleBtn = document.getElementById('campaignPeople');
  if (campaignPeopleBtn) {
    campaignPeopleBtn.addEventListener('click', function () {
      if (currentCampaignId) setCampaignDetailTab('people');
    });
  }

  var campaignCrmView = document.getElementById('view-campaign-crm');
  if (campaignCrmView) {
    campaignCrmView.addEventListener('click', function (e) { handleCrmClick(e, 'full'); });
    campaignCrmView.addEventListener('change', function (e) { handleCrmFilterChange(e, 'full'); });
    campaignCrmView.addEventListener('input', function (e) { handleCrmFilterInput(e, 'full'); });
  }
  var crmCampaignPick = document.getElementById('crmCampaignPick');
  if (crmCampaignPick) {
    crmCampaignPick.addEventListener('change', function () {
      crmFullState = newCrmState(this.value || null, CRM_FULL_LIMIT);
      loadCrm('full', true);
    });
  }
  var crmExportBtn = document.getElementById('crmExport');
  if (crmExportBtn) crmExportBtn.addEventListener('click', function () { openCrmExport('full'); });
  var crmExportModal = document.getElementById('crmExportModal');
  if (crmExportModal) {
    crmExportModal.addEventListener('click', handleCrmExportClick);
    crmExportModal.addEventListener('change', handleCrmExportChange);
  }
  var crmExportDownloadBtn = document.getElementById('crmExportDownload');
  if (crmExportDownloadBtn) crmExportDownloadBtn.addEventListener('click', downloadCrmExport);

  $('#editCopyAdd').addEventListener('click', addEditCopyVariant);
  var editCopyList = document.getElementById('editCopyVariantsList');
  editCopyList.addEventListener('input', syncEditCopyVariants);
  editCopyList.addEventListener('click', function (e) {
    var remove = e.target.closest('[data-remove-edit-variant]');
    if (!remove) return;
    syncEditCopyVariants();
    editCopyVariants = editCopyVariants.filter(function (v) { return v.id !== remove.dataset.removeEditVariant; });
    renderEditCopyVariants();
  });
  $('#editCopySave').addEventListener('click', function () { saveEditCopy(this); });

  $('#testCopySend').addEventListener('click', function () {
    if (!currentCampaignId || !testCopyVariantId) return;
    var emails = document.getElementById('testCopyEmails').value.split(/[\s,;]+/).filter(Boolean);
    if (!emails.length) {
      toast('Add at least one test email address', 'error');
      return;
    }
    var body = {
      variantId: testCopyVariantId,
      emails: emails,
      connectionId: document.getElementById('testCopySender').value
    };
    var result = document.getElementById('testCopyResult');
    withBusy(this, api('/api/campaigns/' + currentCampaignId + '/test-copy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }))
      .then(function (r) {
        result.hidden = false;
        result.className = 'invite-result invite-result--success';
        result.innerHTML = 'Test copy sent to ' + esc((r.sentTo || []).join(', ')) + '.' +
          (r.htmlLink ? ' <a href="' + esc(r.htmlLink) + '" target="_blank" rel="noopener">Open test event</a>' : '');
        toast('Test copy sent', 'success');
      })
      .catch(function (err) {
        result.hidden = false;
        result.className = 'invite-result invite-result--error';
        result.textContent = err.message;
        toast(err.message, 'error');
      });
  });

  $('#campaignsList').addEventListener('click', function (e) {
    var toggle = e.target.closest('[data-menu-btn]');
    if (toggle) { e.stopPropagation(); toggleMenu(toggle); return; }

    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    closeAllMenus();
    var id = btn.dataset.id;
    var action = btn.dataset.action;

    if (action === 'campDetail') { openCampaignDetail(id); return; }
    if (action === 'campPeople') { openCampaignDetail(id, 'people'); return; }

    if (action === 'campDelete') {
      var doomed = campaignData.filter(function (x) { return x.id === id; })[0];
      var sentSoFar = doomed && doomed.counts ? doomed.counts.sent || 0 : 0;
      confirmDialog(
        'Delete this campaign?',
        (sentSoFar ? sentSoFar + ' invitations already sent stay in people’s calendars. ' : '') +
          'Its statistics and contact notes will be removed. You can undo for a few seconds.',
        'Delete'
      ).then(function (ok) {
        if (!ok) return;
        deleteWithUndo({
          key: 'campaign:' + id,
          url: '/api/campaigns/' + encodeURIComponent(id),
          label: 'Campaign deleted',
          find: function () { return pendingDeleteCard('campDelete', id); },
          done: loadCampaigns
        });
      });
      return;
    }

    if (action === 'campEdit') {
      var editTarget = campaignData.filter(function (x) { return x.id === id; })[0];
      if (editTarget) openCampaignWizard(editTarget);
      return;
    }
    if (action === 'campSchedule') { openCampSchedule(id); return; }
    if (action === 'campDeadline') { openCampDeadline(id); return; }
    if (action === 'campRounds') { openCampRounds(id); return; }
    if (action === 'campZoomHost') { openCampZoomHost(id); return; }

    if (action === 'campEnd') {
      var target = campaignData.filter(function (x) { return x.id === id; })[0];
      var pending = (target && target.counts && target.counts.pending) || 0;
      var warn = pending
        ? pending + ' people have not been invited yet, and will not be. They stay uninvited, so you would start a new campaign for them.'
        : 'Everyone has already been invited, so this just closes the campaign.';
      confirmDialog('End this campaign?', warn + ' This cannot be undone, and invitations already sent are not recalled.', 'End sending')
        .then(function (ok) {
          if (!ok) return;
          withBusy(btn, api('/api/campaigns/' + id + '/end', { method: 'POST' }))
            .then(function () { toast('Campaign ended', 'success'); loadCampaigns(); })
            .catch(function (err) { toast(err.message, 'error'); });
        });
      return;
    }

    if (action === 'campStart' && !btn.dataset.confirmed) {
      confirmCampaignStart(id, btn);
      return;
    }
    if (btn) delete btn.dataset.confirmed;

    var routes = {
      campStart: { path: 'start', msg: 'Started sending' },
      campSend: { path: 'send', msg: 'Batch sent' },
      campPause: { path: 'pause', msg: 'Paused' },
      campResume: { path: 'resume', msg: 'Sending again' },
      campUnschedule: { path: 'unschedule', msg: 'Schedule cancelled' }
    };
    var route = routes[action];
    if (!route) return;

    var opts = { method: 'POST' };

    withBusy(btn, api('/api/campaigns/' + id + '/' + route.path, opts))
      .then(function (r) {
        var extra = '';
        if (r && typeof r.sent === 'number') extra = ' — ' + r.sent + ' sent' + (r.failed ? '. ' + r.failed + " didn't go through" : '');
        else if (r && typeof r.recipients === 'number') {
          extra = ' — ' + r.recipients + ' people added to the queue';
          if (r.reInviting) extra += ' (' + r.reInviting + ' are repeat invitations)';
          else if (r.alreadyInvited) extra += ' (' + r.alreadyInvited + ' were skipped as already invited)';
          if (r.excludedByVerification) {
            extra += ' · ' + r.excludedByVerification + ' skipped by email verification';
          }
          if (r.verificationWarnings && r.verificationWarnings.length) {
            extra += ' · ' + r.verificationWarnings[0];
          }
        }
        var tone = r && (r.excludedByVerification || (r.verificationWarnings && r.verificationWarnings.length))
          ? 'info'
          : 'success';
        toast(route.msg + extra, tone);
        loadCampaigns();
      })
      .catch(function (err) { toast(err.message, 'error'); });
  });

  /**
   * One click on Begin sending starts real invitations, so show what is about to happen first:
   * audience, count, accounts, pace and anything suspicious (see campaignSummary.js).
   */
  function confirmCampaignStart(id, btn) {
    var c = campaignData.filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    withBusy(btn, api('/api/campaigns/' + encodeURIComponent(id) + '/plan'))
      .then(function (plan) {
        var senderNames = (c.senders || [])
          .filter(function (s) { return s.enabled !== false; })
          .map(function (s) { return connName(s.connectionId); });
        var session = (campSessions || []).filter(function (x) { return x.id === c.sessionId; })[0];
        var summary = CampaignSummary.buildSendSummary(c, {
          plan: plan,
          listName: campListName(c.listId),
          senderNames: senderNames,
          sessionTitle: session ? session.title : '',
          zoomHost: c.zoomUserId ? zoomAccountLabel(c.zoomUserId) : '',
          fmt: prettyDateZ
        });
        var html =
          '<dl class="send-summary">' + summary.rows.map(function (r) {
            return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>';
          }).join('') + '</dl>' +
          (summary.warnings.length
            ? '<ul class="send-summary__warn">' + summary.warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>'
            : '') +
          (summary.blocked ? '' : '<p class="muted">Invitations already sent can’t be recalled. You can pause at any time.</p>');
        return confirmDialog(summary.title, '', summary.okLabel, { html: html, tone: 'primary' });
      })
      .then(function (ok) {
        if (!ok) return;
        // The list may have re-rendered while the dialog was open; click the live button.
        var live = document.body.contains(btn)
          ? btn
          : document.querySelector('[data-action="campStart"][data-id="' + CSS.escape(id) + '"]');
        if (!live) return;
        live.dataset.confirmed = '1';
        live.click();
      })
      .catch(function (err) { toast(err.message, 'error'); });
  }

