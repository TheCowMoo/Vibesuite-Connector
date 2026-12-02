/*
 * Readable dates for the panel, the same in every browser: "Tue 3 Dec, 2:00 PM", the year only when
 * it is not this year, and an optional time-zone name ("Manila time") for the moments people act on
 * (webinar start, scheduled sends, stop times). Shared with unit tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FormatDate = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function toMs(value) {
    if (value instanceof Date) return value.getTime();
    if (typeof value === 'number') return value;
    var t = Date.parse(String(value || ''));
    return isNaN(t) ? null : t;
  }

  /**
   * Zone the panel shows times in, when set (the sample business is in New York, so a demo reads
   * the same on any computer). Otherwise the browser's own zone.
   */
  var displayZone = null;
  function setDisplayZone(zone) { displayZone = zone || null; }

  /** The zone passed in (tests pass one so results do not depend on the machine), the display zone, or the browser's. */
  function zoneOf(opts) {
    if (opts && opts.timeZone) return opts.timeZone;
    if (displayZone) return displayZone;
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch (e) {
      return 'UTC';
    }
  }

  /** Calendar parts of `ms` as seen in `zone`. */
  function partsIn(ms, zone) {
    var fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', weekday: 'short',
      year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric'
    });
    var out = {};
    fmt.formatToParts(new Date(ms)).forEach(function (p) { out[p.type] = p.value; });
    var weekday = DAYS.indexOf(out.weekday);
    return {
      year: Number(out.year), month: Number(out.month) - 1, day: Number(out.day),
      hour: Number(out.hour) % 24, minute: Number(out.minute), weekday: weekday < 0 ? 0 : weekday
    };
  }

  /** "Asia/Manila" → "Manila time"; "America/Argentina/Buenos_Aires" → "Buenos Aires time"; UTC stays UTC. */
  function zoneName(zone) {
    if (!zone || zone === 'UTC' || zone === 'Etc/UTC') return 'UTC';
    var last = zone.split('/').pop() || zone;
    return last.replace(/_/g, ' ') + ' time';
  }

  function clock(h, m) {
    var suffix = h < 12 ? 'AM' : 'PM';
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ':' + (m < 10 ? '0' : '') + m + ' ' + suffix;
  }

  function dayLabel(p, now) {
    var out = DAYS[p.weekday] + ' ' + p.day + ' ' + MONTHS[p.month];
    if (p.year !== now.year) out += ' ' + p.year;
    return out;
  }

  /**
   * Main formatter.
   * opts.zone   — append " (Manila time)".
   * opts.time   — 'auto' (default: hide 00:00), 'always', or 'never'.
   * opts.timeZone, opts.now — for tests.
   */
  function formatDateTime(value, opts) {
    opts = opts || {};
    // "2026-12-02" is a calendar day, not midnight UTC: show that day with no time or zone,
    // whatever the viewer's zone (otherwise it reads "8:00 AM" in Manila or the day before in New York).
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      var day = partsIn(Date.parse(value + 'T12:00:00Z'), 'UTC');
      var nowYear = partsIn(opts.now !== undefined ? opts.now : Date.now(), zoneOf(opts)).year;
      return dayLabel(day, { year: nowYear });
    }
    var ms = toMs(value);
    if (ms === null || !ms) return value === undefined || value === null ? '' : String(value);
    var zone = zoneOf(opts);
    var p = partsIn(ms, zone);
    var now = partsIn(opts.now !== undefined ? opts.now : Date.now(), zone);
    var out = dayLabel(p, now);
    var mode = opts.time || 'auto';
    var showTime = mode === 'always' || (mode === 'auto' && (p.hour || p.minute));
    if (showTime) out += ', ' + clock(p.hour, p.minute);
    if (opts.zone && showTime) out += ' (' + zoneName(zone) + ')';
    return out;
  }

  function formatDate(value, opts) {
    var o = {};
    for (var k in opts || {}) o[k] = opts[k];
    o.time = 'never';
    return formatDateTime(value, o);
  }

  function formatTime(value, opts) {
    var ms = toMs(value);
    if (ms === null) return '';
    var p = partsIn(ms, zoneOf(opts));
    return clock(p.hour, p.minute);
  }

  /** "2:00 – 3:30 PM" style range for an event on one day, with the date in front. */
  function formatRange(start, end, opts) {
    var s = toMs(start);
    var e = toMs(end);
    if (s === null) return '';
    var o = {};
    for (var k in opts || {}) o[k] = opts[k];
    var zoneWanted = o.zone;
    o.zone = false;
    o.time = 'always';
    var head = formatDateTime(s, o);
    if (e === null) return head + (zoneWanted ? ' (' + zoneName(zoneOf(opts)) + ')' : '');
    var zone = zoneOf(opts);
    var sameDay = formatDate(s, { timeZone: zone, now: o.now }) === formatDate(e, { timeZone: zone, now: o.now });
    var tail = sameDay ? formatTime(e, { timeZone: zone }) : formatDateTime(e, { timeZone: zone, time: 'always', now: o.now });
    return head + ' – ' + tail + (zoneWanted ? ' (' + zoneName(zone) + ')' : '');
  }

  function currentZoneName(opts) { return zoneName(zoneOf(opts)); }

  return {
    formatDateTime: formatDateTime,
    formatDate: formatDate,
    formatTime: formatTime,
    formatRange: formatRange,
    zoneName: zoneName,
    currentZoneName: currentZoneName,
    currentZone: function () { return zoneOf(); },
    setDisplayZone: setDisplayZone
  };
});
