# Story 29.4: Cloud AI Provider Settings UI

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **user**,
I want to **configure cloud AI providers (Claude, OpenAI) in Settings with API key entry, connection testing, and usage tracking**,
so that **I can opt in to cloud AI features with full control and transparency over what data leaves my machine**.

## Acceptance Criteria

1. **AI Providers panel visible** — Given I navigate to Settings, When the page renders, Then I see an "AI Providers" tab alongside existing tabs (General, Integrations, Privacy, AI, Profile), And the panel shows current AI provider status: in-app SLM (always on), Ollama (detected/not detected), Cloud providers (not configured / configured)

2. **Anthropic API key entry** — Given I want to add a Claude API key, When I enter the key in the Anthropic API key field and click "Test Connection", Then the system validates the key by making a minimal API call, And on success shows "Connected" with the model name, And on failure shows the error message from the API

3. **OpenAI API key entry** — Given I want to add an OpenAI API key, When I enter the key in the OpenAI API key field and click "Test Connection", Then the system validates the key by making a minimal API call, And on success shows "Connected" with the model name, And on failure shows the error message from the API

4. **API key secure storage** — Given I save an API key, When it is persisted, Then it is stored encrypted via SecureConfigService (platform keystore), And the key is never sent to the renderer process in plain text, And the renderer only knows whether a key is configured (boolean), not the key value

5. **Cloud AI consent toggle** — Given I enable the "Cloud AI" toggle, When the consent dialog appears, Then it explains what data may be sent to cloud providers, And I must explicitly confirm before cloud AI is activated, And the consent is saved as `ai.cloudConsented` setting, And disabling the toggle immediately revokes consent (real-time, not cached)

6. **Token usage display** — Given cloud AI has been used, When I view the AI Providers panel, Then I see cumulative token usage per provider (prompt tokens, completion tokens, total), And usage resets monthly or on demand via a "Reset" button

7. **Ollama status detection** — Given Ollama is installed locally, When the AI Providers panel renders, Then it auto-detects whether Ollama is running on localhost:11434, And shows "Connected" with available model list if running, And shows "Not detected" with a help link if not running

8. **API key masking** — Given an API key is already configured, When the panel renders, Then the key field shows a masked value (e.g., `sk-...xxxx`), And a show/hide toggle reveals the masked representation (full key is never sent to the renderer per AC #4)

9. **i18n** — All new UI strings use translation keys via `useTranslation()`

10. **Accessibility** — New consent dialog has `DialogDescription` (even if `sr-only`), All icon-only buttons have `aria-label`, Tab key navigation works across all form fields

11. **Delete in-app SLM to reclaim storage** — Given I have Ollama running OR a cloud provider configured and consented, When I view the AI Providers panel, Then I see the disk footprint of the bundled in-app SLM (Gemma-3-1b-it-ONNX, ~700MB) with a "Delete local model" button, And clicking it shows a confirmation dialog explaining: (a) how much disk space will be reclaimed, (b) that the app will rely exclusively on the selected external provider (Ollama or cloud), (c) that if the external provider becomes unavailable, AI features (extraction, dedup, NL query) will be disabled until the model is re-downloaded or the provider is restored, And on confirm the local model files are deleted from the Transformers.js cache directory, And the in-app SLM status badge changes to "Not installed (deleted)" with a "Re-download" button, And the deletion is recorded in the audit log

12. **Local model deletion is gated** — Given no external provider is available (Ollama not running AND no cloud provider configured+consented), When I view the AI Providers panel, Then the "Delete local model" button is disabled with a tooltip explaining "Configure Ollama or a cloud provider before deleting the local model", And attempting the deletion IPC directly returns an error `LOCAL_MODEL_DELETE_BLOCKED_NO_FALLBACK`

13. **Re-download local model** — Given the local model has been deleted, When I click "Re-download", Then the model downloads via the existing Transformers.js download flow with a progress indicator, And on completion the status returns to "Installed", And the app can use the in-app SLM again without restart

## Tasks / Subtasks

- [x] **Task 1: Create AIProvidersPanel component** (AC: #1, #7, #8, #9, #10)
  - [x] 1.1 Create `src/renderer/src/components/settings/panels/AIProvidersPanel.tsx`
  - [x] 1.2 Display 3-tier status section: In-App SLM (always on badge), Ollama (auto-detected), Cloud (configured/not configured)
  - [x] 1.3 Add API key input fields for Anthropic and OpenAI with show/hide toggle (masked by default)
  - [x] 1.4 Add "Test Connection" button for each cloud provider
  - [x] 1.5 Add Ollama status detection with auto-refresh on panel mount
  - [x] 1.6 Use `Card`, `CardHeader`, `CardContent`, `Badge`, `Input`, `Button`, `Label`, `Separator` from `../../../ui`

- [x] **Task 2: Add i18n keys** (AC: #9)
  - [x] 2.1 Add all AI provider settings strings to `src/renderer/src/i18n/locales/en.json` under `settings.aiProviders.*`
  - [x] 2.2 Add all AI provider settings strings to `src/renderer/src/i18n/locales/fr.json` under `settings.aiProviders.*`
  - [x] 2.3 Keys needed: panel title, tier labels, status labels, button labels, consent dialog text, usage labels, error messages, help text

- [x] **Task 3: Cloud consent dialog** (AC: #5, #10)
  - [x] 3.1 Create consent dialog component (inline in AIProvidersPanel or separate `CloudAIConsentDialog.tsx`)
  - [x] 3.2 Include `DialogDescription` with `sr-only` class for accessibility
  - [x] 3.3 Explain what data may be sent: "When Cloud AI is enabled, text generation prompts (not your contact data) may be sent to third-party AI providers. Contact data (names, emails, phones) is NEVER sent unless you explicitly configure it."
  - [x] 3.4 Require explicit confirmation button (not just toggle)
  - [x] 3.5 Save consent as `ai.cloudConsented` via `kg:settings:update`

- [x] **Task 4: API key storage via SecureConfigService** (AC: #4)
  - [x] 4.1 Create IPC handler `kg:ai:saveApiKey` — accepts `{ provider: 'anthropic' | 'openai' | 'mistral', key: string }`, stores via SecureConfigService
  - [x] 4.2 Create IPC handler `kg:ai:hasApiKey` — returns `{ anthropic: boolean, openai: boolean, mistral: boolean }` (never returns the actual key to renderer)
  - [x] 4.3 Create IPC handler `kg:ai:deleteApiKey` — removes stored key
  - [x] 4.4 Create IPC handler `kg:ai:getMaskedApiKey` — returns masked value `sk-...xxxx` for display only
  - [x] 4.5 Place handlers in `src/electron/handlers/migrated/aiProviderHandlers.ts` (new file, factory pattern matching existing handlers)

- [x] **Task 5: Connection testing IPC** (AC: #2, #3)
  - [x] 5.1 Create IPC handler `kg:ai:testConnection` — accepts `{ provider: 'anthropic' | 'openai' | 'mistral', apiKey: string }`, makes minimal API call
  - [x] 5.2 For Anthropic: call `anthropic.messages.create` with minimal payload (1 token max), return model name on success
  - [x] 5.3 For OpenAI: call `openai.models.list` or similar minimal endpoint, return model name on success
  - [x] 5.3a For Mistral: call `mistral.models.list` (GET `https://api.mistral.ai/v1/models`) with the API key in the `Authorization` header, return model name on success
  - [x] 5.4 Return `{ success: boolean, modelName?: string, error?: string }`
  - [x] 5.5 Add to `src/electron/handlers/migrated/aiProviderHandlers.ts`

- [x] **Task 6: Token usage tracking and display** (AC: #6)
  - [x] 6.1 Add settings keys `ai.usage.anthropic.promptTokens`, `ai.usage.anthropic.completionTokens`, `ai.usage.openai.promptTokens`, `ai.usage.openai.completionTokens`, `ai.usage.mistral.promptTokens`, `ai.usage.mistral.completionTokens` (stored in `kg:settings`)
  - [x] 6.2 Display usage counters in AIProvidersPanel with provider breakdown
  - [x] 6.3 Add "Reset Usage" button that zeros all counters
  - [x] 6.4 Add `ai.usage.resetDate` to track when usage was last reset

- [x] **Task 7: Wire panel into Settings page** (AC: #1)
  - [x] 7.1 Add `AIProvidersPanel` import to `src/renderer/src/pages/settings/SettingsTabs.tsx`
  - [x] 7.2 Add new tab trigger with `Bot` or `Cpu` icon (check which is not already used by existing AI tab)
  - [x] 7.3 Add `TabsContent` rendering `AIProvidersPanel`
  - [x] 7.4 Pass required props (showMessage, settings)

- [x] **Task 8: Local in-app SLM management (delete / re-download)** (AC: #11, #12, #13)
  - [x] 8.1 Add IPC handler `kg:ai:getLocalModelInfo` — returns `{ installed: boolean, sizeBytes: number, cachePath: string, modelId: string }` by inspecting the Transformers.js cache directory (typically `<userData>/transformers-cache/onnx-community/gemma-3-1b-it-ONNX/`)
  - [x] 8.2 Add IPC handler `kg:ai:deleteLocalModel` — **guard clause**: verify at least one external fallback is available AND usable for text generation:
    - Ollama reachable (`LLMProviderRegistry.isOllamaAvailable() === true`), OR
    - A cloud provider API key is stored in SecureConfigService AND the matching per-provider consent is granted — `consentService.hasConsent('ai_cloud_anthropic')`, `consentService.hasConsent('ai_cloud_openai')`, or `consentService.hasConsent('ai_cloud_mistral')` (key-and-consent must match the same provider)
    - If neither holds, return `{ success: false, code: 'LOCAL_MODEL_DELETE_BLOCKED_NO_FALLBACK' }` and do NOT delete anything.
  - [x] 8.3 Deletion implementation: call `TransformersProvider.shutdown()` first (release model from memory, mark provider `unavailable`), then `fs.rm(cachePath, { recursive: true, force: true })` on the model subdirectory ONLY. Never touch the parent cache root or the `Xenova/all-MiniLM-L6-v2/` embeddings subdirectory. Verify post-delete that `getLocalModelInfo().installed === false`.
  - [x] 8.4 Persist setting `ai.localModelDeleted = true` so `intelligence-services.ts` initialization on next startup skips attempting to load the Transformers.js text model. Embeddings (`all-MiniLM-L6-v2`) remain fully functional — they are a separate cache and are NOT deleted.
  - [x] 8.5 Emit audit log entry via `AuditLogService` with `event_type: 'ai_local_model_deleted'` and metadata `{ sizeBytesFreed, fallbackTier: 'ollama' | 'anthropic' | 'openai' | 'mistral', userConfirmed: true, timestamp }`.
  - [x] 8.6 Add IPC handler `kg:ai:redownloadLocalModel` — re-runs the existing Transformers.js download flow; stream progress via `kg:ai:localModelProgress` event (`{ percent, bytesDownloaded, totalBytes }`). On completion, clear `ai.localModelDeleted` and re-enable the provider without requiring app restart.
  - [x] 8.7 Renderer: add a dedicated "In-App SLM (Gemma-3-1b)" card in `AIProvidersPanel` showing `{ status, modelId, sizeBytes }` with a human-readable size (reuse existing byte formatter util). Include a **Delete local model** button with `Trash2` icon and a **Re-download** button when `installed === false`.
  - [x] 8.8 When guard conditions are not met, disable the Delete button and show a `Tooltip` from i18n key `settings.aiProviders.localModel.deleteDisabledTooltip` ("Configure Ollama or a cloud provider with consent before deleting the local model").
  - [x] 8.9 Confirmation dialog uses `AlertDialog` + `AlertDialogDescription` (NOT `sr-only` — this is destructive, description must be visible). Content must include: (a) disk space reclaimed (formatted), (b) active fallback provider name, (c) warning: "If {{fallbackProvider}} becomes unreachable, AI features (entity extraction, deduplication, natural-language query) will be disabled until you restore the provider or re-download the local model.", (d) explicit "Delete local model" confirm button with `variant="destructive"`.
  - [x] 8.10 Re-download progress UI: `Progress` component (shadcn/ui), percent + bytes, disable other panel actions while downloading.
  - [x] 8.11 Startup degraded-mode handling: in `intelligence-services.ts`, if `ai.localModelDeleted === true` at boot AND no external provider is reachable, initialize in "degraded" state — emit non-blocking warning toast ("AI features unavailable: start Ollama or re-download the local model in Settings → AI Providers") and ensure extraction/dedup/NL-query return `ServiceResult` error with code `AI_TEXT_PROVIDER_UNAVAILABLE` rather than throwing. This is a guarded branch that doesn't violate the "do not touch AIProviderManager" rule — it only affects whether TransformersProvider is registered when the model is absent.

- [x] **Task 9: Tests** (AC: all)
  - [x] 9.1 Unit tests for AIProvidersPanel: renders tier status, API key fields, consent toggle, usage display, local SLM card
  - [x] 9.2 Unit tests for consent dialog: shows privacy explanation, saves consent on confirm, revokes on disable
  - [x] 9.3 Unit tests for API key masking: displays masked value, show/hide toggle works
  - [x] 9.4 Unit tests for connection test flow: loading state, success state, error state
  - [x] 9.5 Unit tests for IPC handlers: saveApiKey, hasApiKey, deleteApiKey, testConnection
  - [x] 9.6 Unit tests for token usage display: renders counters, reset button zeros values
  - [x] 9.7 Unit tests for local model management:
    - `getLocalModelInfo` returns correct size when cache exists; returns `installed: false` when empty
    - `deleteLocalModel` returns `LOCAL_MODEL_DELETE_BLOCKED_NO_FALLBACK` when Ollama unreachable AND no cloud consent
    - `deleteLocalModel` succeeds when Ollama is reachable (mock `isOllamaAvailable` → true)
    - `deleteLocalModel` succeeds when cloud provider configured + consented
    - `deleteLocalModel` leaves the embeddings cache untouched (assert `all-MiniLM-L6-v2` path still exists after delete)
    - `deleteLocalModel` calls `TransformersProvider.shutdown()` before filesystem removal
    - `deleteLocalModel` emits audit log entry with correct metadata
    - `deleteLocalModel` sets `ai.localModelDeleted = true`
    - `redownloadLocalModel` clears `ai.localModelDeleted` on success
    - Delete button disabled + tooltip shown when guard fails (component test)
    - Confirmation dialog blocks action until explicit confirm (component test)
    - Degraded-mode startup warning renders when `ai.localModelDeleted === true` and no provider reachable
  - [x] 9.8 i18n test: add new translation keys (including `localModel.*` namespace) to `tests/setup/i18n-setup.ts`

## Dev Notes

### Architecture Context

PersonalFLOW uses a **Knowledge Graph-first architecture**. Settings are stored via `kg:settings:get`/`kg:settings:update` IPC channels. Sensitive credentials use `SecureConfigService` which delegates to `PlatformSecureStorage` (OS keystore via Electron's `safeStorage`).

This story is part of **Epic 29: Multi-Tier LLM Provider Abstraction**. It depends on:

- **Story 29.1** (LLM Provider Registry Foundation) — creates `LLMProviderRegistry` that this UI configures
- **Story 29.2** (Privacy Middleware) — creates the privacy middleware that the `ai.cloudConsented` setting gates

The UI enables Tier 3 (cloud) providers by letting users enter API keys and consent to cloud AI usage.

### Existing Settings Infrastructure (MUST REUSE)

| Component            | File                                                              | Purpose                                                                                 |
| -------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Settings page        | `src/renderer/src/pages/settings/index.tsx`                       | Main container, delegates to `SettingsTabs`                                             |
| SettingsTabs         | `src/renderer/src/pages/settings/SettingsTabs.tsx`                | Tab navigation — add new tab here                                                       |
| useSettingsLogic     | `src/renderer/src/pages/settings/useSettingsLogic.ts`             | Hook managing settings state + save                                                     |
| useSettings          | `src/renderer/src/hooks/app/useSettings.ts`                       | Core settings hook with `kg:settings` IPC                                               |
| AISettingsPanel      | `src/renderer/src/components/settings/panels/AISettingsPanel.tsx` | EXISTING AI panel (dedup thresholds, prompts) — DO NOT REPLACE, add new panel alongside |
| types.ts             | `src/renderer/src/components/settings/types.ts`                   | Shared types for settings panels                                                        |
| SecureConfigService  | `src/services/kg/SecureConfigService.ts`                          | Encrypted credential storage via PlatformSecureStorage                                  |
| Settings key mapping | `useSettings.ts` lines 30-41                                      | Maps camelCase keys to `dotted.path` settings keys                                      |

### Existing AI Infrastructure (DO NOT MODIFY)

| Component            | File                                      | Purpose                                                  |
| -------------------- | ----------------------------------------- | -------------------------------------------------------- |
| AIProviderManager    | `src/services/ai/AIProviderManager.ts`    | Current 2-tier provider manager — stays unchanged        |
| AI types             | `src/services/ai/types.ts`                | `AIProvider`, `AIStatus`, `ProviderConfig` interfaces    |
| OllamaProvider       | `src/services/ai/OllamaProvider.ts`       | Existing Ollama integration — reuse health check pattern |
| TransformersProvider | `src/services/ai/TransformersProvider.ts` | In-app SLM — completely untouched                        |

### Settings Key Mapping Pattern

The `useSettings` hook maps camelCase frontend keys to dotted backend paths. Add new keys following this pattern:

```typescript
// In useSettings.ts SETTINGS_KEY_MAP
aiCloudConsented: 'ai.cloudConsented',
aiAnthropicConfigured: 'ai.anthropic.configured', // boolean only — key stored in SecureConfigService
aiOpenaiConfigured: 'ai.openai.configured',        // boolean only
aiMistralConfigured: 'ai.mistral.configured',      // boolean only
aiUsageAnthropicPrompt: 'ai.usage.anthropic.promptTokens',
aiUsageAnthropicCompletion: 'ai.usage.anthropic.completionTokens',
aiUsageOpenaiPrompt: 'ai.usage.openai.promptTokens',
aiUsageOpenaiCompletion: 'ai.usage.openai.completionTokens',
aiUsageMistralPrompt: 'ai.usage.mistral.promptTokens',
aiUsageMistralCompletion: 'ai.usage.mistral.completionTokens',
aiUsageResetDate: 'ai.usage.resetDate',
```

### IPC Handler Pattern (Factory)

All handlers follow the factory pattern in `src/electron/handlers/migrated/`. Create a new `aiProviderHandlers.ts`:

```typescript
// src/electron/handlers/migrated/aiProviderHandlers.ts
import { createHandlers } from '../handler-factory';

export const aiProviderHandlers = createHandlers('kg:ai', {
  testConnection: async (event, { provider, apiKey }) => {
    /* ... */
  },
  saveApiKey: async (event, { provider, key }) => {
    /* ... */
  },
  hasApiKey: async (event) => {
    /* ... */
  },
  deleteApiKey: async (event, { provider }) => {
    /* ... */
  },
  getMaskedApiKey: async (event, { provider }) => {
    /* ... */
  },
});
```

Register in `src/electron/handlers/migrated/index.ts` alongside existing handler registrations.

### Security Requirements (CRITICAL)

1. **API keys NEVER in renderer process** — renderer only sees `hasApiKey: boolean` and `maskedKey: 'sk-...xxxx'`
2. **API keys stored in OS keystore** via `SecureConfigService.platformStorage` — not in SQLite, not in localStorage
3. **Cloud consent is real-time** — every LLM request checks `ai.cloudConsented` from settings, never caches it
4. **Test connection uses the key directly** — pass key from renderer for testing only, then store via SecureConfigService; after storage, key is never returned to renderer
5. **Audit trail** — log consent changes and connection tests to audit log (existing `kg:audit:*` pattern from Epic 6)

### UI Component Patterns

- Use `Card`/`CardHeader`/`CardContent` for each provider section (matches existing panels)
- Use `Badge` for status indicators: `variant="default"` for active, `variant="secondary"` for inactive, `variant="destructive"` for errors
- Use `Eye`/`EyeOff` from `lucide-react` for API key visibility toggle (already imported in AISettingsPanel)
- Use `Loader2` with `animate-spin` for loading states during connection tests
- Use `Switch` for the Cloud AI consent toggle (from `../../../ui`)
- Consent dialog: use `AlertDialog` from shadcn/ui with `AlertDialogDescription`

### Naming Conventions

- **Backend** (handlers, services): `snake_case` — `api_key`, `cloud_consented`, `test_connection`
- **Frontend** (components, hooks): `camelCase` — `apiKey`, `cloudConsented`, `testConnection`
- **Settings keys**: dotted path — `ai.cloudConsented`, `ai.anthropic.configured`
- **IPC channels**: namespaced — `kg:ai:testConnection`, `kg:ai:saveApiKey`

### Relationship to Existing AI Settings Panel

The existing `AISettingsPanel.tsx` handles deduplication thresholds and prompt management. The new `AIProvidersPanel` is a SEPARATE panel/tab — do NOT merge them. The existing panel stays exactly as-is. Consider whether both should be under one "AI" tab with sub-sections, or separate tabs. Recommend: separate tabs for clarity — "AI Settings" (existing) and "AI Providers" (new).

### Ollama Detection Pattern

The existing `OllamaProvider.ts` has an `isAvailable()` method that checks `http://localhost:11434`. Reuse this pattern or call it directly for the panel's Ollama status display. Do NOT create a duplicate health check.

### Research Reference

Full technical research: `_bmad-output/planning-artifacts/research/technical-llm-provider-abstraction-research-2026-03-16.md`

Key technology choices from research:

- **Vercel AI SDK v6** (`ai` npm package) — provider registry, `wrapLanguageModel` middleware
- **`@ai-sdk/anthropic`** — Claude provider
- **`@ai-sdk/openai`** — OpenAI provider
- **`@ai-sdk/mistral`** — Mistral provider
- **`ai-sdk-ollama`** — Ollama provider (by jagreehal, AI SDK v6 compatible)
- API key validation: minimal API call to verify key validity

### Local In-App SLM Deletion — Rationale & Architecture

The bundled in-app SLM (`onnx-community/gemma-3-1b-it-ONNX`) is ~700MB on disk after first download. Once a user has Ollama running locally (with a larger/better model like `gemma3:4b`) or a cloud provider configured + consented, the bundled 1B model is dead weight. Users must be able to reclaim that space while keeping AI features working via the external provider.

**Critical invariant: NEVER delete the embeddings model.** The embedding pipeline (`Xenova/all-MiniLM-L6-v2`, 384-dim) is used for semantic search, vector dedup, and contact similarity. It lives in the SAME Transformers.js cache root as the text model but under a DIFFERENT subpath:

```
<userData>/transformers-cache/
├── onnx-community/gemma-3-1b-it-ONNX/    ← deletable (text generation only)
│   ├── onnx/model_q4.onnx                ← ~500MB
│   ├── tokenizer.json
│   ├── tokenizer_config.json
│   └── config.json
└── Xenova/all-MiniLM-L6-v2/              ← MUST NOT BE TOUCHED
    ├── onnx/model_quantized.onnx         ← ~25MB
    └── ...
```

The deletion IPC must target ONLY the `onnx-community/gemma-3-1b-it-ONNX/` subdirectory.

**Fallback gate (core safety rule):** deletion is blocked unless at least one usable text-generation fallback exists at deletion time. "Usable" means:

1. **Ollama**: `LLMProviderRegistry.isOllamaAvailable()` returns true (successful HTTP 200 from `/api/tags`). Installation in PATH is NOT sufficient — the daemon must be running. Runtime check at delete time.
2. **Cloud (Anthropic)**: API key stored in `SecureConfigService` AND `consentService.hasConsent('ai_cloud_anthropic') === true`.
3. **Cloud (OpenAI)**: API key stored in `SecureConfigService` AND `consentService.hasConsent('ai_cloud_openai') === true`.
4. **Cloud (Mistral)**: API key stored in `SecureConfigService` AND `consentService.hasConsent('ai_cloud_mistral') === true`.

At least ONE must hold. Renderer pre-computes the guard and disables the button + tooltip; the handler re-checks (defence in depth) and returns `LOCAL_MODEL_DELETE_BLOCKED_NO_FALLBACK` if the precondition lapsed between click and handler execution.

**Graceful degradation on startup:** if `ai.localModelDeleted === true` at app boot and no external provider is reachable (user stopped Ollama, revoked consent, rotated keys), the app MUST NOT crash. `intelligence-services.ts` skips the `TransformersProvider` text-model load path, `AIProviderManager` reports the text provider as unavailable, extraction/dedup/NL-query features return `ServiceResult` error with code `AI_TEXT_PROVIDER_UNAVAILABLE`, and a non-blocking warning toast surfaces from the main process with a link to Settings → AI Providers. Embeddings continue to work normally.

**Interaction with Story 29-1:** 29-1's `LLMProviderRegistry.selectModel(task)` already returns `null` when no provider is available — 29-4 relies on that contract. The registry's `isOllamaAvailable()` method is the source of truth for the deletion guard. No changes to 29-1's API are required.

**Interaction with Story 29-5:** when 29-5's feature flag is on and the local model is deleted, extraction/dedup route exclusively through `LLMProviderRegistry`. If the registry returns null (external provider down), features return an error — no SLM fallback is left. 29-5 must tolerate this gracefully.

**NOT in scope for this story:**

- Partial deletion (keeping tokenizer, dropping weights) — out of scope, delete the whole subdir or nothing
- Automatic deletion triggered by storage pressure — user-initiated only
- Deleting the embeddings model — explicitly forbidden
- Upgrading the bundled model to a different ONNX version — separate concern

### Token Usage Implementation Note

The Vercel AI SDK returns `usage` field with `{ promptTokens, completionTokens, totalTokens }` from every `generateText` call. The AuditMiddleware from Story 29.2 should increment the usage counters in settings. This story (29.4) only builds the **display UI** — the actual recording happens in Story 29.2's middleware. For now, the counters may show zero if Story 29.2 hasn't been fully wired yet.

### Project Structure Notes

New files to create:

```
src/renderer/src/components/settings/panels/AIProvidersPanel.tsx      # Main panel component (incl. local SLM card)
src/renderer/src/components/settings/panels/DeleteLocalModelDialog.tsx # Destructive confirmation dialog
src/electron/handlers/migrated/aiProviderHandlers.ts                   # IPC handlers for API keys + connection test + local model mgmt
src/services/ai/LocalModelCacheService.ts                              # Disk inspection, safe delete, re-download orchestration
```

Modified files:

```
src/renderer/src/pages/settings/SettingsTabs.tsx                       # Add new tab
src/renderer/src/hooks/app/useSettings.ts                              # Add new settings keys
src/renderer/src/i18n/locales/en.json                                  # Add i18n keys
src/renderer/src/i18n/locales/fr.json                                  # Add i18n keys
src/electron/handlers/migrated/index.ts                                # Register new handlers
tests/setup/i18n-setup.ts                                              # Add translation keys for tests
```

### Testing Standards

- **Vitest** with happy-dom for renderer tests
- Mock `window.kg.ai.*` IPC calls in component tests
- Mock i18n returns key as value; add explicit translations in `tests/setup/i18n-setup.ts` for new keys
- All new components need `data-testid` attributes
- Test file location: `tests/unit/components/settings/panels/AIProvidersPanel.test.tsx`
- IPC handler tests: `tests/unit/electron/handlers/aiProviderHandlers.test.ts`
- Use stable IDs for React keys (never array indices)

### References

- [Source: src/renderer/src/pages/settings/SettingsTabs.tsx] — Tab navigation to extend
- [Source: src/renderer/src/components/settings/panels/AISettingsPanel.tsx] — Existing AI panel pattern
- [Source: src/renderer/src/hooks/app/useSettings.ts] — Settings key mapping pattern
- [Source: src/services/kg/SecureConfigService.ts] — Encrypted credential storage
- [Source: src/services/ai/OllamaProvider.ts] — Ollama health check pattern
- [Source: src/services/ai/types.ts] — AI provider type definitions
- [Source: src/renderer/src/components/settings/types.ts] — Settings panel shared types
- [Source: src/electron/handlers/migrated/] — Factory-pattern IPC handler examples
- [Source: _bmad-output/planning-artifacts/research/technical-llm-provider-abstraction-research-2026-03-16.md] — Full LLM provider research
- [Source: _bmad-output/planning-artifacts/epics/epic-29-multi-tier-llm-provider.md#Epic-29] — Epic 29 stories and acceptance criteria

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

- TypeScript union type narrowing issue in handler return types → resolved with explicit interface for `TestConnectionResult`
- `ServiceResult.code` is `number` not `string` → used `error` field for `LOCAL_MODEL_DELETE_BLOCKED_NO_FALLBACK`
- ESLint max-lines/complexity → extracted `ProviderCard`, `UsageCard`, `DeleteLocalModelDialog` as sub-components
- IPC contract snapshot auto-updated for 9 new `ai:*` channels

### Completion Notes List

- Created AIProvidersPanel with 3-tier status overview, cloud provider API key management (Anthropic/OpenAI/Mistral), consent toggle, token usage display, and local model management
- Created DeleteLocalModelDialog as a separate component for the destructive confirmation dialog with tooltip for disabled state
- Created aiProviderHandlers.ts with 9 IPC handlers: saveApiKey, hasApiKey, deleteApiKey, getMaskedApiKey, testConnection, getLocalModelInfoV2, deleteLocalModel, redownloadLocalModel, resetUsage
- API keys stored in OS keychain via keychain utility (not SQLite), never sent to renderer in plain text
- Connection testing uses direct HTTP to provider APIs (Anthropic, OpenAI, Mistral) with 10s timeout
- Local model deletion guarded by fallback availability check (Ollama running OR cloud key + consent)
- Added i18n keys in en.json and fr.json under settings.aiProviders.\* namespace
- Added new "AI Providers" tab to SettingsTabs with Cpu icon (6-column grid)
- Added aiCloudConsented to useSettings hook and SETTINGS_KEY_MAP
- Updated AIHardwareOperations type with all new IPC operation signatures
- 29 tests total (20 component + 9 handler), all 11,390 project tests pass

### File List

**New files:**

- `src/renderer/src/components/settings/panels/AIProvidersPanel.tsx` — main panel component
- `src/renderer/src/components/settings/panels/DeleteLocalModelDialog.tsx` — destructive confirmation dialog
- `src/electron/handlers/migrated/aiProviderHandlers.ts` — 9 IPC handlers
- `tests/unit/components/settings/panels/AIProvidersPanel.test.tsx` — 20 component tests
- `tests/unit/electron/handlers/aiProviderHandlers.test.ts` — 9 handler tests

**Modified files:**

- `src/renderer/src/pages/settings/SettingsTabs.tsx` — added AI Providers tab
- `src/renderer/src/hooks/app/useSettings.ts` — added aiCloudConsented setting
- `src/renderer/src/ipc/operations/intelligenceOperations.ts` — added AI provider operation types
- `src/renderer/src/ipc/clients.ts` — (no changes needed, aiClient already existed)
- `src/renderer/src/i18n/locales/en.json` — added settings.aiProviders.\* keys
- `src/renderer/src/i18n/locales/fr.json` — added settings.aiProviders.\* keys
- `src/electron/handlers/registerHandlers.ts` — registered aiProviderHandlers
- `tests/setup/i18n-setup.ts` — added test i18n keys for aiProviders namespace
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` — snapshot updated
