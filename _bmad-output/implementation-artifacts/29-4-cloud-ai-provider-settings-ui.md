# Story 29.4: Cloud AI Provider Settings UI

Status: ready-for-dev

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

8. **API key masking** — Given an API key is already configured, When the panel renders, Then the key field shows a masked value (e.g., `sk-...xxxx`), And a show/hide toggle reveals the full key only on explicit user action

9. **i18n** — All new UI strings use translation keys via `useTranslation()`

10. **Accessibility** — New consent dialog has `DialogDescription` (even if `sr-only`), All icon-only buttons have `aria-label`, Tab key navigation works across all form fields

## Tasks / Subtasks

- [ ] **Task 1: Create AIProvidersPanel component** (AC: #1, #7, #8, #9, #10)
  - [ ] 1.1 Create `src/renderer/src/components/settings/panels/AIProvidersPanel.tsx`
  - [ ] 1.2 Display 3-tier status section: In-App SLM (always on badge), Ollama (auto-detected), Cloud (configured/not configured)
  - [ ] 1.3 Add API key input fields for Anthropic and OpenAI with show/hide toggle (masked by default)
  - [ ] 1.4 Add "Test Connection" button for each cloud provider
  - [ ] 1.5 Add Ollama status detection with auto-refresh on panel mount
  - [ ] 1.6 Use `Card`, `CardHeader`, `CardContent`, `Badge`, `Input`, `Button`, `Label`, `Separator` from `../../../ui`

- [ ] **Task 2: Add i18n keys** (AC: #9)
  - [ ] 2.1 Add all AI provider settings strings to `src/renderer/src/i18n/locales/en.json` under `settings.aiProviders.*`
  - [ ] 2.2 Add all AI provider settings strings to `src/renderer/src/i18n/locales/fr.json` under `settings.aiProviders.*`
  - [ ] 2.3 Keys needed: panel title, tier labels, status labels, button labels, consent dialog text, usage labels, error messages, help text

- [ ] **Task 3: Cloud consent dialog** (AC: #5, #10)
  - [ ] 3.1 Create consent dialog component (inline in AIProvidersPanel or separate `CloudAIConsentDialog.tsx`)
  - [ ] 3.2 Include `DialogDescription` with `sr-only` class for accessibility
  - [ ] 3.3 Explain what data may be sent: "When Cloud AI is enabled, text generation prompts (not your contact data) may be sent to third-party AI providers. Contact data (names, emails, phones) is NEVER sent unless you explicitly configure it."
  - [ ] 3.4 Require explicit confirmation button (not just toggle)
  - [ ] 3.5 Save consent as `ai.cloudConsented` via `kg:settings:update`

- [ ] **Task 4: API key storage via SecureConfigService** (AC: #4)
  - [ ] 4.1 Create IPC handler `kg:ai:saveApiKey` — accepts `{ provider: 'anthropic' | 'openai', key: string }`, stores via SecureConfigService
  - [ ] 4.2 Create IPC handler `kg:ai:hasApiKey` — returns `{ anthropic: boolean, openai: boolean }` (never returns the actual key to renderer)
  - [ ] 4.3 Create IPC handler `kg:ai:deleteApiKey` — removes stored key
  - [ ] 4.4 Create IPC handler `kg:ai:getMaskedApiKey` — returns masked value `sk-...xxxx` for display only
  - [ ] 4.5 Place handlers in `src/electron/handlers/migrated/aiProviderHandlers.ts` (new file, factory pattern matching existing handlers)

- [ ] **Task 5: Connection testing IPC** (AC: #2, #3)
  - [ ] 5.1 Create IPC handler `kg:ai:testConnection` — accepts `{ provider: 'anthropic' | 'openai', apiKey: string }`, makes minimal API call
  - [ ] 5.2 For Anthropic: call `anthropic.messages.create` with minimal payload (1 token max), return model name on success
  - [ ] 5.3 For OpenAI: call `openai.models.list` or similar minimal endpoint, return model name on success
  - [ ] 5.4 Return `{ success: boolean, modelName?: string, error?: string }`
  - [ ] 5.5 Add to `src/electron/handlers/migrated/aiProviderHandlers.ts`

- [ ] **Task 6: Token usage tracking and display** (AC: #6)
  - [ ] 6.1 Add settings keys `ai.usage.anthropic.promptTokens`, `ai.usage.anthropic.completionTokens`, `ai.usage.openai.promptTokens`, `ai.usage.openai.completionTokens` (stored in `kg:settings`)
  - [ ] 6.2 Display usage counters in AIProvidersPanel with provider breakdown
  - [ ] 6.3 Add "Reset Usage" button that zeros all counters
  - [ ] 6.4 Add `ai.usage.resetDate` to track when usage was last reset

- [ ] **Task 7: Wire panel into Settings page** (AC: #1)
  - [ ] 7.1 Add `AIProvidersPanel` import to `src/renderer/src/pages/settings/SettingsTabs.tsx`
  - [ ] 7.2 Add new tab trigger with `Bot` or `Cpu` icon (check which is not already used by existing AI tab)
  - [ ] 7.3 Add `TabsContent` rendering `AIProvidersPanel`
  - [ ] 7.4 Pass required props (showMessage, settings)

- [ ] **Task 8: Tests** (AC: all)
  - [ ] 8.1 Unit tests for AIProvidersPanel: renders tier status, API key fields, consent toggle, usage display
  - [ ] 8.2 Unit tests for consent dialog: shows privacy explanation, saves consent on confirm, revokes on disable
  - [ ] 8.3 Unit tests for API key masking: displays masked value, show/hide toggle works
  - [ ] 8.4 Unit tests for connection test flow: loading state, success state, error state
  - [ ] 8.5 Unit tests for IPC handlers: saveApiKey, hasApiKey, deleteApiKey, testConnection
  - [ ] 8.6 Unit tests for token usage display: renders counters, reset button zeros values
  - [ ] 8.7 i18n test: add new translation keys to `tests/setup/i18n-setup.ts`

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
aiUsageAnthropicPrompt: 'ai.usage.anthropic.promptTokens',
aiUsageAnthropicCompletion: 'ai.usage.anthropic.completionTokens',
aiUsageOpenaiPrompt: 'ai.usage.openai.promptTokens',
aiUsageOpenaiCompletion: 'ai.usage.openai.completionTokens',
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
- **`ai-sdk-ollama`** — Ollama provider (by jagreehal, AI SDK v6 compatible)
- API key validation: minimal API call to verify key validity

### Token Usage Implementation Note

The Vercel AI SDK returns `usage` field with `{ promptTokens, completionTokens, totalTokens }` from every `generateText` call. The AuditMiddleware from Story 29.2 should increment the usage counters in settings. This story (29.4) only builds the **display UI** — the actual recording happens in Story 29.2's middleware. For now, the counters may show zero if Story 29.2 hasn't been fully wired yet.

### Project Structure Notes

New files to create:

```
src/renderer/src/components/settings/panels/AIProvidersPanel.tsx      # Main panel component
src/electron/handlers/migrated/aiProviderHandlers.ts                   # IPC handlers for API keys + connection test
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
- [Source: _bmad-output/planning-artifacts/epics.md#Epic-29] — Epic 29 stories and acceptance criteria

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
