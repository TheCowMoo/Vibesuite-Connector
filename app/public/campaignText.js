/*
 * Campaign wording that several panel screens share: account split, sending rounds, and relative
 * times. Pulled out of app.js so it can be unit-tested and stays identical everywhere it appears.
 * Pure. Shared with unit tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CampaignText = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  /**
   * Whole-number percentage per enabled sender that always adds up to 100 (largest remainder).
   * `share` is a relative weight, so old campaigns stored as 1 / 2 / 1 still describe 25 / 50 / 25.
   * Kept in step with `sharePercents()` on the server.
   */
  function sharePercents(senders) {
    var active = (senders || []).filter(function (s) { return s && s.enabled; });
    var out = {};
    if (!active.length) return out;
    var weights = active.map(function (s) {
      var n = Number(s.share);
      return Number.isFinite(n) ? Math.max(0, n) : 1;
    });
    if (!weights.some(function (w) { return w > 0; })) {
      weights = active.map(function () { return 1; });
    }
    var sum = weights.reduce(function (a, w) { return a + w; }, 0);
    var raw = weights.map(function (w) { return (w / sum) * 100; });
    var whole = raw.map(function (v) { return Math.floor(v); });
    var left = 100 - whole.reduce(function (a, n) { return a + n; }, 0);
    var order = raw.map(function (v, i) { return { i: i, frac: v - Math.floor(v) }; })
      .filter(function (item) { return weights[item.i] > 0; })
      .sort(function (a, b) { return b.frac - a.frac || a.i - b.i; });
    for (var k = 0; left > 0 && order.length; k++) {
      whole[order[k % order.length].i] += 1;
      left -= 1;
    }
    active.forEach(function (s, i) { out[s.connectionId] = whole[i]; });
    return out;
  }

  function splitLabel(senders) {
    var active = (senders || []).filter(function (s) { return s && s.enabled; });
    if (!active.length) return 'no sending accounts';
    if (active.length === 1) return 'one account';
    var percents = sharePercents(senders);
    var values = active.map(function (s) { return percents[s.connectionId] || 0; });
    // A three-way equal split rounds to 34 / 33 / 33; one point of spread is still even.
    if (Math.min.apply(null, values) > 0 && Math.max.apply(null, values) - Math.min.apply(null, values) <= 1) {
      return 'split evenly';
    }
    return values.length <= 3 ? 'custom split ' + values.join(' / ') : 'custom split';
  }

  /* Sending in rounds: one description shared by the builder, the rounds dialog and the detail view. */
  var ROUNDS_OFF_TEXT = 'Off: each account sends up to its Max per day, every day, until everyone is invited.';

  function roundsSizeLabel(mode, variants) {
    if (variants <= 1) return 'People per account, each round';
    return mode === 'per_variant' ? 'People per version, each round' : 'People per account, each round (all versions)';
  }

  function roundsWaitText(hours) {
    return hours > 0
      ? 'then waits ' + hours + ' hour' + (hours === 1 ? '' : 's') + ' before the next round'
      : 'then starts the next round right away';
  }

  /** e.g. "Each account invites up to 300 people, then waits 24 hours before the next round." */
  function roundsDescription(mode, size, variants, hours) {
    var who;
    if (variants <= 1) {
      who = 'Each account invites up to ' + size + ' people';
    } else if (mode === 'per_variant') {
      who = 'Each account sends each of the ' + variants + ' versions to up to ' + size + ' people (up to ' +
        (size * variants) + ' in total)';
    } else {
      who = 'Each account invites up to ' + size + ' people, shared across ' + variants + ' versions';
    }
    return who + ', ' + roundsWaitText(hours) + '.';
  }

  /** "just now", "5 min ago", "3 hr ago", "2 days ago"; older than 30 days uses `olderThanMonth(ts)`. */
  function timeAgo(ts, now, olderThanMonth) {
    var s = Math.round(((now === undefined ? Date.now() : now) - ts) / 1000);
    if (s < 60) return 'just now';
    var m = Math.round(s / 60);
    if (m < 60) return m + ' min ago';
    var h = Math.round(m / 60);
    if (h < 24) return h + ' hr ago';
    var d = Math.round(h / 24);
    if (d < 30) return d + ' day' + (d === 1 ? '' : 's') + ' ago';
    return olderThanMonth ? olderThanMonth(ts) : new Date(ts).toISOString().slice(0, 10);
  }

  /** "in 3 hours", "5 minutes ago", "now" — for times either side of now. */
  function timeFromNow(ts, now) {
    var diff = ts - (now === undefined ? Date.now() : now);
    var minutes = Math.round(Math.abs(diff) / 60000);
    if (minutes < 1) return 'now';
    var text;
    if (minutes < 60) text = minutes + (minutes === 1 ? ' minute' : ' minutes');
    else if (minutes < 1440) {
      var hours = Math.round(minutes / 60);
      text = hours + (hours === 1 ? ' hour' : ' hours');
    } else {
      var days = Math.round(minutes / 1440);
      text = days + (days === 1 ? ' day' : ' days');
    }
    return diff > 0 ? 'in ' + text : text + ' ago';
  }

  return {
    sharePercents: sharePercents,
    splitLabel: splitLabel,
    ROUNDS_OFF_TEXT: ROUNDS_OFF_TEXT,
    roundsSizeLabel: roundsSizeLabel,
    roundsWaitText: roundsWaitText,
    roundsDescription: roundsDescription,
    timeAgo: timeAgo,
    timeFromNow: timeFromNow
  };
});
