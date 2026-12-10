/**
 * Sample data for demos and the narrated walkthrough.
 *
 * A new account has nothing to show, so the walkthrough would point at empty pages. While demo mode
 * is on, the panel's api() answers reads from here instead of the server, and refuses every write:
 * nothing is sent, saved or deleted. Everything is built in the browser from `now`, so dates stay
 * believable ("sent 2 days ago", "event in 9 days") whenever the demo is shown.
 *
 * One made-up business, Brightpath, with two Google accounts, three contact lists and three
 * campaigns. Every number is counted from the same generated people, so a campaign card, its call
 * results, Campaign contacts and Statistics all agree with each other. People's addresses use the
 * reserved example.com / example.org / example.net domains, so none can belong to a real person.
 *
 * respond(method, url, now) → { data } for a read it knows, { blocked: true } for any write, or
 * null to let the request through to the server (auth, plan, settings and other harmless reads).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DemoData = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 86400000;
  var HOUR = 3600000;
  var MIN = 60000;

  var DOMAIN = 'brightpath-demo.com';
  var CONN = [
    { id: 'demo-conn-1', name: 'Sarah at Brightpath', email: 'sarah@' + DOMAIN },
    { id: 'demo-conn-2', name: 'Brightpath Events', email: 'events@' + DOMAIN }
  ];

  var FIRST = ['Amelia', 'James', 'Priya', 'Lucas', 'Grace', 'Daniel', 'Sofia', 'Noah', 'Hannah', 'Ethan',
    'Chloe', 'Omar', 'Isla', 'Mateo', 'Zara', 'Leo', 'Maya', 'Arjun', 'Ella', 'Samuel',
    'Nina', 'Kai', 'Ruby', 'Felix', 'Yasmin', 'Theo', 'Lily', 'Hugo', 'Mia', 'Wade',
    'Freya', 'Ravi', 'Jade', 'Oscar', 'Leah', 'Marcus', 'Iris', 'Tomas', 'Elena', 'Ben'];
  var LAST = ['Carter', 'Nguyen', 'Patel', 'Silva', 'Murphy', 'Okafor', 'Rossi', 'Kim', 'Walsh', 'Lopez',
    'Bennett', 'Haddad', 'Fraser', 'Garcia', 'Ali', 'Novak', 'Reyes', 'Shah', 'Hughes', 'Adeyemi',
    'Moreau', 'Tanaka', 'Price', 'Weber', 'Khan', 'Brooks', 'Lindqvist', 'Costa', 'Ward', 'Mensah',
    'Doyle', 'Iyer', 'Foster', 'Berg', 'Cohen', 'Owens', 'Park', 'Vargas', 'Petrov', 'Hale'];
  var COMPANIES = ['Northwind Studio', 'Lumen Health', 'Oakridge Realty', 'Blue Harbor Co', 'Summit Coaching',
    'Fernway Dental', 'Kestrel Labs', 'Maple & Vine', 'Atlas Fitness', 'Copperleaf Legal'];
  var MAILS = ['example.com', 'example.org', 'example.net'];

  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function pct(part, whole) { return whole ? Math.round((part / whole) * 1000) / 10 : 0; }
  function isoDate(ms) { return new Date(ms).toISOString().slice(0, 10); }
  /** Brightpath is a New York business: its times read the same on any computer (see FormatDate.setDisplayZone). */
  var TIME_ZONE = 'America/New_York';
  function localZone() { return TIME_ZONE; }

  /** `ms` moved to hour:minute on the same New York day, so events start at round times (2:00 PM, not 11:46 AM). */
  function atNewYork(ms, hour, minute) {
    var parts = {};
    new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(new Date(ms)).forEach(function (p) { parts[p.type] = Number(p.value); });
    var wall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute);
    var offset = wall - Math.floor(ms / 60000) * 60000; // New York's offset from UTC at that moment
    return Date.UTC(parts.year, parts.month - 1, parts.day, hour, minute || 0) - offset;
  }
  // The three events: last month's masterclass (done), this month's (coming up), January's workshop.
  function pastCallAt(now) { return atNewYork(now - 6 * DAY, 14); }
  function nextCallAt(now) { return atNewYork(now + 9 * DAY, 14); }
  function januaryAt(now) { return atNewYork(now + 34 * DAY, 11); }

  /** A fixed pseudo-random number in [0, 1) for (index, salt): the same demo every time. */
  function rand(i, salt) {
    var x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  /** Person number i (up to 1,600 unique names). */
  function personAt(i) {
    var first = FIRST[i % 40];
    var last = LAST[(i * 7 + Math.floor(i / 40)) % 40];
    return {
      name: first + ' ' + last,
      email: (first + '.' + last).toLowerCase() + '@' + MAILS[i % MAILS.length],
      company: COMPANIES[i % COMPANIES.length],
      phone: '+1 555 0' + String(100 + (i % 900))
    };
  }

  /* ---- Google accounts, sending limits, deliverability ---- */

  function connections(now) {
    return CONN.map(function (c, i) {
      return {
        id: c.id, name: c.name, status: 'active', googleCalendarId: c.email,
        googleAuthType: 'oauth', ghlAuthType: i === 0 ? 'oauth' : 'api_token',
        ghlLocationId: 'demo-location', createdAt: now - (60 - i * 20) * DAY,
        attendanceDeliveryMode: 'both', attendanceWorkflows: [], attendanceWorkflowRules: [], attendanceRules: []
      };
    });
  }

  function senders(now) {
    var tz = localZone();
    return CONN.map(function (c, i) {
      var ramp = i === 1;
      var cap = ramp ? 150 : 400;
      var sent = ramp ? 96 : 212;
      return {
        connectionId: c.id, name: c.name, calendarId: c.email,
        profile: {
          enabled: true, mode: ramp ? 'ramp' : 'flat', dailyCap: ramp ? 600 : 400, minDelayMs: 1500,
          sendingDomain: DOMAIN, dkimSelector: 'google',
          ramp: ramp ? { startDailyCap: 50, incrementPerDay: 25, maxDailyCap: 600, startDate: isoDate(now - 4 * DAY) } : undefined,
          window: { startHour: 8, endHour: 18, timeZone: tz, days: [1, 2, 3, 4, 5] }
        },
        today: {
          cooling: false, inWindow: true, rampDayIndex: ramp ? 5 : 0,
          capToday: cap, sentToday: sent, headroom: cap - sent, sentThisHour: ramp ? 12 : 31, failedToday: ramp ? 0 : 1
        }
      };
    });
  }

  function deliverability(now) {
    return {
      summary: { total: 1, healthy: 1, warning: 0, critical: 0, unchecked: 0, providerManaged: 0 },
      domains: [{
        domain: DOMAIN, status: 'healthy', checkedAt: now - 3 * HOUR,
        accounts: CONN.map(function (c) { return { connectionId: c.id, name: c.name }; }),
        checks: [
          { label: 'SPF', status: 'pass', summary: 'Google is allowed to send for this domain.' },
          { label: 'DKIM', status: 'pass', summary: 'Messages are signed with the google selector.' },
          { label: 'DMARC', status: 'pass', summary: 'A DMARC policy is published (p=quarantine).' },
          { label: 'MX', status: 'pass', summary: 'Mail for this domain is handled by Google.' }
        ],
        findings: [{ severity: 'info', text: 'Everything needed for inbox delivery is in place.', fix: '' }]
      }],
      unresolved: []
    };
  }

  /* ---- Contact lists and documents ---- */

  var LISTS = [
    { id: 'demo-list-1', name: 'Webinar leads — this quarter', rowCount: 1240, criteria: 'Hot, warm and cold leads, by how recently they engaged' },
    { id: 'demo-list-2', name: 'Past clients', rowCount: 386, criteria: 'Clients who bought in the last two years, by programme' },
    { id: 'demo-list-3', name: 'Podcast sign-ups', rowCount: 512, criteria: '' }
  ];

  function lists(now) {
    return LISTS.map(function (l, i) {
      var sorted = i < 2;
      return {
        id: l.id, name: l.name, rowCount: l.rowCount, criteria: l.criteria || undefined,
        hasResult: sorted, createdAt: now - (40 - i * 12) * DAY,
        segmentation: sorted ? { status: 'done', totalRows: l.rowCount, processedRows: l.rowCount } : undefined,
        verification: i === 0
          ? { status: 'done', total: 1240, checked: 1240, deliverable: 1188, undeliverable: 0, doNotSend: 0, catchAll: 38, unknown: 14, unchecked: 0 }
          : i === 1
            ? { status: 'done', total: 386, checked: 386, deliverable: 386, undeliverable: 0, doNotSend: 0, catchAll: 0, unknown: 0, unchecked: 0 }
            : null
      };
    });
  }

  function listDetail(id, now) {
    var l = lists(now).filter(function (x) { return x.id === id; })[0];
    if (!l) return null;
    var groups = id === 'demo-list-2'
      ? [['Coaching programme', 164, 'Bought the 12-week coaching programme.'],
        ['Online course', 151, 'Bought the self-paced course only.'],
        ['Workshops', 71, 'Attended a paid workshop.']]
      : [['Hot leads', 286, 'Opened or replied in the last 14 days.'],
        ['Warm leads', 512, 'Engaged in the last 90 days.'],
        ['Cold leads', 442, 'No engagement in over 90 days.']];
    var offset = id === 'demo-list-2' ? 600 : 0;
    l.result = {
      segments: groups.map(function (g) {
        var rows = [];
        for (var k = 0; k < 5; k++) {
          var p = personAt(offset++);
          rows.push({ name: p.name, email: p.email, company: p.company });
        }
        return { name: g[0], count: g[1], reason: g[2], rows: rows };
      })
    };
    return { list: l };
  }

  var DOCS = [
    { id: 'demo-doc-1', name: 'Our offer and who it is for',
      snippet: 'Brightpath helps small-business owners build a steady flow of clients through live masterclasses and 1:1 coaching…' },
    { id: 'demo-doc-2', name: 'Tone of voice',
      snippet: 'Warm, direct and practical. Short sentences. We never use hype words like “guaranteed” or “secret”…' }
  ];

  /* ---- The people on each campaign ----
   * November: finished, call held 6 days ago, results synced. December: sending now, call in 9 days.
   * The January workshop is a draft, so nobody is on it yet. */

  var COHORTS = {
    'demo-camp-nov': { offset: 0, count: 1180, failed: 6, pending: 0, sentFromDays: 20, sentToDays: 15, withCall: true },
    'demo-camp-dec': { offset: 400, count: 798, failed: 2, pending: 156, sentFromDays: 3, sentToDays: 0.1, withCall: false }
  };

  function cohort(campaignId, now) {
    var spec = COHORTS[campaignId];
    if (!spec) return [];
    var callStart = pastCallAt(now);
    var sentFrom = now - spec.sentFromDays * DAY;
    var sentTo = now - spec.sentToDays * DAY;
    var failedAt = {};
    for (var j = 0; j < spec.failed; j++) failedAt[Math.floor(((j + 0.5) * (spec.count - spec.pending)) / spec.failed)] = true;

    var rows = [];
    for (var k = 0; k < spec.count; k++) {
      var i = spec.offset + k;
      var pending = k >= spec.count - spec.pending;
      var failed = !pending && !!failedAt[k];
      var sentAt = pending ? undefined : Math.round(sentFrom + (k / spec.count) * (sentTo - sentFrom));
      var r = rand(i, 1);
      var rsvp = pending || failed ? 'none'
        : r < 0.385 ? 'accepted' : r < 0.47 ? 'tentative' : r < 0.63 ? 'declined' : 'needsAction';
      var repliedAt = sentAt ? sentAt + Math.round((2 + rand(i, 2) * 70) * HOUR) : undefined;
      if (repliedAt && repliedAt > now - 10 * MIN && rsvp !== 'none') rsvp = 'needsAction'; // not replied yet
      var zoom;
      if (pending || failed) zoom = 'not_invited';
      else if (!spec.withCall) zoom = 'not_tracked';
      else {
        var z = rand(i, 3);
        if (rsvp === 'accepted') zoom = z < 0.62 ? 'attended' : z < 0.7 ? 'partial' : 'didnt_join';
        else if (rsvp === 'tentative') zoom = z < 0.3 ? 'attended' : 'didnt_join';
        else zoom = z < 0.04 ? 'attended' : 'didnt_join';
      }
      rows.push({
        i: i, person: personAt(i), rsvp: rsvp, zoom: zoom, failed: failed, pending: pending,
        connectionId: CONN[i % 2].id, senderName: CONN[i % 2].name, variant: rand(i, 4) < 0.5 ? 'A' : 'B',
        sentAt: sentAt, repliedAt: repliedAt
      });
    }

    // Whoever sorts first in Campaign contacts is the one the walkthrough opens: give them the
    // whole story (checked, invited, said yes, Vibesuite updated, joined the call).
    var first = rows.filter(function (c) { return !c.failed && !c.pending; })
      .sort(function (a, b) { return a.person.name.localeCompare(b.person.name); })[0];
    if (first && first.repliedAt < now - HOUR) {
      first.rsvp = 'accepted';
      if (spec.withCall) first.zoom = 'attended';
    }

    rows.forEach(function (c) {
      var minutes = c.zoom === 'attended' ? 34 + Math.round(rand(c.i, 5) * 24) : c.zoom === 'partial' ? 4 + Math.round(rand(c.i, 5) * 6) : 0;
      if (!minutes) return;
      var joined = callStart + Math.round(rand(c.i, 6) * 6) * MIN;
      c.joinedAt = new Date(joined).toISOString();
      c.leftAt = new Date(joined + minutes * MIN).toISOString();
      c.durationSec = minutes * 60;
      c.score = c.zoom === 'partial' ? 15 + Math.round(rand(c.i, 7) * 15) : 62 + Math.round(rand(c.i, 7) * 35);
    });
    return rows;
  }

  function behavior(c) {
    if (!c.durationSec) return undefined;
    var partial = c.zoom === 'partial';
    var answered = !partial && rand(c.i, 8) < 0.8;
    return {
      joinedLateMinutes: Math.round(rand(c.i, 6) * 6), leftEarlyMinutes: partial ? 50 : Math.max(0, 60 - c.durationSec / 60 - 6),
      attendedPortionPct: Math.min(100, Math.round((c.durationSec / 3600) * 100)),
      device: rand(c.i, 9) < 0.7 ? 'Mac' : 'iPhone', location: 'United States', networkType: 'Wi-Fi',
      camera: rand(c.i, 10) < 0.4 ? 'On' : 'Off', microphone: 'Muted',
      pollQuestionCount: 2, pollAnsweredCount: answered ? 2 : 0,
      pollAnswers: answered ? [
        { question: 'What is your biggest challenge right now?', answer: rand(c.i, 11) < 0.5 ? 'Getting consistent leads' : 'Turning leads into clients' },
        { question: 'Would you like a free strategy call?', answer: rand(c.i, 12) < 0.6 ? 'Yes' : 'Maybe later' }
      ] : [],
      qaAskedCount: rand(c.i, 13) < 0.12 ? 1 : 0,
      qa: rand(c.i, 13) < 0.12 ? [{ question: 'Will the replay be shared?', answer: 'Yes, within 24 hours.' }] : []
    };
  }

  /** Funnel numbers for a set of people, in the shape campaign stats and Statistics both use. */
  function tally(rows) {
    var t = { sent: 0, failed: 0, accepted: 0, declined: 0, tentative: 0, noResponse: 0, attended: 0, noShow: 0 };
    rows.forEach(function (c) {
      if (c.pending) return;
      if (c.failed) { t.failed++; return; }
      t.sent++;
      if (c.rsvp === 'accepted') t.accepted++;
      else if (c.rsvp === 'declined') t.declined++;
      else if (c.rsvp === 'tentative') t.tentative++;
      else t.noResponse++;
      if (c.zoom === 'attended' || c.zoom === 'partial') t.attended++;
      if (c.rsvp === 'accepted' && c.zoom === 'didnt_join') t.noShow++;
    });
    return t;
  }

  /* ---- Calls ---- */

  function sessionRecords(now) {
    var past = pastCallAt(now);
    var next = nextCallAt(now);
    return [
      { id: 'demo-session-1', title: 'November Masterclass — live', provider: 'zoom', sessionType: 'webinar',
        externalId: '845 2231 9087', status: 'synced', startTime: new Date(past).toISOString(),
        endTime: new Date(past + HOUR).toISOString(), connectionId: CONN[0].id, campaignId: 'demo-camp-nov',
        attendanceActionSetupId: 'demo-setup-main', createdAt: past - 14 * DAY, lastSyncedAt: past + 2 * HOUR },
      { id: 'demo-session-2', title: 'December Masterclass — live', provider: 'zoom', sessionType: 'webinar',
        externalId: '872 4410 3365', status: 'pending', startTime: new Date(next).toISOString(),
        endTime: new Date(next + HOUR).toISOString(), connectionId: CONN[0].id, campaignId: 'demo-camp-dec',
        attendanceActionSetupId: 'demo-setup-main', createdAt: now - 10 * DAY }
    ];
  }

  function callSetups(now) {
    var actions = { deliveryMode: 'both', workflows: [], workflowRules: [], rules: [],
      aiWorkflow: { enabled: false, mode: 'preview', confidenceThreshold: 0.7, maxAttendees: 25 }, updatedAt: now - 20 * DAY };
    return {
      setups: [
        { id: 'demo-setup-main', name: 'Main Vibesuite location', method: 'api', ghlLocationId: 'loc_demo_main',
          ghlApiTokenSet: true, actions: actions, createdAt: now - 30 * DAY, updatedAt: now - 20 * DAY },
        { id: 'demo-setup-hooks', name: 'Partner webhooks', method: 'webhook',
          resultWebhooks: { attended: 'https://hooks.example.com/attended', noShow: 'https://hooks.example.com/no-show' },
          actions: Object.assign({}, actions, { deliveryMode: 'webhook' }), createdAt: now - 12 * DAY, updatedAt: now - 12 * DAY }
      ],
      usage: { 'demo-setup-main': 2 }
    };
  }

  var WALK_INS = [
    { name: 'Guest Viewer', email: 'guest.viewer@example.com', minutes: 33 },
    { name: 'Robin Ellis', email: 'robin.ellis@example.org', minutes: 51 },
    { name: 'Sam Ortiz', email: 'sam.ortiz@example.net', minutes: 12 }
  ];

  function sessionDetail(id, now) {
    var s = sessionRecords(now).filter(function (x) { return x.id === id; })[0];
    if (!s) return null;
    if (s.status !== 'synced') return { session: s, attendance: null };
    var people = cohort('demo-camp-nov', now).filter(function (c) { return !c.failed && !c.pending; });
    var attended = people.filter(function (c) { return c.durationSec; }).map(function (c) {
      return {
        email: c.person.email, name: c.person.name, status: c.zoom === 'partial' ? 'partial' : 'attended',
        joinedAt: c.joinedAt, leftAt: c.leftAt, durationSec: c.durationSec, attentivenessScore: c.score, behavior: behavior(c)
      };
    });
    var callStart = pastCallAt(now);
    var walkIns = WALK_INS.map(function (w, k) {
      var joined = callStart + (3 + k * 4) * MIN;
      return { email: w.email, name: w.name, status: 'attended', durationSec: w.minutes * 60, attentivenessScore: 55 + k * 9,
        joinedAt: new Date(joined).toISOString(), leftAt: new Date(joined + w.minutes * MIN).toISOString() };
    });
    var noShow = people.filter(function (c) { return c.zoom === 'didnt_join' && (c.rsvp === 'accepted' || c.rsvp === 'tentative'); })
      .map(function (c) { return c.person.email; });
    return {
      session: s,
      attendance: {
        invitedSource: 'campaign', invitedCount: people.length,
        attendedCount: attended.length, noShowCount: noShow.length, // walk-ins are counted separately, as on the server
        attendanceRate: people.length ? attended.length / people.length : 0,
        attended: attended, attendedNotInvited: walkIns, noShow: noShow,
        registrantDetails: [], polls: [], pollSummary: [], qa: [], absentees: []
      }
    };
  }

  /* ---- Campaigns ---- */

  function campaignRecords(now) {
    var tz = localZone();
    var sendersAll = CONN.map(function (c) { return { connectionId: c.id, enabled: true, share: 50, priority: 5 }; });
    function counts(id) {
      var rows = cohort(id, now);
      var t = tally(rows);
      return { total: rows.length, sent: t.sent, pending: rows.length - t.sent - t.failed, failed: t.failed };
    }
    function perSender(id, next) {
      var rows = cohort(id, now);
      return CONN.map(function (c) {
        var mine = rows.filter(function (r) { return r.connectionId === c.id; });
        var t = tally(mine);
        return { connectionId: c.id, enabled: true, sent: t.sent, failed: t.failed,
          queued: mine.filter(function (r) { return r.pending; }).length, nextBatchAt: next };
      });
    }
    return [
      {
        id: 'demo-camp-dec', name: 'December Masterclass', status: 'active', listId: 'demo-list-1',
        segments: ['Hot leads', 'Warm leads'], sessionId: 'demo-session-2', senders: sendersAll,
        event: {
          summary: 'Live masterclass: 5 steps to a full client calendar',
          description: 'Join Sarah for a free 60-minute live masterclass. Bring your questions — there is live Q&A at the end.',
          start: new Date(nextCallAt(now)).toISOString(), end: new Date(nextCallAt(now) + HOUR).toISOString(), timeZone: tz
        },
        copyVariants: [
          { id: 'A', summary: 'Live masterclass: 5 steps to a full client calendar' },
          { id: 'B', summary: 'You are invited: how to fill your calendar in 30 days' }
        ],
        eventBatchSize: 150, batchDelayMinutes: 240, batchSizeMode: 'per_account',
        nextBatchAt: now + 3 * HOUR, createdAt: now - 4 * DAY, startedAt: now - 3 * DAY,
        counts: counts('demo-camp-dec'), perSender: perSender('demo-camp-dec', now + 3 * HOUR)
      },
      {
        id: 'demo-camp-jan', name: 'January client workshop', status: 'draft', listId: 'demo-list-2',
        segments: [], senders: sendersAll,
        event: {
          summary: 'Client-only workshop: planning your year',
          description: 'A hands-on session for existing clients. We will map out your first 90 days together.',
          start: new Date(januaryAt(now)).toISOString(), end: new Date(januaryAt(now) + 90 * MIN).toISOString(), timeZone: tz
        },
        sendByAt: now + 2 * DAY + 17 * HOUR,
        createdAt: now - DAY, counts: { total: 0, sent: 0, pending: 0, failed: 0 }, perSender: []
      },
      {
        id: 'demo-camp-nov', name: 'November Masterclass', status: 'completed', listId: 'demo-list-1',
        segments: [], sessionId: 'demo-session-1', senders: sendersAll,
        event: {
          summary: 'Live masterclass: turning followers into clients',
          description: 'A free live masterclass with Sarah.',
          start: new Date(pastCallAt(now)).toISOString(), end: new Date(pastCallAt(now) + HOUR).toISOString(), timeZone: tz
        },
        copyVariants: [
          { id: 'A', summary: 'Live masterclass: turning followers into clients' },
          { id: 'B', summary: 'Free training: where your next clients are hiding' }
        ],
        createdAt: now - 24 * DAY, startedAt: now - 20 * DAY, completedAt: now - 15 * DAY,
        counts: counts('demo-camp-nov'), perSender: perSender('demo-camp-nov')
      }
    ];
  }

  function campaignPlan(id, now) {
    if (id === 'demo-camp-jan') {
      // At ~160 a day, 342 of 386 go out before the stop time, so the pre-send summary shows an orange warning.
      return { total: 386, dailyCapacity: 160, totalDays: 3, finishDate: isoDate(now + 3 * DAY), shortfall: 44, byDeadline: 342 };
    }
    if (id === 'demo-camp-dec') {
      var waiting = campaignRecords(now)[0].counts.pending;
      return { total: waiting, dailyCapacity: 300, totalDays: 1, finishDate: isoDate(now + DAY), shortfall: 0, byDeadline: null };
    }
    return { total: 0, dailyCapacity: 0, totalDays: 0, finishDate: null, shortfall: 0, byDeadline: null };
  }

  function funnel(t, withCall) {
    return {
      sent: t.sent, failed: t.failed, accepted: t.accepted, declined: t.declined, tentative: t.tentative, noResponse: t.noResponse,
      rsvpRate: Math.round(pct(t.sent - t.noResponse, t.sent)), acceptanceRate: Math.round(pct(t.accepted, t.sent)),
      responseRate: pct(t.accepted, t.accepted + t.tentative), failedRate: pct(t.failed, t.sent + t.failed),
      attended: withCall ? t.attended : 0, noShow: withCall ? t.noShow : 0,
      attendanceRate: withCall ? Math.round(pct(t.attended, t.accepted)) : 0
    };
  }

  function campaignStats(id, now) {
    var spec = COHORTS[id];
    if (!spec) return { stats: null, verification: null };
    var rows = cohort(id, now);
    var perSender = CONN.map(function (c) {
      var t = tally(rows.filter(function (r) { return r.connectionId === c.id; }));
      return { connectionId: c.id, sent: t.sent, failed: t.failed, accepted: t.accepted, declined: t.declined,
        tentative: t.tentative, noResponse: t.noResponse, attended: t.attended };
    });
    var variants = ['A', 'B'].map(function (v) {
      var t = tally(rows.filter(function (r) { return r.variant === v; }));
      return { id: v, sent: t.sent, failed: t.failed, accepted: t.accepted, declined: t.declined, tentative: t.tentative,
        noResponse: t.noResponse, attended: t.attended, responseRate: pct(t.accepted, t.accepted + t.tentative),
        acceptanceRate: pct(t.accepted, t.sent) };
    });
    var total = rows.length;
    var catchAll = Math.round(total * 0.03);
    var unknown = Math.round(total * 0.01);
    return {
      stats: { hasAttendance: spec.withCall, funnel: funnel(tally(rows), spec.withCall), perSender: perSender, variants: variants },
      verification: { total: total, checked: total, deliverable: total - catchAll - unknown, undeliverable: 0, doNotSend: 0,
        catchAll: catchAll, unknown: unknown, unchecked: 0,
        rates: { undeliverable: 0, catchAll: pct(catchAll, total), unknown: pct(unknown, total), unchecked: 0 } }
    };
  }

  /* ---- Campaign contacts (CRM) ---- */

  var NOTE_TEXT = {
    done: 'Booked a strategy call for Thursday.',
    todo: 'Said yes but missed the call. Send the replay.',
    contacted: 'Emailed the replay link.'
  };

  function noteFor(c, now) {
    var r = rand(c.i, 14);
    var followUp = null;
    if (c.zoom === 'attended' && c.rsvp === 'accepted' && r < 0.12) followUp = 'done';
    else if (c.rsvp === 'accepted' && c.zoom === 'didnt_join') followUp = r < 0.55 ? 'todo' : r < 0.8 ? 'contacted' : null;
    if (!followUp) return undefined;
    return { followUp: followUp, note: NOTE_TEXT[followUp], updatedAt: now - Math.round(1 + r * 90) * HOUR, updatedBy: 'Sarah' };
  }

  function crmRow(c, now) {
    var history = [];
    if (c.sentAt) {
      history.push({ status: 'needsAction', at: c.sentAt + 2 * MIN, initial: true });
      if (c.rsvp !== 'needsAction' && c.rsvp !== 'none') history.push({ status: c.rsvp, at: c.repliedAt });
    }
    var replied = c.rsvp === 'accepted' || c.rsvp === 'tentative' || c.rsvp === 'declined';
    var row = {
      key: c.person.email, email: c.person.email, name: c.person.name, company: c.person.company, phone: c.person.phone,
      walkIn: false, connectionId: c.connectionId, senderName: c.senderName, variant: c.variant,
      sendStatus: c.pending ? 'pending' : c.failed ? 'failed' : 'sent', sentAt: c.sentAt,
      eventId: c.sentAt ? 'demo-event-' + c.variant.toLowerCase() : undefined,
      sendError: c.failed ? 'The address bounced: mailbox does not exist' : undefined,
      verification: { result: rand(c.i, 15) < 0.03 ? 'catch_all' : 'deliverable', risk: 'low', reasons: [],
        checkedAt: (c.sentAt || now) - DAY },
      rsvp: c.rsvp, rsvpHistory: history,
      ghlSync: replied ? [{ at: c.repliedAt + 3 * MIN, rsvp: c.rsvp, ok: true, contactFound: true, webhook: true }] : [],
      zoom: c.zoom, note: noteFor(c, now)
    };
    if (c.durationSec) {
      row.joinedAt = c.joinedAt; row.leftAt = c.leftAt; row.durationSec = c.durationSec;
      row.attentivenessScore = c.score; row.behavior = behavior(c);
    }
    return row;
  }

  function crmSummary(rows) {
    var s = {
      people: rows.length, sent: 0, pending: 0, failed: 0,
      rsvp: { accepted: 0, declined: 0, tentative: 0, noReply: 0, none: 0 },
      zoom: { attended: 0, partial: 0, didntJoin: 0, walkIns: 0, notTracked: 0, notInvited: 0 },
      yesButDidntJoin: 0,
      followUp: { none: 0, todo: 0, contacted: 0, done: 0, open: 0 }
    };
    var ZOOM_KEY = { attended: 'attended', partial: 'partial', didnt_join: 'didntJoin', walk_in: 'walkIns', not_tracked: 'notTracked', not_invited: 'notInvited' };
    rows.forEach(function (r) {
      if (r.sendStatus === 'failed') s.failed++; else if (r.sendStatus === 'pending') s.pending++; else s.sent++;
      if (r.rsvp === 'needsAction') s.rsvp.noReply++; else s.rsvp[r.rsvp]++;
      s.zoom[ZOOM_KEY[r.zoom]]++;
      if (r.rsvp === 'accepted' && r.zoom === 'didnt_join') s.yesButDidntJoin++;
      var f = r.note ? r.note.followUp : 'none';
      s.followUp[f]++;
      if (f === 'todo' || f === 'contacted') s.followUp.open++;
    });
    return s;
  }

  var RSVP_FILTER = { accepted: 'accepted', tentative: 'tentative', declined: 'declined', no_reply: 'needsAction', none: 'none' };
  var ZOOM_ORDER = ['attended', 'partial', 'didnt_join', 'walk_in', 'not_tracked', 'not_invited'];
  var RSVP_ORDER = ['accepted', 'tentative', 'declined', 'needsAction', 'none'];

  function crm(id, params, now) {
    var camp = campaignRecords(now).filter(function (c) { return c.id === id; })[0];
    if (!camp) return null;
    var all = cohort(id, now).map(function (c) { return crmRow(c, now); });
    var q = String(params.get('q') || '').toLowerCase();
    var rsvp = String(params.get('rsvp') || '').split(',').filter(Boolean).map(function (v) { return RSVP_FILTER[v]; });
    var rows = all.filter(function (r) {
      if (q && [r.name, r.email, r.company].join(' ').toLowerCase().indexOf(q) === -1) return false;
      if (rsvp.length && rsvp.indexOf(r.rsvp) === -1) return false;
      if (params.get('zoom') && r.zoom !== params.get('zoom')) return false;
      if (params.get('send') && r.sendStatus !== params.get('send')) return false;
      if (params.get('sender') && r.connectionId !== params.get('sender')) return false;
      if (params.get('variant') && r.variant !== params.get('variant')) return false;
      if (params.get('followUp') && (r.note ? r.note.followUp : 'none') !== params.get('followUp')) return false;
      return true;
    });
    var sort = params.get('sort') || 'name';
    rows.sort(function (a, b) {
      if (sort === 'rsvp') return RSVP_ORDER.indexOf(a.rsvp) - RSVP_ORDER.indexOf(b.rsvp) || a.name.localeCompare(b.name);
      if (sort === 'zoom') return ZOOM_ORDER.indexOf(a.zoom) - ZOOM_ORDER.indexOf(b.zoom) || a.name.localeCompare(b.name);
      if (sort === 'sent') return (b.sentAt || 0) - (a.sentAt || 0);
      return a.name.localeCompare(b.name);
    });
    var offset = Math.max(0, Number(params.get('offset')) || 0);
    var limit = Math.max(1, Number(params.get('limit')) || 50);
    var session = COHORTS[id] && COHORTS[id].withCall
      ? sessionRecords(now).filter(function (s) { return s.id === camp.sessionId; })[0]
      : null;
    return {
      campaign: { id: camp.id, name: camp.name, status: camp.status, listId: camp.listId, sessionId: camp.sessionId },
      session: session ? { id: session.id, title: session.title, provider: 'Zoom', startTime: session.startTime } : null,
      summary: crmSummary(all),
      filters: { senders: CONN.map(function (c) { return { connectionId: c.id, name: c.name }; }), variants: camp.copyVariants ? ['A', 'B'] : [] },
      rows: rows.slice(offset, offset + limit), total: rows.length, offset: offset, limit: limit,
      warnings: [], hasAttendance: !!session
    };
  }

  /* ---- Invitations, statistics, team, assistant ---- */

  function invites(now) {
    return [
      { id: 'demo-invite-1', summary: 'Quick Q&A: your questions answered', listName: 'Past clients', connectionName: CONN[1].name,
        recipientCount: 151, status: 'sent', createdAt: now - 9 * DAY, batches: [] },
      { id: 'demo-invite-2', summary: 'Founders’ breakfast (in person)', listName: 'Webinar leads — this quarter', connectionName: CONN[0].name,
        recipientCount: 286, status: 'sent', createdAt: now - 17 * DAY, batches: [] }
    ];
  }

  /** Statistics for the last `days` days, counted from the campaigns' people. */
  function statsOverview(days, now) {
    var since = now - days * DAY;
    var byDay = {};
    for (var d = Math.min(days, 90) - 1; d >= 0; d--) byDay[isoDate(now - d * DAY)] = 0;
    var inPeriod = [];
    var top = [];
    var pending = 0;
    Object.keys(COHORTS).forEach(function (id) {
      var rows = cohort(id, now);
      pending += rows.filter(function (c) { return c.pending; }).length;
      var mine = rows.filter(function (c) { return c.sentAt && c.sentAt >= since; });
      mine.forEach(function (c) {
        var key = isoDate(c.sentAt);
        if (key in byDay && !c.failed) byDay[key]++;
      });
      inPeriod = inPeriod.concat(mine);
      if (!mine.length) return;
      var t = tally(mine);
      var camp = campaignRecords(now).filter(function (c) { return c.id === id; })[0];
      top.push({ id: id, name: camp.name, status: camp.status, sent: t.sent, failed: t.failed,
        failedRate: pct(t.failed, t.sent + t.failed), accepted: t.accepted, tentative: t.tentative,
        responseRate: pct(t.accepted, t.accepted + t.tentative), attended: COHORTS[id].withCall ? t.attended : 0 });
    });
    var t = tally(inPeriod);
    var callInPeriod = now - 6 * DAY >= since;
    var attendances = callInPeriod ? t.attended : 0;
    var noShows = callInPeriod ? t.noShow : 0;
    top.sort(function (a, b) { return b.accepted - a.accepted; });
    return {
      days: days, hasActivity: true,
      totals: {
        campaigns: 3, activeCampaigns: 1, invitations: t.sent, pending: pending, failed: t.failed,
        sessions: callInPeriod ? 2 : 1, attendances: attendances, noShows: noShows,
        acceptanceRate: Math.round(pct(t.accepted, t.sent)),
        responseRate: pct(t.accepted, t.accepted + t.tentative),
        attendanceRate: pct(attendances, attendances + noShows)
      },
      rsvp: { accepted: t.accepted, declined: t.declined, tentative: t.tentative, noResponse: t.noResponse },
      verification: { total: t.sent, checked: t.sent, deliverable: t.sent - Math.round(t.sent * 0.04), undeliverable: 0,
        doNotSend: 0, catchAll: Math.round(t.sent * 0.03), unknown: Math.round(t.sent * 0.01), unchecked: 0 },
      daily: Object.keys(byDay).map(function (k) { return { date: k, sent: byDay[k] }; }),
      byMailbox: CONN.map(function (c) {
        var m = tally(inPeriod.filter(function (r) { return r.connectionId === c.id; }));
        return { connectionId: c.id, name: c.name, sent: m.sent, failed: m.failed, accepted: m.accepted, declined: m.declined,
          tentative: m.tentative, noResponse: m.noResponse,
          attended: callInPeriod ? m.attended : 0, noShow: callInPeriod ? m.noShow : 0 };
      }),
      topCampaigns: top
    };
  }

  function team(now) {
    return {
      users: [
        { id: 'demo-user-1', email: 'sarah@' + DOMAIN, name: 'Sarah Bennett', role: 'owner', status: 'active', lastLoginAt: now - 20 * MIN },
        { id: 'demo-user-2', email: 'marcus@' + DOMAIN, name: 'Marcus Lee', role: 'admin', status: 'active', lastLoginAt: now - 2 * DAY },
        { id: 'demo-user-3', email: 'jo@' + DOMAIN, name: 'Jo Rivera', role: 'member', status: 'active', lastLoginAt: now - 5 * DAY },
        { id: 'demo-user-4', email: 'alex.morgan@example.org', name: 'Alex Morgan', role: 'viewer', status: 'active', lastLoginAt: now - 8 * DAY }
      ],
      invites: [
        { id: 'demo-team-invite-1', email: 'assistant@' + DOMAIN, role: 'member', invitedBy: 'sarah@' + DOMAIN, expiresAt: now + 5 * DAY }
      ],
      audit: [],
      settings: {}
    };
  }

  function advisor(now) {
    var dec = campaignStats('demo-camp-dec', now).stats.variants;
    var nov = tally(cohort('demo-camp-nov', now));
    var better = dec[1].acceptanceRate >= dec[0].acceptanceRate ? dec[1] : dec[0];
    var worse = better === dec[1] ? dec[0] : dec[1];
    return {
      analysis: {
        provider: null, createdAt: now - 2 * HOUR, days: 30, // Statistics opens on 30 days
        summary: 'Both accounts are sending without problems and your yes rate is healthy. Two small changes could get more people onto the call.',
        recommendations: [
          { id: 'demo-rec-1', state: 'open', severity: 'medium', title: 'Send the better subject line to everyone still waiting',
            rationale: 'Version ' + better.id + ' of the December invitation gets ' + better.acceptanceRate + '% Yes replies, against ' +
              worse.acceptanceRate + '% for version ' + worse.id + '.',
            impact: 'More Yes replies from the people who have not been invited yet.', actionLabel: 'Use version ' + better.id + ' for the rest',
            action: { type: 'demo' } },
          { id: 'demo-rec-2', state: 'open', severity: 'low', title: 'Follow up with people who said yes but missed the call',
            rationale: nov.noShow + ' people said yes to the November masterclass but did not join.',
            impact: 'A replay email usually brings back about a third of them.',
            link: { view: 'campaign-crm', label: 'Open Campaign contacts' } }
        ]
      },
      appendix: [], log: []
    };
  }

  /* ---- Routing ---- */

  function respond(method, url, now) {
    now = typeof now === 'number' ? now : Date.now();
    var m = String(method || 'GET').toUpperCase();
    var u = new URL(url, 'http://demo.local');
    var path = u.pathname.replace(/\/+$/, '');
    if (path.indexOf('/api/auth/') === 0) return null;
    if (m !== 'GET' && m !== 'HEAD') return { blocked: true };

    var data = route(path, u.searchParams, now);
    if (data !== undefined) return { data: clone(data) };
    // Anything else naming a sample record has no real counterpart on the server.
    if (/\/demo-/.test(path)) return { data: {} };
    return null;
  }

  function route(path, params, now) {
    var parts = path.split('/').slice(2); // e.g. ['campaigns', id, 'crm']
    var head = parts[0];
    var id = parts[1] ? decodeURIComponent(parts[1]) : '';
    var sub = parts[2] || '';

    if (head === 'connections' && !id) return { connections: connections(now) };
    if (head === 'connections' && id && !sub) {
      var conn = connections(now).filter(function (c) { return c.id === id; })[0];
      return conn ? { connection: conn } : undefined;
    }
    if (head === 'integrations') return { integrations: [] };
    if (head === 'senders' && !id) return { senders: senders(now) };
    if (head === 'deliverability' && !id) return deliverability(now);
    if (head === 'lists' && !id) return { lists: lists(now) };
    if (head === 'lists' && id && !sub) return listDetail(id, now) || undefined;
    if (head === 'knowledge' && !id) {
      return { docs: DOCS.map(function (d) { return { id: d.id, name: d.name, snippet: d.snippet, size: d.snippet.length * 9 }; }) };
    }
    if (head === 'sessions' && !id) return { sessions: sessionRecords(now) };
    if (head === 'sessions' && id && !sub) return sessionDetail(id, now) || undefined;
    if (head === 'call-setups' && !id) return callSetups(now);
    if (head === 'zoom' && id === 'accounts') return { accounts: [] };
    if (head === 'campaigns' && !id) return { campaigns: campaignRecords(now) };
    if (head === 'campaigns' && id) {
      var camp = campaignRecords(now).filter(function (c) { return c.id === id; })[0];
      if (!camp) return undefined;
      if (!sub) return { campaign: camp };
      if (sub === 'plan') return campaignPlan(id, now);
      if (sub === 'stats') return campaignStats(id, now);
      if (sub === 'crm') return crm(id, params, now);
      return undefined;
    }
    if (head === 'invites' && !id) return { invites: invites(now) };
    if (head === 'invites' && id === 'schedules') return { schedules: [] };
    if (head === 'stats' && id === 'overview') return statsOverview(Number(params.get('days')) || 30, now);
    if (head === 'team' && !id) return team(now);
    if (head === 'team' && id === 'digest') {
      return {
        settings: { enabled: true, weekday: 1, hour: 9, timeZone: localZone(), includeAdmins: false },
        recipients: ['alex.morgan@example.org']
      };
    }
    if (head === 'advisor' && !id) return advisor(now);
    return undefined;
  }

  return {
    timeZone: TIME_ZONE,
    respond: respond,
    /** Campaign contacts opens on this one: its call has results, so there is someone to follow up. */
    preferredCrmCampaignId: 'demo-camp-nov',
    BLOCKED_MESSAGE: 'This is sample data, so nothing was saved or sent. Leave sample data to work with your own account.'
  };
});
