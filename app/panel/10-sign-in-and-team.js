  /* ---- Auth & Team ---- */
  var authState = { enabled: false, authenticated: false, user: null };
  var pendingWorkspaceDelete = null;
  var authMode = 'login';
  var inviteToken = null;
  var signupToken = null;
  var signupInfo = null;
  var resetToken = null;
  var teamData = null;
  var resetUserPasswordId = null;

  function isAdmin() {
    var role = currentRole();
    return role === 'owner' || role === 'admin';
  }

  function currentRole() {
    if (!authState.enabled) return 'owner';
    return authState.role || (authState.user && authState.user.role) || 'member';
  }

  /**
   * Platform staff (PLATFORM_STAFF_EMAILS on the server) run the hosted service and see workspaces
   * and Settings. Everyone else is a client. With auth off, or an older server, everyone is staff.
   */
  function isStaff() {
    if (!authState.enabled) return true;
    return authState.platformStaff !== false;
  }

  function isViewer() {
    return authState.enabled && currentRole() === 'viewer';
  }

  var ROLE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer (view only)' };
  function roleLabel(role) {
    return ROLE_LABELS[role] || role;
  }

  // Viewers are client stakeholders: they see results, not the set-up screens they cannot change.
  var VIEWER_HIDDEN_VIEWS = { invites: true, connections: true, lists: true, knowledge: true, settings: true };
  function homeView() {
    return isViewer() ? 'stats' : 'campaigns';
  }

  /**
   * A `?view=stats` link (the weekly results email uses one) opens that page once, then the
   * parameter is dropped so a reload goes back to the normal home page. showView still applies
   * the role rules, so a link cannot open a page the person may not see.
   */
  function linkedView() {
    var params;
    try { params = new URLSearchParams(window.location.search); } catch (e) { return ''; }
    var view = params.get('view') || '';
    if (!view || !/^[a-z-]+$/.test(view) || !document.getElementById('view-' + view)) return '';
    params.delete('view');
    var rest = params.toString();
    try {
      history.replaceState(null, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
    } catch (e) { /* ignore */ }
    return view;
  }

  function isOwner() {
    return currentRole() === 'owner';
  }

  function initials(name) {
    var parts = String(name || '?').trim().split(/\s+/);
    var a = (parts[0] || '?')[0] || '?';
    var b = parts.length > 1 ? (parts[parts.length - 1][0] || '') : '';
    return (a + b).toUpperCase();
  }

  function bootstrapAuth() {
    var params = new URLSearchParams(window.location.search);
    var pathname = window.location.pathname.replace(/\/+$/, '');
    var isResetPath = pathname === '/reset-password';
    var isForgotPath = pathname === '/forgot-password';
    var isSignupPath = pathname === '/signup';
    resetToken = isResetPath ? params.get('token') : null;
    signupToken = isSignupPath ? params.get('token') : null;
    inviteToken = isResetPath || isForgotPath || isSignupPath ? null : params.get('token');
    return api('/api/auth/me')
      .then(function (d) {
        authState = d;
        if (isResetPath) {
          showAuthGate('reset');
          if (!resetToken) {
            var err = document.getElementById('authError');
            err.textContent = 'This reset link is incomplete. Request a new one.';
            err.hidden = false;
          }
          return;
        }
        if (isForgotPath) {
          showAuthGate('forgot');
          return;
        }
        if (isSignupPath) {
          if (!signupToken) {
            showAuthGate('signup');
            return;
          }
          return loadSignupInfo(signupToken)
            .then(function () { showAuthGate('signup'); })
            .catch(function (e) {
              showAuthGate('signup');
              var err = document.getElementById('authError');
              err.textContent = e.message || 'This signup link is invalid or has expired.';
              err.hidden = false;
            });
        }
        if (d.needsSetup) return showAuthGate('setup');
        if (inviteToken) {
          return loadInviteBranding(inviteToken).then(function () { showAuthGate('invite'); });
        }
        if (d.enabled && !d.authenticated) return showAuthGate('login');
        startPanel();
      })
      .catch(function () {
        // /api/auth/me unreachable → assume auth is off and open the panel.
        startPanel();
      });
  }

  function startPanel() {
    document.getElementById('authGate').hidden = true;
    var wrap = document.getElementById('accountWrap');
    wrap.hidden = !authState.user;
    if (authState.user) {
      document.getElementById('accountName').textContent = (authState.user.name || authState.user.email) + ' · ' + roleLabel(currentRole());
      document.getElementById('accountBtn').textContent = initials(authState.user.name || authState.user.email);
    }
    renderWorkspaceChrome();
    document.body.dataset.role = currentRole();
    var privileged = isAdmin() || !authState.enabled;
    $$('.rail__link[data-role="admin"]').forEach(function (b) { b.hidden = !privileged; });
    $$('[data-admin]').forEach(function (b) { b.hidden = !privileged; });
    var viewer = isViewer();
    $$('[data-viewer-hidden]').forEach(function (el) { el.hidden = viewer; });
    // Clients never see platform settings or workspace management.
    var staff = isStaff();
    $$('[data-staff-only]').forEach(function (el) { if (!staff) el.hidden = true; });
    var group = document.getElementById('railWorkspaceGroup');
    if (group) {
      group.textContent = staff ? 'Workspace' : 'Your team';
      // A client member has no Team or Settings link, so the heading would label nothing.
      if (!staff && !privileged) group.hidden = true;
    }
    document.getElementById('viewOnlyBadge').hidden = !viewer;
    var connectionSub = document.querySelector('#view-connections .page-head__sub');
    if (connectionSub && !privileged && authState.enabled) {
      connectionSub.textContent = 'An admin links Google accounts. Ask them to link one for you.';
    }
    var deliverabilityLink = document.querySelector('.rail__link[data-view="deliverability"]');
    if (deliverabilityLink && authState.workspace && authState.workspace.plan
        && authState.workspace.plan.limits && !authState.workspace.plan.limits.deliverabilityEnabled) {
      deliverabilityLink.hidden = true;
    }
    // /?demo=1 shows the sample business (for sales demos) until "Leave sample data" is pressed.
    try {
      if (new URLSearchParams(window.location.search).has('demo')) enterDemo({ boot: true });
    } catch (e) { /* old browser: no demo link */ }
    loadCatalog();
    load();
    showView(linkedView() || homeView());
    // /?walkthrough=1 (e.g. in an onboarding email) opens the narrated walkthrough, paused on the
    // first line: browsers only allow sound after the viewer presses something, so they press Play.
    try {
      var walkParams = new URLSearchParams(window.location.search);
      if (walkParams.has('walkthrough')) {
        walkParams.delete('walkthrough');
        var rest = walkParams.toString();
        history.replaceState(null, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
        setTimeout(function () { startWalkthrough({ paused: true }); }, 400);
        authState.showWelcome = false; // already watching: don't ask as well
      }
    } catch (e) { /* old browser: no deep link */ }
    if (authState.enabled && authState.authenticated && !authState.workspace) openWorkspaceCreate();
    else if (authState.showWelcome) setTimeout(offerWelcome, 700);
  }

  function workspaceInitials(name) {
    var parts = String(name || 'W').trim().split(/\s+/);
    return ((parts[0] || 'W')[0] || 'W').toUpperCase();
  }

  function applyWorkspaceBranding(workspace) {
    var branding = (workspace && workspace.branding) || {};
    // The navy top bar needs the white wordmark; the white sign-in card uses the colour one.
    var alt = workspace ? workspace.name : 'Vibesuite Connect';
    var image = document.querySelector('.brand__logo');
    if (image) {
      image.src = branding.logoUrl || '/static/logo-light.png';
      image.alt = alt;
    }
    var authLogo = document.querySelector('.auth-logo');
    if (authLogo) {
      authLogo.src = branding.logoUrl || '/static/logo.png';
      authLogo.alt = alt;
    }
    document.title = workspace ? workspace.name + ' — Vibesuite Connect' : 'Vibesuite Connect';
    var accent = String(branding.accentColor || '');
    if (/^#[0-9a-f]{6}$/i.test(accent)) {
      document.documentElement.style.setProperty('--royal', accent);
    } else {
      document.documentElement.style.removeProperty('--royal');
    }
  }

  function loadInviteBranding(token) {
    return api('/api/auth/invite-info?token=' + encodeURIComponent(token))
      .then(function (d) {
        if (d.workspace) applyWorkspaceBranding({ name: d.workspace.name, branding: d.workspace.branding });
      })
      .catch(function () { /* branding is optional */ });
  }

  /**
   * Read-only validation of a signup link. This call never consumes the token, so link scanners and
   * refreshes cannot burn the invitation before the person submits the form.
   */
  function loadSignupInfo(token) {
    return api('/api/auth/signup-info?token=' + encodeURIComponent(token))
      .then(function (d) {
        signupInfo = d;
        if (d.workspace) applyWorkspaceBranding({ name: d.workspace.name, branding: d.workspace.branding });
        return d;
      })
      .catch(function (e) {
        signupInfo = null;
        throw e;
      });
  }

  function renderWorkspaceChrome() {
    var wrap = document.getElementById('workspaceWrap');
    if (!wrap) return;
    var workspace = authState.workspace;
    var enabled = !!(authState.enabled && authState.user && workspace);
    wrap.hidden = !enabled || !isStaff();
    if (!enabled) {
      applyWorkspaceBranding(null);
      return;
    }

    document.getElementById('workspaceName').textContent = workspace.name;
    var mark = document.getElementById('workspaceMark');
    if (workspace.branding && workspace.branding.logoUrl) {
      mark.innerHTML = '<img src="' + esc(workspace.branding.logoUrl) + '" alt="" />';
    } else {
      mark.textContent = workspaceInitials(workspace.name);
    }
    applyWorkspaceBranding(workspace);

    var menu = document.getElementById('workspaceMenu');
    var list = (authState.workspaces || []).slice().sort(function (a, b) { return a.name.localeCompare(b.name); });
    menu.innerHTML =
      '<div class="menu__head">Your workspaces</div>' +
      list.map(function (w) {
        var active = workspace.id === w.id;
        return '<button class="menu__item" role="menuitem" data-workspace-id="' + esc(w.id) + '">' +
          '<span class="workspace-btn__mark" style="width:22px;height:22px;font-size:0.68rem">' +
          (w.branding && w.branding.logoUrl
            ? '<img src="' + esc(w.branding.logoUrl) + '" alt="" />'
            : esc(workspaceInitials(w.name))) +
          '</span><span>' + esc(w.name) + '</span>' +
          '<span class="workspace-role">' + esc(w.role) + '</span>' +
          (active ? '<span class="chip chip--success">current</span>' : '') +
          '</button>';
      }).join('') +
      '<button class="menu__item" role="menuitem" data-workspace-create>+ New workspace</button>' +
      (isAdmin() ? '<button class="menu__item" role="menuitem" data-workspace-settings>Workspace settings</button>' : '');
  }

  function openWorkspaceCreate() {
    var form = document.getElementById('workspaceCreateForm');
    if (form) form.reset();
    document.getElementById('workspaceCreateSave').disabled = false;
    $$('#workspaceCreate [data-close="workspaceCreate"]').forEach(function (button) {
      button.hidden = !authState.workspace;
    });
    loadWorkspaceArchivedGate();
    openModal('workspaceCreate');
  }

  function loadWorkspaceArchivedGate() {
    var gate = document.getElementById('workspaceArchivedGate');
    if (!gate) return;
    if (authState.workspace) {
      gate.hidden = true;
      return;
    }
    gate.hidden = false;
    var list = document.getElementById('workspaceArchivedList');
    list.innerHTML = '<span class="muted">Loading…</span>';
    api('/api/workspaces?includeArchived=1')
      .then(function (d) {
        var archived = (d.workspaces || []).filter(function (w) { return w.status === 'archived'; });
        list.innerHTML = archived.length
          ? archived.map(function (w) {
              return '<div class="audit-row"><span class="audit-row__action">' + esc(w.name) + '</span>' +
                '<span class="audit-row__detail">archived — restore it to enter again</span>' +
                '<span class="audit-row__when">' +
                  (w.role === 'owner'
                    ? '<button class="btn btn--ghost btn--sm" data-ws-restore="' + esc(w.id) + '">Restore</button>' +
                      '<button class="btn btn--danger btn--sm" data-ws-delete="' + esc(w.id) + '" data-ws-name="' + esc(w.name) + '">Delete</button>'
                    : 'owner only') +
                '</span></div>';
            }).join('')
          : '<span class="muted">No archived workspaces.</span>';
      })
      .catch(function (e) { list.innerHTML = '<span class="muted">' + esc(e.message) + '</span>'; });

    if (!gate.dataset.wired) {
      gate.dataset.wired = '1';
      gate.addEventListener('click', function (e) {
        var restore = e.target.closest('[data-ws-restore]');
        if (restore) {
          withBusy(restore, api('/api/workspaces/' + encodeURIComponent(restore.dataset.wsRestore) + '/restore', { method: 'POST' }))
            .then(function () { window.location.reload(); })
            .catch(function (err) { toast(err.message, 'error'); });
          return;
        }
        var del = e.target.closest('[data-ws-delete]');
        if (del) openWorkspaceDelete(del.dataset.wsDelete, del.dataset.wsName);
      });
    }
  }

  function createWorkspaceFromForm() {
    var form = document.getElementById('workspaceCreateForm');
    var fd = new FormData(form);
    var name = String(fd.get('name') || '').trim();
    if (!name) { toast('Give the workspace a name', 'error'); return; }
    var body = {
      name: name,
      branding: {
        logoUrl: String(fd.get('logoUrl') || '').trim() || undefined,
        accentColor: String(fd.get('accentColor') || '').trim() || undefined
      }
    };
    withBusy(document.getElementById('workspaceCreateSave'), api('/api/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }))
      .then(function () {
        toast('Workspace created — switching to it', 'success');
        window.location.reload();
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function switchWorkspace(id) {
    if (!id || (authState.workspace && authState.workspace.id === id)) {
      closeAllMenus();
      return;
    }
    api('/api/workspaces/' + encodeURIComponent(id) + '/switch', { method: 'POST' })
      .then(function () { window.location.reload(); })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function showAuthGate(mode) {
    authMode = mode;
    document.getElementById('authGate').hidden = false;
    document.getElementById('authError').hidden = true;
    var message = document.getElementById('authMessage');
    if (message) {
      message.hidden = true;
      message.textContent = '';
    }
    var form = document.getElementById('authForm');
    form.reset();
    form.hidden = false;

    var reset = mode === 'reset';
    var forgot = mode === 'forgot';
    var signup = mode === 'signup';
    var needsName = mode === 'setup' || mode === 'invite' || signup;
    var needsEmail = mode !== 'invite' && !reset;
    var needsPassword = !forgot;
    var needsConfirm = mode === 'setup' || mode === 'invite' || reset || signup;

    document.getElementById('authNameWrap').hidden = !needsName;
    document.getElementById('authEmailWrap').hidden = !needsEmail;
    document.getElementById('authPasswordWrap').hidden = !needsPassword;
    document.getElementById('authConfirmWrap').hidden = !needsConfirm;
    document.getElementById('authForgotLink').hidden = mode !== 'login';
    document.getElementById('authBackLink').hidden = mode !== 'forgot' && mode !== 'reset' && !signup;

    var emailInput = form.querySelector('[name="email"]');
    var nameInput = form.querySelector('[name="name"]');
    var confirmInput = form.querySelector('[name="confirmPassword"]');
    emailInput.readOnly = signup;
    if (signup) {
      emailInput.value = signupInfo ? signupInfo.email : '';
      emailInput.setAttribute('aria-readonly', 'true');
      if (nameInput) nameInput.value = (signupInfo && signupInfo.name) || '';
    } else {
      emailInput.removeAttribute('aria-readonly');
    }

    var emailHint = document.getElementById('authEmailHint');
    emailHint.hidden = !signup;
    emailHint.textContent = signup ? 'This address is fixed by your signup link.' : '';

    var passwordHint = document.getElementById('authPasswordHint');
    passwordHint.hidden = !signup;
    passwordHint.textContent = signup
      ? 'At least 12 characters. It cannot be your name or email.'
      : '';

    var toggle = document.getElementById('authTogglePassword');
    toggle.hidden = !signup;
    toggle.textContent = 'Show passwords';

    var titles = {
      login: 'Sign in',
      setup: 'Create your owner account',
      invite: 'Accept your invite',
      signup: 'Create your account',
      forgot: 'Reset your password',
      reset: 'Set a new password'
    };
    var signupExpiry = signupInfo && signupInfo.expiresAt
      ? fullDate(signupInfo.expiresAt)
      : '';
    var subs = {
      login: 'Welcome back.',
      setup: 'First-run setup — this disappears once an account exists.',
      invite: 'Set a password to join the team.',
      signup: signupInfo && signupInfo.workspace
        ? 'Set a password to finish creating your ' + signupInfo.workspace.name +
          ' account. This link works once' + (signupExpiry ? ' and expires ' + signupExpiry : '') + '.'
        : 'This signup link is invalid or has expired.',
      forgot: 'Enter your account email and we will send a reset link if email delivery is configured.',
      reset: 'Choose a new password. This link works once.'
    };
    document.getElementById('authTitle').textContent = titles[mode];
    document.getElementById('authSub').textContent = subs[mode];
    document.getElementById('authSubmit').textContent =
      mode === 'login' ? 'Sign in' :
      mode === 'setup' ? 'Create account' :
      mode === 'invite' ? 'Join team' :
      mode === 'signup' ? 'Create account' :
      mode === 'forgot' ? 'Send reset link' : 'Set new password';

    var password = form.querySelector('[name="password"]');
    password.setAttribute('autocomplete', mode === 'login' ? 'current-password' : 'new-password');
    password.setAttribute('placeholder', mode === 'login' ? '' : 'At least 12 characters');
    password.type = 'password';
    if (confirmInput) confirmInput.type = 'password';

    var invalidSignup = signup && !signupInfo;
    if (invalidSignup) {
      form.hidden = true;
      document.getElementById('authSubmit').hidden = true;
      toggle.hidden = true;
      var err = document.getElementById('authError');
      err.textContent = signupToken
        ? 'This signup link is invalid or has expired.'
        : 'This signup link is incomplete. Ask for a new one.';
      err.hidden = false;
    } else {
      document.getElementById('authSubmit').hidden = false;
    }
  }

  function submitAuth() {
    var fd = new FormData(document.getElementById('authForm'));
    var errEl = document.getElementById('authError');
    var messageEl = document.getElementById('authMessage');
    errEl.hidden = true;
    if (messageEl) {
      messageEl.hidden = true;
      messageEl.textContent = '';
    }

    var email = String(fd.get('email') || '').trim();
    var name = String(fd.get('name') || '').trim();
    var password = String(fd.get('password') || '');
    var confirmPassword = String(fd.get('confirmPassword') || '');

    if (authMode === 'forgot') {
      if (!email) {
        errEl.textContent = 'Enter your account email.';
        errEl.hidden = false;
        return;
      }
      withBusy(document.getElementById('authSubmit'), api('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email })
      }))
        .then(function () {
          if (messageEl) {
            messageEl.textContent = 'If an account exists and email delivery is configured, a reset link has been sent. If nothing arrives, ask an owner/admin to generate one from Team.';
            messageEl.hidden = false;
          }
        })
        .catch(function (e) {
          errEl.textContent = e.message;
          errEl.hidden = false;
        });
      return;
    }

    if (authMode === 'reset') {
      if (!resetToken) {
        errEl.textContent = 'This reset link is incomplete. Request a new one.';
        errEl.hidden = false;
        return;
      }
      if (password.length < 12) {
        errEl.textContent = 'Password must be at least 12 characters.';
        errEl.hidden = false;
        return;
      }
      if (password !== confirmPassword) {
        errEl.textContent = 'The two passwords do not match.';
        errEl.hidden = false;
        return;
      }
      withBusy(document.getElementById('authSubmit'), api('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetToken, newPassword: password })
      }))
        .then(function () {
          history.replaceState(null, '', '/');
          resetToken = null;
          toast('Password updated — please sign in', 'success');
          showAuthGate('login');
        })
        .catch(function (e) {
          errEl.textContent = e.message;
          errEl.hidden = false;
        });
      return;
    }

    if (authMode === 'signup') {
      if (!signupToken || !signupInfo) {
        errEl.textContent = 'This signup link is invalid or has expired.';
        errEl.hidden = false;
        return;
      }
      if (!name) {
        errEl.textContent = 'Enter your name.';
        errEl.hidden = false;
        return;
      }
      if (password.length < 12) {
        errEl.textContent = 'Password must be at least 12 characters.';
        errEl.hidden = false;
        return;
      }
      if (password !== confirmPassword) {
        errEl.textContent = 'The two passwords do not match.';
        errEl.hidden = false;
        return;
      }
      withBusy(document.getElementById('authSubmit'), api('/api/auth/accept-signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: signupToken,
          name: name,
          password: password,
          confirmPassword: confirmPassword
        })
      }))
        .then(function (r) {
          authState = {
            enabled: !!authState.enabled,
            authenticated: true,
            user: r.user,
            role: r.role,
            workspace: r.workspace || null,
            workspaces: r.workspaces || [],
            platformStaff: !!r.platformStaff,
            showWelcome: !!r.showWelcome,
            needsSetup: false
          };
          history.replaceState(null, '', '/');
          signupToken = null;
          signupInfo = null;
          toast('Welcome, ' + (r.user.name || r.user.email), 'success');
          startPanel();
        })
        .catch(function (e) {
          errEl.textContent = e.message;
          errEl.hidden = false;
        });
      return;
    }

    if ((authMode === 'setup' || authMode === 'invite') && password !== confirmPassword) {
      errEl.textContent = 'The two passwords do not match.';
      errEl.hidden = false;
      return;
    }
    if ((authMode === 'setup' || authMode === 'invite') && password.length < 12) {
      errEl.textContent = 'Password must be at least 12 characters.';
      errEl.hidden = false;
      return;
    }

    var path = authMode === 'login'
      ? '/api/auth/login'
      : authMode === 'setup'
        ? '/api/auth/setup'
        : '/api/auth/accept-invite';
    var body = authMode === 'login'
      ? { email: email, password: password }
      : authMode === 'setup'
        ? { email: email, name: name, password: password }
        : { token: inviteToken, name: name, password: password };

    withBusy(document.getElementById('authSubmit'), api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
      .then(function (r) {
        authState = {
          enabled: true,
          authenticated: true,
          user: r.user,
          role: r.role,
          workspace: r.workspace || null,
          workspaces: r.workspaces || [],
          platformStaff: !!r.platformStaff,
          showWelcome: !!r.showWelcome,
          needsSetup: false
        };
        if (inviteToken) {
          history.replaceState(null, '', '/');
          inviteToken = null;
        }
        toast('Welcome, ' + (r.user.name || r.user.email), 'success');
        startPanel();
      })
      .catch(function (e) {
        errEl.textContent = e.message;
        errEl.hidden = false;
      });
  }

  function roleChip(role) {
    var tone = role === 'owner' ? 'chip--warning' : role === 'admin' ? 'chip--success' : 'chip--neutral';
    return '<span class="chip ' + tone + '">' + esc(role) + '</span>';
  }

  function loadTeam() {
    document.getElementById('teamMembers').innerHTML = skeletonCards(3);
    return api('/api/team')
      .then(function (d) {
        teamData = d;
        renderTeamMembers(d.users || []);
        renderTeamInvites(d.invites || []);
        renderTeamAudit(d.audit || []);
        document.getElementById('teamWebhookUrl').value = (d.settings && d.settings.inviteWebhookUrl) || '';
        if (isStaff()) loadSystemEmail();
        loadDigest();
      })
      .catch(function (e) {
        document.getElementById('teamMembers').innerHTML = '<div class="card"><p class="muted">' + esc(e.message) + '</p></div>';
      });
  }

  /* ---- System email (Vibesuite) ----
   * Platform email only: team invites and account notices. Calendar invitations are untouched. */

  var systemEmailDefaults = { subject: '', body: '' };

  function loadSystemEmail() {
    return api('/api/team/system-email')
      .then(function (d) {
        systemEmailDefaults = d.defaults || systemEmailDefaults;

        document.getElementById('sysEmailLocation').value = d.locationId || '';
        document.getElementById('sysEmailFrom').value = d.fromEmail || '';
        document.getElementById('sysEmailFromName').value = d.fromName || '';
        document.getElementById('sysEmailSubject').value = (d.template && d.template.subject) || systemEmailDefaults.subject;
        document.getElementById('sysEmailBody').value = (d.template && d.template.body) || systemEmailDefaults.body;

        var token = document.getElementById('sysEmailToken');
        token.value = '';
        token.placeholder = d.apiTokenMasked
          ? 'Saved (' + d.apiTokenMasked + ') — leave blank to keep'
          : 'Paste the private integration token';

        renderSystemEmailChips(d.placeholders || []);
        setSystemEmailStatus(d);
      })
      .catch(function (e) {
        setSystemEmailStatus({ configured: false });
        toast(e.message, 'error');
      });
  }

  function setSystemEmailStatus(d) {
    var el = document.getElementById('sysEmailStatus');
    if (!el) return;
    el.textContent = d.configured
      ? 'Sending as ' + (d.fromName ? d.fromName + ' <' + d.fromEmail + '>' : d.fromEmail) + '.'
      : 'Not connected — invites fall back to the webhook below, or only produce a copyable link.';
  }

  function renderSystemEmailChips(placeholders) {
    var el = document.getElementById('sysEmailChips');
    if (!el) return;
    el.innerHTML = '<span class="muted" style="font-size:0.8rem">Insert: </span>' +
      placeholders.map(function (p) {
        return '<button type="button" class="btn btn--ghost btn--sm" data-chip="' + esc(p) + '">{{' + esc(p) + '}}</button>';
      }).join(' ');
    $$('#sysEmailChips [data-chip]').forEach(function (btn) {
      btn.addEventListener('click', function () { insertSystemEmailChip(btn.dataset.chip); });
    });
  }

  /** Drop the placeholder at the cursor, so nobody has to type braces from memory. */
  function insertSystemEmailChip(name) {
    var ta = document.getElementById('sysEmailBody');
    var token = '{{' + name + '}}';
    var start = ta.selectionStart || 0;
    var end = ta.selectionEnd || 0;
    ta.value = ta.value.slice(0, start) + token + ta.value.slice(end);
    ta.selectionStart = ta.selectionEnd = start + token.length;
    ta.focus();
  }

  function saveSystemEmail() {
    var body = {
      apiToken: document.getElementById('sysEmailToken').value,
      locationId: document.getElementById('sysEmailLocation').value.trim(),
      fromEmail: document.getElementById('sysEmailFrom').value.trim(),
      fromName: document.getElementById('sysEmailFromName').value.trim(),
      subjectTemplate: document.getElementById('sysEmailSubject').value,
      bodyTemplate: document.getElementById('sysEmailBody').value
    };
    api('/api/team/system-email', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (d) {
        toast('System email saved', 'success');
        var token = document.getElementById('sysEmailToken');
        token.value = '';
        if (d.apiTokenMasked) token.placeholder = 'Saved (' + d.apiTokenMasked + ') — leave blank to keep';
        setSystemEmailStatus(d);
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function testSystemEmail(btn) {
    withBusy(btn, api('/api/team/system-email/test', { method: 'POST' }))
      .then(function (r) {
        if (r.ok) {
          toast('Test email sent to ' + r.to + ' via ' + (r.via === 'ghl' ? 'Vibesuite' : 'the fallback webhook'), 'success');
        } else {
          toast('Test failed: ' + (r.detail || 'unknown error'), 'error');
        }
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function previewSystemEmail() {
    api('/api/team/system-email/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subjectTemplate: document.getElementById('sysEmailSubject').value,
        bodyTemplate: document.getElementById('sysEmailBody').value
      })
    })
      .then(function (d) {
        var el = document.getElementById('sysEmailResult');
        el.hidden = false;
        el.className = 'invite-result invite-result--success';
        el.innerHTML = '<div class="muted" style="font-size:0.8rem;margin-bottom:0.5rem">Subject: ' + esc(d.subject) + '</div>' + d.html;
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  function resetSystemEmailTemplate() {
    document.getElementById('sysEmailSubject').value = systemEmailDefaults.subject || '';
    document.getElementById('sysEmailBody').value = systemEmailDefaults.body || '';
    document.getElementById('sysEmailResult').hidden = true;
    toast('Template reset — press Save to keep it', 'success');
  }

  function renderTeamMembers(users) {
    var el = document.getElementById('teamMembers');
    el.innerHTML = '';
    users.forEach(function (u) {
      var me = authState.user && authState.user.id === u.id;
      var myRole = currentRole();
      var manageable = !me && (myRole === 'owner' || (myRole === 'admin' && (u.role === 'member' || u.role === 'viewer')));
      var roleOptions = myRole === 'owner' ? ['viewer', 'member', 'admin', 'owner'] : ['viewer', 'member'];
      var box = document.createElement('div');
      box.className = 'conn';
      box.innerHTML =
        '<div class="conn__main">' +
          '<div class="conn__head"><span class="conn__name">' + esc(u.name) + (me ? ' <span class="muted" style="font-size:0.8rem">(you)</span>' : '') + '</span>' +
            roleChip(u.role) + (u.status === 'disabled' ? '<span class="chip chip--danger">disabled</span>' : '') + '</div>' +
          '<div class="conn__meta"><span>' + esc(u.email) + '</span>' +
            badge('Last login: ' + (u.lastLoginAt ? prettyDate(u.lastLoginAt) : 'never')) + '</div>' +
        '</div>' +
        '<div class="conn__actions">' +
          (manageable
            ? '<select data-role-for="' + esc(u.id) + '" aria-label="Role">' +
                roleOptions.map(function (r) {
                  return '<option value="' + r + '"' + (r === u.role ? ' selected' : '') + '>' + esc(roleLabel(r)) + '</option>';
                }).join('') +
              '</select>' +
              '<button class="btn btn--outline btn--sm" data-action="resetUserPassword" data-id="' + esc(u.id) + '">Reset password</button>' +
              '<button class="btn btn--ghost btn--sm" data-action="revokeUserSessions" data-id="' + esc(u.id) + '">Sign out everywhere</button>' +
              '<button class="btn btn--ghost btn--sm" data-action="toggleUser" data-id="' + esc(u.id) + '" data-status="' +
                (u.status === 'disabled' ? 'active' : 'disabled') + '">' + (u.status === 'disabled' ? 'Enable' : 'Disable') + '</button>' +
              '<button class="btn btn--danger btn--sm" data-action="removeUser" data-id="' + esc(u.id) + '">Remove</button>'
            : '<span class="muted" style="font-size:0.8rem">' +
                (me ? 'Use the account menu to change your password.' : 'A higher role is required to manage this account.') +
              '</span>') +
        '</div>';
      el.appendChild(box);
    });
  }

  function openUserPasswordReset(id) {
    var user = (teamData && teamData.users || []).filter(function (u) { return u.id === id; })[0];
    if (!user) return;
    resetUserPasswordId = id;
    document.getElementById('resetUserPasswordIntro').textContent =
      'Generate a one-time password reset link for ' + user.email + '.';
    var result = document.getElementById('resetUserPasswordResult');
    result.hidden = true;
    result.innerHTML = '';
    openModal('resetUserPassword');
  }

  function submitUserPasswordReset(sendEmail, btn) {
    if (!resetUserPasswordId) return;
    var result = document.getElementById('resetUserPasswordResult');
    withBusy(btn, api('/api/team/users/' + resetUserPasswordId + '/password-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sendEmail: sendEmail })
    }))
      .then(function (r) {
        result.hidden = false;
        var delivery = r.delivery;
        var tone = delivery && !delivery.ok ? 'warning' : 'success';
        result.className = 'invite-result invite-result--' + tone;
        var deliveryText = sendEmail
          ? delivery
            ? delivery.ok
              ? 'Email sent via ' + (delivery.via === 'ghl' ? 'Vibesuite' : delivery.via) + '.'
              : 'Email could not be sent: ' + (delivery.detail || 'unknown error') + '. Copy the link below instead.'
            : 'Email delivery was not attempted.'
          : 'Link generated. No email was sent.';
        result.innerHTML =
          '<div>' + esc(deliveryText) + '</div>' +
          '<div class="invite-link"><input readonly value="' + esc(r.resetUrl) + '" aria-label="Password reset link" />' +
            '<button type="button" class="btn btn--ghost btn--sm" data-copy-reset>Copy link</button></div>' +
          '<div class="muted">Expires ' + esc(prettyDate(r.expiresAt)) + '.</div>';
      })
      .catch(function (e) {
        result.hidden = false;
        result.className = 'invite-result invite-result--error';
        result.textContent = e.message;
      });
  }

  document.getElementById('resetUserGenerate').addEventListener('click', function () {
    submitUserPasswordReset(false, this);
  });
  document.getElementById('resetUserSend').addEventListener('click', function () {
    submitUserPasswordReset(true, this);
  });
  document.getElementById('resetUserPasswordResult').addEventListener('click', function (e) {
    var copy = e.target.closest('[data-copy-reset]');
    if (!copy) return;
    var input = copy.parentElement.querySelector('input');
    if (input) copyText(input.value);
  });

  function renderTeamInvites(invites) {
    var el = document.getElementById('teamInvites');
    if (!invites.length) {
      el.innerHTML = '<p class="muted">No pending invites.</p>';
      return;
    }
    el.innerHTML = '';
    invites.forEach(function (i) {
      var box = document.createElement('div');
      box.className = 'conn';
      box.innerHTML =
        '<div class="conn__main">' +
          '<div class="conn__head"><span class="conn__name">' + esc(i.email) + '</span>' + roleChip(i.role) + '</div>' +
          '<div class="conn__meta"><span>Invited by ' + esc(i.invitedBy) + '</span>' +
            badge('Expires ' + FormatDate.formatDate(i.expiresAt)) + '</div>' +
          // The link is only known right after it is made. Later there is nothing to show, so say
          // how to get a new one instead of leaving an empty box with a Copy button.
          (i.inviteUrl
            ? '<div class="invite-link"><input readonly value="' + esc(i.inviteUrl) + '" aria-label="Invite link" />' +
                '<button class="btn btn--ghost btn--sm" data-action="copyInvite" data-url="' + esc(i.inviteUrl) + '">Copy</button></div>'
            : '<p class="invite-link__none">The link was shown when this invitation was made. Press Resend to email a new one.</p>') +
        '</div>' +
        '<div class="conn__actions">' +
          '<button class="btn btn--ghost btn--sm" data-action="resendInvite" data-id="' + esc(i.id) + '">Resend</button>' +
          '<button class="btn btn--danger btn--sm" data-action="revokeInvite" data-id="' + esc(i.id) + '">Revoke</button>' +
        '</div>';
      el.appendChild(box);
    });
  }

  function renderTeamAudit(events) {
    var el = document.getElementById('teamAudit');
    if (!events.length) {
      el.innerHTML = '<p class="muted">No activity yet.</p>';
      return;
    }
    el.innerHTML = '<table class="map" aria-label="Activity"><thead><tr><th>When</th><th>What</th><th>Who</th><th>Detail</th></tr></thead><tbody>' +
      events.map(function (e) {
        return '<tr><td title="' + esc(fullDate(e.at)) + '">' + relativeTime(e.at) + '</td>' +
          '<td>' + esc(e.action) + '</td><td>' + esc(e.actor || '—') + '</td><td>' + esc(e.detail || '—') + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function copyText(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(function () { toast('Link copied', 'success'); })
        .catch(function () { toast('Copy failed — select and copy manually', 'error'); });
    } else {
      toast('Copy not supported — select and copy manually', 'error');
    }
  }

  function openInviteMember() {
    var form = document.getElementById('inviteMemberForm');
    form.reset();
    var owner = isOwner();
    var role = form.querySelector('[name="role"]');
    Array.prototype.forEach.call(role.options, function (option) {
      if (option.value === 'admin' || option.value === 'owner') {
        option.hidden = !owner;
        option.disabled = !owner;
      }
    });
    if (!owner) role.value = 'member';
    var r = document.getElementById('inviteMemberResult');
    r.hidden = true;
    r.innerHTML = '';
    openModal('inviteMember');
  }

  function submitInvite() {
    var fd = new FormData(document.getElementById('inviteMemberForm'));
    var body = { email: fd.get('email'), name: fd.get('name') || undefined, role: fd.get('role') };
    if (!body.email) { toast('Email is required', 'error'); return; }

    withBusy(document.getElementById('inviteMemberSave'), api('/api/team/invites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
      .then(function (r) {
        if (r.addedExisting) {
          var added = document.getElementById('inviteMemberResult');
          added.hidden = false;
          added.className = 'invite-result invite-result--success';
          added.innerHTML = '<div><strong>' + esc(r.invite.email) + '</strong> was already a panel user and has been added to your team as ' + esc(r.invite.role) + '.</div>';
          toast('Added to your team', 'success');
          loadTeam();
          return;
        }
        var ok = r.webhook && r.webhook.ok;
        var note = ok ? 'Webhook sent.' : 'Webhook: ' + ((r.webhook && r.webhook.detail) || 'not configured');
        var box = document.getElementById('inviteMemberResult');
        box.hidden = false;
        box.className = 'invite-result ' + (ok ? 'invite-result--success' : 'invite-result--error');
        box.innerHTML = '<div>Invite created for <strong>' + esc(r.invite.email) + '</strong> (' + esc(r.invite.role) + '). ' + esc(note) + '</div>' +
          '<div class="invite-link"><input readonly value="' + esc(r.inviteUrl) + '" aria-label="Invite link" />' +
          '<button class="btn btn--ghost btn--sm" data-action="copyInvite" data-url="' + esc(r.inviteUrl) + '">Copy</button></div>';
        toast('Invite created', 'success');
        loadTeam();
      })
      .catch(function (e) { toast(e.message, 'error'); });
  }

  document.getElementById('newMemberBtn').addEventListener('click', openInviteMember);
  document.getElementById('inviteMemberSave').addEventListener('click', submitInvite);

  document.getElementById('inviteMemberResult').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action="copyInvite"]');
    if (btn) copyText(btn.dataset.url);
  });

  document.getElementById('teamMembers').addEventListener('change', function (e) {
    var sel = e.target.closest('[data-role-for]');
    if (!sel) return;
    api('/api/team/users/' + sel.dataset.roleFor, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: sel.value }) })
      .then(function () { toast('Role updated', 'success'); loadTeam(); })
      .catch(function (err) { toast(err.message, 'error'); loadTeam(); });
  });

  document.getElementById('teamMembers').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    var id = btn.dataset.id;
    if (btn.dataset.action === 'resetUserPassword') {
      openUserPasswordReset(id);
    } else if (btn.dataset.action === 'revokeUserSessions') {
      confirmDialog('Sign this user out everywhere?', 'Every active session for this account will end. They can sign in again with their current password.', 'Sign out everywhere')
        .then(function (ok) {
          if (!ok) return;
          api('/api/team/users/' + id + '/sessions/revoke', { method: 'POST' })
            .then(function () { toast('Sessions revoked', 'success'); })
            .catch(function (err) { toast(err.message, 'error'); });
        });
    } else if (btn.dataset.action === 'toggleUser') {
      api('/api/team/users/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: btn.dataset.status }) })
        .then(function () { toast('Updated', 'success'); loadTeam(); })
        .catch(function (err) { toast(err.message, 'error'); });
    } else if (btn.dataset.action === 'removeUser') {
      confirmDialog('Remove member?', 'They lose access immediately.', 'Remove').then(function (ok) {
        if (!ok) return;
        api('/api/team/users/' + id, { method: 'DELETE' })
          .then(function () { toast('Member removed', 'success'); loadTeam(); })
          .catch(function (err) { toast(err.message, 'error'); });
      });
    }
  });

  document.getElementById('teamInvites').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'copyInvite') { copyText(btn.dataset.url); return; }
    if (btn.dataset.action === 'resendInvite') {
      withBusy(btn, api('/api/team/invites/' + btn.dataset.id + '/resend', { method: 'POST' }))
        .then(function (r) {
          toast(r.webhook && r.webhook.ok ? 'Invite re-sent' : 'Link ready (webhook: ' + ((r.webhook && r.webhook.detail) || 'not configured') + ')', 'success');
          loadTeam();
        })
        .catch(function (err) { toast(err.message, 'error'); });
    } else if (btn.dataset.action === 'revokeInvite') {
      confirmDialog('Revoke invite?', 'The invite link will stop working.', 'Revoke').then(function (ok) {
        if (!ok) return;
        api('/api/team/invites/' + btn.dataset.id, { method: 'DELETE' })
          .then(function () { toast('Invite revoked', 'success'); loadTeam(); })
          .catch(function (err) { toast(err.message, 'error'); });
      });
    }
  });

  document.getElementById('teamWebhookSave').addEventListener('click', function () {
    var url = document.getElementById('teamWebhookUrl').value.trim();
    withBusy(this, api('/api/team/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ inviteWebhookUrl: url }) }))
      .then(function () { toast('Invite delivery saved', 'success'); })
      .catch(function (e) { toast(e.message, 'error'); });
  });

  document.getElementById('teamWebhookTest').addEventListener('click', function () {
    withBusy(this, api('/api/team/settings/test', { method: 'POST' }))
      .then(function (r) {
        document.getElementById('teamWebhookStatus').textContent = r.ok ? 'Test delivered.' : 'Test failed — ' + (r.detail || 'unknown');
        toast(r.ok ? 'Webhook test OK' : 'Webhook test failed', r.ok ? 'success' : 'error');
      })
      .catch(function (e) { toast(e.message, 'error'); });
  });

  /* ---- Weekly results email ---- */

  (function initDigestControls() {
    var hour = document.getElementById('digestHour');
    for (var h = 0; h < 24; h++) {
      var label = (h % 12 === 0 ? 12 : h % 12) + ':00 ' + (h < 12 ? 'AM' : 'PM');
      hour.insertAdjacentHTML('beforeend', '<option value="' + h + '">' + label + '</option>');
    }
    var zones = [];
    try { zones = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : []; } catch (e) { zones = []; }
    document.getElementById('digestTzList').innerHTML = zones.map(function (z) {
      return '<option value="' + esc(z) + '"></option>';
    }).join('');
  })();

  function renderDigestRecipients(list) {
    var el = document.getElementById('digestRecipients');
    if (!list || !list.length) {
      el.textContent = 'Nobody would get it yet: invite a client as View only, or tick "Also send it to owners and admins".';
      return;
    }
    el.textContent = 'Goes to ' + list.length + (list.length === 1 ? ' person: ' : ' people: ') +
      list.slice(0, 5).join(', ') + (list.length > 5 ? ' and ' + (list.length - 5) + ' more' : '') + '.';
  }

  function loadDigest() {
    return api('/api/team/digest')
      .then(function (d) {
        var s = d.settings || {};
        document.getElementById('digestEnabled').checked = !!s.enabled;
        document.getElementById('digestWeekday').value = String(s.weekday === undefined ? 1 : s.weekday);
        document.getElementById('digestHour').value = String(s.hour === undefined ? 9 : s.hour);
        var tz = s.timeZone;
        if (!tz || (tz === 'UTC' && !s.enabled)) {
          tz = FormatDate.currentZone();
        }
        document.getElementById('digestTz').value = tz;
        document.getElementById('digestIncludeAdmins').checked = !!s.includeAdmins;
        renderDigestRecipients(d.recipients);
      })
      .catch(function (e) { document.getElementById('digestRecipients').textContent = e.message; });
  }

  document.getElementById('digestSave').addEventListener('click', function () {
    var body = {
      enabled: document.getElementById('digestEnabled').checked,
      weekday: Number(document.getElementById('digestWeekday').value),
      hour: Number(document.getElementById('digestHour').value),
      timeZone: document.getElementById('digestTz').value.trim() || 'UTC',
      includeAdmins: document.getElementById('digestIncludeAdmins').checked
    };
    withBusy(this, api('/api/team/digest', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
      .then(function (r) {
        renderDigestRecipients(r.recipients);
        toast(body.enabled ? 'Weekly results email is on' : 'Weekly results email is off', 'success');
      })
      .catch(function (e) {
        if (e.details) showServerFieldErrors(e, { weekday: 'digestWeekday', hour: 'digestHour', timeZone: 'digestTz' }, document.getElementById('digestCard'));
        else toast(e.message, 'error');
      });
  });

  document.getElementById('digestTest').addEventListener('click', function () {
    withBusy(this, api('/api/team/digest/test', { method: 'POST' }))
      .then(function (r) {
        toast(r.ok ? 'Sent to ' + r.to : 'Could not send: ' + (r.detail || 'check the system email settings above'), r.ok ? 'success' : 'error');
      })
      .catch(function (e) { toast(e.message, 'error'); });
  });

  document.getElementById('sysEmailSave').addEventListener('click', saveSystemEmail);
  document.getElementById('sysEmailReset').addEventListener('click', resetSystemEmailTemplate);
  document.getElementById('sysEmailPreview').addEventListener('click', previewSystemEmail);
  document.getElementById('sysEmailTest').addEventListener('click', function () { testSystemEmail(this); });

  document.getElementById('workspaceBtn').addEventListener('click', function (e) {
    e.stopPropagation();
    toggleMenu(this);
  });

  document.getElementById('workspaceMenu').addEventListener('click', function (e) {
    var target = e.target.closest('[data-workspace-id],[data-workspace-create],[data-workspace-settings]');
    if (!target) return;
    if (target.dataset.workspaceId) {
      switchWorkspace(target.dataset.workspaceId);
      return;
    }
    closeAllMenus();
    if (target.hasAttribute('data-workspace-create')) {
      openWorkspaceCreate();
    } else if (target.hasAttribute('data-workspace-settings')) {
      showView('settings');
      var card = document.getElementById('workspaceSettingsCard');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  document.getElementById('workspaceCreateSave').addEventListener('click', createWorkspaceFromForm);
  wireWorkspaceDelete();

  document.getElementById('accountBtn').addEventListener('click', function (e) {
    e.stopPropagation();
    toggleMenu(this);
  });

  // The ? button had no handler, so its menu (tour, walkthrough, How it works) never opened.
  document.querySelector('#helpWrap [data-menu-btn]').addEventListener('click', function (e) {
    e.stopPropagation();
    toggleMenu(this);
  });

  document.querySelector('#accountWrap .menu').addEventListener('click', function (e) {
    var btn = e.target.closest('[data-action]');
    if (!btn) return;
    closeAllMenus();
    if (btn.dataset.action === 'logout') {
      api('/api/auth/logout', { method: 'POST' })
        .then(function () {
          authState = { enabled: true, authenticated: false, user: null };
          showAuthGate('login');
        })
        .catch(function (err) { toast(err.message, 'error'); });
    } else if (btn.dataset.action === 'changePassword') {
      document.getElementById('changePasswordForm').reset();
      openModal('changePassword');
    }
  });

  document.getElementById('changePasswordSave').addEventListener('click', function () {
    var fd = new FormData(document.getElementById('changePasswordForm'));
    var newPassword = String(fd.get('newPassword') || '');
    var confirmPassword = String(fd.get('confirmPassword') || '');
    if (newPassword.length < 12) {
      toast('Password must be at least 12 characters', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast('The two passwords do not match', 'error');
      return;
    }
    var body = { currentPassword: fd.get('currentPassword'), newPassword: newPassword };
    withBusy(this, api('/api/auth/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }))
      .then(function () {
        closeModal('changePassword');
        toast('Password updated — please sign in again', 'success');
        authState = { enabled: true, authenticated: false, user: null };
        showAuthGate('login');
      })
      .catch(function (e) { toast(e.message, 'error'); });
  });

  document.getElementById('authSubmit').addEventListener('click', submitAuth);
  document.getElementById('authForm').addEventListener('submit', function (e) {
    e.preventDefault();
    submitAuth();
  });
  document.getElementById('authForgotLink').addEventListener('click', function () { showAuthGate('forgot'); });
  document.getElementById('authTogglePassword').addEventListener('click', function () {
    var form = document.getElementById('authForm');
    var fields = ['password', 'confirmPassword']
      .map(function (name) { return form.querySelector('[name="' + name + '"]'); })
      .filter(Boolean);
    if (!fields.length) return;
    var show = fields[0].type === 'password';
    fields.forEach(function (field) { field.type = show ? 'text' : 'password'; });
    this.textContent = show ? 'Hide passwords' : 'Show passwords';
  });
  document.getElementById('authBackLink').addEventListener('click', function () {
    history.replaceState(null, '', '/');
    signupToken = null;
    signupInfo = null;
    showAuthGate('login');
  });

