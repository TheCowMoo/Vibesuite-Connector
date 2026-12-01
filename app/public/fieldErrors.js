/*
 * Maps server validation details ({ "event.start": ["Required"] }) onto the form inputs that caused
 * them, in plain words, so a rejected form highlights the field instead of showing a vague toast.
 * Pure; the panel does the DOM work. Shared with unit tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FieldErrors = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var RULES = [
    [/^required$/i, 'This is required.'],
    [/^expected (string|number|boolean|object|array), received (undefined|null)$/i, 'This is required.'],
    [/^expected number, received (nan|string)$/i, 'Enter a number.'],
    [/^expected integer, received float$/i, 'Enter a whole number.'],
    [/^string must contain at least 1 character/i, 'This can\'t be empty.'],
    [/^string must contain at least (\d+) character/i, 'Use at least $1 characters.'],
    [/^string must contain at most (\d+) character/i, 'Use $1 characters or fewer.'],
    [/^number must be greater than or equal to (\S+)/i, 'Use $1 or more.'],
    [/^number must be greater than (\S+)/i, 'Use more than $1.'],
    [/^number must be less than or equal to (\S+)/i, 'Use $1 or less.'],
    [/^number must be less than (\S+)/i, 'Use less than $1.'],
    [/^array must contain at least 1 element/i, 'Pick at least one.'],
    [/^invalid enum value/i, 'Pick one of the options.'],
    [/^invalid email/i, 'Enter a valid email address.'],
    [/^invalid url/i, 'Enter a full link, starting with https://.'],
    [/must be an http\(s\) link/i, 'Enter a full link, starting with https://.'],
    [/^invalid date/i, 'Enter a valid date and time.']
  ];

  function friendlyFieldMessage(raw) {
    var msg = String(raw || '').trim();
    for (var i = 0; i < RULES.length; i++) {
      var m = msg.match(RULES[i][0]);
      if (m) return RULES[i][1].replace('$1', m[1] === undefined ? '' : m[1]);
    }
    if (!msg) return 'Check this field.';
    msg = msg.charAt(0).toUpperCase() + msg.slice(1);
    return /[.!?]$/.test(msg) ? msg : msg + '.';
  }

  /**
   * @param details server details: { "dotted.path": string[] | string }
   * @param map     { "dotted.path" or prefix: inputId }. "event" matches "event.start" unless
   *                "event.start" is mapped itself; the longest mapped prefix wins.
   * @returns { fields: [{ id, message }], unmatched: string[] } — one entry per input, in map order.
   */
  function resolveFieldErrors(details, map) {
    var fields = [];
    var seen = {};
    var unmatched = [];
    if (!details || typeof details !== 'object') return { fields: fields, unmatched: unmatched };
    var keys = Object.keys(map || {});

    Object.keys(details).forEach(function (path) {
      var raw = details[path];
      var first = Array.isArray(raw) ? raw[0] : raw;
      var best = null;
      keys.forEach(function (k) {
        if (path === k || path.indexOf(k + '.') === 0) {
          if (best === null || k.length > best.length) best = k;
        }
      });
      if (best === null) {
        unmatched.push(friendlyFieldMessage(first));
        return;
      }
      var id = map[best];
      if (seen[id]) return;
      seen[id] = true;
      fields.push({ id: id, message: friendlyFieldMessage(first), order: keys.indexOf(best) });
    });

    fields.sort(function (a, b) { return a.order - b.order; });
    return {
      fields: fields.map(function (f) { return { id: f.id, message: f.message }; }),
      unmatched: unmatched
    };
  }

  return { friendlyFieldMessage: friendlyFieldMessage, resolveFieldErrors: resolveFieldErrors };
});
