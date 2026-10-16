---
title: 'DW-172 — Gmail revoke-confirmation copy: export + per-contact delete only'
type: 'bugfix'
created: '2026-10-16'
status: 'done'
baseline_revision: '54c5d4af24699035e7e0628a173ddb45550e23a1'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred:
  - summary: >-
      The Mac Contacts revoke clause still ties "delete" to Contacts → Export ("export or delete that data … from Contacts → Export"), which is the same implication DW-172 removed from the Gmail copy.
    evidence: |-
      en.json revokeConfirmExportOrDeleteMac and fr.json revokeConfirmExportOrDeleteMac are unchanged. Contacts → Export only exports (pages/contacts/ContactActions.tsx export item). The DW-172 intent explicitly says to leave the Mac variant alone, so this is pre-existing and out of scope. The new real-catalog test pins the Mac string byte for byte, so a future reword must update that row.
    location: >-
      src/renderer/src/i18n/locales/en.json:1726
    severity: medium
  - summary: >-
      The Mac Contacts revoke clause says "via Delete Imported Contacts in this dialog", but that button lives in the parent IntegrationDetailDialog, not in the revoke confirmation where the sentence is shown.
    evidence: |-
      RevokeConfirmDialog in IntegrationConsentRow.tsx shows only Cancel and Revoke consent. The Delete Imported Contacts control is in IntegrationDetailDialog.tsx. This is pre-existing Mac copy that the intent excludes from DW-172.
    location: >-
      src/renderer/src/i18n/locales/en.json:1726
    severity: low
  - summary: >-
      The "Contacts → Export" breadcrumb in both revoke clauses is approximate. The real path is Contacts page → Actions menu → Export Contacts.
    evidence: |-
      pages/contacts/ContactActions.tsx renders export as the contact-actions-export-item inside the tCommon('actions') dropdown. The label is pre-existing in both the Gmail and Mac strings, and the DW-172 intent prescribes it verbatim.
    location: >-
      src/renderer/src/pages/contacts/ContactActions.tsx:63
    severity: low
---

<intent-contract>

## Intent

**Problem:** The Gmail revoke-consent dialog's third clause (`settings.integrationConsent.revokeConfirmExportOrDeleteGmail`) says "You can export or delete that data at any time from Contacts → Export…". That suggests a way to bulk-delete Gmail data, and no such path exists: Contacts → Export only exports, and there is no Gmail-scoped bulk delete. This breaks FR37's honesty requirement (Story 62.5, Open Question 1).

**Approach:** Act on the recorded 2026-10-06 decision. Rewrite the en and fr values of that one key so they say only what is true: the data can be exported from Contacts → Export, or individual contacts can be removed from the Contacts page. Then pin the rendered copy in the row's unit test.

## Boundaries & Constraints

**Always:** Keep the key name `revokeConfirmExportOrDeleteGmail` (the component and tests already reference it). Keep the "Contacts → Export" / "Contacts → Exporter" path label exactly as written. Keep en/fr key parity. The new copy must name only two actions: export, and removing contacts one at a time from the Contacts page.

**Never:** Do not touch `revokeConfirmExportOrDeleteMac` in either locale. Its "Delete Imported Contacts" path is real. Do not add a Gmail bulk-delete feature, new keys, or a key rename. Do not change `IntegrationConsentRow.tsx` logic. Do not imply that deletion happens via Contacts → Export or that every Gmail-sourced contact can be deleted at once.

## I/O & Edge-Case Matrix

| Scenario   | Input / State                                     | Expected Output / Behavior                                                                                                                                                                      | Error Handling    |
| ---------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Gmail, en  | Gmail consent granted, en catalog, revoke clicked | Third clause renders the new en copy: mentions export via Contacts → Export and removing individual contacts on the Contacts page. No "export or delete", no "Delete Imported Contacts"         | No error expected |
| Gmail, fr  | Same, fr catalog                                  | Renders the new fr copy: mentions exporting via Contacts → Exporter and deleting contacts individually from the page Contacts. No "exporter ou supprimer", no "Supprimer les contacts importés" | No error expected |
| Mac, en/fr | `mac_contacts` consent granted, revoke clicked    | Mac clause renders unchanged and still names Delete Imported Contacts / Supprimer les contacts importés                                                                                         | No error expected |

</intent-contract>

## Code Map

- `src/renderer/src/i18n/locales/en.json:1725` -- current Gmail value: "You can export or delete that data at any time from Contacts → Export, or manage individual contacts from the Contacts page." The Mac sibling is at :1726 (read-only).
- `src/renderer/src/i18n/locales/fr.json:1418` -- current Gmail value: "Vous pouvez exporter ou supprimer ces données à tout moment via Contacts → Exporter, ou gérer les contacts individuellement depuis la page Contacts." The Mac sibling is at :1419 (read-only).
- `src/renderer/src/components/settings/privacy/IntegrationConsentRow.tsx:305-308` -- picks the key: Mac for `mac_contacts`, otherwise Gmail. :175-176 renders `tSettings(exportOrDeleteKey)` in `<p data-testid="integration-consent-revoke-export-or-delete">`. Read-only.
- `src/renderer/src/hooks/app/useTranslation.ts:71` -- `tSettings(key)` resolves to `t('settings.' + key)`. A locale-backed test mock must resolve `settings.<key>` against the JSON catalog.
- `tests/unit/components/settings/privacy/IntegrationConsentRow.test.tsx:67-73` -- identity `useTranslation` mock for `../hooks`. :460-507 is the existing AC4 test: it asserts the rendered key and reads en.json values, and its Gmail check today is only `toContain('export')`.
- `tests/unit/architecture/locale-parity.test.ts` -- checks en/fr key parity. Not affected because no key changes; run it as a guard.
- Contacts page per-contact delete exists (`contacts.deleteContact` "Delete Contact", `deleteModalConfirm` in en.json ~:328/:424). This confirms the new copy describes a real path.

## Tasks & Acceptance

**Execution:**

- `src/renderer/src/i18n/locales/en.json` -- set `revokeConfirmExportOrDeleteGmail` to `"You can export that data at any time from Contacts → Export, or remove individual contacts from the Contacts page."` -- honest copy (DW-172 decision).
- `src/renderer/src/i18n/locales/fr.json` -- set `revokeConfirmExportOrDeleteGmail` to `"Vous pouvez exporter ces données à tout moment via Contacts → Exporter, ou supprimer des contacts individuellement depuis la page Contacts."` -- fr parity of the same claim.
- `tests/unit/components/settings/privacy/IntegrationConsentRow.test.tsx` -- (a) make the hooks mock optionally locale-backed: a `mockLocale` catalog, null by default so every existing test keeps its identity behaviour, reset in `beforeEach`. When set, `tSettings(k)` looks up `settings.<k>` in the catalog. (b) Add tests that render the Gmail row under the en and the fr catalogs, open revoke, and assert the exact new text in `integration-consent-revoke-export-or-delete`, plus the absence of "export or delete"/"exporter ou supprimer" and of the Mac bulk-delete label. (c) Add a test showing the `mac_contacts` row still renders the Delete Imported Contacts / Supprimer les contacts importés copy. (d) Tighten the existing AC4 Gmail value assertion so it fails if "delete" comes back as a verb attached to the export path. -- pins the rendered surface, not just the key.

**Acceptance Criteria:**

- Given a granted Gmail consent rendered with the real en catalog, when the user clicks Revoke, then the third clause reads exactly the new en copy.
- Given a granted Gmail consent rendered with the real fr catalog, when the user clicks Revoke, then the third clause reads exactly the new fr copy.
- Given a granted `mac_contacts` consent in en or fr, when the user clicks Revoke, then the Mac clause is byte-identical to the current value (`git diff` shows no change to either `revokeConfirmExportOrDeleteMac` line).
- Given the edited locale files, when `locale-parity.test.ts` runs, then it passes.

## Spec Change Log

## Review Triage Log

### 2026-10-16 — Review pass

- verdicts: 22 findings — high 0, medium 2, low 14, false 6, maybe-false 0
- findings:
  - `[false]` `[reject]` Blind: `not.toContain` and `toContain` checks after `toBe(expected)` can never fail — the `exportOrDelete`/`macBulkDelete` columns are independent of `expected`, so an edit that rewrites `expected` to bring back "export or delete" fails them. They guard the literal itself.
  - `[low]` `[reject]` Blind: the honesty rule is checked in English only, only up to the export path, and with no bulk-wording ("every/tous") check — real, but the fr `exporter ou supprimer` column and the exact pins catch the DW-172 regression in both locales. A bulk-wording guard would add new assertion logic for a hypothetical future reword.
  - `[low]` `[patch]` Blind: Outlook renders the same key but has no test — added an `outlook` (en) row to the real-catalog `it.each`, with `grantedRow` widened and the title made provider-neutral.
  - `[low]` `[patch]` Blind: epic-62 FR37/FR39, the Story 62.5 AC and story Open Question 1 still read as undecided — appended a dated DW-172 `revisions:` entry, dated amendment notes on FR37, FR39 and the 62.5 retention AC, and marked 62.5 OQ1 resolved in OQ3's style. The FR37 note's claim was verified against `EXPORT_ONLY_INTEGRATION_TYPES` in IntegrationConsentDialog.tsx.
  - `[low]` `[reject]` Blind: English "remove" does not match the "Delete Contact" button — "remove" is the recorded decision's own wording ("individual contacts removed from the Contacts page") and is accurate. Changing it would rewrite this spec's pinned copy.
  - `[low]` `[reject]` Blind: "individual" understates the bulk "Delete selected" — it under-promises rather than over-promises, and "individual" is the decision's wording. The fix would edit this spec's pinned copy.
  - `[low]` `[defer]` Blind: "Contacts → Export" is approximate (real path: Actions → Export Contacts) — pre-existing in both strings, and the intent prescribes the label verbatim. Recorded in `deferred`.
  - `[low]` `[defer]` Blind: the Mac pin freezes "in this dialog", but the Delete Imported Contacts button lives in the parent dialog — pre-existing Mac copy the intent excludes. Recorded in `deferred`.
  - `[low]` `[patch]` Blind: the locale mock comment overstates fidelity (params dropped, bare key on a miss) — narrowed the comment to say params are not interpolated and a miss returns the bare key. No behaviour change.
  - `[false]` `[reject]` Blind: the `loadLocale` type is thrown away by `as any` and hides key typos — a typo yields `undefined`, which fails the assertion loudly, and the pre-change `JSON.parse` was equally `any`. No harm is named beyond cosmetics.
  - `[low]` `[patch]` Edge: the `\b${verb}\w*` list misses inflections (deletion, removal, erasure, wiping) — switched `forbidden` to the stems `remov/delet/clear/eras/wip`, so both loops catch inflected forms.
  - `[low]` `[patch]` Edge: the mock drops interpolation vars — same root as the Blind mock-comment row. The comment was narrowed.
  - `[false]` `[reject]` Edge: a missing fr key returns the raw key where i18next would fall back to en — locale-parity.test.ts enforces identical en/fr key sets, so the fr catalog cannot lack a key en has without failing CI.
  - `[low]` `[patch]` Edge: Outlook falls through to the Gmail key untested — same root as the Blind Outlook row. The `outlook` row was added.
  - `[medium]` `[defer]` Edge: the Mac copy still ties "delete" to Contacts → Export — a real honesty gap of the same class, but pre-existing, and the intent says to leave the Mac variant alone. Recorded in `deferred`.
  - `[low]` `[patch]` Intent: the Outlook surface changed but was untested — same root as the Blind Outlook row. The `outlook` row was added.
  - `[false]` `[reject]` Intent: no existing assertion broke, and the shared mock changed beyond the ask — the mock defaults to identity and resets in `beforeEach`, the pre-existing tests behave as before and pass, and tightening assertions is within "update the assertions".
  - `[low]` `[reject]` Intent: fr is pinned less structurally than en — same root as the Blind en-only-rule row. Rejected for the same reason.
  - `[medium]` `[defer]` Intent: the test asserts a rule for Gmail and its opposite for Mac — same root as the Edge Mac-copy row (the Mac string ties delete to Contacts → Export). Deferred with it.
  - `[false]` `[reject]` Intent: the intent's quoted "current text" was incomplete — descriptive only. The diff edited the actual on-disk string correctly.
  - `[low]` `[reject]` Intent: the key name says "OrDelete"/"Gmail" but also serves Outlook — the naming is pre-existing (Outlook already shared the key). A rename would touch the component, both locales and the tests, and the spec keeps the key by design.
  - `[false]` `[reject]` Intent: the diff carries no artifact, so Artifact-only does not apply — informational, no defect. This matches the run's own assessment.

## Verification

**Commands:**

- `npx vitest run tests/unit/components/settings/privacy/IntegrationConsentRow.test.tsx tests/unit/architecture/locale-parity.test.ts tests/unit/components/settings/panels/IntegrationDetailDialog.test.tsx` -- expected: all pass
- `npm run typecheck` -- expected: exit 0
- `npx eslint tests/unit/components/settings/privacy/IntegrationConsentRow.test.tsx` -- expected: no errors
- `git diff -U0 src/renderer/src/i18n/locales/` -- expected: exactly one changed line per locale, and it is the Gmail key

## Auto Run Result

Status: done

**Summary:** Acted on the 2026-10-06 DW-172 decision. The non-Mac revoke-confirmation clause (`settings.integrationConsent.revokeConfirmExportOrDeleteGmail`) now says only that the data can be exported from Contacts → Export or that individual contacts can be removed from the Contacts page, with no bulk Gmail delete implied. The Mac Contacts variant is unchanged. The copy is pinned on the rendered dialog through the real en/fr catalogs, and epic-62 and the Story 62.5 file now record the decision.

**Files changed:**

- `src/renderer/src/i18n/locales/en.json` — new Gmail clause: "You can export that data at any time from Contacts → Export, or remove individual contacts from the Contacts page."
- `src/renderer/src/i18n/locales/fr.json` — fr parity: "Vous pouvez exporter ces données à tout moment via Contacts → Exporter, ou supprimer des contacts individuellement depuis la page Contacts."
- `tests/unit/components/settings/privacy/IntegrationConsentRow.test.tsx`:
  - an optional locale-backed translation mock (`mockLocale`, identity by default);
  - real-catalog render tests for Gmail en/fr and Outlook en (exact new copy, no "export or delete", no Mac bulk-delete label);
  - Mac en/fr unchanged-copy tests;
  - the AC4 Gmail check tightened so no delete-family verb stem appears up to "Contacts → Export".
- `_bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md` — a dated DW-172 `revisions:` entry, plus appended amendment notes on FR37, FR39 and the Story 62.5 retention AC.
- `_bmad-output/implementation-artifacts/62-5-withdraw-consent-without-disconnecting.md` — Open Question 1 marked resolved by DW-172.

**Review findings breakdown:** 22 findings from 4 layers: Blind 10, Edge 5, Verification-gap 0, Intent 7.

- **Patches applied:** 4 entries, all `low`. Patched counts by verdict: high 0, medium 0, low 4.
  - an Outlook render case (Blind, Edge and Intent rows);
  - inflection-proof verb stems (Edge);
  - narrowed mock comment (Blind, Edge);
  - epic/story decision notes (Blind).
- **Deferred:** 3 entries, recorded in frontmatter `deferred`, all pre-existing and excluded by intent:
  - medium: the Mac clause ties delete to Contacts → Export (Edge and Intent rows);
  - low: the Mac clause says "in this dialog" for a button that lives in the parent dialog;
  - low: the "Contacts → Export" breadcrumb is approximate.
- **Rejected:**
  - `false`:
    - the post-`toBe` checks are tautological — the columns are independent of `expected`;
    - `loadLocale` `as any` hides typos — typos fail loudly;
    - a missing fr key diverges — locale-parity enforces identical key sets;
    - the shared mock changed beyond the ask — it defaults to identity and the existing tests pass;
    - the intent quoted incomplete current text — descriptive only;
    - Artifact-only does not apply — informational.
  - `low`:
    - en-only/prefix-only honesty rule (Blind and Intent rows) — the fr column and exact pins already catch the regression, and a bulk-wording guard would add logic for a hypothetical reword;
    - "remove" vs "Delete Contact" and "individual" understates bulk delete — both are the recorded decision's wording, and the fix would rewrite this spec's pinned copy;
    - the key name says OrDelete/Gmail — pre-existing, the rename churn is not justified, and the spec keeps the key.

**Follow-up review recommendation:** false. This was a first pass, and no `high` and fewer than two `medium` entries were patched.

**Verification performed:**

- `npx vitest run` on IntegrationConsentRow, locale-parity and IntegrationDetailDialog: 3 files and 78 tests passed. I confirmed by name that every I/O-matrix row ran: Gmail en, Gmail fr, Outlook en, Mac en, Mac fr.
- `npm run typecheck`: exit 0.
- `npx eslint` on the test file: exit 0, but the file is ignored by the config. The implementer type-checked it separately with `tsc -p tsconfig.test.json --jsx react-jsx`, which was clean.
- `prettier --check` on all five changed files: clean.
- `git diff -U0` on the locales: exactly one changed line per locale, the Gmail key.

**Residual risks:**

- Outlook shows the same new copy through the shared key. It stays accurate, because per-contact deletion works for any source and no Outlook bulk delete exists.
- The Mac clause keeps its pre-existing "export or delete … from Contacts → Export" wording (deferred).
