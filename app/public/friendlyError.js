/* Turns raw API errors into plain-language messages for the panel. Shared with unit tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FriendlyError = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var SESSION_ENDED = 'Your session has ended. Please sign in again.';
  var VIEW_ONLY = 'You have view-only access in this workspace. Ask a workspace admin to make this change.';
  var NO_PERMISSION = 'You don\'t have permission to do that. Ask a workspace owner or admin.';
  var SERVER_TROUBLE = 'Something went wrong on our side. Nothing was lost; please try again in a minute.';
  var OFFLINE = 'We couldn\'t reach the server. Check your internet connection and try again.';
  var FORM_PROBLEM = 'Some of the information in this form is missing or not valid. Check it and try again.';

  // Exact server messages that are too technical to show as they are.
  var EXACT = {
    'not authenticated': SESSION_ENDED,
    'insufficient role': NO_PERMISSION,
    'viewer access is read-only': VIEW_ONLY,
    'no active workspace': 'Your account isn\'t set up yet. Contact our team and we\'ll sort it out.',
    'cross-origin request rejected': 'This request was blocked for your security. Reload the page and try again.',
    'internal error': SERVER_TROUBLE,
    'redis unavailable': SERVER_TROUBLE,
    'send a JSON object': FORM_PROBLEM,
    'invalid': FORM_PROBLEM,
    'connectionId is required': 'Choose a Google account first.',
    'googleCalendarId is required': 'Enter the Google Calendar ID.',
    'missing code or state': 'That sign-in didn\'t finish. Please try connecting again.',
    'invalid or expired state': 'That sign-in link expired. Please try connecting again.',
    'no refresh token returned; re-authorize with prompt=consent':
      'Google didn\'t grant ongoing access. Remove the app from your Google account permissions, then connect again.',
    'list has no segmentation result — run Segment first': 'Sort this list into groups first.',
    'zoomAuthMode must be "s2s" or "user"': 'Choose how to connect Zoom.',
    'sessionType must be meeting or webinar': 'Choose whether this is a meeting or a webinar.',
    'server-to-server needs Zoom accountId, clientId and clientSecret':
      'Enter the Zoom Account ID, Client ID and Client Secret.',
    'timeZone is required when start/end have no time-zone offset': 'Choose a time zone for this event.',
    'event end must be after start': 'The end time must be after the start time.',
    'emails must be a non-empty array': 'Add at least one email address.',
    'invalid email or password': 'That email and password don\'t match. Try again or reset your password.',
    'token is required': 'This link is incomplete. Open the full link from your email again.',
    'token and password are required': 'Enter a password. If this keeps happening, open the full link from your email again.',
    'token and newPassword are required': 'Enter a new password. If this keeps happening, open the full link from your email again.',
    'currentPassword and newPassword are required': 'Enter your current password and a new password.',
    'confirmPassword is required': 'Type your password again to confirm it.',
    'logoUrl must be an http(s) URL': 'The logo address must start with http:// or https://.',
    'expiresInHours must be between 1 and 720': 'Links can last between 1 hour and 30 days.',
    'workspaceId or workspaceSlug is required': 'Choose a workspace.',
    'followUp must be none, todo, contacted or done': 'Choose a follow-up status.'
  };

  function sentence(text) {
    var s = String(text).trim();
    if (!s) return s;
    s = s.charAt(0).toUpperCase() + s.slice(1);
    return /[.!?]$/.test(s) ? s : s + '.';
  }

  // A camelCase identifier (e.g. "personKey", "totalBytes") means the message was written for developers.
  function looksTechnical(text) {
    return /\b[a-z]+[A-Z][A-Za-z]*\b/.test(text) || /^invalid\b/i.test(text) || /\bmust be (an? )?(JSON|integer|array|string)\b/.test(text);
  }

  /**
   * @param {number} status HTTP status (0 for a network failure)
   * @param {string} raw    the server's `error` field or statusText
   * @param {{ role?: string }} [ctx]
   */
  function friendlyError(status, raw, ctx) {
    var message = raw == null ? '' : String(raw).trim();
    var role = ctx && ctx.role;

    if (status === 0) return OFFLINE;
    if (status === 401 && (!message || message === 'not authenticated')) return SESSION_ENDED;
    if (status === 403 && role === 'viewer' && (message === 'insufficient role' || !message)) return VIEW_ONLY;
    if (Object.prototype.hasOwnProperty.call(EXACT, message)) return EXACT[message];
    if (status >= 500 || !message) return SERVER_TROUBLE;

    var notFound = /^([a-z][a-z -]*) not found( or expired)?$/i.exec(message);
    if (notFound) {
      var thing = notFound[1].toLowerCase() === 'not' ? 'that' : notFound[1].toLowerCase();
      if (thing === 'connection') thing = 'Google account';
      return 'We couldn\'t find that ' + (thing === 'that' ? 'item' : thing) +
        '. It may have been deleted' + (notFound[2] ? ' or expired' : '') + '.';
    }
    if (message === 'not found') return 'We couldn\'t find that. It may have been deleted.';

    if (looksTechnical(message)) return FORM_PROBLEM;
    return brand(sentence(message));
  }

  /** Clients know the CRM as Vibesuite; server messages may still say GHL or GoHighLevel. */
  function brand(text) {
    return String(text).replace(/\bGoHighLevel\b|\bGHL\b/g, 'Vibesuite');
  }

  return {
    friendlyError: friendlyError,
    brand: brand,
    SESSION_ENDED: SESSION_ENDED,
    VIEW_ONLY: VIEW_ONLY,
    OFFLINE: OFFLINE,
    SERVER_TROUBLE: SERVER_TROUBLE,
    FORM_PROBLEM: FORM_PROBLEM
  };
});
