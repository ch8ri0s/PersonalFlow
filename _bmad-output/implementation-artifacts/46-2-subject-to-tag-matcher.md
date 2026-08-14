# Story 46.2: Subject-to-Tag Matcher (Existing Tags Only)

Status: ready-for-dev

## Story

As a PersonalFLOW user with several `Tag` entities already in my graph,
I want the workflow to recognize when an email subject contains the name of one of my tags,
so that the system can propose linking the email's participants to that tag (Story 46.3 turns those hits into suggestions).

**Epic context:** Story 46.2 is the **pure-function matching layer** that consumes `EmailHeaderEnvelope` (Story 46.1) and produces structured "tag hit" records. It owns regex precompilation, Unicode normalization, denylist application, and the per-tag opt-out check from `tag.inferFromEmail`. It does NOT write to the database, does NOT create suggestions, does NOT touch the AI suggestion repository — that comes in Story 46.3.

**Audience:** Backend only. New file `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` with the `SubjectTagMatcher` helper inside it (or alongside it as a co-located module — see Dev Notes). The workflow service itself is bootstrapped here but only wired to the matcher.

**Privacy boundary:** Matcher consumes `EmailHeaderEnvelope` only — no body, no snippet (privacy follows from the type chosen in Story 46.1). The matcher is **fully deterministic** — no LLM call, no network access, no PII leaving the local process.

## Acceptance Criteria

1. **AC1 — Existing-Tag-Only matcher.** The matcher loads ALL active `Tag` entities (`type='Tag'`, `is_current=1`) at construction time and exposes one method `match(envelope: EmailHeaderEnvelope): TagHit[]`. New-tag promotion is OUT OF SCOPE for this story — see Story 46.5. If no Tag entities exist in the graph, `match()` returns `[]` for every envelope without error.

2. **AC2 — Word-boundary, case-insensitive matching.** A tag named `"Project Falcon"` matches the subject `"Re: Project Falcon — Q3 planning"` and `"PROJECT FALCON KICKOFF"` and `"project   falcon update"` (multi-space tolerant), but does NOT match `"projectfalconry"` or `"falconry tips"` (no `"Project Falcon"` substring) or `"falcon"` alone. Implementation uses precompiled `RegExp` with `\b…\b` word boundaries, the `i` flag, and `\s+` between multi-word tokens.

3. **AC3 — Unicode normalization (NFKC) with confidence penalty.** Before matching, both the subject and the tag name are NFKC-normalized. The matcher records whether normalization changed either string. If yes, the per-hit confidence is reduced by `0.05` (a soft "weaker textual match" signal). Confidence floor for emit remains 0.7 by default (Story 46.7 settings).

4. **AC4 — Re: / Fwd: prefix stripping.** Before matching, leading reply/forward markers are stripped iteratively (so `"Re: Fwd: Re: Project Falcon"` becomes `"Project Falcon"`). The stripping uses a single precompiled regex `^(?:re|fwd|fw|rv|tr|aw|sv)\s*:\s*` (case-insensitive, multi-language — covers EN/FR/DE/SE/NL/RU which are the user-visible locales). After stripping, the remaining subject is matched normally.

5. **AC5 — Subject denylist.** A configurable list of regex patterns can suppress the entire envelope before matcher invocation. Defaults: `^automated\s+notification:`, `^do[- ]not[- ]reply`, `^undelivered\s+mail\s+returned`. If ANY pattern matches the (un-stripped) subject, `match()` returns `[]` and records a debug-level log line with `{ messageId, reason: 'denylist', pattern: ... }`. Configuration is read from settings (Story 46.7) but in this story the matcher accepts the array via constructor for unit-test isolation.

6. **AC6 — Per-tag opt-out (`inferFromEmail`).** When loading tags at construction time, the matcher skips any tag whose `properties.inferFromEmail === false`. The default (absent property OR `true`) is to include the tag. If a tag is mid-batch toggled to `false`, the change applies to the NEXT matcher instance — the matcher does NOT re-read settings mid-run (no surprise behavior changes within a batch).

7. **AC7 — Multiple hits per envelope.** A subject like `"Project Falcon + Q3 Roadmap planning"` against tags `{Project Falcon, Q3 Roadmap}` returns TWO `TagHit` entries, one per tag. Confidence is computed independently per hit (no joint scoring).

8. **AC8 — Confidence scoring.** Default confidence: `1.0` for an exact word-boundary match on a normalized subject. Subtract `0.05` if NFKC normalization changed either string (AC3). Subtract `0.05` if Re:/Fwd: stripping was applied (AC4 — slight signal weakening: replies and forwards are noisier). Subtract `0.10` if the matched span is the LAST word of the subject AND is a common English word that's also a tag (e.g., tag `"team"` matches `"Friday Update Team"` — the trailing position is weaker signal; "common English word" determined by a small embedded stop-list, NOT a full dictionary).

9. **AC9 — `TagHit` shape.** Each hit is `{ tagId: string; tagName: string; matchKind: 'subject_exact' | 'subject_normalized' | 'subject_after_strip'; confidence: number; matchedSpan: { start: number; end: number; text: string }; }`. `matchedSpan` indices reference the _post-stripping, post-normalization_ subject — used for evidence rendering in Story 46.6. The original raw subject excerpt for inbox display is generated downstream by truncating the original subject; the span is only for explainability.

10. **AC10 — Empty-subject and empty-tags fast paths.** If `envelope.subject === ''`, return `[]` immediately. If the matcher loaded zero eligible tags, return `[]` immediately. Both paths exercised by unit tests.

11. **AC11 — Performance: 5 ms p95 for one subject against 500 tags.** Implementation precompiles ONE combined regex per matcher instance (alternation over all tag patterns) so a single `RegExp.prototype.matchAll` scan over the subject finds all hits in one pass. NOT one regex per tag executed sequentially — that's the naive O(N·M) shape. Test on a synthetic 500-tag corpus and assert wall-time bounds; fail the test if regressing.

12. **AC12 — Stable hit ordering.** Results are ordered by `matchedSpan.start` ascending. Ties (two tags matching at the same offset — possible for overlapping tag names like `"AI"` and `"AI Strategy"`) break by tag-name length DESCENDING (longer match wins the earlier slot). Stable ordering means snapshot tests are deterministic.

## Tasks / Subtasks

- [ ] **Task 1 — Scaffold `EmailMetadataTagWorkflow` service** (AC: 1)
  - [ ] 1.1 Create `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` (EUPL-1.2 license header). Extends `BaseService` from `src/services/BaseService.ts` (look at `TagNormalizationService` for a structurally similar precedent).
  - [ ] 1.2 Constructor takes `{ db, entityService, settingsService }` — narrow dependency interfaces (Backend rule: `<Service>Like` interfaces per CLAUDE.md "Narrow handler-service interfaces"). Define `EntityServiceLike`, `SettingsServiceLike` at top of file.
  - [ ] 1.3 Add a stub method `async runBatch(envelopes: AsyncIterable<EmailHeaderEnvelope>): Promise<RunStats>` — leave the body as `// TODO Story 46.3` for now. This story only delivers matcher + workflow scaffolding.
  - [ ] 1.4 Register the workflow service in the service-construction file (likely `src/electron/ElectronServices.ts` or `src/services/serviceFactory.ts`) but DO NOT register handlers yet — no IPC channels in this story.

- [ ] **Task 2 — `SubjectTagMatcher` implementation** (AC: 2, 3, 4, 6, 7, 8, 11, 12)
  - [ ] 2.1 Create `src/services/kg/workflows/email-metadata/SubjectTagMatcher.ts` (sub-folder for Epic 46 internals). Module exports the class plus the `TagHit` and `MatcherTagConfig` types.
  - [ ] 2.2 Constructor accepts `{ tags: MatcherTagConfig[]; denylistPatterns: RegExp[]; }` where `MatcherTagConfig = { id: string; name: string; }` (entities already filtered for `inferFromEmail !== false` by Task 3).
  - [ ] 2.3 Build one combined alternation regex at construction: `new RegExp('\\b(?:' + tags.map(t => escapeForCharClass(t.name)).join('|') + ')\\b', 'giu')`. Use the `u` (Unicode) flag so `\b` respects Unicode word boundaries on V8.
  - [ ] 2.4 `escapeForCharClass(name)` escapes regex metacharacters AND replaces internal `\s+` runs in the tag name with `\\s+` so `"Project Falcon"` matches `"Project   Falcon"`.
  - [ ] 2.5 `match(envelope)` flow: empty-subject fast path → denylist scan against raw subject → Re:/Fwd: strip (record `stripped: boolean`) → NFKC-normalize (record `normalized: boolean`) → run combined regex with `matchAll` → for each match, look up the original tag config by case-insensitive name → compute confidence (AC8) → assemble `TagHit` → sort per AC12.

- [ ] **Task 3 — Tag loading + `inferFromEmail` filter** (AC: 1, 6)
  - [ ] 3.1 Add a private method `EmailMetadataTagWorkflow.loadEligibleTags(): Promise<MatcherTagConfig[]>` that calls `entityService.getEntitiesByType('Tag')` (existing method — see `TagNormalizationService.loadTagCache()` for precedent at `src/services/kg/workflows/TagNormalizationService.ts:97`), filters `tag.properties?.inferFromEmail !== false`, maps to `{ id, name: tag.properties?.name || tag.name }`.
  - [ ] 3.2 Workflow constructs a fresh `SubjectTagMatcher` at the START of each `runBatch` — eligible tags are snapshotted per run (AC6).
  - [ ] 3.3 Stub the denylist loader to read from `settingsService.get('email_metadata_workflow.denylist_patterns')` returning `string[]`; fall back to the defaults (AC5) if unset. Compile to `RegExp` array once per run.

- [ ] **Task 4 — `Re:` / `Fwd:` iterative stripper utility** (AC: 4)
  - [ ] 4.1 Add `stripReplyForwardPrefix(subject: string): { stripped: string; didStrip: boolean }` in the same folder. Iteratively apply the prefix regex until no further match — capture `didStrip` as `true` if at least one strip occurred.
  - [ ] 4.2 Add a small comment listing the supported locale prefixes (EN/FR/DE/SE/NL/RU) and pointing at the locale-tag list maintained in i18n (so future locales can be added consistently).

- [ ] **Task 5 — Unit tests** (AC: all)
  - [ ] 5.1 `tests/unit/services/kg/workflows/email-metadata/SubjectTagMatcher.test.ts` — 25 tests minimum covering: exact match, case-insensitive, multi-space tag-name tolerance, no-substring-false-positive, Re:/Fwd:/Fw:/Rv:/Tr:/Aw:/Sv: stripping (one test per prefix), repeated stripping, NFKC normalization (München vs. Munchen), denylist suppression, empty subject, empty tags list, `inferFromEmail: false` excluded, multiple hits ordering, overlapping tag tie-breaker (length DESC), confidence base + 3 penalty types, performance budget (500 tags, 100 subjects, total < 500 ms — generous on CI), stable ordering snapshot.
  - [ ] 5.2 `tests/unit/services/kg/workflows/EmailMetadataTagWorkflow.test.ts` — 5 tests covering: workflow loads only `Tag` entities with `inferFromEmail !== false`, fresh matcher per `runBatch`, denylist comes from settings (with fallback), empty graph returns empty stats, runBatch is currently a no-op stub returning `{ envelopesProcessed: 0, hitsProduced: 0 }`.
  - [ ] 5.3 NO integration test, NO Electron harness — pure logic.

- [ ] **Task 6 — Backfill / observability hook (lightweight)** (AC: 5)
  - [ ] 6.1 When a denylist pattern suppresses a subject, log at `debug` level via the project's `logger` (`src/utils/logger.ts`) with structured fields `{ workflow: 'email_metadata_tag', reason: 'denylist', messageId, pattern }`. Do NOT log the raw subject text (PII risk — subjects may contain personal information).
  - [ ] 6.2 No PostHog event yet — telemetry hooks land in Story 46.6 (review-time signals).

## Dev Notes

### Why a combined alternation regex (and not one regex per tag)

The naive approach — `for (const tag of tags) { regex = compile(tag); subject.match(regex); }` — is `O(N_tags × N_chars_subject)`. With 500 tags and subjects 50–200 chars, that's measurable on a real machine and exhausts the AC11 budget.

A single combined regex `\b(?:Tag1|Tag2|…|TagN)\b` with the `g` flag and `matchAll` runs in roughly one linear pass over the subject regardless of N_tags. V8's regex engine handles 500-branch alternations well. Profile-validated approach in similar codebases.

The only subtle thing: when the alternation matches, we need to know WHICH tag matched. Strategy: the `match[0]` substring is the matched text — case-insensitive lookup in a `Map<string-lower, MatcherTagConfig>` gets back the tag id. Cost: O(1) per hit.

### NFKC normalization edge cases

NFKC normalizes compatibility characters (ligatures, full-width vs. half-width, accent compositions). Worth knowing:

- `"München"` (NFC) and `"Münchẹn"` (some weird input form) collapse to the same NFKC. Good — we _want_ this for accidentally-pasted compatibility forms.
- `"AI"` (Latin) vs. `"ＡＩ"` (full-width Latin) collapse — also good for tag matching.
- Emoji and ZWJ sequences are not affected — they stay as-is. We don't tag-match emoji.

The `0.05` confidence penalty for normalization is a soft signal: the user typed something _not_ in normalized form, which usually means a paste or autocomplete artifact. Not necessarily wrong, but slightly less canonical.

### Reply/forward prefix locale coverage

PersonalFLOW supports EN + FR in renderer i18n today (per `frontend/CLAUDE.md`). Email clients send Re:/Fwd: in many more locales depending on the sender's setup. Including DE/SE/NL/RU at minimum is a low-cost win because the prefix-strip regex doesn't get measurably slower for a handful more alternations. If a future locale is missed, the consequence is "matcher sees `Sv: Project Falcon`" and may still match (because `Sv:` contains no tag-name characters and `\b` boundaries are forgiving) — but confidence won't get the `-0.05` strip penalty. Mild precision regression, not a correctness break.

### Why `SubjectTagMatcher` lives under `email-metadata/` sub-folder

Epic 46 will accumulate several module-level helpers (matcher, n-gram extractor for Story 46.5, cluster hasher for Story 46.4, denylist loader). Grouping them under `src/services/kg/workflows/email-metadata/` keeps `workflows/` from sprawling and signals "these belong together; refactor as a unit."

Precedent for sub-folder pattern: `src/services/kg/workflows/deduplication/` already exists per CLAUDE.md.

### Library/version notes

- No new dependencies. Native `RegExp`, native `String.prototype.normalize('NFKC')` (Node 14+, well past project minimum).
- The `u` flag is required for accurate `\b` boundaries on non-ASCII tag names. Verify Node target supports it (it has since Node 12).

### Existing patterns to mirror

- **BaseService extension pattern:** `src/services/kg/workflows/TagNormalizationService.ts` — same constructor shape, same narrow `<Service>Like` interface pattern, same `initializeService()` no-op stub. Copy the structure verbatim.
- **logger usage:** `import { logger } from '../../../utils/logger';` at the top of `TagNormalizationService.ts` shows the project's logger import path from `src/services/kg/workflows/`.
- **Settings access:** `SettingsService.get(key)` returns `Promise<string | null>` — parse the JSON array string yourself; do not invent a "getJson" wrapper for this story (premature abstraction).

### Testing strategy

- Pure unit tests. The matcher is pure-function-shaped (input → output), so tests are simple `expect(matcher.match(envelope)).toEqual([...])` patterns.
- For the performance test, use `performance.now()` (available in modern Node) — sleep budget includes harness warmup, so run 100 subjects and divide. Failing the budget is not flaky if the budget is generous (500 ms total for 100×500 = 50k matches is plenty).
- Snapshot the hit-ordering test — overlapping-tag tie-break order is the kind of subtle behavior that benefits from a snapshot.

### What this story does NOT do

- ❌ No DB writes, no `ai_suggestions` rows — Story 46.3.
- ❌ No new-tag promotion from N-grams — Story 46.5.
- ❌ No participant resolution (matching `fromEmail` to a Contact entity) — Story 46.3.
- ❌ No settings UI for denylist — Story 46.7 (this story reads settings; the UI ships in 46.7).
- ❌ No LLM call in any path — the matcher is deterministic.

### Project Structure Notes

Files to CREATE:

- `src/services/kg/workflows/EmailMetadataTagWorkflow.ts` (workflow scaffold + service registration)
- `src/services/kg/workflows/email-metadata/SubjectTagMatcher.ts` (matcher class + types)
- `src/services/kg/workflows/email-metadata/stripReplyForwardPrefix.ts` (utility)
- `tests/unit/services/kg/workflows/email-metadata/SubjectTagMatcher.test.ts`
- `tests/unit/services/kg/workflows/EmailMetadataTagWorkflow.test.ts`

Files to UPDATE:

- Service registration point (likely `src/electron/ElectronServices.ts` or equivalent service factory — verify) — register `EmailMetadataTagWorkflow` in the construction graph so it's available for handlers added in later stories. No handler registration in this story.

NO existing tag-related code is modified. `TagNormalizationService` is read-only inspiration, not touched.

### Previous Story Intelligence (Story 46.1)

- `EmailHeaderEnvelope` is the input — import from `src/plugins/core/types` re-export.
- `subject` is guaranteed to be a string (possibly empty), not `null/undefined` — Story 46.1 AC5. The matcher can assume this.
- `fromEmail`, `toEmails`, `ccEmails` are guaranteed lowercased and trimmed (Story 46.1 AC4) — but Story 46.2 doesn't use them yet (participant resolution is Story 46.3).

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-46-email-metadata-tag-linking.md` § "Story 46.2"
- Story 46.1: `_bmad-output/implementation-artifacts/46-1-email-header-envelope-contract.md` (input type contract)
- TagNormalizationService precedent: `src/services/kg/workflows/TagNormalizationService.ts`
- Tag utilities (deterministic color, sanitization): `src/services/kg/utils/tagUtils.ts`
- BaseService class: `src/services/BaseService.ts`
- MEMORY.md → "Narrow handler-service interfaces" — narrow `<Service>Like` interfaces over fat aggregate
- MEMORY.md → "PII-log regex matches by substring" — informs why we log `messageId` but NOT `subject` text in the denylist path

## Open Questions for Architect

1. **Subfolder vs. flat location for matcher.** Story chose `src/services/kg/workflows/email-metadata/SubjectTagMatcher.ts`. Alternative: keep it flat under `workflows/` as `EmailMetadataSubjectTagMatcher.ts`. Verify which pattern the team prefers — the `deduplication/` precedent suggests the subfolder.
2. **Where does `EmailMetadataTagWorkflow` get registered?** Need to confirm the service-factory entry point — `src/electron/ElectronServices.ts` is the likely candidate but verify before editing.
3. **Locale set for Re:/Fwd: stripper.** EN/FR are guaranteed required (user-facing locales). DE/SE/NL/RU are guesses. Confirm with the i18n owner.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
