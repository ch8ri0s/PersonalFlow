---
title: 'Story 90.1 — Import vCard files from the contacts page'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: '1ab080610917d0cfc5b14e3e22ccc7369e991858'
route: 'dispatch'
review_loop_iteration: 1
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-90-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: '30381cf35caf08897eacf04778378ea75a527e12'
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

| Scenario               | Input / State                                         | Expected Output / Behavior                          | Error Handling      |
| ---------------------- | ----------------------------------------------------- | --------------------------------------------------- | ------------------- |
| Multi-contact 3.0 file | 3 cards                                               | 3 contacts + Email/Phone/Company relations; added=3 | N/A                 |
| 2.1 QP + CHARSET       | `N;CHARSET=ISO-8859-1;ENCODING=QUOTED-PRINTABLE:Z=E9` | name "Zé"                                           | N/A                 |
| Empty file             | no `BEGIN:VCARD`                                      | file listed as "no contacts found"                  | N/A                 |
| Partly unreadable      | card without `END:VCARD`                              | other cards imported; broken entry named            | N/A                 |
| Same person twice      | same email in 2 files                                 | one contact; merged count includes the collapse     | N/A                 |
| Same file twice        | identical bytes                                       | imported once, listed as duplicate file             | N/A                 |
| Existing contact, skip | auto-merge match                                      | skipped=1, contact untouched                        | N/A                 |
| Nothing importable     | only groups / unnamed                                 | report lists them, added=0                          | N/A                 |
| Mixed / wrong type     | `.csv`+`.vcf`, `.txt`, 2 CSVs                         | inline announced message, nothing sent              | N/A                 |
| IPC failure            | engine throws                                         | reason + "Try again"                                | ServiceResult error |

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

- [x] `src/services/kg/workflows/vcard/vcardParser.ts` -- pure parser: bytes/text -> cards + unreadable entries -- core format support.
- [x] `src/services/kg/workflows/vcard/vcardToContact.ts` -- card -> contact data (names, fallback name, emails/phones split, org, title, notes, addresses, location) or not-importable reason.
- [x] `src/services/kg/workflows/vcard/VCardImportService.ts` -- `importVCardFiles(bulkImportService, {files, duplicate_handling, user_id})`: decode, hash-dedupe files, parse, collapse, run engine, build report -- reusable by Epic 93.
- [x] Engine/duplication/types files above -- `duplicate_threshold`, `skipped`.
- [x] `src/electron/handlers/migrated/bulkImport/vcardHandlers.ts` + register in the bulk-import group; schema (files 1..50, each <=10MB base64, `duplicate_handling` enum); securityConfig; renderer op.
- [x] `src/renderer/src/components/BulkImport/ContactFileChooser.tsx` (+ hook) -- real button + drop zone, `multiple`, `.csv,.vcf`, classification, announced error; keep `csv-upload-zone-input` testid.
- [x] `src/renderer/src/components/BulkImport/VCardImportFlow.tsx` -- file list (remove), duplicate options, importing (`aria-busy`), report, failure + Try again.
- [x] `ImportContacts.tsx`, `DuplicateHandlingOptions.tsx`, `en.json`, `fr.json` -- wire + strings.
- [x] Tests: unit parser/mapper/service (matrix rows), handler, engine skipped/threshold, chooser + flow components; integration real-SQLite: two files same person -> one contact, phones E.164, Contact `created` changes recorded.

**Acceptance Criteria:**

- Given `/import-contacts`, when one CSV is chosen, then the existing mapping -> validation -> options -> execute flow runs unchanged.
- Given vCards are imported, when the import commits, then open graph views receive `kg:change` for the created contacts.

## Implementation Notes

- New service lives in `src/services/kg/workflows/vcard/` (parser, mapper, `importVCardFiles`); handler `bulkImport/vcardHandlers.ts`; UI `ContactFileChooser`, `VCardImportFlow`, `VCardImportReportView`. `CSVUploadZone` and its upload-only children were removed (no other importers). CSV `bulk-import:execute` response strips the new engine `skipped` array so its wire shape is unchanged.
- Integration test runs under vitest project `node-db` (there is no `integration` project).
- Coordinator security review (2026-12-08): vCard contents redacted from audit params; parser continuation handling made linear with per-line and line-count caps.

## Spec Change Log

## Review Triage Log

| #   | Source                        | Finding                                                                    | Verdict | Evidence / route                                                                                                   |
| --- | ----------------------------- | -------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------ |
| 1   | verification-gap              | Factory 10 MB payload cap rejects vCard sets the chooser/schema accept     | high    | `ipcHandlerFactory.ts` checks `maxPayloadSize` before validation; schema allowed 50×10 MB. patch: total cap + test |
| 2   | security review               | `content_base64` reaches audit log through sanitizeParams                  | medium  | channel in `auditSensitiveChannels`; sanitizer keys lacked it. patch                                               |
| 3   | security review               | `joinContinuation` recomputes QP state per continuation (O(n²))            | medium  | `isQuotedPrintableLine(current)` on the accumulated string each line. patch + caps                                 |
| 4   | blind, edge                   | Undeclared charset decoded as UTF-8 only (1252 → U+FFFD)                   | medium  | `decodeBytes` defaults to utf-8 with no fatal fallback. patch                                                      |
| 5   | blind, edge                   | `mergeDrafts` leaks email stand-in as first name of last-name-only contact | medium  | `named.first_name ?? other.first_name`. patch                                                                      |
| 6   | edge                          | Switchboard number with different extensions collapses colleagues          | medium  | `phoneKey` drops extension. patch                                                                                  |
| 7   | blind                         | Collapse merges different people sharing email/phone, transitively         | medium  | frozen rule mandates key-based merge; needs name rule. defer DW-431                                                |
| 8   | blind, edge                   | Failed collapsed group names only first entry                              | low     | `group.entries[0]` only. patch                                                                                     |
| 9   | blind                         | "merged" copy says "with an existing one" but includes in-file collapses   | low     | en/fr strings. patch                                                                                               |
| 10  | edge, verification-gap        | Drops accepted while CSV uploads                                           | low     | drop handlers not gated by `isUploading`. patch                                                                    |
| 11  | blind, edge                   | React key collisions for repeated/same-named files                         | low     | keys from name/status only. patch                                                                                  |
| 12  | edge                          | Group card without FN shows raw N with semicolons                          | low     | `firstText(card,'N')`. patch                                                                                       |
| 13  | blind                         | Focus lost on view switch; report not announced                            | medium  | views unmount focused control. patch                                                                               |
| 14  | blind                         | `reset` in `useVCardImport` unused                                         | low     | no caller. patch (delete)                                                                                          |
| 15  | blind                         | Update mode overwrites notes/location; merges create no relations          | medium  | engine `updateEntity(item.data)`, CSV parity. defer DW-432                                                         |
| 16  | blind, edge, verification-gap | Rolled-back batch counted created + failed                                 | medium  | pre-existing engine `handleBatchFailure`. defer DW-433                                                             |
| 17  | verification-gap              | Relation-failure warnings not in report                                    | low     | `engine.warnings` unread. defer DW-434                                                                             |
| 18  | blind                         | URL/BDAY/NICKNAME etc. dropped                                             | false   | PRD FR-L26 lists the carried fields; others out of scope                                                           |
| 19  | blind                         | Company-only cards reported as "no name"                                   | low     | rare Apple company cards; fix adds a reason/branch. reject                                                         |
| 20  | blind                         | No progress/cancel for large imports                                       | low     | not in ACs; total cap (#1) bounds size. reject                                                                     |
| 21  | blind                         | vCard imports leave no history session                                     | low     | not in ACs. reject                                                                                                 |
| 22  | blind                         | Raw error text in failure state                                            | low     | same as CSV; reason shown as AC asks. reject                                                                       |
| 23  | blind                         | CSV `skipped` stripped though UI declares it                               | false   | intentional: CSV wire shape must stay unchanged                                                                    |
| 24  | edge                          | KIND:org/location imported as person                                       | low     | rare; needs new reason. reject                                                                                     |
| 25  | edge                          | Nested AGENT vCard / UTF-16 without BOM                                    | low     | rare formats; guards add branches. reject                                                                          |
| 26  | edge                          | Removed CSV requirements panel and selected-file display                   | low     | upload panel, not mapping/validation/duplicates; limits string kept. reject                                        |
| 27  | blind                         | PREF=2/3 ordering, "Dr." title in FN split                                 | low     | cosmetic, rare. reject                                                                                             |

## Design Notes

Spec is above 1600 tokens because one user goal spans parser, engine, IPC and UI; kept whole (splitting would ship an unreachable parser). Merged-into-existing contacts get property updates only (CSV parity: the engine does not create relations on merge) -- logged as DW-432.

## Verification

**Commands:**

- `npm run typecheck` -- no errors
- `npm run lint` -- no errors
- `npx vitest run tests/unit/services/kg/workflows/vcard tests/unit/handlers/bulkImport tests/unit/electron/ipc-contract-mirrors.test.ts` -- pass
- `npx vitest run --project node-db tests/integration/vcard-import.integration.test.ts` -- pass
- `npm run validate:ipc` -- no new drift

### Review Findings

Post-merge review pass 2 (2026-12-09), against `b8448e200` (#1146): 4 layers (blind hunter, edge-case hunter, verification gap, acceptance auditor), every finding verified against dev.

- [x] [Review][Patch] A failed collapsed group counts its entries as both merged and not imported; an index the engine records twice (item error plus batch rollback) is listed twice [src/services/kg/workflows/vcard/VCardImportService.ts:128]
- [x] [Review][Patch] In-card phone dedup uses raw digits, not `phoneKey`, so `+41 79 123 45 67` and `079 123 45 67` on one card land in both `phone` and `phones[]` [src/services/kg/workflows/vcard/vcardToContact.ts:156]
- [x] [Review][Patch] EMAIL values without `@` (`n/a`, `-`) are kept, become collapse keys and transitively join unrelated people [src/services/kg/workflows/vcard/vcardToContact.ts:128]
- [x] [Review][Patch] A schema-rejected request is logged with raw params, so a rejected `bulk-import:import-vcard` call writes every base64 vCard (names, emails, phones) at warn level [src/electron/handlers/ipcHandlerFactory.ts:263]
- [x] [Review][Patch] A QP value ending in `=` swallows the following `END:VCARD`, turning a valid card into an unreadable one [src/services/kg/workflows/vcard/vcardParser.ts:218]
- [x] [Review][Patch] No test collapses a national-format and an international-format phone; removing E.164 normalization from `phoneKey` passes every test [tests/unit/services/kg/workflows/vcard/VCardImportService.test.ts]
- [x] [Review][Patch] The integration test imports `ORG:` but never asserts the Company relation from matrix row 1 [tests/integration/vcard-import.integration.test.ts]
- [x] [Review][Patch] The stepper still says "Upload CSV" / "Télécharger CSV" over a chooser that also takes vCards (and "télécharger" means download) [src/renderer/src/i18n/locales/en.json:2930]
- [x] [Review][Patch] Handler doc comment says "≤10 MB each"; the schema caps 7 MB raw in total [src/electron/handlers/migrated/bulkImport/vcardHandlers.ts:5]
- [x] [Review][Patch] A stale CSV upload error reappears on the chooser after taking and leaving the vCard path [src/renderer/src/pages/ImportContacts.tsx:414]
- [x] [Review][Patch] vCard views mix h2/h3, wrap the whole report in an `<output>` live region, and put a focused heading inside `role="alert"` (announced twice) [src/renderer/src/components/BulkImport/VCardImportFlow.tsx:54]
- [x] [Review][Patch] DW-430 lost its `status: open` line when DW-431..434 were inserted [_bmad-output/implementation-artifacts/deferred-work.md:4265]

**Rejected**

- false — "IPC mirror test needs an `import-vcard` entry": the gate extracts channels from the contract and the registry automatically; CI passed with the new channel.
- false — "engine error indices break past 100 groups": `processItem` and `handleBatchFailure` both record the global index (`i + index`, `offset + j`).
- false — "execute handler destructures possibly-undefined `result.data`": `bulkImport` returns data on every success path; unreachable.
- false — "`review_loop_iteration: 0` means no review ran": a 27-row triage log and DW-431..434 record pass 1; only the status flip was missed.
- low — "skip mode reports in-memory collapses as merged": the frozen matrix defines merged as including the collapse; changing it edits the spec.
- low — "`mergeDrafts` can mix first/last names from two entries": only entries already sharing an email/phone/UID are merged (wrong grouping is DW-431).
- low — "digits fallback collapses beyond E.164": identical digit strings are the same number.
- low — "`content_base64` not validated as base64": the renderer encodes it; a guard adds complexity for an unseen path.
- low — "UTF-16 file with a Latin-1 CHARSET decodes as mojibake": contradictory input, not seen from real exporters.
- low — "repeated identical refusal is not re-announced": needs a remount counter for a rare repeat.
- low — "dev builds log vCard base64 via the IPC debug log": development builds only.
- low — "no 25% progress announcement during import": epic-level UX, not in 90.1's ACs (pass-1 triage #20).
- low — "update mode overwrites notes/location", "engine warnings and rejection reason dropped": already tracked as DW-432 and DW-434.
- low — "epic-90 row still backlog": fixed by the tracker PR that follows this review.
