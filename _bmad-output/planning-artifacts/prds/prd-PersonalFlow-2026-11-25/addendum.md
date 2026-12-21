# Addendum: Contact-Focused Release

Downstream material for architecture, UX and epics. Not requirements. Code references were first gathered on 2026-11-25 from a checkout of `chore/bmad-manifest-refresh` that was 124 commits behind `dev`. On 2026-11-26 they were re-checked against `dev`: every cited path exists there, the onboarding cards, completion page, routes, Suggestions scan and the AI provider, search, plugin-registry and Outlook code are as described, and §D was corrected for the MCP proxy. Line-level details in files that changed on `dev` (onboarding pages, command palette, Apple Contacts plugin, settings pages) should still be re-checked before use. The §A reused-screens paragraph and §G were added on 2026-12-05 and were not re-checked against code. Paths that start with `pages/`, `components/` or `layout/` are relative to `src/renderer/src/`.

## A. Where the hidden features surface today

**Onboarding** (`src/renderer/src/pages/Welcome.tsx`): cards in order are Connect Gmail (badged "Recommended"), LinkedIn extension, Add first contact, Skip. No platform check. Routes `/onboarding/gmail`, `/onboarding/linkedin`, `/onboarding/manual`, `/onboarding/complete` in `layout/AppRoutes.tsx`. `OnboardingComplete.tsx` is Gmail-centric (stats and "connect Gmail" next steps). Apple Contacts and CSV import are not reachable from onboarding.

**Reused screens in the FR-L9 walkthrough** (added 2026-12-05, UX review F22). The new onboarding rewrites `pages/onboarding/OnboardingComplete.tsx`, which today imports `LinkedInIcon` and renders LinkedIn capture stats. It reuses the Apple Contacts consent flow (`components/settings/panels/AppleContactsWelcomeModal.tsx`, opened from `IntegrationsPanel.tsx`) and the manual contact form (`pages/onboarding/ManualOnboarding.tsx` today, shown inside step 1 under FR-L4). The release-time inventory must walk all three.

**Gmail entry points in the renderer**

- Settings → Integrations: card listed unconditionally (`pages/settings/integrationServices.ts`), `IntegrationsPanel.tsx`, `IntegrationCard`, `IntegrationDetailDialog`, `components/integrations/GmailScan/*`, `GmailDisconnect/*`, `components/settings/privacy/IntegrationConsent*`.
- Suggestions view (`SuggestionsInbox` in code; stays visible under FR-L29): starts a Gmail scan by itself when empty and on refresh (`components/suggestions/useSuggestionsInbox.ts`).
- App level: `App.tsx` (`useGmailOAuthCompleted`), the `OAuthCallback` page, activity type `gmail_scan` (`components/activity/activityConstants.ts`).
- Unmounted, already dead: `components/AIAssistant/AIAssistantPanel.tsx`, `GmailSyncPanel.tsx`, `ContactIntelligence/*`.
- Not present in: command palette, navigation, contact detail tabs, dashboard, graph.

**Backend off-switch.** `src/plugins/core/PluginRegistry.ts` skips a plugin whose setting `plugin.<name>.enabled` is false; default is enabled; no UI reads it. Plugins registered in `src/electron/initialization/integration-services.ts`: gmail, linkedin, apple-contacts, calendar, outlook. Disabling the Gmail plugin removes the `gmail:*` channels and the generic data-source scan handlers, which only GmailPlugin registers. The renderer surfaces above stay visible and would call unregistered channels, so hiding the entry points is mostly frontend work; the upgrade path (FR-L28) and the Suggestions view (FR-L29, §F) add backend work. `src/shared/featureFlags.ts` holds only `CLOUD_AI_PROVIDERS_ENABLED=false`.

**Background.** No periodic Gmail scheduler. `consent-backfill.ts` touches Gmail. `DuplicateScanDeepGmail.maybeRunDeepGmailScan` runs before a duplicate scan only when flagged and Gmail is connected.

**Signals fed by Gmail.** `contact_interactions` and `entities.last_interaction_at` (also fed by calendar) are read by `EngagementSuggestionService`, `GapAnalysisService`, the NL-query filter `last_interaction_before_days` and suggestion recency scoring. `EmailMetadataTagWorkflow` (tag linking) and `JobChangeHintService` ride the Gmail pass. The graph does not use email data: edge weight comes from relation type; inferred edges come from calendar co-attendance behind an experimental flag.

**Other integrations.** Apple Contacts: `src/plugins/apple-contacts/*`, darwin-only in both plugin load and settings card, consent dialog plus `AppleContactsWelcomeModal`. Outlook: `src/plugins/outlook/*`, Graph OAuth with `Contacts.Read`, manual sync, requires the user's own Azure app client ID, card always listed. CSV import: `/import-contacts`, entered only from the contacts page Import button. vCard exists today for export only (`components/export/*`, `ContactTable/BulkExportDialog.tsx`); there is no vCard import, so FR-L26 is new work. Epic 82 mentions a "vCard import stub" as a quick win outside its program.

## B. Windows local contacts (research, 2026-11-25)

- The WinRT contact store (`Windows.ApplicationModel.Contacts`) requires package identity; Microsoft's current People documentation scopes it to packaged apps and positions it for apps contributing their own contacts, not reading everyone's. An unpackaged Electron app would need a sparse package and a native helper.
- The People app reached end of support on 2024-12-31. The legacy `%USERPROFILE%\Contacts` API is marked "do not use".
- A typical user's contacts live in the account behind new Outlook (Outlook.com, Microsoft 365, Gmail). A local read returns little.
- Low-effort local paths: CSV export from new Outlook, classic Outlook and Outlook.com; vCard from iCloud and Google. Outlook exports vCards one contact at a time only. Classic Outlook COM is a shrinking target.
- Not verified: behaviour of the store API in an unpackaged process on current Windows 11; Google Contacts export formats.

Sources: learn.microsoft.com (`contactmanager.requeststoreasync`, `cross-device-people-api`, `people-contribute-contacts`, `grant-identity-to-nonpackaged-apps`, `icontactmanager`), support.microsoft.com (People app retirement, Outlook CSV export).

## C. Local AI as built, and what the decision changes

- Text generation tiers (`src/services/ai/LLMProviderRegistry.ts`): `local` = bundled `onnx-community/gemma-3-1b-it-ONNX` via Transformers.js; `ollama` = `localhost:11434`, model `llama3`; cloud disabled by flag.
- Default today: `ai.mode` seeded to `local`. Selection is strict per mode with no automatic fallback (`AIProviderManager.ts`). `src/services/CLAUDE.md` says Ollama falls back to Transformers.js; that line is stale.
- Plain-language query: `LLMProviderRegistry.selectModel` returns null in `local` mode, so `NLQueryService` returns `NL_QUERY_NO_PROVIDER`. It works only with Ollama today. The command palette enters this mode for input ending in `?` or starting with who / what / show / find / list / get, so "find alice" triggers it beside the full-text results.
- Embeddings: always `Xenova/all-MiniLM-L6-v2` through ONNX, hard-routed; Ollama's embed path is unreachable. Used by semantic and hybrid search, the zero-hit fallback in the palette, vector duplicates, an optional evidence field in Fellegi-Sunter scoring (weight 0 when missing), the historical dedup sweep and chat enrichment.
- Consumers of the bundled Gemma model that move to Ollama under FR-L17 / FR-L21: chat extraction fallback (`ChatExtractionService`), local chat, LinkedIn enrichment (hidden anyway), the Gmail scan LLM fallback (hidden anyway).
- Deterministic search: `kg:search:fullText` is SQLite FTS5 over `entities_fts(name, properties)` with a LIKE fallback. `EntitySearchService.findByPhone` normalises digits and is exposed as `kg:search:byPhone`, but no renderer code calls it (FR-L13 is wiring).

**Ollama research.** MIT licence. Windows offers a standalone zip documented for embedding in applications; installer needs no admin, about 4 GB. macOS needs Sonoma 14+, with no documented embedding package. JSON-schema-constrained output is supported through the `format` field. In two 2026 tool-calling evaluations the Qwen family led small models (one reports Qwen3.5 4B at 3.4 GB ahead of Phi-4 Mini and Gemma 3 4B); the current default model name `llama3` should be revisited against the project's own evaluation set. A constrained single-plan query is an easier task than those benchmarks. ONNX remains a normal choice for MiniLM-class embedding models.

## D. MCP as built, and host support

- Hosts spawn a stdio proxy (`src/mcp/proxy/`, built to `dist-mcp/mcp/server.js`, Story 70.5). It serves the tool list from a build-time snapshot and relays each call to the running app; it never opens the database. A headless server that opens the database itself remains in `src/mcp/headlessServer.ts` (setup in `src/mcp/serverSetup.ts`) until Story 70.8 retires it. The catalog (`src/mcp/catalog/entries.ts`, `relationshipEntries.ts`) has these tools: find-contacts, get-contact, add-contact, update-contact, add-note, record-interaction, propose-contact, search-graph, query-entities, get-relations, find-path, common-connections, find-duplicates, crm-summary, gap-analysis, get-network, link-contacts, remove-relation. The proxy adds `start-personalflow`.
- None requires Gmail. `record-interaction` accepts `gmail` as a source label only. `gap-analysis` reads interaction recency (see FR-L11).
- Off by default (`mcp_enabled`), per-host grant checked on every call. Through the proxy, data tools need the running app: when it is down they return `LEDGER_NOT_RUNNING`, and `start-personalflow` launches the app in the background. Only the headless server works with the app closed.
- Host support (research, 2026-11-25): Claude Desktop, LM Studio and Cursor connect to local stdio servers. The Gemini consumer app was not verified.

**ChatGPT routes (FR-L25, checked 2026-11-26).** ChatGPT desktop is a goal, not a release gate (FR-L25). OpenAI's documentation describes three ways it reaches an MCP server; none was tested hands-on.

**Outcome (Q3, closed 2026-12-07).** The hands-on check on macOS passed for the desktop-app route: Claude Desktop and the ChatGPT desktop app each started the server from an entry another program wrote and answered a tool call (ChatGPT on the Free plan), and ChatGPT loaded the skills from `~/.agents/skills/`. Details, the Claude Desktop skill-upload step and the Windows caveat are in architecture AD-30 and `../../research/technical-q3-host-registration-2026-12-06.md`. The routes below are kept for the record.

| Route                             | What the docs say                                                                                                               | Local?                                      | Unknowns                                                                                                                                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ChatGPT desktop app, local server | Settings → MCP servers accepts a STDIO or Streamable HTTP server; configuration is shared with Codex in `~/.codex/config.toml`. | Yes                                         | The page is about "ChatGPT and Codex"; it does not say the server is usable in ordinary chats rather than only coding sessions. Plans not stated. No documented way for another app to register the server, though writing the config file is conceivable. |
| ChatGPT web, custom MCP server    | Added from Plugins as a custom MCP server; needs a remote Streamable HTTP endpoint; OAuth or bearer token.                      | No: needs an endpoint reachable from OpenAI | Third-party guides disagree on plans and on whether individual plans may use write tools. The existing server is stdio only, so this needs an HTTP transport and authentication.                                                                           |
| OpenAI Secure MCP Tunnel          | A `tunnel-client` on the user's machine opens an outbound connection to OpenAI and can front a stdio server; no inbound port.   | Outbound only                               | Set up through OpenAI Platform tunnel settings and permissions; aimed at developers and enterprise admins, not end users; not allowed for public plugin distribution.                                                                                      |

**Test result, 2026-11-26 (macOS, product owner's machine).** The installed "ChatGPT" desktop app has bundle identifier `com.openai.codex`: the ChatGPT app is the Codex host. Its Plugins → MCPs screen listed the three stdio servers already present in `~/.codex/config.toml` (gitnexus, codegraph, codebase-memory-mcp) plus a built-in `node_repl`, with no setup in the app. Asked in a chat which MCP tools it could call, ChatGPT named the tools of the local codegraph and gitnexus servers. So the first route works: a local stdio server registered in the shared configuration is callable from the ChatGPT desktop app. Not tested: an actual tool call against the PersonalFLOW server, Windows, which plans include this, and whether writing the shared configuration from another application is acceptable (it is a plain TOML file that the Codex CLI also reads, so a guided registration would also register PersonalFLOW for Codex). The reply also listed Codex thread, project and worktree tools, so a "chat" in this app is a Codex-host session; ChatGPT on the web and mobile remains remote-only. The other two routes are not needed for the desktop case.

Original suggested order of investigation (kept for the record): confirm the desktop-app route in an ordinary chat first, because it keeps the product fully local and needs no new transport. If it only serves coding sessions, the remaining routes both add a network path and conflict with the Assistant Front-End architecture override that marked ChatGPT web unsupported; that trade-off is a product decision (PRD Q3).

Sources: learn.chatgpt.com/docs/extend/mcp, developers.openai.com/api/docs/guides/secure-mcp-tunnels.

## E. Planning status relevant to this scope (sprint-status, 2026-11-22)

- Done: Epics 1, 3, 5, 8, 9, 10, 16, 23, 34, 36, 51, 53, 61; Epic 32 (7 of 8); Epic 29 (4 of 5).
- In progress: 54 (Outlook), 69–72 (assistant surface).
- Not started: 77, 78 (remaining propose and interaction tools; `propose-contact` and `record-interaction` already ship, see §F), 82 (connect onboarding), 84 (zero-cloud), 85 (retire Gmail).
- Status drift noticed between `epics/index.md` and `sprint-status.yaml` for Epics 18, 38 and 80.
- Product PRD and PRFAQ say "no telemetry" in places while Epic 28 (PostHog, opt-in) is done; worth resolving when the PRFAQ is rewritten.

## F. Notes from the finalize review (2026-11-26)

- **Suggestions view feeders.** `propose-contact` (`src/mcp/plugins/contacts/tools/proposeContact.ts`, described in `src/mcp/skill/SKILL.md`) queues into the Suggestions view and never creates a contact directly. That is why FR-L29 keeps the view. The Gmail behaviour to remove is the automatic scan in `components/suggestions/useSuggestionsInbox.ts`.
- **Tool and skill text touched by FR-L23.** `gap-analysis` reports `missing_linkedin` and `stale_interaction`; the bundled skill ships a `triage-inbox` prompt that expects the assistant to have a mail tool. The first points at a PersonalFLOW hidden source and needs changing; the second uses the assistant's own mail access and is allowed.
- **Shipped agent tools.** `record-interaction` and `propose-contact` exist in `src/mcp` today, although Epics 77 and 78 (the rest of the propose and interaction tools) are not started.
- **App-closed behaviour (this PRD's Q10, closed).** On `dev` the default entry every host spawns is the stdio proxy, which needs the running app, as the architecture overrides of 2026-10-03 require. The first draft of this addendum described the headless server, which works with the app closed and is due to be retired by Story 70.8. FR-L30 follows the proxy behaviour.
- **Ollama and macOS floor.** The app targets macOS 12 (`LSMinimumSystemVersion`); Ollama documents macOS 14 as its minimum. FR-L18's first state covers macOS 12 and 13.
- **Built-in semantic search model.** `Xenova/all-MiniLM-L6-v2` is fetched on first use into `userData/models`, so a first run without a network has no semantic search until the download happens (FR-L21, last paragraph). Whether to ship the model inside the installer is an architecture choice.
- **Stored credentials (FR-L28).** Hidden sources keep OAuth tokens in the OS credential store; the Gmail and calendar plugins share one Google grant.
- **Shared ChatGPT and Codex configuration (FR-L25).** Guided registration writes `~/.codex/config.toml`, which the Codex CLI also reads. The Assistant Front-End PRD grants consent per host (FR-11); A-15 treats the two as one.
- **Model candidates (Q9).** See §C: the Qwen family led two 2026 small-model tool-calling evaluations; the code's current Ollama default is `llama3`. Closed 2026-12-06: `qwen3.5:4b-q4_K_M` with a memory floor of 8 GB on Apple Silicon and 16 GB elsewhere (architecture AD-29; `../../research/technical-q9-local-model-2026-12-06.md`).

## G. Gaps the UX spines found in today's code (2026-12-05 update)

From `../../ux-designs/ux-PersonalFlow-2026-11-26/EXPERIENCE.md`, "Notes for PRD and architecture" (c–f, h, t, u). Recorded here for architecture; this update did not re-check them against code.

- **c. Ollama states (FR-L18).** The backend cannot tell "not running" from "not installed", and does not detect which models are present.
- **d. Per-assistant registration (FR-L24, FR-L33).** No per-assistant registration or connection state; today there is one switch plus copyable setup snippets in `MCPSettingsSection.tsx`.
- **e. Show-once upgrade dialog (FR-L28).** No last-seen-version or what's-new mechanism.
- **f. vCard import (FR-L26).** No renderer screen accepts `.vcf`; the drop zone is CSV only.
- **h. Onboarding graph pane (FR-L32).** Drawing while a sync writes 500 contacts raises performance and component-reuse questions.
- **t, u. Accessibility plumbing.** Document `lang` is fixed to `en` in `src/renderer/index.html`; onboarding needs a live region mounted outside the shell.
