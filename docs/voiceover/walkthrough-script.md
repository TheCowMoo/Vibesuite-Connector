# Vibesuite Connect — client walkthrough

_Generated from `cues.json` by `build-script.mjs`. Edit the JSON, not this file._

**75 cues · about 14:26 in total.** For clients using the hosted Vibesuite Connect platform.

## Recording notes

- **To paste into ElevenLabs, use the files in `elevenlabs/`**, not this page: they contain only the words to speak.
- **One audio file per cue**, named exactly as the cue ID (`00-01-welcome.mp3`), saved in `app/public/walkthrough/audio/`. The player in the panel (Help → Watch the walkthrough) plays each file and moves on when it ends, so no timing is needed. Run this script again afterwards: it reports which cues still have no recording.
- **Pace:** warm and relaxed, about 150 words a minute. Timings are estimates; the walkthrough waits for each file to finish.
- **Silence:** about 0.3 s at the start and end of each file, no long pauses inside a cue.
- **ElevenLabs model: v4.** Eleven v4 ignores SSML <break> tags: lines are separated by blank lines, pauses come from punctuation and ellipses, and [square-bracket] tags set the delivery. "voice" is what is spoken; "text" is the on-screen caption.
- **Say button and menu names exactly as written.** They match the labels the viewer sees highlighted ("Begin sending", "Send in rounds").
- **Names:** "Vibesuite Connect" is this tool; "Vibesuite" on its own is the client's CRM. Vibesuite = "VIBE-sweet".
- **Pronunciation:** DKIM = "D-kim", DMARC = "D-mark", SPF = "S-P-F", CSV = "C-S-V". The ElevenLabs files already spell these out.
- **Format:** 48 kHz, mono, MP3 at 128 kbps or higher (or WAV), every file normalised to about −16 LUFS.
- **Screen** says what the viewer sees while the line plays: the tab, what happens, and the element highlighted (a CSS selector for whoever builds the sync).

## 00 · Welcome  _(~1:06)_

### `00-01-welcome` — starts 0:00 · ~10s
*Screen:* **campaigns** tab · show → `body`

> Welcome to Vibesuite Connect. In the next few minutes, we'll walk through everything on screen, so you know where things are and what each one does.

### `00-02-what-it-does` — starts 0:10 · ~26s
*Screen:* **campaigns** tab · show → `body`

> Vibesuite Connect fills your events, online or in person: a webinar, an open house, a workshop, a grand opening, a client appreciation night. It sends calendar invitations from your own Google accounts. Right in the invitation, people tell you if they're coming: Yes, Maybe, or No. Every answer goes straight into Vibesuite. And after an online call, it shows you who actually turned up.

### `00-03-menu` — starts 0:36 · ~12s
*Screen:* **campaigns** tab · spotlight → `.rail__nav`

> Everything lives in the menu on the left. Campaigns and Invitations are at the top. Set up is for the things you prepare once. Insights is where your results are.

### `00-04-help` — starts 0:48 · ~12s
*Screen:* **campaigns** tab · open-menu → `#helpWrap .topbar__help`

> Top right, the question mark opens help. Take the tour gives you a quick guided look around, and How it works explains the whole process in a few short steps.

### `00-05-account` — starts 1:00 · ~6s
*Screen:* **campaigns** tab · open-menu → `#accountBtn`

> Your initials open your account menu, where you can change your password or sign out.

## 01 · Getting set up: Google accounts  _(~1:31)_

### `01-01-intro` — starts 1:06 · ~12s
*Screen:* **connections** tab · navigate → `[data-view="connections"]`

> Let's start with what you set up once. Google accounts is where you link the Google calendars your invitations are sent from. Once linked, every reply comes back automatically.

### `01-02-link` — starts 1:18 · ~4s
*Screen:* **connections** tab · spotlight → `#newConnectionBtn`

> Press Link a Google account. It takes three short steps.

### `01-03-step1` — starts 1:22 · ~9s
*Screen:* **connections** tab · open-modal:wizard → `#wizard .step[data-step="1"]`

> First, give it a name you'll recognise, and enter the Google Calendar ID. That's usually just the email address of the account.

### `01-04-step2` — starts 1:31 · ~14s
*Screen:* **connections** tab · spotlight → `#wizard .step[data-step="2"]`

> Second, connect it to your Vibesuite account. Enter your Vibesuite Location ID, then either sign in with Vibesuite, or paste your private integration token. The hint under each box tells you exactly where to find it.

### `01-05-step3` — starts 1:45 · ~19s
*Screen:* **connections** tab · spotlight → `#wizard .step[data-step="3"]`

> Third, and this one's optional: you can start a Vibesuite workflow for each answer, Yes, Maybe or No. A confirmation email, a reminder the day before with the address if it's in person, or a friendly nudge for anyone still deciding. You can always add these later.

### `01-06-card` — starts 2:04 · ~9s
*Screen:* **connections** tab · spotlight → `#list .conn`

> Each linked account shows whether it's working. Details shows everything about it, and Edit lets you change its name, calendar, or Vibesuite connection.

### `01-07-automations` — starts 2:13 · ~14s
*Screen:* **connections** tab · spotlight → `[data-action="automations"]`

> Automations decides how replies reach Vibesuite: updating the contact directly, starting your workflows, or both. You can also add rules, for example: when the event title contains Masterclass and the answer is Yes, start this workflow.

### `01-08-menu` — starts 2:27 · ~10s
*Screen:* **connections** tab · open-menu → `#list .conn [data-menu-btn]`

> The three-dot menu lets you test a single email address, or remove the account. If you remove it, replies from that calendar stop coming through.

## 02 · Getting set up: contact lists  _(~1:14)_

### `02-01-intro` — starts 2:37 · ~18s
*Screen:* **lists** tab · navigate → `[data-view="lists"]`

> Next, Contact lists. This is where the people you want to invite live. Don't have a list yet? Maybe you've spent a lot on ads, or you've already reached all your warm leads. That's okay. We'll show you where to find the right people.

### `02-02-new` — starts 2:55 · ~14s
*Screen:* **lists** tab · open-modal:newList → `#newListBtn`

> Press New contact list, give it a name, and upload a spreadsheet or paste your contacts in. Then describe, in your own words, how you'd like them grouped. For example: hot, warm and cold leads.

### `02-03-sort` — starts 3:09 · ~14s
*Screen:* **lists** tab · spotlight → `#listsList .conn`

> Press Sort into groups, and the AI sorts the whole list for you, even a very large one. A progress bar shows how far along it is, and you can keep working in the meantime.

### `02-04-view` — starts 3:23 · ~8s
*Screen:* **lists** tab · spotlight → `[data-action="viewResult"]`

> View shows each group and who's in it. Send invite takes you straight to Invitations, with this list already picked.

### `02-05-verify` — starts 3:31 · ~14s
*Screen:* **lists** tab · spotlight → `[data-action="verifyList"]`

> Verify emails is optional. It checks every address before you send, so dead mailboxes are skipped. There's a small charge per check from your Vibesuite wallet, and you'll see the estimated cost before it starts.

### `02-06-delete` — starts 3:45 · ~6s
*Screen:* **lists** tab · spotlight → `[data-action="deleteList"]`

> And if you delete a list by mistake, you have ten seconds to press Undo.

## 03 · Getting set up: sending limits  _(~1:00)_

### `03-01-intro` — starts 3:51 · ~9s
*Screen:* **senders** tab · navigate → `[data-view="senders"]`

> Sending limits controls how much each Google account sends, so your accounts stay healthy and your invitations land in the inbox, not spam.

### `03-02-mode` — starts 4:00 · ~14s
*Screen:* **senders** tab · spotlight → `#sendersList [data-f="mode"]`

> Choose a fixed maximum per day, or a warm-up. A warm-up starts small, adds a few more each day, and stops at the limit you set. It's the safe choice for a brand-new account.

### `03-03-window` — starts 4:14 · ~10s
*Screen:* **senders** tab · spotlight → `#sendersList [data-f="winStart"]`

> Set the hours and days the account may send, in its own time zone. Pause between batches adds a short gap, so sending looks natural.

### `03-04-domain` — starts 4:24 · ~16s
*Screen:* **senders** tab · spotlight → `#sendersList [data-f="sendingDomain"]`

> Add your sending domain here, so the Deliverability page knows which domain to check. Don't have a domain, or don't want to use your main one? No problem. We'll show you how to set one up the right way.

### `03-05-buttons` — starts 4:40 · ~11s
*Screen:* **senders** tab · spotlight → `[data-action="saveSender"]`

> Press Save to keep your changes. Pause stops this account sending until you resume it, and Send now sends its next batch straight away, within its limits.

## 04 · Getting set up: documents  _(~0:19)_

### `04-01-intro` — starts 4:51 · ~19s
*Screen:* **knowledge** tab · navigate → `#newKnowledgeBtn`

> Documents is what the AI reads before it writes anything for you. Add notes about your offer, your audience, or the way you like to speak, and the invitation copy it drafts will sound like you. Press Add document, give it a title, and paste in the text.

## 05 · Campaigns  _(~3:42)_

### `05-01-intro` — starts 5:10 · ~14s
*Screen:* **campaigns** tab · navigate → `[data-view="campaigns"]`

> With that set up, let's create a campaign. A campaign brings together one event, like your webinar or your open house, the people you want to invite, and the Google accounts that send the invitations.

### `05-02-new` — starts 5:24 · ~3s
*Screen:* **campaigns** tab · spotlight → `#campaignNew`

> Press New campaign.

### `05-03-name-list` — starts 5:27 · ~12s
*Screen:* **campaigns** tab · open-modal:newCampaign → `#campName`

> Give it a name, and choose your contact list. If the list is sorted into groups, tick just the groups you want, or leave them all unticked to invite everyone.

### `05-04-call` — starts 5:39 · ~14s
*Screen:* **campaigns** tab · spotlight → `#campSession`

> If it's an online event, choose the video call people will join. The join link is added to every invitation for you. Meeting in person? Leave this as None, and put the address in the description.

### `05-05-repeat` — starts 5:53 · ~8s
*Screen:* **campaigns** tab · spotlight → `#campIncludeInvited`

> Leave Also invite people who were already invited switched off, unless you really do want to send someone a second invitation.

### `05-06-when` — starts 6:01 · ~12s
*Screen:* **campaigns** tab · spotlight → `#campStartMode`

> Decide when to start: as soon as you press Begin sending, or at a time you choose. You can also set a time to stop. After that, nobody new is invited.

### `05-07-rounds` — starts 6:13 · ~11s
*Screen:* **campaigns** tab · spotlight → `#campBatch`

> For a big list, Send in rounds spreads the sending out. Choose how many people each account invites per round, and how many hours to wait in between.

### `05-08-reach` — starts 6:24 · ~12s
*Screen:* **campaigns** tab · spotlight → `#campPlan`

> As you go, Who this will reach and When it will finish update on their own, so you know the audience size and the finish date before you commit.

### `05-09-copy` — starts 6:36 · ~16s
*Screen:* **campaigns** tab · spotlight → `#campSummary`

> Now the invitation itself: the subject, the event's start and end time, and the description people will see in their calendar. Not sure what to write? We'll show you the kind of invitation that gets people to say yes.

### `05-10-ab` — starts 6:52 · ~12s
*Screen:* **campaigns** tab · spotlight → `#campVariantsOn`

> Not sure which subject line works best? Turn on the A B test and add a second version. People are split evenly, and Statistics shows which one gets more Yes replies.

### `05-11-senders` — starts 7:04 · ~10s
*Screen:* **campaigns** tab · spotlight → `#campSenders`

> Last, choose which Google accounts send, and what share of the list each one takes. Split evenly shares it out equally. Then press Create campaign.

### `05-12-field-errors` — starts 7:14 · ~10s
*Screen:* **campaigns** tab · spotlight → `#campName`

> If anything's missing, the box that needs fixing turns red and tells you what to do. It clears as soon as you start typing.

### `05-13-card` — starts 7:24 · ~10s
*Screen:* **campaigns** tab · spotlight → `#campaignsList .conn`

> Your campaign now appears as a card, showing its status, the list, the event time in your time zone, and a progress bar once it's sending.

### `05-14-begin` — starts 7:34 · ~6s
*Screen:* **campaigns** tab · spotlight → `[data-action="campStart"]`

> Nothing is sent until you press Begin sending, or Schedule, to start at a set time.

### `05-15-summary` — starts 7:40 · ~10s
*Screen:* **campaigns** tab · click:[data-action="campStart"] → `#confirmBackdrop .modal`

> Before anything goes out, you'll see a summary: who's being invited, how many people, which accounts are sending, the event time, and when sending should finish.

### `05-16-warnings` — starts 7:50 · ~12s
*Screen:* **campaigns** tab · spotlight → `.send-summary__warn`

> If something looks off, like an event date that's already passed, it's flagged in orange. When you're happy, press Send. The button shows exactly how many invitations will go out.

### `05-17-running` — starts 8:02 · ~14s
*Screen:* **campaigns** tab · spotlight → `[data-action="campPause"]`

> While it's sending, you can Pause and Resume at any time, or press Send a batch to send the next batch right away. You don't need to keep this page open. Sending carries on without you.

### `05-18-menu` — starts 8:16 · ~9s
*Screen:* **campaigns** tab · open-menu → `#campaignsList .conn [data-menu-btn]`

> The three-dot menu has the occasional options: change the Zoom host, add a stop time, send in rounds, End sending, or Delete.

### `05-19-end-delete` — starts 8:25 · ~11s
*Screen:* **campaigns** tab · open-menu → `#campaignsList .conn [data-menu-btn]`

> End sending stops a campaign for good. Invitations already sent stay in people's calendars. Delete removes the campaign completely, and again, you have ten seconds to undo.

### `05-20-details` — starts 8:36 · ~16s
*Screen:* **campaigns** tab · click → `[data-action="campDetail"]`

> Details shows the full picture for a campaign: replies so far, progress for each account, when the next round is due, and how each version is doing. From there, People lists everyone on the campaign, and Export stats downloads the numbers.

## 06 · Invitations  _(~0:35)_

### `06-01-intro` — starts 8:52 · ~7s
*Screen:* **invites** tab · navigate → `[data-view="invites"]`

> Invitations is the quick option: one event, one list, sent straight away, without setting up a full campaign.

### `06-02-event` — starts 8:59 · ~15s
*Screen:* **invites** tab · spotlight → `#inviteComposer .card`

> Fill in the event: which Google accounts send it, the title, the description, the time, and the meeting link, or the address if it's in person. Draft with AI can write the title and description for you.

### `06-03-who` — starts 9:14 · ~7s
*Screen:* **invites** tab · spotlight → `#inviteList`

> Then choose your contact list and which groups to invite. You can send in rounds here too.

### `06-04-send` — starts 9:21 · ~6s
*Screen:* **invites** tab · spotlight → `#inviteSend`

> Press Preview to check who'll receive it, then Send invitations. Your past sends are listed underneath.

## 07 · Statistics  _(~1:02)_

### `07-01-intro` — starts 9:27 · ~7s
*Screen:* **stats** tab · navigate → `[data-view="stats"]`

> Now, your results. Statistics shows how your invitations, replies and attendance are going, across all your campaigns.

### `07-02-period` — starts 9:34 · ~4s
*Screen:* **stats** tab · spotlight → `#statsRange`

> Choose the period here: the last seven, thirty, or ninety days.

### `07-03-kpis` — starts 9:38 · ~16s
*Screen:* **stats** tab · spotlight → `#statsKpis`

> Across the top are the headline numbers: invitations sent, the Yes rate, how many people attended, and how many invitations are still waiting to go out. The colours show at a glance what's going well and what needs attention.

### `07-04-charts` — starts 9:54 · ~9s
*Screen:* **stats** tab · spotlight → `#view-stats .cards-2col`

> Invitations per day shows your sending over time, and Replies breaks every answer down into Yes, Maybe, No, and no reply yet.

### `07-05-tables` — starts 10:03 · ~7s
*Screen:* **stats** tab · spotlight → `#statsCampaigns`

> Further down, you can compare your Google accounts, and see your top campaigns ranked by replies and attendance.

### `07-06-insights` — starts 10:10 · ~8s
*Screen:* **stats** tab · spotlight → `#statsInsightsCheck`

> Suggested actions looks at your numbers and points out what to improve. Nothing changes until you press Do it.

### `07-07-export` — starts 10:18 · ~4s
*Screen:* **stats** tab · spotlight → `#statsExport`

> And Export downloads any of these numbers as a spreadsheet.

### `07-08-phone` — starts 10:22 · ~7s
*Screen:* **stats** tab · show-mobile → `#view-stats`

> Statistics works nicely on your phone too, so you can check how things are going wherever you are.

## 08 · Calls  _(~1:14)_

### `08-01-intro` — starts 10:29 · ~13s
*Screen:* **attendance** tab · navigate → `[data-view="attendance"]`

> For online events, Calls is where you find out who actually showed up. Add your Zoom meeting or webinar, and Vibesuite Connect matches the people who joined against the people you invited.

### `08-02-add` — starts 10:42 · ~14s
*Screen:* **attendance** tab · open-modal:newSession → `#newSessionBtn`

> Press Add call. Choose the type of call, enter the meeting or webinar ID, and give it a name and a time. You can also link it to the campaign or invitation you used.

### `08-03-card` — starts 10:56 · ~8s
*Screen:* **attendance** tab · spotlight → `#sessionsList .conn`

> Each call shows its status. Sync fetches the latest attendance from Zoom, and View results opens the full report.

### `08-04-results` — starts 11:04 · ~14s
*Screen:* **attendance** tab · click:[data-action="openSession"] → `#sessionDetail .modal`

> The report shows who attended, who only stayed briefly, who didn't show up, and walk-ins: people who joined without an invitation. Open anyone to see how long they stayed and what they did during the call.

### `08-05-send` — starts 11:18 · ~13s
*Screen:* **attendance** tab · spotlight → `#sessionDispatch`

> Then press Send results to update Vibesuite: each person is tagged with how they did, and can be added to the right workflow, like a replay for no-shows, or an offer for attendees.

### `08-06-templates` — starts 11:31 · ~12s
*Screen:* **attendance** tab · open-menu → `#attendanceActionsBtn`

> Action templates is where you set that up once: the tag for each result, which workflows people go into, and, if you use one, a webhook for the call report.

## 09 · Campaign contacts  _(~0:52)_

### `09-01-intro` — starts 11:43 · ~12s
*Screen:* **campaign-crm** tab · navigate → `[data-view="campaign-crm"]`

> Campaign contacts is your follow-up list. Pick a campaign, and you'll see everyone you invited, with their reply, whether they joined the call, and where you are with following up.

### `09-02-filters` — starts 11:55 · ~14s
*Screen:* **campaign-crm** tab · spotlight → `#crmFullBody .crm-filters`

> Use the filters to find exactly who you need. For example, Reply is Yes, and Zoom is Didn't join, shows everyone who said yes but didn't turn up. That's a great list to follow up with.

### `09-03-timeline` — starts 12:09 · ~14s
*Screen:* **campaign-crm** tab · click:[data-crm-row] → `.timeline`

> Open anyone to see What happened, in order: their email was checked, the invitation was sent, they replied, Vibesuite was updated, and whether they joined. If something went wrong, it tells you why, in plain words.

### `09-04-notes` — starts 12:23 · ~8s
*Screen:* **campaign-crm** tab · spotlight → `.crm-note`

> Add a note, and set where you are: To contact, Contacted, or Done. Everyone on your team sees the same notes.

### `09-05-export` — starts 12:31 · ~4s
*Screen:* **campaign-crm** tab · spotlight → `#crmExport`

> Export CSV downloads the people you've filtered, ready for a spreadsheet.

## 10 · Deliverability and the Assistant  _(~0:35)_

### `10-01-deliverability` — starts 12:35 · ~17s
*Screen:* **deliverability** tab · navigate → `#deliverabilityCheckAll`

> Deliverability checks the email domains behind your Google accounts, for the records that help your invitations reach the inbox, such as SPF, DKIM and DMARC. Press Check all, and each result is explained in plain language, with what to fix if something's missing.

### `10-02-assistant` — starts 12:52 · ~18s
*Screen:* **advisor** tab · navigate → `#advisorAnalyze`

> The Assistant reviews your own numbers and setup. Press Check my setup, and it suggests small, specific improvements. Each one has Do it and Ignore, and nothing changes until you press Do it. You can also ask it a question in your own words.

## 11 · Your team  _(~0:41)_

### `11-01-invite` — starts 13:10 · ~14s
*Screen:* **team** tab · open-modal:inviteMember → `#newMemberBtn`

> Want to bring in a colleague? On Team, press Invite someone, enter their email, and choose what they can do. Admins can change everything, members can run campaigns, and viewers can only see the results.

### `11-02-members` — starts 13:24 · ~9s
*Screen:* **team** tab · spotlight → `#teamMembers`

> From here you can change someone's role, reset their password, or remove them. Invitations that haven't been accepted yet are listed below.

### `11-03-weekly` — starts 13:33 · ~18s
*Screen:* **team** tab · spotlight → `#digestCard`

> Turn on the weekly results email, and your viewers get a short summary every week: invitations sent, replies, attendance, and your top campaigns, without needing to sign in. Choose the day and time, and press Send this week's email to me to see it first.

## 12 · Wrap-up  _(~0:35)_

### `12-01-recap` — starts 13:51 · ~25s
*Screen:* **campaigns** tab · navigate → `[data-view="campaigns"]`

> And that's Vibesuite Connect. Link your Google accounts and add your contacts once. Then create a campaign, check the summary, and press Send. Watch the replies come in, see who turned up, and follow up from Campaign contacts. Whether it's a webinar, an open house, or your next workshop, once your first event is working, we'll show you how to grow it.

### `12-02-help` — starts 14:16 · ~10s
*Screen:* **campaigns** tab · spotlight → `#helpWrap .topbar__help`

> If you ever get stuck, the question mark at the top is always there, and our team is happy to help. Thanks for watching.
