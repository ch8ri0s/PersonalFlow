---
title: PersonalFLOW Contact-Focused Release
status: final
created: 2026-11-25
updated: 2026-11-26
parent_prd: _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
amends:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/prd.md
---

# PRD: PersonalFLOW Contact-Focused Release

## 0. Document Purpose

This PRD narrows the scope of the next release. It layers on the Product PRD (2026-01-28, `FR1`–`FR80`) and the Assistant Front-End PRD (2026-09-08, `FR-1`–`FR-36`). Where it conflicts with either, this document wins for this release. Section 8 lists the overrides by group.

Requirements here are numbered `FR-L1`–`FR-L30`. IDs are stable and were assigned in the order decisions were taken, so they do not always follow section order. Gaps in the question and assumption numbers are items closed during drafting; `.memlog.md` records each.

The release hides features; it does not remove them. Anything hidden can return later without being rebuilt.

Technical findings, code locations and research sources are in `addendum.md` in this folder.

## 1. Vision

PersonalFLOW is a private contact graph that lives on your machine. You fill it from the contacts you already have, explore it as a graph, and ask questions about it, inside the app with a local model or from the AI assistant you already use. The app holds the data; everything else reads it through the app.

This release puts its effort into four things:

1. **Contacts**: get them in, keep them clean, find any of them instantly.
2. **Graph view**: see how people and organisations connect.
3. **MCP server**: an assistant already on the machine queries and updates the graph, with PersonalFLOW as the source of truth.
4. **Local AI queries**: ask in plain language, answered on the machine.

No account sign-in is needed to get value. Email is not part of the product story for this release.

**Why narrow now.** The product owner wants a lighter release that is about contacts first. The Assistant Front-End PRD had already decided to retire Gmail, for reasons that still hold (its §8.3: Google's restricted-scope verification and the 100-user cap). That PRD kept Gmail until agent-reported interactions could replace its signals. This PRD accepts losing those signals for a while in exchange for a release that needs no cloud sign-in and has one clear story.

## 2. Target User

### 2.1 Jobs To Be Done

- When I install a contact manager, I want my existing contacts in it within minutes, without connecting an email account.
- When I look for someone, I want to find them by name, phone number or email at once, whether or not any AI is set up.
- When I think about my network, I want to see who connects to whom.
- When I am already working in an AI assistant, I want it to answer from my real contacts, not from what I paste in.
- When I ask a question about my contacts, I want the answer computed on my machine.

### 2.2 Non-Users (this release)

- People whose contacts live only in Gmail or Outlook and who expect a live sync from those accounts.
- People who want the app to learn who they talk to from their mailbox or calendar.
- People who use ChatGPT only on the web or on mobile, or another assistant that cannot reach a server on the user's machine.

### 2.3 Key User Journeys

`[ASSUMPTION: A-7]` These journeys are inferred from the scope decisions. The product owner has not narrated them.

**UJ-L1: First run on a Mac.** A new user opens the app and sees three choices: sync Apple Contacts, import a file, or create a contact. They choose Apple Contacts and grant access. The completion step shows how many contacts arrived and offers to open the graph, connect an assistant, or set up local AI. They open the graph and see their own people.

**UJ-L2: First run on Windows.** A new user sees two choices: import a file or create a contact. A short hint explains how to export contacts from Outlook, Google or iCloud. They import the file and reach the same completion step.

**UJ-L3: Asking from an assistant.** A user who already has Claude Desktop enables agent access in PersonalFLOW, connects Claude Desktop, and asks "who do I know at Acme?". The assistant answers from the graph. When the assistant proposes a new contact, it appears in the Suggestions view for the user to accept.

## 3. Glossary

- **Pillar**: one of the four capabilities this release puts its effort into (section 1).
- **Hidden**: not reachable from any user-facing surface and not running in the background, with the code still in the product.
- **Hidden source**: Gmail, the LinkedIn extension, calendar integration, and Outlook / Microsoft 365 sync.
- **Source of truth**: the PersonalFLOW graph on the user's machine. Called "Server of Record" in the Assistant Front-End PRD.
- **Assistant**: an AI chat application on the user's machine that can use a local MCP server. Called "Assistant Host" in the Assistant Front-End PRD.
- **Suggestions view**: the queue where the user reviews what an assistant proposed before it enters the graph. Called "Suggestions Inbox" in the Assistant Front-End PRD.
- **Local AI**: text generation by a model running on the user's machine through Ollama.
- **Built-in semantic search**: similarity search and similarity-based duplicate detection, which run on a small model the app fetches itself (`addendum.md` §F) and need no Ollama.
- **Deterministic search**: lookup by name, phone or email that uses no model.

## 4. Features

### 4.1 Contact-First Onboarding

Onboarding gets contacts in from sources that need no account sign-in.

#### FR-L1: Onboarding options by platform

On first run the app offers exactly these ways to start:

- On macOS: sync Apple Contacts, import a file (CSV or vCard), create a contact.
- On Windows: import a file (CSV or vCard), create a contact.

No other source is offered. The user can skip `[ASSUMPTION: A-8]`. Skipping opens the contacts page, whose empty state offers the same choices.

#### FR-L2: Apple Contacts from onboarding

Choosing Apple Contacts on macOS asks for consent and system permission, runs the first sync, and shows how many contacts arrived. If permission is refused, the user returns to the choices with an explanation and can pick another. Ongoing sync behaves as it does today; this PRD changes only where the user starts it.

#### FR-L3: File import from onboarding

Choosing file import accepts one CSV file, or one or more vCard files, runs the import including duplicate handling (and column mapping for CSV), and returns to the completion step when done.

#### FR-L26: vCard import

The user can import vCard (`.vcf`) files from onboarding and from the contacts page.

- One file may hold one or many contacts, and the user can select many files at once.
- vCard versions 2.1, 3.0 and 4.0 are accepted.
- Names, phone numbers, email addresses, organisation, job title, postal addresses and notes are carried over. Photos and groups are not imported in this release `[ASSUMPTION: A-10]`.
- The import reports how many contacts were added, merged or skipped. An entry the app cannot represent is reported by name, not silently dropped.

#### FR-L4: Create a contact from onboarding

Choosing to create a contact opens the existing manual path (Product PRD `FR1`, `FR74`).

#### FR-L5: No contact sync on Windows

Windows has no contact sync in this release; Windows users bring contacts in by file. The onboarding and import screens on Windows explain how to export contacts from Outlook, Outlook.com, Google or iCloud as CSV or vCard. The reason is in `addendum.md` §B.

#### FR-L6: Completion step matches the scope

The completion step mentions no hidden source. It shows what was imported and offers three next steps: open the graph, connect an assistant (FR-L22), set up local AI (FR-L18).

### 4.2 Hidden Sources

#### FR-L7: Gmail is hidden for everyone

Gmail has no entry point anywhere in the app: not in onboarding, settings, the Suggestions view, the activity center, or any prompt or empty state. It does not run in the background. There is no setting to turn it back on in this release. This applies to existing installs as well as new ones.

#### FR-L8: Other hidden sources

Each of these is hidden on the terms FR-L7 sets for Gmail:

- the LinkedIn extension path, including its onboarding step and the LinkedIn profile tab;
- calendar integration, for every provider `[ASSUMPTION: A-11]`;
- Outlook / Microsoft 365 contact sync.

#### FR-L29: The Suggestions view stays, for assistant proposals

The Suggestions view remains visible. It shows what assistants proposed and anything else that does not come from a hidden source. It no longer starts a mailbox scan, and it never offers to connect a hidden source. When it is empty it says that proposals from a connected assistant will appear there.

#### FR-L9: Nothing visible depends on something hidden

No visible screen, command or background job calls a hidden capability. A user never sees an error, a spinner that does not end, or an offer that leads to a hidden feature.

This is a release gate. It is checked by walking an inventory of entry points, refreshed at release time, on a fresh install and on an upgraded install that had each hidden source connected. `addendum.md` §A is the starting inventory.

#### FR-L10: Existing data is kept

Contacts, relations, notes and interaction history that came from a hidden source stay in the graph and stay editable. Hiding a source deletes none of it.

#### FR-L28: Upgrade from an install that used a hidden feature

On the first launch after upgrading, the app handles each prior state as follows and tells the user once, in plain words, what changed.

| Prior state                          | What the app does                                                                    | What the user is told                                                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Gmail, calendar or Outlook connected | Stops syncing. Revokes the access it was granted and deletes the stored credentials. | The source is paused in this release, its access has been removed, the imported data is kept, and returning later will mean reconnecting. |
| LinkedIn extension paired            | Stops accepting captures from the extension.                                         | The LinkedIn path is paused in this release; captured data is kept.                                                                       |
| AI mode set to the bundled model     | Switches to local AI through Ollama (FR-L17).                                        | Chat, extraction and plain-language questions now need Ollama, with a link to setup (FR-L18).                                             |
| Onboarding already completed         | Nothing changes silently.                                                            | Where to connect an assistant and set up local AI.                                                                                        |

If revoking access fails because the machine is offline, the stored credentials are still deleted and the user is told how to revoke access from the provider's side.

#### FR-L11: Honest signals

"Last contacted" and what depends on it (engagement suggestions, the recency part of gap analysis) are shown wherever an interaction was recorded, by the user or by an assistant. Where the only interactions came from a hidden source, or none exists, they show as empty; hidden-source interactions stay in the contact's history with their date.

### 4.3 Contacts and Deterministic Search

This PRD adds the requirements below. Contact management, duplicate detection and merge, and CSV export otherwise follow the Product PRD.

FR-L12 to FR-L15 apply to the command palette and the contacts page search. Results appear within the Product PRD's search bound (under one second) on a graph of 10,000 contacts.

#### FR-L12: Find by name without a model

Typing a name returns the matching contacts, with no model installed or running.

#### FR-L13: Find by phone number

Typing a phone number returns every contact that has it, regardless of formatting: spaces, dashes, brackets, a leading `+` or `00`. A number typed without a country code matches a stored number with one, and the reverse. A partial number of four or more digits matches the numbers that contain it `[ASSUMPTION: A-12]`. No model is involved.

#### FR-L14: Find by email

Typing a full or partial email address returns the matching contacts. No model is involved.

#### FR-L15: Plain lookups never wait on AI

A lookup that deterministic search can answer shows its results first. A plain-language interpretation, when local AI is available, is added beside those results and never replaces or delays them. With no model available the user sees results, not an AI error.

### 4.4 Graph View

This PRD adds one requirement. The graph view otherwise follows the Product PRD (`FR20`–`FR23`, `FR54`, `FR62`) and the work already shipped.

#### FR-L16: The graph stands alone

With no hidden source connected and no model installed:

- the graph renders the imported contacts and their relations;
- no control on the graph leads to a hidden feature;
- with no contacts, the graph shows an empty state that offers the FR-L1 choices;
- contacts that have no relations yet are shown, not left out.

### 4.5 Local AI Queries

#### FR-L17: Ollama is the default

Local AI uses Ollama by default for every feature that generates text: plain-language queries, in-app chat and extraction. A fresh install is set to Ollama without the user choosing.

#### FR-L18: Guided local AI setup

The app does not install or bundle Ollama. It guides the user and recognises each of these states. Every AI entry point shows the matching state instead of an error.

| State                                   | What the user sees                                                      |
| --------------------------------------- | ----------------------------------------------------------------------- |
| Operating system too old for Ollama     | Local AI is not available on this system, and why. No install guidance. |
| Ollama not installed                    | Where to get Ollama.                                                    |
| Ollama installed but not running        | How to start it.                                                        |
| Running, recommended model missing      | Which model the app recommends and how to get it `[ASSUMPTION: A-13]`.  |
| Running, another suitable model present | An offer to use that model, with the recommended one named.             |
| Ready                                   | The feature itself.                                                     |

The app rechecks the state while a setup screen is open and when the user asks it to. Setup is optional; everything outside local AI works without it.

The recommended model and the minimum hardware are not yet chosen (Q9).

#### FR-L19: Plain-language queries over the graph

With local AI set up, the user asks a question in plain language about contacts and their connections and gets an answer drawn from the graph, computed on the machine. A question that amounts to a lookup by name, phone or email returns the same contacts as deterministic search. The acceptance bar is a pass rate on a fixed evaluation set, set when the model is chosen (Q9, SM-L4).

#### FR-L20: In-app chat stays

The in-app AI chat remains visible and runs on local AI. Without local AI it shows the setup state (FR-L18).

#### FR-L27: Extraction stays visible

Extracting contacts and facts from pasted or chat text remains visible whether or not local AI is set up. Without local AI, using it shows the setup state (FR-L18) and loses nothing the user typed or pasted.

#### FR-L21: No bundled generation model, no cloud AI

The app no longer downloads or runs a bundled text-generation model, and offers no cloud AI provider. The bundled-generation path is made unreachable, not removed. A generation model already downloaded by an existing install is deleted on upgrade `[ASSUMPTION: A-14]`.

Built-in semantic search keeps working without Ollama. Until its model is present on the machine, semantic search says it is not ready, and deterministic search is unaffected.

### 4.6 MCP Server

The Assistant Front-End PRD remains the requirements source for agent writes, consent and redaction. This PRD adds the requirements below.

#### FR-L22: PersonalFLOW is the source of truth

The app's graph is the single authoritative copy of the user's contact data. PersonalFLOW offers assistants no bulk export, keeps no hosted copy, and allows no second writer: an assistant reads and changes contacts only through the MCP server. Connecting an assistant is offered as an optional step after import and from settings `[ASSUMPTION: A-4]`.

#### FR-L23: The assistant surface works within the scope

Every MCP tool works with only imported contacts. Lookups by name, phone and email are available to assistants and return the same contacts as deterministic search. No tool, tool description, result or bundled skill text points the assistant to a PersonalFLOW hidden source; for example, gap analysis does not report a missing LinkedIn profile. An assistant may still use its own tools, such as its own mail access, to propose contacts or record interactions.

#### FR-L24: Honest list of supported assistants

The connect step shows this list and what each needs.

| Assistant                                                                   | macOS         | Windows      | Status in this release                                              |
| --------------------------------------------------------------------------- | ------------- | ------------ | ------------------------------------------------------------------- |
| Claude Desktop                                                              | Yes           | Yes          | Supported                                                           |
| ChatGPT desktop app                                                         | Goal (FR-L25) | Not verified | Supported if verification passes; otherwise listed as not supported |
| Other assistants that run local MCP servers (for example Cursor, LM Studio) | —             | —            | Expected to work with the copyable setup; not verified              |
| ChatGPT on the web or mobile                                                | —             | —            | Not supported                                                       |

#### FR-L25: ChatGPT desktop as a supported assistant (goal)

A user of the ChatGPT desktop app on macOS can connect it to their PersonalFLOW graph and ask questions about their contacts, as in UJ-L3.

- The connect step is guided from inside PersonalFLOW and does not ask the user to edit configuration by hand.
- Before PersonalFLOW changes the ChatGPT app's configuration, the user confirms. They are told that the same configuration is used by Codex, which gains the same access. The two count as one assistant for consent `[ASSUMPTION: A-15]`.
- The connection runs on the user's machine; nothing is exposed to the network beyond what the user sends to ChatGPT itself.

This is a goal, not a release gate `[ASSUMPTION: A-3]`. If verification (Q3) fails, the release ships with ChatGPT listed as not supported under FR-L24.

#### FR-L30: Clear answer when the app cannot serve

When an assistant asks for contact data and PersonalFLOW cannot serve it (agent access off, the assistant not granted, or the app in a state where the server does not answer), the assistant receives a message it can relay that says what the user needs to do. Whether the server answers while the app is closed is an architecture decision (Q10).

## 5. Non-Goals (Explicit)

- No Gmail, LinkedIn, calendar or Outlook integration is visible in this release.
- No contact sync on Windows.
- No learning from the user's mailbox or calendar by PersonalFLOW itself.
- No bundled text-generation model and no cloud AI.
- No removal of hidden code. Epic 85's code-removal story is not part of this release.
- No remote or hosted MCP endpoint, and no hosted copy of the user's contact data. ChatGPT on the web and on mobile is therefore not supported.
- No external local-agent profile (Epic 84); local AI in this release is in-app.

## 6. Scope

### 6.1 In Scope

- Onboarding rework (FR-L1 to FR-L6) and vCard import (FR-L26).
- Hiding the hidden sources, keeping the Suggestions view for assistant proposals, and the upgrade path (FR-L7 to FR-L11, FR-L28, FR-L29).
- Phone search reachable from the UI, and lookups independent of AI (FR-L12 to FR-L15).
- The graph standing alone (FR-L16).
- Ollama as default, guided setup, bundled generation model dropped (FR-L17 to FR-L21, FR-L27).
- Assistant connection aligned with the scope, including ChatGPT desktop (FR-L22 to FR-L25, FR-L30).
- User-facing copy: no offer to connect a mailbox or calendar anywhere in the app, apart from the FR-L28 upgrade notice and the FR-L5 export hints.

### 6.2 Out of Scope for This Release

| Item                                                             | Earlier commitment                           | Treatment                                                                                                                                                   |
| ---------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gmail integration                                                | Product PRD MVP; Epics 5, 34                 | Hidden, code kept                                                                                                                                           |
| Gmail code removal and scan-state export                         | FR-23, Epic 85                               | Deferred; no export is needed while data and code are kept                                                                                                  |
| Remaining agent write tools and the Review Console               | FR-4 to FR-7, FR-28, FR-30; Epics 77, 78, 83 | No longer a precondition for hiding Gmail; stay on the Assistant Front-End roadmap. `propose-contact` and `record-interaction` are already shipped and stay |
| LinkedIn extension and profile tab                               | `FR59`, `FR80`; Epics 35, 44, 50, 57, 59     | Hidden                                                                                                                                                      |
| Calendar integration                                             | `FR51`, FR-24                                | Hidden                                                                                                                                                      |
| Outlook / Microsoft 365 sync                                     | `FR79`, Epic 54                              | Hidden; 54-4 write-back paused                                                                                                                              |
| Email tag linking, email content extraction                      | Epics 46, 18                                 | Paused                                                                                                                                                      |
| Zero-Cloud Profile (external local agent)                        | FR-31 to FR-33, Epic 84                      | Deferred; in-app local AI covers the fully local case. Its evaluation approach (Story 84.3) is reused for SM-L4                                             |
| Evidence Ledger, introductions, licensing, macOS Share Extension | Epics 74–76, 19–22, 24, 66–67                | Unbuilt and not planned for this release `[ASSUMPTION: A-9]`                                                                                                |

## 7. Success Metrics

`[ASSUMPTION: A-6]` These measures are proposals. Bounds marked "to set" are not yet agreed.

### 7.1 Release gates (checked in test sessions before release)

- **SM-L1 Time to first graph.** From first launch to a graph of the user's own contacts, without signing in to any account, on a 500-contact address book. Bound: to set.
- **SM-L3 Lookup without AI.** On an install with no model, name, phone and email lookups pass the FR-L12 to FR-L14 checks. Pass or fail.
- **SM-L4 Local query success.** Pass rate of plain-language queries on the recommended model against a fixed evaluation set built the way Epic 84 Story 84.3 planned. Threshold and set size: to set with Q9.
- **SM-L6 Nothing hidden leaks.** The FR-L9 walkthrough passes on a fresh and an upgraded install. Pass or fail.

### 7.2 After release (baseline only, no target yet)

Measured on installs that opted in to telemetry, or reported by alpha testers (Q8).

- **SM-L2 Onboarding completion.** Share of first runs that finish with at least one imported or created contact.
- **SM-L5 Assistant connection.** Share of users who enable agent access and complete one successful assistant query.

**Counter-metrics**

- **CM-L1 AI setup drop-off.** Share of users who start local AI setup and do not reach "Ready". Ollama as default must not make AI unreachable for most users.
- **CM-L2 Stalled graphs.** Share of installs whose contact count does not change in the four weeks after the first import. With the sources hidden, new contacts come only from Apple Contacts sync, file import, manual entry and assistant proposals.
- **CM-L3 Windows drop-off.** Onboarding completion on Windows against macOS. File import only must not lose Windows users at the first step.

## 8. Overrides of Earlier Documents

One row per group. "AFE" is the Assistant Front-End PRD.

| Document        | Item                                                                                                  | Change for this release                                                                                                                            |
| --------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product PRD     | MVP scope lists Gmail; Journey 1 (Léa) starts from Gmail; `FR73` onboarding                           | Gmail is not in the release; first run is UJ-L1 / UJ-L2 and FR-L1                                                                                  |
| Product PRD     | `FR24`–`FR28`, `FR29` (email metadata), `FR10`, `FR56`, the Gmail NFRs                                | Not exercised; capability hidden                                                                                                                   |
| Product PRD     | `FR27` revoke Gmail access, `FR37` per-integration consent                                            | Met for hidden sources by the upgrade path (FR-L28); no ongoing control while hidden                                                               |
| Product PRD     | `FR51` calendar, `FR59` and `FR80` LinkedIn, `FR79` Outlook                                           | Hidden (FR-L8)                                                                                                                                     |
| Product PRD     | `FR8`, `FR19`, `FR52`, `FR53`, `FR61` (interaction dates, relationship strength, timeline, staleness) | Shown only where interactions were recorded by the user or an assistant (FR-L11)                                                                   |
| Product PRD     | `FR32` all AI features on bundled models; `FR33` provider fallback; Epic 51.2 bundled model as floor  | Replaced by FR-L17 and FR-L21: generation needs Ollama, no fallback to a bundled model; only built-in semantic search stays independent of Ollama  |
| Product PRD     | Platform support: macOS and Windows                                                                   | Kept; Windows gets file import only (FR-L5)                                                                                                        |
| AFE PRD         | FR-20 "Connect your AI assistant" replaces the Gmail onboarding step                                  | Kept as an optional next step (FR-L6, FR-L22)                                                                                                      |
| AFE PRD         | FR-33 and its non-goal: LinkedIn, Apple Contacts and CSV paths unchanged                              | LinkedIn hidden; Apple Contacts and CSV move into onboarding                                                                                       |
| AFE PRD         | FR-23 Gmail behind a "Gmail (legacy)" flag for one release, then removed, with a scan-state export    | Replaced by FR-L7: hidden for everyone, no flag, code kept, no export                                                                              |
| AFE PRD         | FR-36 Gmail not disabled before FR-1, FR-4 to FR-7 and FR-10 ship                                     | Overridden: Gmail is hidden now                                                                                                                    |
| AFE PRD         | FR-24 Google Calendar continues after Gmail removal                                                   | Overridden: calendar hidden (FR-L8)                                                                                                                |
| AFE PRD         | FR-25 dismissed blocklist applies to agent proposals                                                  | Unchanged; the Suggestions view stays (FR-L29)                                                                                                     |
| AFE PRD         | FR-17 Skill Pack                                                                                      | Skills that rely on a PersonalFLOW hidden source are adjusted or withheld (FR-L23); skills that use the assistant's own mail access are unaffected |
| AFE PRD         | FR-19 and §6.2: ChatGPT desktop served by a copyable snippet, untested                                | Promoted to a goal with guided registration (FR-L25). ChatGPT web stays unsupported; the architecture override of 2026-10-03 is unchanged          |
| AFE PRD         | §8.1 Zero-Cloud Profile is a release requirement (FR-31 to FR-33); Epic 84                            | Deferred                                                                                                                                           |
| AFE PRD         | SM-5 graph growth without Gmail, baselined on the deprecation export                                  | Not measurable as written; see CM-L2                                                                                                               |
| AFE PRD         | Non-goal "No telemetry"                                                                               | Unresolved against the shipped opt-in telemetry (Epic 28); see Q8                                                                                  |
| Epics 8, 82, 85 | Welcome offers Gmail and manual; connect-your-assistant onboarding; retire Gmail                      | Epic 8 superseded by FR-L1 to FR-L6; Epic 82 reshaped by FR-L22, FR-L24, FR-L25; of Epic 85 only the hiding intent applies                         |
| PRFAQ           | Headline and "connect once" step name Gmail and LinkedIn                                              | Needs rewriting for this release (Q8)                                                                                                              |

## 9. Risks and Mitigations

| Risk                                                                                                                                            | Mitigation                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ollama as default puts a separate install and a multi-gigabyte download between the user and any AI feature, and is unavailable on older macOS. | Everything outside local AI works without it (FR-L15, FR-L18); the unsupported-system state is explicit; track CM-L1; MCP gives AI answers to users who already have an assistant. |
| With the sources hidden, graphs grow only through Apple Contacts sync, file import, manual entry and assistant proposals.                       | The Suggestions view stays for proposals (FR-L29); track CM-L2; revisit when the remaining agent write tools ship.                                                                 |
| Windows users have no sync and may see the product as Mac-first.                                                                                | Export guidance in onboarding (FR-L5); vCard import with multi-file selection (FR-L26); track CM-L3.                                                                               |
| Hiding is incomplete and a hidden feature leaks through a prompt, empty state or background job.                                                | FR-L9 is a release gate with a refreshed inventory (SM-L6).                                                                                                                        |
| ChatGPT desktop does not pass verification, or works only on some plans.                                                                        | FR-L25 is a goal with a stated fallback; FR-L24 tells the user before they try; Claude Desktop is the supported path.                                                              |
| Existing users lose a feature they rely on, and access they granted is removed without asking.                                                  | FR-L28 tells them once and keeps their data; the code is kept so the feature can return.                                                                                           |
| The chosen local model answers poorly on modest hardware.                                                                                       | Q9 picks the model on an evaluation set; SM-L4 is a release gate.                                                                                                                  |

## 10. Open Questions

None of these blocks UX. Q3, Q9 and Q10 must close before architecture closes.

- **Q3. ChatGPT desktop verification.** Owner: product owner, with a hands-on check. Verify a real tool call against the PersonalFLOW server, that PersonalFLOW can register itself in the configuration the ChatGPT app shares with Codex, which ChatGPT plans include local servers, and whether the route works on Windows. Outcome decides the FR-L24 status. Background in `addendum.md` §D.
- **Q8. Wording and measurement elsewhere.** Owner: product owner. Rewrite the PRFAQ and the Product PRD's Gmail sections (also open as Q10 in the Assistant Front-End PRD), and settle whether post-release measures use the shipped opt-in telemetry or alpha-tester reports. Does not gate the release.
- **Q9. Recommended model and minimum hardware.** Owner: product owner, at architecture. Choose the model on the evaluation set, state the memory floor, and set the SM-L4 threshold.
- **Q10. Assistant requests while the app is closed.** Owner: architecture. The shipped server answers with the app closed; the architecture overrides of 2026-10-03 make the running app the only server. State which behaviour this release ships, so FR-L30 can name the message.

## 11. Assumptions Index

| ID   | Assumption                                                                                                                                 | Where      |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| A-3  | The ChatGPT desktop route, confirmed on macOS for other local servers, also works for the PersonalFLOW server and on the plans users have. | FR-L25, Q3 |
| A-4  | Connecting an assistant is an optional step after import, not one of the onboarding choices.                                               | FR-L22     |
| A-6  | The success measures are proposals; bounds marked "to set" are not agreed.                                                                 | §7         |
| A-7  | The three journeys are inferred, not narrated by the product owner.                                                                        | §2.3       |
| A-8  | Skipping onboarding remains possible.                                                                                                      | FR-L1      |
| A-9  | Unbuilt backlog outside the four pillars is not planned for this release.                                                                  | §6.2       |
| A-10 | Photos and groups in vCard files are not imported in this release.                                                                         | FR-L26     |
| A-11 | "Calendar hidden" covers every calendar provider, not only Google.                                                                         | FR-L8      |
| A-12 | Partial phone numbers match from four digits.                                                                                              | FR-L13     |
| A-13 | The user obtains the model through Ollama following the app's guidance; the app does not download it.                                      | FR-L18     |
| A-14 | A bundled generation model already on disk is deleted on upgrade.                                                                          | FR-L21     |
| A-15 | The ChatGPT desktop app and Codex count as one assistant for consent, because they share one configuration.                                | FR-L25     |
