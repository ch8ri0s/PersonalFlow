---
title: 'Story 90.1 — Import vCard files from the contacts page'
type: 'feature'
created: '2026-12-08'
status: 'in-progress'
baseline_commit: '1ab080610917d0cfc5b14e3e22ccc7369e991858'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-90-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
  - '{project-root}/src/renderer/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `/import-contacts` accepts only one CSV file (`CSVUploadZone` is CSV-only, a wrong file type is silently ignored, there is no real button), so contacts exported from any address book as `.vcf` cannot be brought in (FR-L26, UX-DR57).

**Approach:** Add a reusable main-process vCard import service (pure parser + mapper + in-memory collapse) that feeds the existing `BulkImportService` engine, expose it through one new `bulk-import:import-vcard` channel, and give the page a real "Choose files" chooser that routes one CSV to the unchanged CSV flow or one-or-more vCards to a vCard branch (file list → duplicate options → report).

## Boundaries & Constraints

**Always:**
- vCard 2.1/3.0/4.0: unfold folded lines, QP soft breaks, `CHARSET=` (decode bytes in main; renderer sends base64), bare 2.1 params (`TEL;CELL:`), `itemN.` group prefixes, `\,` `\;` `\n` escapes, 4.0 `tel:` URIs, non-indented 2.1 base64 PHOTO blocks.
- Carry FN/N, TEL, EMAIL, ORG, TITLE, ADR, NOTE. PHOTO and groups (`KIND:group`, `X-ADDRESSBOOKSERVER-KIND:group`, `CATEGORIES`) are not imported; group cards are named in the report.
- Phones go through the existing orchestrator (`normalizePhoneToE164`, system country fallback). Primary email/phone go in singular `email`/`phone`, the rest in `emails[]`/`phones[]` (never the same value in both).
- Entry with no name but an email/phone: imported, `first_name` = that email/phone. Entry with no name, email or phone: not imported, named in the report.
- Collapse duplicates in memory before the engine: same file content (sha-256) imported once; entries sharing an email, an E.164 phone or a UID merged into one.
- Existing-contact dedup goes through `BulkImportDuplication` with threshold `DEFAULT_DEDUP_CONFIG.thresholds.autoMerge` (per-run option); review-band matches create a new contact. Duplicate options = the CSV three (skip / update / create anyway).
- Report: added, merged, skipped counts; per-file "no contacts found"; every not-imported entry named in a real `<ul>`; "photos and groups are not imported" note; failure shows reason + "Try again" (`role="alert"`). Wrong type → inline `role="alert"` message.
- `kg:change` comes from the entity facade after each batch commit (AD-28) — no extra broadcast.
- All new strings `en` + `fr` via `useTranslation()`, plural-aware counts.

**Never:**
- Change CSV mapping, validation, duplicate-detection threshold or execute behaviour.
- Add a new entity or relation type or migration. Postal addresses are stored as a structured `addresses` property on the Contact (like notes), and `location` is filled from the first address when empty.
- Add a dependency for vCard parsing. Build Windows export hints (90.2) or onboarding dialog (Epic 93).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Multi-contact 3.0 file | 3 cards | 3 contacts + Email/Phone/Company relations; added=3 | N/A |
| 2.1 QP + CHARSET | `N;CHARSET=ISO-8859-1;ENCODING=QUOTED-PRINTABLE:Z=E9` | name "Zé" | N/A |
| Empty file | no `BEGIN:VCARD` | file listed as "no contacts found" | N/A |
| Partly unreadable | card without `END:VCARD` | other cards imported; broken entry named | N/A |
| Same person twice | same email in 2 files | one contact; merged count includes the collapse | N/A |
| Same file twice | identical bytes | imported once, listed as duplicate file | N/A |
| Existing contact, skip | auto-merge match | skipped=1, contact untouched | N/A |
| Nothing importable | only groups / unnamed | report lists them, added=0 | N/A |
| Mixed / wrong type | `.csv`+`.vcf`, `.txt`, 2 CSVs | inline announced message, nothing sent | N/A |
| IPC failure | engine throws | reason + "Try again" | ServiceResult error |

</frozen-after-approval>

## Code Map

- `src/services/kg/workflows/bulkImport/BulkImportEngine.ts` -- engine; skip mode returns existing entity without recording -> add additive `skipped` array; pass threshold to duplication helper.
- `src/services/kg/workflows/helpers/BulkImportDuplication.ts` -- `findDuplicate(item)` hardcodes 0.7 -> optional threshold arg (default 0.7, CSV unchanged).
- `src/services/kg/workflows/helpers/types.ts`, `bulkImport/BulkImportTypes.ts` -- add `duplicate_threshold?`, `skipped`.
- `src/services/kg/workflows/contactRelation/orchestrator/ContactRelationsOrchestrator.ts` -- reads `email`/`emails[{address,type,is_primary}]`, `phone`/`phones[{number,type,is_primary}]`, `company`, `job_title`; reuse, do not change.
- `src/electron/handlers/migrated/bulkImport/executionHandlers.ts` -- pattern for the new handler (requires, rate limit); `bulkImportRequirements`.
- `src/electron/validation/featureSchemas.ts` + `schemas.ts` -- Zod registry `schemas.bulkImport`.
- `src/electron/handlers/securityConfig.ts` -- audit list next to `bulk-import:execute`; `bulk-import:` prefix already allowlisted (`src/shared/ipcChannelAllowlist.ts`), generic invoke (no preload module).
- `src/renderer/src/ipc/operations/miscOperations.ts` `BulkImportOperations` -- add `'import-vcard'` (mirror test `tests/unit/electron/ipc-contract-mirrors.test.ts`).
- `src/renderer/src/pages/ImportContacts.tsx` -- page; CSV stepper stays; vCard is its own branch.
- `src/renderer/src/components/BulkImport/components/DuplicateHandlingOptions.tsx` -- hardcoded strings naming CSV -> i18n, reused by both flows.
- `src/services/kg/extensions/extensionPayloadParsers.ts` `parseVCard` -- minimal Share-Sheet reader; do not reuse (no 2.1/QP/multi-card).
- `tests/integration/graph-change-entity-writes.test.ts`, `tests/integration/kg/helpers/kg-test-setup.ts` -- real-SQLite env (`bulkImportService`, `contactRelationService`) + recording GraphChangePort.

## Tasks & Acceptance

**Execution:**
- [ ] `src/services/kg/workflows/vcard/vcardParser.ts` -- pure parser: bytes/text -> cards + unreadable entries -- core format support.
- [ ] `src/services/kg/workflows/vcard/vcardToContact.ts` -- card -> contact data (names, fallback name, emails/phones split, org, title, notes, addresses, location) or not-importable reason.
- [ ] `src/services/kg/workflows/vcard/VCardImportService.ts` -- `importVCardFiles(bulkImportService, {files, duplicate_handling, user_id})`: decode, hash-dedupe files, parse, collapse, run engine, build report -- reusable by Epic 93.
- [ ] Engine/duplication/types files above -- `duplicate_threshold`, `skipped`.
- [ ] `src/electron/handlers/migrated/bulkImport/vcardHandlers.ts` + register in the bulk-import group; schema (files 1..50, each <=10MB base64, `duplicate_handling` enum); securityConfig; renderer op.
- [ ] `src/renderer/src/components/BulkImport/ContactFileChooser.tsx` (+ hook) -- real button + drop zone, `multiple`, `.csv,.vcf`, classification, announced error; keep `csv-upload-zone-input` testid.
- [ ] `src/renderer/src/components/BulkImport/VCardImportFlow.tsx` -- file list (remove), duplicate options, importing (`aria-busy`), report, failure + Try again.
- [ ] `ImportContacts.tsx`, `DuplicateHandlingOptions.tsx`, `en.json`, `fr.json` -- wire + strings.
- [ ] Tests: unit parser/mapper/service (matrix rows), handler, engine skipped/threshold, chooser + flow components; integration real-SQLite: two files same person -> one contact, phones E.164, Contact `created` changes recorded.

**Acceptance Criteria:**
- Given `/import-contacts`, when one CSV is chosen, then the existing mapping -> validation -> options -> execute flow runs unchanged.
- Given vCards are imported, when the import commits, then open graph views receive `kg:change` for the created contacts.

## Implementation Notes

## Spec Change Log

## Review Triage Log

## Design Notes

Spec is above 1600 tokens because one user goal spans parser, engine, IPC and UI; kept whole (splitting would ship an unreachable parser). Merged-into-existing contacts get property updates only (CSV parity: the engine does not create relations on merge) -- log as DW if review agrees.

## Verification

**Commands:**
- `npm run typecheck` -- no errors
- `npm run lint` -- no errors
- `npx vitest run tests/unit/services/kg/workflows/vcard tests/unit/handlers/bulkImport tests/unit/electron/ipc-contract-mirrors.test.ts` -- pass
- `npx vitest run --project integration tests/integration/vcard-import.integration.test.ts` -- pass
- `npm run validate:ipc` -- no new drift
