---
title: PersonalFLOW Contact-Focused Release
status: final
created: 2026-11-25
updated: 2026-12-15
parent_prd: _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
amends:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/prd.md
---

# PRD: PersonalFLOW Contact-Focused Release

## 0. Document Purpose

This PRD narrows the scope of the next release. It layers on the Product PRD (2026-01-28, `FR1`–`FR80`) and the Assistant Front-End PRD (2026-09-08, `FR-1`–`FR-36`). Where it conflicts with either, this document wins for this release. Section 8 lists the overrides by group.

Requirements here are numbered `FR-L1`–`FR-L39` (`FR-L34`–`FR-L39` added 2026-12-15). IDs are stable and were assigned in the order decisions were taken, so they do not always follow section order. Gaps in the question and assumption numbers are items closed during drafting; `.memlog.md` records each.

The release hides features; it does not remove them. Anything hidden can return later without being rebuilt.

Technical findings, code locations and research sources are in `addendum.md` in this folder.

## 1. Vision

PersonalFLOW is a private contact graph that lives on your machine. You fill it from the contacts you already have, explore it as a graph, and ask questions about it, inside the app with a local model or from the AI assistant you already use. The app holds the data; everything else reads it through the app.

This release puts its effort into four things:

1. **Contacts**: get them in, keep them clean, find any of them instantly.
2. **Graph view**: see how people and organisations connect, record who knows whom, and find who can introduce you.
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
- When I want to meet someone, I want to see who in my network can introduce me, and whom to ask first.

### 2.2 Non-Users (this release)

- People whose contacts live only in Gmail or Outlook and who expect a live sync from those accounts.
- People who want the app to learn who they talk to from their mailbox or calendar.
- People who use ChatGPT only on the web or on mobile, or another assistant that cannot reach a server on the user's machine.

### 2.3 Key User Journeys

UJ-L1 was narrated by the product owner (2026-11-27). `[ASSUMPTION: A-7]` UJ-L2 and UJ-L3 are inferred from the scope decisions.

**UJ-L1: First run on a Mac.** Marc, a Mac user with about 500 contacts, opens the app. Step 1 offers three choices (sync Apple Contacts, import a file, create a contact), with his graph beside them, still empty. He chooses Apple Contacts and grants access. He stays on step 1 and watches his own contacts and their organisations fill the graph as the sync runs. When it finishes, he presses Continue. Step 2 asks how he wants to ask his contacts: through an assistant he already has, or fully locally with Ollama. He picks his assistant, confirms once, and PersonalFLOW registers itself and adds the skills. Step 3 shows what was imported and what was set up, offers to set up local AI later, and tells him to ask in his assistant. He opens the graph.

**UJ-L2: First run on Windows.** A new user sees two choices: import a file or create a contact. A short hint explains how to export contacts from Outlook, Google or iCloud. They import the file, see their contacts in the graph beside step 1, and go through steps 2 and 3 as in UJ-L1.

**UJ-L3: Asking from an assistant.** A user who already has Claude Desktop picks it in onboarding step 2 or in settings and confirms once. PersonalFLOW registers itself in Claude Desktop and turns on agent access for it. They ask "who do I know at Acme?". The assistant answers from the graph. When the assistant proposes a new contact, it appears in the Suggestions view for the user to accept.

## 3. Glossary

- **Pillar**: one of the four capabilities this release puts its effort into (section 1).
- **Hidden**: not reachable from any user-facing surface and not running in the background, with the code still in the product.
- **Hidden source**: Gmail, the LinkedIn extension, calendar integration, and Outlook / Microsoft 365 sync.
- **Source of truth**: the PersonalFLOW graph on the user's machine. Called "Server of Record" in the Assistant Front-End PRD.
- **Assistant**: an AI chat application on the user's machine that can use a local MCP server. Called "Assistant Host" in the Assistant Front-End PRD. A registered assistant is one PersonalFLOW has registered itself in (FR-L33).
- **Agent access**: an assistant's access to the graph through the MCP server, under the Assistant Front-End PRD's consent and grant rules. It has two levels: a global switch, off on a fresh install, that stops every assistant when off; and a grant for each assistant. FR-L33 turns on the global switch if needed and grants one assistant at a time; FR-L30 covers an assistant that cannot be served.
- **Copyable setup**: the configuration the user copies into an assistant by hand. It serves "Other assistant" (FR-L24) and, labelled "manual setup", is the fallback for a named assistant that cannot register PersonalFLOW itself (FR-L33). Called the copyable snippet in the Assistant Front-End PRD (`FR-19`).
- **Suggestions view**: the queue where the user reviews what an assistant proposed before it enters the graph. Called "Suggestions Inbox" in the Assistant Front-End PRD.
- **Local AI**: text generation by a model running on the user's machine through Ollama.
- **Built-in semantic search**: similarity search and similarity-based duplicate detection, which run on a small model the app fetches itself (`addendum.md` §F) and need no Ollama.
- **Deterministic search**: lookup by name, phone or email that uses no model.
- **Onboarding steps**: step 1 brings contacts in (FR-L1); step 2, "Ask your contacts", sets up an assistant or local AI (FR-L31); step 3 is the completion step (FR-L6).
- **Skills**: the Skill Pack of the Assistant Front-End PRD (`FR-16`–`FR-19`), the instructions PersonalFLOW adds to an assistant so it uses the graph well.

## 4. Features

### 4.1 Contact-First Onboarding

Onboarding gets contacts in from sources that need no account sign-in, then offers one way to ask questions about them. It has three steps (glossary): contacts, "Ask your contacts", completion.

#### FR-L1: Onboarding options by platform

On first run, step 1 offers exactly these ways to start:

- On macOS: sync Apple Contacts, import a file (CSV or vCard), create a contact.
- On Windows: import a file (CSV or vCard), create a contact.

No other source is offered. The user can skip each step; skipping moves to the next step and ends on the completion step. A user who finishes onboarding with no contacts finds the same choices in the contacts page's empty state.

#### FR-L2: Apple Contacts from onboarding

Choosing Apple Contacts on macOS asks for consent and system permission, runs the first sync, and shows how many contacts arrived. The user stays on step 1 while it runs; when it finishes, step 1 offers Continue with the count. Nothing moves the user on automatically. If permission is refused, the user returns to the choices with an explanation and can pick another. Ongoing sync behaves as it does today; this PRD changes only where the user starts it.

#### FR-L3: File import from onboarding

Choosing file import accepts one CSV file, or one or more vCard files, and runs the import including duplicate handling for both formats (and column mapping for CSV). When it is done, the user is back on step 1, which offers Continue with the count.

#### FR-L26: vCard import

The user can import vCard (`.vcf`) files from onboarding and from the contacts page.

- One file may hold one or many contacts, and the user can select many files at once.
- vCard versions 2.1, 3.0 and 4.0 are accepted.
- Names, phone numbers, email addresses, organisation, job title, postal addresses and notes are carried over. Photos and groups are not imported in this release `[ASSUMPTION: A-10]`.
- The import reports how many contacts were added, merged or skipped. An entry the app cannot represent is reported by name, not silently dropped.

#### FR-L4: Create a contact from onboarding

Choosing to create a contact shows the existing manual contact form (Product PRD `FR1`, `FR74`) inside step 1, in place of the choices. After saving, the user can add another or continue.

#### FR-L5: No contact sync on Windows

Windows has no contact sync in this release; Windows users bring contacts in by file. The onboarding and import screens on Windows explain how to export contacts from Outlook, Outlook.com, Google or iCloud as CSV or vCard. The reason is in `addendum.md` §B.

#### FR-L31: "Ask your contacts" step

Step 2 offers two ways to ask questions about the contacts: an assistant the user already has (FR-L33), or local AI through Ollama (FR-L18). The user picks one now, or skips; the option not picked stays available from settings and from the completion step. Continue is available at any point, including while local AI setup is unfinished; the completion step then reports the state reached.

- Before the user chooses, the assistant option says that what an assistant reads goes to that assistant's provider.
- On a system too old for Ollama, the local AI option is shown as unavailable, with the reason, and cannot be picked.
- If registering an assistant fails, the user sees why and can try again, choose local AI instead, or continue without AI.

#### FR-L32: The user's own graph during onboarding

During onboarding, a pane beside the steps shows the user's graph. Before any contact exists it shows placeholders, not sample people. As contacts arrive from a sync, an import or the form, the pane shows the user's real contacts and their organisations. A registered assistant, and Ollama when it is ready, appear in the pane as nodes connected to the contacts. Whether the graph view outside onboarding shows these nodes is not decided here (UX Open Question 6).

#### FR-L6: Completion step matches the scope

The completion step mentions no hidden source. It shows what was imported and what was set up on step 2.

- Anything not set up (an assistant, or local AI) offers a button that opens its guide, the same one as in settings.
- An assistant set up by copyable or manual setup is reported as "Not connected yet" until it connects, then as "Needs your approval"; the user can approve it from the completion step, with the same rights as FR-L33.
- When an assistant or local AI is ready, it says where to ask: in the assistant, or in the in-app chat for local AI (FR-L19, FR-L20).
- It offers to open the graph or the contacts list. Either one completes onboarding.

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

| Prior state                                                 | What the app does                                                                                                                           | What the user is told                                                                                                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gmail, calendar or Outlook connected                        | Stops syncing. Revokes the access it was granted and deletes the stored credentials.                                                        | The source is paused in this release, its access has been removed, the imported data is kept, and returning later will mean reconnecting.                              |
| LinkedIn extension paired                                   | Stops accepting captures from the extension.                                                                                                | The LinkedIn path is paused in this release; captured data is kept.                                                                                                    |
| AI mode set to the bundled model                            | Switches to local AI through Ollama (FR-L17).                                                                                               | Chat, extraction and plain-language questions now need Ollama, with a link to setup (FR-L18).                                                                          |
| AI mode set to the bundled model, system too old for Ollama | Switches to local AI through Ollama (FR-L17), which this system cannot run.                                                                 | Local AI is not available on this system, and why. No setup link.                                                                                                      |
| Onboarding already completed                                | Nothing changes silently. Agent access and assistants already connected keep working as they are; nothing is re-registered or re-confirmed. | Where to connect an assistant, where assistants are now managed, and where to set up local AI. Registering again to add the skills is offered in settings, not forced. |

If revoking access fails because the machine is offline, the stored credentials are still deleted and the user is told how to revoke access from the provider's side.

All of this is told in one dialog, shown once, with no "remind me later". On an upgraded install that never finished onboarding, onboarding runs first; the dialog follows, without the "onboarding already completed" entry.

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

| State                                   | What the user sees                                                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Operating system too old for Ollama     | Local AI is not available on this system, and why. No install guidance. In onboarding, an unavailable option (FR-L31).                                        |
| Ollama not installed                    | Where to get Ollama.                                                                                                                                          |
| Ollama installed but not running        | How to start it.                                                                                                                                              |
| Ollama older than the app needs         | That the installed version is too old and how to update it; contacts and the graph work without it.                                                           |
| Running, recommended model missing      | The recommended model, named by its tag, and how to get it `[ASSUMPTION: A-13]`.                                                                              |
| Running, another suitable model present | An offer to use that model, with the recommended one named.                                                                                                   |
| Computer below the memory floor         | Local AI is not available on this computer: it has less memory than local AI needs. Shown like a system too old for Ollama, including in onboarding (FR-L31). |
| Ready                                   | The feature itself, with the model in use named.                                                                                                              |

The app rechecks the state while a setup screen is open and when the user asks it to. Setup is optional; everything outside local AI works without it.

The recommended model is `qwen3.5:4b-q4_K_M`. The user may instead choose `qwen3.5:9b-q4_K_M` (better answers, slower, 16 GB of memory or more) or another installed model that supports tool calls and fits the memory floor. The memory floor is 8 GB on Apple Silicon and 16 GB on Intel Macs, Windows and other machines without a supported GPU. The model and the minimum Ollama version are provisional until the evaluation that sets SM-L4 confirms them (Q9, closed 2026-12-06).

#### FR-L19: Plain-language queries over the graph

With local AI set up, the user asks a question in plain language about contacts and their connections and gets an answer drawn from the graph, computed on the machine. A question that amounts to a lookup by name, phone or email returns the same contacts as deterministic search. The acceptance bar is a pass rate on a fixed evaluation set (SM-L4).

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

The app's graph is the single authoritative copy of the user's contact data. PersonalFLOW offers assistants no bulk export, keeps no hosted copy, and allows no second writer: an assistant reads and changes contacts only through the MCP server. Connecting an assistant is optional. It is offered on onboarding step 2 (FR-L31), from the completion step, and from settings.

#### FR-L23: The assistant surface works within the scope

Every MCP tool works with only imported contacts. Lookups by name, phone and email are available to assistants and return the same contacts as deterministic search, subject to the Assistant Front-End PRD's sensitive-contact and redaction rules (its §4.3). No tool, tool description, result or skill text (including the skills added at registration, FR-L33) points the assistant to a PersonalFLOW hidden source; for example, gap analysis does not report a missing LinkedIn profile. An assistant may still use its own tools, such as its own mail access, to propose contacts or record interactions.

#### FR-L24: Honest list of supported assistants

The assistant picker, in onboarding step 2 and in settings, names Claude Desktop and the ChatGPT desktop app, plus an "Other assistant" entry. Each entry shows its status and what it needs: the installed app, the platform, and for ChatGPT the plan if plan gating changes (Q3 found the Free plan sufficient).

| Assistant                                                                                    | macOS        | Windows      | Status in this release                                                                                         |
| -------------------------------------------------------------------------------------------- | ------------ | ------------ | -------------------------------------------------------------------------------------------------------------- |
| Claude Desktop                                                                               | Yes          | Not verified | Supported; guided registration (FR-L33), verified on macOS (Q3, 2026-12-07). Skills are a guided step (FR-L33) |
| ChatGPT desktop app                                                                          | Yes (FR-L25) | Not verified | Supported; guided registration (FR-L33), verified on macOS on the Free plan (Q3, 2026-12-07)                   |
| "Other assistant": any assistant that runs local MCP servers (for example Cursor, LM Studio) | —            | —            | Copyable setup; expected to work, not verified                                                                 |
| ChatGPT on the web or mobile                                                                 | —            | —            | Not supported                                                                                                  |

An entry marked "Not verified" can still be picked; it says it has not been tested. Assistants that are not supported are not offered in the picker; one line under it says which cannot connect (ChatGPT on the web and on mobile). Windows registration paths are documented but not tested, so on Windows the named assistants are marked "Not verified".

"Other assistant" opens the copyable setup, in onboarding and in settings. Showing the setup grants nothing. The assistant appears as waiting for approval when it first connects, and gets access only when the user approves it, with the default rights FR-L33 grants.

#### FR-L33: Guided registration in the chosen assistant

When the user picks a named assistant (FR-L24), PersonalFLOW registers itself in that assistant and adds the skills. The user does not edit configuration by hand.

- **One confirmation first.** Before changing anything, one dialog says what the assistant will be able to read, that PersonalFLOW will change the assistant's configuration, and that the skills will be added. Confirming grants agent access to that assistant only, with the Assistant Front-End PRD's default rights (read and propose, with its default redaction). If the global agent-access switch is off, confirming also turns it on, and the dialog says so; other assistants still need their own grant. Skipping leaves everything off.
- **Results reported separately.** The user sees whether registration worked and whether the skills were added, each on its own line. A link opens the skills so the user can read and copy them. Claude Desktop cannot take skills silently, so for it the skills are one guided step: the app saves the skill pack and shows where to upload it in Claude Desktop, and reports "one step left" until then.
- **Taken back per assistant.** Access is revoked per assistant in settings; revoking one leaves the others working.
- **Fallback.** If an assistant is known not to support self-registration, its entry is labelled manual setup from the start and opens the copyable setup. A failure the user can retry instead says why and offers to try again, choose local AI, or continue without AI, with no manual steps. Access then works as for "Other assistant" (FR-L24). Q3 found that Claude Desktop and the ChatGPT desktop app both support self-registration on macOS, so neither starts as manual setup there.

#### FR-L25: ChatGPT desktop as a supported assistant

A user of the ChatGPT desktop app on macOS can connect it to their PersonalFLOW graph and ask questions about their contacts, as in UJ-L3.

- When self-registration works, registration is guided as FR-L33 states and does not ask the user to edit configuration by hand.
- The confirmation also says that the same configuration is used by Codex, which gains the same access. With manual setup, the setup steps open with that sentence and the approval repeats it. The two count as one assistant and share one consent record.
- The connection runs on the user's machine; nothing is exposed to the network beyond what the user sends to ChatGPT itself.

Q3 verified this on macOS on 2026-12-07: a tool call and self-registration both work, on the Free plan. Plan gating can change, so the release smoke test repeats the check. If it fails at release, ChatGPT is listed as not supported under FR-L24 when tool calls fail, and FR-L33's fallback applies when only self-registration fails. It is not a release gate.

#### FR-L30: Clear answer when the app cannot serve

When an assistant asks for contact data and PersonalFLOW cannot serve it (agent access off, the assistant not granted, or the app not running), the assistant receives a message it can relay that says what the user needs to do. When the app is not running, the assistant can start it in the background at the user's request. Assistants do not get contact data while the app is closed (`addendum.md` §D).

### 4.7 Relationships and Intro Paths

Added 2026-12-15 by `../../sprint-change-proposal-2026-12-15.md` (Epic 95).

#### FR-L34: Typed relations between people

The user can record how two contacts are related, choosing one type from a fixed list: knows, colleague of, classmate of, neighbour of, family of, referred by, mentored by, reports to, manages, introduced by. Symmetric types (knows, colleague of, classmate of, neighbour of, family of) read the same from both sides. Directed types show their inverse wording from the other side (for example "reports to Ana" on one profile and "manages Ben" on the other). The app, the import paths and the MCP server accept the same list.

#### FR-L35: Relations on the contact profile

A contact's profile lists their direct relations to other people, with the type, from that contact's point of view. From there the user can add a relation (pick a contact and a type), end a relation that no longer holds (it stays in history), or delete one entered by mistake. A relation appears on both contacts' profiles at once.

#### FR-L36: "I know them"

The user can mark a contact as someone they know personally, and unmark them. Marked contacts are where intro paths start. No contact is marked automatically.

#### FR-L37: Intro path to a person

From a contact's profile the user asks how to reach them. The app shows up to five paths, each starting from a contact the user knows (FR-L36), at most four introductions long, with the first person named as "ask first". Paths use only relations the user or an accepted proposal recorded. Ranking is by length, then by relation type, then by when the user or an assistant last recorded an interaction with the first person (FR-L11). Nothing from a hidden source and no inferred connection affects which paths appear or their order. When no path exists, the app says so and suggests marking people the user knows. The answer comes within one second on a graph of 10,000 contacts.

#### FR-L38: Intro path to someone at an organisation

From an organisation's page the user asks how to reach someone there. The paths end at the organisation's current employees and follow FR-L37's rules.

#### FR-L39: Assistants see the same paths and may propose relations

`find-path` gives an assistant the same paths and the same "ask first" person as the app, for a person or an organisation target, subject to the Assistant Front-End PRD's scope and redaction rules. An assistant may propose a relation between two contacts with `link-contacts`. The proposal appears in the Suggestions view, and nothing changes in the graph until the user accepts it. Assistants cannot end or delete relations.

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

- Onboarding rework (FR-L1 to FR-L6, FR-L31, FR-L32) and vCard import (FR-L26).
- Hiding the hidden sources, keeping the Suggestions view for assistant proposals, and the upgrade path (FR-L7 to FR-L11, FR-L28, FR-L29).
- Phone search reachable from the UI, and lookups independent of AI (FR-L12 to FR-L15).
- The graph standing alone (FR-L16).
- Ollama as default, guided setup, bundled generation model dropped (FR-L17 to FR-L21, FR-L27).
- Assistant connection aligned with the scope, with guided registration and ChatGPT desktop (FR-L22 to FR-L25, FR-L30, FR-L33).
- User-facing copy: no offer to connect a mailbox or calendar anywhere in the app, apart from the FR-L28 upgrade notice and the FR-L5 export hints.
- Typed person-to-person relations, "I know them", and intro paths in the app and for assistants (FR-L34 to FR-L39).

### 6.2 Out of Scope for This Release

| Item                                                                               | Earlier commitment                           | Treatment                                                                                                                                                   |
| ---------------------------------------------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gmail integration                                                                  | Product PRD MVP; Epics 5, 34                 | Hidden, code kept                                                                                                                                           |
| Gmail code removal and scan-state export                                           | FR-23, Epic 85                               | Deferred; no export is needed while data and code are kept                                                                                                  |
| Remaining agent write tools and the Review Console                                 | FR-4 to FR-7, FR-28, FR-30; Epics 77, 78, 83 | No longer a precondition for hiding Gmail; stay on the Assistant Front-End roadmap. `propose-contact` and `record-interaction` are already shipped and stay |
| LinkedIn extension and profile tab                                                 | `FR59`, `FR80`; Epics 35, 44, 50, 57, 59     | Hidden                                                                                                                                                      |
| Calendar integration                                                               | `FR51`, FR-24                                | Hidden                                                                                                                                                      |
| Outlook / Microsoft 365 sync                                                       | `FR79`, Epic 54                              | Hidden; 54-4 write-back paused                                                                                                                              |
| Email tag linking, email content extraction                                        | Epics 46, 18                                 | Paused                                                                                                                                                      |
| Zero-Cloud Profile (external local agent)                                          | FR-31 to FR-33, Epic 84                      | Deferred; in-app local AI covers the fully local case. Its evaluation approach (Story 84.3) is reused for SM-L4                                             |
| Evidence Ledger, licensing, macOS Share Extension                                  | Epics 74–76, 24, 66–67                       | Unbuilt and not planned for this release `[ASSUMPTION: A-9]`                                                                                                |
| Network introductions between PersonalFLOW users (cloud N+2 requests, intro inbox) | Epics 19–22                                  | Unbuilt and not planned. Local intro paths over the user's own graph are in scope (FR-L37, FR-L38; added 2026-12-15)                                        |

## 7. Success Metrics

`[ASSUMPTION: A-6]` These measures are proposals. Bounds marked "to set" are not yet agreed.

### 7.1 Release gates (checked in test sessions before release)

- **SM-L1 Time to first graph.** From first launch to a graph of the user's own contacts, without signing in to any account, on a 500-contact address book. With FR-L32 this is reached on onboarding step 1, in the graph pane. Bound: to set.
- **SM-L3 Lookup without AI.** On an install with no model, name, phone and email lookups pass the FR-L12 to FR-L14 checks. Pass or fail.
- **SM-L4 Local query success.** Pass rate of plain-language queries on the recommended model against a fixed evaluation set built the way Epic 84 Story 84.3 planned. The default model is `qwen3.5:4b-q4_K_M` (FR-L18). The evaluation sets the threshold and set size, in English, French and German, and confirms the default model and the minimum Ollama version.
- **SM-L6 Nothing hidden leaks.** The FR-L9 walkthrough passes on a fresh and an upgraded install. Pass or fail. The walkthrough includes the relation card, the intro panels and relation proposals (Epic 95).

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

| Document        | Item                                                                                                       | Change for this release                                                                                                                                                                                                                                                                                                                                                  |
| --------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Product PRD     | MVP scope lists Gmail; Journey 1 (Léa) starts from Gmail; `FR73` onboarding                                | Gmail is not in the release; first run is UJ-L1 / UJ-L2 and FR-L1                                                                                                                                                                                                                                                                                                        |
| Product PRD     | `FR24`–`FR28`, `FR29` (email metadata), `FR10`, `FR56`, the Gmail NFRs                                     | Not exercised; capability hidden                                                                                                                                                                                                                                                                                                                                         |
| Product PRD     | `FR27` revoke Gmail access, `FR37` per-integration consent                                                 | Met for hidden sources by the upgrade path (FR-L28); no ongoing control while hidden                                                                                                                                                                                                                                                                                     |
| Product PRD     | `FR51` calendar, `FR59` and `FR80` LinkedIn, `FR79` Outlook                                                | Hidden (FR-L8)                                                                                                                                                                                                                                                                                                                                                           |
| Product PRD     | `FR8`, `FR19`, `FR52`, `FR53`, `FR61` (interaction dates, relationship strength, timeline, staleness)      | Shown only where interactions were recorded by the user or an assistant (FR-L11)                                                                                                                                                                                                                                                                                         |
| Product PRD     | `FR32` all AI features on bundled models; `FR33` provider fallback; Epic 51.2 bundled model as floor       | Replaced by FR-L17 and FR-L21: generation needs Ollama, no fallback to a bundled model; only built-in semantic search stays independent of Ollama                                                                                                                                                                                                                        |
| Product PRD     | Platform support: macOS and Windows                                                                        | Kept; Windows gets file import only (FR-L5)                                                                                                                                                                                                                                                                                                                              |
| AFE PRD         | FR-20 "Connect your AI assistant" replaces the Gmail onboarding step                                       | Kept as onboarding step 2, "Ask your contacts" (FR-L31), beside local AI; also from the completion step and settings (FR-L22)                                                                                                                                                                                                                                            |
| AFE PRD         | FR-33 and its non-goal: LinkedIn, Apple Contacts and CSV paths unchanged                                   | LinkedIn hidden; Apple Contacts and CSV move into onboarding                                                                                                                                                                                                                                                                                                             |
| AFE PRD         | FR-23 Gmail behind a "Gmail (legacy)" flag for one release, then removed, with a scan-state export         | Replaced by FR-L7: hidden for everyone, no flag, code kept, no export                                                                                                                                                                                                                                                                                                    |
| AFE PRD         | FR-36 Gmail not disabled before FR-1, FR-4 to FR-7 and FR-10 ship                                          | Overridden: Gmail is hidden now                                                                                                                                                                                                                                                                                                                                          |
| AFE PRD         | FR-24 Google Calendar continues after Gmail removal                                                        | Overridden: calendar hidden (FR-L8)                                                                                                                                                                                                                                                                                                                                      |
| AFE PRD         | FR-25 dismissed blocklist applies to agent proposals                                                       | Unchanged; the Suggestions view stays (FR-L29)                                                                                                                                                                                                                                                                                                                           |
| AFE PRD         | FR-17 Skill Pack                                                                                           | Skills that rely on a PersonalFLOW hidden source are adjusted or withheld (FR-L23), including the skills added at registration (FR-L33); skills that use the assistant's own mail access are unaffected                                                                                                                                                                  |
| AFE PRD         | FR-19 and §6.2: assistants served by a copyable setup ("copyable snippet" there); ChatGPT desktop untested | Guided registration for every named assistant, with automatic skill install for ChatGPT desktop and a guided skill upload for Claude Desktop (FR-L33); ChatGPT desktop supported on macOS (FR-L25, Q3); the copyable setup stays for "Other assistant" and as the fallback (FR-L24). ChatGPT web stays unsupported; the architecture override of 2026-10-03 is unchanged |
| AFE PRD         | FR-11, FR-12 consent per assistant                                                                         | Unchanged in substance. The FR-L33 confirmation grants one named assistant the default rights (read and propose, with default redaction); an "Other assistant" is granted only when the user approves it after its first connection (FR-L24)                                                                                                                             |
| AFE PRD         | Agent write tools beyond `add-contact` unserved until the Review Console (FR-4 to FR-7)                    | `link-contacts` is served as a proposal (FR-L39, 2026-12-15); `remove-relation` and the other write tools stay as they are                                                                                                                                                                                                                                               |
| AFE PRD         | §8.1 Zero-Cloud Profile is a release requirement (FR-31 to FR-33); Epic 84                                 | Deferred                                                                                                                                                                                                                                                                                                                                                                 |
| AFE PRD         | SM-5 graph growth without Gmail, baselined on the deprecation export                                       | Not measurable as written; see CM-L2                                                                                                                                                                                                                                                                                                                                     |
| AFE PRD         | Non-goal "No telemetry"                                                                                    | Unresolved against the shipped opt-in telemetry (Epic 28); see Q8                                                                                                                                                                                                                                                                                                        |
| Epics 8, 82, 85 | Welcome offers Gmail and manual; connect-your-assistant onboarding; retire Gmail                           | Epic 8 superseded by FR-L1 to FR-L6, FR-L31, FR-L32; Epic 82 reshaped by FR-L22, FR-L24, FR-L25, FR-L33; of Epic 85 only the hiding intent applies                                                                                                                                                                                                                       |
| PRFAQ           | Headline and "connect once" step name Gmail and LinkedIn                                                   | Needs rewriting for this release (Q8)                                                                                                                                                                                                                                                                                                                                    |

## 9. Risks and Mitigations

| Risk                                                                                                                                            | Mitigation                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ollama as default puts a separate install and a multi-gigabyte download between the user and any AI feature, and is unavailable on older macOS. | Everything outside local AI works without it (FR-L15, FR-L18); the unsupported-system state is explicit; track CM-L1; MCP gives AI answers to users who already have an assistant. |
| With the sources hidden, graphs grow only through Apple Contacts sync, file import, manual entry and assistant proposals.                       | The Suggestions view stays for proposals (FR-L29); track CM-L2; revisit when the remaining agent write tools ship.                                                                 |
| Windows users have no sync and may see the product as Mac-first.                                                                                | Export guidance in onboarding (FR-L5); vCard import with multi-file selection (FR-L26); track CM-L3.                                                                               |
| Hiding is incomplete and a hidden feature leaks through a prompt, empty state or background job.                                                | FR-L9 is a release gate with a refreshed inventory (SM-L6).                                                                                                                        |
| ChatGPT desktop does not pass verification, or works only on some plans.                                                                        | Q3 passed on macOS (Free plan); the release smoke test repeats it; FR-L25 has a stated fallback and FR-L24 tells the user before they try.                                         |
| Existing users lose a feature they rely on, and access they granted is removed without asking.                                                  | FR-L28 tells them once and keeps their data; the code is kept so the feature can return.                                                                                           |
| The chosen local model answers poorly on modest hardware.                                                                                       | A memory floor keeps local AI off machines that cannot run the model; the evaluation confirms the model and sets the SM-L4 bar, a release gate.                                    |

## 10. Open Questions

Q3 and Q9 closed at architecture (AD-29, AD-30). Q8 leaves one UX state open: the onboarding privacy wording.

- **Q3. ChatGPT desktop verification.** Closed 2026-12-07 by a hands-on check on macOS (architecture AD-30). Claude Desktop and the ChatGPT desktop app each started the server from an entry another program wrote, answered a tool call (ChatGPT on the Free plan) and kept the entry; ChatGPT loaded the skills from the shared folder. Outcome: both are Supported with guided registration (FR-L24, FR-L33). Windows paths and plan gating are documented, not tested; the release smoke test repeats the check.
- **Q8. Wording and measurement elsewhere.** Owner: product owner. Rewrite the PRFAQ and the Product PRD's Gmail sections (also open as Q10 in the Assistant Front-End PRD), settle whether post-release measures use the shipped opt-in telemetry or alpha-tester reports, and decide which privacy claims onboarding may make (for example "your contacts stay on this computer") while opt-in telemetry exists. Does not gate the release.
- **Q9. Recommended model and minimum hardware.** Closed 2026-12-06 (architecture AD-29; UX 2026-12-07). Model `qwen3.5:4b-q4_K_M`; memory floor 8 GB on Apple Silicon, 16 GB elsewhere; below the floor, local AI shows as not available, on onboarding step 2 and in the guide (FR-L18). The SM-L4 threshold and set size are set by the evaluation, which also confirms the model and the minimum Ollama version.

## 11. Assumptions Index

| ID   | Assumption                                                                                                                          | Where      |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| A-3  | Closed 2026-12-07 (Q3): the ChatGPT desktop route works for the PersonalFLOW server on macOS, on the Free plan. Windows not tested. | FR-L25, Q3 |
| A-6  | The success measures are proposals; bounds marked "to set" are not agreed.                                                          | §7         |
| A-7  | UJ-L2 and UJ-L3 are inferred, not narrated by the product owner.                                                                    | §2.3       |
| A-9  | Unbuilt backlog outside the four pillars is not planned for this release.                                                           | §6.2       |
| A-10 | Photos and groups in vCard files are not imported in this release.                                                                  | FR-L26     |
| A-11 | "Calendar hidden" covers every calendar provider, not only Google.                                                                  | FR-L8      |
| A-12 | Partial phone numbers match from four digits.                                                                                       | FR-L13     |
| A-13 | The user obtains the model through Ollama following the app's guidance; the app does not download it.                               | FR-L18     |
| A-14 | A bundled generation model already on disk is deleted on upgrade.                                                                   | FR-L21     |
