  /* ---- Lists & Knowledge ---- */
  var listPollTimer = null;
  var listStatuses = {};
  var listVerifyStatuses = {};
  var listVerifyConfig = { costPer1000: 2.5, maxPerRun: 10000 };
  var listUploadConfig = { maxUploadMb: 100, maxRows: 100000, chunkMb: 4 };
  var listSelectedFile = null;
  var listUploading = false;
  var currentLists = [];

  function loadLists(options) {
    if (!options || !options.quiet) $('#listsList').innerHTML = skeletonCards(3);
    return api('/api/lists')
      .then(function (d) {
        if (d.verificationConfig) listVerifyConfig = d.verificationConfig;
        if (d.uploadConfig) listUploadConfig = d.uploadConfig;
        updateListUploadHint();
        renderLists(d.lists || []);
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function scheduleListPoll() {
    if (listPollTimer) return;
    listPollTimer = setTimeout(function () {
      listPollTimer = null;
      loadLists({ quiet: true });
    }, 2000);
  }

  function listVerificationChip(v) {
    if (!v) return '<span class="chip chip--neutral">Not verified</span>';
    if (v.status === 'queued' || v.status === 'running') {
      var pct = v.total ? Math.max(1, Math.min(100, Math.round(((v.checked || 0) / v.total) * 100))) : 0;
      return '<span class="chip chip--warning">Verifying ' + pct + '%</span>';
    }
    if (v.status === 'failed') return '<span class="chip chip--danger">Verification failed</span>';
    if (v.status === 'cancelled') return '<span class="chip chip--neutral">Verification cancelled</span>';
    var bad = (v.undeliverable || 0) + (v.doNotSend || 0);
    if (bad > 0) return '<span class="chip chip--danger">' + bad + ' not deliverable</span>';
    var uncertain = (v.catchAll || 0) + (v.unknown || 0);
    if (uncertain > 0) return '<span class="chip chip--warning">' + uncertain + ' uncertain</span>';
    if ((v.checked || 0) > 0 && !v.unchecked) return '<span class="chip chip--success">Verified</span>';
    if ((v.checked || 0) > 0) return '<span class="chip chip--warning">' + v.unchecked + ' unchecked</span>';
    return '<span class="chip chip--neutral">Not verified</span>';
  }

  function listVerificationProgress(v) {
    if (!v || (v.status !== 'queued' && v.status !== 'running')) return '';
    var total = v.total || 0;
    var checked = v.checked || 0;
    var pct = total ? Math.max(1, Math.min(100, Math.round((checked / total) * 100))) : 0;
    return '<div class="gauge"><div class="gauge__bar"><span style="width:' + pct + '%"></span></div>' +
      '<div class="gauge__label">Verified <strong>' + checked.toLocaleString() + '</strong> of ' +
      total.toLocaleString() + ' · ' + (v.billableChecks || 0).toLocaleString() + ' Vibesuite checks · ~$' +
      Number(v.estimatedCostUsd || 0).toFixed(2) + '</div></div>';
  }

  function listVerificationSummary(v) {
    if (!v || !(v.checked || 0)) return '';
    var bits = [(v.deliverable || 0).toLocaleString() + ' deliverable'];
    if (v.undeliverable) bits.push(v.undeliverable.toLocaleString() + ' undeliverable');
    if (v.doNotSend) bits.push(v.doNotSend.toLocaleString() + ' do-not-send');
    if (v.catchAll) bits.push(v.catchAll.toLocaleString() + ' catch-all');
    if (v.unknown) bits.push(v.unknown.toLocaleString() + ' unknown');
    if (v.unchecked) bits.push(v.unchecked.toLocaleString() + ' unchecked');
    return '<div class="conn__meta"><span class="muted">' + esc(bits.join(' · ')) + '</span></div>';
  }

  function renderLists(lists) {
    currentLists = lists;
    var el = $('#listsList');
    el.innerHTML = '';
    if (!lists.length) {
      el.innerHTML = '<div class="empty"><div class="empty__icon">' + icon('list') + '</div><h2 class="empty__title">No contact lists yet</h2><p class="empty__text">Upload your contacts and let the AI sort them into groups.</p><button class="btn btn--accent" id="emptyListsCta">New contact list</button></div>';
      $('#emptyListsCta').addEventListener('click', function () { $('#newListForm').reset(); openModal('newList'); });
      return;
    }
    el.innerHTML = '<div class="summary">' +
      '<div class="summary__item"><span class="summary__value">' + lists.length + '</span><span class="summary__label">lists</span></div>' +
      '<div class="summary__item"><span class="summary__value">' + lists.filter(function (l) { return l.hasResult; }).length + '</span><span class="summary__label">sorted</span></div>' +
      '</div>';

    var active = false;
    lists.forEach(function (l) {
      var seg = l.segmentation || {};
      var v = l.verification || null;
      var state = seg.status;
      var running = state === 'queued' || state === 'running';
      var failed = state === 'failed';
      var cancelled = state === 'cancelled';
      var total = seg.totalRows || l.rowCount || 0;
      var processed = seg.processedRows || 0;
      var pct = total > 0 ? Math.max(1, Math.min(100, Math.round((processed / total) * 100))) : 0;
      var rowsLabel = l.rowCount ? l.rowCount.toLocaleString() + ' contacts' : 'contact count unknown';
      var chip = running ? '<span class="chip chip--warning">Sorting</span>'
        : failed ? '<span class="chip chip--danger">Sort failed</span>'
        : cancelled ? '<span class="chip chip--neutral">Sort cancelled</span>'
        : l.hasResult ? '<span class="chip chip--success">Sorted</span>'
        : '<span class="chip chip--neutral">Not sorted yet</span>';
      var verifyRunning = !!(v && (v.status === 'queued' || v.status === 'running'));
      var verifyChip = listVerificationChip(v);
      var verifyProgress = listVerificationProgress(v);
      var verifySummary = listVerificationSummary(v);
      var verifyError = v && v.error
        ? '<div class="conn__meta"><span class="muted" style="color:var(--danger)">' + esc(v.error) + '</span></div>'
        : '';
      var verifyWarning = v && v.warnings && v.warnings.length
        ? '<div class="conn__meta"><span class="muted">' + esc(v.warnings.join(' ')) + '</span></div>'
        : '';
      var progress = running
        ? '<div class="gauge"><div class="gauge__bar"><span style="width:' + pct + '%"></span></div>' +
          '<div class="gauge__label">Sorted <strong>' + processed.toLocaleString() + '</strong> of ' + total.toLocaleString() +
          ' · ' + (seg.processedBatches || 0) + '/' + (seg.totalBatches || '?') + ' batches</div></div>'
        : '';
      var error = failed && seg.error ? '<div class="conn__meta"><span class="muted">' + esc(seg.error) + '</span></div>' : '';
      var box = document.createElement('div');
      box.className = 'conn';
      box.innerHTML =
        '<div class="conn__main">' +
          '<div class="conn__head"><span class="conn__name">' + esc(l.name) + '</span>' + chip + verifyChip + '</div>' +
          '<div class="conn__meta"><span>' + esc(l.criteria || 'No criteria') + '</span><span>' + esc(rowsLabel) + '</span></div>' +
          progress + error + verifyProgress + verifySummary + verifyError + verifyWarning +
        '</div>' +
        '<div class="conn__actions">' +
          '<button class="btn btn--primary btn--sm" data-action="segment" data-id="' + esc(l.id) + '" data-rows="' + (l.rowCount || 0) + '"' + (running ? ' disabled' : '') + '>' +
            (running ? 'Sorting…' : failed ? 'Try again' : 'Sort into groups') + '</button>' +
          (running ? '<button class="btn btn--ghost btn--sm" data-action="cancelSegment" data-id="' + esc(l.id) + '">Cancel</button>' : '') +
          (l.hasResult
            ? (verifyRunning
                ? '<button class="btn btn--ghost btn--sm" data-action="cancelVerify" data-id="' + esc(l.id) + '">Cancel verify</button>'
                : '<button class="btn btn--outline btn--sm" data-action="verifyList" data-id="' + esc(l.id) + '">' +
                  (v && v.checked ? 'Verify again' : 'Verify emails') + '</button>')
            : '') +
          (l.hasResult ? '<button class="btn btn--accent btn--sm" data-action="sendInvite" data-id="' + esc(l.id) + '">Send invite</button>' : '') +
          '<button class="btn btn--ghost btn--sm" data-action="viewResult" data-id="' + esc(l.id) + '">View</button>' +
          '<button class="btn btn--danger btn--sm" data-action="deleteList" data-id="' + esc(l.id) + '">Delete</button>' +
        '</div>';
      el.appendChild(box);

      var previous = listStatuses[l.id];
      if ((previous === 'queued' || previous === 'running') && state === 'done') {
        toast('List sorted into groups', 'success');
      } else if ((previous === 'queued' || previous === 'running') && state === 'failed') {
        toast('List sort failed: ' + (seg.error || 'unknown error'), 'error');
      }
      listStatuses[l.id] = state;

      var previousVerify = listVerifyStatuses[l.id];
      if ((previousVerify === 'queued' || previousVerify === 'running') && v && v.status === 'done') {
        var bad = (v.undeliverable || 0) + (v.doNotSend || 0);
        toast(
          'Email verification finished: ' + (v.checked || 0).toLocaleString() + ' checked' +
            (bad ? ', ' + bad + ' excluded' : ''),
          bad ? 'error' : 'success'
        );
      } else if ((previousVerify === 'queued' || previousVerify === 'running') && v && v.status === 'failed') {
        toast('Email verification failed: ' + (v.error || 'unknown error'), 'error');
      }
      listVerifyStatuses[l.id] = v ? v.status : null;

      if (running || verifyRunning) active = true;
    });

    if (active) scheduleListPoll();
  }

  function segmentList(id) {
    var btn = $('#listsList [data-action="segment"][data-id="' + id + '"]');
    var rows = btn ? parseInt(btn.dataset.rows || '0', 10) || 0 : 0;

    function run() {
      withBusy(btn, api('/api/lists/' + id + '/segment', { method: 'POST' }))
        .then(function (r) {
          if (r && r.result) {
            toast('Sorted into groups', 'success');
            loadLists();
            viewListResult(id);
            return;
          }
          if (r && r.segmentation) {
            listStatuses[id] = r.segmentation.status;
            toast('Sorting ' + (r.segmentation.totalRows || rows).toLocaleString() + ' contacts in the background', 'success');
          }
          loadLists({ quiet: true });
        })
        .catch(function (e) { toast('Could not sort list: ' + e.message, 'error'); });
    }

    if (rows > 2000) {
      var batches = Math.max(1, Math.ceil(rows / 500));
      confirmDialog(
        'Sort ' + rows.toLocaleString() + ' contacts?',
        'This will make about ' + batches + ' AI requests and can take several minutes. You can leave this page; progress is saved.',
        'Start sorting'
      ).then(function (ok) { if (ok) run(); });
      return;
    }
    run();
  }

  function cancelListSort(id) {
    api('/api/lists/' + id + '/segment/cancel', { method: 'POST' })
      .then(function (r) {
        if (r && r.segmentation) listStatuses[id] = r.segmentation.status;
        toast('Sort cancelled', 'success');
        loadLists({ quiet: true });
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  /* ---- List email verification ---- */
  var verifyListId = null;

  function openVerifyList(id) {
    var l = currentLists.filter(function (x) { return x.id === id; })[0];
    if (!l) return;
    verifyListId = id;

    var v = l.verification || {};
    var total = v.total || l.rowCount || 0;
    var unchecked = v.status ? (v.unchecked || 0) : total;
    var conns = (state.connections || []).filter(function (c) { return !!c.ghlLocationId; });
    var sel = document.getElementById('verifyListConnection');
    sel.innerHTML = conns.length
      ? conns.map(function (c) {
          return '<option value="' + esc(c.id) + '">' + esc(c.name) + ' — ' + esc(c.ghlLocationId) + '</option>';
        }).join('')
      : '<option value="">No Google account is linked to a Vibesuite location yet</option>';
    if (v.connectionId && conns.some(function (c) { return c.id === v.connectionId; })) {
      sel.value = v.connectionId;
    }

    document.getElementById('verifyListIntro').textContent =
      'Checks this list’s email addresses through Vibesuite before sending. This is a pre-send check, not a bounce.';
    var cap = Number(listVerifyConfig.maxPerRun || 10000);
    var costPer1000 = Number(listVerifyConfig.costPer1000 || 2.5);
    var checks = Math.min(unchecked, cap);
    document.getElementById('verifyListEstimate').textContent =
      unchecked.toLocaleString() + ' unverified addresses. Up to ' + checks.toLocaleString() +
      ' checks will run now (per-run cap ' + cap.toLocaleString() + '), estimated $' +
      ((checks * costPer1000) / 1000).toFixed(2) + ' at $' + costPer1000 +
      '/1,000. Cached results are free.';
    var out = document.getElementById('verifyListResult');
    out.hidden = true;
    out.className = 'invite-result';
    out.innerHTML = '';
    document.getElementById('verifyListStart').disabled = !conns.length || !unchecked;
    openModal('verifyList');
  }

  function startVerifyList() {
    if (!verifyListId) return;
    var connectionId = document.getElementById('verifyListConnection').value;
    if (!connectionId) {
      toast('No Google account is linked to a Vibesuite location yet', 'error');
      return;
    }
    var btn = document.getElementById('verifyListStart');
    withBusy(btn, api('/api/lists/' + verifyListId + '/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ connectionId: connectionId }),
    }))
      .then(function (r) {
        var v = r.verification || {};
        listVerifyStatuses[verifyListId] = v.status;
        closeModal('verifyList');
        toast('Verification queued for ' + (v.total || 0).toLocaleString() + ' addresses', 'success');
        loadLists({ quiet: true });
      })
      .catch(function (e) {
        var out = document.getElementById('verifyListResult');
        out.hidden = false;
        out.className = 'invite-result invite-result--error';
        out.textContent = e.message;
      });
  }

  function cancelEmailVerification(id) {
    api('/api/lists/' + id + '/verify/cancel', { method: 'POST' })
      .then(function (r) {
        if (r && r.verification) listVerifyStatuses[id] = r.verification.status;
        toast('Verification cancelled', 'success');
        loadLists({ quiet: true });
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  document.getElementById('verifyListStart').addEventListener('click', startVerifyList);

  var currentListResultId = null;
  function viewListResult(id) {
    currentListResultId = id;
    api('/api/lists/' + id).then(function (d) {
      var r = d.list && d.list.result;
      $('#listResultBody').innerHTML = renderSegments(r);
      openModal('listResult');
    }).catch(function (e) { toast(e.message, 'error'); });
  }

  function renderSegments(result) {
    if (!result) return '<p class="muted">Not sorted yet — press Sort into groups.</p>';
    var segs = result.segments;
    if (!Array.isArray(segs) || !segs.length) {
      return '<pre class="snapshot">' + esc(JSON.stringify(result, null, 2)) + '</pre>';
    }
    return segs.map(function (seg, i) {
      var rows = Array.isArray(seg.rows) ? seg.rows : [];
      var count = typeof seg.count === 'number' ? seg.count : rows.length;
      var previewNote = count > rows.length
        ? '<p class="muted">Showing first ' + rows.length + ' of ' + count.toLocaleString() + ' rows.</p>'
        : '';
      var objectRows = rows.length > 0 && rows[0] !== null && typeof rows[0] === 'object';
      var keys = objectRows ? Object.keys(rows[0]) : (rows.length ? ['Row'] : []);
      var table = '';
      if (keys.length) {
        table = '<table class="map"><thead><tr>' +
          keys.map(function (k) { return '<th>' + esc(k) + '</th>'; }).join('') +
          '</tr></thead><tbody>' +
          rows.map(function (row) {
            return '<tr>' + keys.map(function (k) {
              var v = (row !== null && typeof row === 'object') ? row[k] : row;
              return '<td>' + esc(typeof v === 'object' ? JSON.stringify(v) : String(v == null ? '' : v)) + '</td>';
            }).join('') + '</tr>';
          }).join('') + '</tbody></table>';
      }
      return '<div class="seg" data-open="false">' +
        '<div class="seg__head"><span class="seg__chev">' + icon('chevron') + '</span><span class="seg__name">' + esc(seg.name || ('Group ' + (i + 1))) + '</span><span class="seg__count">' + count.toLocaleString() + ' rows</span></div>' +
        '<div class="seg__reason">' + esc(seg.reason || '') + '</div>' +
        '<div class="seg__rows">' + table + previewNote + '</div>' +
        '</div>';
    }).join('');
  }

  function loadKnowledge() {
    $('#knowledgeList').innerHTML = skeletonCards(3);
    return api('/api/knowledge').then(function (d) { renderKnowledge(d.docs || []); }).catch(function (e) { toast(e.message, 'error'); });
  }

  function renderKnowledge(docs) {
    var el = $('#knowledgeList');
    el.innerHTML = '';
    if (!docs.length) {
      el.innerHTML = '<div class="empty"><div class="empty__icon">' + icon('book') + '</div><h2 class="empty__title">No documents yet</h2><p class="empty__text">Add notes the AI can read before it writes for you.</p><button class="btn btn--accent" id="emptyKnowledgeCta">Add document</button></div>';
      $('#emptyKnowledgeCta').addEventListener('click', function () { $('#newKnowledgeForm').reset(); openModal('newKnowledge'); });
      return;
    }
    docs.forEach(function (d) {
      var box = document.createElement('div');
      box.className = 'conn';
      box.innerHTML =
        '<div class="conn__main">' +
          '<div class="conn__head"><span class="conn__name">' + esc(d.name) + '</span></div>' +
          '<div class="conn__meta"><span>' + d.size + ' chars</span></div>' +
          (d.snippet ? '<p class="snippet">' + esc(d.snippet) + '</p>' : '') +
        '</div>' +
        '<div class="conn__actions"><button class="btn btn--danger btn--sm" data-action="deleteKnowledge" data-id="' + esc(d.id) + '">Delete</button></div>';
      el.appendChild(box);
    });
  }

  function readFileText(file, textarea) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () { textarea.value = String(reader.result || ''); };
    reader.readAsText(file);
  }

  function wireDropzone(dropId, inputId, fileNameId, textareaSel) {
    var drop = $('#' + dropId);
    var input = $('#' + inputId);
    var nameEl = $('#' + fileNameId);
    if (!drop || !input) return;
    input.addEventListener('change', function () {
      readFileText(input.files && input.files[0], $(textareaSel));
      if (nameEl) nameEl.textContent = (input.files && input.files[0]) ? input.files[0].name : '';
    });
    drop.addEventListener('click', function () { input.click(); });
    drop.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-drag'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('is-drag'); });
    });
    drop.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      readFileText(f, $(textareaSel));
      if (nameEl) nameEl.textContent = f.name;
    });
  }

  function formatBytes(bytes) {
    var n = Number(bytes) || 0;
    if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(1).replace('.0', '') + ' GB';
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1).replace('.0', '') + ' MB';
    if (n >= 1024) return Math.round(n / 1024) + ' KB';
    return n + ' B';
  }

  function listUploadLimitBytes() {
    return Math.max(1, Number(listUploadConfig.maxUploadMb) || 100) * 1024 * 1024;
  }

  function setListUploadProgress(text) {
    var hint = $('#listUploadHint');
    if (hint) hint.textContent = text;
  }

  function updateListUploadHint() {
    var hint = $('#listUploadHint');
    if (!hint || listUploading) return;
    var maxMb = Math.max(1, Number(listUploadConfig.maxUploadMb) || 100);
    var maxRows = Math.max(1, Number(listUploadConfig.maxRows) || 100000);
    var chunkMb = Math.max(1, Number(listUploadConfig.chunkMb) || 4);
    if (listSelectedFile) {
      if (listSelectedFile.size > listUploadLimitBytes()) {
        hint.textContent = 'This file is ' + formatBytes(listSelectedFile.size) +
          '. The upload limit is ' + maxMb + ' MB.';
      } else {
        hint.textContent = listSelectedFile.name + ' · ' + formatBytes(listSelectedFile.size) +
          '. Uploads in ' + chunkMb + ' MB chunks.';
      }
      return;
    }
    hint.textContent = 'Files up to ' + maxMb + ' MB and ' + maxRows.toLocaleString() +
      ' rows. Large files upload automatically in ' + chunkMb + ' MB chunks.';
  }

  function setListSelectedFile(file) {
    listSelectedFile = file || null;
    var nameEl = $('#listFileName');
    var input = $('#listFile');
    var textarea = $('#newListForm [name="content"]');
    if (nameEl) {
      nameEl.textContent = listSelectedFile
        ? listSelectedFile.name + ' · ' + formatBytes(listSelectedFile.size)
        : '';
    }
    if (listSelectedFile && textarea) textarea.value = '';
    if (!listSelectedFile && input) input.value = '';
    updateListUploadHint();
  }

  function wireListDropzone() {
    var drop = $('#listDrop');
    var input = $('#listFile');
    var textarea = $('#newListForm [name="content"]');
    if (!drop || !input) return;
    input.addEventListener('change', function () {
      setListSelectedFile(input.files && input.files[0]);
    });
    if (textarea) {
      textarea.addEventListener('input', function () {
        if (textarea.value && listSelectedFile) setListSelectedFile(null);
      });
    }
    drop.addEventListener('click', function () { input.click(); });
    drop.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-drag'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('is-drag'); });
    });
    drop.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      input.value = '';
      setListSelectedFile(f);
    });
  }


  function readBlobArrayBuffer(blob) {
    if (blob.arrayBuffer) return blob.arrayBuffer();
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(reader.error || new Error('Could not read the file.')); };
      reader.readAsArrayBuffer(blob);
    });
  }

  /**
   * Send a File/Blob as small text chunks. The streaming decoder keeps a multi-byte UTF-8
   * character intact when it straddles two byte slices.
   */
  function uploadListBlob(blob, fileName, name, criteria) {
    var maxBytes = listUploadLimitBytes();
    if (!blob || !blob.size) return Promise.reject(new Error('List data is required'));
    if (blob.size > maxBytes) {
      return Promise.reject(new Error(
        'This list is ' + formatBytes(blob.size) + '. The upload limit is ' +
        (Number(listUploadConfig.maxUploadMb) || 100) + ' MB.'
      ));
    }
    if (typeof TextDecoder === 'undefined') {
      return Promise.reject(new Error('This browser cannot read the file in chunks. Try a current browser.'));
    }

    var chunkBytes = Math.max(1, Number(listUploadConfig.chunkMb) || 4) * 1024 * 1024;
    var totalChunks = Math.max(1, Math.ceil(blob.size / chunkBytes));
    var uploadId = null;
    var completed = false;
    // Preserve a leading BOM so the assembled byte count matches the File.size we declared.
    var decoder = new TextDecoder('utf-8', { ignoreBOM: true });
    listUploading = true;

    setListUploadProgress('Starting upload…');
    return api('/api/list-uploads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name || undefined,
        criteria: criteria || undefined,
        fileName: fileName || undefined,
        totalBytes: blob.size,
        totalChunks: totalChunks
      })
    }).then(function (start) {
      uploadId = start.uploadId;
      var index = 0;

      function sendChunk(chunkIndex, text, attempt) {
        return api('/api/list-uploads/' + encodeURIComponent(uploadId) + '/chunks/' + chunkIndex, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ data: text })
        }).catch(function (err) {
          // Chunk PUTs are idempotent; retry a transient failure before abandoning the upload.
          if (attempt >= 2) throw err;
          return new Promise(function (resolve) {
            setTimeout(resolve, 750 * (attempt + 1));
          }).then(function () {
            return sendChunk(chunkIndex, text, attempt + 1);
          });
        });
      }

      function sendNext() {
        if (index >= totalChunks) {
          setListUploadProgress('Finishing list…');
          return api('/api/list-uploads/' + encodeURIComponent(uploadId) + '/complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}'
          }).then(function (result) {
            completed = true;
            return result;
          });
        }

        var startByte = index * chunkBytes;
        var endByte = Math.min(startByte + chunkBytes, blob.size);
        var isLast = index === totalChunks - 1;
        setListUploadProgress('Uploading chunk ' + (index + 1) + ' of ' + totalChunks + '…');

        return readBlobArrayBuffer(blob.slice(startByte, endByte)).then(function (buffer) {
          // Decode as a stream unless this is the final chunk, which also flushes the decoder.
          var text = decoder.decode(new Uint8Array(buffer), { stream: !isLast });
          return sendChunk(index, text, 0);
        }).then(function () {
          index += 1;
          return sendNext();
        });
      }

      return sendNext();
    }).catch(function (err) {
      if (uploadId && !completed) {
        api('/api/list-uploads/' + encodeURIComponent(uploadId), { method: 'DELETE' })
          .catch(function () {});
      }
      throw err;
    }).finally(function () {
      listUploading = false;
      updateListUploadHint();
    });
  }

  function handleListCreated(r) {
    closeModal('newList');
    setListSelectedFile(null);
    var rows = r && r.list && r.list.rowCount;
    toast(typeof rows === 'number' ? rows.toLocaleString() + ' contacts added' : 'List created', 'success');
    loadLists();
  }

  wireListDropzone();
  wireDropzone('knowledgeDrop', 'knowledgeFile', 'knowledgeFileName', '#newKnowledgeForm [name="content"]');

  $('#newListBtn').addEventListener('click', function () {
    $('#newListForm').reset();
    setListSelectedFile(null);
    openModal('newList');
  });
  $('#newKnowledgeBtn').addEventListener('click', function () { $('#newKnowledgeForm').reset(); openModal('newKnowledge'); });

  $('#newListSave').addEventListener('click', function () {
    var btn = this;
    var fd = new FormData($('#newListForm'));
    var name = String(fd.get('name') || '').trim();
    var criteria = String(fd.get('criteria') || '');
    var content = String(fd.get('content') || '');
    var file = listSelectedFile;
    var pastedBlob = (!file && content) ? new Blob([content], { type: 'text/plain' }) : null;

    if (!file && !content.trim()) {
      toast('List data is required', 'error');
      return;
    }

    var request;
    if (file) {
      request = uploadListBlob(file, file.name, name, criteria);
    } else if (pastedBlob && pastedBlob.size > 8 * 1024 * 1024) {
      // A large pasted list gets the same chunked path instead of one giant JSON body.
      request = uploadListBlob(pastedBlob, '', name, criteria);
    } else {
      request = api('/api/lists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name || undefined,
          criteria: criteria || undefined,
          content: content
        })
      });
    }

    withBusy(btn, request)
      .then(handleListCreated)
      .catch(function (e) {
        updateListUploadHint();
        toast(e.message, 'error');
      });
  });

  $('#newKnowledgeSave').addEventListener('click', function () {
    var fd = new FormData($('#newKnowledgeForm'));
    var body = { name: fd.get('name') || undefined, content: fd.get('content') };
    if (!body.content) { toast('Content is required', 'error'); return; }
    api('/api/knowledge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function () { closeModal('newKnowledge'); toast('Document added', 'success'); loadKnowledge(); })
      .catch(function (e) { toast(e.message, 'error'); });
  });

  $('#listsList').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var id = btn.dataset.id;
    if (btn.dataset.action === 'segment') segmentList(id);
    else if (btn.dataset.action === 'cancelSegment') cancelListSort(id);
    else if (btn.dataset.action === 'verifyList') openVerifyList(id);
    else if (btn.dataset.action === 'cancelVerify') cancelEmailVerification(id);
    else if (btn.dataset.action === 'sendInvite') goToInvite(id);
    else if (btn.dataset.action === 'viewResult') viewListResult(id);
    else if (btn.dataset.action === 'deleteList') {
      confirmDialog('Delete list?', 'This list and its groups will be removed. You can undo for a few seconds.', 'Delete').then(function (ok) {
        if (!ok) return;
        deleteWithUndo({
          key: 'list:' + id,
          url: '/api/lists/' + encodeURIComponent(id),
          label: 'List deleted',
          find: function () { return pendingDeleteCard('deleteList', id); },
          done: loadLists
        });
      });
    }
  });

  $('#knowledgeList').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'deleteKnowledge') {
      confirmDialog('Delete document?', 'This document will be removed from the knowledge base.', 'Delete').then(function (ok) {
        if (!ok) return;
        api('/api/knowledge/' + btn.dataset.id, { method: 'DELETE' }).then(function () { toast('Document deleted', 'success'); loadKnowledge(); }).catch(function (err) { toast(err.message, 'error'); });
      });
    }
  });

  $('#listResultBody').addEventListener('click', function (e) {
    var head = e.target.closest('.seg__head');
    if (!head) return;
    var seg = head.closest('.seg');
    if (seg) seg.dataset.open = seg.dataset.open === 'true' ? 'false' : 'true';
  });

