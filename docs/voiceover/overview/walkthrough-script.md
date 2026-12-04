# Vibesuite Connect — platform overview

_Generated from `cues.json` by `build-script.mjs`. Edit the JSON, not this file._

**13 cues · about 3:00 in total.** For clients using the hosted Vibesuite Connect platform.

## Recording notes

- **To paste into ElevenLabs, use the files in `elevenlabs/`**, not this page: they contain only the words to speak.
- **One audio file per cue**, named exactly as the cue ID (`ov-01-what.mp3`), saved in `app/public/walkthrough/overview/audio/`. The player in the panel (Help (?) → Platform overview, shown to owners and admins only) plays each file and moves on when it ends, so no timing is needed. Run this script again afterwards: it reports which cues still have no recording.
- **Pace:** warm and relaxed, about 150 words a minute. Timings are estimates; the walkthrough waits for each file to finish.
- **Silence:** about 0.3 s at the start and end of each file, no long pauses inside a cue.
- **ElevenLabs model: v4.** Eleven v4 ignores SSML <break> tags: lines are separated by blank lines, pauses come from punctuation and ellipses, and [square-bracket] tags set the delivery. "voice" is what is spoken; "text" is the on-screen caption.
- **Say button and menu names exactly as written.** They match the labels the viewer sees highlighted ("Begin sending", "Send in rounds").
- **Names:** "Vibesuite Connect" is this tool; "Vibesuite" on its own is the client's CRM. Vibesuite = "VIBE-sweet".
- **Pronunciation:** DKIM = "D-kim", DMARC = "D-mark", SPF = "S-P-F", CSV = "C-S-V". The ElevenLabs files already spell these out.
- **Format:** 48 kHz, mono, MP3 at 128 kbps or higher (or WAV), every file normalised to about −16 LUFS.
- **Screen** says what the viewer sees while the line plays: the tab, what happens, and the element highlighted (a CSS selector for whoever builds the sync).

## ov · Platform overview  _(~3:00)_

### `ov-01-what` — starts 0:00 · ~23s
*Screen:* **campaigns** tab · show → `body`

> Vibesuite Connect helps you fill your events, online or in person. A webinar, an open house, a workshop, a grand opening, a client appreciation night. It sends invitations straight to your contacts' calendars, from your own Google account. Right in the invitation, people tell you if they're coming: Yes, Maybe, or No. Vibesuite saves every answer for you.

### `ov-02-google` — starts 0:23 · ~8s
*Screen:* **connections** tab · navigate → `[data-view="connections"]`

> First, connect your Google account. That's where your invitations come from, so people see your name, not a stranger's.

### `ov-03-vibesuite` — starts 0:31 · ~24s
*Screen:* **connections** tab · spotlight → `[data-action="automations"]`

> This is where Vibesuite comes in. The moment someone replies, they're added to your contacts, tagged with their answer, like Said yes or Maybe, and dropped straight into an automation. A confirmation email, a reminder the day before, with the address if it's in person, or a friendly nudge for anyone still deciding. All of it happens on its own.

### `ov-04-lists` — starts 0:55 · ~18s
*Screen:* **lists** tab · navigate → `[data-view="lists"]`

> Next, add the people you want to invite. Just upload your spreadsheet of contacts. Don't have a list? Maybe you've spent a lot on ads, or you've already reached all your warm leads. That's okay. We'll show you where to find the right people.

### `ov-05-limits` — starts 1:13 · ~20s
*Screen:* **senders** tab · navigate → `[data-view="senders"]`

> Then choose how many invitations go out each day, and at what times. Sending a few at a time keeps your invitations out of spam. Don't have a domain, or don't want to use your main one? No problem. We'll show you how to set one up the right way.

### `ov-06-campaigns` — starts 1:33 · ~24s
*Screen:* **campaigns** tab · navigate → `[data-view="campaigns"]`

> A campaign is one event, like your webinar or your open house, and the people you're inviting to it. Write your invitation, pick your contacts, and press Begin sending. Not sure what to write? We'll show you the kind of invitation that gets people to say yes. And you always see a summary first, so nothing goes out by surprise.

### `ov-07-progress` — starts 1:57 · ~4s
*Screen:* **campaigns** tab · spotlight → `#campaignsList .conn`

> Watch your invitations go out from here, and pause any time.

### `ov-09-calls` — starts 2:01 · ~21s
*Screen:* **attendance** tab · navigate → `[data-view="attendance"]`

> After an online event, Calls checks your Zoom meeting to see who joined. One click sends the results to Vibesuite. Everyone is tagged as attended or missed it, and each group gets its own follow-up: a replay for the people who missed it, and a special offer for the people who came.

### `ov-10-contacts` — starts 2:22 · ~8s
*Screen:* **campaign-crm** tab · navigate → `[data-view="campaign-crm"]`

> Campaign contacts shows everyone you invited and how they answered, so you know who to follow up with next.

### `ov-11-stats` — starts 2:30 · ~6s
*Screen:* **stats** tab · navigate → `[data-view="stats"]`

> Statistics shows how many people you invited, how many said yes, and how many came.

### `ov-12-assistant` — starts 2:36 · ~6s
*Screen:* **advisor** tab · navigate → `[data-view="advisor"]`

> The Assistant looks over your setup and suggests simple ways to get better results.

### `ov-13-team` — starts 2:42 · ~4s
*Screen:* **team** tab · navigate → `[data-view="team"]`

> Bring in your team, and choose who can make changes.

### `ov-14-close` — starts 2:46 · ~14s
*Screen:* **campaigns** tab · show → `body`

> And that's Vibesuite Connect. Fill your webinar, your open house, or your next workshop, and let Vibesuite take care of the follow-up. Once your first event is working, we'll show you how to grow it.
