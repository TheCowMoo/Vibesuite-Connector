/*
 * "What happened to this person?" — one ordered story per campaign contact:
 * checked → invited → replied → passed to Vibesuite → joined the call.
 * Answers the usual support question ("why didn't X get it?") without reading logs.
 * Pure: takes a Campaign contacts row and returns steps. Shared with unit tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ContactTimeline = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var RSVP = { accepted: 'Yes', declined: 'No', tentative: 'Maybe', needsAction: 'No reply' };

  function toMs(v) {
    if (typeof v === 'number') return v;
    var t = Date.parse(String(v || ''));
    return isNaN(t) ? undefined : t;
  }

  function minutes(sec) {
    var m = Math.round((sec || 0) / 60);
    return m < 1 ? 'under a minute' : m + ' min';
  }

  /** Plain words for the failures people actually hit. */
  function explainError(raw) {
    var e = String(raw || '');
    if (/invalid_grant|token has been expired|revoked/i.test(e)) return 'Google access expired. Reconnect this Google account, then send again.';
    if (/service account/i.test(e)) return e;
    if (/quota|rate ?limit|429/i.test(e)) return 'Google was sending too fast and asked us to wait. It is retried automatically.';
    if (/401|unauthori[sz]ed/i.test(e)) return 'Vibesuite rejected the sign-in. Check the Vibesuite token on this Google account.';
    if (/404|not found/i.test(e)) return 'Vibesuite could not find the contact or appointment.';
    if (/timeout|ECONN|ETIMEDOUT|network/i.test(e)) return 'Vibesuite did not answer in time. It is retried automatically.';
    if (/5\d\d/.test(e)) return 'Vibesuite had a problem on their side. It is retried automatically.';
    return e ? e.replace(/\bGoHighLevel\b|\bGHL\b/g, 'Vibesuite') : 'Unknown error.';
  }

  var VERIFY = {
    deliverable: ['ok', 'Email address checked', 'The mailbox exists.'],
    catch_all: ['warn', 'Email address checked', 'The domain accepts everything, so the mailbox could not be confirmed.'],
    unknown: ['warn', 'Email address checked', 'The check could not confirm this mailbox.'],
    undeliverable: ['bad', 'Email address checked', 'The mailbox does not exist, so this person was skipped.'],
    do_not_send: ['bad', 'Email address checked', 'Marked do-not-send, so this person was skipped.']
  };

  /**
   * @returns Array<{ at?: number, tone: 'ok'|'warn'|'bad'|'neutral', title: string, detail?: string }>
   */
  function buildContactTimeline(row) {
    row = row || {};
    var steps = [];

    if (row.walkIn) {
      steps.push({ tone: 'neutral', title: 'Not on the invite list', detail: 'This person joined the call without being invited by this campaign.' });
    }

    if (row.verification && VERIFY[row.verification.result]) {
      var v = VERIFY[row.verification.result];
      steps.push({ at: row.verification.checkedAt, tone: v[0], title: v[1], detail: v[2] });
    }

    if (!row.walkIn) {
      if (row.sendStatus === 'sent') {
        steps.push({
          at: row.sentAt, tone: 'ok', title: 'Invitation sent',
          detail: [row.senderName ? 'From ' + row.senderName : '', row.variant ? 'version ' + row.variant : ''].filter(Boolean).join(', ') || undefined
        });
      } else if (row.sendStatus === 'failed') {
        steps.push({ at: row.sentAt, tone: 'bad', title: "Invitation didn't go through", detail: explainError(row.sendError) });
      } else {
        steps.push({ tone: 'neutral', title: 'Waiting to be invited', detail: 'In the queue. It goes out in a later round or when the account has room today.' });
      }
    }

    var history = (row.rsvpHistory || []).slice().sort(function (a, b) { return a.at - b.at; });
    history.forEach(function (h) {
      if (h.initial && h.status === 'needsAction') return; // "tracking started, no reply" is noise
      var word = RSVP[h.status] || h.status;
      steps.push({
        at: h.at,
        tone: h.status === 'declined' ? 'warn' : h.status === 'needsAction' ? 'neutral' : 'ok',
        title: h.initial ? 'Reply was ' + word + ' when tracking began' : 'Replied ' + word
      });
    });
    if (row.sendStatus === 'sent' && !history.some(function (h) { return h.status !== 'needsAction'; })) {
      steps.push({ tone: 'neutral', title: 'No reply yet' });
    }

    (row.ghlSync || []).slice().sort(function (a, b) { return a.at - b.at; }).forEach(function (g) {
      var word = RSVP[g.rsvp] || g.rsvp;
      if (!g.ok) {
        steps.push({ at: g.at, tone: 'bad', title: 'Vibesuite update failed (' + word + ')', detail: explainError(g.error) });
        return;
      }
      if (g.contactFound === false) {
        steps.push({
          at: g.at, tone: g.webhook ? 'warn' : 'bad', title: 'No Vibesuite contact for ' + word,
          detail: 'No contact with this email exists in Vibesuite, so no tags were added.' + (g.webhook ? ' The reply webhook was still sent.' : '')
        });
        return;
      }
      var how = [];
      if (g.contactFound) how.push('contact tagged');
      if (g.webhook) how.push('webhook sent');
      steps.push({ at: g.at, tone: 'ok', title: 'Vibesuite updated (' + word + ')', detail: how.length ? how.join(', ').replace(/^./, function (c) { return c.toUpperCase(); }) + '.' : undefined });
    });

    if (row.zoom === 'attended' || row.zoom === 'partial' || row.zoom === 'walk_in') {
      steps.push({
        at: toMs(row.joinedAt),
        tone: row.zoom === 'partial' ? 'warn' : 'ok',
        title: row.zoom === 'partial' ? 'Dropped in briefly' : 'Joined the call',
        detail: row.durationSec ? 'Stayed ' + minutes(row.durationSec) + '.' : undefined
      });
    } else if (row.zoom === 'didnt_join') {
      steps.push({ tone: 'warn', title: "Didn't join the call" });
    }

    // Timed steps in time order; untimed ones keep their place after the step before them.
    var lastAt = -Infinity;
    steps.forEach(function (s, i) {
      s._order = typeof s.at === 'number' ? s.at : lastAt;
      s._i = i;
      if (typeof s.at === 'number') lastAt = s.at;
    });
    steps.sort(function (a, b) { return a._order - b._order || a._i - b._i; });
    steps.forEach(function (s) { delete s._order; delete s._i; });
    return steps;
  }

  return { buildContactTimeline: buildContactTimeline, explainError: explainError };
});
