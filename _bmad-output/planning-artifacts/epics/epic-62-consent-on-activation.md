---
stepsCompleted:
  [
    'step-01-validate-prerequisites',
    'step-02-design-epics',
    'step-03-create-stories',
    'step-04-final-validation',
  ]
inputDocuments:
  - docs/superpowers/specs/2026-08-13-consent-on-activation-design.md (primary requirement source)
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md (constraints/context baseline)
  - _bmad-output/planning-artifacts/architecture.md (constraints/context baseline)
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md (added 2026-08-14 — ConsentDialog spec + Consent Dialogs pattern)
  - _bmad-output/project-context.md (persistent facts — implementation rules)
workflowType: 'epics'
scope: 'Consent captured at integration activation, enforced in the main process, for Gmail and Mac Contacts'
epicNumberingStartsAt: 62
uxDocumentIncluded: true
revisions:
  - '2026-08-14 — findings F1, F2, F5, F9 from implementation-readiness-report-2026-08-14.md addressed; FR32–FR37 added, Story 62.6 added, UX document included after initial exclusion proved wrong'
  - '2026-09-10 — Story 62.4 implementation amendments (a)–(e) added on top of Story 62.3''s: (a) the engine entrypoint logs rather than returns its consent code; (b) the four ungated real-Contacts surfaces the "three entrypoints" inventory also omitted, recorded not fixed; (c) the replaced writeBackEnabled side-effect AC recorded as implemented (two static sweeps plus a revoke-side behavioural assertion); (d) FR32 is NOT satisfied by 62.4 — the engine pass reaches AppleSyncConnector.upload/deleteRemote on read consent alone, and the obvious fix would break FR33 — plus FR32b, the backfill''s write-implies-read inference running the other way; (e) AC14 (ADR-011) recorded as a scope amendment, with the composition-root sweep widened from src/plugins/gmail to src/plugins/**. No Story 62.3 text was removed or rewritten.'
  - '2026-08-25 — adversarial-review consolidation: corrections recorded by story preparations 62.2–62.6 folded back into the epic (FR36 seven call sites across five modules; NFR4 scoped to activation consents; NFR8/NFR9 check:components reality; "no new IPC channel" and PluginContext-wiring claims corrected; FR31 read path; FR38 completion signal; Story 62.1 AC hook point aligned with amended FR12; Story 62.3 Calendar limitation; Story 62.4 gate inventory, engine-code limitation, vacuous AC replaced). FR coverage map now maps FR→story. FR29 diagnostics-panel surfacing reassigned to Story 62.6. #787 recorded closed via PR #807; #788 disposition recorded (not folded in, still open). Known-open-items section added.'
  - '2026-10-15 — DW-164 (product decision of 2026-10-06): the backfill grandfathers mac_contacts from import evidence only, meaning a valid macContacts.lastImportAt, and no longer reads macContacts.writeBackEnabled. FR14 rewritten to that rule, with a dated note withdrawing its 2026-08-25 evidence-of-prior-read-use clarification; FR32b amended as resolved (the toggle itself still has no disclosure, audit entry or Consent entity, and stores sealed before the change keep any toggle-minted grandfathered record); FR14 coverage line, Story 62.1 Mac Contacts AC (plus a new toggle-only AC), Story 62.4 amendment (c) and known-open item 4 updated to match.'
  - '2026-10-16 — DW-172 (product decision of 2026-10-06): the Gmail deletion clause is decided as narrowed copy, not a funded Gmail-scoped reset. The non-Mac revoke clause (revokeConfirmExportOrDeleteGmail, rendered for Gmail and, via the same key, Outlook) now names only export from Contacts → Export and per-contact deletion from the Contacts page, with no bulk Gmail delete implied; the Mac Contacts copy is unchanged. Dated notes appended to FR37, FR39 and the Story 62.5 retention AC; no existing text rewritten.'
---

# PersonalFlow - Epic Breakdown (Consent on Activation)

## Overview

This document decomposes the approved consent-on-activation design into
implementable epics and stories. Scope is Gmail and Mac Contacts only.

Epic numbering continues the existing registry: `epics.md` (now `program-architecture-remediation.md`) held Epics 50–59,
and `epics/` holds one file per epic — the 01–49 archive plus Epic 60
(Parallel Contact Research) and Epic 61 (Network Two-Mode Graph). This work
therefore starts at **Epic 62**. The active Epics 50–59 program in `epics.md`
is untouched. (Epics 64–68, the macOS extensions program, were added to
`epics/` after this document was authored; no Epic 63 file exists.)

The UX design specification **is** an input. An earlier revision excluded it on
the premise that the consent dialog merely follows the in-repo
`LinkedInCaptureConsentRow` pattern and reuses translated manifest copy. Both
halves of that premise are true and neither made the exclusion safe:
`ux-design-specification.md` carries a named `ConsentDialog` component
specification and a Consent Dialogs pattern section that govern this work
directly. See the UX Design Requirements section.

**No starter template applies** — this is brownfield work inside an existing
Electron application.

## Requirements Inventory

### Functional Requirements

**Activation and disclosure**

- FR1: When Connect is clicked for `gmail` or `macContacts`, the system checks whether consent is **granted** — `granted === true`, not merely that a record exists — before invoking the connect action. An absent record and a revoked record both route to the dialog, so a user who revoked, disconnected, and reconnected sees the disclosure again rather than reconnecting ungated.
- FR2: When no consent record exists, the system presents a consent dialog disclosing what the integration accesses and what it explicitly does not access, sourced from the integration manifest.
- FR3: Declining the dialog closes it, writes no `Consent` entity, and does not connect the integration.
- FR4: Allowing writes consent with `source: 'user_granted'` **before** the connect action is invoked.
- FR5: When consent is already granted, Connect proceeds on the existing path with no dialog shown.

**Main-process enforcement**

- FR6: `GmailService.getValidAccessToken` returns `{ success: false, code: 'CONSENT_REQUIRED' }` when the Gmail gate refuses. _Amended by Story 62.3:_ enforcement for Gmail has **three** points, not one. Besides the public token method, (a) the two in-class bypasses `getMessages` / `getContacts` were rewired onto it — they called `this.oauth.getValidAccessToken` directly and are reachable over `connector:sync` → `GmailConnector.fetchData`; and (b) the `gmail:startOAuth` IPC handler consults the same interlock before `startOAuthFlow` is reached (see FR6b).
- FR6b _(added by Story 62.3)_: `gmail:startOAuth` is gated in the MAIN process and returns `{ success: false, code: 'CONSENT_REQUIRED' }` when the interlock refuses, without calling `startOAuthFlow`. Neither this epic's original Story 62.3 AC list nor the design spec's Enforcement section named `startOAuth` as an enforcement point; it is required because 62.2 gates the renderer per call site, and once the token gate is strict, anyone connecting through an ungated site becomes **connected-but-blocked** with no path to recovery (the backfill has already sealed, so nothing can grandfather them). Gating the channel covers all five `kg.invoke('gmail:startOAuth')` sites in `src/renderer` and every future one, which also **moots 62.2's AC13 option** to "adopt the gate or file one issue" for `useGmailStatus.ts` and `GmailSyncPanel.tsx` — no issue needs filing. No refuse/reauth loop results: an already-consented integration passes the gate, and `handleGmailReauth` only fires on an `OAUTH_REAUTH_REQUIRED` substring match, which a consent refusal never produces.
- FR7: Apple **read-direction** operations — engine sync run and import from Apple — consult `appleConsentGate` at call time against the `mac_contacts` consent. _Amended by Story 62.4:_ the gate's evaluation returns a three-state result — `'allow' | 'CONSENT_REQUIRED' | 'CONSENT_UNAVAILABLE'` — so Apple refusals carry the same codes as Gmail's (FR6). One entrypoint structurally cannot return a code: `runEngineOnce` returns `{ success: boolean }`, not a `ServiceResult`, so there the decision is **logged** with its code and the return stays `{ success: false }`; 62.6 must not expect to surface a consent code originating from the engine pass.
- FR8: Gate decisions are evaluated on every call and never cached, so a revocation takes effect on the very next operation.
- FR9: An explicit revocation (`granted === false` with a stamped `revoked_at`) refuses in both gates regardless of seal state.

**Seal interlock**

- FR10: Both gates route their decision through one shared pure function over `(consent record, seal present)`.
- FR11: With the seal present, an absent consent record refuses; with the seal absent, an absent consent record allows.

**Backfill**

- FR12: A one-shot backfill runs at startup from its own module `src/electron/initialization/consent-backfill.ts`, invoked from `src/main/index.ts` **after** `registerHandlersWithFactory`, sealed by the setting `privacy.consentBackfill.v1`. _Amended by Story 62.1:_ the originally stated hook point (`integration-services.ts`) cannot audit — `getSharedAuditLogService()` throws before the privacy handlers register, `integration-services.ts` swallows that and yields `null`, and `createAuditEntry` early-returns without it, so every grandfathered grant would go unrecorded (FR19). FR12's real constraint was "not from `ConsentService.initializeService()`" (which runs three times); running after handler registration honours that, and the seal only has to exist before the gates read it in 62.3/62.4.
- FR13: Gmail is backfilled when its Integration entity reports `status === 'connected'`.
- FR14: Mac Contacts is backfilled **only on import evidence**: `macContacts.lastImportAt` holds a valid ISO-8601 UTC timestamp, the shape every import writer stores. A malformed non-empty string is no evidence and is logged; an empty, null or non-string value is silently no evidence; neither is a failure. An unreadable value fails the run, so the seal stays unset and the next startup retries. `macContacts.writeBackEnabled` is not evidence and the backfill does not read it. A user with the toggle set and no recorded import gets no record, so once the store is sealed the Apple gate refuses their next use with `CONSENT_REQUIRED` and the activation disclosure follows (FR34). _Amended 2026-10-15 (DW-164, decision of 2026-10-06):_ the rule as first written also backfilled when `writeBackEnabled` was true, and a 2026-08-25 clarification justified that as **evidence of prior read use**. That clarification is **withdrawn**. The toggle has no disclosure, no audit entry and no `Consent` entity of its own, so it cannot stand in for a read decision (FR32b). The inverse inference (read consent conferring write authority) remains forbidden by FR32.
- FR15: Every backfill write is guarded by "no `Consent` entity exists for this integration type yet", so repeated runs produce exactly one record.
- FR16: The seal is written only after all backfill writes succeed; a partial run leaves the seal unset.
- FR17: Backfilled records carry `source: 'grandfathered'`.

**Consent store extensions**

- FR18: `ConsentService.grantConsent` accepts `source: 'user_granted' | 'grandfathered'` and persists it as a property on the `Consent` entity.
- FR19: The consent audit action union widens from `'grant' | 'revoke'` to include `'grandfather'` and `'decline'`.
- FR20: Declining the consent dialog records a `decline` audit entry.

**Revocation**

- FR21: The read-only consent row in `IntegrationDetailDialog` becomes an interactive `IntegrationConsentRow` offering Revoke when consent is granted, and Review-and-allow when it is absent or revoked.
- FR22: Revoking blocks the integration's operations immediately while leaving stored credentials in place.
- FR23: Re-granting consent after a revocation requires no re-authentication.

**Error and edge behaviour**

- FR24: If the grant write fails, the connect action is not invoked and the failure is surfaced to the user.
- FR25: If the consent read fails at a gate, the gate refuses with `CONSENT_UNAVAILABLE`, distinct from `CONSENT_REQUIRED`, so the UI can report "couldn't verify consent" rather than "you declined".
- FR26: A revocation takes effect no later than the next token acquisition, and that ceiling is stated and asserted in test rather than left implied. The gate is uncached, but the access token it guards is not: effective revocation latency equals the interval between acquisitions — a batch boundary for the scanner, a stream start for `GmailHeaderEnvelopeStream` — never zero. An in-flight batch completes without a mid-batch abort.
- FR27: Gmail connection-status polling continues to report true connection state when consent is revoked.

**Consent record integrity and concurrency**

- FR28: Consent writes for a given `integration_type` are serialised, so a backfill running at startup and a dialog grant from a fast user click cannot both pass the "no record yet" guard. A genuine `user_granted` record is never overwritten by, or duplicated alongside, a `grandfathered` one.
- FR29: A backfill that fails on **three consecutive startups** surfaces that condition rather than retrying silently, so a user running indefinitely with both gates fail-open is discoverable instead of invisible. Three is chosen deliberately: long enough to absorb a transient first-launch failure (a locked database, a slow keychain) without crying wolf, short enough to surface within a day of ordinary use. The consecutive-failure count is persisted so it survives restarts, and resets to zero on the first success. _Ownership amended 2026-08-25:_ Story 62.1 shipped the log-only half (error log with a distinct marker); the user-visible half — exposure in the diagnostics panel — was deferred at 62.1's merge and is now **explicitly owned by Story 62.6**, so the requirement is not orphaned between the two.
- FR30: A consent record that is internally inconsistent — `granted: true` with a stamped `revoked_at` — is treated as revoked. Ambiguous consent data fails closed.
- FR31: Where multiple consent records exist for one `integration_type`, the most recently stamped record is authoritative, and the duplicate condition is logged. _Amended by Story 62.3:_ as originally written this was unsatisfiable — `findConsentEntity` queried with `limit: 1`, so no consumer could ever observe a second record to compare or log. 62.3 changes the read path so duplicates are observable before the newest-wins rule applies.

**Per-direction consent for Mac Contacts**

- FR32: The **write-back direction** requires its own consent in addition to the read-direction `mac_contacts` consent. The write-back queue is refused unless **both** are satisfied: the `mac_contacts` consent grants read access, and `macContacts.writeBackEnabled` is true. Granting read consent never confers write-back authority. This honours the PRD's Integration Boundaries contract — _"Explicit consent per direction"_ — and FR55's requirement that write-back carry explicit consent, without introducing a second `IntegrationType`: `macContacts.writeBackEnabled` already exists and already means exactly this. **_⚠️ Amended by Story 62.4 (d) — FR32 is NOT satisfied by that story, and its green ACs are not evidence that it is._** The property holds for the **write-back path only**. The engine pass gates on read consent alone (`apple-contacts/index.ts` `runEngineOnce`) and then runs `runAppleSyncOnce`, whose `AppleSyncConnector` exposes `upload` and `deleteRemote`; `AppleSyncConnector.ts` contains **zero** `consent` and **zero** `writeBackEnabled` references, and `decideLocalOnly` returns `COPY_LOCAL_TO_REMOTE` unconditionally for a local-only row. So with read consent granted and `writeBackEnabled` false, a write to the user's real Contacts database is still reachable through the engine. Adding `isWriteBackEnabled` to `runEngineOnce` is the **wrong** fix — the pass is bidirectional, so it would also stop reads and violate FR33. The correct fix is inside the engine composition, on the upload side only; that is a materially larger change and is carried as Story 62.4 Open Question 1. **Decide before release**: accept the narrow exposure and document it, or fund an upload-side gate as its own story.
- FR32b _(recorded by Story 62.4, running the other way; **resolved 2026-10-15 by DW-164**)_: the write toggle must not stand in for READ consent. _As recorded by 62.4:_ `grandfatherMacContacts` (`src/electron/initialization/consent-backfill.ts`) read `macContacts.writeBackEnabled` and, on that signal **alone** — with `macContacts.lastImportAt` absent — minted a full `mac_contacts` consent record covering reads, so flipping the write toggle before the backfill ever ran granted read consent. Story 62.4 did not change this (62.1 owned the backfill). It noted that FR32's "granting consent never touches `writeBackEnabled`" was then only half the coupling, promoted Story 62.4's Open Question 2 from a design worry to documented behaviour, and left the matter as a **product decision, not an engineering one**. _Amended 2026-10-15 (DW-164, decision of 2026-10-06):_ the decision is taken. `mac_contacts` is grandfathered only from import evidence (FR14). The backfill no longer reads the toggle, so it no longer couples the two directions, and a toggle-only user gets no record and meets the activation disclosure on next use. **What DW-164 does not change:** the toggle itself still carries no disclosure, no audit entry and no `Consent` entity, so revoking write-back leaves nothing in the audit log while revoking read consent does. That asymmetry, visible since 62.6 surfaces consent state, stands. **Residue, recorded not fixed:** stores already sealed under `privacy.consentBackfill.v1` before DW-164 keep any `grandfathered` `mac_contacts` record the toggle minted. The backfill never re-runs on a sealed store, a retroactive revocation would itself be an unrequested consent write, and an existing record does not say which signal minted it.
- FR33: Revoking the `mac_contacts` consent refuses write-back as well as read, since write-back requires both. Disabling `writeBackEnabled` refuses only write-back and leaves read operations running.

**Surfacing consent state to the user**

- FR34: The renderer maps `CONSENT_REQUIRED` to its own user-readable message naming consent as the cause — never "not connected" — and offers an affordance that opens the integration's consent row.
- FR35: The renderer maps `CONSENT_UNAVAILABLE` to a distinct message meaning "we could not verify your consent", separate from both `CONSENT_REQUIRED` and connection failure, so a transient store error is never reported as a user decision.
- FR36: Every existing caller of `getValidAccessToken` that currently collapses any token failure into "not connected" is audited and updated to distinguish the consent codes. The audit is enumerated, not sampled. _Enumeration corrected 2026-08-25 (Story 62.6, verified against code):_ the audit is **seven call sites across five modules** — `gmailDataHandlers`, `GmailScanAdapter`, `GmailScanService`, `GmailService` (the two internal bypasses in `getMessages` and `getContacts` that 62.3 AC7 gates), and the Gmail plugin's `index.ts`. The original enumeration named `GmailHeaderEnvelopeStream`, which contains **no** `getValidAccessToken` call — it receives an injected token getter, and the real call site is `gmail/index.ts`, already listed — and omitted `GmailService`, the one module 62.3 had to add a gate for. (`gmailHandlers.ts` matches a grep only in a comment; it is not a caller.)

**Disclosure completeness**

- FR37: The consent dialog states what the user retains, not only what is accessed. Alongside the manifest's accessed / not-accessed lists it presents a "You can" section covering: revoke access at any time in Settings; view everything synced in the audit log; export or delete the data at any time. The audit log is named explicitly, per the UX specification's Consent Dialogs pattern. _Constraint added 2026-08-25 (Story 62.5, Open Question):_ the "delete" clause must be **per-integration truthful** — no provenance-scoped delete exists for Gmail (only for Mac Contacts), so the Gmail copy must not promise a deletion capability the product does not have. _Amended 2026-10-16 (DW-172, decision of 2026-10-06):_ the constraint is resolved by narrowing copy, not by funding a Gmail-scoped delete. The activation dialog already shows the export-only "You can" item for Gmail and Outlook; the non-Mac revoke clause (Gmail, and Outlook via the same key) now names only export from Contacts → Export and per-contact deletion from the Contacts page, with no bulk Gmail delete implied (FR39). The Mac Contacts copy is unchanged.
- FR38: Connecting an integration ends in a **success confirmation that names the audit entry just written** — step 4 of the UX specification's Integration Consent Flow. The confirmation states that consent was recorded and points to where it can be inspected, so the grant is observable to the user rather than only to the database. _Amended by Story 62.2:_ for Gmail, "after the connect action resolves" cannot mean the `gmail:startOAuth` invoke, which returns as soon as the browser opens; the confirmation keys off the existing `gmail:oauth:completed` subscription.
- FR39: The revoke confirmation states **what happens to data already imported**: it is retained in the Knowledge Graph and simply stops being refreshed, and the user may export or delete it at any time. This closes the second clause of PRD FR27, which requires revocation to carry "clear confirmation of what happens to already-imported data". Revocation stops future processing; it is not a deletion, and the dialog must not let a user infer otherwise. FR37's per-integration truthfulness constraint applies here identically: the deletion clause cannot be said as written to a Gmail user (no provenance-scoped Gmail delete exists). _Amended 2026-10-16 (DW-172, decision of 2026-10-06):_ for non-Mac integrations (Gmail, and Outlook via the same key) the revoke clause now says only that the data can be exported from Contacts → Export and that individual contacts can be deleted from the Contacts page; it implies no bulk Gmail delete. The Mac Contacts clause, which names the real "Delete Imported Contacts" path, is unchanged.

### NonFunctional Requirements

- NFR1 (Privacy correctness): The consent dialog must write the same store the gate reads — `Consent` entities via `ConsentService`. A dialog writing one store while a gate reads another is the specific defect this design exists to avoid.
- NFR2 (Audit integrity): The audit log must never attribute a grant to a user action that did not occur; grandfathered records are distinguishable from user-granted ones.
- NFR3 (Safety): A failed or unrun backfill must never brick a working integration. Strictness is conditional on the seal.
- NFR4 (Single writer): No code path other than the consent dialog and the backfill may write an **activation-consent** grant, and this property is enforced by test rather than convention. _Scoped 2026-08-25 (Story 62.5):_ as originally written ("no path writes `granted: true`") this was false by a wide margin — the `Consent` entity type is two disjoint stores, and the `consent_type`-keyed feature store has **six** legitimate writers Epic 62 does not own (`gmailOAuthEntities.createConsentEntity`, `grantExtensionCaptureConsent`, `createDmaConsentEntity`, `LinkedInService.createConsentEntity`, `OpikService.createConsentEntity`, `GdprConsentService.recordConsent` via `UserServiceHelpers`). NFR4 governs the `integration_type`-keyed **activation** consents only, enforced by 62.5 AC9's three assertions: an activation-scoped static sweep, literal caller sets at both layers, and a node-db cross-namespace test that no feature writer can produce an activation grant.
- NFR5 (Freshness): Gate decisions read persisted state per call with no caching layer.
- NFR6 (i18n): All user-facing strings resolve through `useTranslation()` keys with en and fr parity; no hardcoded text.
- NFR7 (Accessibility): The consent dialog carries `DialogDescription`, icon-only controls carry `aria-label`, and colour is never the sole indicator of consent state.
- NFR8 (Quality gates): Diff coverage ≥80% on changed lines and `check:repo-coverage` pass. _Corrected 2026-08-25 (Story 62.5):_ "`check:components` passes" was unachievable as written — the script exits 1 with 69 pre-existing violations on `dev` and runs in no CI workflow. The gate is a **no-new-violation delta**: this epic's changes add nothing to the `check:components` report.
- NFR9 (Component size): The consent row ships as its own file rather than growing `IntegrationDetailDialog`. _Corrected 2026-08-25:_ the original justification ("already near the size gate") was asserted, not measured — the dialog is 426 lines against a 500 limit and absent from the size report. The own-file rule stands on separation-of-concerns grounds.

### Additional Requirements

Technical requirements from Architecture and the project's persistent facts that
shape implementation:

- No database migration is required. Consent is a KG `Consent` entity whose properties are JSON, so `source` is added without schema change. "Backfill" here means a one-shot data write, not a SQL migration.
- ~~No new `kg:*` IPC channel is required~~ _Corrected by Story 62.2:_ **one new channel is required.** `kg:privacy:grantConsent` and siblings exist and absorb the `source` parameter as a Zod-schema change only — but no code path can write FR20's `decline` audit entry (`createAuditEntry` is private and 62.1 landed only the action type), so 62.2 adds a new `kg:privacy` channel for it, paying the two-red-tests cost (contract-integrity snapshot plus handler registration count) the original claim said this epic would avoid.
- IPC payloads stay snake_case while renderer methods stay camelCase; `createIPCClient` transforms both directions.
- New renderer code uses the typed IPC clients in `src/renderer/src/ipc/clients.ts`, never raw `window.kg.invoke`.
- **Plugin boundary (ADR-011)**: the Gmail gate lives under `src/plugins/gmail/`, which reaches core services through `PluginContext` rather than constructing them. `appleConsentGate` is the correct template: it imports `ConsentService` as a **type only** and receives the instance as a narrowed parameter (`Pick<ConsentService, 'getConsent'>`), so it carries no runtime coupling. ESLint permits this on two independent counts — the `**/src/services/**` restriction sets `allowTypeImports: true`, and the rule's config deliberately exempts relative paths, its comment stating that connector plugins need shared utilities and that the boundary targets absolute barrel imports. The pattern to avoid sits one level up in the wiring: `AppleContactsSyncService` value-imports `ConsentService` and calls `new ConsentService(db, entityService)`, constructing a core service inside a plugin. The gate takes its dependency injected; the plugin's composition point resolves `ConsentService` from `PluginContext`. _Corrected by Story 62.3:_ `PluginContext` has **no** `consentService` field today — the prescribed resolution path did not exist when this was written. 62.3 adds the field, wired from one instance beside `auditLogService` in `initializeIntegrationServices`; 62.4 then removes the `new ConsentService(...)` construction site.
- `ServiceResult` already carries `code?: number | string`; no result-type change is needed for `CONSENT_REQUIRED` or `CONSENT_UNAVAILABLE`.
- The backfill must not run from `ConsentService.initializeService()`: that service is constructed in `ElectronAdapter`, `privacyHandlers`, and `AppleContactsSyncService`, so initialisation-time execution would run it up to three times.
- Unit tests are native-module-free: import `better-sqlite3` as a type only and mock the db handle, so red→green never requires `npm run rebuild:node`.
- Integration tests belong to the `node-db` vitest project (real SQLite, sequential); `.tsx` tests route to `happy-dom`. PR CI runs integration tests observe-only, so `npm run test:integration` is run locally.
- Never run `--coverage` on the blocking renderer suite.
- `IntegrationDataAccess.tsx` is restored from git history rather than rewritten; it already renders the manifest with expand/collapse and error states.

### Adjacent defects — tracked separately, but they intersect this epic

Story-preparation analysis for 62.1 uncovered two pre-existing bugs in the
consent machinery this epic builds on. Both are verified against `dev`, both are
**out of scope** for Epic 62, and both are filed. They are recorded here because
one of them shares an edit with Story 62.1 and the other changes what "consent
is enforced" can honestly claim.

- **[#787](https://github.com/ch8ri0s/PersonalFlow/issues/787)** — `bug` `security` `P1` — _Consent revocation writes to every Consent row in the database._ **Corrected 2026-08-17:** this was originally filed as a "silent no-op" on the reasoning that the revoke paths pass `{ granted: false, revoked_at }` at the top level while `EntityUpdateService.mergeProperties` reads only `updates.properties`. That reasoning skipped a layer — `EntityServiceFacade.updateEntity` auto-wraps top-level fields (`:241-243`), and the facade is what these call sites receive, so the write always landed. The real defect is the inverse: the dropped `consent_type`/`granted` filters made five revoke paths stamp `granted: false, revoked_at` onto **every** `Consent` row, so disconnecting Gmail revoked LinkedIn capture consent _and_ every `ConsentService` record, which then made `appleConsentGate.isPrivacyConsentRevoked` return `true` and refuse Apple Contacts sync and write-back.
  **Why it matters here:** Story 62.1's AC1 **fixes this** — the same allowlist change that stops the capture gate failing open also stops the revoke loops matching every row. So Epic 62 closes it incidentally rather than depending on it, and #787 should be closed by 62.1's PR rather than worked separately. The correction is also a caution for the rest of the epic: the original claim came from verifying one layer (`mergeProperties`) and assuming the call reached it directly, when a facade sat in front. Trace the runtime object, not just the named function.

- **[#788](https://github.com/ch8ri0s/PersonalFlow/issues/788)** — `bug` `P0` — _`deleteUserData` deletes every Setting, Preference and Consent in the database._ All three of its queries filter on `properties: { user_id }`, which is not allowlisted and is therefore dropped, so each returns every entity of that type for every user before `deleteEntity` is called on all of them.
  **Why it matters here:** it deletes `Consent` entities indiscriminately, including the `grandfathered` records Story 62.1 writes. A user deletion would silently reset the epic's entire consent state.

> ⚠️ **Coordination — these touch the same file as Story 62.1.** AC1 of Story 62.1 adds `integration_type`, `consent_type` and `granted` to `EntityQueryBuilder.ALLOWED_JSON_PATHS`; #788 needs `user_id` in the same list. Whoever lands second will conflict. Sequence them, or fold #788's one-line allowlist change into Story 62.1 and leave only its regression test on the ticket.
>
> **Disposition (recorded 2026-08-25):** the fold-in did **not** happen. Story 62.1 merged (PR #807) scoped to its three keys; [#787](https://github.com/ch8ri0s/PersonalFlow/issues/787) is **closed** by that PR as predicted, but [#788](https://github.com/ch8ri0s/PersonalFlow/issues/788) remains **open** — `user_id` is still not allowlisted and `deleteUserData` still over-matches every Consent row, including this epic's `grandfathered` records. #788 owns that fix and rides forward outside this epic; the sequencing hazard the warning described is resolved (62.1 landed first), the defect is not.

### UX Design Requirements

**Corrected 2026-08-14.** An earlier revision of this epic recorded "not
applicable" on the premise that no UX contract covered this work. That premise
was wrong and was never checked: `ux-design-specification.md` contains a named
**`ConsentDialog`** component specification (with anatomy and props) and a
dedicated **Consent Dialogs** pattern section. The readiness assessment
(`implementation-readiness-report-2026-08-14.md`, findings F5 and F6) caught it.

- **UX-DR1:** The consent dialog presents both halves of the specified anatomy —
  "PersonalFlow will:" (what is accessed) **and** "You can:" (what control the
  user retains). Covered by FR37 and Story 62.2.
- **UX-DR2:** The dialog names the audit log explicitly, per the Consent Dialogs
  pattern requirement "Audit log mention". Covered by FR37 and Story 62.2.
- **UX-DR3:** Plain language throughout, no legal jargon; bulleted access list;
  Cancel always available. Already satisfied by the manifest copy and the
  Decline control.
- **UX-DR4:** The full five-step Integration Consent Flow is implemented — user
  initiates, dialog explains access, OAuth/permission prompt, **success
  confirmation with audit info**, settings shows connected status. Step 4 was
  missing in the first revision (assessment finding F6). Covered by FR38 and
  Story 62.2.

**Not addressed in this epic, recorded deliberately:**

- **Adaptive Consent Depth** — the specification's persona-adaptive consent
  concept (streamlined vs. detailed/auditable). Out of scope for one epic; the
  restored `IntegrationDataAccess` expand/collapse partially serves it, and the
  full concept spans more surfaces than consent dialogs. Assessment finding F8.

### FR Coverage Map

_Rewritten 2026-08-25._ The original map assigned every FR to "Epic 62" — the
only epic in this document — a mapping structurally incapable of detecting a
gap. It now maps each FR to the **story** that owns it; where ownership is
split, every owning story is listed. (This rewrite is how the FR29 orphan was
caught: its two halves had silently landed in different stories.)

**Activation and disclosure**

- FR1: 62.2 — Connect checks `granted === true` (not record existence); absent and revoked both route to the dialog
- FR2: 62.2 — Consent dialog discloses accessed and not-accessed data from the manifest
- FR3: 62.2 — Decline writes no Consent entity and does not connect
- FR4: 62.2 — Allow writes `source: 'user_granted'` before the connect action
- FR5: 62.2 — Already-granted consent bypasses the dialog entirely

**Main-process enforcement**

- FR6: 62.3 — `getValidAccessToken` returns `CONSENT_REQUIRED` when the Gmail gate refuses
- FR7: 62.4 — Apple read-direction operations consult the gate at call time (tri-state result; engine pass logs its code)
- FR8: 62.3 (Gmail) + 62.4 (Apple) — Gate decisions are never cached
- FR9: 62.3 (Gmail) + 62.4 (Apple) — Explicit revocation refuses in both gates regardless of seal

**Seal interlock**

- FR10: 62.3 (defines the shared function) + 62.4 (routes `appleConsentGate` through it)
- FR11: 62.3 (Gmail) + 62.4 (Apple) — Absent record refuses when sealed, allows when unsealed

**Backfill**

- FR12: 62.1 ✅ — One-shot sealed backfill from `consent-backfill.ts`, called after `registerHandlersWithFactory` (amended by 62.1 so grandfathered grants can be audited)
- FR13: 62.1 ✅ — Gmail backfilled when its Integration entity reports connected
- FR14: 62.1 ✅ — Mac Contacts backfilled on a valid `lastImportAt` only; `writeBackEnabled` is not evidence and is not read (amended 2026-10-15 by DW-164, which withdrew the 2026-08-25 evidence-of-read-use clarification)
- FR15: 62.1 ✅ — Writes guarded by "no Consent entity yet", so reruns yield one record
- FR16: 62.1 ✅ — Seal written only after all writes succeed
- FR17: 62.1 ✅ — Backfilled records carry `source: 'grandfathered'`

**Consent store extensions**

- FR18: 62.1 ✅ — `grantConsent` accepts and persists `source`
- FR19: 62.1 ✅ — Audit action union widened (type landed in 62.1; the `decline` **writer** lands in 62.2 via a new channel)
- FR20: 62.2 — Declining records a `decline` audit entry

**Revocation**

- FR21: 62.5 — Interactive `IntegrationConsentRow` with Revoke / Review-and-allow
- FR22: 62.5 — Revoking blocks operations (via 62.3/62.4's gates) while retaining credentials
- FR23: 62.5 — Re-granting requires no re-authentication

**Error and edge behaviour**

- FR24: 62.2 — Grant write failure aborts connect and surfaces the error
- FR25: 62.3 (Gmail) + 62.4 (Apple; unreturnable at the engine entrypoint, logged there) — `CONSENT_UNAVAILABLE` on gate read failure
- FR26: 62.3 — Revocation latency bounded by the next token acquisition, stated and tested
- FR27: 62.3 (polling truth) + 62.6 (connected-but-blocked presentation) — Gmail status reflects true connection state

**Consent record integrity and concurrency**

- FR28: 62.1 ✅ — Consent writes serialised per integration type; no duplicate or downgraded record
- FR29: **split** — 62.1 ✅ (persisted count, error log with distinct marker) + 62.6 (diagnostics-panel exposure; assigned 2026-08-25, previously orphaned)
- FR30: 62.3 (shared interlock; 62.4 inherits via FR10 routing) — inconsistent records treated as revoked
- FR31: 62.3 — Most recently stamped record wins; duplicate logged (read path changed to make duplicates observable)

**Per-direction consent for Mac Contacts**

- FR32: 62.4 (write-back queue only) — Queue requires read consent **and** `writeBackEnabled`; read consent alone never grants write-back there. Engine `upload`/`deleteRemote` still ungated for writeBackEnabled — see Story 62.4 amendment (d)
- FR33: 62.4 — Revoking `mac_contacts` refuses write-back too; disabling `writeBackEnabled` refuses only write-back (queue path)

**Surfacing consent state to the user**

- FR34: 62.6 — `CONSENT_REQUIRED` gets its own message naming consent, plus an affordance to the consent row
- FR35: 62.6 — `CONSENT_UNAVAILABLE` gets a distinct "couldn't verify consent" message
- FR36: 62.6 — All seven enumerated `getValidAccessToken` call sites audited for the new failure reason

**Disclosure completeness**

- FR37: 62.2 — Dialog presents a "You can" control section and names the audit log (deletion clause per-integration truthful)
- FR38: 62.2 — Connect ends in a success confirmation naming the audit entry just written (keyed off `gmail:oauth:completed`)
- FR39: 62.5 — Revoke confirmation states that imported data is retained, stops refreshing, and remains exportable/deletable (deletion clause per-integration truthful)

**Coverage: 39/39 FRs mapped to stories.** FR29 is deliberately split across
62.1 and 62.6; no FR is unowned.

## Epic List

### Epic 62: Consent Asked, Enforced, and Withdrawable

Before PersonalFLOW reads Gmail or Mac Contacts data, the user sees exactly what
is and is not accessed; their answer is recorded honestly, binds the main
process, and can be withdrawn at any time without dismantling the integration or
re-authenticating to restore it. Existing connected users are grandfathered by a
sealed backfill that never claims they clicked Allow.

**FRs covered:** FR1–FR39 (all 39)

**Story ordering within the epic** carries the safety sequencing that a release
boundary cannot: backfill and seal → activation dialog → Gmail gate → Apple gate
→ revocation UI → consent-state surfacing. Strictness is switched on only once
the seal it depends on is written by the same release.

Story 62.6 sits last because it consumes the error codes that 62.3 and 62.4
introduce; placing it earlier would give it nothing to surface. It is
nonetheless a **prerequisite for release**, not an optional tail — until it
ships, a refused operation reports itself as a broken connection.

_Corrected 2026-09-10 (Story 62.5 Task 4.5(c)):_ **62.5 is blocked only by 62.2
and 62.3**, not by 62.4. The disclosure dialog (62.2) and the Gmail gate (62.3)
are hard preconditions for Review-and-allow and the Gmail half of FR22; Apple's
explicit-revocation refusal already bound before 62.4, so the Apple gate is not
required for 62.5 to land. Shipping 62.4 first is fine — append beside its
blocks — but it must not be treated as a merge gate for 62.5.

An earlier draft of this ordering placed the revocation UI before the gates.
That is invalid for Gmail: FR22 requires revoking to **block** operations, which
62.3's gate provides. The real constraint was that the Gmail gate follows the
backfill (62.1) and the dialog (62.2), which Stories 62.1–62.3 satisfy.

#### Accepted position: grandfathered users never see the disclosure

FR5 bypasses the dialog whenever consent is granted, and FR17 grants consent to
existing connected users. Together these mean a grandfathered user never
encounters the disclosure unless they open the integration's detail dialog
themselves. This follows directly from the backfill decision and is defensible —
they consented by connecting under the prior terms, and the alternative
(re-prompting everyone) was considered and declined. It is recorded here as a
deliberate position rather than an emergent side effect.

#### Why one epic rather than two

A two-epic split (ask/record, then enforce/revoke) was designed and rejected
under second-order analysis. Four effects made the release boundary the wrong
instrument:

1. **The interlock's safety branch dies before it is needed.** The seal answers
   "did the backfill run?" Shipped together, a failed backfill and an unset seal
   coincide and the interlock is live. Split across releases, the seal is set on
   every machine long before any gate reads it, so the `seal absent → allow`
   branch becomes unreachable in the field — protection that only ever fires in
   tests.
2. **The interim state is the option already rejected.** Ask-and-record without
   gates is precisely the "record-only, never blocks" option that was
   considered and declined. Split delivery ships it by default whenever the
   second epic slips.
3. **It would leave consent that cannot be withdrawn.** `ConsentToggle` is
   already deleted, so deferring revocation leaves an interval with no way to
   revoke at all — a regression in user control against the pre-project state,
   and untenable for a product positioned on privacy. Note that revocation for
   `mac_contacts` already binds today, since `appleConsentGate` honours an
   explicit revocation regardless of seal state.
4. **The split's justification assumed observability this product does not
   have.** "Observe the backfill in the wild first" presumes a feedback channel;
   telemetry here is off by default and requires a configured provider, by
   deliberate design. The split would defer risk while appearing to reduce it.

The sequencing instinct was correct — backfill must precede strictness — but it
belongs in story order, not in a release boundary that separates the seal from
its reader and a grant from any means of taking it back.

## Epic 62: Consent Asked, Enforced, and Withdrawable

Before PersonalFLOW reads Gmail or Mac Contacts data, the user sees exactly what
is and is not accessed; their answer is recorded honestly, binds the main
process, and can be withdrawn at any time without dismantling the integration or
re-authenticating to restore it. Existing connected users are grandfathered by a
sealed backfill that never claims they clicked Allow.

### Story 62.1: Grandfather existing integrations without claiming a click

As a PersonalFLOW user who already connected Gmail or Mac Contacts,
I want my existing setup recorded as consented without the app pretending I clicked Allow,
So that the audit log tells the truth about how my consent was obtained.

> ⚠️ The implementable form of this story is
> `_bmad-output/implementation-artifacts/62-1-grandfather-existing-integrations-without-claiming-a-click.md`,
> which gained a gating **AC1** after code analysis found that no Consent
> lookup in the codebase actually discriminates — minting a Consent entity
> before that is fixed would open the LinkedIn extension's capture routes to
> users who never consented. That AC1 edits the same allowlist as
> [#788](https://github.com/ch8ri0s/PersonalFlow/issues/788); see _Adjacent
> defects_ above before starting.

**Acceptance Criteria:**

**Given** Gmail's Integration entity reports `status === 'connected'` and no Consent entity exists for `gmail` (FR13, FR17)
**When** the app starts and the backfill runs
**Then** a Consent entity for `gmail` is created with `granted: true` and `source: 'grandfathered'`
**And** the audit log records the action as `grandfather`, never as `grant`

**Given** `macContacts.lastImportAt` holds a valid import timestamp, and no Consent entity exists for `mac_contacts` (FR14, FR17 — _amended 2026-10-15 by DW-164: `macContacts.writeBackEnabled` no longer qualifies_)
**When** the backfill runs
**Then** a Consent entity for `mac_contacts` is created with `granted: true` and `source: 'grandfathered'`

**Given** `macContacts.writeBackEnabled` is true but no valid `macContacts.lastImportAt` is recorded (FR14, FR32b — _added 2026-10-15 by DW-164_)
**When** the backfill runs
**Then** no Consent entity and no audit entry is written for `mac_contacts`, and the toggle is not even read
**And** the seal is still set, so the next Mac Contacts read is refused with `CONSENT_REQUIRED` and the activation disclosure follows

**Given** neither integration shows its connected signal (FR13, FR14)
**When** the backfill runs
**Then** no Consent entity is created for either integration
**And** the seal is still set, so an unconnected user is not grandfathered into anything

**Given** the setting `privacy.consentBackfill.v1` is true (FR12)
**When** the app starts
**Then** the backfill performs no work beyond the single seal read — no entity queries, no writes

**Given** the backfill has already created a Consent entity for an integration **and the seal is unset**, so a retry is reachable (FR15)
**When** the backfill runs a second time
**Then** exactly one Consent entity exists for that integration type and no duplicate is written
**And** the pre-existing record is left untouched — the guard skips it rather than rewriting it, so a `user_granted` record is never restamped as `grandfathered`

**Given** the `gmail` write succeeds but the `mac_contacts` write throws (FR16)
**When** the backfill completes
**Then** `privacy.consentBackfill.v1` remains unset
**And** the next startup retries the backfill

**Given** the backfill has failed on two consecutive startups and the persisted failure count reads 2 (FR29)
**When** it fails on the third consecutive startup
**Then** the condition is surfaced — logged at error with a distinct marker and exposed in the diagnostics panel — rather than retried silently
**And** the seal remains unset, so the condition is recoverable and visible rather than silent

**Given** the backfill has failed on one or two consecutive startups (FR29)
**When** the next startup occurs
**Then** it retries without surfacing anything, so a transient first-launch failure does not cry wolf

**Given** the persisted failure count is non-zero (FR29)
**When** a backfill run succeeds
**Then** the count resets to zero
**And** the count survives application restarts, so three failures across three separate launches are counted as three, not one

**Given** two consent writes for the same `integration_type` are attempted concurrently (FR28)
**When** both evaluate the "no record yet" guard
**Then** only one record is created
**And** a `user_granted` record is never replaced by or duplicated alongside a `grandfathered` one

**Given** `grantConsent` is called with `source: 'user_granted'` or `source: 'grandfathered'` (FR18, FR19)
**When** the Consent entity is written
**Then** `source` persists as a property on the entity
**And** the audit action union accepts `grant`, `revoke`, `grandfather`, and `decline`

**Given** Consent is a KG entity whose properties are JSON
**When** `source` is added
**Then** no SQL migration file is required
**And** pre-existing Consent entities without a `source` property remain readable

**Given** the backfill lives in its own module `src/electron/initialization/consent-backfill.ts`, invoked from `src/main/index.ts` **after** `registerHandlersWithFactory` (per amended FR12 — the audit service does not exist before handler registration, and this AC originally named `integration-services.ts`, contradicting the amendment)
**When** the app starts
**Then** it runs exactly once per startup
**And** it is NOT invoked from `ConsentService.initializeService()`, which would run it up to three times given that service's three construction sites

### Story 62.2: See what an integration reads before connecting it

As someone about to connect Gmail or Mac Contacts,
I want to see exactly what PersonalFLOW will and will not read before it touches anything,
So that my consent is informed and I can decline without connecting.

**Acceptance Criteria:**

**Given** no Consent entity exists for the integration (FR1, FR2)
**When** I click Connect on its card
**Then** the consent dialog opens before any connect action is invoked
**And** it lists the integration's accessed and not-accessed data drawn from the manifest

**Given** a Consent entity exists with `granted: false` (FR1)
**When** I click Connect
**Then** the consent dialog opens — record existence alone does not bypass it, so revoking, disconnecting, and reconnecting shows the disclosure again

**Given** consent for the integration is granted (FR5)
**When** I click Connect
**Then** no dialog is shown and the existing connect path runs unchanged

**Given** the consent dialog is open (FR3, FR20)
**When** I choose Decline
**Then** no Consent entity is written
**And** the integration is not connected
**And** a `decline` audit entry is recorded, so "we asked, they said no" is in the log

**Given** the consent dialog is open (FR4)
**When** I choose Allow
**Then** consent is written with `source: 'user_granted'` **before** the connect action is invoked
**And** the connect action then runs

**Given** the consent grant write fails (FR24)
**When** I choose Allow
**Then** the connect action is NOT invoked
**And** the failure is surfaced to me, so activation never proceeds on an unrecorded consent

**Given** I chose Allow and the connect action then completed successfully (FR38, UX Integration Consent Flow step 4)
**When** the flow finishes
**Then** a success confirmation states that my consent was recorded
**And** it names the audit entry just written and points to where the audit log can be inspected
**And** the confirmation appears after the connect action resolves, not merely after the grant write, so it never claims success for an integration that failed to connect

**Given** I chose Allow and then abandoned the OAuth flow
**When** I return to the Integrations tab
**Then** consent remains recorded as granted
**And** no success confirmation was shown, since the connect action never resolved
**And** clicking Connect again proceeds without re-showing the disclosure

**Given** the consent dialog renders (FR37, UX-DR1)
**Then** below the manifest's accessed / not-accessed lists it presents a **"You can"** section
**And** that section states the user can revoke access at any time in Settings, view everything synced in the audit log, and export or delete their data at any time
**And** all three statements are present — a dialog showing what is taken without what is retained fails this criterion

**Given** the consent dialog renders (FR37, UX-DR2)
**Then** it names the audit log explicitly, satisfying the UX Consent Dialogs pattern requirement "Audit log mention"

**Given** the consent dialog renders (NFR6, NFR7)
**Then** it carries a `DialogDescription`
**And** every string resolves through a translation key with en and fr parity
**And** no consent state is conveyed by colour alone

**Given** `IntegrationDataAccess.tsx` is restored from git history (Additional Requirements)
**When** it renders inside the consent dialog
**Then** it has its own test rather than being covered only transitively, since it is now load-bearing for a consent decision

### Story 62.3: Gmail data access requires consent

As a privacy-conscious user,
I want the app itself to refuse Gmail data access when consent is missing or withdrawn,
So that my consent is a condition on access rather than a record of a click.

**Acceptance Criteria:**

**Given** the seal is present and no Consent entity exists for `gmail` (FR6, FR11)
**When** any caller requests a Gmail access token
**Then** `getValidAccessToken` returns `{ success: false, code: 'CONSENT_REQUIRED' }`
**And** no remote Gmail request is made — including via the two internal bypasses (`getMessages`/`getContacts` call `this.oauth.getValidAccessToken` directly and are reachable over `connector:sync`), which this story gates alongside the public method
**And** _(scope correction 2026-08-25)_ Calendar is **excluded**: it never routes through `GmailService` — its own `OAuthTokenProvider` reads the same keychain blob — and cannot be gated here. Recorded in the known-open-items list rather than silently claimed

**Given** the seal is present and no Consent entity exists for `gmail` (FR6b — ⚠️ epic amendment, added by Story 62.3)
**When** the renderer invokes `gmail:startOAuth`
**Then** the handler returns `{ success: false, code: 'CONSENT_REQUIRED' }`
**And** `startOAuthFlow` is never called — the refusal happens in the MAIN process, so all five renderer call sites and every future one are covered by one gate
**And** with consent granted the handler behaves exactly as before

**Given** the seal is absent and no Consent entity exists for `gmail` (FR11, NFR3)
**When** a token is requested
**Then** the token is returned — absence is not a refusal until the backfill has run

**Given** a Consent entity for `gmail` has `granted: false` with a stamped `revoked_at` (FR9)
**When** a token is requested, with the seal either present or absent
**Then** the request is refused in both cases — the interlock softens only the treatment of absence, never of a recorded "no"

**Given** the interlock is implemented once as a pure function over `(consent record, seal present)` (FR10)
**When** either gate makes a decision
**Then** it routes through that function
**And** a test asserts the routing per gate, so an interlock correct in one gate and forgotten in the other cannot pass

**Given** the consent read throws (FR25)
**When** a token is requested
**Then** the request is refused with `CONSENT_UNAVAILABLE`, distinct from `CONSENT_REQUIRED`, so the UI reports "couldn't verify consent" rather than "you declined"

**Given** a Consent entity has `granted: true` and a stamped `revoked_at` (FR30)
**When** the gate evaluates it
**Then** it is treated as revoked — ambiguous consent data fails closed

**Given** two Consent entities exist for `gmail` (FR31)
**When** the gate evaluates consent
**Then** the most recently stamped record is authoritative
**And** the duplicate condition is logged

**Given** consent is granted and a token has been issued (FR8)
**When** consent is revoked
**Then** the next token acquisition refuses without requiring an app restart

**Given** a scan is running and holds an access token (FR26)
**When** consent is revoked mid-scan
**Then** the in-flight batch completes without a mid-batch abort
**And** refusal occurs no later than the next token acquisition
**And** a test asserts that bound, rather than leaving immediacy implied

**Given** consent for `gmail` is revoked and the integration is still connected (FR27)
**When** the renderer polls Gmail connection status
**Then** it reports the true connection state rather than showing the integration as disconnected

**Given** the Gmail gate lives under `src/plugins/gmail/` (Additional Requirements, ADR-011)
**When** the gate function declares its dependency
**Then** it imports `ConsentService` as a **type only** and receives the instance as a narrowed injected parameter, mirroring `appleConsentGate`'s `Pick<ConsentService, 'getConsent'>`
**And** the Gmail plugin's composition point resolves `ConsentService` from `PluginContext` rather than calling `new ConsentService(...)` as `AppleContactsSyncService` does
**And** neither the gate nor its wiring constructs a core service directly

### Story 62.4: Apple Contacts access requires consent

As a privacy-conscious macOS user,
I want reading my Contacts and writing back to them to be separately consented, and both to stop when I withdraw permission,
So that letting PersonalFLOW read my contacts never silently grants it permission to modify them.

**Acceptance Criteria:**

**Given** the seal is present and no Consent entity exists for `mac_contacts` (FR7, FR11)
**When** a read-direction operation — engine sync run or import from Apple — is attempted
**Then** the operation is refused

**Given** `mac_contacts` read consent is granted and `macContacts.writeBackEnabled` is false (FR32)
**When** the write-back queue attempts to write
**Then** it is refused
**And** read-direction operations continue to run, so disabling write-back does not disable import

**Given** `mac_contacts` read consent is absent or revoked and `macContacts.writeBackEnabled` is true (FR32, FR33)
**When** the write-back queue attempts to write
**Then** it is refused — write-back requires **both** consents, and the write-direction flag alone never authorises it

**Given** `mac_contacts` read consent is granted and `macContacts.writeBackEnabled` is true (FR32)
**When** the write-back queue attempts to write
**Then** it proceeds — this is the only combination that authorises writing to the user's real Contacts database

**Given** a user grants `mac_contacts` consent through the activation dialog (FR32)
**When** the grant is written
**Then** `macContacts.writeBackEnabled` is **not** modified as a side effect, so read consent never confers write authority
**And** _(corrected 2026-08-25 — as a behavioural assertion this is vacuous: `ConsentService` holds no settings port, so no consent write can reach that key)_ the property is enforced by a static sweep over consent-writing modules plus a revoke-side behavioural assertion, per the story file

**Given** the seal is absent and no Consent entity exists for `mac_contacts` (FR11, NFR3)
**When** an Apple operation is attempted
**Then** it proceeds, so a pre-backfill install whose backfill has not run is not bricked _(wording corrected 2026-08-25: "pre-Story-6-4" was a stale cross-reference copied from the `appleConsentGate` doc comment's old numbering scheme)_

**Given** consent is explicitly revoked (FR9)
**When** an Apple operation is attempted, with the seal present or absent
**Then** it is refused in both cases, unchanged from today's behaviour

**Given** the shared interlock function from Story 62.3 exists (FR10)
**When** `appleConsentGate` decides
**Then** it routes through that same function rather than a second, independently-maintained implementation

**Given** consent is revoked between two operations (FR7, FR8, FR33)
**When** the next operation runs
**Then** it is refused without an app restart
**And** every gate consultation is asserted, not just one — _(inventory corrected 2026-08-25: the original "three entrypoints — engine sync run, import from Apple, and the write-back queue" was wrong in both directions; there are **five** consultations: `syncFromApple` (which "import from Apple" funnels through, along with `importContacts`, `syncContacts` and `connector:sync`), `syncToApple`, `syncContactToApple`, the write-back queue, and the engine run)_
**And** revoking `mac_contacts` refuses write-back as well as read, since write-back requires both consents

**Given** the consent read throws (FR25)
**When** an Apple operation is attempted
**Then** it is refused with `CONSENT_UNAVAILABLE`
**And** _(limitation recorded 2026-08-25)_ at the engine entrypoint the code cannot be **returned** — `runEngineOnce` returns `{ success: boolean }`, not a `ServiceResult` — so there the refusal is logged with its code and the return stays `{ success: false }`; 62.6 derives the engine path's consent-blocked state from the consent record, not from a refused run

#### Story 62.4 — amendments landed with the implementation

Recorded here in the PR that implements the story, on top of Story 62.3's own
amendments. Lettering follows the story file's Task 3.3.

**(a) The engine entrypoint cannot return `CONSENT_UNAVAILABLE`** — already
stated above and in FR7; the implementation logs
`'Apple engine sync skipped: mac_contacts consent refused'` with a
`{ code }` payload and returns `{ success: false }` unchanged. 62.6 must not
expect a consent code to originate from the engine pass.

**(b) The "three entrypoints" inventory is corrected to five consultations**
(already recorded above), **and the epic also omitted four surfaces that reach
the real Contacts database with no gate at all.** They are recorded, not fixed —
gating them is correct and none is in this story's blast radius:

1. **`macContacts:getStatus` ships ungated and returns real contact data** —
   `macContactHandlers` → `getStatus()` → `StatusOperations.buildStatus` →
   `fetchContactPreview` → `bridge.list()`, returning `contactCount` and the
   first three real contact names whenever TCC is authorised and the app
   connection flag is set. Unlike `macContacts:viewContacts` it carries **no
   dev fence**. Under the read-direction AC above this is arguably an FR7 hole
   and the one item on this list a release should not carry silently.
2. **`ConflictDetectionService`** reads Contacts and **writes** them
   (`bridge.update`) with neither gate. Constructed in the plugin's `onLoad`;
   no IPC channel reaches it today, which is the only thing containing it.
3. **`connector:authenticate`** → `AppleContactsConnector.authenticate` →
   `getStatus()` (the preview chain above) and `requestPermission()` →
   `bridge.enable()`.
4. **`enableBridgeWithRetry`** → `bridge.enable()` during startup
   auto-reconnect, before any gate is consulted.

**(c) The vacuous `writeBackEnabled` side-effect AC is replaced** (already
recorded above). As implemented it is two checks that can fail, in
`tests/unit/architecture/composition-root-gate.test.ts`: a **containment**
sweep over the modules that genuinely never name
`macContacts.writeBackEnabled` (`src/services/kg/privacy/**`,
`privacyHandlers.ts`, and 62.2's consent dialog/hook files), and a
**write-side-only** sweep over `consent-backfill*.ts`, which legitimately
READS the key — no `writeSetting(` call may take it as its key. Plus a
behavioural assertion over real SQLite: after
`revokeConsent('mac_contacts')`, `getSetting('macContacts.writeBackEnabled')`
returns exactly what it did before. _Amended 2026-10-15 (DW-164):_ the backfill
no longer reads the key either (FR14, FR32b), so the second sweep is now full
containment: no `consent-backfill*.ts` file names
`macContacts.writeBackEnabled` at all.

**(d) FR32 is not satisfied by this story** — see the amendment on FR32 above.
A green four-row write-back table pins the write-back path only; the engine
pass still reaches `AppleSyncConnector.upload` / `deleteRemote` on read
consent alone.

**(e) AC14 (ADR-011) is recorded as a scope amendment.** The epic names the
`AppleContactsSyncService` `new ConsentService(...)` anti-pattern in its
cross-cutting Additional Requirements and then attaches an AC to it only
inside the Story 62.3 block. Story 62.4 carries the fix on the same footing as
62.3's own amendment: the plugin now passes `ctx.consentService` into the
service constructor, and 62.3's gmail-scoped composition-root sweep is widened
to `src/plugins/**` (all plugin trees) for `new ConsentService(`. A missing consent or
settings port refuses with `CONSENT_UNAVAILABLE` rather than allowing — an
unwired dependency is a wiring bug, not evidence that the store is unsealed.

### Story 62.5: Withdraw consent without disconnecting

As someone who granted consent earlier,
I want to withdraw it at any time without dismantling the integration,
So that stopping data access costs one click and restoring it does not mean re-authenticating.

**Acceptance Criteria:**

**Given** consent for an integration is granted (FR21)
**When** I open its detail dialog
**Then** an interactive consent row offers Revoke, replacing today's read-only granted-at line

**Given** consent is absent or revoked (FR21)
**When** I open the detail dialog
**Then** the row offers Review and allow
**And** choosing it opens the same disclosure dialog built in Story 62.2, so the re-grant is as informed as the original

**Given** the integration is connected with consent granted (FR22)
**When** I revoke
**Then** the next Gmail token acquisition or Apple operation is refused
**And** the integration remains connected, with stored credentials untouched

**Given** I am about to revoke consent for an integration that has already imported data (FR39, PRD FR27)
**When** the revoke confirmation is shown
**Then** it states plainly that data already imported is **retained** in the Knowledge Graph and simply stops being refreshed
**And** it states that I can export or delete that data at any time — _Amended 2026-10-16 (DW-172, decision of 2026-10-06):_ for Gmail, and Outlook via the same key, it states only that I can export the data from Contacts → Export or delete individual contacts from the Contacts page, with no bulk Gmail delete implied; the Mac Contacts wording is unchanged
**And** it does not imply that revoking deletes anything — revocation stops future processing, and a user must not be able to infer deletion from the wording

**Given** I have revoked consent (FR39)
**When** I inspect the contacts imported before revocation
**Then** they are still present and unchanged
**And** the behaviour matches what the revoke confirmation told me would happen

**Given** I revoked consent for Gmail (FR22, FR23)
**When** I re-grant via Review and allow
**Then** access resumes without an OAuth round trip

**Given** the consent row is added (NFR9)
**Then** it ships as its own `IntegrationConsentRow` file rather than growing `IntegrationDetailDialog`
**And** the change adds no new `check:components` violation _(corrected 2026-08-25 per amended NFR8 — the script is red on `dev` with 69 pre-existing violations and wired to no workflow, so "passes" was unachievable)_

**Given** the consent row renders (NFR7)
**Then** its control has an accessible name
**And** consent state is not conveyed by colour alone

**Given** the epic is complete (NFR4, as scoped 2026-08-25)
**When** the codebase is scanned
**Then** no path other than the consent dialog and the backfill writes an **activation-consent** grant (`integration_type`-keyed; the `consent_type`-keyed feature-consent writers this epic does not own are out of scope)
**And** this single-writer property is asserted by test rather than left as convention — via the activation-scoped static sweep, literal caller sets at both layers, and the cross-namespace node-db test of 62.5 AC9

### Story 62.6: Understand why an integration stopped

As someone whose Gmail or Contacts sync has stopped,
I want the app to tell me it stopped because of my consent decision and take me to the control that governs it,
So that I fix the right thing instead of hunting for a broken connection that is not broken.

**Acceptance Criteria:**

**Given** an operation is refused with `CONSENT_REQUIRED` (FR34)
**When** the renderer surfaces the failure
**Then** it shows a message naming consent as the cause
**And** it does **not** report the integration as disconnected, since the connection and its credentials are intact
**And** it offers an affordance that opens that integration's consent row

**Given** an operation is refused with `CONSENT_UNAVAILABLE` (FR35)
**When** the renderer surfaces the failure
**Then** it shows a distinct message meaning "we could not verify your consent"
**And** that message differs from both the `CONSENT_REQUIRED` message and any connection-failure message, so a transient store error is never reported as a decision the user made

**Given** the seven existing call sites of `getValidAccessToken`, across five modules (FR36 as corrected)
**When** each is audited
**Then** `gmailDataHandlers`, `GmailScanAdapter`, `GmailScanService`, `GmailService` (the `getMessages`/`getContacts` internal bypasses), and the Gmail plugin's `index.ts` each distinguish the two consent codes from a generic token failure _(the original list named `GmailHeaderEnvelopeStream`, which contains no call — it receives an injected token getter — and omitted `GmailService`)_
**And** the audit is enumerated rather than sampled — a caller left collapsing every failure into "not connected" fails this criterion

**Given** the backfill has surfaced its three-consecutive-failures condition in the error log (FR29 — user-visible half, reassigned here 2026-08-25 after 62.1 shipped log-only)
**When** the user opens the diagnostics panel
**Then** the condition is visible there, naming the backfill and the consequence (both gates fail-open until it succeeds)
**And** it clears once a backfill run succeeds

**Given** consent for Gmail is revoked while the integration remains connected (FR34, Epic FR27)
**When** the user opens the Integrations tab
**Then** the card reports the integration as connected but blocked by consent
**And** the two states are distinguishable at a glance, not merged into one "not working" presentation

**Given** the messages render (NFR6, NFR7)
**Then** every string resolves through a translation key with en and fr parity
**And** the affordance has an accessible name
**And** consent-blocked state is not conveyed by colour alone

**Given** a user follows the affordance from a refused operation (FR34)
**When** they grant consent from the consent row
**Then** the previously refused operation can be retried without an app restart, since the gate is uncached

## Known items Epic 62 does not close

_Added 2026-08-25._ Recorded so "consent is enforced" is claimed no more
broadly than it is true. Each item is documented in the story preparations
(primarily 62.6's ride-forward list) and needs an owner outside this epic:

1. **Calendar is ungatable from this epic.** The calendar connectors run their
   own `OAuthTokenProvider` over the same Google keychain blob and never route
   through `GmailService.getValidAccessToken`, so the Gmail gate does not bind
   them (62.3, Open Question 1).
2. **The Apple engine upload path is ungated by `writeBackEnabled`.** The
   bidirectional engine pass uploads to Apple on read consent alone
   (`AppleSyncConnector.upload`/`deleteRemote`); the obvious fix would break
   FR33 because the pass is bidirectional (62.4, Open Question 1).
3. **`macContacts:getStatus` leaks three contact names unfenced** (62.6).
4. **The backfill inferred read consent from the write toggle.** _Resolved
   2026-10-15 by DW-164:_ the backfill now grandfathers `mac_contacts` from
   import evidence only and no longer reads `macContacts.writeBackEnabled`;
   the 2026-08-25 evidence-of-prior-use heuristic is withdrawn (FR14, FR32b).
   Residue, recorded not fixed: stores sealed before the change keep any
   toggle-minted `grandfathered` record, and the toggle itself still has no
   disclosure, audit entry or `Consent` entity.
5. **`ConflictDetectionService` is ungated** (62.6).
6. **[#788](https://github.com/ch8ri0s/PersonalFlow/issues/788) remains open** —
   `deleteUserData` still deletes every Consent row, including this epic's
   `grandfathered` records (see the Adjacent defects disposition).

## Review Findings — Consent Foundation (2026-09-10)

- [x] [Review][Patch] Make audit failure fail the consent operation and repair missing grandfather audits before sealing [src/services/kg/privacy/ConsentService.ts:564] — decision: audit persistence is mandatory; failed or unavailable audit writes now return failure, and a retry repairs a missing grandfather audit before succeeding.
- [x] [Review][Patch] Serialize revoke with grant for the same integration [src/services/kg/privacy/ConsentService.ts:284]
- [x] [Review][Patch] Prevent renderer IPC from claiming `source: 'grandfathered'` [src/electron/validation/featureSchemas.ts:84]
- [x] [Review][Patch] Preserve malformed non-null revocation markers so consent fails closed [src/services/kg/privacy/ConsentService.ts:86]
- [x] [Review][Patch] Strengthen the activation-consent single-writer test beyond receiver-name and literal-boolean heuristics [tests/unit/architecture/consent-single-writer.test.ts:75]
- [x] [Review][Defer] Unknown JSON property filters still widen queries by being silently dropped [src/services/kg/query/EntityQueryBuilder.ts:274] — deferred, pre-existing
- [x] [Review][Defer] Consent-history query failures still become successful empty histories [src/services/kg/privacy/ConsentService.ts:439] — deferred, pre-existing
- [x] [Review][Defer] Bulk consent reads still return partial success when one integration read fails [src/services/kg/privacy/ConsentService.ts:409] — deferred, pre-existing
- [x] [Review][Defer] Malformed audit metadata still defaults to a fabricated `grant` action [src/services/kg/privacy/ConsentService.ts:449] — deferred, pre-existing

## Review Findings — Startup Backfill and Diagnostics (2026-09-10)

- [x] [Review][Patch] Refuse to seal when Gmail or Mac Contacts activation signals cannot be read; propagate failed settings/entity queries instead of treating them as absence [src/electron/initialization/consent-backfill.ts:148]
- [x] [Review][Patch] Propagate nested setting create/update failures so a failed seal or counter write cannot masquerade as success [src/services/kg/settings/appSettings/AppSettingsService.ts:125]
- [x] [Review][Patch] Make the successful failure-count reset authoritative before sealing [src/electron/initialization/consent-backfill.ts:95]
- [x] [Review][Patch] Preserve the FR29 failure streak when its counter is unreadable and reject malformed non-safe-integer counter values [src/electron/initialization/consent-backfill.ts:238]
- [x] [Review][Patch] Keep diagnostics truthful across failed and out-of-order counter reads instead of clearing or resurrecting the warning [src/renderer/src/components/settings/panels/DiagnosticsPanel.tsx:258]

## Review Findings — Core Activation Consent Flow (2026-09-10)

- [x] [Review][Patch] Move Gmail OAuth completion to one application-level subscriber keyed by OAuth attempt identity, so route changes and concurrent or abandoned flows cannot lose or misattribute confirmation [src/renderer/src/hooks/app/useGmailOAuthCompleted.ts:24] — decision: application-level ownership with attempt-level correlation.
- [x] [Review][Patch] Consume the typed IPC client's camelCase manifest payload instead of transforming it as snake_case and crashing disclosure rendering [src/renderer/src/hooks/privacy/useIntegrationManifest.ts:31]
- [x] [Review][Patch] Disable Allow until a validated manifest for the current integration is displayed, and ignore stale manifest responses [src/renderer/src/components/settings/privacy/IntegrationConsentDialog.tsx:104]
- [x] [Review][Patch] Serialize Allow, Cancel, and unmount so an invalidated in-flight grant cannot connect or leave an orphaned marker [src/renderer/src/hooks/privacy/useConsentGatedConnect.ts:139]
- [x] [Review][Patch] Sequence concurrent consent checks so double-clicks and out-of-order integration requests cannot execute twice or disclose the wrong target [src/renderer/src/hooks/privacy/useConsentGatedConnect.ts:104]
- [x] [Review][Patch] Make every gated connect action reject an unsuccessful OAuth start so failed attempts cannot retain success-confirmation state [src/renderer/src/hooks/privacy/useConsentGatedConnect.ts:121]
- [x] [Review][Patch] Consume a confirmed OAuth completion independently of status refresh and remove the premature reauthentication success toast [src/renderer/src/hooks/app/useGmailOAuthCompleted.ts:38]
- [x] [Review][Patch] Use per-integration retention copy so Gmail is not promised a deletion capability it does not have [src/renderer/src/components/settings/privacy/IntegrationConsentDialog.tsx:31]
- [x] [Review][Patch] Correct newly exposed manifest copy to the PersonalFLOW product name in both locales [src/renderer/src/i18n/locales/en.json:1636]

## Review Findings — Connect Surfaces and Status Adoption (2026-09-10)

- [x] [Review][Patch] Return and rethrow the Settings Connect adapter outcome so Gmail keeps its OAuth attempt identity and failed Mac activation cannot emit consent success [src/renderer/src/components/settings/panels/IntegrationsPanel.tsx:90]
- [x] [Review][Patch] Refresh consent after activation and derive the open detail dialog from the current service list instead of a stale selected-service snapshot [src/renderer/src/components/settings/panels/IntegrationsPanel.tsx:41]
- [x] [Review][Patch] Refresh Gmail assistant and contact-intelligence status from the app-level OAuth completion store instead of one fixed-delay check [src/renderer/src/components/AIAssistant/GmailSyncPanel.tsx:143]
- [x] [Review][Patch] Correlate onboarding completion to its active OAuth attempt, prevent overlapping status polls, and preserve actionable start/status errors [src/renderer/src/pages/onboarding/GmailOnboarding.tsx:102]
- [x] [Review][Patch] Sequence Gmail status loads and make completion-triggered refresh failure observable instead of swallowing it [src/renderer/src/hooks/app/useIntegrationStatus.ts:142]
- [x] [Review][Patch] Reject missing or blank OAuth attempt identities and preserve translated actionable connection errors at every gated caller [src/renderer/src/components/ContactIntelligence/hooks/useGmailStatus.ts:60]
