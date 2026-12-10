/*
 * Plain-language explanations for every number the panel shows.
 *
 * The panel adds a small "i" next to any table header or stat label whose text matches an entry
 * here, so a new table gets its explanations without extra code. Labels are matched after
 * lower-casing and dropping anything in brackets or after a "·" (e.g. "invited (4.5% replied)"
 * matches "invited"). Used by the panel and its unit tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StatHelp = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var ENTRIES = [
    // ---- Invitations and replies ----
    [/^(copy|version)$/, 'Which version of your invite (subject and description) these people received. Everyone is split evenly across the versions, so you can compare them fairly.'],
    [/^(sent|invited|invitations sent|invites sent)$/, 'How many invitations actually went out. People still waiting in the queue are not counted yet.'],
    [/^(yes|said yes|accepted)$/, 'People who clicked Yes on the calendar invite.'],
    [/^(no|said no|declined)$/, 'People who clicked No on the calendar invite.'],
    [/^maybe$/, 'People who clicked Maybe on the calendar invite.'],
    [/^no reply$/, 'Received the invite but have not clicked Yes, No or Maybe. Most people never click on a calendar invite, so this number is normally the biggest. It does not mean they did not see it.'],
    [/^(rsvp %|replied|replied %|rsvp rate)$/, 'Of the invitations sent, the share that got any answer at all. Formula: (Yes + No + Maybe) ÷ Sent.'],
    [/^(accept %|said yes %|acceptance rate)$/, 'Of the invitations sent, the share that said Yes. Formula: Yes ÷ Sent.'],
    [/^(yes %|yes rate)$/, 'Of the people who showed interest, how many firmly committed. Formula: Yes ÷ (Yes + Maybe). The goal is above 70% (green). 50 to 70% is amber, below 50% is red. With only a few replies this can swing a lot, so compare versions once more people have answered.'],
    [/^(fail %|failed %|failed|failed to send|didn't go through)$/, 'Invitations that could not be sent, for example because a sending limit was hit or the address was rejected. As a share: Failed ÷ (Sent + Failed). Anything above 0 is worth a look.'],
    [/^(still waiting|pending)$/, 'People in the audience who have not been sent their invite yet. They go out as each account’s daily sending limit allows.'],
    [/^people$/, 'Everyone in this campaign’s audience.'],
    [/^people reached$/, 'The total number of people across every invitation sent.'],
    [/^last sent$/, 'When the most recent invitation went out.'],

    // ---- Attendance ----
    [/^(showed up|attended|attendances)$/, 'People who joined the live call, matched by email from the Zoom report. This fills in once the call has been synced on the Calls page.'],
    [/^(no-show|no-shows|didn't show)$/, 'People who were expected but never joined the call. In campaign numbers, that means they said Yes or Maybe and did not join.'],
    [/^attendance$/, 'The share of invited people who joined the call. Formula: Attended ÷ Invited.'],
    [/^brief visits?$/, 'Joined the call but left before the minimum time, so they are counted separately from Attended.'],
    [/^walk-ins?$/, 'Joined the call but were not on the invite list, for example someone who was forwarded the link.'],
    [/^not tracked$/, 'Attendance is not known for these people yet, usually because the call has not been synced or is not linked to this campaign.'],
    [/^open follow-ups$/, 'People you marked for follow-up who are not marked Done yet.'],
    [/^calls$/, 'Calls and webinars added on this page.'],
    [/^results ready$/, 'Calls whose attendance has been pulled from Zoom and is ready to send.'],

    // ---- Email verification ----
    [/^(checked|checked of .*)$/, 'Addresses that went through the mailbox check before sending, out of everyone in the audience.'],
    [/^deliverable$/, 'The mailbox check confirmed the address exists and can receive email.'],
    [/^(excluded|undeliverable \/ do-not-send)$/, 'Addresses that are skipped because the check found they do not exist or are on a do-not-send list. Skipping them protects your sending reputation.'],
    [/^catch-all \/ unknown$/, 'The check could not confirm these addresses: either the domain accepts every address, or it did not answer. They are still sent to.'],
    [/^unchecked$/, 'Addresses that have not been through the mailbox check.'],

    // ---- Sending domains ----
    [/^domains$/, 'The sending domains (the part after @) of your linked Google accounts.'],
    [/^healthy$/, 'The domain passes every check: its sending records (SPF, DKIM, DMARC, MX) are set up and it is not on a spam blocklist.'],
    [/^needs attention$/, 'Something in the domain setup could hurt delivery. Open the domain to see what to fix.'],
    [/^critical$/, 'A serious problem, such as missing sending records or the domain being on a spam blocklist. Invites are likely to land in spam or be blocked, so fix this before sending more.'],
    [/^not checked$/, 'This domain has not been checked yet.'],
    [/^managed by google$/, 'Gmail addresses: Google handles the domain setup, so there is nothing to fix.'],

    // ---- Accounts, plan and campaigns ----
    [/^(sending account|account|sender)$/, 'The Google account the invitations were sent from.'],
    [/^active$/, 'Google accounts that are connected and working.'],
    [/^awaiting google$/, 'Added, but the Google sign-in has not been finished yet.'],
    [/^disconnected$/, 'Google access was removed or expired. Reconnect the account to start syncing again.'],
    [/^total$/, 'All linked Google accounts.'],
    [/^invitations this month$/, 'Invitations sent this month, against your plan’s monthly limit.'],
    [/^sending accounts$/, 'Linked Google accounts, against your plan’s limit.'],
    [/^team members$/, 'People in this workspace, against your plan’s limit.'],
    [/^active campaigns$/, 'Campaigns currently sending, against how many your plan can run at once.'],
    [/^lists$/, 'Contact lists you have uploaded.'],
    [/^sorted$/, 'Lists that have been sorted into groups, which a campaign needs before it can use them.']
  ];

  /** Lower-case, drop "(…)" and anything after "·", collapse spaces. */
  function normalize(text) {
    return String(text == null ? '' : text)
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .split('·')[0]
      .replace(/[‘’]/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  /** The explanation for a label, or null when the label needs none. */
  function helpFor(label) {
    var key = normalize(label);
    if (!key) return null;
    for (var i = 0; i < ENTRIES.length; i++) {
      if (ENTRIES[i][0].test(key)) return ENTRIES[i][1];
    }
    return null;
  }

  return { helpFor: helpFor, normalize: normalize, ENTRIES: ENTRIES };
});
