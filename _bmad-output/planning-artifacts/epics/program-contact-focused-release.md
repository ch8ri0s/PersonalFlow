---
status: final
program: contact-focused-release
stepsCompleted: [1, 2, 3, 4]
shardedAt: '2026-12-07'
shardedInto: 'epic-89 to epic-95 files in this folder; the stories live only there'
epicNumberCeiling: 95 # verified 2026-12-07: epics/index.md and sprint-status.yaml stop at epic-88 (App Shell 86–88); git log --all --grep=epic- reaches 87. This program starts at Epic 89.
# Epic 95 added 2026-12-15 by sprint-change-proposal-2026-12-15.md; the next new epic starts at 96.
requirementPrefix: 'The PRD numbers its requirements FR-L1–FR-L39 (FR-L34–FR-L39 added 2026-12-15). Epic 24 (licensing) already uses FR-L1–FR-L6 and NFR-L1–NFR-L2, so outside this file cite them as FR-CF1–FR-CF39 (same number). Inside this file, FR-Ln always means the Contact-Focused Release PRD.'
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-11-25/prd.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-11-25/addendum.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-11-26/DESIGN.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-11-26/EXPERIENCE.md
  - _bmad-output/planning-artifacts/implementation-readiness.md
  - _bmad-output/planning-artifacts/epics/program-assistant-front-end.md
---

# PersonalFLOW Contact-Focused Release - Epic Breakdown

## Overview

This document breaks the Contact-Focused Release down into epics and stories. It covers the PRD `prd-PersonalFlow-2026-11-25` (FR-L1 to FR-L33), the architecture spine (AD-29 to AD-32 added for this release, plus the older ADs it relies on), and the Onboarding and Setup UX spine pair (`ux-PersonalFlow-2026-11-26`). It also covers the readiness gate of 2026-12-05.

The release hides features; it does not remove them. Work already shipped by the Assistant Front-End program (Epics 69–85) is a dependency of this program, not repeated here.

All inputs were read from `origin/dev` on 2026-12-07. Two owner decisions taken that day are applied: guided setup never creates the `legacy-unnamed` grant, and revoking an assistant removes its config entry. Both are in PR #1137, not yet merged at the time of writing.

## Requirements Inventory

### Functional Requirements

**Onboarding (PRD §4.1)**

- FR-L1: On first run, step 1 offers exactly: on macOS, sync Apple Contacts, import a file (CSV or vCard), create a contact; on Windows, import a file, create a contact. No other source. Every step can be skipped, and skipping moves to the next step and ends on the completion step. A user who finishes with no contacts finds the same choices in the contacts page's empty state.
- FR-L2: Choosing Apple Contacts (macOS) asks for consent and system permission, runs the first sync and shows the count. The user stays on step 1 while it runs; step 1 then offers Continue with the count. Nothing advances automatically. A refused permission returns to the choices with an explanation. Ongoing sync is unchanged.
- FR-L3: File import from onboarding accepts one CSV file or one or more vCard files. It runs the import with duplicate handling for both formats, and column mapping for CSV. It returns to step 1 with Continue and the count.
- FR-L4: Create a contact shows the existing manual contact form (Product PRD FR1, FR74) inside step 1 in place of the choices. After saving, the user can add another or continue.
- FR-L5: Windows has no contact sync. Onboarding and import screens on Windows explain how to export contacts from Outlook, Outlook.com, Google or iCloud as CSV or vCard.
- FR-L26: vCard (`.vcf`) import from onboarding and from the contacts page:
  - many contacts per file and many files at once;
  - versions 2.1, 3.0 and 4.0;
  - carries names, phones, emails, organisation, job title, postal addresses and notes; photos and groups are not imported (A-10);
  - reports added, merged and skipped counts, and names every entry it cannot represent.
- FR-L31: Step 2, "Ask your contacts", offers an assistant the user already has (FR-L33) or local AI through Ollama (FR-L18).
  - The user picks one or skips; the other option stays available from settings and the completion step.
  - Continue is available at any point.
  - The assistant option says, before choosing, that what an assistant reads goes to its provider.
  - On a system too old for Ollama, local AI is shown unavailable with the reason.
  - A failed registration says why and offers try again, local AI, or continue without AI.
- FR-L32: During onboarding a pane beside the steps shows the user's graph.
  - Before any contact exists it shows placeholders, never sample people.
  - As contacts arrive from sync, import or the form, it shows the real contacts and their organisations.
  - A registered assistant, and Ollama when ready, appear as nodes connected to the contacts.
  - Whether the graph outside onboarding shows these nodes is not decided (UX OQ6).
- FR-L6: The completion step mentions no hidden source and shows what was imported and what was set up on step 2.
  - Anything not set up offers a button to its guide.
  - An assistant set up by hand is "Not connected yet" until it connects, then "Needs your approval", and can be approved there with FR-L33 rights.
  - When an assistant or local AI is ready, it says where to ask.
  - It offers to open the graph or the contacts list, and either one completes onboarding.

**Hidden sources (PRD §4.2)**

- FR-L7: Gmail has no entry point anywhere (onboarding, settings, Suggestions view, activity center, any prompt or empty state) and does not run in the background. There is no setting to turn it back on. This applies to new and existing installs.
- FR-L8: The LinkedIn extension path (including its onboarding step and the LinkedIn profile tab), calendar integration for every provider (A-11), and Outlook / Microsoft 365 contact sync are hidden on FR-L7's terms.
- FR-L29: The Suggestions view stays visible.
  - It shows assistant proposals and anything not from a hidden source.
  - It no longer starts a mailbox scan and never offers to connect a hidden source.
  - Empty, it says proposals from a connected assistant appear there.
- FR-L9: No visible screen, command or background job calls a hidden capability. The user never sees an error, an endless spinner, or an offer leading to a hidden feature. This is a release gate, checked by walking an entry-point inventory (refreshed at release, starting from addendum §A) on a fresh install and on an upgraded install that had each hidden source connected.
- FR-L10: Contacts, relations, notes and interaction history from a hidden source stay in the graph and stay editable. Hiding deletes nothing.
- FR-L28: On the first launch after upgrading, the app handles each prior state and tells the user once, in one dialog with no "remind me later":
  - Gmail, calendar or Outlook connected: stop syncing, revoke access, delete stored credentials.
  - LinkedIn extension paired: stop accepting captures.
  - AI mode set to the bundled model: switch to Ollama, with a setup link, or none on a system too old for Ollama.
  - Onboarding already completed: nothing changes silently. Connected assistants keep working and nothing is re-registered or re-confirmed. The dialog says where to connect and manage assistants and where to set up local AI, and offers re-registering for the skills in settings.
  - Offline revoke: credentials are still deleted, and the user is told how to revoke at the provider.
  - An upgraded install that never finished onboarding runs onboarding first; the dialog follows without the "already completed" entry.
- FR-L11: "Last contacted", and what depends on it (engagement suggestions, gap-analysis recency), shows wherever an interaction was recorded by the user or an assistant. Where only hidden-source interactions, or none, exist, it is empty. Hidden-source interactions stay in the history with their date.

**Contacts and deterministic search (PRD §4.3).** These apply to the command palette and the contacts page search. Results come within one second on a graph of 10,000 contacts.

- FR-L12: Typing a name returns matching contacts, with no model installed or running.
- FR-L13: Typing a phone number returns every contact that has it, whatever the formatting:
  - spaces, dashes, brackets, a leading `+` or `00`;
  - with or without a country code, matching either way;
  - a partial number of four or more digits matches the numbers containing it (A-12).
- FR-L14: Typing a full or partial email address returns matching contacts, with no model involved.
- FR-L15: A lookup that deterministic search can answer shows its results first. A plain-language interpretation, when local AI is available, is added beside them and never replaces or delays them. With no model available, the user sees results, not an AI error.

**Graph view (PRD §4.4)**

- FR-L16: With no hidden source connected and no model installed:
  - the graph renders imported contacts and relations;
  - no control leads to a hidden feature;
  - with no contacts it shows an empty state offering the FR-L1 choices;
  - contacts with no relations are shown.

**Local AI (PRD §4.5)**

- FR-L17: Ollama is the default for every text-generation feature (plain-language queries, in-app chat, extraction). A fresh install is set to Ollama without the user choosing.
- FR-L18: The app neither installs nor bundles Ollama. It recognises each state and every AI entry point shows the matching state instead of an error:
  - OS too old;
  - not installed;
  - installed but not running;
  - running with the recommended model missing (A-13);
  - running with another suitable model present (offer it, name the recommended one);
  - ready;
  - below the memory floor (the state Q9 adds; architecture sets it).
  - It rechecks while a setup screen is open and on request. Setup is optional.
- FR-L19: With local AI set up, a plain-language question about contacts and connections is answered from the graph on the machine. A lookup-shaped question returns the same contacts as deterministic search. The acceptance bar is the SM-L4 pass rate on a fixed evaluation set.
- FR-L20: The in-app AI chat stays visible and runs on local AI. Without it, it shows the FR-L18 state.
- FR-L27: Extraction from pasted or chat text stays visible. Without local AI it shows the FR-L18 state and loses nothing typed or pasted.
- FR-L21: The app no longer downloads or runs a bundled text-generation model and offers no cloud AI. The path is made unreachable, not removed. An already-downloaded generation model is deleted on upgrade (A-14). Built-in semantic search keeps working without Ollama; until its model is present it says it is not ready, and deterministic search is unaffected.

**MCP server and assistants (PRD §4.6)**

- FR-L22: The app's graph is the single authoritative copy: no bulk export to assistants, no hosted copy, no second writer. Assistants read and change contacts only through the MCP server. Connecting is optional, offered on step 2, the completion step and settings.
- FR-L23: Every MCP tool works with only imported contacts.
  - Name, phone and email lookups are available to assistants and return the same contacts as deterministic search, subject to AFE sensitive-contact and redaction rules.
  - No tool, tool description, result or skill text (including the skills added at registration) points to a PersonalFLOW hidden source; for example, gap analysis does not report a missing LinkedIn profile.
  - An assistant's own tools, such as its own mail access, are unaffected.
- FR-L24: The picker (step 2 and settings) names Claude Desktop, the ChatGPT desktop app and "Other assistant". Each entry shows its status and what it needs (installed app, platform, and for ChatGPT the plan Q3 states).
  - "Not verified" entries can be picked and say they are untested.
  - Unsupported assistants are not offered; one line says which cannot connect.
  - "Other assistant" opens the copyable setup, which grants nothing. The assistant waits for approval at its first connection and gets FR-L33's default rights only when approved.
- FR-L33: Picking a named assistant registers PersonalFLOW in it and adds the skills, with no hand-editing.
  - One confirmation comes first. It says what the assistant can read, that its configuration changes, and that the skills are added. Confirming grants that assistant only, with read and propose plus default redaction, and turns the global switch on if it is off (and says so). Skipping leaves everything off.
  - Registration and skills are reported on separate lines, with a link to read and copy the skills.
  - Access is revoked per assistant in settings, and the others keep working.
  - Fallback: an assistant known not to self-register is labelled manual setup and opens the copyable setup. A retryable failure says why and offers retry, local AI or continue without AI, with no manual steps.
- FR-L25 (goal, not a gate; A-3): A ChatGPT desktop user on macOS can connect it and ask about their contacts as in UJ-L3.
  - Self-registration is guided as FR-L33 states.
  - The confirmation, the manual steps and the approval each say that Codex uses the same configuration and gains the same access. The two share one consent record.
  - Nothing is exposed to the network.
  - If tool calls fail, the release lists ChatGPT as not supported.
- FR-L30: When the app cannot serve (agent access off, the assistant not granted, or the app not running), the assistant gets a message it can relay that says what the user must do. When the app is not running, the assistant can start it in the background at the user's request. No contact data is served while the app is closed.

**Relationships and intro paths (PRD §4.7, added 2026-12-15 by `../sprint-change-proposal-2026-12-15.md`)**

- FR-L34: The user records how two contacts are related, from one fixed list shared by the app, the import paths and the MCP server: knows, colleague of, classmate of, neighbour of, family of (symmetric); reports to, manages, mentored by, referred by, introduced by (directed, shown with inverse wording from the other side).
- FR-L35: A contact's profile lists their direct relations to other people from that contact's point of view. The user adds a relation (contact + type), ends one (kept in history) or deletes one entered by mistake. A relation appears on both profiles at once.
- FR-L36: The user marks and unmarks a contact as someone they know personally. Marked contacts are where intro paths start. Nothing is marked automatically.
- FR-L37: From a contact's profile the user sees up to five intro paths, each starting from a marked contact, at most four introductions long, with the first person named "ask first".
  - Only relations the user or an accepted proposal recorded.
  - Ranked by length, then relation type, then the first person's last interaction recorded by the user or an assistant (FR-L11).
  - No hidden-source signal and no inferred connection affects which paths appear or their order.
  - No path: the app says so and suggests marking people the user knows.
  - Within one second on 10,000 contacts.
- FR-L38: From an organisation's page, the same paths ending at the organisation's current employees.
- FR-L39: `find-path` gives an assistant the same paths and "ask first" as the app, for a person or organisation target, within AFE scope and redaction. `link-contacts` is served as a proposal the user accepts in the Suggestions view; assistants cannot end or delete relations.

### NonFunctional Requirements

The PRD has no numbered NFR section. These are derived from its gates, bounds and rules, and each one names its source. Product PRD NFRs still apply except the Gmail NFRs (PRD §8).

- NFR-CF1 (performance, FR-L12–L15): Name, phone and email lookups return in under one second on a graph of 10,000 contacts, with no model installed.
- NFR-CF2 (release gate SM-L1, bound to set): Time from first launch to a graph of the user's own contacts on a 500-contact address book, with no account sign-in. It is reached on onboarding step 1, in the graph pane.
- NFR-CF3 (release gate SM-L3): On an install with no model, the FR-L12–L14 lookup checks pass. Pass or fail.
- NFR-CF4 (release gate SM-L4, threshold to set): Plain-language query pass rate on the default model (`qwen3.5:4b-q4_K_M`, AD-29) against a fixed evaluation set built per Story 84.3's method.
- NFR-CF5 (release gate SM-L6 / FR-L9): The hidden-source walkthrough passes on a fresh and an upgraded install.
- NFR-CF6 (privacy and locality, FR-L22, FR-L25, PRD §5):
  - no hosted copy and no remote MCP endpoint;
  - nothing exposed to the network beyond what the user sends to their assistant;
  - local AI runs on the machine;
  - no cloud AI provider.
- NFR-CF7 (no data loss, FR-L10, FR-L21, FR-L27):
  - hiding and upgrading delete no graph data;
  - the embeddings model survives the generation-model deletion;
  - text typed into extraction is never lost on a setup state.
- NFR-CF8 (resilience, FR-L9, FR-L15, FR-L18): no AI or hidden-source dependency produces an error, an endless spinner or a blocked screen. Every AI entry point degrades to a named state.
- NFR-CF9 (accessibility): WCAG 2.1 AA on every new screen (UX-DR3, UX-DR64–UX-DR66, UX-DR71–UX-DR72).
- NFR-CF10 (i18n): every new user-facing string in `en` and `fr` through `useTranslation()`, with plural-aware counts (UX-DR67).
- NFR-CF11 (platform): macOS is the first target. Windows ships file import only (FR-L5). Windows host registration and plan gating stay unverified until the Q3 checklist runs on Windows (architecture Deferred).
- Post-release baselines, no target: SM-L2 onboarding completion, SM-L5 assistant connection. Counter-metrics: CM-L1 AI setup drop-off, CM-L2 stalled graphs, CM-L3 Windows drop-off. These need Q8 (telemetry or alpha reports) before they can be measured.

### Additional Requirements

**Starter template:** none. Brownfield. No setup-from-starter story.

**AD-29: one generation port, Ollama only** (FR-L17–L21, FR-L27, FR-L31, FR-L32, SM-L4)

- `AIProviderManager` with `OllamaProvider` is the only generation client and the only code that talks to Ollama. `LLMProviderRegistry` delegates to it or retires.
- Callers that move behind it: chat and chat extraction, `NLQueryService`, `LLMExtractionHelpers`, the `ai.useRegistryForDedup` path, `EntityExtractionService`, `DuplicationAnalysisService` (dedup LLM band) and `SenderClassificationService`.
- One constant module holds the base URL, the model tag, `num_ctx`, the `think` flag and the minimum Ollama version.
- `ai.mode` collapses to `ollama`. No cloud SDK. No `text-generation` pipeline, so the AD-14 child keeps embeddings only.
- Default model tag `qwen3.5:4b-q4_K_M`. Alternatives: `qwen3.5:9b-q4_K_M` (16 GB or more), or another installed model that supports tool calls and fits the floor. The choice is saved once in `ai.model`.
- Every request sends `num_ctx`. Queries and extraction send `think: false`.
- One status read, the only poller. Eight states: `os_unsupported`, `not_installed`, `not_running`, `ollama_outdated`, `model_missing`, `other_model_available`, `below_memory_floor`, `ready`.
  - Memory floor: 8 GB on Apple Silicon, 16 GB on Windows and other CPU-only machines.
  - A call that fails after `ready` reports as not-ready.
- When the status is not `ready`, generation features turn off, say why and link to setup.
- A dedup pair that needed the LLM band goes to review. It is never auto-merged and never marked `llm_verified`.
- CI gate: outside the port and the constant module, forbid `TextGenerationService`, `ai-sdk-ollama`, `ollama`, `@ai-sdk/*`, `'text-generation'` and the literal `11434`. Each generation service has a not-ready test.
- Evaluation story: confirms the SM-L4 threshold, the default tag and the minimum Ollama version. Uses PersonalFLOW tools, in EN, FR and DE, with `think: false`.
- AD-11 (implied): the Ollama localhost URL must pass `networkGuard.ts` / `NetworkAllowlistService`.
- Note: AD-29's eight states exceed FR-L18's table. The UX spines now cover `ollama_outdated` and `below_memory_floor` (PR #1138); FR-L18 in the PRD still lists neither (PRD follow-up).

**AD-30: one host-config writer** (FR-L33, FR-L24, FR-L25, FR-L6, FR-L22, FR-L31)

- The AD-26 host table gives each host its config file, server key `personalflow` and `--host` id.
  - ChatGPT desktop and Codex share one row, one id and one grant.
  - A CI snapshot rejects one file and key mapped to two ids.
  - Today's `AssistantHostId` union (69.3) has separate `codex-cli` and `chatgpt-desktop`. Resolved 2026-12-07: the shared row uses `codex-cli`; `chatgpt-desktop` stays in the union (label maps and audit records use it) but no host-table row maps a file to it.
- Entry and skills come from the AD-26 renderers (`mcpLaunchConfig.ts`, Skill Pack). The writer only places them. The translocation refusal applies.
- One writer, in main, does every write to an assistant's files, skills included. The renderer asks through typed IPC. "Connected" = AD-25 grant + the writer's own file check.
- Merge, never rewrite:
  - Claude JSON is parsed and merged; Codex TOML is edited as text, without running the `codex` CLI;
  - back up the original, write to a temp file and rename it into place;
  - idempotent: a second run gives the same file;
  - an existing `.mcpb` or plugin entry is detected and reported, not duplicated.
- Stable launch path: the installed app's stable executable, never a versioned or toolchain path.
- Launch re-check: on every launch, the entry of each host with an active grant is compared with the current render. A stale entry or missing command is rewritten, and the app says "restart the assistant". A host without an active grant never gets an entry back.
- Skills:
  - ChatGPT / Codex: copied into `~/.agents/skills/<name>/`, which Claude Code and the Desktop Code tab also read.
  - Claude Desktop: a guided step that saves the Skill Pack ZIP and points to Customize > Skills (code execution on).
- Results reported separately: server registered; skills installed, or "one step left" for Claude; restart the assistant. A retryable failure shows no manual steps.
- Consent: the one confirmation goes through the consent settings handler. It writes that host's AD-25 grant (read and propose, default redaction) and turns `mcp_enabled` on.
  - It never creates `legacy-unnamed`. The guided path must turn `mcp_enabled` on without going through `enableLegacyOnAgentAccess()` (`settingsHandlers.ts`), which narrows Story 71.3 decision A. Owner decision, 2026-12-07.
  - Re-registering keeps settings. The writer writes no consent state.
- Revoke removes the entry (owner decision, 2026-12-07):
  - Order: revoke the grant first, then the writer removes the PersonalFLOW entry and the copied skill folders.
  - Revoking ChatGPT or Codex disconnects both, and the confirmation says so.
  - Entries from the `.mcpb` or plugin and skills uploaded to Claude Desktop are not touched; the app shows where to remove them.
  - A failed removal keeps the grant revoked and offers a retry. The launch check removes leftovers for revoked hosts.
- Verified on macOS (Q3, 2026-12-07): Claude Desktop (regular chat and Code tab) and ChatGPT desktop (Free plan). Windows and plan gating are unverified. The release smoke test repeats the Q3 checklist.

**AD-31: hidden sources from one list** (FR-L7–L9, FR-L23, FR-L29, FR-L6, FR-L16)

- A build-time constant names Gmail, LinkedIn, calendar and Outlook. It is not a user setting; `PluginRegistry`'s `plugin.<name>.enabled` cannot override it.
- Every startup site reads it:
  - the composition root skips `onLoad`, so no schedulers start;
  - core handler groups (`linkedinTabHandlers`, `emailTagWorkflowHandlers`, …), OAuth callback routes, startup backfills and `loadExternalConnectors()` are not registered for those sources;
  - the AD-26 catalog and Skill renderers name no hidden source;
  - renderer routes, menus, empty states and prompts read the list through typed IPC.
- Code stays.
- CI boot test with the list active: no hidden channel family registered, and no catalog or Skill text names a hidden source.

**AD-32: one ordered upgrade runner** (FR-L28, FR-L21, FR-L17)

- Runs in main before the AD-25 consent backfill and other startup backfills. Each step has its own marker and is retried until it succeeds.
- Steps:
  1. `ai.mode` → `ollama`.
  2. Delete the bundled generation model by exact id. A test asserts the embeddings model survives.
  3. For each hidden source:
     - withdraw Consent via `ConsentService` (audited `consent_change`, reason `hidden_source_upgrade`) and mark its integration entities disconnected;
     - provider revoke as host-owned code (AD-8);
     - delete credentials by the keychain names in `oauth-core/providers.ts` across every `integration_id`.
     - Each sub-step is idempotent. Offline: still delete, and tell the user how to revoke.
  4. The FR-L28 dialog, once, then sealed.
- The runner never calls the AD-30 writer.
- Onboarding first: on an install that never finished onboarding, steps 1–3 run at once and the dialog waits.
- Onboarding state gets one reader, `UserService.getOnboardingStatus`; the raw SQL in `earlyHandlers.ts` moves into it. Old step numbers map to the new three-step flow.
- Needs a last-seen-version mechanism; none exists today (UX note e).

**Older ADs these stories must respect**

- AD-25: per-host `Consent` (`agent_host`) plus the `agent_host_grants` satellite.
  - Single writer: the consent settings handler. Single reader: the gate.
  - Gate order: `mcp_enabled` → grant → tool mode → profile, with cache invalidation on write.
  - An unknown host gets a disabled pending grant and `HOST_NOT_ENABLED`; this backs "Not connected yet" and "Needs your approval".
- AD-26: `mcpLaunchConfig.ts` and the catalog render every artefact, covered by a CI snapshot. `--host` and `--profile` are passed as arguments, never env. The host table lives here.
- AD-21, AD-22, AD-23, AD-24:
  - stdio proxy with typed errors (`LEDGER_NOT_RUNNING`, `MCP_DISABLED`, `HOST_NOT_ENABLED`); `start-personalflow` only on request;
  - one dispatcher;
  - agent writes are proposals in `ai_suggestions`, which feed the Suggestions view; merge and delete never run from a host.
- AD-3 / AD-4 / AD-5 / AD-6:
  - file I/O stays in main;
  - new channels go through `IPCHandlerFactory` with Zod, plus the allowlist, preload and contract snapshot in one change (`npm run validate:ipc`);
  - snake_case behind the bridge, camelCase in typed clients;
  - services throw, handlers return `ServiceResult`.
- AD-7: hidden-source skipping and the runner are wired in `src/core/composition/`, under the composition-root gate test.
- AD-16 / AD-28: every mutation (onboarding imports, entity disconnects) emits `kg:change` through `GraphChangePort` after commit. This also drives the FR-L32 live pane.
- AD-1 / AD-15: vCard and Apple Contacts imports land as entities and relations.
- AD-17: new tables, columns or seeded settings ship as migrations.
- AD-12: credentials via `src/utils/keychain.ts`.
- AD-13: no hidden-source text in Spotlight / App Intents.
- Conventions: i18n keys; `DialogDescription` on every dialog; stable React keys; sigma/graphology for the graph pane; no token or PII in logs.

**Dependencies on shipped Assistant Front-End work (do not redo)**

Done: 69.3 (catalog and `AssistantHostId`), 69.9 (Agent Access panel), 70.1/70.2/70.5/70.6 (socket, dispatcher, proxy, `start-personalflow`, tray), 71.2/71.3/71.4/71.6/71.8/71.9 (audit, per-host grants and approval, revoke and `AgentHostMatrix`, activity, limits, first-call notice), 72.1/72.4/72.5 (sensitive flag, redaction, `AgentReadScope`), 77.1–77.4 and 77.6 (proposal-first writes, Suggestions provenance, batch), and Epic 80 (GraphChangePort, live Inbox). `propose-contact` and `record-interaction` already ship. FR-L11 relies on them, not on 78.1.

AFE backlog stories this program needs or reshapes; decide each in epic design:

- 69.10 (per-host copyable snippets) and 69.11 (Skill from the catalog): prerequisites of FR-L24 and FR-L33. Either pull them into this program's build order with their keys kept, or withdraw them and re-scope the work here.
- 81.1 / 81.2 (skills content and recipe export): the subset installed at registration, filtered by AD-31.
- 82.1 (host matrix page) and 82.3 (connect-your-assistant onboarding step): superseded by FR-L24 / FR-L31 / FR-L33. 82.3's AC "LinkedIn paths unchanged" contradicts FR-L8. 82.2 (test connection) and 82.4 need an explicit keep-or-retire.
- 84.3: its method is reused for the AD-29 evaluation story. 84.1, 84.2 and 84.4 are deferred (PRD §5).
- 85.1 and 85.2 are superseded by FR-L7 / FR-L8; 85.4 is deferred by PRD §5; 85.5 is partly absorbed (in-app copy); 85.3 stays.
- 70.9 (Windows named pipe) is a hard dependency for any Windows assistant claim in FR-L24. Without it, Windows entries show "Not verified" or manual.
- Story rule (AFE): a story absorbed here is withdrawn and its number retired. Keys are never moved or reused.

**Readiness-gate actions this program must carry (2026-12-05 report)**

- Finding 1: every FR-L1–L33 traced to a story (FR Coverage Map).
- Finding 4: add an FR Namespacing row to `epics/index.md` (`FR-CF1`–`FR-CF33`).
- Finding 5: hand-edit tracker notes on `epic-8` (superseded, new work not a reopen), `epic-82` (reshaped), `epic-85` (FR-36 overridden; hiding moved here), `epic-84` (deferred; 84.3 method reused) and rows 69.10/69.11. Never regenerate the tracker.
- Findings 2 and 3 are closed on `dev` (#1131, #1133, #1135, #1136).

**Release-end checks**

- The FR-L9 / SM-L6 walkthrough on a fresh and an upgraded install.
- The Q3 checklist on macOS in the release smoke test.
- Windows registration stays deferred until the checklist runs there.

**Sequencing the spine states or implies**

1. AD-29 port, constant module and status read come before chat, NL queries, extraction, the dedup band, setup screens, step-2 local AI and the Ollama node. The forbidden-import gate comes last in that arc.
2. AD-31 list comes before AD-32 step 3, catalog and Skill filtering (before AD-30 copies skills), renderer surfaces and the CI boot test.
3. AD-32: step 1 before step 2; within step 3, consent and disconnect → revoke → delete; the dialog last. It runs before the AD-25 backfill.
4. Onboarding-status consolidation comes before the runner's onboarding-first logic and before the new three-step flow.
5. AD-30 needs the AD-26 host table and stable-path render, the Skill Pack render and the consent settings handler. Then come the confirmation, picker, completion statuses and assistant node.
6. Every mutation story emits through GraphChangePort. New IPC families register all mirrors in one change.

### UX Design Requirements

Sources: `DESIGN.md` (D) and `EXPERIENCE.md` (E) of `ux-PersonalFlow-2026-11-26`. Both are drafts, updated 2026-12-07 by PR #1138 (model name, offline, memory floor, the 11 inconsistencies resolved). Values tagged `[ASSUMPTION]` in the spines are rules until ruled otherwise.

**A. Tokens and foundations**

- UX-DR1 (D §Colors): Add colour tokens with dark twins.
  - `content-bg` #FBFBFF/#060E18, `nav-fg` #092C4C/#E4E9EE, `nav-fg-muted` #2F6B9D/#6BA3D6, `nav-active-bar` #C56F13/#F2994A, `status-track` #E4E9EE/#122338, `pill-border` #D7DCE4/#092C4C.
  - `offline-fg` #92400E/#FBBF24, `offline-bg` #FFFBEB/#301D15, `failed-fg` #D4183D/#F87171, `card` #FBFBFF/#0B1A2B, `icon-tile-bg` #D6E8F5/#122338, `success-fg` #15803D/#4ADE80, `success-bg` #DCFCE7/#0B2A1A.
  - Hero gradient stops `hero-from`/`-mid`/`-to`.
  - Tokens with no twin: `accent-orange` #F2994A, `accent-orange-fg`, `focus-ring` #3F88C5, `brand-mark-from`/`-to`.
  - Map to `--card`, `--accent`, `--color-success-*`, `--chart-3/4` and `--gradient-hero`. No new colour family. `badge-bg-dark` is never used for text.
- UX-DR2 (D): Graph mark tokens.
  - `graph-node` #3980BC/#6BA3D6, `graph-node-organisation` #328978/#44BBA4, `graph-ring` #092C4C (light only), `graph-edge` #092C4C/#E4E9EE.
  - Edges and placeholders are 1px at 55% opacity in light and 40% in dark, applied in code. No orange edge.
- UX-DR3 (D): Contrast conformance test for every pair in the contrast table, light and dark.
  - Targets: 4.5:1 for text; 3:1 for marks, icons, focus ring, field borders, step segments and graph marks.
  - Listed exceptions only: the "You" node fill and helper fill, whose ring carries contrast; the decorative borders.
  - Only the default palette ships on these screens until another passes.
- UX-DR4 (D): Typography in Rethink Sans on the 14px root.
  - `step-title` 28/600/1.2, `step-lede` 15/400/1.45, `step-count` 12/600 (0.08em, CSS uppercase), `row-title` 15/600, `row-detail` 13/400, `privacy` 14/500, `status-label` 12/600/1, `graph-label` 11/500, `graph-legend-count` 15/700, `graph-legend` 13/400, `graph-header` 13/400.
  - Nothing below 11px. Sizes scale with zoom. No truncation; minimum heights, not fixed heights.
- UX-DR5 (D): Radius, spacing and elevation.
  - Radius: sm 2, md 10, lg 12, xl 14, full.
  - Pane width 480, padding 44, minimum window width 1024, dialog margin 48, link minimum height 24.
  - Rhythm: 24px between the title block and the choices, 12px between rows.
  - The choice-row shadow pair, light and dark. No shadow on picker entries. Dialogs use the shadcn defaults.
- UX-DR6 (D): Every control shows a 2px `focus-ring` with a 2px offset. Standalone links have a hit height of at least 24px. Decorative elements are `aria-hidden`. At most one primary (orange) button per screen, and a dialog counts as its own screen. Orange is never used for text or status.

**B. Layout, zoom and platform**

- UX-DR7 (D/E): Onboarding runs outside the app shell, with no rail, top bar or palette.
  - A 480px left pane (`main`) and the graph pane takes the rest, with a 1px left border.
  - At 1024px the panes are 480 + 544. They never stack. No horizontal scroll.
- UX-DR8 (D/E): Footer height rule. When the content fits, the footer sits at the bottom. Otherwise it follows the content and the pane scrolls. The footer never covers content, and the focused control scrolls into view. The picker is the exception (UX-DR40).
- UX-DR9 (D/E): At 200% zoom every function stays available.
  - The left pane is `min(480px, 100vw)`.
  - When the graph pane would be under 320 CSS px, it is not drawn, and its header, legend and caption move to the end of the left column.
  - Dialogs are at most `min(value, 100vw-48px)` by `100vh-48px`, with the body scrolling.
- UX-DR10 (E, FR-L5): Platform comes from `utils/platform.ts`.
  - macOS: three choices, traffic-light clearance.
  - Windows: two choices (the Apple row is absent, not unavailable) and the native frame.
  - Each platform shows its own assistant list.
  - Shared strings say "this computer".
- UX-DR11 (D/E): Guides reopened from Settings render inside the shell.
  - Same 480px column, with no brand mark, graph pane, step indicator or Continue.
  - Back goes to Settings. The heading sits one level below the Settings heading.
  - They use the shell's live region and the same Ollama re-check.
  - The entry points are open (OQ10).
- UX-DR12 (D/E): Step changes have no transition. The graph fill is the only animation.

**C. Components**

- UX-DR13 (D/E): `onboarding-pane`.
  - Exactly one pane and one `step-title` per screen.
  - Order: brand mark and name, step indicator, title, one-sentence lede, content, footer privacy line (steps 1 and 3 only), 1px divider, navigation row.
  - Back: ghost button with a left chevron, bottom left.
  - Skip: underlined `nav-fg-muted` link with a 24px hit height, bottom right, steps 1 and 2 only.
- UX-DR14 (D): The brand mark is the shell's gradient `brand-mark` (22px, radius 6), `aria-hidden`, followed by "PersonalFLOW". Not the mock's solid tile.
- UX-DR15 (D/E): `step-indicator`.
  - The "Step n of 3" label above three 4px segments, 6px apart, radius 2.
  - Done: filled `nav-fg`. Current: `nav-active-bar`. Upcoming: hollow with a 1px `nav-fg-muted` outline.
  - Segments are `aria-hidden`, read-only and not navigation.
  - A guide adds no step: it shows the step it returns to ("Step 3 of 3" when opened from a step-3 tile).
- UX-DR16 (D/E, FR-L16, FR-L32): `graph-pane`.
  - Radial `--gradient-hero` background.
  - Header (`onboarding.graph.header`, "Your graph fills in as you go"), legend and caption are DOM text in `nav-fg`, inside a labelled region. They state the contact and organisation counts, the source, and the assistant or local-AI state.
  - The canvas is `aria-hidden`. The pane is not interactive and not in the tab order. No sample people.
- UX-DR17 (D/E): Graph pane states and motion.
  - Placeholder: the orange "You" node with a light-mode ring; dashed 1px outline nodes and edges; zero legend; caption "waiting".
  - Filling: batches replace placeholders with one transition of at most 300ms each. No loop or pulse, no layout between batches, redraw at most 3 per second.
  - 5-second cap anchored on the first contact: if a sync or import still runs 5 s after its first contact appeared, later batches appear without transition (WCAG 2.2.2).
  - Reduced motion: replace in one step, redraw at most once per second.
  - Filled, one-contact, step-1-skipped (placeholders persist) and final states.
  - The legend count is not a live region.
- UX-DR18 (D): Organisation nodes are at least 1.5× the contact diameter. Only organisations carry an 11px label, shown where it overlaps nothing, with priority by contact count. Labels are never truncated. Nodes, edges and the legend always render at 544px with about 500 contacts. Kinds are never told apart by colour alone.
- UX-DR19 (D/E, FR-L32): Helper node.
  - Drawn only when the assistant has "Worked", or is approved if set up by hand, or when Ollama is "Ready". Before that, the caption names what is being set up.
  - A pill holding the name, never truncated, with a `card` fill, a 2px `accent-orange` stroke and a 600-weight `nav-fg` label. A light-mode outer ring.
  - A normal 1px edge to "You". Its position is not fixed.
- UX-DR20 (D/E): `choice-row` structure and visual states.
  - A `card` container (not a button) with a 1px `pill-border`, `rounded.xl` and the row shadow.
  - Slots: primary `button` (44px icon tile, title, wrapping detail, chevron; minimum 72px); status (20px mark plus words); one 32px outline action as a sibling; note under a divider.
  - Visual states: default; hover (`nav-fg-muted` border); focus ring; pressed (`status-track`); In progress (no chevron, no hover); Done and Failed (chevron and hover kept, because they re-run; Failed has no red border); Unavailable (muted 500 title, dashed border, no shadow, reason in the note); Not connected yet and Needs your approval (chevron kept).
  - All rows have equal weight. None is preselected or recommended.
- UX-DR21 (E): `choice-row` semantics.
  - A `ul` labelled by the step title, rows as `li`. Name = title. `aria-describedby` = detail + status + note.
  - The action is the next tab stop.
  - In progress: `aria-disabled`, focusable, `aria-busy` on the `li`, and a progress element with a text value.
  - Done: re-runs, and a second sync reports only new contacts.
  - Failed: restarts, with "Try again", or "Open System Settings" when access was refused.
  - Unavailable: `aria-disabled`, never `disabled`.
  - Not connected yet: reopens the guide. Needs your approval: "Approve" with the name "Approve {name}".
- UX-DR22 (D/E): `privacy-line`.
  - A 20px shield or lock icon in `nav-active-bar` plus the sentence in `privacy` type and `nav-fg`.
  - Plain text that wraps: never a tooltip, box or disclosure.
  - The step-2 statement borrows this look but is the assistant row's note.
  - Steps 1 and 3 only. Never an absolute claim such as "Nothing is uploaded". Must be true in the current state.
- UX-DR23 (D/E): `setup-row`.
  - A 26px numbered `status-mark`, title, optional chip, muted detail, and at most one 32px outline button.
  - 1px dividers, no card.
  - Waiting title: muted, weight 500.
  - An `ol`, with `aria-current="step"` on the row in progress.
  - Rows update in place and never reorder. A row waiting on another says what it is waiting for.
  - Only Needs attention shows a visible chip word. The other states carry an `sr-only` prefix ("Done:", "Waiting:").
- UX-DR24 (D/E): `status-mark`, six states, each named in `onboarding.status.*` (en, fr).
  - Done: check, `success-fg`/`-bg`. In progress: number or turning ring, `content-bg` on `nav-fg`. Waiting: number in an outline. Needs attention: triangle, `offline-fg`/`-bg`. Failed: cross, `failed-fg` outline. Not available: slash-circle on `status-track`.
  - Forms: circle (26px or 20px) and pill chip (minimum 24px, icon plus words).
  - The mark is `aria-hidden` and the name is always text. Where a label is given, the label replaces the state name.
  - Label mapping: Done ← Connected, Supported, Ready. Needs attention ← Not verified, Manual setup, Not connected yet, Needs your approval. Not available ← Not set up.
  - The ring does not turn under reduced motion.
- UX-DR25 (D/E): `summary-tile`. A 36px icon tile, a result title, a 20px mark with words at the right of the title, a muted detail, and at most one 32px outline button. One column with 12px gaps, no card. Never styled as an error.
- UX-DR26 (D/E, FR-L3, FR-L26, FR-L5): `import-dialog`.
  - A shadcn Dialog over step 1, `min(880px, 100vw-48px)` wide, at most 80% of the window and `100vh-48px` tall, `card`, `rounded.lg`.
  - On Windows, export steps first.
  - A real "Choose files" button; drag and drop is never the only way.
  - `DialogDescription` and its own `role="status"` region.
  - Closing returns focus to "Import a file".
- UX-DR27 (D/E, FR-L28): `upgrade-dialog`.
  - One Dialog, `min(520px, 100vw-48px)`.
  - Title, one summary-tile-style line per applicable change, links to both guides (24px), one primary dismiss.
  - No "remind me later". Neutral styling for removals. `DialogDescription`.
  - Readable later from Settings: assumed, still open (OQ9).
- UX-DR28 (D/E, FR-L1, FR-L16): `empty-choices`. The step-1 rows in compact form (36px tile, no shadow, maximum width 480px, centred), with the same slots, states and labels. Shown only when no contact exists; a search with no results keeps its own message.
- UX-DR29 (D/E, FR-L24): `assistant-picker`.
  - Compact entries (no tile or shadow, 12px gaps, minimum 56px).
  - Name in `row-title`, the "what it needs" detail line inside the button (Manual setup adds "set up by copying the setup in"), a chevron when the entry can be picked.
  - Status: Supported, Not verified, Manual setup or Connected. At most one action.
  - The note holds only the "not tested" line, for any untested assistant whatever its label; shown only on the focused or picked entry, elsewhere in the description.
  - "Manual setup" wins over "Not verified".
- UX-DR30 (D/E, FR-L25, FR-L33): `confirm-dialog`.
  - A Radix AlertDialog using the `RevokeHostDialog` primitives (`AgentHostMatrix.parts.tsx`), `min(480px, 100vw-48px)`.
  - `AlertDialogDescription asChild`, wrapping a lede and a list of 16px icon items. Notice items use the `offline-fg` triangle.
  - The description is visible, complete and scrollable.
  - Buttons: outline Cancel, then primary. Initial focus on Cancel.
  - Never stacked over another dialog.
- UX-DR31 (D/E, FR-L24, FR-L33): `copyable-setup` replaces the picker.
  - Reuses `CopyableSnippet` (`MCPSettingsSection.parts.tsx`) unchanged: "Copy" turns into "Copied" for 2 seconds, with name key `settings.integrations.mcp.copySnippetLabel`.
  - Order: title; Codex notice (ChatGPT desktop); numbered steps (naming Cursor and LM Studio as examples for Other); snippet plus the Skill Pack install command; skills link; status line ("Not connected yet", later "Needs your approval" plus "Approve").
  - The "not tested" line for any untested assistant (Not verified, or Manual setup over an untested one).
  - "Copied" is announced through the onboarding live region.
- UX-DR32 (D/E, FR-L4): `contact-form` inside step 1.
  - "Back to choices" at the top; `Esc` does not trigger it.
  - Visible labels; "required" as a word plus `aria-required`. 1px `nav-fg-muted` field border.
  - Submit validation: 2px `failed-fg` border, `aria-invalid`, one error line linked by `aria-describedby`, focus on the first invalid field.
  - Save failure: a `role="alert"` above the buttons, values kept.
  - Buttons: Save; after saving, "Add another" (outline) and "Back to choices". Continue with the count lives in the footer only.

**D. Screens and states**

- UX-DR33 (E, FR-L1): Step 1 at `/welcome`.
  - Three or two equal rows. On Windows the import row carries an export pointer in its note.
  - Footer: privacy line, no Back. Skip until a contact is stored, then a primary Continue labelled with the stored count from any source.
  - Continue appearing takes no focus. Step 1 never advances by itself.
  - `/onboarding/gmail` and `/onboarding/linkedin` are unreachable. The existing completion gate stays.
- UX-DR34 (E, FR-L2): Apple Contacts states, each an AC.
  - Not started, then consent dialog (decline returns to the choices), then the `notDetermined` system prompt.
  - Refused: Failed, explanation, "Open System Settings", polite announcement. Restricted: Failed with explanation, no action.
  - Syncing: In progress with a running count while the graph fills.
  - Synced: Done with the count, and Continue appears. Synced zero: Done with zero, no Continue.
  - Sync failed: Failed, reason, "Try again"; contacts already arrived stay; assertive announcement.
  - Returning from a prompt or System Settings puts focus on the row.
- UX-DR35 (E): Returning to step 1 (Back, or relaunch before completion) shows the choices, the real graph and Continue with the count. Rows from an earlier session are idle; rows used in this session keep "Done".
- UX-DR36 (E, FR-L4): Create-a-contact flow.
  - Open: focus on the first field.
  - Errors: per-field messages, focus on the first invalid field.
  - Saved: a focused "contact added" line, "Add another" next (clears the form and focuses its first field), "Back to choices", Continue with the count. The contact and its organisation appear in the graph. One announcement.
  - Save failed: an alert above Save, values kept.
  - "Back to choices" returns focus to the row.
- UX-DR37 (E, FR-L3, FR-L26, FR-L5): Import dialog states.
  - Choose: Windows export steps for Outlook, Outlook.com, Google and iCloud first; "Choose files" plus drop; one CSV or one or more vCards.
  - Wrong type: inline message announced in the dialog region.
  - CSV: existing mapping, validation and duplicate options. vCard: list of chosen files, then duplicate options.
  - Importing: progress announced at most every 25%. Closing is not offered, and the dialog says why. `Esc` never acts silently.
  - Report: added, merged and skipped; unrepresentable entries named in a real list; photos and groups not imported.
  - Partly unreadable: every skipped entry named.
  - Failed: reason and "Try again", assertive.
  - Closed before importing: no change.
  - After the report, the graph shows the imports and Continue appears.
- UX-DR38 (E, FR-L31, FR-L18, FR-L22): Step 2 at `/onboarding/ai`, title "Ask your contacts".
  - Two equal rows. The assistant row's privacy statement sits first in the DOM, as the control's description, never its name.
  - No footer privacy line. Back goes to step 1. Skip while no row shows a status; Continue from the moment one does.
  - Assistant row states: available; "Connected" naming it (skills failed: Needs attention, "Connected; skills not added"); "Not connected yet" (hand setup); live change to "Needs your approval" with "Approve", announced once; approved, then focus on the status.
  - Ollama row states: available; "Ready" with the model in use, or In progress with the FR-L18 state name; OS too old or below the memory floor, unavailable with the reason.
  - The other row stays pickable after a guide.
- UX-DR39 (E, FR-L24): Assistant guide at `/onboarding/assistant`, picker screen.
  - Entries: Claude Desktop; ChatGPT desktop (one entry and one consent with Codex); "Other assistant" last. Cursor and LM Studio are not entries.
  - Plan wording follows Q3: Free works on macOS as of 2026-12-07, so no plan requirement is stated.
  - Routing: Supported or Not verified → confirm; Manual setup or Other → copyable setup with no dialog; Connected → result rows.
  - One can't-connect line: `onboarding.assistant.cannotConnect`, or `cannotConnectWithDesktop` if ChatGPT desktop fails verification.
  - Focus goes to the guide title on open.
- UX-DR40 (D/E): Picker height exception.
  - Footer and divider pinned to the bottom, the list scrolling above, the focused entry scrolled into view.
  - A one-line lede and Other detail. At most one "not tested" note.
  - Test at a 716px window height (watch French wrapping).
- UX-DR41 (E, FR-L33, FR-L25): Confirm dialog, connect mode.
  - "Connect {name}?" / "Connect".
  - Items in order: rights (`onboarding.assistant.confirm.rights`, propose-only wording); configuration change; skills added; the global-switch sentence if the switch is off; the Codex sentence for ChatGPT; "not tested" if Not verified.
  - Confirming grants one record (shared for ChatGPT and Codex). Cancel or `Esc` changes nothing and returns focus to the entry.
  - No separate consent dialog before it. Shown even when access is already on.
- UX-DR42 (E/D): Registration results.
  - In progress on the entry.
  - Worked: Done "Connected" plus Done "Skills added" with the detail and an underlined skills link (open icon, 24px). The helper node appears. Continue turns primary.
  - Skills failed: Connected plus Failed skills with the reason and "Try again".
  - Focus goes to the first result or the failure. Already connected shows the results directly.
  - Claude Desktop shows its "one step left" skills guidance (AD-30).
  - Where the skills link opens is open (OQ3).
- UX-DR43 (E/D): Retryable failure layout.
  - One Failed setup row: title, reason and what still works, "Try again". Below it, the link "Set up local AI with Ollama instead". The footer reads "Continue without AI", outline.
  - No manual steps, no red tint. Assertive announcement. "Assistant not found" is a failure with its own reason.
  - Manual-setup entries never reach this layout.
- UX-DR44 (E, FR-L24, FR-L33): Copyable setup flow.
  - Opened from Other or Manual setup, in onboarding and Settings. It changes nothing and grants nothing.
  - Focus on its heading; "Back to the list" returns focus to the entry. Continue offered.
  - The ChatGPT manual steps open with `manualSetupCodexNotice`.
  - The status moves from Not connected yet to Needs your approval.
- UX-DR45 (E, FR-L24, FR-L33): First connection and approval.
  - A hand-set-up assistant appears pending in Settings with Enable or Ignore, and has no access until approved.
  - Approval mode of `confirm-dialog`: "Approve {name}?" / "Approve"; rights; the global-switch sentence if needed; the Codex sentence. No configuration or skills items.
  - Approve paths: the step-2 row, the step-3 tile, Enable in Settings.
  - Focus goes to the resulting status; Cancel returns it. Ignore revokes.
  - Announcements `announce.needsApproval` and `announce.approved`, with no repeat for the same state.
- UX-DR46 (E): Settings "What assistants may do" (`AgentHostMatrix`):
  - Enable on a pending host opens the approval dialog.
  - Ignore and Revoke are unchanged in the UI.
  - Revoking one assistant keeps the others.
  - Revoke now also removes that host's config entry and copied skills (AD-30, owner decision), and the confirmation says so, including the shared ChatGPT/Codex effect.
  - The global switch stays where it is.
- UX-DR47 (E/D, FR-L18): Local AI guide at `/onboarding/local-ai`. Three setup rows (install, start, model), with the per-state table as ACs:
  - Not installed: install In progress, ollama.com named as text; the other rows Waiting.
  - Not running: start shows Needs attention ("Not running"), saying contacts work without it.
  - Ollama outdated (`ollama_outdated`): install Needs attention (update from ollama.com), start Done, model Waiting.
  - Model missing: model In progress, naming `qwen3.5:4b-q4_K_M`.
  - Other model present: Needs attention naming the model found, with one action "Use this model".
  - Ready: all Done, naming the model; the Ollama node appears; Continue turns primary.
  - Checking: last known state, no flash back. First check: Waiting.
  - "Check again" (one 32px outline under the list) everywhere except Ready. Back and Continue are never blocked.
  - Focus follows a ticked row's action as specified.
  - The first column maps each row to its AD-29 status. Offline: the install and model rows add "needs an internet connection"; nothing else changes.
- UX-DR48 (E, FR-L18): OS too old for Ollama (`os_unsupported`) or below the memory floor (`below_memory_floor`: 8 GB Apple Silicon, 16 GB Intel Macs and Windows): one statement everywhere (the reason, no install guidance). The unavailable step-2 row. In Settings, the upgrade dialog and the step-3 tile, the statement replaces the rows and any setup link.
- UX-DR49 (E/D): Model name. Rows name the model by tag: `qwen3.5:4b-q4_K_M` to get, the model in use (`ai.model`) once ready, a found model as found. The tag is interpolated from AD-29's constant module, never in i18n values. The mock's dashed tag is not a style.
- UX-DR50 (E, FR-L18): Live re-check every 3 seconds while a guide is visible and focused, paused otherwise, the same in Settings. It reads the single AD-29 status. Automatic checks announce only a state change, in one sentence. "Check again" always answers, saying "No change" plus the state when nothing changed.
- UX-DR51 (D/E): Continue on a guide.
  - Always present and enabled, going to step 3.
  - Outline until a result, then primary. After a failure: outline "Continue without AI".
  - No Skip. Back returns to the opener (step 2, or step 3 from a tile). No Continue in Settings.
- UX-DR52 (E/D, FR-L6): Step 3 at `/onboarding/complete`, "Setup complete".
  - `OnboardingComplete.tsx` is rewritten (it renders LinkedIn today).
  - Three tiles, then primary "Open the graph" and outline "Open contacts"; either completes onboarding. Back goes to step 2.
  - Contacts tile: In or Skipped.
  - Assistant tile: Connected; skills not added (Needs attention, "Connect an assistant"); hand setup not connected (hint to Settings); connected not approved ("Approve {name}"); not set up.
  - Local AI tile: Ready (model in use by tag, chat inside PersonalFLOW); Started (FR-L18 state, "Set up local AI"); not set up; not available.
  - Live tile updates, each announced once. Distinct button labels (`summary.connectAssistant`, `summary.setUpLocalAi`).
  - A guide opened from a tile returns to step 3.
- UX-DR53 (E, FR-L28): Upgrade dialog content.
  - One entry per applicable row: hidden source connected; offline-revoke variant; LinkedIn paired; bundled-model user (link to the local AI guide); too-old or below-memory-floor system (no link); onboarding already completed (links to both guides; re-register for the skills offered in Settings).
  - An install that never completed onboarding sees onboarding first; the dialog comes on the first in-shell screen, without the "completed" entry.
  - Focus: title on open, main heading on close, guide title when a link is followed.
  - Shown exactly once, using the last-seen-version mechanism.
- UX-DR54 (E, FR-L1): Empty contacts list at `/contacts` uses `empty-choices`.
  - Sync runs in place. Import goes to `/import-contacts` with the dialog's states and the Windows hints. Create uses the app's existing create entry.
  - The table's hard-coded "no results" in `ui/VirtualizedDataTable/index.tsx` becomes an i18n key.
- UX-DR55 (E, FR-L16): Empty graph at `/network` uses `empty-choices`, with no hidden-source link. Unrelated contacts are drawn, not treated as empty.
- UX-DR56 (D/E, FR-L29): Empty Suggestions pending tab: a muted icon, a title and a sentence saying proposals from a connected assistant appear here. No mailbox scan and no hidden-source offer. Other tabs keep today's empty states.
- UX-DR57 (E, FR-L26, FR-L5): `/import-contacts` accepts vCard (`CSVUploadZone.tsx` is CSV-only today), with the same states as the dialog and the Windows export steps at the top.

**E. Interaction patterns**

- UX-DR58 (E): Footer matrix.
  - Step 1: no Back; Skip until a contact exists, then Continue with the count.
  - Step 2: Back; Skip, then Continue.
  - Onboarding guide: Back to the opener; no Skip; Continue always.
  - Step 3: Back only.
  - Settings guide: Back only.
  - Back never undoes work.
- UX-DR59 (E/D, FR-L31): Privacy sentences by state.
  - Step 1, and step 3 with no assistant: contacts stay on this computer.
  - Step 3 with an assistant: names it, says it can read the contacts, and says what it reads goes to its provider.
  - Step 2 assistant row: contacts stay on this computer unless an assistant reads them; that goes to its provider.
  - No sentence may become untrue. The exact wording is open (OQ1, Q8).
- UX-DR60 (E): Dialogs trap focus, close on `Esc` and return focus to the opener. They stack at most one level: consent, import and confirm never stack.
- UX-DR61 (E): Focus table. Focus never drops to the body.
  - On a step or guide change, focus goes to the `h1` (`tabindex="-1"`).
  - Every row of the E §Focus table is an AC: form transitions, returns from prompts, import close, setup-row tick, registration end, confirm cancel and approve, copyable open and back, upgrade dialog.
  - Continue appearing, status changes and the graph fill take no focus.
- UX-DR62 (E):
  - The `h1` starts with an `sr-only` "Step n of 3:".
  - Document title: "Step 2 of 3: Ask your contacts — PersonalFLOW".
  - Tab order: row primary then action, form fields, "Check again", Back, Skip or Continue. The graph pane is not in the order.
- UX-DR63 (E): Nothing is hover-only. Hit targets are at least 24×24, including Skip, the skills link and the upgrade links.

**F. Accessibility and live regions**

- UX-DR64 (E): One polite onboarding live region, always mounted, outside the shell. Settings guides use the shell's region. Each progress dialog has its own `role="status"`.
- UX-DR65 (E): One message per outcome, a count plus the next step (e.g. "512 contacts added from Apple Contacts. Continue is available."). No announcement for marks, Continue, Approve or individual nodes. Progress at most every 25%. Polite by default; assertive only for failures the user did not cause. One "Copied" per copy.
- UX-DR66 (E): WCAG 2.1 AA floor.
  - Shape as well as colour for every status.
  - Unavailable shown by words and a reason, not dimming.
  - Every dialog has a title and a `DialogDescription`. Icon buttons have `aria-label`.
  - No nested buttons.

**G. i18n, copy and language**

- UX-DR67 (E): i18n namespaces with `en` and `fr` values: `onboarding.steps|contacts|ai|assistant|localAi|summary|graph|status.*`, `import.exportHints.*`, `upgradeNotice.*`, `emptyChoices.*`.
  - Every named key listed in E §Proposed i18n keys.
  - Plural-aware counts, including the French rules for 0 and 1. No sentences built from fragments.
  - The file-chooser and "no results" strings move to keys.
- UX-DR68 (E): Voice rules.
  - Count and report, never cheer. Errors say what still works.
  - One name per state. Glossary terms only (Assistant, Local AI, Suggestions view, organisation).
  - "Has not been tested with PersonalFLOW". The copy says PersonalFLOW does not install or start Ollama.
  - "Skip", not "Skip for now". "PersonalFLOW" exactly. No duplicate button labels on one screen.
- UX-DR69 (E, FR-L23, FR-L28, FR-L5): No onboarding or empty screen names Gmail, the LinkedIn extension, calendar or Outlook sync. Exceptions: the upgrade dialog, and the Windows export hints (which name Outlook, Outlook.com, Google and iCloud as apps to export from). Skill text names no hidden source.
- UX-DR70 (E note y): Update the stale `settings.integrations.mcp.consent.description` and `.changesWrite` (en.json) to the read-and-propose wording.
- UX-DR71 (E notes t): `<html lang>` follows the chosen language live; `index.html` is fixed to `en` today. A labelled language control stays reachable on step 1 (placement is OQ11). Options are written in their own language with a `lang` attribute.
- UX-DR72 (E/D): The screens follow the app text-size setting if one exists. Nothing in the left column is clipped or truncated.

**Owner rulings on step 1 (2026-12-07)**

1. FR prefix: accepted. Outside this file, cite FR-CF1–FR-CF33 (row to add to `epics/index.md`).
2. Model name: stories and UI copy name the model (`qwen3.5:4b-q4_K_M`, AD-29) instead of "the recommended model".
3. Offline: being offline never blocks onboarding. Steps that need the network (model download, a host's install page) show their state and let the user carry on; the rest of onboarding completes offline.
4. DESIGN/EXPERIENCE inconsistencies: resolved in the `bmad-ux` update of 2026-12-07 (PR #1138), with rulings 2 and 3, plus: `below_memory_floor` shown like a too-old system, and Done/Failed rows keep the chevron because they re-run.

**Open UX items that affect stories** (to resolve in epic design or carry as story notes)

- OQ3: where the skills link opens. OQ5: closing the import dialog mid-import. OQ6 and visual item 3: helper and "You" nodes outside onboarding. OQ9: where the upgrade content stays readable. OQ10: Settings entry points for the guides. OQ11: language control placement. OQ16: install row as a browser link. OQ1 and Q8: exact privacy sentences. OQ17: mock-tagged rules and strings await confirmation.
- Visual items open in DESIGN: 1 (dark ring), 2 (density at about 500 contacts), 4 (dark contact node `#6BA3D6` vs `--chart-3` `#60A5FA` on dev), 5 (screens not drawn) and 6 (other palettes).
- The 11 DESIGN/EXPERIENCE inconsistencies, the model name, offline and the memory floor were resolved by the `bmad-ux` update of 2026-12-07 (PR #1138); the UX-DRs above already reflect it.
- PRD follow-up: FR-L18 lists neither `ollama_outdated` nor `below_memory_floor`.

### FR Coverage Map

Outside this file, cite FR-Ln as FR-CFn. A suffix marks an FR split across two epics.

- FR-L1: Epic 93 - step 1 offers only the allowed sources; skip; empty-state choices
- FR-L2: Epic 93 - Apple Contacts sync on step 1 with Continue and count
- FR-L3: Epic 90 (engine and `/import-contacts`) and Epic 93 (onboarding import dialog)
- FR-L4: Epic 93 - create a contact inside step 1
- FR-L5: Epic 90 (hints on `/import-contacts`) and Epic 93 (step 1 pointer and dialog hints)
- FR-L6: Epic 93 - "Setup complete" summary
- FR-L7: Epic 89 - Gmail hidden
- FR-L8: Epic 89 - LinkedIn extension, calendar, Outlook hidden
- FR-L9: Epic 89 (inventory and CI boot test); release walkthrough in Epic 94
- FR-L10: Epic 89 - hidden-source data kept and editable
- FR-L11: Epic 89 - "Last contacted" from user and assistant interactions only
- FR-L12: Epic 90 - name search without a model
- FR-L13: Epic 90 - phone search, any formatting
- FR-L14: Epic 90 - email search
- FR-L15: Epic 90 - deterministic results first, AI beside them
- FR-L16: Epic 90 - graph without model or hidden sources; empty state
- FR-L17: Epic 91 - Ollama is the default
- FR-L18: Epic 91 - eight AD-29 states at every AI entry point; local AI guide
- FR-L19: Epic 91 - plain-language questions answered locally (SM-L4)
- FR-L20: Epic 91 - in-app chat on local AI
- FR-L21: Epic 91 (bundled path unreachable) and Epic 94 (model deleted on upgrade)
- FR-L22: Epic 92 - graph stays the single copy; connecting optional
- FR-L23: Epic 89 (no hidden-source text in tools, catalog, skills) and Epic 90 (assistant lookups match deterministic search)
- FR-L24: Epic 92 - assistant picker and copyable setup
- FR-L25: Epic 92 - ChatGPT desktop with Codex, one consent
- FR-L26: Epic 90 - vCard import
- FR-L27: Epic 91 - extraction keeps what was typed when AI is not ready
- FR-L28: Epic 94 - upgrade handling and one dialog
- FR-L29: Epic 89 - Suggestions view without mailbox scan
- FR-L30: Epic 92 - relayable message when the app cannot serve
- FR-L31: Epic 93 - step 2 "Ask your contacts"
- FR-L32: Epic 93 - live graph pane with helper nodes
- FR-L33: Epic 92 - one-confirmation registration, skills, per-assistant revoke
- FR-L34: Epic 95 - one person-to-person vocabulary
- FR-L35: Epic 95 - relations on the contact profile
- FR-L36: Epic 95 - "I know them"
- FR-L37: Epic 95 - intro path to a person
- FR-L38: Epic 95 - intro path to someone at an organisation
- FR-L39: Epic 95 - assistants find the same paths and propose relations

## Epic List

Dependencies: Epics 89, 90 and 91 can start in parallel; stories that cross them: Story 91.5 needs Story 90.4 (the shared deterministic matcher), and Stories 91.9 and 92.4 need Story 90.7 (shared setup building blocks). Epic 92 needs 89 (hidden-source list filters the skills). Epic 93 needs 90, 91 and 92. Epic 94 needs 89, 91 and 93 (onboarding status reader). Epic 95 (added 2026-12-15) needs only shipped work and runs in parallel with Epic 94. No epic needs a later one.

AFE backlog dispositions (approved with the epic list, 2026-12-07): 69.10 and 69.11 are withdrawn and absorbed into Epic 92, numbers retired; 82.1 and 82.3 are superseded by Epics 92 and 93; 85.1 and 85.2 are superseded by Epic 89; 84.3's method is reused in Epic 91; 70.9 stays in its AFE epic as an external dependency for any Windows assistant claim. 82.2 (test connection) is retired, covered by Stories 92.5 (results) and 92.10 (relayable messages); 82.4 (first prompt, watch a proposal land) stays in the AFE backlog for after this release (owner, 2026-12-07). The shared ChatGPT/Codex host id is `codex-cli` (owner, 2026-12-07; Story 92.1).

### Epic 89: Only the sources this release supports

File: [epic-89-only-supported-sources.md](./epic-89-only-supported-sources.md) (6 stories)

Users see no Gmail, LinkedIn extension, calendar or Outlook anywhere and get no error or dead offer from them. Everything those sources imported stays in the graph and stays editable, and "Last contacted" reflects only what the user or an assistant recorded.
**FRs covered:** FR-L7, FR-L8, FR-L9, FR-L10, FR-L11, FR-L23 (hidden-source text), FR-L29

### Epic 90: Contacts in and found without any AI

File: [epic-90-contacts-without-ai.md](./epic-90-contacts-without-ai.md) (8 stories)

Users import vCards as well as CSV, from the contacts page with Windows export hints, and find any contact by name, phone in any formatting, or email within one second on 10,000 contacts. The graph and its empty state work with no model.
**FRs covered:** FR-L3 (engine), FR-L5 (`/import-contacts`), FR-L12, FR-L13, FR-L14, FR-L15, FR-L16, FR-L23 (lookups), FR-L26

### Epic 91: Local AI through Ollama

File: [epic-91-local-ai-through-ollama.md](./epic-91-local-ai-through-ollama.md) (11 stories)

Users who want AI run it on their own machine. Chat, plain-language questions and extraction work through Ollama; every AI entry point shows a clear state instead of an error; the guided local AI setup is reachable from Settings.
**FRs covered:** FR-L17, FR-L18, FR-L19, FR-L20, FR-L21 (path unreachable), FR-L27

### Epic 92: Connect an assistant in one confirmation

File: [epic-92-connect-an-assistant.md](./epic-92-connect-an-assistant.md) (10 stories)

Users connect Claude Desktop or the ChatGPT desktop app with one confirmation and no hand editing, with the skills added. Any other assistant gets a copyable setup and is approved at its first connection. Revoking one assistant removes its entry and leaves the others working.
**FRs covered:** FR-L22, FR-L24, FR-L25, FR-L30, FR-L33

### Epic 93: A first run that shows your own graph

File: [epic-93-first-run-own-graph.md](./epic-93-first-run-own-graph.md) (10 stories)

New users bring in contacts by Apple sync, file import or the contact form and watch the graph pane fill with their own contacts; step 2 lets them ask their contacts through an assistant or Ollama; step 3 says what was imported and set up and where to ask.
**FRs covered:** FR-L1, FR-L2, FR-L3 (onboarding dialog), FR-L4, FR-L5 (onboarding), FR-L6, FR-L31, FR-L32

### Epic 94: Upgrade without surprises

File: [epic-94-upgrade-without-surprises.md](./epic-94-upgrade-without-surprises.md) (6 stories)

Existing users open the upgraded app and are told once what changed: hidden sources stopped, revoked and their credentials deleted with data kept; AI moved to Ollama and the bundled model deleted; assistants already connected keep working.
**FRs covered:** FR-L21 (deletion on upgrade), FR-L28

### Epic 95: Who knows whom, and who can introduce me

File: [epic-95-who-knows-whom-and-intro-paths.md](./epic-95-who-knows-whom-and-intro-paths.md) (7 stories). Added 2026-12-15 by `../sprint-change-proposal-2026-12-15.md`.

Users record how their contacts are related from one shared list of types, see each relation on both profiles, mark the people they know personally, and ask how to reach a person or someone at an organisation, getting ranked paths that name whom to ask first. Assistants get the same paths and may propose relations for the user to accept.
**FRs covered:** FR-L34, FR-L35, FR-L36, FR-L37, FR-L38, FR-L39

## Epics and Stories

Sharded on 2026-12-07 into one file per epic (linked above). Edit the stories there, not here.
