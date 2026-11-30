---
title: 'Lot M: honest export/delete paths in the revoke clauses (DW-272, 273, 274)'
type: 'bugfix'
created: '2026-11-24'
status: 'done'
route: 'oneshot'
review_loop_iteration: 0
baseline_commit: 'a0bbb44ad3fafdc73752134743be9b24b641f47b'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Mac Contacts revoke clause (`settings.integrationConsent.revokeConfirmExportOrDeleteMac`) has two errors:

- It says users can "export or delete" the data "from Contacts → Export", but Export only exports (DW-272).
- It points to "Delete Imported Contacts in this dialog". That button is in the Mac Contacts integration details window behind the revoke confirmation, not in the confirmation itself (DW-273).

Both the Mac clause and the Gmail clause also give the export path as "Contacts → Export". The real path is the Contacts page → Actions menu → Export Contacts (DW-274).

**Approach:** Reword both clauses in en and fr.

- Export goes only with the real path "Contacts → Actions → Export Contacts" (fr: "Contacts → Actions → Exporter des Contacts", using the real `contacts.exportContacts` labels).
- Per-contact removal stays "from the Contacts page".
- The Mac bulk delete names its real location: "Delete Imported Contacts in the Integration Details window behind this confirmation" (fr: "Supprimer les contacts importés dans la fenêtre Détails de l'intégration, derrière cette confirmation"). Decision (user, 2026-11-25, after review): the UI calls the integration "Apple Contacts" and the revoke confirmation is an AlertDialog over the "Integration Details" window that holds the button, so the clause names that window rather than "the Mac Contacts integration details".

Update the real-catalog tests in `tests/unit/components/settings/privacy/IntegrationConsentRow.test.tsx` that pin these strings. Then extend the DW-172 guard so the Mac clause, like the Gmail one, carries no delete-family verb up to and including the export path. Close DW-272 to DW-274 in the ledger. Keys, components and dialog structure stay unchanged.

</frozen-after-approval>

## Implementation Notes

- Reworded `settings.integrationConsent.revokeConfirmExportOrDeleteGmail` and `…Mac` in `en.json` and `fr.json`; keys, `IntegrationConsentRow.tsx` and the dialog structure are untouched. Outlook falls back to the Gmail key, so it gets the new path too.
- The fr export path uses the real menu label `contacts.exportContacts` ("Exporter des Contacts"); after review the Mac clause names the window by its real title, `companies.integrationDetails` ("Integration Details" / "Détails de l'intégration"), instead of an integration name.
- `IntegrationConsentRow.test.tsx`: the four pinned real-catalog strings are updated; the DW-172 guard now loops over both clauses with the new export path, and asserts the Mac clause no longer says "this dialog".
- DW-272..274 closed in `deferred-work.md`. Verified: the test file (28 tests) and `scripts/validate-i18n.cjs` pass.
- Review (Blind Hunter) led to a wording decision by the user: the Mac clause names the "Integration Details" window behind the confirmation (the UI calls the integration "Apple Contacts", and the revoke confirmation is an AlertDialog over that window). French guards were added to the real-catalog test.

## Review Triage Log

| #   | Finding                                                                                                                      | Verdict | Evidence                                                                                                                                                                 | Route                                                                            |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| 1   | Mac clause says "Mac Contacts integration details"; the UI says "Apple Contacts" and titles the window "Integration Details" | medium  | `integrationServices.ts:56` uses `integrationServices.appleContacts.name`; the dialog title is `companies.integrationDetails`                                            | HALT → user chose "Integration Details window behind this confirmation"; applied |
| 2   | The revoke confirmation sits over the dialog holding the button, so the new copy implied "elsewhere"                         | medium  | `IntegrationDetailDialog.tsx:216` renders `IntegrationConsentRow`, whose revoke confirmation is an `AlertDialog`                                                         | same root cause as #1; fixed by the same wording                                 |
| 3   | The bulk-delete button may disappear after revoking                                                                          | false   | It renders on `service.status.connected`; `applyConsentBlocked` (`useIntegrationStatus.ts:70-91`) adds `consentBlocked`/`consentWithdrawn` but never changes `connected` | reject                                                                           |
| 4   | French clauses have no delete-verb / "dialog" guard                                                                          | low     | The guard read only `loadLocale('en')`; the fix is a direct mirror of it                                                                                                 | patch (fr loop + `cette boîte de dialogue` check added)                          |
| 5   | Breadcrumb labels are hardcoded rather than interpolated from `common.actions` / `contacts.exportContacts`                   | low     | Drift only if the menu labels are renamed; interpolation adds params to two strings and their render site                                                                | reject                                                                           |
| 6   | The "Contacts" breadcrumb segment is unchecked against the nav label                                                         | low     | Nav and page are "Contacts" in both locales; cosmetic                                                                                                                    | reject                                                                           |
| 7   | Spec status/verification not recorded                                                                                        | false   | Status is finalized in this step; verification is in the notes above                                                                                                     | reject                                                                           |
| 8   | Closed DW entries keep stale `triaged:` lines                                                                                | false   | The ledger convention keeps triage history under the new status (as in Lots E–L)                                                                                         | reject                                                                           |
| 9   | Mac test title promises "real location" without a structural check                                                           | low     | The exact-string pin plus the "this dialog" negatives cover it; the title is accurate                                                                                    | reject                                                                           |
