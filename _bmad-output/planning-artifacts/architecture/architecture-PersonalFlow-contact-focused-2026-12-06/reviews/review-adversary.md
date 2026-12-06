---
title: Adversarial review — Contact-Focused amendment (AD-29, AD-30, AD-31, AD-14 amended)
target: _bmad-output/planning-artifacts/architecture.md (working-tree diff, 2026-12-06)
lens: two compliant units that still build incompatibly
date: 2026-12-06
verdict: NOT READY — the three new ADs each leave at least one seam where two stories can follow the letter of the spine and still clash
---

# Adversarial review: Contact-Focused amendment

## Method

For each new AD and its seams with AD-2, AD-3, AD-8, AD-12, AD-20, AD-25, AD-26, AD-27 and AD-28, I built two units one level down (two stories or teams). Each unit obeys every AD as written, and the pair still builds incompatible software. Every pair was checked against the code on this branch (`ch8ri0s/new-onboarding`, 2026-12-06). Each hole gives the two units, how they diverge, the evidence, and the rule text that closes it.

Severity: **Critical** = data or consent goes wrong silently in production. **High** = the release gate (SM-L6, FR-L21, FR-L33) fails, or two units ship duplicate machinery. **Medium** = rework or a confusing state that tests can catch.

## Summary

| #   | Sev      | ADs                    | The pair                                                                                                 |
| --- | -------- | ---------------------- | -------------------------------------------------------------------------------------------------------- |
| H1  | Critical | AD-30 × AD-26 × AD-25  | ChatGPT registration vs Codex snippet: one TOML key, two host ids                                        |
| H2  | Critical | AD-30 × AD-25          | Registration turns `mcp_enabled` on, and the settings hook then enables `legacy-unnamed`                 |
| H3  | High     | AD-29 × AD-20          | Provider-port story vs chat / NL-query story: two Ollama clients, three model tags, three probes         |
| H4  | High     | AD-29 × AD-14          | Status story vs existing `getAIStatus`: two readers disagree about whether semantic search works         |
| H5  | High     | AD-31 × AD-26 × AD-3   | Composition-root story vs core handlers and the catalog/Skill: hidden sources leak outside `onLoad`      |
| H6  | High     | AD-31 × AD-12 × AD-10  | Upgrade step deletes keychain blobs while Consent and integration entities still say "connected"         |
| H7  | High     | AD-29 × AD-31 × AD-25  | Three "run once on upgrade" steps, no shared runner; the model deletion shares a folder with embeddings  |
| H8  | Medium   | AD-30 × AD-25          | Re-registering a host: "writes read and propose" vs `enableHost` keeps the existing row                  |
| H9  | Medium   | AD-30 × AD-26          | "PersonalFLOW-owned entry" is undefined: the writer and the `.mcpb`/plugin installs duplicate the server |
| H10 | Medium   | AD-30 × deferred table | Onboarding "assistant connected" key vs host matrix vs config file: three readers of one status          |
| H11 | Medium   | AD-30 × skill CLI      | Two writers of `use-personalflow/SKILL.md`                                                               |
| H12 | Medium   | AD-29 × AD-27          | One Ollama daemon: per-request `num_ctx` (AD-29) vs server-wide context (Zero-Cloud)                     |
| H13 | Medium   | AD-29 degradation      | Status `ready` at read time, then the call fails: route to review, drop, or retry?                       |

---

## H1 — Critical: one Codex config key, two host ids (AD-30 × AD-26 × AD-25)

**Unit A: the guided-registration story for ChatGPT desktop (FR-L33).** It follows AD-30. It asks the AD-26 renderer for the entry with `host: 'chatgpt-desktop'`, merges `[mcp_servers.personalflow]` into `~/.codex/config.toml`, and enables the `chatgpt-desktop` grant through the consent handler.

**Unit B: the existing AD-26 Codex snippet, or a later "register Codex" path.** `buildCodexSnippet()` renders the same table key, `MCP_SERVER_KEY = 'personalflow'` (`src/electron/mcp/mcpLaunchConfig.ts:47`), with `host: 'codex-cli'` (line 202). AD-30's "adds or replaces only the PersonalFLOW-owned entry" and "a second run gives the same file" are both met.

**Divergence.** ChatGPT desktop and Codex CLI read the same file (AD-30 lists them as one target). Whichever unit writes last sets the `--host` that both apps send. The other host's grant is enabled but never used. Agent Activity attributes ChatGPT calls to `codex-cli` (or the reverse). If only the overwritten host was enabled, the surviving entry gets `HOST_NOT_ENABLED` and a pending grant notice for a host the user never chose. AD-25's per-host consent cannot tell the two apps apart in principle, because they share one self-asserted id.

**Fix (amend AD-26 and AD-30).**

> AD-26 owns a **host placement table**: for each registrable host, the config file, the server key, and the `--host` id. Two hosts that read the same file share one row and one host id. For `~/.codex/config.toml` that id is `codex-cli`, and ChatGPT desktop is labelled as "ChatGPT / Codex (shared config)" in the host matrix. AD-30 writes only keys from that table and never builds a key itself. The snippet renderer and the writer read the same row. A CI snapshot asserts that no two rows name the same file and key with different host ids.

## H2 — Critical: registration silently enables `legacy-unnamed` (AD-30 × AD-25)

**Unit A: the registration story.** It follows AD-30: "the one confirmation … turns `mcp_enabled` on if it is off", through the settings handler.

**Unit B: the shipped settings handler (Story 71.3, decision A).** `onAgentAccessTurnedOn` (`src/electron/handlers/migrated/settingsHandlers.ts:157`) calls `enableLegacyOnAgentAccess()` every time `mcp_enabled` turns on. That creates an **enabled** `legacy-unnamed` grant with the enabled-host defaults.

**Divergence.** A fresh user who registers only Claude Desktop also gets an enabled grant for every artefact without `--host`: the generic `mcp.json` snippet and any old config. That is a read path the user never confirmed. AD-25's Upgrade clause scopes `legacy-unnamed` to installs that already had `mcp_enabled` on. The code generalises it to "any time access turns on", and its header also says "There is no upgrade path (green field, 2026-11-20)". AD-30 inherits this without saying so.

**Fix (amend AD-25 Upgrade and AD-30 Consent).**

> The `legacy-unnamed` grant is created only by the AD-25 upgrade step, once, for an install that had `mcp_enabled` on before the upgrade. Turning `mcp_enabled` on later, whether from settings or from AD-30 registration, never creates or enables it. AD-30's confirmation turns `mcp_enabled` on and enables exactly one host id, the one from its placement-table row (H1).

## H3 — High: two Ollama clients and no single status owner (AD-29 × AD-20)

**Unit A: the "one port" story.** It routes `EntityExtractionService`, `DuplicationAnalysisService` and `SenderClassificationService` through `AIProviderManager` → `OllamaProvider`, and adds the AD-20 gate: "no import of `TextGenerationService` … outside the provider".

**Unit B: the chat / plain-language query story.** It keeps `ChatHandlerRuntime` and `NLQueryService` on `LLMProviderRegistry` (`src/electron/handlers/migrated/ChatHandlerRuntime.ts:199`), which already has its own Ollama client (`ai-sdk-ollama`, `createOllama`), its own `DEFAULT_OLLAMA_MODEL = 'llama3'`, its own 5 s availability cache, and its own `ai.localModelDeleted` setting (`src/services/ai/LLMProviderRegistry.ts:25,41,44,124`). It imports no `TextGenerationService`, so the gate passes.

**Evidence of more drift.** `OllamaProvider.chatModel` also defaults to `llama3` (`OllamaProvider.ts:35`). Two handlers already probe Ollama directly with `fetch('http://localhost:11434/api/tags')` (`aiProviderHandlers.ts:187`, `aiHandlers.ts:361`), which is exactly what AD-29 forbids. `AIProviderManager.extractEntities` and `analyzeForDuplication` hard-route to `transformers` (lines 298–323), and `TransformersProvider` / `TransformersFacade` count as "the provider", so the import gate stays green while Gemma still runs.

**Divergence.** Chat says "ready" (the registry sees any model) while extraction says `model_missing` (qwen not pulled). Two pinned tags exist in practice, `num_ctx` is sent by one client only, and the "never loaded" requirement isn't enforced by any gate.

**Fix (tighten AD-29 One port, Availability and CI gate).**

> `AIProviderManager` is the only Ollama client. `LLMProviderRegistry`'s Ollama and cloud registrations are removed; chat and NL query call `AIProviderManager.chat()`. The model tag, the alternative tag, `num_ctx` and `think: false` live in one exported constant module that the setup flow, the status read and the provider all import. **Status owner:** `AIProviderManager.getGenerationStatus()` (the five values) is the only reader. The renderer reads it through one typed IPC channel, and handlers do not probe. **Gate:** outside one named provider file, the tree contains no import of `TextGenerationService`, `TransformersPipelineManager`'s text-generation task, `ai-sdk-ollama` or `createOllama`, and no `11434` literal. `TransformersProvider` exposes embeddings only. Its `generate`, `chat`, `extractEntities` and `analyzeForDuplication` are deleted, not hidden.

## H4 — High: two readers disagree about whether semantic search works (AD-29 × AD-14)

**Unit A: the status story.** It adds the five-value status. AD-29 says embeddings and semantic search do not depend on Ollama.

**Unit B: the existing UI.** `useAIStatus` / `AIStatusBanner` read `getAIStatus().degradedFeatures`. That list is `AI_DEPENDENT_FEATURES` (`semantic-search`, `entity-extraction`, `duplicate-detection`, `embedding-generation`), and all of it is returned whenever the active provider is unavailable (`AIProviderManager.ts:42–47,520–536`). `getCapabilities()` also ties `generate` to Transformers health (line 500).

**Divergence.** Once `ai.mode` collapses to `ollama`, a user without Ollama sees the banner turn off semantic search and embeddings, which contradicts AD-29's degradation rule and FR-L21. At the same time `capabilities.generate` reports true from Transformers health.

**Fix (add to AD-29 Availability).**

> `getAIStatus()` and `getCapabilities()` derive from two independent signals: embedding health (Transformers, AD-14) and generation status (AD-29). `degradedFeatures` when generation is not `ready` lists only generation features (extraction, the dedup LLM band, sender classification, chat, NL query), never `semantic-search` or `embedding-generation`. `capabilities.generate` and `chat` follow the generation status. A test runs the status at each non-ready value and asserts semantic search stays available.

## H5 — High: hidden sources leak outside `onLoad` (AD-31 × AD-26 × AD-3)

**Unit A: the composition-root story.** It follows AD-31: a build-time list, skip `onLoad` for Gmail, LinkedIn, Calendar and Outlook in `integration-services.ts`, and renderer routes read the list.

**Unit B1: core handler registration.** `linkedinTabHandlers` are registered from core `registerHandlers.ts`, and `emailTagWorkflowHandlers` ("Email/calendar tag workflow handlers") from `registerHandlerGroups.ts`. Neither goes through a plugin's `onLoad`, so AD-31's "its handlers are not registered" is false for them, and no unit owns that.

**Unit B2: the AD-26 catalog and Skill renderers.** AD-25 makes tool registration "a pure, complete enumeration", and AD-26 renders the Skill from the catalog. `record-interaction` tells hosts to "Use 'gmail' with the Gmail message id so the in-app Gmail scan and you never double-count" (`src/mcp/catalog/entries.ts:228`). AD-30 then copies that Skill into `~/.agents/skills/` on the user's machine. AD-31's list only binds "renderer surfaces".

**Divergence.** SM-L6 passes on screens, but the LinkedIn tab IPC stays reachable and every assistant is told about an in-app Gmail scan that doesn't exist.

**Fix (amend AD-31 Not loaded and Binds).**

> The hidden list is an input to (a) the composition root, (b) every core handler group that serves a hidden source (`linkedinTabHandlers`, `emailTagWorkflowHandlers`, and any handler that names a hidden plugin's channel family), and (c) the AD-26 catalog and Skill renderers, which drop or rewrite text that names a hidden source. A CI test boots the composition with the list active and asserts that no channel in a hidden family is registered and that the rendered catalog and Skill contain no hidden-source name.

## H6 — High: credentials deleted, records still "connected" (AD-31 × AD-12 × AD-10 × AD-8)

**Unit A: the upgrade step.** It follows AD-31: delete stored credentials (safeStorage, OAuth tokens), keep graph data. It runs in core because hidden plugins are not loaded (AD-8 keeps secure storage host-owned).

**Unit B: the AD-10 consent and integration records.** The Gmail `Consent` entity, the calendar account integration entity and `dataSourceHandlers` keep their state. AD-31 says "revokes" but not through what. Gmail and Calendar also share one keychain blob, `personalflow-gmail-oauth` (`src/plugins/calendar/index.ts:18,101`), keyed by `integration_id`. Only plugin code knows the service names (`src/plugins/oauth-core/providers.ts`).

**Divergence.** One team reads "revoke" as local delete, another as a POST to Google's revoke endpoint (egress from an unloaded plugin's code). Consent stays `granted` with no token. If the list is ever shortened (the code stays "for later"), the plugin loads, sees granted consent and a missing blob, and fires its "blob missing" hook (`OAuthTokenProvider.ts:42`) instead of starting clean.

**Fix (amend AD-31 Upgrade).**

> The upgrade step, for each hidden source: (1) revokes its Consent through `ConsentService`, audited `consent_change` with reason `hidden_source_upgrade`; (2) marks its integration entities disconnected; (3) deletes keychain entries by the service names exported from `oauth-core/providers.ts` across every `integration_id` found in (2). Revocation is local only, with no network call. Graph entities and relations stay. Restoring a source later means a fresh consent.

## H7 — High: three one-time upgrades, no shared runner (AD-29 × AD-31 × AD-25)

**Units.** AD-25 Upgrade (legacy grant), AD-29 ("`ai.mode` migrates", "bundled model files deleted once"), and AD-31 (credentials and the "notice shown" record) each define their own "once" step. None of them can be a SQL migration alone, because they touch the filesystem and keychain. So each story invents a marker: a settings key, `ai.localModelDeleted` (already used by the registry and the user-delete flow), or a new flag.

**Divergence.**

- **Order:** if the file deletion runs before `ai.mode` is rewritten, `useLocalModelDownload` sees `mode === 'local'`, the model missing and `localModelDeletedByUser` false, and **re-downloads Gemma** (`useLocalModelDownload.ts:115–127`).
- **Scope:** the generation model and MiniLM share `userData/models` as the Transformers `cacheDir` (`intelligence-services.ts:69`, `TransformersPipelineManager.ts:162`). A literal "delete the bundled model files" wipes the embedding model and breaks AD-29's own embeddings guarantee.
- **Failure:** one step fails (keychain locked), and there is no rule on whether the notice still shows or the step retries next launch.

**Fix (new rule under AD-29/AD-31, or an AD-32 "upgrade runner").**

> One main-process upgrade runner executes ordered, idempotent steps after migrations and before plugin loading and window creation, recording one settings marker per step id (`upgrade.<step>.done_at`). Order: (1) collapse `ai.mode` to `ollama`; (2) delete only `models/onnx-community/gemma-3-1b-it-ONNX` (the path derived from the generation model id, never the folder); (3) hidden-source credentials (H6); (4) record that the single upgrade notice is due. A failed step leaves its marker unset and retries next launch. The notice shows once after step 3 succeeds. `ai.localModelDeleted` and the bundled-model download UI are removed in the same release.

## H8 — Medium: re-registering a host (AD-30 × AD-25)

**Unit A** reads AD-30 literally: confirmation "writes that host's AD-25 grant (read and propose, default redaction)", so it calls `updateGrant` with defaults.
**Unit B** calls the shipped `enableHost`, which "creates its row with the enabled-host defaults when it has none (an existing row keeps its configuration)" (`AgentHostGrantService.ts:176`).

**Divergence.** If the user re-runs onboarding for a host they had narrowed (extra redaction, writes off), Unit A silently widens access and Unit B keeps the old row. Both are compliant.

**Fix (AD-30 Consent).**

> The confirmation calls `enableHost(host_id)`: it creates the defaults (read on, writes `propose`, default redaction) only when no row exists, and otherwise re-enables the lifecycle and keeps the stored modes and redaction. Registration never widens an existing grant.

## H9 — Medium: what counts as the "PersonalFLOW-owned entry"? (AD-30 × AD-26)

**Unit A (writer)** identifies its entry by key `personalflow`.
**Unit B (the `.mcpb` Bundle or the Claude plugin, AD-26)** installs PersonalFLOW into Claude Desktop through the extension/plugin system, not `mcpServers`. Upgraded users may also have hand-pasted an entry under another key ("PersonalFlow", or the generic snippet without `--host`).

**Divergence.** Two PersonalFLOW servers in one host: duplicate tools, and one of them perhaps on `legacy-unnamed`. The writer's "replace only ours" leaves the duplicate in place.

**Fix (AD-30 Merge).**

> The owned entry is any `mcpServers` / `mcp_servers` entry whose command resolves to this app's binary or bundled proxy. The writer replaces all of them with the single placement-table key (H1) and reports the ones it removed. Before writing, it detects an installed `.mcpb` / Claude plugin for that host and, if one is found, reports "already connected" without writing.

## H10 — Medium: three readers of "is my assistant connected?" (AD-30 × deferred onboarding state)

The spine defers onboarding state with "no divergence risk across units". There is risk. The onboarding step key (one per completed step), the host matrix (grant state) and the config file each answer the question. A user who revokes keeps a config entry (AD-30, stated assumption). A user who deletes the entry by hand keeps an enabled grant. Onboarding says "done" in both cases.

**Fix (AD-30 Results; remove the deferred-table row).**

> Connection status is derived by one main-process read, `getHostConnection(host_id)` → `{ entry: present | absent | stale_path, grant: none | pending | enabled | revoked, last_call_at }`. `stale_path` means the entry's command differs from today's AD-26 render, for example after the app moved out of Downloads. Onboarding's settings key records only that the user finished the step and is never shown as connection status. The host matrix and onboarding both read `getHostConnection`.

## H11 — Medium: two writers of the skill file (AD-30 × skill CLI)

`installSkill()` (`src/mcp/skill/installSkill.ts`, used by `skillCli --install-skill`) writes `<dir>/use-personalflow/SKILL.md` without a backup or atomic rename. AD-30 says "a single host-config writer … does every write", copying skills into `~/.agents/skills/<name>/`. A user who ran the CLI to `~/.agents/skills` and then onboarding gets two writers to the same path with different write discipline, and possibly different names.

**Fix.** "The host-config writer is the only code that writes into a host's skills directory. `skillCli --install-skill` calls it, so it gets the same backup, atomic rename and `use-personalflow` name."

## H12 — Medium: one Ollama daemon, two context settings (AD-29 × AD-27)

AD-29 sends `num_ctx` on every request (8k at the floor). AD-27's Zero-Cloud docs set `OLLAMA_CONTEXT_LENGTH` ≥ 32k server-wide for a local assistant host using the same daemon, possibly the same qwen tag. Ollama reloads a model when a request's `num_ctx` differs from the loaded runner's, so PersonalFLOW extraction and the local assistant evict each other on every alternation. On an 8 GB machine a 32k context plus a second model can push memory past the floor that `below_memory_floor` checks only as total RAM.

**Fix (AD-29 Model + AD-27 Zero-Cloud).**

> PersonalFLOW's `num_ctx` is a per-tag constant (H3). Zero-Cloud docs tell the user to run their assistant on a different tag, or accept reloads. `below_memory_floor` is evaluated on total RAM, and the docs state that sharing Ollama with a local assistant on a machine at the floor is unsupported.

## H13 — Medium: status `ready`, then the call fails (AD-29 Degradation)

AD-29 degrades on the status read. The dedup story routes a pair to review when the status is not ready, but a call can still fail after a `ready` read: timeout, model evicted, daemon stopped. One unit treats a thrown call as "skip pair", another retries, a third routes to review. Only the third keeps the "never auto-merge, never `llm_verified`" guarantee.

**Fix.**

> A generation call that fails for any reason is handled exactly as if the status were not `ready` at call time. A dedup pair goes to the review band without `llm_verified`, and extraction records "not extracted" for a later pass. A connection-class failure invalidates the cached status so the next read re-probes.

---

## Seams checked and found sound

- **AD-29 × AD-2:** Ollama is a separate process over HTTP and never touches SQLite; persistence stays in main.
- **AD-30 × AD-3:** the writer is in main and the renderer asks through typed IPC. The H11 CLI path is in main or the CLI, not the renderer.
- **AD-31 × AD-28:** a plugin that is not loaded emits nothing. The upgrade step's Consent and integration writes (H6) go through services and emit through the port.
- **AD-30 × AD-26 translocation:** the refusal is inherited correctly. The stale-path case after a move is covered by H10.
