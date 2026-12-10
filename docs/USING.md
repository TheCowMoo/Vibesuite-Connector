# Using the Panel

> Operator guide: what each part of the panel is for, how to send invitations and campaigns, and how to
> read the numbers. For design decisions and the Redis key map see [`architecture.md`](architecture.md);
> for deploy and server operations see [`DEPLOYMENT.md`](DEPLOYMENT.md) and [`runbook.md`](runbook.md).

## The 60-second model

Five objects, one of which is a job:

| UI | What it actually is | Why it exists |
|---|---|---|
| **Google accounts** | A connected calendar **and** a sending mailbox, with its own limits | Creates the calendar events and receives the RSVP updates |
| **Contact lists** | An uploaded list, sorted into groups, plus the memory of who was already invited | Decides who gets invited, and stops repeat invitations |
| **Calls** (video calls) | A real event — usually a Zoom meeting — and its attendance report | Turns "they said yes" into "they showed up" |
| **Campaigns** | A durable job that binds a list + event + mailboxes (+ optional video call) | Sends a large audience over several days, paced, with per-person state |
| **Invitations** | A one-off send, right now | Small or urgent sends that do not need a job |

The flow is always the same shape:

```
Google accounts (who sends) + Contact list (who receives) + Event details
        └──► Campaign (or a one-off Invitation)
                 └──► calendar invites go out, paced per mailbox
                          └──► replies are mirrored to GoHighLevel
                                   └──► attendance is pulled from Zoom
                                            └──► Campaign contacts joins reply + attendance + notes per person
                                                     └──► Statistics rolls it all up
```

## The other tabs

- **Documents** — brand and product notes the AI reads when it sorts a list or drafts an invitation. Better
  documents make better groups and better copy.
- **Campaign contacts** — a per-person workbench for one campaign: RSVP, Zoom attendance, sending account, copy
  variant, campaign notes and follow-up. Every campaign also has the same view under **Details → People**.
- **Deliverability** (owner/admin) — what the internet can verify about the domains behind your sending
  accounts: SPF, DKIM, DMARC, MX and public domain blocklists.
- **Assistant** (owner/admin) — reviews recent activity and proposes changes you can apply.
- **Team** (owner/admin) — workspace members, per-workspace roles and invitations. This is different
  from **Campaign contacts → People**: one manages panel users, the other manages the humans on a campaign.
- **Settings** — workspace name/branding, plan and usage, audit, archived workspaces, AI provider/key,
  Zoom mode and hosts, and security. Members see only the read-only workspace/plan summary; viewers
  see the same read-only view and cannot change anything.
- **Members** run campaigns, lists, calls and invitations. **Viewers** can read every tab and report
  but every write is refused by the API as well as hidden in the UI.

## First sign-in

The first time someone signs in, a **Welcome to Vibesuite Connect** box offers the narrated
walkthrough. It shows how long their version takes (view-only people get a shorter one) and, if the
account is still empty, says it will use sample data. They can choose **Watch the walkthrough**,
**Quick tour (no sound)** or **Not now**. Whatever they pick is remembered on their account, so it is
asked once, not on every device. They can always watch it later from the **?** at the top.

People who already had an account before this was added see it once, the next time they sign in.

## Platform overview (owners and admins)

Owners and admins also get **?** → **Platform overview**: a two-minute narrated run through what
the platform does and how the pieces fit together, handy for explaining it to someone quickly.
Members and viewers don't see it. Like the walkthrough, it uses sample data on an empty account.

Its script is `docs/voiceover/overview/cues.json`. After editing, run
`node docs/voiceover/build-script.mjs overview`; the text to paste into ElevenLabs is
`docs/voiceover/overview/elevenlabs/by-chapter/ov-platform-overview.txt`. Save the recording as
`app/public/walkthrough/overview/audio/chapters/ov-platform-overview.mp3` and run
`node docs/voiceover/align-audio.mjs overview`.

## Demos and sample data

To show the panel to someone before an account has any data, open it with **`/?demo=1`** at the end
of the address, for example `https://connect.example.com/?demo=1`. It fills every tab with a made-up
business, Brightpath: Google accounts, contact lists, three campaigns, a call with attendance, people
with their full history, statistics, a team and Assistant suggestions.

- A **Sample data** pill stays at the top of the screen the whole time.
- **Nothing can be sent, saved or deleted.** Every button still works for showing what it does, but
  anything that would change something says "This is sample data, so nothing was saved or sent".
- Press **Leave sample data** in the pill to go back to the real account.
- The narrated walkthrough (**?** → *Watch the walkthrough*) does this on its own for an account with
  no campaigns yet, and goes back to the real account when it ends.

## Signing in and passwords

If the panel asks you to sign in, use the email and password your owner/admin set up for you.

- **Forgot your password?** Use **Forgot password?** under the sign-in form. The panel always gives the
  same answer, whether or not the address exists. If system email is configured, a one-time link arrives
  by email; if not, ask an owner/admin to generate a link for you from **Team**.
- **The link** opens `/reset-password`, works once, and expires after 30 minutes by default. It does
  **not** sign you in — after setting the new password, sign in normally.
- **New passwords** must be at least 12 characters and cannot be your email or display name. Changing
  your password signs out every session, including the one you are using.
- **Owners/admins:** open **Team**, find the person, and choose **Reset password**. You can generate a
  one-time link and copy it, or send the reset email when system email is configured. **Sign out
  everywhere** ends all of that user's sessions. You never see or set their password.

Role limits are deliberate: owners can manage anyone; admins can manage members only, and can invite
members only. If a control is missing, your role is not high enough for that account.

## Workspaces: one panel, separate clients

A **workspace** is a private client container. Its Google accounts, lists, campaigns, calls,
invitations, documents, AI/Zoom settings and reporting are invisible to every other workspace.

- **Switch workspaces** from the button at the top-left of the topbar (next to the logo). It shows
  your role in each workspace and a **+ New workspace** entry for agency owners/admins.
- A client usually has one workspace. An agency user can belong to many and hold a different role in
  each: owner, admin, member or **viewer**. Viewer is read-only — ideal for a client stakeholder.
- **Guessed links never cross clients.** Opening another workspace's account, list, campaign or call
  id returns “not found”, even if you are signed in to the panel.
- **Browser title, logo, accent colour and invite from-name** come from the active workspace.
- **Weekly results email.** On **Team → Weekly results email**, an admin can send view-only members
  (and optionally owners/admins) a short weekly email: invitations sent, Yes/Maybe/No, call
  attendance and the top campaigns for the last 7 days, with a button to open Statistics. Pick the
  day, hour and time zone; **Send this week's email to me** shows exactly what clients receive. It
  uses the system email settings on the same page.

### Workspace settings

Open **Settings** while the right workspace is active:

- **Workspace & branding** — name, logo URL, accent colour and invite from-name. Owner/admin only.
- **Plan & usage** — the manual plan tier, monthly invitation count and current accounts, members
  and active campaigns against their limits. The agency billing owner changes the plan; a client
  admin sees the limits but not the plan editor. When a limit is reached the action is refused with
  a message naming the limit, not silently dropped.
- **Data, audit & archived workspaces** — export, recent activity, and archived workspace controls.
  AI and video credentials are hidden for non-admin roles, and the API rejects those calls too.

### Archive, restore, export and delete

- **Archive** (owner, Settings → Plan & usage) makes the workspace inaccessible but keeps its data.
  You land in another active workspace, or in the first-run window if this was your only one.
- **Restore** from Settings → Data, audit & archived workspaces, or from the archived list in the
  first-run window.
- **Export** downloads a JSON copy of lists, campaigns, calls, invitations, documents, members, plan
  and audit history. Credentials, OAuth tokens and invite links are deliberately excluded.
- **Delete permanently** is available only after archiving. You must type the workspace name exactly.
  It removes the workspace and all of its accounts, lists, campaigns, calls, documents, settings and
  history. It cannot be undone.

### New client checklist

A workspace with no campaigns shows a setup checklist on the Campaigns tab: connect a sending
account, upload and sort a list, optionally link a call/webinar, and (agency admins) invite the
client as a viewer. Each step links to the right tab.

## Before anything works

A campaign needs two things before it can even be created. The Campaigns tab says which one is missing
and links straight to the fix:

1. **At least one active Google account.** Without a mailbox there is nothing to send from.
2. **At least one sorted contact list.** A campaign reads the list's segmentation result to decide who to
   invite, so an unsorted list cannot start. Sorting uses the AI key from **Settings → AI**.

Optional, but this is where the value compounds:

- **Zoom** (Settings → Video conferencing, plus a Zoom host per campaign) for attendance.
- **GoHighLevel** on the Google account (Automations) so replies and attendance land in your CRM.

## Set up once

### Google accounts

1. **Google accounts → New connection**: give it a name, the calendar id and your GHL location id, then
   **Connect Google** (OAuth) or use a service account. Paste a GHL private token instead of OAuth if that
   is how your account is set up.
2. The account becomes a **sender**: it appears on the Invitations and Campaign screens with the other
   mailboxes.
3. The Campaigns tab needs at least one account in `active` state before it will let you create a campaign,
   and every campaign also has a per-account on/off switch for who actually sends.

### Sending limits

This is where the mailbox limits live (`owner`/`admin` only; visible to everyone while auth is off):

| Field | What it controls |
|---|---|
| max per day | Hard ceiling for that mailbox per day, across **all** campaigns and one-off invites. One send is one blast, up to this many recipients |
| pause between batches | Minimum gap between send passes, so traffic is never back-to-back. It never splits one blast |
| warm up slowly | Starts at a lower daily cap and raises it day by day up to max per day |
| sending hours | Weekdays + hours + timezone in which **campaigns** may send |
| sending domain | The domain this mailbox sends from. Blank means auto-detect from the calendar |
| DKIM selector | The selector to check. Blank probes `google` and other common Workspace selectors |

Each account sends **one Calendar event per blast**, with every recipient it is allowed to contact that
day on it. If the audience is larger than max per day, the rest goes out in the next blast on the next
day. Google's guest-list ceiling is the only thing that can split a single blast.

The last two fields exist for calendars Google will not name: a **primary** calendar, or a shared/resource
calendar (`*.calendar.google.com`). Leave them blank for ordinary `owner@yourdomain.com` calendars — the
domain is read from the address. If the domain still cannot be worked out, Deliverability lists the account
and links straight back here.

If a mailbox keeps failing, it rests automatically for a while (a **cooldown**) and campaigns move its
queue to healthier mailboxes. You can also pause it by hand, or use **Send now** to bypass the pacing for
one manual batch — caps and cooldowns still apply.

### Contact lists

1. **Contact lists → upload** a CSV, then let the AI **sort it into groups** (segments).
2. Review the groups. Campaigns and one-off invites let you pick groups; leaving them all unchecked means
   the whole list.
3. The list remembers everyone it has ever invited (`list:{id}:invited`). That memory is shared by every
   campaign and every one-off invite that uses the list.
4. Lists can be up to **100 MB / 100,000 rows** by default. The file picker uploads large files automatically in small chunks, so a 30k-row CSV does not have to fit in one request; pasted lists above roughly 8 MB use the same chunked path. Lists of **2,000 rows or fewer** sort immediately; larger lists sort in the background with a progress bar. A 100k list makes roughly 200 AI requests and can take several minutes. You can leave the page: the worker keeps going and the list card shows **Sorted X of Y**. Use **Cancel** to stop it or **Retry** after a failure.
5. The result preview shows the first few rows of each group. The full result stays available to campaigns and invitations; opening the preview does not download all 100k rows into the browser.
6. A 100k audience is still sent at each mailbox's daily cap. Sorting the list does not bypass the sending schedule; a large campaign may take several days.
7. Save uploads as **UTF-8** text/CSV. The chunked upload verifies the assembled byte count before creating the list, so an encoding mismatch is reported instead of silently producing a truncated list.

Deleting a list leaves campaigns that reference it unable to start — they lose their audience.

### Calls

**Calls → + Add call** creates the event record: title, optional join link (Zoom is looked up if you leave
it blank), start/end, the Google account it belongs to, the after-call setup, an optional Zoom
host, and an optional link back to an invitation.

Attendance syncs on its own after the call, and **Sync** forces a refresh. **View results** shows who
joined and who did not. **Send results** runs the call's own after-call actions and sends the results to
GHL. The call opens in four tabs: **People**, **Polls & Q&A**, **Registration** and **Workflows**.

A call linked to a campaign inherits that campaign's **frozen recipients** as its invited list, so
attendance matches the people who were actually emailed. A standalone call has no invited list: people who
joined appear as **Walk-ins**, and no-show counts stay empty until the call is linked to a campaign or an
invitation.

If Zoom has no report yet — normal for a while after a webinar ends — the call shows **Waiting** and the
panel retries hourly for up to 24 hours. Nothing is stored as “0 attended” in the meantime.

If it stays waiting, open **View results → What the last sync tried**: each attempt shows the call type,
the Zoom host that asked, the HTTP status of the report and of the past-call fallback, and Zoom's own
message. **Edit call** corrects the type, ID or host without deleting the call, and saving re-syncs
immediately. The panel also retries the other call type and the other connected hosts on its own when the
first answer is a 404.

### After-call actions

#### Simple post-call webhooks (no GHL needed)

If all you need is “if they attended, send them to this webhook”, open a call’s **View results** and
press **Post-call webhooks**. There are four optional URLs:

- Attended → URL
- Brief visit → URL
- No-show → URL
- Walk-in → URL

Every matching person gets one POST to the URL for their result. Leave a field blank to turn that result
off. This works without an after-call setup and without tags or workflow IDs. A successful POST
is remembered per person, result and URL, so pressing **Send results** again does not duplicate it; if
the URL changes, the new destination is treated as a new target.

The payload is the normal per-person attendance payload and includes the person, `segment`
(`attended`, `partial`, `no_show` or `not_invited`), minutes and session details.

#### Which webinar a webhook is about

Every webhook names the campaign it belongs to, using the name you gave the campaign (for example
`Nov 10 webinar`), so one GHL workflow can tag people per webinar:

- **RSVP webhooks** (yes / maybe / no, and automation rules): `campaignId`, `campaignName` and
  `campaignVariant` (the A/B version the person received).
- **After-call webhooks** (per-person results and post-call webhooks): `campaignId` and `campaignName`,
  next to the call's own `title`.
- **Call report**: `campaignId` and `campaignName`, next to `sessionTitle`.

The fields are always present and are `null` when the event or call is not from a campaign (for
example a one-off invitation or a call not linked to a campaign). For a call linked to several
campaigns, the most recently started one is named.

#### After-call setups

After-call actions are separate from the Google accounts that send invitations. Open
**Calls → After-call setups** to create named setups. Each setup reaches GHL in one of two ways:

- **Vibesuite API**: a Location ID and private integration token. People are tagged and added to
  workflows directly, and every option below is available.
- **Webhooks only**: no GHL login. Results are posted to the URLs you give (for example GHL inbound
  webhooks): one URL per result, an optional call report webhook and optional per-person webhook rules.
  Tags, workflows and AI matching need the API, so they are hidden.

Either kind can also have the four per-result webhook URLs.

A setup is a **template**. When you add a call, choose:

- **Google account**: owns the call and syncs Zoom attendance.
- **After-call setup**: decides what happens to attendees. With **None** the call has no after-call
  actions (the simple post-call webhooks above still work).

The call gets its own editable copy of the setup's actions. Every attendee is evaluated against that copy,
regardless of which Google account invited them. That includes people invited by another sender in a
multi-account campaign, no-shows and walk-ins. For an API setup, the location must contain those people as
GHL contacts; otherwise there is no contact to tag or add to a workflow.

Open **View results → After-call actions → Manage actions** to edit the copy for that call. Changes
there do **not** affect the setup or any other call. Editing a setup changes calls you add or switch to it
afterwards; calls already using it keep their own copies.

Changing a call's setup (**Edit call**) reloads that setup's actions into the call after a confirmation,
because workflow IDs, tags and custom fields belong to that GHL location. **Reset to the setup's actions**
resets a call's copy without touching the setup. A setup cannot be deleted while calls use it.

**Upgrading:** templates that used to live on Google accounts were converted automatically into setups
named after each account, and existing calls were pointed at them with their own copies unchanged. A
converted setup keeps using that account's GHL login until you tick **Use a Location ID and private token
instead**.

Each person gets one result:

| Result | Meaning |
|---|---|
| Attended | Invited and watched at least the minimum minutes |
| Brief visit | Invited and watched less than the minimum |
| No-show | Invited but never joined |
| Walk-in | Joined but not on the invited list |

The dialog has three parts:

1. **Label results in GHL** — one tag per result, plus an optional GHL custom field that receives
   `Attended`, `Brief visit`, `No-show` or `Walk-in`. A blank Brief visit tag falls back to the Attended
   tag, so existing workflows do not change.
2. **Add people to workflows** — the workflows this action set may use, and the rules that choose one.
   AI matching is optional and lives here too.
3. **Send the call report to a webhook** — one POST per call with everyone in the report in one flat
   list. Each person carries `result` (`attended`, `partial`, `no_show` or `not_invited`). Leave the
   URL blank to turn it off. The URL, format and bearer token belong to the call copy.

**Advanced** holds how tags are sent (API, webhooks or both), advanced condition webhooks, and developer
examples. These are still fully editable; they are collapsed because most accounts do not use them. The
simple **Post-call webhooks** above are separate from these advanced rules.

**Send results** runs that call's copy: simple result webhooks, tags, advanced per-person webhooks,
workflow rules, AI matching and the call report. It runs automatically after a successful sync too.
**More → Send call report** sends only the call report, even when its content is unchanged.

The call report defaults to **One flat list of everyone**. Two older formats remain available for
consumers that already expect them: **One request per result group** (`attendance.segment`) and **One
request, grouped by result** (`attendance.session`). A call copy keeps whichever format it already has
until you change it; a new call starts from its after-call setup.

The invited list is cross-referenced automatically: a campaign-linked call uses the campaign's sent
recipients, a one-off invitation uses the attendee list of the calendar event it created, and a standalone
call can name a list with **Edit call**. If none is linked, everyone who joined is a walk-in and no
no-shows are invented.

### Routing attendees into workflows

In **After-call actions → Add people to workflows**, connect each GHL workflow this action set may use:
give it a name for this panel and paste the workflow ID (the part after `/workflow/` in the GHL workflow
URL).
The name is only for you; the ID is what GHL receives.

Then add **workflow rules**. Rules are checked from top to bottom and the first enabled match wins, so put
the narrowest rule first. Every normal condition and every poll condition must match:

- Normal conditions use the attendance catalog — result, invited source, minutes, engagement, attendance
  percentage, poll count/answers, Q&A, registration answers, joined-late/left-early, device/location/
  network and the call fields.
- Poll conditions target one poll question: **answered**, **did not answer**, **answer is**, **answer
  contains**, **answer is not** or **answer does not contain**. “Did not answer” only fires when that
  question actually ran in the call, so a poll you forgot to launch does not match everyone.
- A rule with no conditions matches everyone. That is useful as the last rule and dangerous as the first.

**Start workflow at** is either **Now** or **When the call started**. It is the timestamp GHL uses for
time-based workflow steps.

Open a call's **View results → Workflows** tab to review matches before anything is added.
**Review workflow matches** shows what the rules and, if enabled, AI would do. Tick the rows you want and
press **Add selected to workflows**. Already-applied workflows are skipped; one workflow per person per
call is the default. To add a second one deliberately, use **Add someone manually** and confirm.
**Make this a rule** on a poll answer opens After-call actions with a pre-filled poll rule.

AI matching is optional and off by default. Add a short “When should AI pick this?” note to each workflow,
then turn on **Let AI choose workflows**, choose **Review first** (recommended) or **Apply automatically**,
and pick **Low / Medium / High** confidence. If you want a cost cap, set **Limit AI to** a number of people
(default 25; 0 = everyone; the first N unmatched in attended → brief visit → no-show → walk-in order). The
model only sees anonymous `p1`, `p2`, … rows and the behavior above — not the attendee name/email fields —
and it can only choose from the workflow IDs you added. Free-text poll, Q&A and registration answers are
sent as the attendee typed them, so treat AI matching as a data-sharing decision. With **Review first**
nothing is applied until you review it; **Apply automatically** adds only matches at or above the chosen
confidence. AI runs after the deterministic rules, and only for people those rules did not match.


### Replies in GoHighLevel

RSVP handling is configured **per Google account**, not per campaign: **Google accounts → Automations** on
the connection. There you choose how replies are delivered (direct API, workflow webhook, or both) and map
yes / maybe / no to appointment statuses, tags, DND and webhooks. Every campaign on that account inherits
the same mapping.

To set the same rules everywhere, tick **Also apply to my other Google accounts** at the bottom of the
dialog before saving. The rules and the delivery choice are copied to every other account. Rules copied
this way stay in step: change or delete one later (with the box ticked again) and it changes or goes on
every account. Rules an account set up on its own are left alone. If one account can't take the change,
the others are still saved and the message names the account that wasn't.

## Two ways to invite: one-off vs campaign

| | **Invitations** (one-off) | **Campaigns** |
|---|---|---|
| Timing | Sends now, or in scheduled rounds | Now, or on a timer |
| Size | Up to 300 per account per round (optional) | Any size — spread over days |
| Pacing | Mailbox caps only; **sending hours are ignored** | Caps + sending hours + batch delays + warm-up |
| Progress | A result summary (`sent`, `scheduled`, `unplaced`) | Per-recipient ledger, progress bar and per-mailbox counts |
| After it starts | Pause or cancel a scheduled batch | Pause, resume, send a batch, change the stop time, end |
| Repeat invites | Checkbox, with a count of who it affects | `includeAlreadyInvited` on the campaign |
| Reporting | History table | Full funnel + per-mailbox attribution + attendance |
| Use it when | "Send this now to the people I can reach today" | "Invite 3,000 people over the next week, safely" |

A one-off send **spends the same mailbox budget** a campaign would: the daily counter is keyed by
mailbox, not by feature.

## Sending a one-off invitation

1. **Invitations** → tick the Google accounts that should send. Each shows what it can still send today.
2. Fill in the event: title, description (or **Draft with AI**), start, end, timezone, location/link.
3. Pick the contact list and, if you want, specific groups. The preview shows exactly who will receive it.
4. If anyone on that list was already invited, a **“Also invite people who were already invited”** checkbox
   appears with a count and the previous event they were invited to. Leave it off unless you mean it.
5. **Send in batches** (optional): tick it, set **Recipients per account per round** (default 300) and
   **Wait between rounds** (hours). The first round goes out immediately; the worker sends the later rounds.
6. **Preview**, then **Send invitations**.

The event **title** and **location** are plain text. The **description** has a formatting toolbar for bold, italic, underline, bulleted/numbered lists, links and clearing formatting. Formatting is stored as HTML in the Google Calendar description, which Google Calendar/Gmail render; Apple Calendar, Outlook and some other clients may show raw tags. Links accept `http(s)`, `mailto:` and `tel:`.

The result tells you what went out and what could not be placed today. Nothing is recalled once sent.

Each account sends one event with its share, so a guest receives a single, unnumbered invitation. The
only numbered split is Google's guest-list ceiling.

### Sending a one-off in rounds

A round is **one event per selected account**. With three accounts and 300 recipients, a round invites up to
900 people; the panel then waits the delay and sends the next round. The history shows the schedule with
**Pause**, **Resume** and **Cancel**, plus the next round time and how many people are still waiting.

- The 300 is a ceiling **on top of** the mailbox cap. An account with 100 left sends 100 this round and the
  rest waits, so rounds take longer than the caps alone would.
- Rounds stop at the event start. Anyone left at that point is reported as not invited.
- The invited set is re-checked every round, so someone invited elsewhere in the meantime is skipped.
- A failed event's recipients stay queued for the next round.
- Batching off (the default) means one event per account, with every recipient that account can send today.

## Verify emails before sending (optional, paid)

GoHighLevel can check whether an address looks deliverable **before** we create the Calendar event.
This is a **pre-send mailbox check, not a bounce**: Google Calendar still does not tell us whether its
invitation email was delivered.

**Lists → Verify emails.** Choose the GHL location whose wallet pays for the checks. GHL bills about
**$2.50 per 1,000 checks** (confirm the current rate in your GHL wallet). The run needs:

- the **`lc-email.readonly`** scope on the GHL app or private integration token;
- a GHL location using **LC Email or Mailgun**;
- a connection with a GHL location id.

What the run does:

- checks only addresses that have no cached result; the cache lasts 30 days, so re-running after a
  new import only pays for the new addresses;
- caps the run at **10,000 new checks** by default (configurable), leaving the rest unchecked;
- can be cancelled between chunks; progress is saved if you leave the page;
- never invents a result: an address it did not check stays **unchecked**.

| Result | What happens |
|---|---|
| **Deliverable** | GHL believes the mailbox exists; the address is invited normally |
| **Undeliverable** | GHL says it does not exist; the address is **skipped** |
| **Do not send** | GHL suppression/unsafe; the address is **skipped** |
| **Catch-all** | The domain accepts every address, so existence cannot be confirmed; invited with a warning |
| **Unknown** | No verdict; invited with a warning |
| **Unchecked** | No result; invited with a warning |

Campaigns and one-off invitations apply the same warning-only policy. The campaign detail shows the
checked/excluded counts, **Campaign contacts → People** has a per-person Verified chip, and Statistics has
an **Email verification** card. None of these numbers is a bounce rate.

**Troubleshooting**

| Message | Fix |
|---|---|
| “scope is missing — add lc-email.readonly” | Add the scope to the GHL Marketplace app or private token, then reconnect/regenerate the token |
| “unavailable for this location (LC Email or Mailgun is required)” | Use a location on LC Email or Mailgun, or skip verification |
| “GHL wallet has no email-verification credits” | Top up the location or company wallet |
| “No GHL connection with a location id” | Edit the Google account and add its GHL Location ID |
| “addresses remain unchecked after the per-run cap” | Run verification again; cached results are free |

## Running a campaign

Creating, starting, pausing, ending and deleting a campaign is limited to **owner/admin**; other roles can
open the tabs and read the numbers. (With auth disabled everyone is effectively an owner.)

### 1. Create it

**Campaigns → New campaign**:

| Field | What to put there |
|---|---|
| Name this campaign | Anything you will recognise later, e.g. "November webinar blast" |
| Which contact list? | The list whose segmentation supplies the audience |
| Which video call? | Optional: makes the join link and attendance part of this campaign |
| Zoom host for this campaign | Optional with zero or one host connected. With several hosts, pick one — sync cannot guess which account to read |
| Timezone for the calendar invite | The timezone guests will see |
| Which groups to include | Empty means the whole list |
| Also invite people who were already invited | Off by default; see the rules below |
| Start sending | **As soon as I press Begin sending**, or **At a specific time** |
| Stop sending by (optional) | A hard deadline; presets add +1 day / +3 days / +1 week |
| Send in rounds instead of all at once | Optional: every sending account gets its own round, one event per active variant |
| People per round / hours between rounds | Choose **Per version** (300 per event) or **Across all versions combined** (300 total per account, split) — this choice only appears when you test two or more versions. Defaults 300 and 24 h |
| A/B test the subject and description | Optional: A is the subject/description above; add B, C, D, E… to split the audience evenly |
| Who this will reach | Live count, already minus anyone invited before |
| When it will finish | Live estimate from the selected mailboxes and their caps |
| Email subject / Description | What the invitation says. The description supports the same formatting toolbar (bold, italic, underline, lists, links) |
| Event starts / Event ends | The actual event, not the send window |
| Which accounts send, and how much | One or more mailboxes. Each checked account gets a percentage of the audience; the checked rows add up to 100%. |
| Max (optional) | Caps that account for the whole campaign. People above the cap flow to the other checked accounts. |

**How the split works.** Each checked account receives its percentage of the frozen audience. Percentages
auto-balance: editing one row reshuffles the other checked rows, and **Split evenly** resets them. Set a row
to 0% (or uncheck it) to leave that account out. For example, 1,240 people split 60/40 means roughly 744 and
496; if the 60% account has **Max** 300, it receives 300 and the remaining 940 go to the other accounts. If
every account hits its Max and people are still left, the wizard warns you before you create the campaign.

The split freezes when you press **Begin sending**. If a mailbox fails later, its remaining people are moved
evenly to the healthy accounts, so the original percentages describe the first assignment, not every later
move. **When it will finish** uses the same per-account assignment, so a slow 90% mailbox is not hidden by a
fast 10% mailbox.

**Who this will reach** and **When it will finish** are computed with the same code the send uses, so the
numbers you approve are the numbers that get frozen. If the estimate lands after your deadline, add a
mailbox, raise a cap, or move the deadline — before starting.

If **Send in rounds instead of all at once** is on, the estimate shows roughly how many rounds there will be and when the last
one starts. The size applies either to **per version** (300 per event, so two variants target 600 per
account per round) or to **across all versions combined** (300 total per account, split across the variants). Each
sending account has its **own 24-hour timer**, started only after that account actually sends a round. A blocked
account does not use up its day just because another account sent. If an account’s **Max per day** is below the
round target, its event will be smaller; the wizard warns about that before you create the campaign.

### Testing copy (unlimited variants)

Tick **A/B test the subject and description** in the campaign wizard to add alternates to the
subject/description above (variant A). On **Begin sending**, recipients are split as evenly as possible
across all variants and each active variant gets its own calendar event per account. With batching, the
per-event limit is shared across the variants, so N variants on one account produce N smaller events in
that round. There is no four-variant ceiling: add as many as you like (A, B, …, Z, AA, AB, …).

Each variant can also carry its own optional **Zoom registration link**. Paste it in the variant row, or
in **Variant A**'s own field. That variant's calendar event uses the link as its location; blank falls
back to the campaign's linked call link, then to the event's manual location. This is how you send
different copy to different registration pages.

Registration and attendance are still read from the campaign's **one linked call**, so per-variant
registration counts exist only when the links lead to separate Zoom sessions (or carry Zoom source
tracking). The panel does not invent per-variant registration numbers.

Open **Campaigns → Details** to see every variant and **Send test copy**. A test:

- is a real Google Calendar invite to 1–5 addresses, titled `[TEST] <subject>`;
- uses the same time and copy as the real variant, and that variant's registration link (or the
  campaign's linked call link when it has none);
- does **not** enter the queue, mark anyone invited, or appear in the campaign stats;
- leaves a `[TEST]` event on the sending account's calendar, and its RSVPs are ignored by the sync pipeline.

Campaign Details also shows **What happened, per copy variant**: sent, yes/no/maybe/no reply, attendance (once
the call is synced), RSVP rate, **failed-send rate**, acceptance rate and the **Yes rate** KPI
(`yes ÷ (yes + maybe)`). The app has no open/click tracking, so choose a winner yourself from those numbers
— there is no automatic winner.

Variants are fixed when sending starts. While a campaign is a draft or scheduled, **Details → Edit copy** lets
you add, remove or change any variant; once the audience is frozen, the copy is locked.

### Editing a campaign before it sends

Until sending begins, everything can be changed: open **⋯ → Edit campaign** on the card (or **Details →
Edit campaign**). The full campaign form opens with the current settings: name, list and groups, event
date, time and timezone, call and Zoom host, copy and variants, sending accounts and split, start and stop
times, and rounds. **Save changes** updates the campaign in place, so there is no need to delete and rebuild
it. A scheduled campaign stays scheduled at the start time in the form; choosing **As soon as I press Begin
sending** turns it back into a draft.

Once sending has started, the list, groups and event time are fixed because invitations already carry
them. The name, stop time, rounds and Zoom host can still be changed from the card menu.

### AI copy coach (human review required)

**Details → Edit copy → AI copy coach** can suggest a rewrite of Variant A or new challenger variants.
It uses the **saved** copy, aggregate campaign/variant stats, list criteria and retrieved knowledge notes.
Save any manual edits first; the coach reads the saved campaign.

Choose a goal:

- **Balanced** — qualified replies plus show-up
- **More qualified replies** — acceptance and Yes quality
- **Better Zoom show-up** — attendance among the people who said yes/maybe

The evidence panel shows sent, accepted, acceptance rate, Yes rate, show-up rate, attended/sent and a
sample label per variant. Current-campaign evidence outranks general guidance.

A **What has worked before** panel compares deterministic copy features across past campaigns — for
example question-style subjects vs statements, urgency, social proof, CTA wording, description bullets
and length. It is **observational, not causal**: different audiences, events and timing can explain the
difference, and the sample sizes are shown. Your current campaign's evidence takes priority.

**Web research** is optional and off by default. If your administrator configured a search provider,
tick **Research current best practices on the web** before generating. Only generic topic/objective
queries are sent — not your copy, list name or recipient data. Results appear as cited sources; they are
supplementary and may conflict with your own evidence. If the provider is not configured or unavailable,
Copy Coach still works with current and historical evidence.

Important attendance caveats:

- **Missing attendance is not zero.** If the linked call has not synced, show-up is shown as `—`.
- Brief Zoom visits currently count as attended; full and partial attendance are not separated.
- Attendance is influenced by event time, reminders, calendar conflicts, audience and the Zoom link,
  not copy alone.
- If variants differ in more than one element, the result is directional, not a controlled test.

Suggestions are **previews**:

- **Use as A** copies the subject/description into the form.
- **Add as variant** creates the next variant with that copy.
- Then review/edit and press **Save copy**. Nothing is saved or sent automatically.
- **Discard** removes a suggestion.
- The AI can return no suggestions — that means “keep the current copy and collect more data.”

There is **no hard copy rulebook and no automatic winner.** Subject length, emoji, urgency, claims and
personalization tokens produce warnings, not blocks. Technical/safety checks still apply: AI-created links
are stripped, markup is sanitized, and only subject/description can change. The coach never selects a
winner; acceptance, Yes quality and show-up can point in different directions, and the operator decides.

**Privacy.** Copy Coach sends only the current copy, aggregate stats, list criteria/name and retrieved
knowledge notes to the configured AI provider. It never sends recipient emails, names, individual replies,
raw list rows or credentials. This is a separate opt-in action from the Advisor, which still omits copy.

The current version uses curated copy/experiment guidance, current-campaign stats, historical
cross-campaign feature patterns and optional cited web research. All research layers remain
supplementary to your own campaign evidence.

**Create campaign** saves it as a draft — or as **Scheduled** when you chose a later start. Nothing is frozen
yet either way, and every field can still be changed.

### 2. Start it — the freeze

Pressing **Begin sending** (or **Begin now**) first shows a summary of what is about to happen: who
(list and groups), how many people, the invitation title and event time, which Google accounts send,
versions and rounds, the expected finish date, and the stop time. It also warns about anything that
looks wrong — an event time in the past, sending that finishes after the event starts, a stop time
that cuts people off, repeat invitations, or a schedule you are about to skip. Nothing is sent until
you press **Send N invitations**. If nobody is ready to invite, or no account is turned on, the
summary says so and there is no Send button.

Once confirmed, **Begin sending** (or the scheduler, at a scheduled time) does four things:

1. Freezes the audience from the list's sorted result, minus anyone already invited for that list.
2. Splits the people across the selected mailboxes by percentage/quota, interleaving them so each mailbox's
   queue is mixed rather than a contiguous block.
3. Writes one recipient row per person (`pending`) and one queue per mailbox.
4. Switches the campaign to **Sending**.

The toast reports the real numbers — e.g. *"2,431 people added to the queue (312 were skipped as already
invited)"*. If the audience is empty, the campaign refuses to start and tells you why.

From then on the background scheduler sends. You do not need to keep the panel open.

### 3. Watch it

Each card shows a progress bar, `Sent X of Y · Z still waiting · N accounts`, a status chip, and — when
something fails — a `N didn't go through` chip. With sending rounds on, a **Next round** chip shows the earliest
account’s next round; **Details** shows each account’s own next round. **Details** also opens the funnel and the
per-mailbox breakdown.

## Controlling a campaign

| Status (chip) | Meaning | Buttons on the card |
|---|---|---|
| **Not started** (`draft`) | Nothing frozen; edits still allowed | Begin sending · Schedule |
| **Scheduled** | Waiting for its start time. The audience is frozen only when it activates, so anyone invited elsewhere in the meantime is skipped | Begin now · Cancel schedule |
| **Sending** (`active`) | The scheduler is working through the queues | Pause · Send a batch |
| **Paused** | Scheduler skips it; queues are untouched | Resume · Send a batch |
| **Finished** (`completed`) | Every queue is empty | Details only |
| **Ended** | Stopped for good; nothing more will send | Details only |

The `⋯` menu holds the occasional actions: **Add / Change Zoom host**, **Add / Change stop time** (both only
while the campaign is live), **Send in rounds / Edit sending rounds** (draft, scheduled or paused campaigns), **End
sending**, **Delete**.

- **Pause** stops new sends immediately. Nothing is lost, and a bulk-round campaign keeps each account’s next
  round time.
- **Send a batch** runs one manual pass for that campaign, but only for accounts whose own round is due. Accounts
  still between rounds are skipped and report their next round time. It skips the pause-between-batches delay,
  but the daily cap, sending hours and cooldowns still apply. Before sending, stranded work on a paused, cooling
  or campaign-disabled account is moved to a healthy account. If nothing is sent, the banner names the
  blocker for each account (paused, outside sending hours, daily cap, cooling, off for this campaign,
  waiting for its next round, or nothing queued) instead of only saying "Sent 0".
- **End sending** asks for confirmation and tells you how many people will never be invited. It is **not a
  recall**: invitations already delivered stay in people's calendars.
- **Delete** asks first, then removes the campaign and its per-recipient history. Use **End** if you
  only want it to stop.

**Undo.** Deleting a campaign, a contact list or a call hides it straight away and shows an **Undo**
button for 10 seconds; the delete only happens after that. Closing the page during those 10 seconds
still completes the delete.

## How the sending pace actually works

You set the ceiling; the scheduler decides the moment-to-moment order.

- **Caps belong to the mailbox.** Every campaign and one-off invite using that mailbox shares the same daily
  counter. Two concurrent campaigns split one budget; they do not double it.
- **A campaign's percentages only split it internally** — they decide who in *this* campaign sends which
  slice, not what the mailbox sends overall.
- **Sending hours** (on the sending account) gate campaigns. Outside them, nothing is sent, and the work
  simply waits for the window.
- **One blast per account.** The daily headroom goes on one Calendar event (one per active copy variant).
  There is no hidden 100- or 200-recipient split; the next event only happens when the daily cap reopens.
- **Batch delays** keep send passes from being back-to-back. **Warm-up** raises a new mailbox's daily cap gradually.
- **Sending rounds add a second ceiling.** A campaign sends at most the per-round target from each account, then
  waits. Choose whether that target is **per variant event** (300 each, so two variants target 600 per account
  per round) or **across all versions combined** (300 total, split across variants). The daily cap still applies, so a
  100/day cap with a 300 round sends 100 in that round and takes longer than the caps alone would. Each account
  has its own timer; one account sending does not delay another. Rounds never start at or after the event.
- **One mailbox is one resource.** When several campaigns share it, each gets a fair slice of the allowance,
  then leftover capacity flows to the priority order — a huge campaign cannot starve a small one.
- **Failures are retried in front of the queue**, so a temporary error does not push someone to the back of
  the line. Repeated failures put the mailbox into a cooldown, and its queued people are moved to healthy
  mailboxes in the same campaign.
- **The campaign finishes on its own** when every mailbox's queue is empty.

## Rules that surprise people

1. **A person is invited once per contact list, not once per campaign.** The invited set is shared with the
   one-off Invitations path. A second campaign on the same list therefore has nothing to send — that is the
   filter working, not a bug.
2. **Re-inviting is always opt-in.** It emails people again and creates a second calendar event. Enable it
   deliberately (campaign checkbox or the one-off checkbox).
3. **A stop time does not unsend anything.** It ends sending. Anyone still pending stays pending, stays
   *uninvited*, and can be picked up by a later campaign.
4. **Ended ≠ deleted.** Ending keeps the recipient history and the honest pending count. Deleting removes it.
5. **The audience is frozen when the campaign activates**, not when you schedule it. That is what lets the
   dedupe set catch people invited elsewhere in the meantime.
6. **A scheduled campaign that finds an empty audience** at activation is paused with a visible reason,
   rather than silently retrying every minute.
7. **A deadline that lapses before a scheduled campaign ever starts ends it** instead of activating it —
   freezing an audience that is no longer allowed to receive anything is wasted work.
8. **Deleting supporting objects breaks references.** Deleting a list leaves campaigns that cannot start;
   deleting a video call removes its attendance record and the join link from future invitations.
9. **A campaign is one event, one webinar, one Zoom host.** Need a second event? Create a second campaign.
10. **A batched send stops at the event start.** No round begins after it; anyone left stays uninvited and is
    reported in the schedule's error line.
11. **A round is one event per account per variant, not one event overall.** Without copy variants, three
    accounts create three events per round, each with its own event ID; attendance reads all of them. Each
    active variant adds another event per account. Each account has its own 24-hour round timer.
12. **Copy variants add events, not a fixed recipient total.** In **Per version** mode, every event has
    its own target, so N variants at 300 can send up to `N × 300` per account per round. In **All variants
    combined** mode, the target is the total per account and is split across the variants. The daily cap still
    limits the account. There is no four-variant limit.
13. **A test copy does not count as an invitation.** It sends a real `[TEST]` calendar invite but never enters
    the queue, the invited set or the campaign stats; its RSVPs are ignored by the sync pipeline.

## Reading the numbers

### On a campaign

The card gives the headline (`Sent X of Y`, `Z still waiting`, failed count). **Details** opens the funnel:

```
invited → sent / failed / still queued
        → accepted / declined / maybe / no reply
        → attended / no-show        (only with a linked video call)
```

Everything is broken down **per sending mailbox**, because every recipient row remembers which account
created the calendar event.

### Campaign contacts (People)

The CRM answers the next question after the funnel: **what should I do about this person?** It joins the
frozen recipient, the Google RSVP, the linked Zoom report, the campaign note and the RSVP history on one
row. Open it from **Details → People**, from the **People** action on a campaign card, or from the
**Campaign contacts** item under *Insights* (which adds a campaign picker).

The tab shows 10 people at a time; the full view shows 50. Both use the same rows and filters.

| Column | What it means |
|---|---|
| Person | Zoom display name, then the name from the source list, then the email |
| Reply | Yes / No / Maybe / No reply; **Not sent** means no invitation was delivered |
| Zoom | Attended / Brief visit / Didn't join / Walk-in / Not tracked / Not invited |
| Follow-up | None / To contact / Contacted / Done, from the campaign note |
| Sender | The Google account that created this person's invitation |
| Copy | The copy variant used for that invitation |
| Sent | Delivery state and time |
| Activity | Call minutes, polls answered, Q&A and registration answers |

Expand a person to see **What happened**, then campaign facts, the note editor and the same Zoom
behavior panel used by **Calls**. **What happened** is the person's story in order: email check →
invitation (sent, waiting, or why it didn't go through) → each reply → each GoHighLevel update (contact
tagged, webhook sent, no matching contact, or the error) → whether they joined the call and for how
long. It answers "why didn't this person get it?" without digging through logs. GoHighLevel updates
are recorded from this release on, so older replies show only the reply itself. The five rules that
matter:

- **Reply and attendance are separate axes.** "Said yes but didn't join" is a real, filterable combination;
  it is not hidden inside a single status. Use **Reply = Yes** + **Zoom = Didn't join**.
- **Pending and failed are not no-shows.** People who never received an invitation show **Not invited** for
  Zoom and **Not sent** for Reply. They never inflate the no-show count.
- **Walk-ins are separate.** Someone who joined without being on the campaign's list appears with a
  **Walk-in** chip. They are counted separately and do not inflate the invited/RSVP denominators. A
  walk-in without an email can still be annotated by name.
- **Filters apply to the table, not the summary.** The summary strip always describes the whole campaign,
  so filtering to one person does not rewrite the campaign totals. **Search** covers name, email, company
  and phone; the other filters cover reply, Zoom result, send state, sending account, copy and follow-up.
  **Reply is multi-select**: tick any combination of Yes, Maybe, No, No reply and Not sent, or use the
  **Yes + Maybe** and **Yes only** shortcuts. **Clear** returns to all replies; leaving every box unchecked
  also means all replies.
- **A missing or stale report is called out.** A campaign with no linked call, a call without a Zoom report,
  or a report synced before the latest invitations gets a warning. **Open call** opens the call's results
  so you can sync it.

Notes are **campaign-scoped**: the same person can have a different note in another campaign. They allow up
to 2,000 characters and store who changed them and when. Any signed-in panel user who can reach the view
may edit them; sending remains owner/admin. Clearing both the note and the follow-up deletes the record.

RSVP history starts **when this version is deployed**. Google does not expose response timestamps, so the
first observation is labelled **Tracking started**, and later entries say **Changed to …** with the time
our sync detected the change. There is no backfill and no invented reply time. History is capped at the
last 20 changes per person.

**Export CSV** opens a chooser with the same reply checkboxes and shortcuts. Pick the replies to include;
all the other active table filters still apply. The chooser shows how many people match, and the file
contains **every matching row**, not just the visible page, with the reply, full RSVP history, Zoom
behavior, campaign facts, note and follow-up. Leaving every reply unchecked includes every reply. The file
is a normal CSV attachment and opens in Excel, Numbers or Sheets.

### On the Statistics tab

Statistics rolls **every campaign and video call** into one view for the last **7, 30 or 90 days**:
invitations per day, the reply mix, results per sending account, and the top campaigns.

The **Replies** card is a donut chart of Accepted / Maybe / Declined / No reply. Its centre shows the
invitations represented, and the legend keeps the exact count and percentage for each response. “No reply”
is included because it is part of the invitation funnel; it is not a fourth answer choice. The same
counts and percentages are available to screen readers and in the Statistics exports.

The **Yes rate** KPI is `Yes ÷ (Yes + Maybe) × 100`, not Yes ÷ sent. The target is **>70%**: the KPI is
green above 70%, yellow from 50% through 70% (exactly 70 is yellow), and red below 50%. When nobody has
said yes or maybe yet the ratio has no denominator, so the panel shows a grey `—` instead of pretending
it is 0%. The card always shows the raw yes and maybe counts, so a small sample is visible rather than
hidden behind a percentage. The same colored KPI appears per campaign in **Top campaigns** and in
**Campaigns → Details → What happened**.

The **Top campaigns** table also shows each campaign's **failed-send rate** (`failed ÷ (sent + failed)`),
which is a Google API/event-creation failure, not a bounce.

The **Email verification** card reports the pre-send GHL checks separately: checked / deliverable /
undeliverable / do-not-send / catch-all / unknown / unchecked, plus the top campaigns. The
undeliverable rate is `(undeliverable + do-not-send) ÷ checked`; the unchecked rate is
`unchecked ÷ total`. These are mailbox checks before sending, **not bounces**, and they never change
the RSVP funnel or the Yes-rate denominator.

Two deliberate details:

- **Invitations are windowed by when they were sent; replies and attendance are not re-windowed.** A campaign
  that sent inside the period contributes its whole funnel, so "accepted" never contradicts "sent".
- **“Still waiting” and “failed” are current state**, not period state — something waiting today is waiting
  regardless of which period you pick.

A brand-new account shows **labelled sample data** so the page is not a wall of zeros. The banner says
“Sample data — nothing here is real.”; it is generated in the browser, never stored, and disappears the moment
real invitations or video calls exist. An established account with an empty period shows honest zeros instead.

### Suggested actions on Statistics

The **Suggested actions** card (owner/admin only) puts the Assistant’s read-only findings next to the numbers.
It shows the stored analysis the Assistant already uses, so **Do it** and **Ignore** here and on the
**Assistant** tab act on the same record. Changing the period does **not** call the AI; the card can show an
analysis for a different window and says “This analysis covers the last N days” with a refresh button.

**Check this period** runs the checks for the Statistics period (7, 30 or 90 days) you have selected. It uses
your AI provider if one is configured; without one, the built-in checks still run. The built-in checks cover:

- failed-send rate per sending account across the period;
- pre-send verification exclusions and unchecked addresses;
- attendance no-show rate, and campaigns that have replies but no attendance report;
- copy patterns (historical, with sample sizes) and an explicit “observational, not causal” caveat;
- campaigns at risk of missing their stop time.

Information-only cards have **Open** and **Ignore**, but no **Do it**. **Open** is a safe server-generated link:
a campaign, Campaign contacts, a call, the list, or the pre-send **Copy Coach**. Copy Coach opens only for a draft or
scheduled campaign; Statistics never edits copy after sending starts. Only totals and aggregate copy-feature
labels are used — never contact details, subject lines or descriptions.

### Exporting the numbers

**Export ▾** on the Statistics tab downloads one table at a time, as **CSV** (opens in Excel, Numbers
or Sheets) or **JSON**:

| Export | One row per |
|---|---|
| Summary | the chosen period — totals, reply mix, rates |
| Invitations per day | day |
| Campaigns | campaign — full funnel and rates |
| Campaigns × sending account | campaign and mailbox |
| Campaigns × copy variant | campaign and copy variant |
| Zoom calls | call — latest sync, attendance, polls, Q&A |
| Sending accounts | mailbox — totals for the period |

- **Period** is either this page's period or **All time**. Campaign and call exports default to all
  time; the three overview exports always use the page period.
- **Only this campaign / Only this call** narrows a campaign or call export to one record.
- Campaign **Details → Export stats** and **Calls → More → Export call stats** open the same dialog
  preselected to that record.
- A call export reflects its **latest sync**. Older sync attempts are not kept, so there is no sync
  history to download.
- Attendance cells are **blank** when a campaign or call has no attendance data — never a fake zero.
  Timestamps are ISO 8601 (UTC) and percentages are plain numbers.

### What the words mean

| Word | Means |
|---|---|
| Invitations | Recipient rows actually sent in the period — the same person in two campaigns counts twice |
| Accepted / Declined / Maybe | The RSVP on the calendar invitation |
| No reply | Invited, but no answer recorded |
| Attendance | Sent recipients Zoom reported as attending |
| No-show | Invited, but Zoom did not report them as attending; pending/failed recipients are excluded |
| Walk-in | Joined the linked call without being on the campaign's invited list |
| Not tracked | Invited, but the Zoom report has no row for them (the report is missing or stale) |
| Not invited | Pending/failed — no invitation was delivered, so this is not a no-show |
| Follow-up | A campaign-scoped note state: None, To contact, Contacted or Done |
| Tracking started | The first RSVP value we observed; not a Google reply timestamp |
| Yes rate (campaign KPI) | `accepted ÷ (accepted + maybe)` — of the people who gave a positive or possible answer; target >70%, colored green/yellow/red |
| Failed-send rate | `failed ÷ (sent + failed)` — attempted Google Calendar sends that failed; not a bounce |
| Acceptance rate | `accepted ÷ sent` — overall conversion across everyone invited |
| Verified undeliverable rate | `(undeliverable + do-not-send) ÷ checked` — pre-send GHL mailbox checks; **not a bounce** |
| Verified unchecked rate | `unchecked ÷ total` — addresses GHL has not checked |
| Campaign attendance rate | `attended ÷ (accepted + maybe)` — of the people who said they would come |
| Statistics attendance rate | `attended ÷ (attended + no-show)` — of the outcomes Zoom actually reported |

Numbers can differ between a campaign and Statistics without either being wrong: different windows,
different denominators, and a person can appear in more than one campaign.

Open and bounce rates are deliberately absent — the campaign CRM tracks replies, attendance and follow-up,
but no email open or bounce signal exists. RSVP answers are the reply signal. The **Email verification**
card is a pre-send GHL mailbox check, not a delivery or bounce report.

## Checking a domain (Deliverability)

**Deliverability** (owner/admin) answers one question: what can the internet verify about the domains your
sending accounts use? It is informational and never blocks a campaign.

One card per domain, deduped across accounts, with a badge for each check:

| Check | Passes when |
|---|---|
| MX | The domain has at least one real mail server |
| SPF | One record, includes `_spf.google.com`, ends in `-all`, and stays inside the 10-lookup limit |
| DKIM | A usable key is published at the account's selector (or any common Google/Workspace selector) |
| DMARC | `p=quarantine` or `p=reject` at `pct=100` |
| Blocklists | Clean on Spamhaus DBL and SURBL (an unreachable resolver shows as *unavailable*, not *listed*) |
| MTA-STS / BIMI | Shown for information; they never change the overall status |

**Check all** and **Check now** query DNS immediately. Opening the page only reads the cache, which lasts six
hours by default (`DOMAIN_HEALTH_CACHE_MINUTES`). Only sending-account domains are checked — there is no
separate list of domains to maintain.

Consumer domains (`gmail.com`, `outlook.com`, `yahoo.com` and similar) show **Managed by Google**. Their checks
are displayed for information but are never treated as something you can fix. Accounts whose calendar hides
the domain (`primary`, or a `*.calendar.google.com` resource calendar) appear under **Accounts without a
sending domain**, with a link back to Sending limits.

What this page cannot tell you: inbox placement, a Google Postmaster score, or how Google's sending IPs are
regarded. Google sends these invitations from its own infrastructure, so an IP blacklist would test Google,
not your domain. A published DKIM key also only proves the key exists, not that Google signs with it — send
yourself a Gmail test if that matters. DMARC is checked on the exact sending domain; a record on a parent
domain is not inferred.

If a selected sender's domain needs attention, the campaign wizard adds a non-blocking note with the top
findings and a link here. Sending is never stopped by it.

## Common scenarios

**"Invite 5,000 people over two weeks from three mailboxes."**
Sorted list → campaign with all three mailboxes, split evenly → check *When it will finish* → start now.
Monitor the progress bar once a day; nothing else is needed.

**"It must finish before Friday."**
Set *Stop sending by* Friday in the wizard. If the estimate says it will not make it, add a mailbox, raise the
daily cap, or narrow the groups. Starting anyway is fine — the campaign simply ends on Friday with people
left pending, and they stay uninvited for a follow-up campaign.

**"This list was already invited last month for another event."**
The audience preview will show 0. Tick *Also invite people who were already invited*; the toast reports how
many were repeat invitations. Do not create a new list just to bypass the memory.

**"A mailbox got rate-limited mid-campaign."**
Leave it alone. It cools down, its queue moves to the healthy mailboxes in the same campaign, and it refills
on its own afterwards. Pause the campaign only if you want to stop everything.

**"Two campaigns need to run at the same time."**
Fine — they share the mailboxes' budgets. Expect each to take roughly twice as long as it would alone; the
planner in each wizard already accounts for the caps, so trust *When it will finish*.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Campaigns tab says "No Google accounts linked yet" | No active account | Connect one under **Google accounts** |
| Campaigns tab says "No contact lists ready yet" | No list has been sorted | Upload a list and run segmentation |
| "list has no segmentation result" when starting | The list was never sorted (or the sort failed) | Sort the list, then start again |
| "The AI returned an incomplete segmentation" | The model's answer was cut off or was not valid JSON | Try again; for a large list, Retry resumes completed batches. If it repeats, choose a model with a larger output limit or split the list |
| List is too large to sort | Above the **100,000-row** limit, or the assembled content is above **100 MB** | Split the file into smaller lists and sort each one; raise `LIST_MAX_ROWS` / `LIST_MAX_UPLOAD_MB` only with server memory headroom |
| Large list stays on "Sorting" | The background worker is processing AI batches, or the worker is not running | Wait and watch the row count; if it never moves, check `docker compose logs app-worker --tail 100` and that the worker was rebuilt |
| Large list failed | An AI provider/rate-limit/format error occurred after retries | Press **Retry**; completed batches are reused. Check Settings → AI if it repeats |
| Begin sending refuses: audience empty | Everyone was already invited, or the chosen groups are empty | Enable re-inviting, or pick a different list/groups |
| Campaign is "Sending" but nothing goes out | Outside sending hours, caps already used by another campaign, or the mailbox is paused/cooling | Check **Sending limits**; wait for the window or add a mailbox |
| `N didn't go through` chip | Some recipients failed (bad address, provider refusal, expired Google authorization) | Open **See who failed and why**; reconnect the account if the error says `invalid_grant`; failures re-queue automatically |
| Scheduled campaign is Paused with a reason | Its audience was empty at activation | Fix the audience, then Resume |
| Invitations fail with `invalid_grant` | The sending account's Google OAuth refresh token expired or was revoked (often after 7 days while the OAuth app is in Testing) | **Google accounts → ⋯ → Reconnect Google**; publish the OAuth consent screen to production; for a service account, check its key and domain-wide delegation |
| Attendance sections are empty | Zoom reports not readable, or the call has not happened | **Calls → Sync**; if it stays empty, Settings → Video conferencing → **Check access** |
| Synced, but 0 attended while View results lists people as Walk-ins | The call has no invited list linked | Link it to the campaign or invitation that sent the invitations, then Sync. Campaign-linked calls pick this up automatically |
| “Zoom has no report for this call yet”, or the call stays Pending with `HTTP 404` | Zoom has no past call under that ID, type or host | Press **Edit call**, set the right **Type of call**, paste the numeric ID or join link, pick the hosting Zoom account, then save. The panel also tries the other type and other hosts automatically |
| Call stays Waiting and View results shows `HTTP 401` | The host's Zoom authorisation is dead | Disconnect the host in Settings → Video conferencing, then Connect again |
| Zoom says "Invalid access token" | The authorisation is dead (recreated app, rotated secret, changed scopes) | Disconnect the host, then Connect again |
| Numbers differ between campaign and Statistics | Different windows/denominators | See *What the words mean* above |

Server-side failures (deploy, Redis, worker restarts) are covered in [`DEPLOYMENT.md`](DEPLOYMENT.md) §6 and
[`runbook.md`](runbook.md).

## Where this lives in the code

| Area | File |
|---|---|
| Campaign schema, allocation, pace planner | `app/src/domain/campaign.ts` |
| List parsing, chunked upload, indexed segmentation, 100k taxonomy/batches | `app/src/domain/listSegment.ts`, `listUploadStore.ts`, `app/src/api/routes/listUploads.ts`, `listSegmentBatch.ts`, `app/src/workers/listSegment.ts` |
| Rich-text calendar descriptions and sanitization | `app/src/lib/richText.ts`, `app/public/app.js` (`rich*` helpers) |
| Zoom ID normalisation and call recovery | `app/src/video/zoomId.ts`, `app/src/video/zoom.ts` |
| Attendance segments and call-report payloads | `app/src/domain/attendanceSegments.ts`, `attendanceRoster.ts` |
| Status machine, start/stop validation | `app/src/domain/campaignLifecycle.ts` |
| Freeze, send, redistribution, end | `app/src/domain/campaignDispatch.ts` |
| Who gets invited (dedupe) | `app/src/domain/audience.ts` |
| Mailbox readiness and batch arbitration | `app/src/domain/campaignSchedule.ts` |
| Campaign funnel | `app/src/domain/campaignStats.ts`, `campaignStatsCollect.ts` |
| Campaign CRM merge, notes, history, CSV | `app/src/domain/campaignCrm.ts`, `campaignCrmCollect.ts`, `campaignCrmExport.ts`, `campaignNotes*.ts`, `rsvpHistory*.ts` |
| Cross-campaign rollup | `app/src/domain/statsOverview.ts`, `statsCollect.ts` |
| Statistics export tables | `app/src/domain/statsExport.ts`, `statsExportCollect.ts` |
| HTTP routes | `app/src/api/routes/campaigns.ts`, `invites.ts`, `sessions.ts`, `stats.ts` |
| Panel views and card actions | `app/public/app.js` (`campaignActions`, `renderCampaigns`, `crmHtml`) |
| Design notes for all of the above | [`architecture.md`](architecture.md) — *Senders & campaigns*, *Scheduling and ending*, *Audience*, *Campaign CRM* |

The short version for reading code: **a campaign is the only object that owns per-recipient state.** Lists,
mailboxes, video calls and reply automations are shared and outlive any single campaign.
