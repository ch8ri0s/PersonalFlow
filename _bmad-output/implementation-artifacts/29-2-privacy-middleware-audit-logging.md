# Story 29.2: Privacy Middleware and Audit Logging

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a privacy-conscious user,
I want all LLM provider interactions to pass through a privacy middleware layer that sanitizes sensitive data and logs every AI operation,
so that my personal contact data is never sent to external providers without sanitization, and I have full audit visibility over AI data flows.

## Acceptance Criteria

1. **Given** the AIProviderManager routes a request to any provider (Transformers.js, Ollama, or future cloud providers)
   **When** the request contains text with PII (names, emails, phone numbers, addresses)
   **Then** the privacy middleware intercepts the request before it reaches the provider
   **And** PII is replaced with anonymized tokens (e.g., `[NAME_1]`, `[EMAIL_1]`)
   **And** a reversible mapping is stored in memory for response de-anonymization

2. **Given** a provider returns a response containing anonymized tokens
   **When** the privacy middleware processes the response
   **Then** the original PII values are restored from the in-memory mapping
   **And** the mapping is cleared from memory after restoration
   **And** no PII persists in middleware state between requests

3. **Given** the active provider is `transformers` (local-only)
   **When** an AI request is processed
   **Then** the privacy middleware still logs the operation to the audit log
   **But** PII sanitization is skipped (local providers are trusted)
   **And** the audit entry includes `processed_locally: true`

4. **Given** the active provider is `ollama` or any network-capable provider
   **When** an AI request is processed
   **Then** PII sanitization is applied before the request reaches the provider
   **And** the audit entry includes `processed_locally: false` for remote providers or `processed_locally: true` for Ollama (local network)
   **And** the audit entry includes the provider name

5. **Given** an AI operation (entity extraction, duplicate analysis, embedding generation) completes
   **When** the result is returned to the caller
   **Then** an audit log entry is created via AuditLogService with event_type `ai_processing`
   **And** the entry includes: operation type, provider used, data size (character count), processing time (ms), success/failure status
   **And** the audit entry does NOT contain the actual request/response content (privacy)

6. **Given** a provider configuration has `privacy_tier` set to `local`, `network-local`, or `cloud`
   **When** the middleware evaluates whether to sanitize
   **Then** `local` tier (Transformers.js) skips sanitization
   **And** `network-local` tier (Ollama on localhost) applies configurable sanitization
   **And** `cloud` tier (future) always applies full sanitization

7. **Given** the privacy middleware encounters a sanitization error
   **When** PII patterns cannot be reliably detected
   **Then** the entire request is blocked (fail-closed behavior)
   **And** an error audit entry is logged
   **And** the caller receives a descriptive error

8. **Given** I open the Audit Log view in Privacy settings
   **When** AI operations have been logged
   **Then** I see entries with type `ai_processing` showing provider, operation, and timing
   **And** I can filter audit entries by `ai_processing` event type

## Tasks / Subtasks

- [ ] Task 1: Define privacy tier types and middleware interfaces (AC: #6)
  - [ ] 1.1: Create `src/services/ai/privacy/types.ts` with `PrivacyTier`, `SanitizationResult`, `PrivacyMiddlewareConfig` types
  - [ ] 1.2: Define `PrivacyTier` enum: `local`, `network-local`, `cloud`
  - [ ] 1.3: Define `PIIPattern` interface with regex patterns for names, emails, phones, addresses

- [ ] Task 2: Implement PII detection and sanitization engine (AC: #1, #2)
  - [ ] 2.1: Create `src/services/ai/privacy/PIISanitizer.ts`
  - [ ] 2.2: Implement `sanitize(text: string): SanitizationResult` — detect PII, replace with tokens, return mapping
  - [ ] 2.3: Implement `restore(text: string, mapping: TokenMapping): string` — reverse token substitution
  - [ ] 2.4: Implement memory-safe mapping lifecycle (create on sanitize, destroy after restore)
  - [ ] 2.5: Add email regex, phone regex, and name detection patterns (use entity context for known names)

- [ ] Task 3: Implement PrivacyMiddleware service (AC: #1, #2, #3, #4, #6, #7)
  - [ ] 3.1: Create `src/services/ai/privacy/PrivacyMiddleware.ts`
  - [ ] 3.2: Implement `wrapProvider(provider: AIProvider, tier: PrivacyTier): AIProvider` — returns a proxy that intercepts all calls
  - [ ] 3.3: Implement request interception: sanitize input based on privacy tier
  - [ ] 3.4: Implement response interception: restore PII tokens in output
  - [ ] 3.5: Implement fail-closed error handling for sanitization failures
  - [ ] 3.6: Implement audit logging hook (calls AuditLogService after each operation)

- [ ] Task 4: Integrate middleware into AIProviderManager (AC: #1, #3, #4)
  - [ ] 4.1: Modify `AIProviderManager.initialize()` to wrap providers with PrivacyMiddleware
  - [ ] 4.2: Assign privacy tiers: `transformers` → `local`, `ollama` → `network-local`
  - [ ] 4.3: Ensure `executeWithFallback` works correctly with wrapped providers
  - [ ] 4.4: Pass AuditLogService reference to middleware (via constructor injection)

- [ ] Task 5: Extend AuditLogService for AI operation logging (AC: #5, #8)
  - [ ] 5.1: Add new audit metadata fields: `provider_name`, `operation_type`, `data_size_chars`, `processing_time_ms`, `success`
  - [ ] 5.2: Extend `AuditEventType` to include more granular AI subtypes if needed (or use metadata_json)
  - [ ] 5.3: Verify existing AuditLogView frontend displays new `ai_processing` entries correctly
  - [ ] 5.4: Verify filter bar supports `ai_processing` event type

- [ ] Task 6: Write comprehensive tests (AC: all)
  - [ ] 6.1: Unit tests for PIISanitizer — pattern detection, tokenization, restoration, edge cases
  - [ ] 6.2: Unit tests for PrivacyMiddleware — tier-based behavior, audit logging, fail-closed
  - [ ] 6.3: Unit tests for AIProviderManager integration — wrapped providers, fallback with middleware
  - [ ] 6.4: Test memory safety — no PII leaks in mapping after restore
  - [ ] 6.5: Test audit log entries — correct fields, no content leakage

## Dev Notes

### Architecture Patterns

- **Service layer**: Follow existing `BaseService` pattern in `src/services/kg/privacy/` — the new privacy middleware files belong under `src/services/ai/privacy/` since they are AI-specific, not KG-specific
- **Proxy pattern**: Use a wrapping/proxy approach for `AIProvider` interface so existing provider implementations remain untouched
- **Fail-closed**: Privacy middleware must BLOCK requests when sanitization fails — never silently pass through unsanitized data to network providers
- **Backend naming**: All backend code uses `snake_case` per project conventions

### Existing Infrastructure to Reuse

- **AuditLogService** (`src/services/kg/privacy/AuditLogService.ts`): Already handles audit logging with `logEvent()`. Event type `ai_processing` already exists. Use `metadata_json` field for structured AI operation details (provider, timing, etc.)
- **AIProvider interface** (`src/services/ai/types.ts`): The `AIProvider` interface defines `generateEmbedding`, `extractEntities`, `analyzeForDuplication`, `chat` — middleware must wrap ALL of these methods
- **AIProviderManager** (`src/services/ai/AIProviderManager.ts`): Currently registers `TransformersProvider` and `OllamaProvider` in `initialize()`. Middleware wrapping should happen here after provider registration
- **executeWithFallback** (`src/services/ai/helpers/AIProviderHelpers.ts`): Handles provider fallback chain — wrapped providers must preserve the same interface so fallback logic works transparently

### Anti-Patterns to Avoid

- Do NOT modify `TransformersProvider` or `OllamaProvider` directly — middleware wraps them externally
- Do NOT store PII mappings in the database or on disk — memory-only with immediate cleanup
- Do NOT log actual request/response content to audit log — only metadata (operation type, provider, timing, data size)
- Do NOT add new IPC channels for this story — privacy middleware is purely backend
- Do NOT use `any` types — define proper interfaces for all middleware types

### PII Detection Strategy

- **Email**: Standard email regex
- **Phone**: International phone patterns
- **Names**: Cross-reference with known entity names from the KG (optional enhancement); for MVP, use common name patterns and title/salutation detection
- **Addresses**: Street address patterns (optional, lower priority)
- Patterns should be configurable and extensible for future additions

### Privacy Tier Configuration

```typescript
// Provider → Tier mapping (configured in AIProviderManager)
const PROVIDER_PRIVACY_TIERS: Record<string, PrivacyTier> = {
  transformers: 'local', // On-device, no network — trusted
  ollama: 'network-local', // Local network, configurable
  // Future: openai: 'cloud', anthropic: 'cloud'
};
```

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

- [Source: src/services/ai/AIProviderManager.ts] — Provider registration and fallback logic
- [Source: src/services/ai/types.ts] — AIProvider interface and related types
- [Source: src/services/ai/helpers/AIProviderHelpers.ts] — executeWithFallback helper
- [Source: src/services/kg/privacy/AuditLogService.ts] — Existing audit log infrastructure
- [Source: _bmad-output/planning-artifacts/epics.md#Epic 2] — Local AI Infrastructure foundation
- [Source: _bmad-output/planning-artifacts/epics.md#Epic 6] — Privacy, Security & Data Sovereignty
- [Source: _bmad-output/planning-artifacts/architecture.md] — NFR-S security constraints, audit trail requirements

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List
