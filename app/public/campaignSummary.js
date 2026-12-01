/*
 * The "about to send" summary shown before Begin sending. One click starts real invitations, so the
 * operator sees who, how many, from which accounts, when, and anything that looks wrong, first.
 * Pure: the panel passes in names and the plan it already fetched. Shared with unit tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CampaignSummary = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }

  function listText(items) {
    if (!items.length) return '';
    if (items.length === 1) return items[0];
    return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
  }

  /**
   * @param c   campaign record
   * @param ctx { plan, listName, senderNames: string[], sessionTitle, zoomHost, now, fmt(ms) → text }
   * @returns { title, okLabel, rows: [label, value][], warnings: string[], blocked: boolean }
   */
  function buildSendSummary(c, ctx) {
    ctx = ctx || {};
    var fmt = ctx.fmt || function (v) { return String(v); };
    var now = ctx.now !== undefined ? ctx.now : Date.now();
    var plan = ctx.plan || {};
    var total = typeof plan.total === 'number' ? plan.total : 0;
    var rows = [];
    var warnings = [];

    var audience = (ctx.listName || 'Unknown list') +
      (c.segments && c.segments.length ? ' — ' + listText(c.segments.slice()) : ' — everyone on the list');
    rows.push(['Who', audience]);
    rows.push(['How many', total ? plural(total, 'person', 'people') : 'Nobody yet']);

    var event = c.event || {};
    rows.push(['Invitation', event.summary || '(no title)']);
    if (event.start) rows.push(['Event time', fmt(event.start)]);

    var senders = (ctx.senderNames || []).filter(Boolean);
    rows.push(['Sent from', senders.length ? listText(senders) : 'No Google account is turned on']);

    var variants = c.copyVariants && c.copyVariants.length > 1 ? c.copyVariants.length : 0;
    if (variants) rows.push(['A/B test', plural(variants, 'version') + ', split evenly']);

    if (c.eventBatchSize) {
      var hours = c.batchDelayMinutes ? Math.round((c.batchDelayMinutes / 60) * 10) / 10 : 0;
      rows.push(['Rounds', 'Up to ' + c.eventBatchSize + ' per round' + (hours ? ', ' + hours + ' h apart' : '')]);
    }

    if (plan.finishDate && total) {
      var pace = plan.dailyCapacity ? 'about ' + plan.dailyCapacity + ' a day, ' : '';
      rows.push(['Pace', pace + 'done by ' + fmt(plan.finishDate)]);
    }
    if (c.sendByAt) rows.push(['Stops at', fmt(c.sendByAt)]);
    if (ctx.sessionTitle) rows.push(['Webinar', ctx.sessionTitle]);
    if (ctx.zoomHost) rows.push(['Zoom host', ctx.zoomHost]);

    // Anything that would make the operator stop and look.
    var blocked = false;
    if (!total) {
      warnings.push('Nobody in this audience is ready to invite. Check the list, the groups you picked, or whether everyone was already invited.');
      blocked = true;
    }
    if (!senders.length) {
      warnings.push('No Google account is turned on for this campaign, so nothing can send.');
      blocked = true;
    }
    var startMs = event.start ? Date.parse(event.start) : NaN;
    if (!isNaN(startMs) && startMs < now) {
      warnings.push('The event time is in the past. People will be invited to something that has already happened.');
    }
    if (c.sendByAt && c.sendByAt < now) {
      warnings.push('The stop time has already passed, so sending would stop straight away.');
    }
    if (plan.shortfall > 0 && total) {
      warnings.push('At this pace only ' + (total - plan.shortfall) + ' of ' + total + ' people will be invited before the stop time.');
    }
    if (!isNaN(startMs) && plan.finishDate && Date.parse(plan.finishDate) > startMs) {
      warnings.push('Sending is expected to finish after the event starts. Add a Google account or raise the daily limits.');
    }
    if (c.includeAlreadyInvited) {
      warnings.push('This includes people who were already invited from this list, so some will get a second invitation.');
    }
    if (c.status === 'scheduled' && c.scheduledStartAt && c.scheduledStartAt > now) {
      warnings.push('This campaign is scheduled for ' + fmt(c.scheduledStartAt) + '. Beginning now skips the schedule.');
    }

    return {
      title: blocked ? 'This campaign can’t send yet' : 'Ready to send to ' + plural(total, 'person', 'people') + '?',
      okLabel: blocked ? '' : 'Send ' + plural(total, 'invitation'),
      rows: rows,
      warnings: warnings,
      blocked: blocked
    };
  }

  return { buildSendSummary: buildSendSummary };
});
