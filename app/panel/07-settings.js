  /* ---- Settings ---- */
  // The accent colour can be picked from a swatch or typed as a code; each keeps the other in step.
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t || !t.id) return;
    if (t.id === 'wsBrandAccentPick') {
      var text = document.getElementById('wsBrandAccent');
      if (text) text.value = t.value.toUpperCase();
    } else if (t.id === 'wsBrandAccent' && /^#[0-9a-f]{6}$/i.test(t.value.trim())) {
      var pick = document.getElementById('wsBrandAccentPick');
      if (pick) pick.value = t.value.trim();
    }
  });
  function loadInfo() {
    $('#settingsCards').innerHTML = '<div class="skeleton skel-card" style="height:180px"></div><div class="skeleton skel-card" style="height:180px"></div>';
    return api('/api/info').then(function (info) {
      var cards = workspaceBrandingCard() + workspacePlanCard();
      if (isAdmin()) cards += aiCard() + videoCard() + securityCard(info) + workspaceLifecycleCard();
      $('#settingsCards').innerHTML = cards;
      wireWorkspaceSettings();
      loadWorkspaceUsage();
      loadWorkspaceLifecycle();
      if (isAdmin()) {
        wireAi();
        loadAiSettings();
        wireVideo();
      }
    }).catch(function (err) { $('#settingsCards').innerHTML = '<div class="card"><p class="muted">' + esc(err.message) + '</p></div>'; });
  }

  function workspaceBrandingCard() {
    var workspace = authState.workspace;
    if (!workspace) {
      return '<div class="card" id="workspaceSettingsCard"><h3 class="card__title">Workspace &amp; branding</h3>' +
        '<p class="muted">Sign in to manage a client workspace.</p></div>';
    }
    var branding = workspace.branding || {};
    var canEdit = isAdmin();
    return '<div class="card" id="workspaceSettingsCard">' +
      '<h3 class="card__title">Workspace &amp; branding</h3>' +
      '<p class="muted">This name, logo and accent colour are shown to everyone in <strong>' + esc(workspace.name) + '</strong>.</p>' +
      '<div class="sender__grid">' +
        '<label class="field"><span class="field__label">Workspace name</span><input id="wsBrandName" value="' + esc(workspace.name) + '"' + (canEdit ? '' : ' disabled') + ' /></label>' +
        '<label class="field"><span class="field__label">Logo URL</span><input id="wsBrandLogo" placeholder="https://…" value="' + esc(branding.logoUrl || '') + '"' + (canEdit ? '' : ' disabled') + ' /></label>' +
        '<div class="field"><label class="field__label" for="wsBrandAccent">Accent colour</label>' +
          '<div class="color-field">' +
            '<input type="color" id="wsBrandAccentPick" aria-label="Pick the accent colour" value="' +
              esc(/^#[0-9a-f]{6}$/i.test(branding.accentColor || '') ? branding.accentColor : '#0D163D') + '"' + (canEdit ? '' : ' disabled') + ' />' +
            '<input id="wsBrandAccent" placeholder="#0D163D" maxlength="7" value="' + esc(branding.accentColor || '') + '"' + (canEdit ? '' : ' disabled') + ' />' +
          '</div></div>' +
        '<label class="field"><span class="field__label">Invite email from name</span><input id="wsBrandFromName" placeholder="Client name" value="' + esc(branding.fromName || '') + '"' + (canEdit ? '' : ' disabled') + ' /></label>' +
      '</div>' +
      (canEdit
        ? '<div class="conn__actions"><button class="btn btn--primary btn--sm" id="wsBrandSave">Save workspace</button></div>'
        : '<p class="muted">Only a workspace owner or admin can change branding.</p>') +
      '</div>';
  }

  function workspacePlanCard() {
    var workspace = authState.workspace;
    if (!workspace) return '';
    var plan = workspace.plan || {};
    var canBill = !!(authState.user && workspace.billingOwnerId === authState.user.id);
    var tiers = [
      ['trial', 'Trial'], ['starter', 'Starter'], ['growth', 'Growth'],
      ['agency', 'Agency'], ['custom', 'Custom']
    ];
    return '<div class="card"><h3 class="card__title">Plan &amp; usage</h3>' +
      '<p class="muted">Current plan: <strong>' + esc(plan.tier || 'trial') + '</strong>. Plan changes are manual in this version.</p>' +
      '<div id="wsUsage" class="muted">Loading usage…</div>' +
      (canBill
        ? '<div class="conn__actions"><label class="field" style="margin:0;min-width:180px"><span class="field__label">Plan</span><select id="wsPlanTier">' +
          tiers.map(function (tier) {
            return '<option value="' + tier[0] + '"' + (plan.tier === tier[0] ? ' selected' : '') + '>' + tier[1] + '</option>';
          }).join('') +
          '</select></label><button class="btn btn--outline btn--sm" id="wsPlanSave">Save plan</button></div>'
        : '<p class="muted">The agency billing owner controls this workspace’s plan.</p>') +
      (isOwner() ? '<div class="conn__actions"><button class="btn btn--danger btn--sm" id="wsArchive">Archive workspace</button></div>' : '') +
      '</div>';
  }
  function loadWorkspaceUsage() {
    var el = document.getElementById('wsUsage');
    var workspace = authState.workspace;
    if (!el || !workspace) return;
    api('/api/workspaces/' + encodeURIComponent(workspace.id) + '/usage')
      .then(function (d) {
        var limits = d.limits || {};
        var usage = d.usage || {};
        var counts = d.counts || {};
        el.innerHTML = '<div class="summary">' +
          '<div class="summary__item"><span class="summary__value">' + (usage.invitationsSent || 0).toLocaleString() + ' / ' + (limits.monthlyInvitations || 0).toLocaleString() + '</span><span class="summary__label">invitations this month</span></div>' +
          '<div class="summary__item"><span class="summary__value">' + (counts.connections || 0) + ' / ' + (limits.maxConnections || 0) + '</span><span class="summary__label">sending accounts</span></div>' +
          '<div class="summary__item"><span class="summary__value">' + (counts.members || 0) + ' / ' + (limits.maxMembers || 0) + '</span><span class="summary__label">team members</span></div>' +
          '<div class="summary__item"><span class="summary__value">' + (counts.activeCampaigns || 0) + ' / ' + (limits.maxActiveCampaigns || 0) + '</span><span class="summary__label">active campaigns</span></div>' +
          '</div>' +
          '<p class="muted" style="margin-top:10px">AI ' + (limits.aiEnabled ? 'included' : 'not included') +
          ' · Deliverability ' + (limits.deliverabilityEnabled ? 'included' : 'not included') +
          ' · Branding ' + (limits.customBranding ? 'included' : 'name only') + '</p>';
      })
      .catch(function (e) { el.textContent = e.message; });
  }

  function workspaceLifecycleCard() {
    var workspace = authState.workspace;
    if (!workspace) return '';
    return '<div class="card" id="workspaceLifecycleCard">' +
      '<h3 class="card__title">Data, audit &amp; archived workspaces</h3>' +
      '<p class="muted">Download a JSON copy of this workspace’s lists, campaigns, calls, documents and history. Credentials, OAuth tokens and invite links are never included.</p>' +
      '<div class="conn__actions"><button class="btn btn--outline btn--sm" id="wsExport">Export workspace data</button></div>' +
      '<p class="field__label" style="margin-top:18px">Recent workspace activity</p>' +
      '<div id="wsAudit" class="muted">Loading…</div>' +
      '<p class="field__label" style="margin-top:18px">Archived workspaces</p>' +
      '<div id="wsArchived" class="muted">Loading…</div>' +
      '</div>';
  }

  function loadWorkspaceLifecycle() {
    var workspace = authState.workspace;
    if (!workspace || !isAdmin()) return;

    var auditEl = document.getElementById('wsAudit');
    if (auditEl) {
      api('/api/workspaces/' + encodeURIComponent(workspace.id) + '/audit')
        .then(function (d) {
          var rows = (d.audit || []).slice(0, 12);
          auditEl.innerHTML = rows.length
            ? '<div class="audit-list">' + rows.map(function (row) {
                return '<div class="audit-row"><span class="audit-row__action">' + esc(String(row.action || '').replace(/_/g, ' ')) + '</span>' +
                  '<span class="audit-row__detail">' + esc(row.detail || '') + '</span>' +
                  '<span class="audit-row__when">' + esc(prettyDate(row.at)) + '</span></div>';
              }).join('') + '</div>'
            : '<span class="muted">No activity yet.</span>';
        })
        .catch(function (e) { auditEl.textContent = e.message; });
    }

    var archivedEl = document.getElementById('wsArchived');
    if (archivedEl) {
      api('/api/workspaces?includeArchived=1')
        .then(function (d) {
          var archived = (d.workspaces || []).filter(function (w) { return w.status === 'archived'; });
          archivedEl.innerHTML = archived.length
            ? archived.map(function (w) {
                var owner = w.role === 'owner';
                return '<div class="audit-row"><span class="audit-row__action">' + esc(w.name) + '</span>' +
                  '<span class="audit-row__detail">archived — data retained until purged</span>' +
                  '<span class="audit-row__when">' +
                    (owner ? '<button class="btn btn--ghost btn--sm" data-ws-restore="' + esc(w.id) + '">Restore</button>' +
                      '<button class="btn btn--danger btn--sm" data-ws-delete="' + esc(w.id) + '" data-ws-name="' + esc(w.name) + '">Delete</button>' : 'owner only') +
                  '</span></div>';
              }).join('')
            : '<span class="muted">No archived workspaces.</span>';
        })
        .catch(function (e) { archivedEl.textContent = e.message; });
    }

    var exportBtn = document.getElementById('wsExport');
    if (exportBtn) {
      exportBtn.addEventListener('click', function () {
        withBusy(exportBtn, api('/api/workspaces/' + encodeURIComponent(workspace.id) + '/export'))
          .then(function (data) {
            var blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            var url = URL.createObjectURL(blob);
            var link = document.createElement('a');
            link.href = url;
            link.download = (workspace.slug || 'workspace') + '-export-' + new Date().toISOString().slice(0, 10) + '.json';
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
            toast('Workspace export downloaded', 'success');
          })
          .catch(function (e) { toast(e.message, 'error'); });
      });
    }


    var card = document.getElementById('workspaceLifecycleCard');
    if (card) {
      card.addEventListener('click', function (e) {
        var restore = e.target.closest('[data-ws-restore]');
        if (restore) {
          withBusy(restore, api('/api/workspaces/' + encodeURIComponent(restore.dataset.wsRestore) + '/restore', { method: 'POST' }))
            .then(function () {
              toast('Workspace restored', 'success');
              window.location.reload();
            })
            .catch(function (err) { toast(err.message, 'error'); });
          return;
        }
        var del = e.target.closest('[data-ws-delete]');
        if (del) openWorkspaceDelete(del.dataset.wsDelete, del.dataset.wsName);
      });
    }
  }

  function openWorkspaceDelete(id, name) {
    pendingWorkspaceDelete = { id: id, name: name };
    var form = document.getElementById('workspaceDeleteForm');
    if (form) form.reset();
    var label = document.getElementById('workspaceDeleteNameLabel');
    if (label) label.textContent = name;
    var input = document.getElementById('workspaceDeleteName');
    if (input) input.placeholder = name;
    openModal('workspaceDelete');
  }

  function wireWorkspaceDelete() {
    var save = document.getElementById('workspaceDeleteConfirm');
    if (!save) return;
    save.addEventListener('click', function () {
      if (!pendingWorkspaceDelete) return;
      var typed = String(document.getElementById('workspaceDeleteName').value || '').trim();
      if (typed !== pendingWorkspaceDelete.name) {
        toast('Type the workspace name exactly to confirm', 'error');
        return;
      }
      withBusy(save, api('/api/workspaces/' + encodeURIComponent(pendingWorkspaceDelete.id), {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmName: typed })
      }))
        .then(function () {
          pendingWorkspaceDelete = null;
          toast('Workspace permanently deleted', 'success');
          window.location.reload();
        })
        .catch(function (e) { toast(e.message, 'error'); });
    });
  }

  function wireWorkspaceSettings() {

    var save = document.getElementById('wsBrandSave');
    if (save) {
      save.addEventListener('click', function () {
        var workspace = authState.workspace;
        if (!workspace) return;
        var body = {
          name: document.getElementById('wsBrandName').value.trim(),
          branding: {
            logoUrl: document.getElementById('wsBrandLogo').value.trim(),
            accentColor: document.getElementById('wsBrandAccent').value.trim(),
            fromName: document.getElementById('wsBrandFromName').value.trim()
          }
        };
        withBusy(save, api('/api/workspaces/' + encodeURIComponent(workspace.id), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }))
          .then(function (d) {
            authState.workspace = d.workspace;
            authState.workspaces = (authState.workspaces || []).map(function (w) {
              return w.id === d.workspace.id ? d.workspace : w;
            });
            renderWorkspaceChrome();
            toast('Workspace updated', 'success');
          })
          .catch(function (e) { toast(e.message, 'error'); });
      });
    }

    var planSave = document.getElementById('wsPlanSave');
    if (planSave) {
      planSave.addEventListener('click', function () {
        var workspace = authState.workspace;
        if (!workspace) return;
        withBusy(planSave, api('/api/workspaces/' + encodeURIComponent(workspace.id) + '/plan', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tier: document.getElementById('wsPlanTier').value })
        }))
          .then(function (d) {
            authState.workspace = d.workspace;
            authState.workspaces = (authState.workspaces || []).map(function (w) {
              return w.id === d.workspace.id ? d.workspace : w;
            });
            renderWorkspaceChrome();
            loadInfo();
            toast('Plan updated', 'success');
          })
          .catch(function (e) { toast(e.message, 'error'); });
      });
    }

    var archive = document.getElementById('wsArchive');
    if (archive) {
      archive.addEventListener('click', function () {
        var workspace = authState.workspace;
        if (!workspace) return;
        confirmDialog(
          'Archive this workspace?',
          'Its data stays stored, but nobody can enter it until it is restored. This is intended for clients you have finished working with.',
          'Archive'
        ).then(function (ok) {
          if (!ok) return;
          withBusy(archive, api('/api/workspaces/' + encodeURIComponent(workspace.id) + '/archive', { method: 'POST' }))
            .then(function () {
              toast('Workspace archived', 'success');
              window.location.reload();
            })
            .catch(function (e) { toast(e.message, 'error'); });
        });
      });
    }
  }

  function securityCard(info) {
    var ok = !!info.encryptionAtRest;
    var msg = ok
      ? 'Stored credentials are encrypted at rest (AES-256-GCM).'
      : 'CREDENTIALS_ENCRYPTION_KEY is not set — stored tokens are not encrypted.';
    return '<div class="card"><h3 class="card__title">Security</h3>' +
      '<p class="muted"><span class="dot ' + (ok ? 'dot--success' : 'dot--danger') + '"></span>' + esc(msg) + '</p>' +
      '<p class="muted">Google’s change notifications are checked against a secret token for each Google account.</p></div>';
  }

