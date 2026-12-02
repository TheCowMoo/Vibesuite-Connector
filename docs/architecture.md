# Architecture Notes

See the top-level README for an overview. This file records the design decisions and the
spec-to-implementation mapping. For how to *use* the panel (setup, invitations, campaigns,
reading the numbers), see [`USING.md`](USING.md).

## Multi-tenancy model

There are two levels:

1. A **workspace** is the client tenant. Every connection, list, campaign, call, invitation,
   document, AI/Video/Team/System-email setting, Zoom host, Advisor analysis, copy-pattern cache,
   verification status and domain-health index belongs to one workspace. Records carry
   `workspaceId`; scoped indexes live under `workspace:{id}:*`. API requests and worker jobs run
   inside an `AsyncLocalStorage` workspace context, and direct id lookups return `null` when the
   record's workspace does not match. The active workspace comes from an HttpOnly cookie and is
   re-validated against the user's membership on every request — never from a request body.
2. A **connection** is the sending/integration unit inside a workspace, binding one Google Calendar
   to one GHL location. Each connection stores its own auth (Google `oauth`/`service_account`, GHL
   `oauth`/`api_token`), calendar id, location id, and optional webhook URLs. All runtime keys are
   namespaced by `connectionId` (`conn:{id}:*`), and the Google watch channel maps back to a
   connection via `watch:byChannel:{channelId}`.

An account can belong to several workspaces with a different role in each. Owners own the
workspace plan and lifecycle; admins manage integrations/settings/people; members run campaigns;
viewers are read-only. Plan limits are checked server-side and stored on the workspace record.
Archived workspaces are excluded from request resolution but remain visible to their owners for
export, restore and (after a typed-name confirmation) purge. The migration script maps all
pre-workspace records into the stable `default` workspace and can be run with `--dry-run`.


## Data flow (async, event-driven)

1. Google Calendar POSTs an empty-body notification to `/webhooks/google/calendar` with all
   routing info in `X-Goog-*` headers.
2. `app-api` validates `X-Goog-Channel-Token` against the stored channel, resolves the channel to
   a **connection**, returns `200 OK` *before* enqueuing (see the sweep in step 6 for why that
   ordering needs a safety net), and enqueues a per-connection `process-sync` BullMQ job.
3. `app-worker` loads the connection, acquires a per-connection Redis lock (`SET NX EX 5`) for
   dedupe, then:
   - full sync (`events.list` + `timeMin`) if no `nextSyncToken` exists, or
   - incremental sync (`events.list` + `syncToken`), handling `410 Gone` by resetting.
4. Attendee `responseStatus` is diffed against last-known state; only actual changes proceed. The same
   sync appends changed statuses to the per-event RSVP history (the CRM's forward-only timeline).
5. Each change maps through the transform matrix and dispatches to GHL using that connection's
   credentials and webhook URLs.
6. **Safety net.** A reconciliation sweep (`scheduler/reconcile.ts`) calls `processSync()` for every
   active connection — every `SYNC_RECONCILE_INTERVAL_MS` (default 15 min, `0` disables) and once at
   worker startup. Since step 2 answers Google *before* it enqueues, a dropped notification or a
   failed enqueue has no retry path; the sweep is what recovers it. `processSync()` is idempotent (a
   per-connection lock, a state diff, and a `SET NX` dispatch claim), so an unchanged connection is a
   cheap no-op, and a sweep overlapping a live sync skips that connection rather than double-sending.
   One failing connection never aborts the pass (`domain/reconcile.ts` — the loop is dependency-free
   so exactly that property is unit-tested).

## Redis keys

| Key | Purpose |
|---|---|
| `workspace:{id}` | workspace record: name, slug, status, branding, plan/limits, billing owner |
| `workspace:user:{userId}:workspaces` | set of workspace ids the user belongs to |
| `workspace:{id}:members` / `workspace:{id}:member:{userId}` | membership index and role/status record |
| `workspace:{id}:connections` / `:lists` / `:campaigns` / `:sessions` / `:invites` / `:invite:schedules` | per-workspace record indexes |
| `workspace:{id}:knowledge:*`, `:zoom:*`, `:domain:health:index`, `:email:verify:*` | workspace-scoped document, host, domain and verification caches |
| `workspace:{id}:settings:ai` / `:video` / `:team` / `:systemEmail` / `:digest` | workspace settings (credentials encrypted) |
| `workspace:{id}:digest:sent:{YYYY-MM-DD}` | weekly results email claimed for that local send day (SET NX, 8-day TTL) |
| `workspace:{id}:advisor:*`, `:copy:patterns` | workspace Advisor and copy-pattern caches |
| `workspace:{id}:usage:{YYYY-MM}` | monthly invitation/campaign counters used by plan limits |
| `workspace:{id}:audit` | newest-first workspace audit entries (200 max) |
| `workspaces:index` | set of all workspace ids |
| `connections` | set of connection ids (worker iteration; API listing uses the scoped index) |
| `conn:{id}:meta` | connection metadata (no secrets) |
| `conn:{id}:secrets` | encrypted OAuth/API tokens (AES-256-GCM) |
| `conn:{id}:sync:token` | `nextSyncToken` |
| `conn:{id}:sync:state` | hash `eventId -> JSON{email:responseStatus}` |
| `conn:{id}:rsvp:history:{eventId}` | hash `email -> JSON[{status, at, initial?}]`, capped at the last 20 observations |
| `conn:{id}:ghl:log:{eventId}` | hash `email -> JSON[{at, rsvp, ok, contactFound?, webhook?, error?}]`: each reply handed to GoHighLevel, last 10 |
| `conn:{id}:lock` | per-connection dedupe lock (`SET NX EX 5`) |
| `conn:{id}:dispatch:seen:{fp}` | idempotency guard for a dispatched change (5-min TTL) |
| `watch:byChannel:{channelId}` | channel metadata (connectionId, token, resourceId, expiry) |
| `conn:{id}:watch:channel` | connectionId -> channelId |
| `conn:{id}:map:event:{eventId}` | event -> `{appointmentId, contactId}` |
| `conn:{id}:map:contact:{email}` | email -> contactId cache (1h TTL) |
| `oauth:state:{state}` | pending OAuth state -> connectionId (10-min TTL) |
| `sender:profile:{conn}` | per-mailbox load profile (daily cap, delay, ramp, window) |
| `sender:day:{conn}:{YYYY-MM-DD}` | hash `sent` / `failed` counters for the mailbox (35-day TTL) |
| `sender:hour:{conn}:{YYYY-MM-DDTHH}` | hourly send counter (3-hour TTL) |
| `sender:state:{conn}` | health state: `errorStreak`, `cooldownUntil`, `lastSentAt`, `lastError` |
| `campaign:{id}` | campaign record (audience, event, senders, distribution, status) |
| `campaign:{id}:recipients` | hash `email -> JSON{connectionId,status,sentAt,eventId,error}` |
| `campaign:{id}:queue:{conn}` | list of pending emails assigned to that mailbox |
| `campaign:{id}:sender:{conn}` | hash `sent` / `failed` for that mailbox inside the campaign |
| `campaign:{id}:dispatch:{email}` | idempotency guard: a recipient is invited once per campaign (30-day TTL) |
| `campaign:{id}:crm:notes` | hash `personKey -> JSON{followUp, note, updatedAt, updatedBy}` (campaign-scoped CRM notes) |
| `email:verify:{email}` | cached GHL pre-send verification result (30-day TTL by default) |
| `list:{id}:verify` | verification run status, progress and counts |
| `list:{id}:verify:results` | hash `email -> JSON{result, risk, reasons, checkedAt}` for the list |
| `campaign:{id}:verification` | frozen verification snapshot for the campaign audience |
| `campaign:{id}:verification:audience` | JSON list of the frozen audience, including excluded addresses |
| `campaign:{id}:copy-suggestion-lock` | one AI Copy Coach request per campaign at a time (60-second TTL) |
| `copy:patterns` | cached observational copy-feature patterns across started campaigns (60-minute TTL) |
| `copy:web-research:{hash}` | cached cited web-research sources for a Copy Coach objective (7-day TTL) |
| `domain:health:{domain}` | cached DNS snapshot for one sending domain (6-hour TTL by default) |
| `domain:health:index` | set of domains that have a cached snapshot |
| `domain:health:lock:{domain}` | refresh lock, so two operators cannot fire the same DNS burst (`SET NX EX 90`) |
| `conn:{id}:calendarEmail` | real address behind a `primary`/resource calendar (24-hour TTL; `-` means Google had none) |
| `advisor:analysis` | latest Advisor analysis (snapshot + label→id targets + recommendations) |
| `advisor:applyLog` | append-only audit of every Apply, newest first (200 max) |
| `session:{id}` | session record, including its simple result webhooks, after-call action snapshot, workflow assignments and the last preview |
| `session:{id}:attendance` | normalized report: per-person behavior, poll summary, raw Q&A/registration rows |
| `session:{id}:dispatch:seen:{fp}` | per-person attendance delivery guard (5-min TTL) |
| `session:{id}:workflow:{email}` | the GHL workflow already applied to this person in this call (30-day TTL) |
| `session:{id}:workflow:lock:{email}` | short lock around one workflow application (`SET NX EX 300`) |
| `lists:index` | set of list ids |
| `lists:summary` | hash `id -> JSON{name, criteria, rowCount, hasResult}` for the Lists page |
| `list:upload:{id}` | in-flight chunked-upload metadata, with a TTL (`LIST_UPLOAD_TTL_MINUTES`, default 60) |
| `list:upload:{id}:chunks` | hash `index -> text` for an in-flight upload; deleted on complete/abort |
| `list:{id}` | full uploaded list + segmentation result |
| `list:{id}:segment` | background sort status/progress (`queued`, `running`, `done`, `failed`, `cancelled`) |
| `list:{id}:segment:batches:{runId}` | checkpointed AI batch results for resume |
| `auth:user:{id}` / `auth:email:{emailLower}` | team user record and email → id index |
| `auth:session:{sha256}` / `auth:logins:{userId}` | one login session and the set of that user's session hashes |
| `auth:passwordReset:{sha256}` | one-time password-reset record (user, issued/expiry, requested IP); the raw token is never stored |
| `auth:passwordResetByUser:{userId}` | the only active reset hash for a user, so a new request replaces the old link |
| `auth:passwordResetAttempts:{key}` | forgot/reset rate-limit counter (15-minute window) |
| `auth:signup:{id}` | webhook-issued signup record (workspace, fixed email, role, status, delivery facts, sealed token for idempotent replay); 30-day retention |
| `auth:signupToken:{sha256}` | signup token → record id, retained with the record so a repeat visit gets a clear “used/expired” message; status is what blocks reuse |
| `auth:signupByEmail:{emailLower}` | newest pending signup id for that email, so reissuing revokes the previous link |
| `auth:signupIdempotency:{sha256}` | webhook `eventId` → signup id (24-hour TTL) |
| `auth:signupAttempts:{key}` | signup webhook and acceptance rate-limit counters |
| `workspace:{id}:signups` | workspace index of signup records; cleaned by workspace purge |
| `workspace:{id}:signup:lock` | short `SET NX EX` lock around final acceptance, so the member limit cannot be raced |

The secondary run keys below stay keyed by record id (`campaign:{id}:*`, `list:{id}:*`,
`session:{id}:*`, `conn:{id}:*`) because they are only reached after the parent record has been
loaded inside the active workspace. Invitations, calls and campaigns add the parent id to the
workspace's scoped index; deleting a workspace scans and removes only the ids found in that index.

## List uploads

Small pasted lists still use one `POST /api/lists` JSON request. Files and large pasted lists use a
resumable upload instead:

1. `POST /api/list-uploads` records the declared byte size and chunk count and returns an `uploadId`.
2. The browser slices the file by **bytes**, decodes each slice with a streaming UTF-8 `TextDecoder`
   (so a multi-byte character can straddle two slices), and sends
   `PUT /api/list-uploads/:id/chunks/:index` sequentially.
3. Chunks are stored as a Redis hash (`list:upload:{id}:chunks`) with a TTL. Retrying an index
   overwrites it, so a failed request can be repeated safely.
4. `POST /api/list-uploads/:id/complete` joins the chunks, verifies the UTF-8 byte count matches the
   declared file size, applies the row/content limits, creates the normal `list:{id}` record, and
   deletes the temporary keys. `DELETE /api/list-uploads/:id` discards a failed upload.

Each chunk stays well below the nginx/Fastify **25 MB** request limit. `LIST_MAX_UPLOAD_MB` (default
100), `LIST_MAX_ROWS` (default 100,000), and `LIST_UPLOAD_CHUNK_MB` (default 4) are configurable
ceilings; the complete list is still assembled into one Redis string, so the upload ceiling should
stay within the API container's memory headroom.

## List segmentation

Small lists (up to **2,000 rows** and 250,000 characters) use the immediate one-call path. The route
sends numbered rows and asks for an index-only response:
`{"segments":[{"name":"...","reason":"...","rowIndexes":[0,4,9]}]}`. `mergeIndexedSegments()` rejects
out-of-range/duplicate indexes and puts skipped rows into **Unsorted**.

Lists above that threshold use the `list-segment` BullMQ queue and the `app-worker` process. A 100k list
is never sent to the model in one request:

1. **Taxonomy** — a deterministic, evenly spread sample of `LIST_SEGMENT_TAXONOMY_SAMPLE` rows (default
   500) produces 3–8 named groups. This call is made once and reused by every batch.
2. **Assignment** — the list is split into `LIST_SEGMENT_BATCH_SIZE` batches (default 500). Each prompt
   contains the fixed group indexes and only the rows in that batch; the model returns local
   `rowIndexes`. Batches run with `LIST_SEGMENT_AI_CONCURRENCY` (default 4) and retry transient errors.
3. **Merge** — `mergeBatchResults()` maps local indexes back to the original rows, de-duplicates global
   assignments, and places every skipped row in **Unsorted**. Every row is present exactly once.

Completed batches are stored in `list:{id}:segment:batches:{runId}`. A worker retry reuses them, so a
rate-limit or provider failure does not re-spend the tokens from finished batches. The operator can
cancel between batches; the job stops after in-flight requests finish and is marked `cancelled`.

Progress is stored in `list:{id}:segment` and exposed on the list card/summary API. The list-management
API returns segment names, counts, and a preview (25 rows per group) rather than the full result; the
full result stays in Redis for campaign and invitation extraction. `lists:summary` avoids parsing every
full list record on the Lists page.

Uploads are capped at **100,000 rows** and **100 MB** of assembled content by default
(`LIST_MAX_ROWS`, `LIST_MAX_UPLOAD_MB`). Provider JSON modes are
requested where supported (OpenAI/DeepSeek `response_format`, Gemini `responseMimeType`); Claude uses
the strict prompt and an 8,192-token batch ceiling. A malformed batch is retried; the immediate path
still returns an actionable 502 rather than the raw `JSON.parse` error.

## Senders & campaigns

A **Sender** is a connected Google account plus a load profile: `dailyCap`, `minDelayMs`, an
optional warming **ramp** (`startDailyCap` + `incrementPerDay` + `maxDailyCap` from a start date), a
**send window** (hours + weekdays + IANA timezone, evaluated with Node's built-in
`Intl.DateTimeFormat`) and a health state with an automatic **cooldown** after repeated failures.
`dailyCap` is the blast size: one send puts every recipient this account may contact today on a
single Calendar event. Limits are **per mailbox and global** — every campaign drawing on that mailbox
shares one daily counter. `dailyCapFor()` always clamps the ramp value to `dailyCap`, so raising the
ramp can never exceed the hard ceiling.

A **Campaign** freezes an audience (`listId` + optional segment names), an event payload
(title/description/start/end/timezone and an optional Zoom join link resolved from the linked
session) and a list of sending mailboxes. `startCampaign()` extracts and de-duplicates recipients,
drops anyone already invited for that list, then partitions them with `computeAllocation()` —
a percentage/weight split honouring per-sender `quota`, with the rounding remainder handed out
round-robin and the result assigned with `allocateEmails()` so each mailbox's queue is interleaved
from the source order rather than a contiguous block.

`share` is stored as a relative weight, not necessarily a whole percentage: campaigns created before
the percentage UI carry values such as 1 / 2 / 1. `sharePercents()` normalises both forms to whole
percentages that add up to 100, and `distributionMode()` derives the card's “split evenly / custom”
label from those percentages. The stored `distribution.mode` is therefore a summary, not the source
of truth. A zero share excludes an account from the initial split and from quota overflow; if every
active share is zero (a legacy record), the split falls back to even rather than sending nothing.

`sendCampaignBatch()` then sends one blast per mailbox, bounded by
`min(daily headroom, queueLength)`. The blast is one Calendar event per account (one per active copy
variant); only Google's guest-list ceiling can split it. Each recipient is claimed with a `SET NX`
key before it is included, so a retry can never double-invite. Successes bump the mailbox day
counter, the campaign counters and the list's invited set; failures mark the recipients, increment
the sender `errorStreak`, and are re-queued at the front so another mailbox (or the next tick) can
pick them up. Once `errorStreak` reaches `CAMPAIGN_COOLDOWN_ON_ERRORS` the mailbox enters a
`CAMPAIGN_COOLDOWN_HOURS` cooldown and is skipped until it expires or an operator hits Resume.
`redistributeStranded()` moves queued work off mailboxes that cannot progress. It treats the
**Sending accounts profile switch** as well as the campaign row switch and a cooldown as stranded; a
paused profile used to be misclassified as healthy, which could leave a queue stuck indefinitely. A
manual `sendCampaignBatch()` now runs redistribution before its send pass, and returns per-sender
`blocked` reasons when nothing could be sent, so the UI can explain a zero-send instead of showing
only "Sent 0". A Google `invalid_grant` is treated as a dead authorization: the recipient keeps the
actionable error, an OAuth connection is marked `disconnected`, and its queued work is redistributed
to healthy accounts (a service account keeps its key/delegation advice but is not marked disconnected).
The campaign flips to `completed` when no mailbox has work left. `planSchedule()` powers the
capacity planner by walking day by day and summing each mailbox's cap for that date. When the
campaign wizard supplies the percentage split, it also passes an `allocation` map: each mailbox can
only send the people assigned to it, so a low-cap 90% mailbox is not mistakenly bailed out by a
high-cap 10% mailbox. The planner reports `assigned`, `unassigned` (left over after quotas),
`scheduled` and `remaining`, and `POST /api/campaigns/plan-preview` returns the per-account
`allocation` that the wizard shows beside each percentage.

### Distribution engine

`startCampaignScheduler()` runs inside the sync worker as a self-rescheduling loop
(`CAMPAIGN_TICK_INTERVAL_MS` + up to 10% jitter), and a tick is never started while the previous
one is still running. It returns a `SchedulerHandle`; shutdown sets its `shouldStop` flag and awaits
the current tick, which checks the flag between mailboxes and campaign claims so it stops at a safe
batch boundary. Each tick collects every mailbox that has queued campaign work and calls
`runMailbox()` once per mailbox, so **a mailbox is treated as one shared, rate-limited resource**
rather than one queue per campaign.

`orderClaims()` ranks a mailbox's campaigns by campaign priority then age, and `allocateBatch()`
gives every campaign an equal slice of the mailbox's allowance before letting leftover capacity
flow back down the priority order — a huge high-priority campaign cannot starve a small one, and
the small one still finishes. `senderReadiness()` derives the allowance from the daily headroom,
the send window and any cooldown; `dueForNextBatch()` then enforces `minDelayMs` between passes so
sends are never back-to-back. There is no hourly cap: one pass is one blast per account, sized by
the daily cap.

For bulk-round campaigns, `runMailbox()` also checks each sender's own `nextBatchAt` before adding
that campaign to the mailbox's claims. `senderBatchDue()` owns that decision; a future timer skips
only that sender, not the whole campaign. `markBatchRound(campaignId, connectionId)` writes the
timer after that sender's successful round. The old campaign-level `nextBatchAt` is a read-only
fallback for campaigns created before per-account timers existed; a sender's own timer always wins.
`activeCampaigns()` therefore no longer filters the whole campaign by one timestamp.

After the send pass, `redistributeStranded()` moves queued recipients off mailboxes that cannot
progress (paused, or inside a cooldown) onto healthy mailboxes in the same campaign, so a single
bad mailbox never strands a campaign — the cooled mailbox simply refills on its own once its
cooldown lapses. `finalizeIfDone()` then flips the campaign to `completed` when every queue is
drained. Operators can bypass the pacing (but never the caps) for one mailbox with
`POST /api/senders/:connectionId/send-now`.

### Scheduling and ending

A campaign can also be **`scheduled`** (begin later) and **`ended`** (stopped for good).
`campaignTickAction()` (`domain/campaignLifecycle.ts`) is the single place that decision lives, kept
pure so the edges are testable: a `scheduled` campaign with no start time never fires, an `active`
campaign with no deadline never auto-ends, and only `active` is subject to the deadline — except that
a `scheduled` campaign whose deadline lapsed before it ever started (a worker outage spanning the
whole window) is **ended** rather than activated, because freezing an audience that is no longer
allowed to receive anything would be pure waste.

The audience is frozen at **activation**, not at scheduling time, so anyone invited elsewhere in the
meantime is correctly skipped. `runCampaignTick()` applies the lifecycle *before* the send pass, so the
send pass only ever sees campaigns that should genuinely be sending. A scheduled campaign whose audience
turns out to be empty when it activates is flipped to `paused` with `lastError` rather than retried
silently on every tick — a scheduled failure that nobody can see is worse than a visible pause.

**Start and stop are independent.** `resolveSendPlan()` (`domain/campaignLifecycle.ts`) validates the
pair for both the wizard and the API: a start must be in the future, a stop must be after the start.
Choosing "as soon as I press Begin sending" still keeps the stop time — it is sent with the create
call and stored on the draft, so the later Begin sending press is bounded by it. That was the gap that
made the feature look unfinished: the wizard used to return early on the not-scheduled path and drop
the stop time entirely.

The deadline can also be set, changed or cleared on its own with
`POST /api/campaigns/:id/deadline` (`{ sendByAt }`, `null` clears it), for any campaign that has not
finished. `startCampaign()` and `sendCampaignBatch()` both refuse to run once `sendByAt` has passed
(`startBlockedByDeadline()`), so a manual batch cannot slip invitations out between the deadline and
the next tick. `startCampaign()` also clears `scheduledStartAt` and `endCampaign()` clears it, so a
consumed start never lingers in the UI.

Pace versus deadline is computed server-side by `invitedByDeadline()` (`domain/campaign.ts`) against
day-end **timestamps**, not date strings: the old `toISOString().slice(0, 10)` comparison moved a late
evening deadline to the next UTC day and mis-warned by one day. `POST /api/campaigns/plan-preview`
runs the same `buildAudience()` + `planSchedule()` for a campaign that does not exist yet, which is
what the wizard's "When it will finish" line shows.

Ending leaves the queues intact: `counts.pending` keeps reporting who never went out, and those people
stay uninvited (`list:{id}:invited` never recorded them), so a follow-up campaign picks them up. It is
**not** a recall — invitations already sent remain in people's calendars.

### Stats & attribution

`buildCampaignStats()` is pure: it folds the frozen recipient records, the per-mailbox Google RSVP
state (`conn:{id}:sync:state`, read via `stateStore.getStates()`) and the linked session's Zoom
attendance into one funnel — invited → sent/failed/queued → accepted/declined/tentative/no-reply →
attended/no-show — and emits the same numbers broken down **per sending mailbox**. Every figure is
attributable to the mailbox that actually created the calendar event, because each recipient row
keeps its `connectionId` and `eventId`. Rates are real percentages of real denominators
(`rsvpRate = (accepted + declined + tentative) / sent`, `failedRate = failed / (sent + failed)`,
`acceptanceRate = accepted / sent`, `responseRate = accepted / (accepted + tentative)`,
`attendanceRate = attended / (accepted + tentative)`), never estimates. `failedRate` is the
attempted-send failure rate; it is Google API/event-creation failure, not an email bounce. `responseRate` is the campaign KPI: it deliberately excludes declines
and silence, so it answers “when someone gave us a positive or possible answer, how often was it a
definite yes?”. Delivery/bounce/open metrics are still absent for Calendar invitations; the separate
pre-send GHL mailbox verification below is not a bounce signal.

## Email verification (pre-send)

Google sends the Calendar invitation, and the Calendar API exposes only attendee `responseStatus`
(`accepted` / `declined` / `tentative` / `needsAction`) — no delivered or bounced field. The optional
GHL Email Verification check is therefore a **pre-send mailbox check**, never a bounce number.

`ghl/emailVerification.ts` calls:

```
POST /email/verify?locationId=<locationId>
Version: v3
Scope: lc-email.readonly

{ "type": "email", "verify": "person@example.com" }
```

The response is normalized to `result` (`deliverable`, `undeliverable`, `do_not_send`, `unknown`,
`catch_all`), `risk`, `reasons` (for example `mailbox_does_not_exist`) and `isEmailValid`. The endpoint
requires a location on **LC Email or Mailgun**, and GHL bills the check to that location/company wallet
(approximately $2.50 per 1,000 checks). Existing GHL OAuth connections must reconnect after
`lc-email.readonly` is added to the app; private tokens need the scope added.

**Run.** `POST /api/lists/:id/verify` queues `email-verify-queue`. The worker
(`workers/emailVerification.ts`) extracts the selected audience, reuses `email:verify:{email}` cache
entries for free, checks only uncached addresses, and caps new checks at `EMAIL_VERIFY_MAX_PER_RUN`
(10,000 by default). Progress and counts live in `list:{id}:verify`, results in
`list:{id}:verify:results`. A fatal scope/provider/wallet/rate-limit response stops the run with an
actionable message; ordinary per-address failures are counted and can be retried. The Lists page shows
the estimate before spending and supports cancellation between chunks.

**Policy.** `applyVerificationPolicy()` is deliberately warning-only:

| Result | Send? | Why |
|---|---|---|
| `deliverable` | yes | GHL believes the mailbox exists |
| `undeliverable` | **no** | GHL says it does not |
| `do_not_send` | **no** | GHL suppression / unsafe to send |
| `catch_all` | yes, warning | the domain accepts everything, so existence cannot be confirmed |
| `unknown` | yes, warning | no verdict |
| unchecked | yes, warning | no verification result exists |

`startCampaign()`, one-off invite sends and scheduled invite rounds all apply the same policy. The
frozen audience and its results are copied to `campaign:{id}:verification` and
`campaign:{id}:verification:audience`, so campaign detail, the CRM, Statistics and exports can show
what was excluded even after the list changes.

**What it is not.** This is not delivery, bounce, complaint or inbox-placement data for the Calendar
invitation. Gmail DSN parsing was deliberately not adopted; Google Calendar does not expose a reliable
per-invite bounce signal. GHL reminder delivery status (if/when the reminder layer exists) would be a
separate metric for reminders, not for the invite.

## Campaign CRM

The CRM is a **read model**, not a new source of truth. It joins the existing recipient, RSVP, Zoom and
source-list data and adds campaign-scoped notes/follow-up plus forward-only RSVP history. The pure layer is
`domain/campaignCrm.ts` (`buildCampaignCrm()`, filters, sort, summary); `campaignCrmCollect.ts` does the
I/O; `campaignCrmExport.ts` flattens rows into the existing `ExportTable`; `rsvpHistory.ts` +
`rsvpHistoryStore.ts` own change history; `campaignNotes.ts` + `campaignNotesStore.ts` own notes.

**Row shape.** Each `CampaignCrmRow` keeps `key` (normalized email, or `walkin:<name>`), optional
name/company/phone, `walkIn`, the frozen recipient facts (`connectionId`, `senderName`, `variant`,
`sendStatus`, `sentAt`, `eventId`, `sendError`), `rsvp`, `rsvpHistory`, `zoom`, the Zoom timing/behavior
fields, and optional `note`. Names are best-effort and never used as identity: Zoom display name first,
then the source list row (matched by normalized email), then the email. The list is the live list's
current `result`, so a row removed since the send loses its name but not its invitation.

**Reply and Zoom are separate axes.** `rsvp` is `accepted | declined | tentative | needsAction | none`.
`zoom` is `attended | partial | didnt_join | walk_in | not_tracked | not_invited`. A sent recipient absent
from a report is `didnt_join` only when the report explicitly lists them as a no-show; a sent person who
is in neither Zoom set is `not_tracked`. Pending/failed recipients are `not_invited`, never no-shows.
Walk-ins come from `attendance.attendedNotInvited` and are separate rows; they do not contribute to the
invited/RSVP denominators. "Said yes but didn't join" is a filter combination, not a stored status.

**History.** `recordRsvpHistory()` runs in `workers/pipeline.ts` after `saveStates()` on **incremental**
syncs, where actual status changes are known. It reads the existing per-event hash, appends only when the
normalized status actually changes, marks the first entry `initial`, and keeps the last 20. It is
idempotent, so a repeated sync adds nothing. Full syncs deliberately do **not** snapshot every calendar
event: that would write history for unrelated meetings, and the campaign recipients' baseline is lazy.
Google does not expose a response timestamp; `at` is when our sync observed the change. The first
CRM/export read calls `ensureRsvpBaseline()` for sent recipients with an event id. That writes an
`initial` entry with `HSETNX` only when the email has no history at all; it never invents a reply time and
is the only write performed by the read route. Deploying the feature is therefore the baseline; anything
before it cannot be backfilled.

**Notes.** The key is the normalized email, or `walkin:<normalized name>` for a walk-in with no email.
`campaign:{id}:crm:notes` is a hash, so the note follows the campaign, not the list. Values are
`{followUp: none|todo|contacted|done, note <= 2000 chars, updatedAt, updatedBy}`. A save with
`followUp: none` and an empty note deletes the field; deleting the campaign deletes the whole hash. Reads
are available to anyone who can open the campaign; writes require `owner`, `admin` or `member`.

**API and export.** `GET /api/campaigns/:id/crm` accepts `q`, `rsvp`, `zoom`, `send`, `sender`, `variant`,
`followUp`, `sort`, `offset`, `limit` (1–200, default 50). `rsvp` is the one multi-select filter: values may
be comma-separated (`accepted,tentative`) or repeated (`rsvp=accepted&rsvp=tentative`), and a row matches
**any** selected reply. `no_reply` maps to a row's `needsAction`; `none` means no invitation was delivered.
Unknown values are dropped and duplicates are removed. The People tab sends `limit=10`; the full view
sends 50. The response carries the unfiltered `summary` plus the filtered page, so filtering never rewrites
the campaign totals. `GET /api/campaigns/:id/crm/export` runs the same query parser with
`{paginate: false}` and returns **all matching rows** as a UTF-8-BOM CSV named
`vibesuite-campaign-people-<slug>-<date>.csv`. `PATCH /api/campaigns/:id/crm/notes` validates the person
key, follow-up enum and 2,000-character limit.

**Warnings.** The collector emits explicit warnings for no linked call, no Zoom report, a report generated
before the last invitation, a report covering fewer invited people than were sent, and walk-ins without an
email. A missing report never becomes a fake "didn't join" verdict.

**Known gaps.** There is no GHL contact id on the recipient row, so the CRM cannot deep-link to a contact;
names are best-effort; and there are no RSVP timestamps or comments from Google.

## Video calls and join links

Sessions reference a provider (`zoom` is the only implemented one) and an external id. The Zoom
integration is **read-only and retrospective**: every call it makes is a `GET`, and nearly all of them
are `/report/*`, which only exist after the session has ended. It cannot create, edit, start or list
webinars.

### Two Zoom authorisation modes

`zoomAuthMode` in the video settings picks how a token is obtained. It defaults to **`user`** (the
General App). Server-to-server is still selectable, and it is also the automatic fallback for a
campaign with no host chosen — so an install that only has the old S2S credentials keeps working
untouched even though the default moved.

| Mode | Credentials | Token | Who it can read |
|---|---|---|---|
| `s2s` | `accountId` + `clientId` + `clientSecret` pasted into Settings → Video conferencing | `grant_type=account_credentials`, no refresh token, re-requested hourly | the whole Zoom account that owns the app |
| `user` | a **user-managed General App** (`ZOOM_OAUTH_CLIENT_ID/_SECRET`); hosts are authorised once into a shared pool | `grant_type=authorization_code` once, then `grant_type=refresh_token` | only what that host can see |

### One pool of hosts, one host per campaign

Zoom accounts are **not** attached to a Google account. A campaign is the thing that has one webinar,
one host and possibly several sending mailboxes, so the choice lives there:

- `zoom:accounts` (set), `zoom:account:{userId}` (email, `reportAccess`) and
  `zoom:account:{userId}:tokens` (sealed with `CREDENTIALS_ENCRYPTION_KEY`) form the pool.
- `Campaign.zoomUserId` names this campaign's host. Authorising from the campaign card
  (`/oauth/zoom/start?campaignId=…`) both adds the account and selects it.
- `applyCampaignZoomHost()` (`domain/campaignZoom.ts`) stamps the host onto the campaign's linked
  session, because `syncSession()` only reads the session and should not have to look up a campaign in
  reverse. `planSessionZoomStamp()` (`domain/campaignZoomPlan.ts`, pure) decides whether a write is
  needed: an unchanged host is a no-op, and clearing a campaign's host only clears the session when the
  session was still holding *that* host, so a session-level override is never stomped on.
- Sessions created outside a campaign can name a host themselves; that is the override.

Tokens are cached in-process per Zoom user id — never in one shared slot — and refreshed in place.
Zoom may rotate the refresh token; the rotated value is persisted. An `invalid_grant` drops that host's
tokens but keeps the account listed, so the error is "reconnect this host" rather than silently falling
back to another identity.

`chooseZoomTokenSource()` (`video/zoomAuth.ts`) is the single, pure decision point. It takes the pool
and the requested host, and refuses to guess when the pool holds several hosts and nothing names one.

### Reports are optional; attendance is not

A user-managed app authorised by a **non-admin host** is refused the report endpoints (401/403). That
is expected, not an error, and it is handled:

1. the refusal is recorded as `reportAccess: 'denied'` on that host in the pool, so we stop probing
   every sync (every campaign reusing the host benefits). Zoom reports a missing scope as **400 code
   4711**, not 403 — `isScopeDenied()` recognises that shape, and the probe's own message is kept as
   `reportDetail` so the UI can quote Zoom instead of showing "unknown";
2. `fetch()` falls through to `GET /past_meetings|past_webinars/{id}/participants`, which a host can
   read for their own meetings (retrying with the double-encoded `uuid` when the numeric id 404s);
3. absentees, polls and Q&A come back empty, and a `notes` entry is stored on the session and shown
   in the UI so an empty section is explained rather than looking broken.

Attendance and no-show tagging still work in that mode because `buildReport()` derives no-shows from
invited − attended (`domain/attendance.ts`); the report's absentee list is informational only. Hosts
that *are* account admins, or whose app has been granted the report scope, get the rich path
automatically — "Check access" re-probes without reconnecting.

Report access is judged by the **participants** call attendance actually makes, never by
`/report/users/{id}/meetings` — that endpoint needs `report:read:user:admin`, a scope nothing else uses,
and asking for it made the UI demand a scope the app might not even offer. Connecting therefore stores
`reportAccess: 'unknown'`; the first sync, or **Check access**, records the real verdict.

`Check access` runs `probeZoomCapabilities()` against the newest finished call and records one entry per
endpoint (`participants`, `absentees`, `polls`, `qa`) on the account. `classifyCapability()` labels each
as **available**, **empty** (that call had none), **missing** (404 — no such report for that kind of call,
e.g. Q&A on a plain meeting), **denied** (scope refused, with the scope Zoom names) or **unknown** (retry
later). The UI renders that matrix under the host as four fixed rows — Report, Result, Scope to add — so
“add a scope”, “your plan has no Q&A” and “that meeting ran no polls” are visibly different answers.
A row that was never probed says **not checked** rather than disappearing, and the newest `checkedAt`
is printed underneath. A cached denial still buys exactly one verification attempt
per host per process (`shouldAttemptReports()`), verdicts left by the retired probe (`isProbeEraDenial()`)
are presented as unknown rather than contradicting reality, and `scopesFromDenial()` turns Zoom's refusal
into a copyable scope.

Zoom answers a **401** when the token itself is dead — the usual cause is an app that was recreated, a
rotated secret, or scopes/management type that changed after authorising, since a refresh token cannot
survive any of those. `isInvalidToken()` routes that case away from the scope logic: the host's tokens are
dropped (the account stays listed, so campaigns still point at it) and the error asks for
Disconnect → Connect rather than echoing "Invalid access token".

### Who counts as invited, and when a report is ready

`syncSession()` needs two things to turn Zoom's participant list into attendance: the call's **invited
set**, and a report that actually exists.

The invited set is resolved by `resolveInvitedEmails()` (`workers/attendance.ts`) through
`pickInvitedEmails()` (`domain/sessionAudience.ts`), in this order: the **frozen recipients of every
campaign that links the session** (only rows with `status: 'sent'` — a pending or failed recipient was
never invited), then the linked invitation's list + segments, then a list attached to the session. It used
to read `session.inviteId` only, which left every campaign-linked call with an empty audience: Zoom's
participants all fell into `attendedNotInvited`, the panel showed 0 attended / 0 no-show, campaign stats
lost all attendance and GHL dispatch sent nothing. When the audience is empty but people joined, the
session carries a warning saying so and the panel lists them under **"Attended — not on the invited
list"** instead of hiding them.

A missing report is not a zero. Zoom publishes reports after a call ends (webinars can take much longer),
and `GET /report/*` answers 404 until then. `zoomProvider.fetch()` returns `reportReady: false` when
neither the report call nor the `past_*` fallback answered, and `syncOutcome()`
(`domain/sessionSync.ts`) keeps the session **pending** while the call ended less than
`REPORT_RETRY_WINDOW_MS` (24 h) ago. Only a ready report is stored — an empty placeholder would tell
campaign stats that everyone who said yes was a no-show — and the scheduler re-syncs pending sessions
once an hour (`PENDING_RETRY_INTERVAL_MS`) rather than on every poll. After the window the session becomes
`synced` with a warning naming the likely causes
(wrong call type, wrong ID, wrong host), so nothing retries forever. The auto-sync dispatches to GHL only
once a `synced` report exists.

### Reading a call that moved, or was typed wrong

A 404 from both endpoints used to be terminal. `zoomProvider.fetch()` now treats the recoverable causes
explicitly, and `video/zoomId.ts` normalises what operators paste:

- **A pasted link** is reduced to its numeric ID (`/j/…`, `/w/…`, `?pwd=` and spacing all accepted);
  `/w/`, `/wc/`, `/webinar/` and `/register/` links also prove the call is a **webinar**. The
  `POST /api/sessions` and `PATCH /api/sessions/:id` routes apply the same rule, so a link can no longer be
  stored as an ID. A registration *token* link carries no usable ID and is rejected with an explanation.
- **The wrong type** is retried once with the other kind. If that answers, the data is used, the session's
  type is corrected and a note says so.
- **The wrong host** is found by a bounded sweep: up to three other authorised hosts are asked for the past
  call (one call each, `sweepOtherHosts()`). If one can see it, the sync uses that host and pins the session
  to it; the note names it so the campaign's host can be fixed too.
- **A dead token on the fallback path** takes the same invalid-token route as the report path (drop the
  tokens, ask for Disconnect → Connect) instead of looking like a missing report. `Check access` no longer
  records a 401 as "denied" either.

Every attempt — type, host, report status, fallback status and Zoom's own message — is stored on the
session as `syncDiagnostics` and shown under **"What the last sync tried"** whenever the call is not synced.
`sessionType`, `externalId` and `zoomUserId` are editable through `PATCH /api/sessions/:id`; changing one of
them resets the sync state so the scheduler retries with the new values (renaming a call does not).

### Attendance delivery: four segments, two channels

`buildAttendanceSegments()` (`domain/attendanceSegments.ts`) is pure: it splits the stored report into
`attended` (met `ATTENDANCE_MIN_SECONDS`), `partial`, `no_show` (invited, absent) and `not_invited` (joined,
not on the list), with counts and an attendance percentage. Every list is sorted by email/name so a roster
revision is stable.

The invited list is resolved by `resolveInvitedEmails()` in this order:

1. campaigns that link the session — their `status: 'sent'` recipient rows (exact);
2. the linked invitation — the **calendar attendees of the events it created** (`InviteRecord.batches` →
   `stateStore.getStates()` for each sender account), ignoring resource/group calendars, falling back to
   the selected list groups when the event has not synced;
3. a list attached to the session (`session.listId`, set through `PATCH /api/sessions/:id`);
4. none — then every joiner is `not_invited`, and no no-shows are invented.

`dispatchSession()` resolves the **action account** as
`session.attendanceActionConnectionId ?? session.connectionId`. The call account still owns Zoom/Google
sync; the action account supplies the GHL location and credentials. The live action set is
`session.attendanceActions` when present. Older calls without a snapshot fall back to the action account's
current template, preserving pre-upgrade behaviour.

**Simple result webhooks** (`session.attendanceResultWebhooks`) are independent of the action account:
four optional URLs keyed by result. They are dispatched before the GHL path and run even when
`getConnection()` returns null. Each successful POST is claimed under
`session:{id}:dispatch:seen:{identity}:result-webhook:{segment}:{urlHash}`; the URL hash means changing a
URL is a new target, while an unchanged URL cannot be delivered twice for the same person and result.
The payload is the normal per-person `attendance.result` payload.

`dispatchSession()` then delivers two ways:

- **Per person** — a GHL tag from the call snapshot's `tags` (a blank partial falls back to the attended
  tag, so existing workflows do not change; env `GHL_TAG_ATTENDED` / `GHL_TAG_NO_SHOW` /
  `GHL_TAG_NOT_INVITED` are the defaults), the snapshot's optional `customFieldId`, and its `rules`
  webhooks whose context exposes `segment`, `invited`, `invitedSource`, `attendedFullCount`,
  `partialCount` and `notInvitedCount`. The payload gains `event`, `segment`, `invited`, `invitedSource`,
  `minutes` and `segmentCounts`. Contacts are updated with a bounded fan-out
  (`ATTENDANCE_DISPATCH_CONCURRENCY`, default 5) and three attempts with linear backoff. The payload also
  carries `pollAnswers`, `qa`, `registrationAnswers`, `behavior`, `pollQuestionCount`,
  `pollRespondentCount` and `pollAnswerCount`; `pollCount` means distinct poll questions, not the number
  of respondent rows.
- **Call report** — `buildRosterPayloads()` (`domain/attendanceRoster.ts`) supports three shapes. `flat`
  (the default for new calls) emits one POST per call (`attendance.call`) with `count` and a `people`
  array in stable order (attended → brief → no-show → walk-in), each entry carrying `result`; `segments`
  emits one POST per non-empty segment (`attendance.segment`); `session` emits one grouped snapshot
  (`attendance.session`). All shapes carry `counts`, `generatedAt` and a `revision` that hashes the
  content without the timestamp; an empty report sends nothing and is reported as `reason: 'empty'`.
  `deliverRoster()` skips an unchanged revision, retries transient failures, stores `rosterRevision` /
  `rosterSentAt` / `rosterError` on the session, and supports a bearer token plus `X-Vibesuite-Event` /
  `X-Vibesuite-Revision` headers. The call's URL/format/token live in its snapshot; older calls use the
  action account's token. A stored shape is never changed behind the operator's back: a PATCH that omits
  `shape` keeps the stored one (`normalizeRosterShape()`). The sealed token is never returned by the API;
  `rosterTokenSet` tells the UI whether one exists.
- **Dedupe** — matched outcomes keep the pre-segment dispatch key, so deploying this does not replay every
  past attendee; walk-ins get their own key. Per-person failures release their claim and are counted, not
  fatal.
- **API** — `POST /api/sessions/:id/dispatch` accepts `{ rosterOnly, forceRoster }`; the response reports
  `dispatched`, `failed`, the segment counts and a `roster` block (`sent`, `skipped`, `reason`, `error`).
  It also reports `webhooks` (`sent`, `failed`, `skipped`), `workflows` (`applied`, `skipped`, `failed`)
  and `workflowError` when routing itself failed.

### Routing attendance into GHL workflows

A second, independent channel can put the contact into a GoHighLevel workflow. It is configured in the
same per-call action snapshot, alongside (not instead of) tags, per-person webhooks and the call report.
Account-level After-call actions are templates used to seed a new call; once copied, the call owns its
workflow targets, rules and AI settings.

Workflow preview, manual assignment and “Make this a rule” all load the action account and the call
snapshot, so what the operator reviews is exactly what `Send results` executes. Every attendee in the call
is evaluated, irrespective of which Google sender invited them; all GHL contact lookups, tags, custom
fields and workflow additions use the action account's location.

**Normalisation.** `zoom.ts` already fetched the poll and Q&A report rows; `buildZoomBehavior()`
(`domain/zoomBehavior.ts`, pure) joins them to the attendee list and produces one `ZoomBehavior` per
person: poll answers, Q&A questions and answers, registration answers, joined-late / left-early minutes,
attended portion, device, location, network type, microphone, camera, connection type and share flags.
Email is the key; a name is only used when it is unique among the attendees, so two people with the same
name never inherit each other's answers. Rows that cannot be attributed still contribute to the
session-level question/answer counts. `AttendancePerson.behavior`, `SegmentPerson.behavior` and the
roster payload carry the same object. Q&A is only available when Zoom exposes it (usually webinars);
chat, reactions and transcripts are **not** in Zoom's report API and are not claimed here.

Poll non-response is inferred: every behaviour object also holds the session's poll questions. A
`did not answer` condition is true for an attendee when the question ran in the session but they have no
matching answer, and false when the question never ran (so a skipped poll cannot fire every attendee).

**Deterministic rules.** `attendanceWorkflowRules` is an ordered list; the first enabled rule whose
generic conditions (`domain/condition.ts`) **and** poll conditions all match wins. An empty rule is a
catch-all. Poll operators are `answered`, `not_answered`, `equals`, `not_equals`, `contains` and
`not_contains`, and are evaluated by `domain/workflowRules.ts` with no I/O. A rule points at a
`WorkflowTarget` (local `id`, GHL `workflowId`, display name, optional AI criteria) in the call's action
snapshot, so a typo cannot send contacts to an arbitrary workflow. `eventStartTime` is either `now` or the
call's start.

**GHL call.** `addContactToWorkflow()` (`ghl/contacts.ts`) uses
`POST /contacts/{contactId}/workflow/{workflowId}` with `Version: v3` (confirmed in the HighLevel
reference) and `{ eventStartTime }`. The workflow endpoint is v3 even when `GHL_VERSION` is the usual
`2021-07-28`, so `ghlRequest()` takes a per-request version override. The contact is looked up by email
first; a missing contact is a recorded failure, not a crash.

**One workflow per person per call.** Before the GHL call, `session:{id}:workflow:{email}` is read; a
different workflow is skipped, the same workflow is skipped as already applied. A 300-second
`session:{id}:workflow:lock:{email}` (`SET NX EX`) keeps two dispatch runs from racing. The marker is set
only after GHL accepts and lasts 30 days. An explicit manual assignment can pass `force`, which adds the
new workflow and moves the marker; it does not remove the contact from the old workflow (GHL's delete
endpoint is deliberately not used here).

**AI routing (opt-in).** When `attendanceAiWorkflow.enabled` is true, people **no rule matched** are sent
to the configured AI provider in batches of `ATTENDANCE_AI_BATCH_SIZE` (default 25). The prompt contains
`p1`, `p2`, … identifiers, the segment/status, minutes, attentiveness and the curated behaviour; it does
not contain the attendee name/email columns. Free-text poll, Q&A and registration answers are sent as the
attendee typed them, so the operator should treat AI routing as a data-sharing decision. The model may
only return a `workflowId` from the target list. Unknown attendee ids and unknown workflow ids are dropped
by `validateAiWorkflowResponse()` before anything reaches GHL.
`confidenceThreshold` (default 0.7) makes lower-confidence proposals visible but ineligible. `mode:
'preview'` is the default: the operator reviews proposals in the call detail and applies selected rows.
`mode: 'auto'` applies eligible AI proposals during dispatch. `maxAttendees` (panel default 25; 0 = all)
caps cost and keeps a preview inside the request timeout; it takes the first N unmatched in attended →
partial → no-show → not-invited order. The preview is cached for ten minutes against a
hash of the report, attendees, rules, targets and AI settings, so reopening the dialog does not spend tokens
again. Automatic mode records that hash on the session too, so an hourly re-sync with identical content
does not re-send the same attendees; a new attendee, answer, rule or setting changes the hash and runs it
again.

**API.** `POST /api/sessions/:id/workflows/preview` returns `{ preview }`;
`POST /api/sessions/:id/workflows/apply` takes `{ selected: [{ email, workflowId, force? }] }`;
`POST /api/sessions/:id/workflows/assign` takes one `{ email, workflowId, force? }`. Every attempt is
appended to `session.workflowAssignments` (newest first, cap 1000) and shown in the call detail with
source, status, confidence, reason and error. The report itself, including per-person behaviour and the
raw poll/Q&A/registration rows, lives in `session:{id}:attendance` as before.

The link a calendar invite carries comes from `variantJoinUrl()` (`domain/joinLink.ts`). It wraps
`sessionJoinUrl()` so the per-variant rule is one explicit function, in priority order:

1. `variant.registrationUrl` — an optional Zoom registration link stored on the copy variant, so each
   variant's calendar event can point at a different registration page; blank is absent;
2. what the operator typed on the session (they may be pasting a registration or per-guest link);
3. whatever the provider resolved via `resolveJoinUrl()` — Zoom's `GET /webinars|meetings/{id}` →
   `join_url`, which *does* work before the session;
4. a synthesised `https://zoom.us/j/{id}`, for older Zoom sessions that have neither;
5. the campaign event's manual location, as the final fallback.

Both `sendCampaignBatch()` and `sendCampaignTestCopy()` resolve the link per variant, so a test send can
never silently use another variant's link. Registration and attendance reports remain per linked call:
per-variant registration numbers exist only when the links lead to separate Zoom sessions (or carry
Zoom source tracking), and the panel does not infer them.

Resolution happens when a session is created and at the start of `syncSession()` — deliberately
**before** the report fetch, because that fetch throws for a session that has not run yet, which is
exactly the one needing its link. That ordering is also what backfills existing sessions, one
attendance-poll interval after deploy. Both call sites pass a `VideoAuthContext`
(`{ connectionId, zoomUserId }`); Zoom uses `zoomUserId` — the campaign's stamped host, or the
session's own override — and ignores the Google-account id, which is only there for other providers.

Reading `join_url` needs `webinar:read` / `meeting:read` on the Zoom app. Without those scopes the call
403s → `getJson()` returns null → no link, which is the previous behaviour, so the failure mode is
benign. Note step 3 always builds the `/j/` **meeting** form; whether Zoom accepts that for a webinar
is unverified, which is why step 2 matters.

## Platform staff and the client view

Vibesuite Connect is hosted; clients sign in and use it. A client can own their workspace, so a
workspace role cannot tell your team from a client. `PLATFORM_STAFF_EMAILS` (comma-separated) can:

- **Staff** see the workspace switcher, Settings (AI provider, Zoom, branding, plan, data/archive)
  and, on Team, the system email and backup webhook setup.
- **Clients** see none of those. The rail heading over Team reads "Your team" (hidden for members,
  who have no Team link), `showView('settings')` falls back to the home page, and messages written
  for operators are reworded (`clientWording()`: "this workspace" → "your account", "Set it in
  Settings → …" → "Contact our team to set this up", plan tier names → "your plan").
- **The server enforces it**, not just the panel: `requirePlatformStaff` guards `/api/ai/settings`,
  `/api/ai/test`, `/api/video/*` settings and Zoom host management, `/api/team/system-email*`,
  `/api/team/settings*`, and creating, editing, archiving, restoring, exporting and deleting
  workspaces. `GET /api/team` omits the backup webhook URL for clients.
- `/api/auth/me` returns `platformStaff`. An empty list means everyone is staff, so an existing
  install behaves exactly as before until the list is set.

Everything a client reads calls the CRM **Vibesuite**, never GoHighLevel or GHL: the panel copy, and,
through `FriendlyError.brand()`, toasts and server error text. Logs, metrics and env names keep GHL.

## Panel code layout

`public/app.js` is one large IIFE. New logic that does not touch the DOM goes into a small UMD module
beside it instead (`root.X = factory()` in the browser, `module.exports` for Vitest), loaded by a
`<script>` tag **before** `app.js`. `app.js` keeps thin wrappers with the old names, so call sites do
not change while code moves out one piece at a time.

| Module | Global | What it owns |
|---|---|---|
| `friendlyError.js` | `FriendlyError` | raw API errors → plain sentences (session ended, view-only, not found…) |
| `formatDate.js` | `FormatDate` | "Tue 3 Dec, 2:00 PM (Manila time)": the same in every browser, year only when needed |
| `fieldErrors.js` | `FieldErrors` | server validation paths (`event.start`) → the input to highlight, in plain words |
| `campaignSummary.js` | `CampaignSummary` | the "about to send" summary and its warnings before Begin sending |
| `contactTimeline.js` | `ContactTimeline` | "What happened" for one campaign contact |
| `campaignText.js` | `CampaignText` | account split, sending-rounds wording, relative times |
| `rateTone.js`, `rsvpChart.js` | `RateTone`, `RsvpChart` | Statistics colours and the replies donut |

`tests/unit/panelModules.test.ts` fails if `app.js` uses a module that `index.html` does not load,
or loads after `app.js`.

**Validation errors.** Routes that validate with Zod return `details` keyed by the full dotted path
(`lib/fieldErrors.ts`; `{ "event.start": ["Required"] }`) rather than `flatten().fieldErrors`, which
kept only `event`. The panel maps paths to inputs (`CAMPAIGN_FIELD_MAP`, `SENDER_FIELD_MAP`; the
longest matching prefix wins), marks them with `.field--error` + `aria-invalid`, and clears the mark
as soon as the person edits the field. Client-side checks use the same marking (`fieldFail`).

**Deletes and Undo.** Campaigns, contact lists and calls are deleted through `deleteWithUndo()`:
the item is hidden at once and the `DELETE` is sent after a 10-second Undo window. If the page closes
inside the window, the pending deletes are sent with `fetch(..., { keepalive: true })` on `pagehide`,
so a removed item never comes back by surprise. Re-renders during the window keep it hidden.

**Phone layout.** Below 640px every `table.map` becomes one card per row. A `MutationObserver`
copies each column heading into its cells' `data-label`, so renderers stay unchanged.

**Deep links.** `/?view=stats` (used by the weekly email) opens that page once and is then removed
from the address bar. `showView()` still applies role rules, so a link cannot open a page the person
is not allowed to see.

## Contact timeline

The Campaign contacts detail shows **What happened** for one person: email check → invitation (sent,
waiting, or the failure in plain words) → each reply → each GoHighLevel update → the call. The
GoHighLevel steps come from `conn:{id}:ghl:log:{eventId}`, written by the sync pipeline after every
reply it hands over (`domain/ghlSyncLog.ts`): success with whether a contact matched and whether a
webhook went out, or the failure reason. The write is best-effort and never fails the sync.

## Weekly results email

Opt-in per workspace (Team → Weekly results email). Once a week, view-only members (and optionally
owners/admins) get the last 7 days from `collectStatsOverview(7)`: invitations, Yes/Maybe/No/no reply,
call attendance, delivery problems and the top three campaigns, with a link to Statistics.

- `domain/weeklyDigest.ts` is pure: settings parsing, `digestSlot()` and rendering.
- `domain/weeklyDigestRun.ts` collects and sends through `sendSystemEmail()` (source
  `vibesuite weekly results`, webhook fallback type `weekly_results`).
- `scheduler/digest.ts` runs in the worker every 15 minutes.

The email is due all day from the chosen local hour on the chosen weekday, in the chosen time zone.
So a worker that was down at 9:00 still sends at 11:00. Each send day is claimed with
`SET workspace:{id}:digest:sent:{date} NX` **before** sending. Several workers or restarts therefore
cannot send twice; a crash mid-send skips that week instead. Admins can send this week's email to
themselves to see what clients get.

## Browser tests

`app/e2e/` is a separate npm package (Playwright), so the app's lockfile and `npm ci` are untouched.

- **panel** project: the real `public/` files served by `e2e/static-server.mjs`, every `/api` call
  mocked in the browser (`e2e/mockApi.ts`). It covers viewer mode, deep links, session expiry, the
  pre-send summary, field errors, Undo, the phone layout and the digest settings. It needs no Redis.
- **stack** project (`E2E_STACK=1`): the built server against a real Redis. It covers first-run setup,
  sign-in, inviting a client as view-only, the client's view, a server-side 403, and sign-out.

```
cd app/e2e && npm install && npx playwright install chromium
npx playwright test --project=panel           # anywhere
npm --prefix .. run build && E2E_STACK=1 REDIS_URL=redis://127.0.0.1:6379/15 npx playwright test --project=stack
```

CI runs both, plus `npm audit` (production dependencies, fails on critical) and a gitleaks scan of
the full history (`.gitleaks.toml` allows test fixtures and placeholders). Dependabot opens weekly
dependency PRs.

## System email

Platform mail — team invites, password reset links, account notices and webhook-issued signup links
when `sendEmail: true` is explicitly requested — goes through **GoHighLevel's Conversations API**, not
SMTP and not the calendar path. Calendar invitations are deliberately excluded: those are sent by
each connection's own Google account (`createInviteEvent` → `sendUpdates: 'all'`), so they must never
be routed through here. The signup webhook is link-return-first and does not use this path by default.

`sendSystemEmail()` (`domain/systemEmail.ts`) delivers, in this order:

1. **GHL, when configured** — upsert the recipient as a contact (`POST /contacts/upsert`, with a
   `source` so teammates/signups are distinguishable from leads; the default is
   `'vibesuite team invite'` and signups pass `'vibesuite signup'`), then
   `POST /conversations/messages` with `type: Email`. The Conversations endpoint requires a
   `contactId`, which is why the upsert is unavoidable.
2. **The GHL inbound webhook** (`TEAM_INVITE_WEBHOOK_URL`, or the per-team setting) when GHL is not
   configured *or* when the GHL send throws — so a workflow already built against it keeps working
   across a deploy. Signup payloads are marked `type: 'signup_invite'`.
3. **Nothing** — a team invite still returns a copyable link, a signup webhook response carries
   `signupUrl`, and the caller is told which path was used.

Password-reset calls deliberately omit `webhookPayload`, so a reset link can never fall through to the
invite webhook even when one is configured. If system email is unavailable, an owner/admin copies the
one-time link from Team instead.

`ghlRequest()` now accepts a `GhlRequestTarget` (a `Pick` of the fields it actually reads) rather than a
full `StoredConnection`, so the system path reuses the same retry, backoff, `Retry-After` and 401
handling without fabricating a connection.

The team-invite email body is an **admin-editable template** (`domain/inviteEmail.ts`, pure and
unit-tested): a subject plus a plain-text body with `{{placeholders}}`. It is escaped first and
linkified second, so neither the template nor a recipient's display name can inject markup into a
message sent on the operator's behalf. `{{inviteUrl}}` is mandatory — a template without it is
rejected on save, because otherwise the email would send successfully and be unusable. The signup and
password-reset emails are deliberately **dedicated, non-editable templates**
(`domain/signupEmail.ts`, `domain/passwordResetEmail.ts`), so a one-time token never runs through
operator-authored markup.

Credentials and template live in `settings:systemEmail`, encrypted with `CREDENTIALS_ENCRYPTION_KEY`
and exposed only as a masked token. **The from address must be a verified sender on that GHL
location**, or GHL rejects it or silently substitutes the location default.

## Workspace request context and lifecycle

`registerAuth()` resolves the session first, then the active workspace:

1. list the user's active memberships (`workspace:user:{userId}:workspaces`);
2. prefer the workspace id in the HttpOnly `vibesuite_workspace` cookie, otherwise the first active
   workspace;
3. skip archived/suspended workspaces and refresh the cookie when it differs;
4. run the rest of the request inside `runInWorkspace({workspaceId, role, userId})`.

Workspace id and role are **never** read from the body or query. If the user has no active
workspace, only the workspace lifecycle endpoints are reachable (list/create/restore/export), so a
user whose only workspace was archived can still restore it. Viewer sessions are read-only at the
middleware layer as well as in the UI. System/plan gates (`aiEnabled`, `deliverabilityEnabled`,
`customBranding`) are checked in the route before work starts.

Workers clear the previous job's context (`clearWorkspace()`), load the record that names the
workspace, then `enterWorkspace()` before reading settings or child records. This prevents one
client's workspace filter from hiding the next client's job after a sequential queue run. The
campaign scheduler iterates `listAllCampaigns()` and wraps each campaign/mailbox operation in the
campaign's own workspace.

Workspace export and purge live in `domain/workspaceData.ts`. Export runs inside the target
workspace and deliberately strips connection secrets, OAuth tokens and invite links. Purge is only
allowed for an archived workspace after the owner retypes its name; it reads ids from the scoped
indexes, removes the derived `conn:*`/`list:*`/`campaign:*`/`session:*`/`invite:*` keys and
`workspace:{id}:*`, then removes the workspace from every member's workspace set.

## Process lifecycle

Both entrypoints (`api/server.ts`, `workers/syncWorker.ts`) handle `SIGTERM`/`SIGINT`. The worker
stops its schedulers first, then closes BullMQ workers (which stops fetching and drains active jobs),
then the metrics server and Redis. The API closes Fastify, the BullMQ queue objects and Redis. A
`SHUTDOWN_TIMEOUT_MS` ceiling forces exit if a close hangs; compose sets matching
`stop_grace_period` values (`app-api` 45s, `app-worker` 180s) and healthchecks on `/healthz`. The
worker metrics server also exposes `/readyz` with a Redis ping. `scheduler/handle.ts` centralises the
“no overlapping tick / stop waits for the current tick / no unhandled rejection” behaviour; the
campaign scheduler uses the same handle shape with a `shouldStop` callback.

The API passes the shared pino logger to Fastify. Each request gets a caller-supplied `x-request-id`
(up to 200 characters) or a UUID; the request serializer strips token/key/secret query values and the
logger redacts authorization/cookie headers and password/API-key fields. Health and metrics routes use
`logLevel: 'warn'` so probes do not drown out client traffic.

## Auth and password resets

Authentication is optional in development (`AUTH_ENABLED=false` by default). **Production is
fail-closed**: `NODE_ENV=production` refuses to start unless `AUTH_ENABLED=true`,
`CREDENTIALS_ENCRYPTION_KEY` is at least 32 characters, and `OAUTH_BASE_URL` uses `https://`.
Responses carry a self-only CSP, `X-Frame-Options: DENY` and `nosniff`; nginx terminates TLS and
adds HSTS. A cookie-authenticated unsafe request whose `Origin`/`Referer` is not the public origin is
rejected with `403`, on top of `SameSite=Lax`. When auth
is on, every `/api/*` route is
deny-by-default except the allowlist in `lib/authPaths.ts`; the SPA shell and static assets stay public
so the login view can render.

Sessions are httpOnly `SameSite=Lax` cookies. Only the token's SHA-256 is stored (`auth:session:*`), and
each user has a set of their session hashes (`auth:logins:*`) so a password change or an admin action can
revoke every session at once.

### Self-service reset

`POST /api/auth/forgot-password` always returns the same `{ ok: true }` response, whether the address
exists, is disabled, or delivery failed. For an active account, `requestPasswordReset()`:

1. generates a 32-byte URL-safe token and stores only its SHA-256 (`auth:passwordReset:*`);
2. sets a single active hash per user (`auth:passwordResetByUser:*`), so requesting again replaces the
   previous link;
3. expires it after `PASSWORD_RESET_TTL_MINUTES` (default 30) and rate-limits requests to 5 per 15
   minutes per email+IP;
4. sends a dedicated reset email through `sendSystemEmail()` — **no invite-webhook fallback**. If system
   email is not configured, the user is told to ask an owner/admin, who can copy a link from Team.

`POST /api/auth/reset-password` consumes the token once, checks the account is still active, rejects a
link issued before `UserRecord.passwordChangedAt`, enforces the shared 12-character policy, revokes
every existing session and **does not sign the user in**. The reset link page is public
(`/reset-password?token=…`); the token is never returned by the self-service request.

### Webhook-issued signup links

`POST /webhooks/signup` is the inbound counterpart to the internal Team invite. It is public by path
(allowlisted) but authenticates every request with `SIGNUP_WEBHOOK_SECRET` (timing-safe comparison),
or `Authorization: Bearer <secret>`; a `?key=<secret>` fallback exists for workflow tools that cannot
set headers, at the cost of putting the secret in access logs. The body names a workspace (`workspaceId` or `workspaceSlug`), a
fixed email and optionally a name, `viewer`/`member` role, expiry and metadata. Unknown fields are
ignored so a GHL workflow can post its whole contact object.

Issuance is one Lua transaction (`domain/signupStore.ts`): it revokes the previous pending link for
that email, writes the new record, token index and workspace index, and seals the raw token with
`CREDENTIALS_ENCRYPTION_KEY`. **Link-return is the default**: the webhook responds with `signupUrl`
and sends no email. Passing `sendEmail: true` additionally uses the dedicated message
(`domain/signupEmail.ts`) through the target workspace's System email settings, and still returns the
link. A repeated `eventId` unseals the stored token and returns the same live link; accepted/revoked/
expired links have no replayable URL and report `retryable: true`.

The public page is `/signup?token=…`. `GET /api/auth/signup-info` is read-only and never consumes the
token, so link scanners and refreshes cannot burn it. `POST /api/auth/accept-signup` validates the
password **and its confirmation** server-side, then atomically claims the record:

```
pending ──claim──▶ processing ──complete──▶ accepted
   │                    │
   └── reissue ─▶ revoked└── failure ─▶ pending
```

Only one concurrent submit can move `pending` to `processing`; a stale claim (over two minutes) may be
retried. On success the user is created, added to the workspace as `viewer`/`member`, the active email
pointer is cleared, and the user is signed in. The record, its token hash and its sealed token stay
for audit and for a clear “already used” response on a repeat visit. Accepted, revoked, expired and
archived-workspace links can never create a second account. Existing accounts, workspace members and
a full plan are rejected before the link is issued, and the plan limit is re-checked under a short
workspace lock at acceptance.

### Admin reset and role hierarchy

Team → a manageable user exposes **Reset password** (generate a one-time link or send the email) and
**Sign out everywhere**. Admins never set or see a password; they can only hand over a reset link.

The hierarchy is enforced in `domain/userRoles.ts` and in the auth domain, not just in the UI:

| Actor | Can manage | Can assign |
|---|---|---|
| `owner` | owners, admins, members | any role |
| `admin` | members only | `member` only |
| `member` | nobody | nothing |

Admins therefore cannot invite/promote/disable/remove/reset an owner or another admin, and pending
owner/admin invitations are filtered out of their Team view so they cannot copy, resend or revoke those
links. Last-owner protection remains for demote, disable and remove. Disabling a user or changing their
role also invalidates any outstanding reset link, so a link generated while they were a member cannot
survive a promotion. Every reset request/link, password completion, session revoke, role change and
invite action goes into `auth:audit`.

Passwords are hashed with scrypt. New passwords require at least 12 characters and cannot equal the
account's email or display name; existing users are not forced to change until they next set a password.

## Advisor

The Advisor tab is advisory-only: `analyzeAdvisor({ days })` builds a **PII-free aggregate snapshot**,
asks the configured AI provider for recommendations, and stores the result in the single
`advisor:analysis` record shared with the Statistics tab. It never changes anything by itself — every
change requires the operator to press Apply. `days` is the Statistics window (1–365, default 30);
changing the period is a read-only browser action and never spends an AI request. Only “Check this
period” / “Check my setup” runs a new analysis.

`collectAdvisorSnapshot({ days })` replaces identities with labels: connections become
`Account A/B/C` and campaigns become `Campaign 1/2/3`. The snapshot carries mailbox load settings,
today's counters, a 14-day daily history and per-campaign funnel aggregates. It also carries a
`period` block built from the same `collectStatsOverview()` data as the Statistics dashboard: totals,
reply mix, verification, daily send counts, per-mailbox aggregates, labelled top campaigns and the
cached historical observational copy patterns (`COPY_PATTERNS_CACHE_MINUTES`, default 60; these are
not limited to the period window). Copy patterns contain feature labels, rates and sample sizes only —
never the subject line or description. The snapshot
deliberately omits addresses, display names, domains, campaign/list/session names, event titles and
copy, recipient records and any credentials. `SNAPSHOT_APPENDIX` publishes that list verbatim in the
UI, so an operator can audit exactly what the model received. The label → real-id mapping lives in
`analysis.targets` on the server and is never sent to the provider. `analysis.days` records the window;
older saved analyses have no `days` and the Statistics card asks for a recheck instead of pretending
they match the selected period.

Recommendations come from two sources: the model (ids `ai-*`) and `localRecommendations()` (ids
`local-*`), a deterministic rule set for cooldowns, paused mailboxes, clean full days, >10% failure
rates, single-mailbox campaigns, period failure rates, verification exclusions/unchecked addresses,
attendance no-shows/missing reports, observational copy patterns and stop-time risk. The rules keep
the tab useful when no AI key is configured, and the two sources are merged so a provider outage
degrades instead of breaking. Verification, attendance and copy cards are deliberately information
only: they have no action, only a server-generated `link` and Ignore. The model may never supply a
link or id; `AdvisorLink` is built from `analysis.targets` (`campaign`, `campaign-crm`,
`campaign-copy`, `call`, `campaigns`, `lists`, `senders`) after the recommendation is produced.

Every model-proposed action is passed through `clampAdvisorAction()`, which rejects unknown kinds
and clamps every number into the same bounds the manual UI enforces (daily cap 1–5000,
delay 0–600000 ms, hours 0–23, weekday subset of 0–6, priority 0–10, status
`active|paused`). An action that fails to clamp is downgraded to advisory-only rather than applied.
Apply resolves the label back to the real id, mutates the sender profile or campaign, marks the
recommendation `applied` and appends a line to the append-only `advisor:applyLog`. "Ask a
follow-up" is grounded on the stored snapshot and is ephemeral — the server keeps no transcript.

## Statistics

`GET /api/stats/overview?days=30` answers "how is outreach going overall?" from data that already
exists: `collectStatsOverview()` reads campaigns, recipient rows, attendance reports and sessions,
and `buildStatsOverview()` (pure, unit-tested) does all the arithmetic. Nothing new is tracked, so the
dashboard cannot quietly disagree with the campaign detail view.

The window is the last N calendar days **including today**, clamped to 1–365. Two different windows
live in one payload on purpose:

| Metric | Window | Why |
|---|---|---|
| Invitations sent | recipient `sentAt` inside the window | "Last 7 days" has to mean exactly that |
| Replies (accepted / declined / maybe / no reply) | whole funnel of any campaign that sent in the window | RSVP status is a campaign aggregate, not a per-recipient timestamp |
| Pending / failed | current, unwindowed | something still waiting is still waiting |
| Sessions, attendances, no-shows | session `startTime` inside the window | one row per call |

Wording is deliberate. **Invitations** counts recipient rows across campaigns, so someone invited to
three campaigns is three invitations — which is why the UI never says "people". **Attendances** counts
check-ins rather than unique humans, for the same reason. Acceptance rate is `accepted / sent` over the
included campaigns; failed-send rate is `failed / (sent + failed)` (Google API/event-creation failure,
not a bounce); the campaign KPI is the **Yes rate**, `accepted / (accepted + tentative)`, and
attendance rate is `attended / (attended + noShow)`. The KPI target is **>70%**: `public/rateTone.js`
(shared with `rateTone.test.ts`) returns green above 70, yellow from 50 through 70 inclusive, and red
below 50. All rates are `0`, never `NaN`, when the denominator is empty; the UI renders an empty
Yes-rate denominator as a grey `—` rather than a misleading red `0%`. Opens and bounces are absent
because nothing tracks them, and the card says "answers only" instead of implying a delivery funnel.
Pre-send GHL verification is reported separately below the overview: checked / deliverable /
undeliverable / do-not-send / catch-all / unknown / unchecked and its own rates. It is never mixed
into the RSVP funnel or called a bounce.

The Replies card is a small SVG donut. `public/rsvpChart.js` (shared with the unit test) turns the four
counts into percentages and start offsets; the browser renders one `<circle>` per non-zero response and
keeps the exact counts/percentages in the legend. The centre total is labelled **invitations**, not
people, matching the recipient-row semantics above. The SVG has an accessible text label, and the card
stacks the chart above the legend below 560 px.

When an account has never sent an invitation and has no sessions at all, the client renders a labelled
`SAMPLE_OVERVIEW` ("Sample data — nothing here is real") instead of a wall of zeros. It is built in
the browser for the requested period, never persisted, and disappears automatically once real
activity exists — the `hasActivity` flag is computed across all campaigns and sessions, so an empty
*period* on an established account still shows honest zeros rather than samples.

The **Suggested actions** card is owner/admin-only and reuses `GET /api/advisor`; it does not run an
analysis when the period changes. Its “Check this period” button posts `{ days }` to
`POST /api/advisor/analyze` (clamped by `clampAdvisorDays()`), and the resulting analysis is the same
stored record the Assistant tab shows. If the stored analysis covers a different window (or predates
`days`), the card says so and asks for a recheck. Apply/Ignore mutate that shared record, and links
use only the server-built `AdvisorLink` data — the browser never constructs a target from model text.
Built-in verification, attendance and copy cards remain useful with no AI provider configured.

### Exporting statistics

`GET /api/stats/export?scope=…&period=…&format=…` returns one attachment built on demand from the same
stores the pages read — nothing is cached, queued or persisted, so an export cannot disagree with the
dashboard. Scopes are `summary`, `daily`, `campaigns`, `campaign-senders`, `campaign-variants`, `calls`
and `mailboxes`; `campaignId` / `sessionId` narrow a campaign or call export to one record and produce
a 404 when it does not exist. `period` is 1–365 or `all`; campaign exports use the overview rule (a
campaign belongs to the period when it sent inside it), call exports window on `startTime`, and the
three overview scopes clamp `all` to 365 because a daily series needs a length.

Rows are built by `statsExport.ts` (pure) from `collectCampaignStats()`, `collectCampaignVerification()`
and `collectStatsOverview()` output, so funnel, RSVP and verification arithmetic is shared with the
detail pages rather than reimplemented. The campaign table includes `failedRate` (failed send rate,
not a bounce), and the summary and campaign tables include the verification counts plus
`verifiedUndeliverableRate` (`undeliverable + doNotSend ÷ checked`) and
`verifiedUncheckedRate` (`unchecked ÷ total`), labelled as pre-send checks, not bounces. CSV is
RFC 4180 with a UTF-8 BOM and CRLF rows (`toCsv()`); `format=json` returns the same rows keyed by column
key. Percentages are numbers (0–100, one decimal), timestamps are ISO 8601, and attendance cells stay
blank when the campaign or call has no attendance data. The call scope is the **latest sync only**:
there are no per-person rows and no sync-run history, because neither is stored.

### One blast per account (and optional rounds)

The default is **one Calendar event per sending account**. Every recipient that account may contact
this pass goes on that event: `planEventGroups()` returns one group, and only the provider's
`MAX_EVENT_ATTENDEES` ceiling (3,000 by default) can split it into a `(1/2)` follow-up. There is no
`INVITE_BATCH_SIZE` chunking and no 200-per-tick ceiling: `dailyCap` sets the blast size, and the
next blast waits until the daily headroom reopens. A single event may exceed Google's ceiling only
if the operator raises that environment value.

Both the one-off Invitations tab and campaigns can still send in **rounds**. A round is opt-in.
For a one-off invitation, every chosen account creates **one** event with at most `batchSize`
recipients, then the plan waits `delayMinutes` before the next round. For a campaign, the event
size and the per-account timer are described below.

**One-off invitations** (`POST /api/invites` with `batchSize`/`delayMinutes`):

- The API sends the first round synchronously and creates a `ScheduledInvite` (`invite:schedule:{id}`)
  holding the remaining emails, event payload, accounts, batch size, delay and event-start guard.
- `startInviteScheduler()` (`scheduler/invites.ts`, `INVITE_SCHEDULE_TICK_INTERVAL_MS`) sends due rounds via
  `runScheduledInviteRound()`. Each round:
  - re-checks `list:{id}:invited` unless the schedule was created with `force`;
  - caps each account at `min(batchSize, daily allowance)` and plans the split with the same
    `planInviteSplit()` the synchronous route uses;
  - sends one event per account through `sendInviteRound()`, appends the event IDs to the original
    `InviteRecord`, and stores the round on the schedule.
- A round that sends nothing retries after 15 minutes rather than burning the whole delay. A round that
  sent something schedules the next one with `nextRoundAt()`. Once the next round would start at/after the
  event, the schedule completes and reports the remainder as not invited.
- Schedules are `scheduled` / `paused` / `completed` / `cancelled`; `GET /api/invites/schedules` and the
  `pause`/`resume`/`cancel` routes drive the panel. Deleting the invite record cancels its schedules.

**Campaigns** (`eventBatchSize`, `batchSizeMode`, `batchDelayMinutes`, per-sender `nextBatchAt`/`lastBatchAt`):

- `batchSizeMode: 'per_variant'` means each active copy variant gets its own event with up to
  `eventBatchSize` recipients. `batchSizeMode: 'per_account'` (the legacy default when the field is
  absent) means `eventBatchSize` is the **total** per account and is split across variants.
- `sendFromSender()` claims up to the account's daily headroom, bounded by `eventBatchSize` in
  `per_account` mode or `eventBatchSize × active variants` in `per_variant` mode. In `per_variant`
  mode each variant group is capped at `eventBatchSize` and the excess goes back to the front of the
  mailbox queue. Every event still passes through `planEventGroups()` for the provider ceiling.
- Each campaign sender has its own timer. `senderBatchDue()` gates that sender's claim;
  `markBatchRound(campaignId, connectionId)` sets `lastBatchAt` and `nextBatchAt = now + delay`.
  One account sending a round does not delay another, and a blocked account does not consume its
  day. `activeCampaigns()` no longer filters the whole campaign by a single `nextBatchAt`; the old
  campaign-level value remains a fallback for senders without their own timer.
- `sendCampaignBatch()` sends only to accounts whose timer is open and reports the skipped accounts
  with their next round time. It no longer refuses the whole campaign because one mailbox is
  between rounds.
- The daily cap, the sending window and `minDelayMs` still apply inside a round, so a capped
  account can send fewer than the target and the rest waits for its next round.
- `applyLifecycle()` ends a batched campaign at the earlier of `sendByAt` and the event start; a
  manual batch after the event start is refused.

**Shared semantics:** the timer starts after an account's own successful round; the remainder is
carried forward; a failed event is retried for those recipients in the next round; no round begins
at or after the event start.

### Rich event descriptions

The Calendar API's Event `description` field allows HTML. The panel's description editors are
contenteditable fields with a small toolbar: bold, italic, underline, bulleted/numbered lists, links,
clear formatting and undo/redo. The hidden textarea remains the submitted value, so campaigns,
invitations, variants and the AI-draft path all keep using one string field.

`lib/richText.ts` is the server-side boundary. It allows only
`b, strong, i, em, u, s, br, p, div, ul, ol, li, a`; strips unknown/drop tags (script, style, iframe,
object, embed, template, svg, math, img), attributes, event handlers and unsafe link schemes; and accepts
only `http(s)`, `mailto:` and `tel:` links. Legacy plain text is escaped and wrapped in `<div>` with
`<br>` line breaks. The final `createInviteEvent()` sanitizes again, so old stored campaigns cannot send
unsafe HTML. The UI also uses an allowlist sanitizer when loading stored values.

Formatting is rendered by Google Calendar/Gmail; Apple Calendar, Outlook and some other clients can show
raw tags. Event titles and locations remain plain text.

### Copy variants (unlimited) and test copies

A campaign can carry any number of copy variants (`copyVariants: [{ id: 'A', summary, description? }]`).
IDs are Excel-style letters (A, B, …, Z, AA, AB, …); the schema requires unique IDs and variant A as the
base, but has no maximum. Variant A is mirrored into the legacy `event.summary`/`event.description`, so cards,
attendance labels and older clients keep reading one coherent subject.

- At **Begin sending**, `startCampaign()` assigns every audience email round-robin across the active variants
  (even split, deterministic) and writes the `campaign:{id}:variants` hash. The recipient row also stores
  `variant`, so the queue can keep carrying plain email addresses and redistribution does not lose the assignment.
- `sendFromSender()` groups its claimed batch by variant and creates **one event per active variant per account**.
  In `per_account` mode `eventBatchSize` is the total per account per round, split across variants. In
  `per_variant` mode each variant group is capped at `eventBatchSize`, so two variants at 300 can send up to 600
  per account per round, subject to the daily cap. Every event carries one summary/description, so one event per
  variant is unavoidable for real per-recipient copy. Event creation is paced and retried; many variants can
  otherwise fire a burst of `events.insert` calls.
- `markInvited()` records the variant's subject. `buildCampaignStats()` adds a `variants` funnel alongside the
  aggregate funnel and per-sender table, using the existing recipient `eventId` and RSVP map. There is no
  open/click tracking, so the winner is a manual read of RSVP/attendance, not an automatic decision.
- Variants are frozen once `startedAt` is set. Draft/scheduled campaigns can still be patched; a paused/active
  campaign rejects `copyVariants` changes.

**Test copy** (`POST /api/campaigns/:id/test-copy`, owner/admin) sends a real calendar invite to 1–5 test
addresses from one campaign sender, with the title prefixed `[TEST]`. It deliberately does **not** create
recipient rows, queues, caps, stats or invited-set entries. The event ID is stored in
`campaign:test-event:{connectionId}:{eventId}` for 30 days, and `dispatchChange()` skips those IDs so a test
RSVP cannot create/update a GHL contact or fire attendance/webhook rules. The test event remains on the sender's
calendar, marked `[TEST]`.

### Copy Coach (AI suggestions, human-applied)

`POST /api/campaigns/:id/copy-suggestions` (owner/admin) is a read-only copy coach. It returns
suggestions; it never saves. The operator chooses a suggestion, edits it in the existing **Edit copy**
modal and presses **Save copy**, which uses the normal `PATCH /api/campaigns/:id` path and its existing
validation/freeze rules. Copy is available only before `startedAt`; active/paused/completed campaigns are
refused.

`buildCopyEvidence()` joins `campaignVariants(camp)` with `CampaignStats.variants` and gives the model:

- The current subject/description per variant (markup/URLs stripped)
- Sent, failed, accepted, maybe, declined and no-reply counts
- Acceptance rate (`accepted ÷ sent`) and Yes rate (`accepted ÷ (accepted + tentative)`)
- Zoom attended/no-show and show-up rate (`attended ÷ (accepted + tentative)`)
- Attended per sent and a descriptive sample label (none / small / directional / larger)
- Data-quality notes: missing attendance, small samples, failed sends, multiple changed elements

Two attendance rules are explicit in the prompt and UI: **missing attendance is not zero**, and brief
Zoom visits currently count as attended because the stats reducer treats any attendance-row person as
attended. Attendance is a secondary signal; it is confounded by timing, reminders, audience and the Zoom
link.

The prompt includes `CURATED_COPY_BEST_PRACTICES` (copy guidance and experiment-design cautions) plus
retrieved knowledge-base context. The model is told to say when evidence is weak and that returning no
suggestions is valid.

Optional **live web research** is a third layer, disabled by default (`COPY_RESEARCH_ENABLED=false`).
When the operator ticks the web-research box and a provider key is configured, `copyWebResearch.ts`
sends generic topic/objective queries (never the copy, list name or recipient data) to the first adapter,
Tavily. Results are cached for `COPY_RESEARCH_CACHE_HOURS` (7 days), deduped and supplied as numbered
sources; the model may cite only those IDs. Web sources are supplementary: they may conflict with the
campaign's own evidence, and the prompt says current-campaign data takes priority. Research failure is
non-fatal — Copy Coach falls back to current and historical evidence.

A second evidence layer aggregates **historical copy-feature patterns** across started campaigns:
`copyFeatures.ts` extracts deterministic features (question/number/“you”/urgency/social proof/CTA/emoji/
all-caps/spam words, description bullets/links/claims/personalization) and `copyPatterns.ts` compares
outcomes when each feature is present vs absent. The result includes sample counts and is explicitly
**observational, not causal**; different audiences/events/timing can explain the difference. Current
campaign evidence outranks it. `copyPatternsCollect.ts` caches the aggregate for
`COPY_PATTERNS_CACHE_MINUTES` (default 60) because it reads stats for every started campaign.

`copySuggestions.ts` sanitizes the output before it reaches the browser: strips links/markup, enforces
technical subject/description caps, removes duplicates/current copy, caps the suggestion count and turns
style concerns (long subject, all-caps, emoji, spam words, claims, personalization tokens) into warnings.
There is deliberately **no automatic winner**: the AI can cite acceptance, Yes and show-up trade-offs, but
the operator decides. A 60-second Redis lock prevents a double-click from spending twice.

**Privacy.** Copy Coach is a separate opt-in action from the Advisor. It sends the current copy, aggregate
stats, list criteria/name and retrieved knowledge notes to the configured AI provider. It never sends
recipient emails, names, individual replies, raw list rows, account/domain identity or credentials. Web
research is off unless ticked; its queries contain only generic topic/objective words, not the copy, list
name or recipient data. The Advisor snapshot's “your own wording is never sent” promise remains true
because Copy Coach is not the Advisor.

## Domain reputation

`GET /api/deliverability` is a cache-only read of what DNS publishes for the domains behind the sending
accounts. `POST /api/deliverability/refresh` (owner/admin, optional `{ domain }`) is the only path that
queries DNS, and it bypasses the cache.

**Where the domain comes from.** `resolveSenderDomain()` in `domainHealth.ts` tries, in order: the
per-account `sendingDomain` override, `googleSubject`, the email domain in `googleCalendarId`, and finally the
address `calendars.get()` returns for `primary` (cached for a day in `conn:{id}:calendarEmail`). A
`*.calendar.google.com` id is a shared/resource calendar and is never treated as a domain. Accounts that
still cannot be resolved are returned in `unresolved` with a reason and a link to Sending accounts. Domains
are lowercased, validated and deduped; several accounts on one domain share a card. Consumer domains are
flagged `providerManaged` and never produce a critical status or a fix suggestion.

**Checks.** `domainHealth.ts` is pure — it takes TXT/MX strings and returns verdicts, so the rules are
testable without a resolver. `domainHealthCheck.ts` does the lookups with `node:dns/promises` (no new
dependency) and probes every selector: `google`, `googlemail`, `default`, `selector1/2`, `s1`, `k1`, `mail`,
`dkim`, or just the account's `dkimSelector` when set. SPF must be single, include `_spf.google.com`, end in
`-all` and stay inside the ten-lookup estimate; DMARC must be single, `p=quarantine|reject` at `pct=100`;
DKIM needs a non-empty `p=` (an empty one is a revocation); MX must exist and not be a null MX. Spamhaus DBL
(`dbl.spamhaus.org`) and SURBL (`multi.surbl.org`) are queried directly, and their blocked-resolver replies
(`127.255.255.x`, `127.0.0.1`) are classified `unavailable` — never `listed`. MTA-STS and BIMI are
informational only.

**Status precedence.** `critical` means a failed SPF, DMARC or blocklist check. Missing DKIM, `p=none`,
partial `pct`, soft-fail SPF, a missing/null MX, or an unavailable blocklist means `warning`. Everything else
is `healthy`. `provider_managed` and `unchecked` are the remaining two states.

**Caching and concurrency.** Reports live in `domain:health:{domain}` for
`DOMAIN_HEALTH_CACHE_MINUTES` (360 by default) and are indexed in `domain:health:index`. Refresh runs three
domains at a time through `forEachLimit`, takes `domain:health:lock:{domain}` (`SET NX EX 90`) per domain, and
releases it in `finally`. There is no scheduler in v1: the page reads cache, and a button press is what
triggers DNS. The campaign wizard reads the same cached payload and shows a non-blocking warning when a
selected sender's domain is critical or warning.

**What it deliberately does not claim.** Google sends calendar invitations from shared infrastructure, so IP
blacklists and Postmaster data would describe Google, not the customer. Bounces and complaints are not exposed
by the Calendar API. The page says so, and the DKIM check is labelled as "the key is published", not "Google
signs with it". This DNS page is separate from the **pre-send GHL mailbox verification** above: GHL
verification can say `undeliverable` or `catch_all` before an invite goes out, but it still cannot report
whether Google's invitation email was delivered or bounced.

## Security model

- **Webhook authentication**: the only reliable Google push validation is the
  `X-Goog-Channel-Token` (a per-connection random secret set at `events.watch` time and verified on
  every inbound call). There is no published static IP allowlist for Calendar push.
- **Credential storage**: OAuth refresh/access tokens and API keys are AES-256-GCM encrypted at
  rest in Redis using `CREDENTIALS_ENCRYPTION_KEY`. Without that key, tokens are stored in
  plaintext (dev fallback only).
- **Transport**: Nginx terminates TLS; only the internal `app-api` port is proxied.

## Phase mapping

- **Phase 1 (MVP)**: single calendar, hardcoded keys, ingestion + delta sync + GHL status/tags. ✅
- **Phase 2**: webhook branches, DND/suppression + audit note, idempotency + backoff hardening,
  observability (metrics). ✅
- **Phase 3**: OAuth 2.0 multi-tenant, per-connection credentials, connection API + dashboard,
  encrypted credential store. ✅
- **Phase 4**: invitations + segmentation, AI provider layer, knowledge base, video attendance
  (Zoom meetings/webinars), attendance automations dispatched to GHL. ✅
- **Phase 5**: auth/team login (scrypt, Redis sessions, roles), audit log, sender load profiles,
  campaigns + distribution engine, capacity planner, per-mailbox attribution, AI Advisor. 🚧
- **Phase 6 (next)**: GHL reminder layer → delivered/bounced/opened stats for the reminders (still not
  for the Calendar invitation itself).
- **Phase 6a**: pre-send GHL mailbox verification (warning-only, cached, billed to the GHL wallet). ✅
## Reliability & idempotency

- **Burst dedupe**: per-connection `SET NX EX 5` lock prevents concurrent delta fetches.
- **Dispatch idempotency**: each change is fingerprinted from
  `(connection, event, email, prevStatus, newStatus, event.updated)`. A
  `conn:{id}:dispatch:seen:{fp}` key (`SET NX`, 5-min TTL) prevents re-dispatch on BullMQ retry;
  released on failure so retries can proceed. GHL mutations carry an `Idempotency-Key` header.
- **Backoff**: GHL client retries 429/5xx with exponential backoff + jitter, honoring `Retry-After`,
  and refreshes OAuth access tokens on `401`.

## Observability

- Structured JSON logs via pino (`LOG_LEVEL`).
- Prometheus-style counters (no external deps), exposed at:
  - `app-api` `/metrics` — ingestion (received/rejected/enqueued).
  - `app-worker` `/metrics` on `METRICS_PORT` — sync runs, RSVP dispatches by status, duplicates,
    GHL errors, watch renewals.


## Where the app starts

`Campaigns` is the **landing view** (`startPanel()` calls `load()` then `showView('campaigns')`) and
the first nav tab, because it is the only object that binds an event, an audience, a set of sending
accounts and an optional video call together — and the only one that owns per-recipient state
(`campaign:{id}:recipients`).

It **references** rather than owns everything around it, which matters when reading the code:

- A **connection** is shared. Its `sender:profile` caps are global, so every campaign drawing on
  that mailbox shares one counter; a campaign's `quota`/percentage split only divides *within that
  campaign* (`allocateBatch()` then arbitrates one mailbox's allowance across campaigns).
- A **contact list** records everyone it has ever invited in `list:{id}:invited`, shared with the
  one-off Invitations path. A person is therefore invited **once per contact list** across all
  campaigns — not once per campaign.
- `startCampaign()` reads the list's segmentation, so deleting a list leaves a campaign that cannot
  start; deleting a session only drops the join link.

Because the tab is reachable before anything exists, `campaignPrereq()` renders a card naming the
missing piece (no active account, then no sorted list) with a button through to the right tab. It
deliberately leaves `#campaignNew` visible, because that is the tour's opening target.

### The shell

Navigation lives in a **left rail** (`.rail`, `--rail-w: 224px`) grouped by plain labels: Campaigns
and Invitations first, then *Set up* (Google accounts, Contact lists, Sending accounts, Documents),
*Insights* (Statistics, Calls, Campaign CRM, Deliverability, Assistant) and *Workspace* (People, Settings).
A slim `.topbar` carries only the brand and the help/account menus. Below 900px the rail flattens into a
horizontal scrolling strip and the group labels hide.

The groups are **labels, not disclosure widgets**, and that is load-bearing: the guided tour targets
rail buttons by `[data-view]`, and a collapsed group would make its children zero-sized — which
`tourPaint()` reads as "nothing to point at" and skips silently. Keep the groups open and every stop
stays real.

### Audience: who actually gets invited

`buildAudience()` (`domain/audience.ts`) is the one place the recipient list is decided.
`extractRecipients()` produces the candidates; `list:{id}:invited` is subtracted to give `emails`,
and the overlap comes back as `alreadyInvited`. Because that set is shared with the one-off
Invitations tab, **a person is invited once per contact list, not once per campaign** — so a second
campaign on the same list legitimately has nothing to send.

Three call sites go through it — the invite preview, the invite send, and `startCampaign()` — so the
numbers an operator is shown before starting are exactly the numbers that get frozen. The invite send,
scheduled invite rounds and `startCampaign()` then apply the warning-only email-verification policy:
`undeliverable` and `do_not_send` are removed, while catch-all, unknown and unchecked addresses remain
with a warning. `describeEmptyAudience()` turns an empty result into whichever of the three causes actually applies,
and the campaign wizard shows the split live (`refreshCampAudience()`) before the campaign is even
created. `POST /api/campaigns/:id/start` returns the counts so the UI can say how many were skipped.

`GET /api/campaigns/:id/plan` counts the live audience when nothing is frozen yet, so a **draft**
can report how long the send will take before it has started — the only moment that estimate is
useful.

### Re-inviting, and what we remember

`list:{id}:invited` is the membership set, and `getInvitedEmails()` is deliberately unchanged: it is
the fast check every filter uses. Alongside it, `list:{id}:invitedMeta` is a hash of
`email → { summary, start, at, source }`, written by `markInvited(..., meta)` from both send paths, so
the UI can say *"previously invited to <event> on <date>"* instead of only showing a count. The most
recent invitation wins — that is the one you would act on when deciding to re-invite someone.

Re-inviting is **opt-in in both places**: `force: true` on `POST /api/invites`, and a stored
`includeAlreadyInvited` flag on a campaign (default `false`). It is never automatic, because
re-inviting emails those people a second time and creates a second calendar event.

Anyone invited before `invitedMeta` existed has no entry, so `labelPreviousInvite()` degrades to a
plain "previously invited" rather than implying an event it cannot name. Labels fill in from the next
send onward; there is no backfill.

### One-off invitations vs campaigns

The Invitations tab sends **now**, from one or more accounts. `planInviteSplit()`
(`domain/invitePlan.ts`) splits the audience evenly across the chosen accounts, each capped at its own
remaining headroom via `senderReadiness()` — the same call the campaign scheduler makes, so the
daily cap, cooldowns and a paused account all apply. The **send window is deliberately
ignored** here (`ignoreWindow: true`): it exists to pace a bulk campaign, and a manual send is an
explicit act — refusing it at 9pm because a default window says 9–5 would be surprising. Campaigns
still honour it. Because the counters
(`sender:day` / `sender:hour`) are keyed by mailbox rather than by feature, a successful invite
**spends the same budget a campaign would**. A send that exceeds total headroom sends what it can and
reports the remainder as `unplaced` rather than refusing outright or over-sending.

Each account creates **one event** with its share of the audience, not across the whole audience, so a
guest receives a single, unnumbered invitation. The `(1/3)` suffix only returns when the account's
share exceeds Google's per-event guest ceiling.

`POST /api/invites/capacity` reports per-account headroom for the picker. It is deliberately **not**
role-gated, unlike `/api/senders` — sending invitations is open to every role, so the picker has to
be able to show what each account can do. It returns an allowance and a reason, never profile
settings.

## Words we use in the UI

The interface deliberately uses plain words rather than the engineering vocabulary. The data model,
API routes and Redis keys keep their original names, so use this table when reading code or logs:

| The UI says | Code says |
|---|---|
| Google accounts | `connection`, `/api/connections`, `conn:{id}:*` |
| Contact lists | `list`, `/api/lists`, `list:{id}` |
| Documents | `knowledge`, `/api/knowledge` |
| Invitations | `invite`, `/api/invites`, `list:{id}:invited` |
| Calls | `session`, `attendance`, `/api/sessions`, `attendance:{sessionId}` |
| Statistics | `stats`, `/api/stats/overview`, `statsOverview` |
| Campaigns | `campaign`, `/api/campaigns`, `campaign:{id}` |
| Campaign CRM | `campaignCrm`, `/api/campaigns/:id/crm`, `campaign:{id}:crm:notes` |
| Campaign CRM → People | campaign recipients + attendance; **not** panel users |
| Walk-in | `attendance.attendedNotInvited` |
| Follow-up | `note.followUp` (`none`, `todo`, `contacted`, `done`) |
| Tracking started | first `rsvpHistory` observation (`initial: true`) |
| Sending accounts | `sender`, `/api/senders`, `sender:*` |
| Deliverability | `domainHealth`, `/api/deliverability`, `domain:health:*` |
| Assistant | `advisor`, `/api/advisor`, `advisor:analysis` |
| People | `team`, `users`, `/api/team` |
| "max per day" | `dailyCap` |
| "pause between batches" | `minDelayMs` |
| "warm up slowly" | `mode: 'ramp'` |
| "sending hours" | `window` |
| "resting" | cooldown (`cooling`, `cooldownUntil`) |
| "still available" | headroom |
| "what happened" | funnel |
| "per sending account" | per-sender attribution |

Two rules keep this safe, and both are load-bearing:

1. **Display strings only.** Renaming what a label says must never rename the thing. API payloads,
   Redis keys and stored JSON keep their original field names.
2. **Never rename a wire value.** `accepted`, `declined`, `tentative`, `needsAction`, `rsvp-yes`,
   `partial`, `confirmed` and `cancelled` are Google and GoHighLevel contract values. The UI maps
   them to "yes / no / maybe / no reply" at render time (`campaignStats.ts`, plus `STATUS` and
   `REASON_LABELS` in `app.js`). Renaming one of these values would silently break RSVP sync or GHL
   tagging, so `transform.test.ts`, `dedupe.test.ts` and `campaignStats.test.ts` assert on them
   unchanged — they are the guardrail.

## Built-in guide

Two pieces of in-app help keep the plain wording explainable:

- **How it works** (`#howItWorks`) is an 11-item prose list driven by the `HELP_STEPS` array in
  `app.js`.
- **The guided tour** (`#tourRoot`) is a hand-rolled spotlight walkthrough: a fixed overlay whose
  cutout is positioned to the target's `getBoundingClientRect()`, dimming the rest of the page with
  a large `box-shadow`. No dependency, no `localStorage` requirement — it works in private mode too
  (it just won't remember that you finished).

`TOUR_STEPS` holds only `view` + `target` + `placement` and reuses `HELP_STEPS` by index, so the
tour text and the written guide cannot drift apart. The tour opens on **Campaigns** — the landing
view — and walks the prerequisites after it. `placement` follows the shell: rail stops use `'right'`
so the card sits beside the item, page-content stops use `'top'`/`'bottom'`. `tourPlace()` degrades
a `'right'` stop to `'bottom'` below 900px, where the rail lies flat. Stops that need a tab call
`showView()` and re-measure on the next frame via `requestAnimationFrame`. Admin-only stops carry
`adminOnly: true` and are filtered out for members, matching the rail gating. A stop whose target is
missing or zero-sized (closed group, empty panel) is skipped rather than floating a tooltip at nothing.

**The narrated walkthrough** (Help → *Watch the walkthrough (with sound)*, or a `/?walkthrough=1`
link) is the voice-over version, driven by `public/walkthroughPlayer.js`:

- **Script:** `docs/voiceover/cues.json` is the source. `node docs/voiceover/build-script.mjs` writes
  the narrator's script, the ElevenLabs paste files, and the panel's copy at
  `public/walkthrough/cues.json`.
- **Recordings:** either one file per chapter in `public/walkthrough/audio/chapters/NN-*.mp3`, or
  one file per cue as `<cue id>.mp3` (a cue file wins).
- **Alignment:** `node docs/voiceover/align-audio.mjs` decodes chapter files in headless Chrome
  (no ffmpeg needed). It splits them at the pauses whose segment lengths best match each line's text
  (`alignCore.mjs`; ElevenLabs often ignores `<break>`, so between-line pauses can be as short as
  sentence pauses), and writes `audio/manifest.json` with `{ file, start, end }` per cue. The player
  slices the chapter file at those times, checking the end every frame.
- **Audio:** for each cue the player
  switches tab and performs the cue's action (`navigate`, `spotlight`, `open-menu`, `open-modal:<id>`
  through the real opener button, `click[:selector]`). It then waits for the target, spotlights it
  and plays the file. The file's `ended` event moves it on, so audio and screen can't drift.
- **Before recordings exist:** a missing file falls back to a caption shown for the estimated
  reading time.
- **Role filtering:** cues for tabs the person cannot open are skipped, so a viewer gets the shorter
  results-only version.
- **Never changes data:** it only opens things. `safeToClick()` refuses send, save, delete and
  dispatch selectors, and the pre-send summary it opens is answered with Cancel by `closeAllModals`.
- **Controls:** Play/Pause (Space), Previous/Next (arrow keys), Captions, and Close (Esc).
- **Sample data on an empty account:** if the account has no campaigns yet, starting the
  walkthrough switches on sample data (`public/demoData.js`) for as long as it runs, so every line
  points at something real-looking instead of an empty page. Closing the walkthrough reloads the
  page on the account's own (empty) data. Accounts with campaigns always see their own data.
- **Tests:** `tests/unit/walkthrough.test.ts` checks that the panel copy matches the source, that
  every cue's tab, element ids and dialog exist, and that no cue clicks anything unsafe.

**First sign-in welcome:** `UserRecord.welcomeAnsweredAt` (`src/domain/welcome.ts`). While it is
unset, `/api/auth/me`, login, accept-invite, setup and accept-signup all return `showWelcome: true`.
The panel then opens the `#welcome` dialog: *Watch the walkthrough*, *Quick tour* or *Not now*. Any of
those answers calls `POST /api/auth/welcome`, which sets the timestamp once. Closing with Esc doesn't
count, so it is asked again next time. The answer is stored per person, not per browser. Those same
responses now also carry `platformStaff`, so the client view applies right after sign-in, not only
after a reload. `data-viewer-ok` exempts a primary button from the viewer-mode rule that hides them.

**Sample data** (`public/demoData.js`, the `DemoData` global) is a made-up business, Brightpath:
two Google accounts, three contact lists, three campaigns (sending, draft, finished), a synced call,
1,180 people with full timelines, a team, and Assistant suggestions. Every count comes from the same
generated people, so a campaign card, its call results, Campaign contacts and Statistics agree. Dates
are relative to now. People use the reserved `example.com/.org/.net` domains.

- **Switching it on:** the walkthrough on an empty account (above), or `/?demo=1` for a sales demo.
  A pill at the top says *Sample data* and has **Leave sample data**, which reloads without it.
- **How it works:** `api()` in `app.js` asks `DemoData.respond(method, url)` first. Reads it knows
  are answered in the browser. **Every write is refused before it leaves the browser** with "This is
  sample data, so nothing was saved or sent". That covers sends, saves and deletes; undo-delete and
  the Statistics export are guarded too. Sign-in, plan and settings reads still go to the server.
  Nothing about sample data is stored on the server.
- **Tests:** `tests/unit/demoData.test.ts` covers blocked writes, what each walkthrough chapter needs,
  the "said yes but didn't join" filter, and that every count agrees across pages.

`tests/unit/tour.test.ts` reads the shipped `app.js` and `index.html` and asserts that every tour
target exists in the markup, every tab exists, and every `help` index is real — which is what
catches a stop pointing at an element that a later rename removed.

