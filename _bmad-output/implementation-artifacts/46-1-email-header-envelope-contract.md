# Story 46.1: Email Header Envelope Contract & Connector Emission

Status: ready-for-dev

## Story

As a PersonalFLOW user with Gmail connected,
I want the Gmail plugin to publish a normalized header envelope for each synced message,
so that the email-metadata tag workflow (Stories 46.2–46.8) can scan headers without depending on Gmail-specific code, and any future mail connector (Outlook 365, IMAP, …) can plug in without modifying the workflow service.

**Epic context:** Epic 46 is "Email Metadata Tag-Based Linking" — 8 stories that scan subject + To + CC headers and produce `tagged_with` AI suggestions for review. Story 46.1 is the **foundation contract**: a new value object on `src/plugins/core/types.ts`, a new optional method on `Plugin`, and a minimal Gmail-side implementation that transforms already-fetched headers into that value object. No new Gmail API calls. No body access. Everything downstream (46.2 matcher, 46.3 suggestions, 46.4 clusters, 46.5 new-tag promotion) consumes the envelope.

**Audience:** Backend only. No renderer changes in this story. The Gmail plugin is the first emitter; the workflow service (the consumer) is built in Story 46.3.

**Privacy boundary (non-negotiable):** Envelope contains ONLY header fields — `messageId`, `internalDate`, `subject`, `fromEmail`, `toEmails[]`, `ccEmails[]`, `sourcePlugin`. NO `bccEmails`, NO `snippet`, NO `bodyText`, NO `attachments`. The type itself enforces the privacy contract — if a future change tries to add body data to `EmailHeaderEnvelope`, the compile-time type forbids it everywhere downstream.

## Acceptance Criteria

1. **AC1 — `EmailHeaderEnvelope` type defined in plugin core.** Add `export interface EmailHeaderEnvelope` to `src/plugins/core/types.ts` with exactly these fields: `messageId: string`, `internalDate: string` (ISO-8601 UTC), `subject: string` (empty string never null), `fromEmail: string` (lowercased), `toEmails: string[]` (empty array never null, all lowercased), `ccEmails: string[]` (empty array never null, all lowercased), `sourcePlugin: 'gmail' | 'outlook'` (extensible union — additional values added as new connector plugins ship). Doc-block at the top of the interface explicitly states "Header-only contract — see Epic 46 NFR-EM1. Body, snippet, attachments, and BCC MUST NOT be added."

2. **AC2 — Optional `emitHeaders()` on `Plugin` interface.** Extend the `Plugin` interface in `src/plugins/core/types.ts` with an OPTIONAL method `emitHeaders?(options?: EmitHeadersOptions): AsyncIterable<EmailHeaderEnvelope>`. The optionality is critical — non-mail plugins (LinkedIn, Apple Contacts, future calendar plugins not in scope) must not be forced to implement it. Add `EmitHeadersOptions` next to `EmailHeaderEnvelope` with at least `{ sinceInternalDate?: string; limit?: number }`.

3. **AC3 — Gmail plugin implements `emitHeaders()`.** `GmailPlugin` in `src/plugins/gmail/index.ts` adds an `async *emitHeaders(options): AsyncIterable<EmailHeaderEnvelope>` method that delegates to a new `GmailHeaderEnvelopeStream` helper inside the Gmail plugin. The implementation:
   - Reads from the **already-fetched** Gmail header records (Gmail's existing header sync from Story 5.2 already pulls these) — no new Gmail API calls, no new OAuth scope.
   - Filters by `sinceInternalDate` when provided; defaults to "all messages currently in the local header cache".
   - Yields envelopes lazily (one at a time) so the consumer can process and forget without buffering thousands of records in memory.
   - Stops at `limit` if provided (default: unbounded).

4. **AC4 — Lowercasing and trimming at the boundary.** Email addresses are lowercased and trimmed inside `GmailHeaderEnvelopeStream` BEFORE landing in the envelope. The consumer (the future workflow service) assumes lowercased emails — Story 46.3's contact lookup is case-sensitive against lowercased emails in the Knowledge Graph. Trim subject of leading/trailing whitespace; do NOT collapse internal whitespace (preserves matcher word-boundary semantics in Story 46.2).

5. **AC5 — Subject empty-string contract.** When Gmail returns no `Subject` header (rare but possible — automated bounces, calendar invites without a subject line), `subject` is the empty string `''`, never `null`, never `undefined`. The consumer treats empty subject as "skip — no signal" (Story 46.2 AC).

6. **AC6 — Empty arrays for To/CC.** When To or CC is absent or empty, `toEmails`/`ccEmails` is `[]`, never `null`, never `undefined`. The consumer treats an empty recipient list as "skip — no co-occurrence signal" (Stories 46.3 / 46.4 AC).

7. **AC7 — BCC excluded by contract.** `EmailHeaderEnvelope` has NO `bccEmails` field. The Gmail-side helper MUST NOT extract BCC. Privacy rationale captured in a code comment on the helper: "BCC implies the sender intentionally hid co-recipients; surfacing them in suggestions would leak that intent. Excluded at the contract boundary so no downstream code can re-introduce them by accident."

8. **AC8 — `sourcePlugin` literal.** The Gmail emitter sets `sourcePlugin: 'gmail'` on every envelope. The union `'gmail' | 'outlook'` is declared in `EmailHeaderEnvelope` so adding Outlook 365 (Epic 37) later requires only a one-character type widening, no per-consumer changes.

9. **AC9 — Graceful no-op when plugin is disconnected.** When the Gmail plugin's underlying connector is in `'disconnected'` or `'error'` state, calling `emitHeaders()` MUST return an immediately-exhausted async iterable (yields nothing, raises no error). This is required so the workflow can poll without try/catch noise. Use the existing `GmailConnector.getStatus()` to check before iterating.

10. **AC10 — Pluggable consumption boundary.** The workflow consumer in Story 46.3 will discover envelope-emitting plugins via the existing `PluginRegistry`. To support that, add a small type guard utility `isEmailHeaderEmitter(plugin: Plugin): plugin is Plugin & Required<Pick<Plugin, 'emitHeaders'>>` to `src/plugins/core/types.ts` so the consumer can iterate `PluginRegistry.getAll().filter(isEmailHeaderEmitter)`.

11. **AC11 — Plugin license boundary preserved (NFR for Gmail plugin).** The new `GmailHeaderEnvelopeStream` helper lives **inside** `src/plugins/gmail/` (under the commercial license header `LicenseRef-PersonalFLOW-Commercial`, mirroring `src/plugins/gmail/index.ts`). It MUST NOT be moved to `src/services/kg/integrations/` — that path is EUPL-1.2 and would break the Gmail plugin's commercial-license boundary. The shared workflow service (Story 46.3) lives in `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` because it depends only on the plugin-core contract, not on Gmail internals.

12. **AC12 — No DB writes in this story.** Story 46.1 is a pure transformation/streaming layer over data Gmail already has in memory or in its existing header cache. NO inserts, NO updates, NO migrations. The first DB writes happen in Story 46.3 (`ai_suggestions`).

## Tasks / Subtasks

- [ ] **Task 1 — Add `EmailHeaderEnvelope` + `EmitHeadersOptions` + `isEmailHeaderEmitter` to plugin core** (AC: 1, 2, 7, 10)
  - [ ] 1.1 Open `src/plugins/core/types.ts` (EUPL-1.2 license, zero implementation imports). Add the three exports between the existing `Plugin` interface and the `IScanCapablePlugin` capability section so the new types group with the plugin contract.
  - [ ] 1.2 Doc-block on `EmailHeaderEnvelope` references Epic 46 NFR-EM1 ("header-only, no body/snippet/attachment/BCC — additions forbidden") so any future contributor diffing the file sees the constraint before adding fields.
  - [ ] 1.3 Add the optional method signature to `Plugin`: `emitHeaders?(options?: EmitHeadersOptions): AsyncIterable<EmailHeaderEnvelope>;` Place it immediately after `healthCheck()` so it reads as a peer capability.
  - [ ] 1.4 Re-export the new types from `src/plugins/core/index.ts` so plugin authors and the future workflow service have one import path.
  - [ ] 1.5 Add the type-guard helper `export const isEmailHeaderEmitter = (p: Plugin): p is Plugin & Required<Pick<Plugin, 'emitHeaders'>> => typeof p.emitHeaders === 'function';`

- [ ] **Task 2 — Gmail-side header stream helper** (AC: 3, 4, 5, 6, 7, 8, 11)
  - [ ] 2.1 Create `src/plugins/gmail/GmailHeaderEnvelopeStream.ts` (commercial license header, mirroring `src/plugins/gmail/index.ts`).
  - [ ] 2.2 Class signature: `export class GmailHeaderEnvelopeStream { constructor(private readonly gmailService: GmailService) {} async *iterate(options?: EmitHeadersOptions): AsyncIterable<EmailHeaderEnvelope> { ... } }`.
  - [ ] 2.3 Implementation pulls from the existing Gmail header cache exposed by `GmailService`. If `GmailService` does not currently expose an async iterator over local headers, add ONE narrow method `getCachedHeaders(options): AsyncIterable<RawGmailHeader>` to `GmailService` — read-only, no Gmail API calls. Mark the new method `@internal` so it's clearly part of the Epic 46 contract surface.
  - [ ] 2.4 Lowercasing + trimming + empty-array normalization happens inside `iterate()` — single place to enforce AC4/AC5/AC6.
  - [ ] 2.5 Code comment on the BCC-extraction site (or its absence): `// BCC intentionally excluded — see Story 46.1 AC7 + NFR-EM1.`
  - [ ] 2.6 Add `sourcePlugin: 'gmail'` literally; do not parameterize.

- [ ] **Task 3 — Wire `GmailPlugin.emitHeaders()`** (AC: 3, 9)
  - [ ] 3.1 In `src/plugins/gmail/index.ts`, add a private field `private _envelopeStream: GmailHeaderEnvelopeStream | null = null;` and construct it in `onLoad()` AFTER `_gmailService` is built.
  - [ ] 3.2 Implement `async *emitHeaders(options?: EmitHeadersOptions): AsyncIterable<EmailHeaderEnvelope>`:
    - First: check connector status. If `this._connector?.getStatus() !== 'connected'` (or equivalent), `return;` immediately — yields nothing.
    - Then: delegate to `yield* this._envelopeStream.iterate(options);`
  - [ ] 3.3 On `onUnload()`, set `_envelopeStream = null` for symmetry with the other nullable fields.
  - [ ] 3.4 No changes to handlers, no new IPC channels — this story is pure plugin-runtime surface.

- [ ] **Task 4 — Unit tests** (AC: 1–11)
  - [ ] 4.1 `tests/unit/plugins/core/email-header-envelope-types.test.ts` — type-level test (using `expectType<EmailHeaderEnvelope>(...)` from `tsd` or the project's existing type-test utility) that asserts: `bccEmails` does NOT exist on the type, `sourcePlugin` is exactly `'gmail' | 'outlook'`, all fields are non-nullable.
  - [ ] 4.2 `tests/unit/plugins/gmail/GmailHeaderEnvelopeStream.test.ts` — 12 tests covering: subject empty-string (Gmail returns no Subject), subject trim only (preserves internal whitespace), email lowercasing, To/CC empty-array normalization, BCC silently dropped (input record contains `bcc:`; output envelope does not), `sourcePlugin: 'gmail'` always set, `sinceInternalDate` filter inclusive/exclusive boundary, `limit` honored, lazy iteration (no buffering — assert via a generator-driven mock that 1001st record is never read when limit=1000), Unicode subject pass-through unchanged, multiple recipients in To preserve order, duplicate addresses across To and CC preserved as-is (dedup happens in Story 46.3).
  - [ ] 4.3 `tests/unit/plugins/gmail/gmailPlugin.emitHeaders.test.ts` — 4 tests covering: returns empty when connector status is `disconnected`, returns empty when status is `error`, yields the stream when status is `connected`, returns empty when `_envelopeStream` is null (unloaded plugin defensiveness).
  - [ ] 4.4 NO integration test in this story (no DB writes, no IPC). Integration coverage lands in Story 46.3.

- [ ] **Task 5 — Architecture-doc update (minimal)** (AC: 11)
  - [ ] 5.1 Add a single line to `docs/04-specification/patterns/kg-development-patterns.md` (if it has a plugin-contract section) referencing `EmailHeaderEnvelope` as the canonical header value object. If no plugin-contract section exists, skip — do not create new docs proactively (per project guideline).
  - [ ] 5.2 No CLAUDE.md update needed — the plugin-system rules already cover the boundary.

## Dev Notes

### Why this story is the foundation

Story 46.1 is shaped like Story 44.1 (LinkedIn tab shell): it introduces a contract that every later story in the epic depends on, but is itself a thin, regression-free addition. Get the type right here and Stories 46.2–46.8 are downstream wiring.

The single most important property of this story: **`EmailHeaderEnvelope` makes the privacy contract type-safe.** A future engineer who tries to add body-level scanning would have to widen the type, which is a visible diff that will fail review. If we let the workflow consume a "raw email" object instead, body access leaks would be impossible to enforce statically.

### Existing Gmail header pipeline — what to reuse, what NOT to touch

- **Reuse:** Whatever `GmailService` already does to fetch and locally cache message headers for Story 5.2 ("Discover Contacts from Gmail"). The flow is: Gmail API → headers fetched → in-memory or short-lived cache → `GmailScanService` reads → suggestions created. We are tapping the same already-cached records — just transforming the shape.
- **Do NOT touch:** `GmailScanService`, `ContactClassifier`, `ContactSuggestionPipeline`, `GmailConnector`, any scan-related types in `src/services/kg/integrations/`, the `kg:gmail:*` IPC channels. Story 46.1 is additive — it neither subscribes to nor mutates the existing scan path.
- **Read first** (these are the existing files you must understand before touching them):
  - `src/plugins/gmail/index.ts` — the plugin lifecycle. You'll add the `emitHeaders()` method and the `_envelopeStream` field. State machine is `onLoad → onUnload`, with `_gmailService`, `_gmailScanService`, `_connector` already nullable. Mirror that pattern for `_envelopeStream`.
  - `src/plugins/gmail/services/GmailService.ts` — the header-fetch and cache surface. If it already exposes an iterator over cached headers, reuse it directly. If not, add ONE narrow `@internal` method (see Task 2.3).
  - `src/plugins/core/types.ts` — the contract file. Read the doc block at the top: "Pure type file — ZERO implementation imports." Respect that — do NOT import from `src/services/` or anything else that would pull runtime code in.

### Architecture decisions

- **Type vs. event vs. callback** — three candidates considered:
  1. **`AsyncIterable<EmailHeaderEnvelope>`** ← chosen. Backpressure-friendly, lazy, no buffering, easy to test, easy to consume with `for await … of`.
  2. EventEmitter (`plugin.on('email-header', cb)`) — rejected. No backpressure, easy to leak listeners on plugin reload, awkward to test deterministically.
  3. Callback-passing (`plugin.onEmailHeader(cb)`) — rejected. Same listener-leak issue, fights TypeScript control flow.

- **Optional method vs. capability sub-interface** — making `emitHeaders` an optional method on `Plugin` (with a type guard) is preferable to creating an `IEmailHeaderEmittingPlugin` capability interface. Rationale: the existing `IScanCapablePlugin` precedent uses capability interfaces with `extends Plugin`. We could follow that pattern, but capabilities-via-interface forces consumers to cast (`plugin as IScanCapablePlugin`) and lose type safety on the rest of the `Plugin` surface. Optional-method + type guard gives the same flexibility with safer narrowing. **If reviewers prefer the capability-interface form for consistency with `IScanCapablePlugin`, that is acceptable — the consumer code change is small.** Flag this in the PR description.

- **Why a separate `GmailHeaderEnvelopeStream` file rather than a method on `GmailService`?** Two reasons:
  1. `GmailService` already has 15+ public methods spanning OAuth, fetch, classify, and dedup. Adding the envelope iterator there would deepen the god-class smell.
  2. Story 46.1 is the _Epic 46 contract surface inside Gmail_. Keeping it in its own file makes the diff for "all Epic 46 changes inside the Gmail plugin" trivial to read in PR review.

### Library/version requirements

- Native TypeScript / Node async iterators — no new dependency required. The project's Node target supports `for await…of` and async generators.
- `tsd` (or whatever type-level test util exists in `tests/unit/`) — check `tests/unit/` for an existing type-test pattern before adding `tsd` as a new dev dep. If no precedent, use a runtime test that asserts `'bccEmails' in envelope === false`.

### Naming conventions reminder

- **Backend (envelope itself, helper class, helper method, GmailService methods):** snake_case for SQL/DB-touching fields; camelCase for JS/TS class methods and value-object fields. The envelope is a TS value object so its fields ARE camelCase (`fromEmail`, `toEmails`). This is consistent with `GmailScanService.types.ts` which uses snake_case ONLY for DB-bound state structures.
- **Frontend:** no frontend code in this story.
- **File path:** `GmailHeaderEnvelopeStream.ts` is PascalCase — matches the existing `GmailConnector.ts`, `GmailScanAdapter.ts` precedent inside `src/plugins/gmail/`.

### Testing strategy

- Pure unit tests only. No Electron harness, no Vitest e2e profile. The story has zero IPC surface.
- Generator-driven mocks are the cleanest way to assert lazy iteration — yield records on demand and assert the test never sees a `await mock.next()` past `limit`.
- Privacy-boundary test (BCC silently dropped) is non-negotiable. Pin it.
- If `tsd` is added, add a single `*.test-d.ts` file for the type-level assertions. Otherwise, use runtime `expect(Object.keys(envelope)).not.toContain('bccEmails')` — less strict but adequate.

### What this story does NOT do (for clarity at PR review)

- ❌ No subject scanning, no tag matching, no AI suggestion writes — those start in Stories 46.2 and 46.3.
- ❌ No new IPC channels, no preload changes, no renderer changes.
- ❌ No DB migrations, no `ai_suggestions` writes, no observation writes.
- ❌ No changes to `EmailService`, `GmailScanService`, `ContactSuggestionPipeline`, or any existing scan classifier.
- ❌ No Outlook 365 implementation — Epic 37 will adopt this contract when it lands. The Story 46.1 type just leaves the door open via the `'gmail' | 'outlook'` union.

### Project Structure Notes

Files to CREATE:

- `src/plugins/gmail/GmailHeaderEnvelopeStream.ts` (commercial license)
- `tests/unit/plugins/core/email-header-envelope-types.test.ts`
- `tests/unit/plugins/gmail/GmailHeaderEnvelopeStream.test.ts`
- `tests/unit/plugins/gmail/gmailPlugin.emitHeaders.test.ts`

Files to UPDATE:

- `src/plugins/core/types.ts` — add `EmailHeaderEnvelope`, `EmitHeadersOptions`, optional `emitHeaders` on `Plugin`, `isEmailHeaderEmitter` type guard.
- `src/plugins/core/index.ts` — re-export the new types.
- `src/plugins/gmail/index.ts` — add `_envelopeStream` field, construct in `onLoad`, implement `emitHeaders()`, nil-out in `onUnload`.
- `src/plugins/gmail/services/GmailService.ts` — possibly add ONE `@internal getCachedHeaders()` method if no existing iterator exposes the cache (verify first).

NO file should be moved, renamed, or split as part of this story.

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-46-email-metadata-tag-linking.md` § "Story 46.1: Email Header Envelope Contract & Connector Emission"
- Plugin contract canonical types: `src/plugins/core/types.ts`
- Plugin lifecycle reference (Gmail-as-first-plugin precedent): `src/plugins/gmail/index.ts`
- Adjacent capability pattern (capability interface alternative): `src/plugins/core/types.ts` → `IScanCapablePlugin`
- Existing Gmail scan path (do NOT modify): `src/services/kg/integrations/GmailScanService.types.ts`, `src/plugins/gmail/services/GmailScanService.ts`
- Story 5.2 (origin of the cached Gmail headers we reuse): `_bmad-output/implementation-artifacts/5-2-discover-contacts-from-gmail.md` (read first 100 lines for the header-cache contract; the file should describe what's already on disk vs. in memory)
- Story 44.1 (template this story is shaped after): `_bmad-output/implementation-artifacts/44-1-linkedin-tab-shell-and-connect-flow.md`
- CLAUDE.md → "Plugin System" — confirms `src/plugins/core/` is exempt from `no-restricted-imports`, so adding type re-exports there is fine.
- MEMORY.md → "Narrow handler-service interfaces" + "Defer type tightening in phases" — guidance that informs the narrow `EmitHeadersOptions` shape chosen here rather than a wide `ScanOptions`-style options bag.

## Open Questions for Architect (resolve before merging the story PR)

1. **Capability interface vs. optional method.** The story chose optional method + type guard (see Dev Notes). Confirm before merge — the alternative is a five-line refactor.
2. **Where does Gmail currently cache fetched headers?** If the answer is "headers are fetched on-demand and not cached at all", then Story 46.1's stream needs a small cache or a re-fetch path, which changes the AC9 (no new API calls) constraint. Verify in `GmailService.ts` before starting Task 2.3.
3. **`internalDate` source of truth.** Gmail's `internalDate` is a string of millis-since-epoch. Should `EmailHeaderEnvelope.internalDate` be ISO-8601 (as specified in AC1) or kept as the raw Gmail string? ISO-8601 is more portable for the Outlook 365 case and easier to log; raw is one less transform. Pick one; both are defensible.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
