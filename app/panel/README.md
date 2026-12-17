# Panel source

The control panel's script, one file per area. `npm run build:panel` joins them, in file-name
order, into `public/app.js`, which is the file the browser loads.

**Edit these files, not `public/app.js`.** Then run `npm run build:panel` and commit both. The unit
tests fail if `public/app.js` does not match these files.

The files share one scope: together they are a single script, wrapped in one function that opens in
`01-…` and closes in `18-init.js`. A function defined in one file can be called from any other, and
a file is not valid JavaScript on its own. Nothing is added between the files when they are joined.

| File | What lives there |
| --- | --- |
| `01-core-editors-help-errors.js` | Shared helpers, rich-text editors, hover help, inline field errors |
| `02-navigation-and-google-accounts.js` | Page navigation, icons, the Google accounts page and its wizard |
| `03-automations.js` | RSVP automations and the account card actions |
| `04-invitations.js` | One-off invitations |
| `05-calls-and-after-call-setups.js` | Calls list and after-call setups |
| `06-new-call-and-after-call-actions.js` | Adding a call, result webhooks, after-call actions and Zoom accounts |
| `07-settings.js` | Settings page |
| `08-lists.js` | Contact lists, documents and email verification |
| `09-ai-settings-and-dialogs.js` | AI settings and the shared confirm/alert dialogs |
| `10-sign-in-and-team.js` | Sign-in, workspaces, team and the weekly results email |
| `11-senders-and-deliverability.js` | Sending limits and domain reputation |
| `12-campaigns.js` | Campaign list and cards |
| `13-campaign-rounds-and-builder.js` | Sending in rounds, the campaign builder and campaign detail |
| `14-campaign-contacts.js` | Campaign contacts: filters, table, timeline and notes |
| `15-campaign-copy-and-stats.js` | Campaign stats, copy versions, Copy Coach and the Begin sending check |
| `16-advisor-and-tour.js` | Advisor, "How it works" and the guided tour |
| `17-statistics.js` | Statistics and export |
| `18-init.js` | Start-up |
