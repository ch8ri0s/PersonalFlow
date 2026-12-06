---
title: Rubric review of the 2026-12-06 spine amendment (AD-14 note, AD-29, AD-30, AD-31)
reviewed: _bmad-output/planning-artifacts/architecture.md (working-tree diff against HEAD 8e8d83bb8)
date: 2026-12-06
verdict: NOT READY. Revise before bmad-create-epics-and-stories.
---

# Rubric review: Contact-Focused amendment to the architecture spine

## Verdict

**Not ready for epics.** The amendment points at the right three divergence areas: generation, host registration and hidden sources. But AD-29 names the wrong single port. AD-31's switch-off point misses wiring that lives outside plugins. FR-L28's one-time upgrade is split across two ADs with no owner. If stories were cut now, they would be cut against a port that the plain-language query feature (FR-L19) does not use.

## Inputs checked

- Spine diff: `git diff _bmad-output/planning-artifacts/architecture.md`.
- **PRD: the dev copy (`d269784af`, #1131, FR-L1..FR-L33).** This branch's checkout of `prds/prd-PersonalFlow-2026-11-25/prd.md` is the older #1110 version and stops at FR-L30. FR-L31, FR-L32 and FR-L33, plus the extended FR-L28 and FR-L24 rows, exist only on `origin/dev` (see L1).
- Memlog `.memlog.md`, `research/technical-q3-host-registration-2026-12-06.md`, `research/technical-q9-local-model-2026-12-06.md`.
- Code spot-checks:
  - `src/services/ai/AIProviderManager.ts`
  - `src/services/ai/LLMProviderRegistry.ts`
  - `src/services/kg/intelligence/*`
  - `src/services/kg/chat/*`
  - `src/services/kg/transformers/**`
  - `src/plugins/core/PluginRegistry.ts`
  - `src/electron/initialization/*`
  - `src/main/index.ts`
  - `src/electron/oauthCallbackServer.ts`
  - `src/services/kg/settings/appSettings/mcpConsentDefaults.ts`
  - `src/services/kg/UserService.ts`
  - `src/electron/handlers/earlyHandlers.ts`

## Checklist summary

| Check                                                 | Result      | Findings                                |
| ----------------------------------------------------- | ----------- | --------------------------------------- |
| Fixes the real divergence points; misses none         | Partial     | C1, H2, H3, M1, M2                      |
| Every Rule is enforceable and prevents its divergence | Partial     | C1 (gate too narrow), H2, M3            |
| Nothing under Deferred lets two units diverge         | Fail        | M1                                      |
| Ratifies, not contradicts, the codebase               | Fail        | C1, H2, M1, L2                          |
| Covers the listed PRD capabilities                    | Partial     | H3, H4, M2, M4                          |
| No new AD weakens AD-1..AD-28                         | Mostly pass | H2 (AD-8), M2 (AD-15/18), M3 (AD-25/26) |
| No PRD requirement quietly dropped                    | Fail        | H3, H4, M4                              |

What is good:

- AD-14 is narrowed cleanly and keeps embeddings independent of Ollama (FR-L21).
- AD-29's "dedup pair goes to review, never auto-merged, never `llm_verified`" rule is precise and testable.
- AD-30's "the writer only places AD-26 output" keeps one renderer.
- AD-30's "the writer writes no consent state" respects the AD-25 single writer.
- The `mcp_enabled` flip goes through the consent settings handler. That matches `MCP_CONSENT_KEYS` in `mcpConsentDefaults.ts`, which audits the key.
- AD-31's "build-time constant, not a user setting" correctly names the `PluginRegistry` default-enabled trap. `PluginRegistry.loadAll` treats a missing `enabled` setting as enabled (line 45).

---

## Critical

### C1. AD-29 names `AIProviderManager` as the single port, but most generation already runs through a second port, `LLMProviderRegistry`

**Location:** AD-29 Binds, Rule "One port", Rule "CI gate". The memlog's code-reality line has the same blind spot.

**Problem:**

- Plain-language queries (FR-L19) do not go through `AIProviderManager`. `NLQueryService` takes an `LLMProviderRegistry`.
- So do `ChatExtractionService` and `ChatEnhancedExtraction` (FR-L27 chat extraction), `LLMExtractionHelpers`, `EntityExtractionService` (its `llmRegistry` path), and `DuplicationIntelligenceService`. The dedup registry path is gated by `ai.useRegistryForDedup` and forced by `ai.localModelDeleted`.
- `LLMProviderRegistry` reads `ai.mode` itself and keeps its own `ollamaCache` availability probe. It talks to Ollama through `ai-sdk-ollama` (`createOllama`), which is a different client from `OllamaProvider`. It imports `@ai-sdk/anthropic`, `@ai-sdk/openai` and `@ai-sdk/mistral`.
- `localhost:11434` is hard-coded in five production files: `LLMProviderRegistry`, `OllamaProvider`, `llm-types`, `aiHandlers` and `aiProviderHandlers`.
- This is the divergence AD-29 claims to prevent: features probing Ollama in different ways and disagreeing on availability. It already exists, and the Rule does not touch it.
- The named port is itself wrong. `AIProviderManager.extractEntities` and `analyzeForDuplication` are hard-wired to the Transformers provider ("Always runs locally on Transformers.js, even when mode='ollama'"). The single port, as written, keeps calling the bundled pipeline.
- The CI gate bans only `TextGenerationService` and the generation pipeline, and only "outside the provider". It would pass with:
  - every registry caller unchanged;
  - `AIProviderManager` still delegating to Transformers;
  - cloud SDK imports still present. FR-L21 says "no cloud AI", which today hangs on one `CLOUD_AI_PROVIDERS_ENABLED = false` flag, not on structure.

**Fix:**

- Amend AD-29 to name one port. `LLMProviderRegistry` is the one the newer features use; `AIProviderManager` is the one the older callers and the `ai.mode` IPC use. The other port either delegates to it or is retired.
- List every current caller in Binds: `NLQueryService`, the `ChatExtraction*` services, `LLMExtractionHelpers`, `DuplicationIntelligenceService`, `EntityExtractionService`, `LinkedInProfileEnricher`, and the `TransformersFacade` generation members.
- Say explicitly that extraction and dedup move from Transformers to Ollama. Today the code comments call keeping them in-process a privacy choice, so moving them is a deliberate reversal, and loopback-only Ollama keeps it local.
- One Ollama base URL constant, one availability read.
- Widen the gate: outside the port, no import of `TextGenerationService`, the Transformers text-generation pipeline, `ai-sdk-ollama`, `@ai-sdk/*`, `OllamaProvider` or the port's internals.
- Make the cloud providers unreachable by gate, with no `@ai-sdk/*` import outside the port, so FR-L21 holds by structure and not by a flag. Removing them is optional: the PRD asks for unreachable, not removed.
- Retire the `ai.useRegistryForDedup` and `ai.localModelDeleted` branches, or fold them into the status read.

---

## High

### H2. AD-31's "skip `onLoad`" does not reach hidden-source wiring outside plugins, and the upgrade revoke needs plugin code that never loads

**Location:** AD-31 Rule "Not loaded" and "Upgrade, once"; Binds.

**Problem:**

- `src/main/index.ts` starts `startOAuthCallbackServer` unconditionally, logged "for LinkedIn extension". It serves `/auth/google/callback` itself. Only the `/api/linkedin/*` routes are registered by the plugin.
- `consent-backfill.ts` (Story 62.1) grandfathers a **Gmail** `Consent` record at startup when a connected Gmail Integration entity exists. On an upgraded install it can run before or after the AD-31 upgrade step. It could re-grant consent to a source the upgrade just revoked, or leave a `grandfathered` Gmail consent row with no credentials behind it.
- `connectorInit.loadExternalConnectors()` loads connectors from `userData/connectors/`, outside `PluginRegistry`.
- FR-L23 forbids tool descriptions, results and skill text that point to a hidden source, for example gap analysis reporting a missing LinkedIn profile. AD-31 binds renderer routes, menus, empty states and prompts. It does not bind the AD-26 catalog or Skill Pack, or MCP tool results. Yet the Skill Pack is now also installed by AD-30.
- Revoking at the provider needs the OAuth revoke code, which lives in the plugin (`src/plugins/gmail/services/oauth/gmailOAuthEntities.ts`). AD-31 says the plugin's `onLoad` never runs. Nothing says who performs the revoke. Two stories could disagree: one loads the plugin briefly, one copies the revoke into core.
- AD-31 does not say what happens to the hidden source's Integration entity status or its `Consent` rows (AD-10, AD-25 vocabulary).

**Fix:**

- Make "One list" govern every composition-root site, not only `PluginRegistry`: the OAuth callback server routes, startup backfills, external connectors, the AD-26 catalog and Skill Pack renderers, and MCP tool result builders. Add a CI test that enumerates hidden-source identifiers in the catalog and Skill Pack snapshot.
- Order the AD-31 upgrade step **before** `consent-backfill`, or make the backfill skip hidden sources.
- Say that revocation is host-owned (AD-8: the host owns OAuth and secure storage). Either use a host-side revoke helper keyed by integration, or give the plugin a decommission hook that runs without `onLoad`.
- Set the Integration entity to disconnected and withdraw its `Consent`, with an audit row.

### H3. FR-L28 has no single owner: one dialog, one seal and several required rows are split across AD-29 and AD-31 or dropped

**Location:** AD-29 Rule "One port" ("deleted once on upgrade"); AD-31 Rule "Upgrade, once"; AD-30 (silent on upgrade).

**Problem:** FR-L28 on dev requires all of the following.

- **One** dialog, shown **once**, with **no "remind me later"**. AD-31 records "that the single upgrade notice was shown", but the notice also carries the AI-mode rows that AD-29 owns. Two upgrade steps with two seals can show two dialogs, or one dialog missing the other's rows.
- **Offline revoke:** credentials are still deleted, and the user is told how to revoke from the provider side. AD-31 says "revokes and deletes" with no failure order.
- **Ordering:** on an upgraded install that never finished onboarding, onboarding runs first and the dialog follows, without the "already completed" entry. No AD states this ordering.
- **Row "bundled model + system too old for Ollama":** the user is told local AI is unavailable, with no setup link. This depends on the `os_unsupported` state that AD-29 lacks (H4).
- **Row "Onboarding already completed":** agent access and connected assistants keep working, and nothing is re-registered or re-confirmed. Registering again to add skills is offered in settings, not forced. AD-30 does not forbid an upgrade-time re-registration. AD-25's `legacy-unnamed` grant is not mentioned. An existing hand-written `personalflow` entry in `claude_desktop_config.json` is not addressed: does the AD-30 writer replace it, or treat it as owned?
- **Deletion target:** the bundled gemma model shares `env.cacheDir` (`TransformersPipelineManager`, `modelsPath`) with the MiniLM embeddings model. "Its files are deleted" does not say which path. A story that clears the cache breaks FR-L21 semantic search.

**Fix:** add one rule, either in AD-31 or in a new AD, for **one upgrade unit**.

- It runs at first launch after upgrade and handles every FR-L28 row.
- It writes one seal, after the dialog is acknowledged.
- It shows one dialog, built from the rows that apply.
- Order: credentials deleted before the revoke is attempted, and the revoke failure is surfaced in the dialog. Onboarding gate first, dialog second. Before startup backfills.
- It never calls the AD-30 writer.
- It deletes the generation model by exact model id or path, with a test that the embeddings model survives.
- It says whether `ai.localModelDeleted` is reused as the seal or retired.

### H4. AD-29's availability status is a cross-unit contract but does not cover the states FR-L18, FR-L31 and FR-L28 require

**Location:** AD-29 Rule "Availability" and "Model".

**Problem:**

- The enum is `not_installed | not_running | model_missing | below_memory_floor | ready`. It is missing:
  - **Operating system too old for Ollama.** FR-L18's first row, FR-L31's unavailable option and the new FR-L28 row all need it. Q9 gives the floor: macOS 14+, Windows 10 22H2+.
  - **"Running, another suitable model present"** (FR-L18), with the model name, so the UI can offer it.
  - **Ollama version too old** (Q9 §D).
- "Pinned exact tag + one alternative" also contradicts FR-L18's offer to use another suitable model. Nothing defines "suitable". Q9 suggests checking the `tools` capability from `/api/show`. Without a definition, onboarding, settings, chat and extraction will each decide differently.
- "Rechecks the state while a setup screen is open and when the user asks" (FR-L18) has no owner or cadence.
- Intel Macs (CPU-only, Q9) are not placed relative to the 8 GB Apple Silicon floor.

**Fix:**

- Extend the enum to `os_unsupported | not_installed | not_running | ollama_outdated | model_missing | other_model_available(name) | below_memory_floor | ready`.
- Define "suitable" as having the `tools` capability, a size within the memory floor, and the user's explicit pick. Store it as `ai.model`, which the port sends instead of the default tag.
- Make the status read the only poller, with an interval while a setup surface subscribes and a manual recheck over typed IPC.
- State the Intel Mac floor, or treat Intel Macs like CPU-only Windows.

---

## Medium

### M1. The "Onboarding step state" Deferred row contradicts the code and the PRD; two units already diverge on it

**Location:** Deferred row "Onboarding step state (PRD FR-L31, FR-L32)".

**Problem:**

- The row says "one settings key per completed step… no divergence risk… until a second surface needs to read onboarding progress".
- The code stores onboarding state as `onboarding_completed` and `onboarding_step` in the **User entity's properties**, not settings. It has **two readers already**: `UserService.getOnboardingStatus` and the raw SQL in `earlyHandlers.ts`.
- The PRD adds more readers: the FR-L28 upgrade unit ("never finished onboarding" goes to onboarding first), the FR-L6 completion step (reports state reached on step 2), and settings.
- An upgraded install mid-way through the **old** multi-step flow (with its Gmail and LinkedIn steps) has an `onboarding_step` index that means nothing in the new three-step flow. Without a rule, one story re-maps it and another resets it.

**Fix:** move this row into an AD.

- State is stored where the code already stores it (User entity properties), read through one service method.
- The upgrade unit maps old step indices to "not completed: restart at step 1", or to "completed".
- The early handler and `UserService` share one reader.

### M2. The FR-L32 pane's assistant and Ollama nodes have no persistence rule

**Location:** gap; no AD and no Deferred row.

**Problem:**

- FR-L32 puts a registered assistant and Ollama in the onboarding graph pane "as nodes connected to the contacts". UX Open Question 6 leaves the main graph view open.
- Without a rule, one story could create an entity and relations for "Claude Desktop" or "Ollama". That would breach AD-15 (closed relation union) and AD-18 (no MCP-specific entity or relation type), and the nodes would leak into search, export and MCP results.
- Another story could render the nodes as virtual nodes. The two would disagree.

**Fix:** add a rule, in AD-30 or a short onboarding AD.

- Assistant and local-AI nodes are render-only overlays, derived from the AD-25 host list and the AD-29 status. They are never written to the graph.
- The main graph view follows the same rule if it ever shows them.

### M3. AD-30 leaves the grant key, the Codex route and drift handling open

**Location:** AD-30 Rule "Content", "Merge, never rewrite", "Consent".

**Problem:**

- **Grant key.** AD-30 writes "that host's AD-25 grant", but does not say the grant's `host_id` must equal the `--host` value baked into the rendered entry (AD-26). If they differ, the assistant connects as an unknown host and FR-L33's one confirmation becomes "Needs your approval".
- **ChatGPT and Codex as one assistant.** FR-L25 and A-15 count them as one assistant for consent. AD-26 lists Codex (first tier) and ChatGPT desktop (secondary) separately. One `config.toml` entry means one `host_id`, and the spine should say which.
- **Two Codex routes.** "Edited as text, or through the bundled `codex mcp add` when present" is two implementations with different outputs, so "a second run gives the same file" is not guaranteed across routes. Q3 also records that `codex mcp add` tries to create PATH aliases, a side effect on the user's environment.
- **Drift.** Q3 recommends re-checking the entry on each PersonalFLOW launch, because Codex's `ReplaceMcpServers` and Claude's possible write-back can drop it, and recommends writing while the host is not running. AD-30 drops both, so FR-L6's "Not connected yet" or "Needs your approval" and the settings status have no defined source.
- **Skills link.** FR-L33's "a link opens the skills so the user can read and copy them" is not mentioned.

**Fix:**

- The grant is written for the `host_id` taken from the rendered entry.
- Name the single `host_id` for ChatGPT and Codex (for example `codex`), and note it in AD-26.
- Pick one Codex route: a format-preserving TOML merge, with `codex mcp add` only as an explicitly chosen fallback.
- Add "verify on launch: report `registered` / `missing` / `modified` through one status read that onboarding, the completion step and settings all use".
- Prefer writing while the host is not running, or re-read after the write.
- Add the skills link to Results.

### M4. Tone and "plain words" requirements are not carried

**Location:** AD-29 Degradation, AD-31 Upgrade.

**Problem:** the PRD asks for plain-words copy in several places:

- FR-L28: told "once, in plain words";
- FR-L9: never an error or an endless spinner;
- FR-L27: loses nothing typed or pasted;
- FR-L15: lookup results never wait on AI.

Copy wording is not architecture, but two of these are cross-unit behaviour the ADs drop:

- FR-L27 needs input kept when status is not `ready`. AD-29 says only "features turn off and say why".
- FR-L15 says deterministic results never wait on the AI interpretation. No AD says the NL query path runs beside deterministic search and not in front of it. FR-L19 also needs a lookup-type question to return the same contacts as deterministic search.

**Fix:** add to AD-29 Degradation:

- "a generation entry point keeps the user's input when the status is not `ready`";
- "the NL path runs after and beside deterministic search, never gating it, and a lookup-shaped query returns the deterministic result set".

---

## Low

### L1. The spine binds a PRD path whose branch copy is stale

AD-30 and the Capability map cite FR-L33, and AD-31 cites FR-L28's extended rows. On this branch `prd.md` stops at FR-L30, and only `origin/dev` has #1131. Rebase or merge dev before this amendment lands, so the `binds:` path resolves to the right text.

### L2. The Stack paragraph ratifies something the code does not do yet

"Text generation: Ollama only" is stated as current stack, but the code today defaults to `ai.mode=local` (bundled gemma) and keeps cloud SDKs installed. Mark it as the target ("from the Contact-Focused Release"), or keep the old line until the stories land. Otherwise readers of the Stack seed will believe the migration is done.

### L3. AD-11 is not mentioned for Ollama traffic

Ollama runs on `localhost:11434` and is called with main-process `fetch`. `networkGuard.ts` has no explicit loopback entry that I found. AD-11 says "local schemes stay unpoliced", which may not cover `http://localhost`. Add one line to AD-29: loopback Ollama is allowlisted (or exempt) under AD-11, and no other Ollama host is accepted, so a remote `OLLAMA_HOST` cannot turn "local AI" into a network call.

### L4. AD-29 "Provisional" conflates two things

The SM-L4 threshold is a release gate set by the evaluation story. The default tag is a seed value. Say that the evaluation story must record the threshold in the PRD's SM-L4 line, so the gate is not left "to set" at release.

### L5. AD-30's revoke assumption is fine but should be visible to UX

"Revoking leaves the config entry" means a revoked assistant keeps launching the proxy and gets `HOST_NOT_ENABLED` (AD-25). That is consistent with FR-L30, but settings should say the entry stays. Raise it as a UX open question, not only an inline assumption.
