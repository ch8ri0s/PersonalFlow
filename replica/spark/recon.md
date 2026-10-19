# Recon map: Spark Mail by Readdle (Spark Desktop 3.x, macOS + Windows)

Scope: whole-product survey covering the smart inbox, triage, Gatekeeper, compose, +AI, AI Assistant, agents/CLI, calendar, meeting notes, teams and settings.
For: PersonalFLOW gap analysis. This is not a plan to build an email client. The goal is to borrow UX patterns and features that fit a single-user, local-first, knowledge-graph desktop CRM. It is the sibling of `replica/attio/`.
Date: 2026-10-19
Method: clean-room, built from three inputs:

1. **Public sources.** Help center (about 58 articles, written for version 3.27.5), marketing pages, pricing, legal pages, changelog, store listings and reviews.
2. **The interface of the local Spark MCP server.** Only the tool names and parameter schemas, read like public API docs. No tool was called and no mailbox data was read.
3. **A short look at the user's own Spark Desktop app**, with the user present. 13 reference screenshots are in `screens/`, which is git-ignored because they show real mail. Their contents are paraphrased here.

`[?]` marks an inference. `[own]` marks something seen in the user's app.

> **Terms check.** The Spark ToS (sparkmailapp.com/legal/terms, updated 2026-09-22, Irish law) is also the licence. Its headings are unnumbered, so clauses are cited by heading.
>
> - **Acceptable Use** bans decompiling or reverse engineering the _app software_ and making derivative works _of the software_.
> - **Spark Content** bans commercial reuse of Spark's designs, graphics, text and trademarks.
> - **AI Features** bans using them to train a similar model.
>
> Nothing in the ToS covers observing the app, taking private screenshots, benchmarking or building competing products. So the app session stayed on the safe side:
>
> - It watched the UI only. It did not unpack the bundle, read the local DB or capture network traffic.
> - Screenshots stay internal and are never committed or shipped.
> - No Spark artwork, copy or trademark goes into PersonalFLOW.
>
> The licence wording "personal, non-commercial use" leaves commercial research as a mild grey zone. This is not legal advice.
>
> **Side effects of the app session.** One newsletter was marked as read because opening a thread marks it seen. A Home Screen click opened the upgrade dialog, which was dismissed. A compose window opened and was closed empty with ⌘W. Nothing was sent, archived, accepted or blocked.

## Sources

| #   | source                   | URL                                                                                                                      | notes                                                                                                                                                                                    |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | help center              | https://sparkmailapp.com/help (tree: /help/spark-tutorials)                                                              | About 58 articles: inbox views, triage, Gatekeeper, compose, +AI, AI Assistant, meeting notes, teams, shared inboxes, calendar, CLI, shortcuts                                           |
| 2   | shortcuts reference      | https://sparkmailapp.com/help/tips-tricks/use-keyboard-shortcuts                                                         | Full shortcut tables and 6 selectable shortcut sets                                                                                                                                      |
| 3   | Spark CLI / agents       | https://sparkmailapp.com/help/spark-cli/getting-started-with-spark-cli, …/agent-activity-in-spark-cli                    | Per-account access levels (Off/Read/Triage/Send), Agent Activity log                                                                                                                     |
| 4   | MCP bundle (public, MIT) | https://github.com/readdle/spark-claude-extension                                                                        | Local bridge to Spark Desktop. Its tool surface matches source 9                                                                                                                         |
| 5   | pricing                  | https://sparkmailapp.com/pricing                                                                                         | Free / Plus $10 / Pro $20 / Enterprise. Plus replaced Premium in Nov 2025                                                                                                                |
| 6   | changelog                | Mac App Store version history; https://sparkmailapp.com/blog; https://readdle.com/press/release/4647                     | AI Assistant (Nov 2025), HubSpot (Apr 2026), CLI (May 2026), agent Send (Jul 2026), AI Agents sidebar and Recipes (Aug 2026), Auto-Drafts (Oct 2026)                                     |
| 7   | marketing site           | https://sparkmailapp.com, /features, /features/smart_inbox, /features/ai-assistant, /features/calendar-and-meeting-notes | Positioning: an inbox that sorts people from noise, AI, and meeting notes without a bot                                                                                                  |
| 8   | legal / privacy          | https://sparkmailapp.com/legal/terms, /legal/privacy-app                                                                 | Terms above. Server-side parts: push relay (mail kept about 4 h, encrypted), Send Later, team data, share links, large attachments. AI goes to Azure OpenAI, OpenAI, Anthropic or Vertex |
| 9   | local MCP server schemas | the user's Spark Desktop install (tool descriptions only)                                                                | 20 tools. The best evidence for the data model: flags, categories, contact settings, assignments, shared drafts, meetings stored as messages                                             |
| 10  | app stores               | https://apps.apple.com/us/app/id6445813049, https://apps.microsoft.com/detail/XPFCS9QJBKTHVZ                             | The Mac App Store shows no rating overview. The Microsoft Store page is rendered by JS and was not read                                                                                  |
| 11  | reviews                  | G2 (4.3 from 54), Capterra UK, App Store reviews, mjtsai.com 2022, honeypot.net, MPU forum                               | Praise: design, AI, reminders, team features. Complaints: sync gaps, the new app is less intuitive than Classic, Electron bloat, paywall creep, credentials held server-side             |
| 12  | the user's own app       | Spark Desktop on macOS, Free plan (Pro trial ended 2026-05-05)                                                           | 13 screenshots: S03, S06, S09, S16, S21, S22, S24–S28, S30                                                                                                                               |

## Core loop

Spark pulls mail from several accounts into one inbox and sorts it so that **mail from people** rises above notifications and newsletters. Senders it doesn't know wait in **Gatekeeper**. You clear the inbox with single-key triage: done, pin, set aside, snooze and priority, each with a 5-second undo. AI writes, summarizes and answers questions about mail, and local AI agents can read and act on the mailbox through a permissioned, logged CLI/MCP bridge.

The PersonalFLOW angle: Spark is organised around **senders**, while PersonalFLOW is organised around **people**. Both decide "is this a person who matters?". Spark keeps that decision as an inbox setting (category, priority, accepted or blocked). PersonalFLOW could keep it in the graph as a relationship fact.

## Screens

| ID  | screen                                         | route / how to reach                                                             | purpose                                                       | key components                                                                                                                                                                                                                                                                                                           | states seen                                                                                                                                                                  |
| --- | ---------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S01 | Onboarding / add account                       | first launch; app menu → Add Account… / Add Shared Account… [own]                | Connect a mailbox                                             | email or Google sign-in, terms checkbox, provider OAuth, scope grant, optional +AI opt-in, "Start using Spark"                                                                                                                                                                                                           | iCloud needs an app password; server unreachable; Gmail IMAP off; Microsoft re-sign-in                                                                                       |
| S02 | App shell and sidebar                          | always                                                                           | Navigation                                                    | sidebar: Home Screen, Inbox (expands per account, with unread counts), Calendar, Agent Activity, starred folders, Outbox, Folders (Snoozed, Sent, Drafts, More…), AI Agents, update banner, Settings [own]; Fetch button; lock-sidebar toggle; floating "Ask me anything" bottom right                                   | collapsed rail vs expanded; Agent Activity shows only after an agent has acted; update-available toast [own]                                                                 |
| S03 | Inbox: Unread Cards (Smart Inbox)              | Inbox; switcher at top left ("Inbox ▾ / Unread Cards") [own]; ⌘⌥2                | Sort new mail by kind                                         | cards for Gatekeeper, Priority, People, Notifications, Newsletters, Pins, Seen, Shared Drafts; per-card "mark all" check and "Show all (n)"; unread dot; colour bar per account; set-aside bubble "4 set aside" with avatars [own]                                                                                       | "No New Mail" card when empty; grouped / unified / per-account card modes                                                                                                    |
| S04 | Inbox: Focused List                            | switcher; ⌘⌥1                                                                    | Priority first, the rest grouped                              | Priority cards on top, then groups Pinned / Notifications / Newsletters / Invitations / Invitation Responses / Assigned to Me, each with "Show all"                                                                                                                                                                      | group placed next to Today or by date; per-account Group / Show All / Hide All                                                                                               |
| S05 | Inbox: Simple List                             | switcher; ⌘⌥3                                                                    | Plain chronological list                                      | date headers (Today / Yesterday / Last week) with hover Done; row hover actions                                                                                                                                                                                                                                          | "show Done" toggle (⌘E) shows done rows on grey                                                                                                                              |
| S06 | Thread view (mail viewer)                      | click a row                                                                      | Read and act                                                  | toolbar [own]: close, done ✓, delete, priority ⚡, read/unread ○, pin, set aside, copy link, snooze ⏱, +ai, "…"; agent hand-off button with dropdown (Claude icon); share-with-team and assign buttons; messages oldest first; reply bottom right; team comments at the bottom                                           | **Gatekeeper banner** [own]: sender card with a "NEW SENDER" badge, Accept Sender ▾ / Block Sender ▾ split buttons; translate banner; Auto-Draft label; collaborator avatars |
| S07 | Gatekeeper: New Senders and Blocked            | top of inbox (screen-before mode) or banner (screen-inside mode); Blocked folder | Screen unknown senders                                        | accept / block per sender; accept-all 👍 / block-all 👎; block domain (⌘⌥⇧B)                                                                                                                                                                                                                                             | plan lapsed: blocks stay, only accept works; sender is never notified                                                                                                        |
| S08 | Sender popover                                 | click a sender name → address                                                    | Per-contact inbox rules                                       | category picker (People / Notifications / Newsletters), Mark as Priority, mute notifications (Smart mode), Show in Primary List, Group emails (Sender / Domain / Off), Always summarize                                                                                                                                  | no full contact page on desktop                                                                                                                                              |
| S09 | Compose window                                 | pencil top right, C, reply; can pop out (⌃⌥N)                                    | Write mail                                                    | Subject, To/Cc/Bcc, AI chips "Generate a Draft / Invite to a meeting… / Make an intro to…", body; toolbar [own]: +ai, attach, template, reminder 🔔, send later, share draft (@+), From switcher (account + display name), send ✈︎                                                                                        | empty [own]; save-draft prompt on close; undo-send countdown (Outbox); unfilled-placeholder warning; shared-draft comments panel                                             |
| S10 | Command Center                                 | ⌘K, or "…" on a row or thread                                                    | Every action, searchable                                      | action list with shortcut hints; hosts Move to, Change category, Block domain, Remind me, Snooze picker, Save to…, Translate, Copy deep link, Create Smart Folder, auto-draft, start transcription                                                                                                                       | acts on the highlighted mail                                                                                                                                                 |
| S11 | Search and Smart Folder                        | 🔍 or ⌘F                                                                         | Find mail                                                     | natural phrases plus `from: to: has: subject: in: is:`; relative dates; suggestions after from:/to:; account-scope arrows; recent searches; "Create Smart Folder" next to the result count                                                                                                                               | Gmail searches all mail, other providers Inbox + Archive unless `in:`; semantic search needs the local AI index                                                              |
| S12 | Set-aside list                                 | bubble at bottom left or ⌘G                                                      | Park mail you'll come back to                                 | avatar stack bubble with count [own]; list with move-back button                                                                                                                                                                                                                                                         | empty: bubble hidden [?]                                                                                                                                                     |
| S13 | Scheduling folders: Snoozed, Reminders, Outbox | sidebar → Folders                                                                | Time-shifted mail                                             | change time / discard snooze / discard reminder / discard send later                                                                                                                                                                                                                                                     | Outbox badge dot [own]; snooze ends early on a new reply                                                                                                                     |
| S14 | Home Screen                                    | sidebar top; ⌘⇧H; after N minutes idle                                           | "Since you were away" summary and focus times                 | counts by category or previews (Hide / All / People / Priority); Email Focus Schedule (3 daily times)                                                                                                                                                                                                                    | **on the Free plan the click opens the upgrade dialog (S30)** [own]; suppressed while reading or composing                                                                   |
| S15 | AI Assistant                                   | "Ask me anything" pill (bottom right) [own]; ⌘⇧C                                 | Ask questions about mail, calendar and notes; do bulk actions | chat window, new chat, past chats, answers with source links, 👎 feedback                                                                                                                                                                                                                                                | needs an M-series Mac or a Windows speed test; history 1 month / 1 year / unlimited by plan; local index building                                                            |
| S16 | Calendar                                       | sidebar → Calendar [own]; ⌘⇧2                                                    | Day / week schedule                                           | header "October 2026", back, prev/next, Today, Day ▾ switch, new-event, side-panel toggle; hour grid with an orange now-marker; right panel with mini month and **"Meet with: add participants"** [own]                                                                                                                  | empty day [own]; Next Meeting card; calendars for Yahoo/IMAP unsupported                                                                                                     |
| S17 | New Event                                      | + or double-click the grid; ⌘E                                                   | Create an event                                               | title, calendar, start/end, all-day, up to 5 alerts, attendees, Zoom/Meet link, location, notes, repeat                                                                                                                                                                                                                  | —                                                                                                                                                                            |
| S18 | Meeting Notes list and note                    | sidebar Meeting Notes (⌘⇧0)                                                      | Read and share transcripts                                    | editable title, transcript (40+ languages), AI summary / key points / action items, private notes, Link (everyone / me / team), "Email meeting notes"                                                                                                                                                                    | under 31 s not saved; delete is permanent; read-only on mobile; plan caps 5 / 40 per month / unlimited                                                                       |
| S19 | Meeting pop-up and recorder                    | pop-up 1 min before an event; ad-hoc call detection; ⌘⌥R                         | Start capture without a bot                                   | join, transcribe, pause/resume, stop                                                                                                                                                                                                                                                                                     | needs mic and screen-recording permission; Safari/FaceTime unsupported; Apple silicon only                                                                                   |
| S20 | Auto-Draft                                     | under an eligible mail in the list; Drafts folder; thread label                  | Reply pre-written by AI                                       | send / edit / discard / share / 👍👎                                                                                                                                                                                                                                                                                     | Pro only; auto-deleted after 7 days; per-account toggle                                                                                                                      |
| S21 | AI Agents popover                              | sidebar → AI Agents [own]                                                        | Run agent workflows                                           | **Recipes tab** [own]: groups Daily routine (Morning Brief, End-of-Day Summary) and Follow-ups (Needs My Reply, No Reply Yet, Promises I Made). **Agents tab** [own]: "AI agents on this computer", each with Active or Connect                                                                                          | agent not detected → Connect                                                                                                                                                 |
| S22 | Agent Activity                                 | sidebar → Agent Activity [own]                                                   | Audit what agents did                                         | rows: agent icon + "Claude read the thread …" / "browsed your unread emails" / "checked your calendar for …" / "viewed your accounts"; linked object chips; per-row eye icon and timestamp; groups Today / This Week; filter "All Activity ▾"; Settings button [own]                                                     | **Failed** rows greyed with a badge [own]; Undone / Cancelled struck through; Undo on hover when reversible; local, kept 30 days                                             |
| S23 | Team collaboration                             | share / assign buttons in S06; Share Draft in S09                                | Discuss and hand off                                          | shared thread with private comments and @mentions; assign with due date (Complete / Reopen); real-time shared draft with a comments panel; public web link                                                                                                                                                               | folders Shared messages, Shared Drafts, Delegated, Assigned to Me                                                                                                            |
| S24 | Settings: shell and Spark Account              | sidebar → Settings; ⌘, [own]                                                     | Configure                                                     | left nav [own]: profile + Upgrade; Accounts, Teams, Spark +AI, AI Agents · General, Appearance, Notifications, Scheduling · Home Screen, Inbox, Calendar, Composer, Templates, Integrations · Accessibility, Swipes, Shortcuts · Support. Account pane: log out, "Pro Trial Ended", synced devices, **Remove your data** | trial expired [own]                                                                                                                                                          |
| S25 | Settings › Inbox                               | S24 → Inbox [own]                                                                | Inbox behaviour                                               | Inbox View picker (Unread Cards ▾); Priority (PLUS badge); Gatekeeper (PLUS badge); Cards settings: Shared Drafts, People, Notifications, Newsletters, Pins, Seen                                                                                                                                                        | paid rows badged [own]                                                                                                                                                       |
| S26 | Settings › AI Agents                           | S24 → AI Agents [own]                                                            | Permission the agent bridge                                   | Enable agent access toggle with a warning to use trusted agents only; agent list (Claude Cowork, Claude Code Active; Codex, Cursor Connect) labelled with the host machine; **Meeting Notes** access toggle; **per-account access dropdown** (e.g. Personal Accounts: Read); Disconnect; docs and settings icons [own]   | —                                                                                                                                                                            |
| S27 | Settings › Integrations                        | S24 → Integrations [own]                                                         | Connect "Save to…" targets                                    | list of services with a description and Connect (Agenda, Asana, Bear, Evernote, HubSpot (PRO badge), MeisterTask, Microsoft Teams, …) [own]                                                                                                                                                                              | paid-only                                                                                                                                                                    |
| S28 | Settings › Swipes                              | S24 → Swipes [own]                                                               | Trackpad gestures                                             | Left Short (Read/Unread), Left Long (Done), Right Short (Pin), Right Long (Delete), each a dropdown [own]                                                                                                                                                                                                                | Mac only; not synced                                                                                                                                                         |
| S29 | Save to… dialog                                | ⌘K → Save to…; ⌥ + letter                                                        | Export mail to a task or note app                             | service picker, per-service fields (project, notebook, tags)                                                                                                                                                                                                                                                             | service not connected → connect                                                                                                                                              |
| S30 | Upgrade paywall                                | any gated feature [own]                                                          | Sell a plan                                                   | Monthly / Yearly toggle (−17%), Free / Plus / Pro columns (Pro marked "Recommended"), feature checklists with ⓘ, Terms and Privacy links [own]                                                                                                                                                                           | shown when clicking Home Screen on Free [own]                                                                                                                                |
| S31 | Shared inbox views                             | sidebar under a shared account                                                   | Team triage                                                   | statuses Unassigned → Assigned → Completed; folders Assigned to me / to others / Completed; aliases                                                                                                                                                                                                                      | Pro; revoke loses comments and assignments                                                                                                                                   |
| S32 | Shared web link                                | ⌘⇧L / link button                                                                | Show a thread outside Spark                                   | who can view, show-addresses toggle, live-updating, remove link                                                                                                                                                                                                                                                          | —                                                                                                                                                                            |

## Flows

```
F01 Connect the first mailbox
    S01 get started -> email/Google -> accept terms -> provider OAuth -> grant scopes -> (+AI opt-in) -> S03
    happy path clicks: ~6
    edge: iCloud app password; IMAP disabled at the provider; the first account becomes the "sync account"
```

```
F02 Triage the inbox to zero
    S03/S04 -> Gatekeeper section: accept/block -> Priority cards -> per row E done / D pin / G set aside / S snooze / I priority
         -> Notifications/Newsletters card "mark all done" (⌘⇧E) -> "No New Mail" card
    happy path clicks: 1 key per mail, 1 click per card
    edge: undo toast lasts only 5 s; no bulk Done on search results; Priority card keeps read mail, other cards move it to Seen
```

```
F03 Screen a new sender
    S06 banner (or S07 section) -> Accept Sender ▾ / Block Sender ▾ (split: sender vs whole domain) -> Blocked folder
    happy path clicks: 1
    edge: plan lapsed (accept only); mail held from a person who is in fact known; a domain block catches colleagues
```

```
F04 Recategorize a sender
    S06 sender name -> S08 popover -> category -> future mail follows
    happy path clicks: 3   (alt: ⌘K "change category")
```

```
F05 Make a sender Priority
    S08 -> Mark as Priority   (or I on a thread for the thread only)
    happy path clicks: 2
```

```
F06 Write with AI
    S09 -> "Generate a Draft" chip -> prompt -> refine tone/length -> proofread -> send
    happy path clicks: 4
    edge: quota used up; history kept per draft only; Quick Replies in the People card
```

```
F07 Summarize or translate a thread
    S06 -> +ai -> Short / Detailed / Action points | Translate -> optional "always for this sender"
    happy path clicks: 2
```

```
F08 Send later
    S09 -> send-later icon -> preset or typed time (<= 6 months) -> S13 Outbox -> change time / discard
    happy path clicks: 3
    edge: stored on Spark's servers so it sends while the app is closed
```

```
F09 Follow-up reminder ("tell me if no reply")
    S09 -> reminder 🔔 -> time (<= 2 months) -> send -> no reply by then -> mail returns to Inbox -> S13 Reminders
    happy path clicks: 3
    edge: the reminder is cancelled by any reply; it is local to Spark, the provider doesn't see it
```

```
F10 Snooze and set aside
    S06 -> S -> preset/custom -> S13 Snoozed   |   G -> S12 bubble -> move back
    happy path clicks: 2 / 1
    edge: snooze ends early on a new reply
```

```
F11 Find mail and save the search
    ⌘F -> "from:alice has:pdf last month" -> account arrows -> "Create Smart Folder" -> name
    happy path clicks: 3 + typing
```

```
F12 Ask the AI Assistant
    "Ask me anything" -> question -> answer with sources -> follow-up action (e.g. archive all of these) -> past chats
    happy path clicks: 2 + typing
    edge: index not built; hardware check fails; history window by plan
```

```
F13 Schedule a meeting with someone
    S16 -> Meet with -> add participants -> pick a suggested free slot (weekdays 08-20) -> S17 details -> invite
    happy path clicks: ~4
```

```
F14 Capture meeting notes without a bot
    S19 pop-up 1 min before -> transcribe -> stop -> S18 note (summary, action items) -> share link / email notes to attendees
    happy path clicks: 2
    edge: permissions missing; call app unsupported; under 31 s discarded; plan cap
```

```
F15 Let an AI agent work on mail
    S24 -> S26 Enable agent access -> per-account level (Off/Read/Triage/Send) -> agent Connect
        -> agent works -> S22 Agent Activity -> Undo
    happy path clicks: ~4
    edge: agent call fails (logged as Failed); level too low (write tools hidden); blocked senders excluded from agent context
```

```
F16 Run a recipe
    S02 AI Agents -> S21 Recipes -> e.g. "Needs My Reply" / "No Reply Yet" / "Promises I Made" -> agent runs -> results
    happy path clicks: 2
```

```
F17 Share a thread and hand it off
    S06 share -> teammates -> comment with @mention   |   assign -> due date -> teammate -> Complete/Reopen
    happy path clicks: 3-4
    edge: team data lives on Spark's servers
```

```
F18 Save a mail to another tool
    ⌘K -> Save to… -> service -> fields -> confirm   (or ⌥ + letter)
    happy path clicks: 3
```

## Components

| component              | variants                                                                                                           | states                                                                              | used on        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | -------------- |
| Sidebar nav item       | system, account (avatar + count), starred folder, collapsible group                                                | default, active (blue pill [own]), badge count, dot badge (Outbox [own])            | S02            |
| Inbox view switcher    | Unread Cards / Focused List / Simple List                                                                          | —                                                                                   | S03–S05, S25   |
| Category card          | People, Notifications, Newsletters, Priority, Pins, Seen, Gatekeeper, Shared Drafts                                | collapsed with "Show all (n)", unified / grouped / per-account, empty "No New Mail" | S03            |
| Mail row               | default, unread (blue dot), grouped (count chip), priority (orange highlight), done (grey), auto-draft (Draft tag) | hover actions (done, pin, priority, set aside, …)                                   | S03–S05, S11   |
| Account colour bar     | one colour per account                                                                                             | —                                                                                   | rows [own]     |
| Thread toolbar         | icon buttons + "+ai" text button + agent hand-off split button                                                     | toggled (pin, priority), disabled                                                   | S06            |
| New-sender banner      | Accept split button (sender / domain), Block split button (danger)                                                 | —                                                                                   | S06, S07       |
| Sender popover         | —                                                                                                                  | category radio, priority / mute / primary-list toggles                              | S08            |
| Composer               | inline, pop-out window, shared                                                                                     | empty, filled, scheduled, undo countdown                                            | S09, S20, S23  |
| AI prompt chips        | Generate a Draft / Invite to a meeting / Make an intro                                                             | —                                                                                   | S09            |
| Command palette        | —                                                                                                                  | filtered, no results                                                                | S10            |
| Date/time quick picker | snooze, send later, reminder presets + typed                                                                       | —                                                                                   | S10, S13       |
| Undo toast             | one per action                                                                                                     | 5 s countdown                                                                       | global         |
| Set-aside bubble       | avatar stack + count                                                                                               | hidden when empty [?]                                                               | S03, S12       |
| Floating AI pill       | "Ask me anything"                                                                                                  | —                                                                                   | S02, S16 [own] |
| Plan badge             | PLUS, PRO                                                                                                          | —                                                                                   | S25, S27 [own] |
| Paywall modal          | monthly / yearly                                                                                                   | —                                                                                   | S30            |
| Activity log row       | read, triage, send                                                                                                 | ok, failed (badge), undone, cancelled                                               | S22            |
| Access-level dropdown  | Off / Read / Triage / Send                                                                                         | —                                                                                   | S26            |
| Integration row        | with Connect / Disconnect                                                                                          | paid lock                                                                           | S27            |
| Swipe mapping row      | 4 gestures × action dropdown                                                                                       | —                                                                                   | S28            |
| Calendar grid          | day, week                                                                                                          | now-marker, all-day row                                                             | S16            |
| Mini month             | —                                                                                                                  | today highlighted                                                                   | S16            |
| Participant picker     | "Meet with"                                                                                                        | suggested slots                                                                     | S16            |
| Update banner          | "A new update is available" + Restart and Update / Later                                                           | —                                                                                   | S02 [own]      |

## Inferred data model

```
Account        id, provider (gmail|icloud|exchange|m365|outlook|yahoo|imap|proton), address, display_name, title, colour,
               is_sync_account, is_shared, owner_id, notification_mode (all|smart|priority|none),
               hidden_from_unified, default_signature_id, agent_access (off|read|triage|send), auto_drafts_enabled
               evidence: S01, S24, S26, help "account name/title/colour", MCP `accounts`, `action` access notes
               confidence: high

Alias          id, account_id, address              evidence: MCP accounts, help shared-inbox aliases   confidence: high

Folder         id ("account:Name"), account_id, kind (system|custom|label|smart), name, parent_id, starred, sort_order
               system kinds: inbox, drafts, sent, archive, spam, trash, outbox, snoozed, reminders, blocked,
               shared_messages, shared_drafts, delegated, assigned_to_me, completed, recently_seen, meeting_notes
               evidence: S02 [own], MCP `folders` ("account:Folder", "Team:Sent"), help sidebar
               confidence: high

SmartFolder    id, name, colour, query, account_scope   evidence: S11, help   confidence: medium

Thread         id, subject, category, is_pinned, is_priority, is_muted, set_aside, done, snoozed_until,
               reminder_at, assignee_id, assign_due_at, assign_status (unassigned|assigned|completed),
               shared_team_id, share_new_emails, shared_link_id
               evidence: MCP `action` verbs (pin, mute, snooze, changeReminder, setAside, markAsDone,
               markThreadAsPriority, assign, delegationComplete/Reopen, shareInTeam), S06 toolbar [own]
               confidence: high (some flags may live per message, not per thread [?])

Message        id, thread_id, account_id, folder_ids/labels, from, to, cc, bcc, date, subject, body_text,
               body_html, seen, starred, category, deep_link_token, read_receipts[]
               evidence: MCP `emails` (ID, From, Date, Subject, Flags), `thread`, deep links; help read statuses
               confidence: high

Attachment     id (pk), message_id, filename, mime, size, local_path (downloaded lazily)
               evidence: MCP `thread`/`attachment` (pk, auto-download)   confidence: high

Draft          message fields + is_auto_draft, auto_delete_at, scheduled_send_at, follow_up_at,
               template_id, signature_id, shared (collaborators[], allow_send), ai_history[]
               evidence: MCP `draft` (share, allow_send, unshare, scheduled refuse-delete), S09 [own], help
               confidence: high

Contact        id, name, addresses[], avatar_path, category_default (personal|notification|newsletter),
               is_priority, is_primary, notifications_muted, gatekeeper (accepted|blocked|pending),
               grouped (off|sender|sender_show_in_inbox), auto_summary, write_frequency_rank
               evidence: MCP `contact` (category, is_priority, notifications, blocked/accepted, grouped,
               auto_summary, avatar_path), `contacts` ("top" by write frequency), `contact-action`; S08
               confidence: high

DomainRule     domain, gatekeeper (accepted|blocked)     evidence: contact-action acceptDomain/blockDomain   confidence: high

Template       id, scope (personal|team), team_id, name, subject, to/cc/bcc, body, attachments,
               placeholders[] (auto|manual), updated_at
               evidence: MCP `templates`/`template`, help   confidence: high

Signature      id, account_id, content (rich|html)       evidence: MCP draft "signatures" mode, help   confidence: high

Team           id, name, owner_id, billing_status         evidence: MCP `team`, help teams   confidence: high
TeamMember     team_id, user_id, role (owner|admin|member), active
SharedInbox    account_id, team_id, members[]
Comment        id, thread_id | draft_id, author_id, body, mentions[], attachments[], edited_at
               evidence: MCP `comment` (auto-shares the thread, edit)   confidence: high

Calendar       id, account_id, name, access_level, is_default     evidence: MCP accounts/events   confidence: high
CalendarEvent  id, calendar_id, title, start, end, all_day, location, description, alerts[] (offsets),
               attendees[] (email, rsvp), conference (meet|zoom|teams), recurrence
               evidence: MCP `event`/`events`, S17 help   confidence: high

MeetingNote    message_id (meetings are stored as messages), event_id?, subject, date, summary,
               action_items, transcript, user_notes, share_link
               evidence: MCP `meeting(s)` (meeting_id = "Meeting message ID")   confidence: high

AIChat         id, messages[], sources[], feedback         evidence: S15 help   confidence: medium
AgentActivity  id, agent, description, object_refs[], access_level, status (ok|failed|undone|cancelled),
               undoable, created_at (kept 30 days, local)
               evidence: S22 [own], help   confidence: high

Integration    service, connected, config       evidence: S27 [own]   confidence: medium
Preferences    swipe map, shortcut set, scheduling presets, focus times, AI tone/length (per device)
               evidence: S24–S28 [own], help   confidence: medium
```

Relationships: Account 1-n Folder, Account 1-n Alias, Account 1-n Calendar; Thread 1-n Message, Message n-m Folder (labels); Message 1-n Attachment; Contact n-m Address, Contact 1-n Message (by address); Team 1-n TeamMember, Team 1-n SharedInbox(Account); Thread 0-1 Assignment, Thread 1-n Comment; Calendar 1-n CalendarEvent; MeetingNote 1-1 Message, 0-1 CalendarEvent.

## PersonalFLOW mapping (what to borrow)

PersonalFLOW reads mail **headers only** by privacy design (Gmail and Outlook plugins). It never sends mail, has no inbox UI, and turns mail into `interaction` relations on a deduplicated graph. So Spark is not something to clone; it suggests three kinds of borrowing:

1. **Patterns that fit as is**
   - **Sender triage as a contact property.** Category, priority and Gatekeeper accepted/blocked are per-contact flags in Spark (S08, MCP `contact`). In PersonalFLOW they are the "is this a person or noise?" call that `SenderClassificationService` already makes. Exposing it as a user-overridable contact disposition, with domain-level rules, matches ADR-0044 (user dispositions as immutable observations).
   - **Follow-up reminder on "no reply".** F09 and the "No Reply Yet" / "Promises I Made" recipes (S21) are relationship features underneath. PersonalFLOW already has interaction recency per contact. "Waiting on reply from X since D" is a graph query plus a task-reminder (ADR-0050 task reminders).
   - **Agent Activity log with undo (S22) and per-scope access levels (S26).** PersonalFLOW already audits every MCP call (`src/mcp/audit.ts`, scope only, no PII) and has a consent gate. What's missing is the **user-facing log view**, with agent, action, object chips, a failed state, filter and 30-day retention, plus reversible actions.
   - **Recipes.** Named, ready-made agent prompts in the app, such as Morning Brief or Needs My Reply. That is a cheap way to make the MCP surface useful; a PersonalFLOW version could offer "Who should I reconnect with?", "Prep for my next meeting" or "Intros I promised".
   - **Meet with.** Contact-centric scheduling (S16) maps onto PersonalFLOW's calendar plugin plus a contact page action.
   - **"Since you were away" Home Screen.** Counts by category plus focus times. PersonalFLOW's Dashboard could show "people who wrote since you last opened".

2. **Patterns that need a privacy decision**
   - **Meeting notes without a bot** (local capture + transcript + action items) is the strongest relationship feature here, and it fits local-first if transcription runs on device. It needs an ADR: audio capture permissions, where the text lives, and what goes into the graph (participants, action items as tasks).
   - **AI summaries of a thread on the contact page** need message bodies, which PersonalFLOW deliberately doesn't store. An opt-in "fetch the body on demand, never persist it" design would be needed.

3. **Out of scope for PersonalFLOW:** the email client itself (compose, send, Outbox, signatures, templates, swipes, inbox views), teams and shared inboxes (ADR-0046: single-user by construction), push relay, read receipts (tracking pixels conflict with privacy positioning), paywall and quota.

**Integration option, not a clone:** Spark exposes a local MCP server that has contacts, categories, priority, meetings and transcripts. PersonalFLOW could _consume_ it as an optional local source (like the Apple Contacts plugin), getting meeting transcripts and Spark's sender verdicts without reading mail bodies itself. This needs a terms check on automated access (the ToS treats agents' actions as the user's own) and a consent gate.

## Feature matrix

See `features.csv`, which has 56 rows.

- **By priority:** 8 must, 16 should, 32 could. 17 of the could rows are marked `skip` in the `clone` column.
- **The `clone` column** holds **PersonalFLOW's status today**, as in the Attio matrix: 1 yes, 16 partial, 22 no, 17 skip.

## Out of scope (cannot or should not be cloned)

- **Readdle's push relay and server-side features**: push, Send Later while closed, shared links, team sync. That is infrastructure Readdle runs, and against PersonalFLOW's no-vendor-server stance anyway.
- **Hosted AI quota and model routing** (Azure OpenAI / OpenAI / Anthropic / Vertex): a business arrangement. PersonalFLOW uses local or user-keyed providers.
- **Partner integrations** (23 "Save to…" targets and HubSpot): partner deals and API keys per service.
- **Spark's artwork, copy, icons and trademarks**: barred by the ToS "Spark Content" clause. Also, the screenshots in `screens/` are never shipped.
- **Multi-user team features**: shared inboxes, assignment, comments, roles. Out of scope by ADR-0046.
- **The full email client**: compose, send, signatures, templates, read receipts. PersonalFLOW never sends mail today, and the Attio matrix already rated this "could".
- **Anything requiring inspection of Spark's binary, local database or IPC**: barred by the ToS and by the replica rules.

## Size

As a straight clone: 32 screens, 18 flows, 20 entities. Hard parts: multi-provider IMAP/Gmail/Graph sync with offline cache, push, threading, full-text plus semantic search, a rich-text composer, local meeting capture and transcription, real-time team sync. **Size: XL, so rescope.** Nobody should clone an email client for this.

As a PersonalFLOW borrowing slice (sender disposition + no-reply follow-ups + agent activity view + recipes): **M** (a few weeks), mostly UI over data that already exists. Local meeting notes on their own would be another **L**.
