# Story 29.2: Privacy Middleware and Audit Logging

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a privacy-conscious user,
I want all LLM provider interactions to pass through a privacy middleware layer that sanitizes sensitive data and logs every AI operation,
so that my personal contact data is never sent to external providers without sanitization, and I have full audit visibility over AI data flows.

## Acceptance Criteria

> **Scope clarification (corrected)**: Privacy middleware applies to **`LLMProviderRegistry` (Story 29-1) text generation only** — it does NOT wrap `AIProviderManager`. The `AIProviderManager` text path uses local Transformers.js (Gemma-3-1B-IT) which never leaves the machine, so no sanitization is needed there. `AIProviderManager` is **explicitly out of scope** for this story (per 29-1's "DO NOT TOUCH" rule). Embeddings (`all-MiniLM-L6-v2`) also stay on-device and need no sanitization. The middleware uses the Vercel AI SDK's `wrapLanguageModel` helper to wrap registry-returned models.

1. **Given** the `LLMProviderRegistry` returns a `LanguageModelV2` for a cloud provider (Anthropic, OpenAI)
   **When** a caller invokes `generateText()` / `generateObject()` with a prompt containing PII (names, emails, phone numbers, addresses)
   **Then** the privacy middleware intercepts the prompt before it reaches the provider
   **And** PII is replaced with anonymized tokens (e.g., `[NAME_1]`, `[EMAIL_1]`)
   **And** a reversible mapping is stored in a request-scoped closure object for response de-anonymization

2. **Given** a cloud provider returns a response containing anonymized tokens
   **When** the privacy middleware processes the response
   **Then** the original PII values are restored from the request-scoped mapping
   **And** the mapping is discarded immediately after the response is returned (no cross-request retention)

3. **Given** the `LLMProviderRegistry` returns an Ollama model (network-local, on `localhost:11434`)
   **When** a request is processed
   **Then** the middleware logs the operation to the audit log with `processed_locally: true`
   **And** PII sanitization is applied per the configurable Ollama tier policy (default: light — tokens for emails/phones, names left intact since traffic stays on the loopback interface)

4. **Given** the `LLMProviderRegistry` returns a cloud model AND `consentService.hasConsent('ai_cloud_anthropic')` (or `'ai_cloud_openai'`) is `false`
   **When** a request is attempted through that model
   **Then** the middleware blocks the request **before** any network call is made
   **And** returns an error with code `AI_CLOUD_CONSENT_REVOKED`
   **And** writes an audit entry with `event_type: 'ai_processing'`, `success: false`, metadata `{ blocked_reason: 'consent_revoked', provider }`

5. **Given** any AI text-generation operation completes (success or failure) through a registry-wrapped model
   **When** the result is returned to the caller
   **Then** an audit log entry is created via `AuditLogService.logEvent()` with `event_type: 'ai_processing'`
   **And** `metadata_json` includes: `{ provider_name, operation_type, prompt_size_chars, response_size_chars, processing_time_ms, success, pii_tokens_redacted_count }`
   **And** the audit entry does NOT contain the actual prompt or response text (privacy)
   **And** `processed_locally` is `true` for Ollama, `false` for Anthropic/OpenAI

6. **Given** a provider has a `privacy_tier` of `network-local` or `cloud`
   **When** the middleware evaluates which sanitization profile to apply
   **Then** `network-local` tier (Ollama) applies configurable light sanitization
   **And** `cloud` tier (Anthropic, OpenAI) applies full sanitization including names, emails, phones, addresses
   **And** there is no `local` tier in this middleware (Transformers.js doesn't go through the registry)

7. **Given** the privacy middleware encounters a sanitization error (regex compilation fails, mapping corruption, etc.)
   **When** evaluating a cloud-tier request
   **Then** the request is blocked (fail-closed behavior)
   **And** an error audit entry is logged with `success: false` and `blocked_reason: 'sanitization_error'`
   **And** the caller receives a descriptive error with code `AI_SANITIZATION_FAILED`

8. **Given** I open the Audit Log view in Privacy settings
   **When** AI operations have been logged
   **Then** I see entries with `event_type: 'ai_processing'` showing provider, operation, timing, and success/failure
   **And** I can filter audit entries by `ai_processing` event type
   **And** blocked entries are visually distinct from successful ones

9. **Given** Story 29-2 needs to gate cloud calls by per-provider consent
   **When** this story lands
   **Then** the `IntegrationType` union in `src/services/kg/privacy/ConsentService.ts` is extended to include `'ai_cloud_anthropic'` and `'ai_cloud_openai'`
   **And** `DEFAULT_SCOPES` map includes appropriate entries for both new types
   **And** existing `grantConsent()` / `revokeConsent()` / `hasConsent()` work unchanged for the new integration types
   **And** consent grant/revoke automatically writes audit entries via the existing `createAuditEntry()` flow

## Tasks / Subtasks

- [ ] Task 1: Extend `ConsentService` `IntegrationType` for AI cloud providers (AC: #9)
  - [ ] 1.1: In `src/services/kg/privacy/ConsentService.ts`, extend the `IntegrationType` union: add `'ai_cloud_anthropic'`, `'ai_cloud_openai'`, and `'ai_cloud_mistral'`
  - [ ] 1.2: Add entries to `DEFAULT_SCOPES`: `ai_cloud_anthropic: ['text_generation']`, `ai_cloud_openai: ['text_generation']`, `ai_cloud_mistral: ['text_generation']`
  - [ ] 1.3: Verify `grantConsent()` / `revokeConsent()` / `hasConsent()` accept the new types without code changes
  - [ ] 1.4: Verify audit entries are written automatically on grant/revoke (existing `createAuditEntry()` flow)
  - [ ] 1.5: Add the new types to any frontend dropdowns/lists that enumerate integration types

- [ ] Task 2: Define privacy tier types and middleware interfaces (AC: #6)
  - [ ] 2.1: Create `src/services/ai/privacy/types.ts` with `PrivacyTier`, `SanitizationResult`, `TokenMapping`, `PrivacyMiddlewareConfig` types
  - [ ] 2.2: Define `PrivacyTier` literal: `'network-local' | 'cloud'` (NO `'local'` — Transformers.js never goes through this middleware)
  - [ ] 2.3: Define `PIIPattern` interface with regex patterns for emails, phones, addresses; names handled via KG-context lookup

- [ ] Task 3: Implement PII detection and sanitization engine (AC: #1, #2)
  - [ ] 3.1: Create `src/services/ai/privacy/PIISanitizer.ts`
  - [ ] 3.2: Implement `sanitize(text: string, profile: 'light' | 'full'): SanitizationResult` — detect PII, replace with tokens, return `{ sanitizedText, mapping }`
  - [ ] 3.3: Implement `restore(text: string, mapping: TokenMapping): string` — reverse token substitution
  - [ ] 3.4: Mapping is a request-scoped local object (NOT a service field) — discarded automatically when the request closure exits
  - [ ] 3.5: Patterns: email (RFC-5322 light), phone (E.164 + common national formats), address (street pattern). Names: optional KG-context lookup against known entity display names — if unavailable, skip name redaction (do not guess from capitalization)
  - [ ] 3.6: `'light'` profile (Ollama loopback): redact emails + phones only
  - [ ] 3.7: `'full'` profile (cloud): redact emails + phones + addresses + KG-known names

- [ ] Task 4: Implement `PrivacyMiddleware` as a Vercel AI SDK middleware (AC: #1, #2, #3, #4, #6, #7)
  - [ ] 4.1: Create `src/services/ai/privacy/PrivacyMiddleware.ts`
  - [ ] 4.2: Use Vercel AI SDK `wrapLanguageModel({ model, middleware })` — implement the `LanguageModelV2Middleware` interface with `transformParams`, `wrapGenerate`, and `wrapStream` hooks
  - [ ] 4.3: `transformParams`: walk the prompt payload, run `PIISanitizer.sanitize()` on text parts, store mapping in a closure-local variable, replace text with sanitized version
  - [ ] 4.4: `wrapGenerate` / `wrapStream`: invoke inner model, run `PIISanitizer.restore()` on response using the closure-local mapping, discard the mapping
  - [ ] 4.5: Consent gate: in `transformParams`, call `consentService.hasConsent('ai_cloud_anthropic' | 'ai_cloud_openai' | 'ai_cloud_mistral')` for cloud-tier providers. If not granted, throw `AICloudConsentRevokedError` BEFORE the inner model is called. Ollama (`network-local`) does not require consent but is still audit-logged.
  - [ ] 4.6: Fail-closed: if `PIISanitizer.sanitize()` throws, throw `AISanitizationError` and do NOT call inner model
  - [ ] 4.7: Audit hook: after `wrapGenerate` finishes (success OR failure), call `AuditLogService.logEvent('ai_processing', metadata)` with structured metadata per AC #5. Wrap in try/catch so audit failures never break the AI call.
  - [ ] 4.8: Export factory `createPrivacyMiddleware({ tier, providerName, consentService, auditLogService, kgContext? })` returning a `LanguageModelV2Middleware` instance

- [ ] Task 5: Wire middleware into `LLMProviderRegistry` (29-1) (AC: #1, #3, #4)
  - [ ] 5.1: Modify `LLMProviderRegistry.getModel(modelId)` to return `wrapLanguageModel({ model: registry.languageModel(modelId), middleware: createPrivacyMiddleware({ tier: tierForProvider(modelId), providerName: providerNameFor(modelId), ... }) })`
  - [ ] 5.2: Pass `consentService` and `auditLogService` into `LLMProviderRegistry` constructor (DI). Update `intelligence-services.ts` accordingly.
  - [ ] 5.3: Map provider IDs to tiers: `ollama:*` → `'network-local'`, `anthropic:*` → `'cloud'`, `openai:*` → `'cloud'`, `mistral:*` → `'cloud'`
  - [ ] 5.4: This is the ONLY integration point. Confirm with grep that no edits land in `src/services/ai/AIProviderManager.ts`, `OllamaProvider.ts`, or `TransformersProvider.ts`.

- [ ] Task 6: Verify `AuditLogService` supports the metadata shape (AC: #5, #8)
  - [ ] 6.1: Confirm `event_type: 'ai_processing'` is already in the allowed set
  - [ ] 6.2: Confirm `metadata_json` accepts arbitrary JSON
  - [ ] 6.3: No schema migration required; no new IPC channels required
  - [ ] 6.4: Verify the existing AuditLogView frontend renders new metadata fields correctly — extend the metadata renderer if needed
  - [ ] 6.5: Verify the Audit Log filter bar offers `ai_processing` as a filterable type

- [ ] Task 7: Write comprehensive tests (AC: all)
  - [ ] 7.1: Unit tests for `PIISanitizer` — email, phone, address detection; tokenization; restoration round-trip; edge cases
  - [ ] 7.2: Unit tests for `PIISanitizer` profiles — `'light'` vs `'full'`
  - [ ] 7.3: Unit tests for `PrivacyMiddleware.transformParams` — sanitization applied, mapping closure-scoped
  - [ ] 7.4: Unit tests for `PrivacyMiddleware.wrapGenerate` — restoration applied, mapping discarded
  - [ ] 7.5: Unit tests for consent gate — `hasConsent()` returns false → middleware throws `AICloudConsentRevokedError` BEFORE inner model called (assert inner model spy never invoked). Test for all three cloud providers.
  - [ ] 7.6: Unit tests for fail-closed — sanitizer throws → middleware throws `AISanitizationError` and does NOT call inner model
  - [ ] 7.7: Unit tests for audit logging — success writes `success: true`, failure writes `success: false` with `blocked_reason`; audit failure does not break AI call
  - [ ] 7.8: Memory safety test — invoke middleware 1000 times, assert no closure references retained (WeakRef + GC)
  - [ ] 7.9: Audit log content test — assert prompt/response text never appears in `metadata_json`, only sizes/counts
  - [ ] 7.10: Integration test with `LLMProviderRegistry` — fake `LanguageModelV2`, verify wrapped model goes through middleware end-to-end
  - [ ] 7.11: ConsentService extension test — `grantConsent('ai_cloud_mistral')` works, `hasConsent('ai_cloud_mistral')` returns true after grant, audit entry written. Same for anthropic/openai.
  - [ ] 7.12: Negative test — assert `AIProviderManager`, `OllamaProvider`, `TransformersProvider` are unchanged (snapshot public API)

## Dev Notes

### Architecture Patterns

- **Scope (corrected)**: This middleware wraps **`LLMProviderRegistry` (Story 29-1) only**. It does NOT wrap `AIProviderManager`. Local Transformers.js (Gemma-3-1B-IT) goes through `AIProviderManager` and never leaves the machine, so no sanitization is needed there. The "DO NOT TOUCH AIProviderManager" rule from 29-1 is preserved.
- **Vercel AI SDK middleware pattern**: Use `wrapLanguageModel({ model, middleware })` from the `ai` package — canonical pattern in the AI SDK. Provides `transformParams` (mutate prompt before send) and `wrapGenerate` / `wrapStream` (mutate response after receive). Don't roll a custom proxy.
- **Closure-scoped mapping**: PII token → original-value mappings live in a local closure inside `transformParams`, not on the middleware instance. Memory safety is automatic (GC'd when the request closure exits); cross-request leakage is impossible by construction.
- **Fail-closed**: Privacy middleware must BLOCK cloud-tier requests when sanitization fails or consent is revoked.
- **Backend naming**: `snake_case` for SQL fields, `camelCase` for TypeScript.

### Existing Infrastructure to Reuse

- **`AuditLogService`** (`src/services/kg/privacy/AuditLogService.ts`): `logEvent()`; `ai_processing` event type in the allowed set; `metadata_json` for structured details. **No schema changes.**
- **`ConsentService`** (`src/services/kg/privacy/ConsentService.ts`): Per-integration consent as `Consent` entities. Methods: `hasConsent(integrationType)`, `grantConsent(integrationType, scopes?)`, `revokeConsent(integrationType)`. Audit logging automatic on grant/revoke. **Task 1 extends `IntegrationType` with `'ai_cloud_anthropic'`, `'ai_cloud_openai'`, `'ai_cloud_mistral'`.**
- **`LLMProviderRegistry`** (Story 29-1, `src/services/ai/LLMProviderRegistry.ts`): The middleware wraps every model returned by `getModel(modelId)`. 29-1 accepts `consentService` and `auditLogService` via DI and wraps returned models. This is the **only** integration touchpoint.
- **Vercel AI SDK `wrapLanguageModel`**: From the `ai` package (added by 29-1). Provides `LanguageModelV2Middleware` and the wrapper helper.

### Anti-Patterns to Avoid

- Do NOT modify `AIProviderManager`, `TransformersProvider`, or `OllamaProvider`
- Do NOT modify the existing `AIProvider` interface — that's for `AIProviderManager`'s providers, NOT for `LLMProviderRegistry`'s `LanguageModelV2` models
- Do NOT store PII mappings on the middleware instance or in a module-level variable — closure-local only
- Do NOT log actual prompt or response text to audit — only sizes, counts, metadata
- Do NOT add new IPC channels — purely backend
- Do NOT use `any` types
- Do NOT check consent via `kg:settings:*` or `ai.cloudConsented` — those keys don't exist; consent lives in `ConsentService`

### PII Detection Strategy

- **Email**: RFC-5322-light regex (sufficient for redaction, not validation)
- **Phone**: E.164 + common national formats (US, EU, JP, AU)
- **Addresses**: Street-address pattern (lower precision acceptable — false-redaction only reduces LLM context, not correctness)
- **Names**: Optional KG-context lookup against `EntityServiceFacade.searchByDisplayName()`. Do NOT guess from capitalization.
- Patterns extensible via `PIIPattern` registry; extension is out of scope for V1.

### Privacy Tier Configuration

```typescript
// Provider-id prefix → Tier mapping (used by LLMProviderRegistry when wrapping)
function tierForProvider(modelId: string): PrivacyTier {
  if (modelId.startsWith('ollama:')) return 'network-local';
  if (modelId.startsWith('anthropic:')) return 'cloud';
  if (modelId.startsWith('openai:')) return 'cloud';
  if (modelId.startsWith('mistral:')) return 'cloud';
  throw new Error(`Unknown provider in modelId: ${modelId}`);
}
```

No `'local'` tier — local Transformers.js doesn't go through the registry.

### Consent Storage Pattern (Authoritative)

Consent is stored as `Consent` entities via `ConsentService`. NOT as settings keys. Real call site to mirror (from `OpikService.ts:242`):

```typescript
// CORRECT pattern — mirror in PrivacyMiddleware
const consentResult = await consentService.hasConsent('ai_cloud_anthropic');
if (!consentResult.ok || !consentResult.value) {
  throw new AICloudConsentRevokedError('anthropic');
}
```

`grantConsent()` / `revokeConsent()` automatically write audit entries via `createAuditEntry()` (ConsentService.ts:344-374). No additional audit wiring for consent state changes.

### Project Structure Notes

- New files go under `src/services/ai/privacy/` (parallel to existing `src/services/kg/privacy/`)
- Test files under `tests/unit/services/ai/privacy/`
- No frontend changes required — audit entries are already displayed by existing AuditLogView
- No new migrations needed — uses existing AuditLog entity type with metadata_json for extended fields

### Testing Standards

- Vitest with happy-dom for any renderer tests (none expected for this story)
- Vitest with node environment for service tests
- Mock `AuditLogService` in middleware tests
- Mock `AIProvider` interface in middleware tests
- Test PII sanitizer with realistic CRM data (names, emails, phone numbers)
- Test fail-closed behavior explicitly — sanitization errors must block requests
- Minimum test coverage: all public methods, all privacy tiers, all error paths

### References

- [Source: src/services/kg/privacy/ConsentService.ts] — Consent storage pattern; IntegrationType union to extend
- [Source: src/services/kg/privacy/AuditLogService.ts] — Audit log API; `ai_processing` and `metadata_json` already supported
- [Source: src/services/ai/LLMProviderRegistry.ts] — Story 29-1; the registry this middleware wraps
- [Source: src/services/kg/integrations/OpikService.ts:242] — Real call site for the `hasConsent()` gate pattern
- [Source: AI SDK middleware docs] — https://ai-sdk.dev/docs/ai-sdk-core/middleware
- [Source: _bmad-output/planning-artifacts/epics/epic-06-privacy-security.md#Epic 6] — Privacy, Security & Data Sovereignty
- [Source: _bmad-output/planning-artifacts/architecture.md] — Audit trail requirements

### Out of Scope (Explicit)

- `AIProviderManager`, `OllamaProvider`, `TransformersProvider` are NOT modified (29-1 rule)
- Embedding generation (`all-MiniLM-L6-v2`) is NOT routed through this middleware — stays on-device
- `AIProvider` interface methods are NOT wrapped — they belong to `AIProviderManager`'s legacy path
- No new IPC channels
- No new database migrations
- No frontend work beyond minor `AuditLogView` metadata renderer extension

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
