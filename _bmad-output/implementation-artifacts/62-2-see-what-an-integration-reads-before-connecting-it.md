---
baseline_commit: 8a17cc7bfc3d6a22398c8bc1094516c58053ae40
---

# Story 62.2: See what an integration reads before connecting it

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As someone about to connect Gmail or Mac Contacts,
I want to see exactly what PersonalFLOW will and will not read before it touches anything,
so that my consent is informed and I can decline without connecting.

**Epic context:** Second story of Epic 62. Story 62.1 (merged as `801de86c9`) made Consent lookups discriminate, added `source` provenance, and grandfathered already-connected users. This story is the **only** path that will ever write `granted: true` from a user action (NFR4), and the record it writes is what 62.3/62.4 gate on.

**Audience:** Renderer only, plus **one** main-process addition (the `decline` audit writer — see Fact 2). No gate becomes strict here.

### ⚠️ Read this before writing any code

Four verified facts contradict what the epic assumes. All four change the implementation.

**Fact 1 — Gmail's connect action never resolves in the renderer.** `invokeConnectChannel` returns the result of `globalThis.kg.invoke('gmail:startOAuth', {})` (`src/renderer/src/hooks/app/useIntegrationStatus.ts:210`), which resolves as soon as the system browser opens — RFC 8252 loopback completes in the main process. `connectIntegration` deliberately suppresses the Gmail success toast for exactly this reason (`:332-343`), and the real completion arrives on a `globalThis.kg.on('gmail:oauth:completed', …)` subscription (`:437-441`; emitted at `src/plugins/gmail/handlers/gmailHandlers.ts:587`). **FR38's "after the connect action resolves" therefore means the `gmail:oauth:completed` event for Gmail, and the awaited invoke result for `macContacts:requestPermission`** (`useIntegrationStatus.ts:220` → `src/plugins/apple-contacts/handlers/macContactHandlers.ts:143-152`, which does resolve with the real TCC outcome). Keying the confirmation off the `startOAuth` invoke would claim success for every abandoned OAuth — and AC9 exists to fail that implementation.

**Fact 2 — nothing in the codebase can record a `decline` audit entry, and adding one needs a new IPC channel.** `ConsentAuditAction` already includes `'decline'` (`src/services/kg/privacy/ConsentService.ts:45`) and `AUDIT_ACTION_VERB` maps it to `'declined'` (`:51-56`) — 62.1 landed the type with no writer. `createAuditEntry` is **private** (`:443-447`) and has exactly two callers: `writeGrant` (`:198-202`) and `revokeConsent` (`:257`). No public method records an audit entry without also writing a Consent entity. The epic's Additional Requirements claim "No new `kg:*` IPC channel is required" — **that is wrong for FR20.** A new channel turns two tests red: the explicit 15-channel list at `tests/unit/handlers/privacyHandlers.test.ts:58-77`, and the contract snapshot at `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`. Fix both in this PR.

**Fact 3 — `getConsentHistory` is fail-open and unbounded.** It filters `AuditLog` on `event_type` and `integration` (`ConsentService.ts:338-344`); neither key is in `ALLOWED_JSON_PATHS` (`src/services/kg/query/EntityQueryBuilder.ts:30-73` — 62.1 added only `integration_type`, `consent_type`, `granted`). Dropped filters are logged and discarded (`EntityQueryBuilder.ts:247-260`), and no `limit` is passed, so it returns **every** `AuditLog` row in the database and relabels each one with the requested integration (`ConsentService.ts:364`), defaulting a missing action to `'grant'` (`:350`). **Do not assert the decline entry through `getConsentHistory`** — it will pass for the wrong reason. 62.1's Dev Agent Record hit this exact trap. Assert against the persisted `AuditLog` rows, as `tests/integration/plugins/consent-revoke-gate.test.ts` now does.

**Fact 4 — `src/renderer/src/utils/consentGate.ts` looks like this story's helper and is a trap.** It exports `checkConsent`, `requireConsent` and `enableConsentFromContext` (a `grantConsent` writer) and has **zero importers anywhere in `src/` or `tests/`** (verified by grep). Its `INTEGRATION_LABELS` (`:83-87`) is hardcoded English, violating NFR6. Either adopt it as the gate's single implementation (deleting the English map and routing copy through `useTranslation`) or leave it untouched — but do **not** add a second parallel writer beside it, because NFR4 makes "who writes `granted: true`" a testable property.

## Acceptance Criteria

1. **AC1 — Connect is gated on `granted === true`, at one choke point (FR1, FR5).** For `gmail` and `macContacts`, clicking Connect consults consent before any connect channel is invoked. `granted === true` → the existing path runs unchanged, no dialog. **Absent record and `granted: false` both open the dialog** — record existence alone must not bypass it, so revoke → disconnect → reconnect re-discloses. `linkedin` and `calendar` are untouched.
   **Placement:** the gate belongs in `IntegrationsPanel.handleConnect` (`src/renderer/src/components/settings/panels/IntegrationsPanel.tsx:81`) or `useIntegrationStatus.connectIntegration` (`:320`) — both sit above the per-integration branching that starts at `invokeConnectChannel` (`:203`). Extract it as a reusable hook; AC13 depends on that.
   **Mapping trap:** connect is keyed by renderer service id (`macContacts`), consent and manifest by `integration_type` (`mac_contacts`). The table exists but is module-private — `serviceIdToIntegrationType` at `IntegrationDetailDialog.tsx:61-65`. Export it or lift it to a shared module; do not duplicate it.

2. **AC2 — The dialog discloses accessed and not-accessed data from the manifest (FR2).** Sourced from `useIntegrationManifest(integrationType)` (`src/renderer/src/hooks/privacy/useIntegrationManifest.ts:76-78`), whose `accessedData` / `notAccessedData` items are `{ labelKey, descriptionKey }` (`:12-15`) resolved through `tSettings(...)`. Manifest copy already exists for both integrations (`src/renderer/src/i18n/locales/en.json:1606-1637`); **write no new manifest strings.**

3. **AC3 — The "You can" section is present and complete (FR37, UX-DR1).** Below the accessed / not-accessed lists, three statements: revoke access at any time in Settings; view everything synced in the audit log; export or delete the data at any time. **All three, or the criterion fails.** No `settings.*` key family for this exists today (grep for `youCan` / `revokeAnytime` in `en.json` returns nothing) — these are new keys in both locales.

4. **AC4 — The audit log is named explicitly (FR37, UX-DR2).** The copy names the audit log, per the UX Consent Dialogs pattern's "Audit log mention". Describe the path (Settings → Privacy → Audit Log) rather than promising a link: the tab is React-local state (`src/renderer/src/pages/settings/useSettingsLogic.ts:392`) and the section is a collapsible with id `audit` (`src/renderer/src/components/settings/panels/PrivacySettingsPanel.tsx:52-57`) — there is no deep link to build against.

5. **AC5 — Allow writes consent before the connect action (FR4).** `grantConsent` resolves successfully **before** the connect channel is invoked, with `source: 'user_granted'`. Use `useConsent().grantConsent` (`src/renderer/src/hooks/useConsent.ts:90-110`) — it omits `source` deliberately and the backend defaults it (`src/electron/validation/featureSchemas.ts:92-95`). Do **not** send `source` from the renderer.

6. **AC6 — A failed grant aborts the connect (FR24).** The connect channel is not invoked, and the failure is surfaced. `useConsent.grantConsent` rethrows on failure (`useConsent.ts:102-107`), so the gate must catch rather than let it escape into `handleConnect`'s generic "failed to connect" toast (`IntegrationsPanel.tsx:116-122`), which would misattribute a consent-write failure to the integration.

7. **AC7 — Decline writes no Consent entity, does not connect, and records a `decline` audit entry (FR3, FR20).** Requires, per Fact 2: a public `ConsentService` method that delegates to the existing private `createAuditEntry` **without** writing a Consent entity; a new `kg:privacy:*` channel with a Zod schema mirroring `privacyRevokeConsentSchema` (`featureSchemas.ts:98-100`); a method on `PrivacyOperations` (`src/renderer/src/ipc/operations/miscOperations.ts:145-203` — the `createIPCClient` Proxy derives the channel, so `clients.ts` needs no edit and there is no privacy preload module to touch). Update `tests/unit/handlers/privacyHandlers.test.ts:58-77` and re-snapshot the contract test in the same PR.

8. **AC8 — Success confirmation naming the audit entry (FR38, UX-DR4 step 4).** After the connect action **resolves** (Fact 1: `gmail:oauth:completed` for Gmail; the awaited invoke for `macContacts`), a confirmation states that consent was recorded and points to where it can be inspected. It must not fire on the grant write alone.

9. **AC9 — Abandoned OAuth (FR5).** Allow, then abandon the browser flow → consent remains granted, **no** success confirmation was shown, and clicking Connect again proceeds straight to the connect path with no dialog. This is the test that fails a Fact-1-ignoring implementation.

10. **AC10 — a11y and i18n (NFR6, NFR7).** `DialogDescription` present (`sr-only` acceptable); icon-only controls carry `aria-label`; no consent state conveyed by colour alone; Cancel always available (UX-DR3). Every new string is a translation key added to **both** `en.json` and `fr.json` — `validate:i18n` runs only in the lint-staged pre-commit hook (`.lintstagedrc.cjs:48-52`), **not in CI**, so a missing `fr` key ships green.

11. **AC11 — `IntegrationDataAccess.tsx` is restored, not rewritten, and gets its own test.** `git show 0e8eb9ad5^:src/renderer/src/components/settings/privacy/IntegrationDataAccess.tsx` (228 lines). **Verified during story preparation:** restored verbatim at this baseline it passes `tsc --project tsconfig.renderer.json --noEmit` and `eslint --max-warnings=0` with zero errors, and `check:component-sizes` reports no violation. It has **never had a test** in git history (`git log --all -- '**/IntegrationDataAccess*test*'` → empty), and as 228 uncovered lines under `src/` it would sink the diff-coverage gate on its own.

12. **AC12 — The dialog ships as its own file (NFR9) and the gate as its own hook.** Not grown into `IntegrationsPanel.tsx` (325 code lines) or `IntegrationDetailDialog.tsx` (386 code lines); `check:components` caps at 500 code lines (`scripts/check-component-sizes.cjs:12-17`) and warns above 400.

13. **AC13 — The other four `gmail:startOAuth` call sites are enumerated and dispositioned, not sampled.** A gate on the Integrations card alone leaves four ungated activation paths, and once 62.3 makes the token gate strict each becomes a connected-but-blocked Gmail:
    - `src/renderer/src/pages/onboarding/GmailOnboarding.tsx:105` — **must adopt the gate in this story.** It is a first-run activation; leaving it out means every new user is bricked by 62.3.
    - `src/renderer/src/components/ContactIntelligence/hooks/useGmailStatus.ts:60` and `src/renderer/src/components/AIAssistant/GmailSyncPanel.tsx:146` — adopt the gate, or file one issue naming both and link it here.
    - `useIntegrationStatus.ts:306` (`handleGmailReauth`) — **exempt with rationale recorded**: it re-authenticates an already-consented integration, so FR5 bypasses the dialog anyway.

## Tasks / Subtasks

- [ ] **Task 1 — The shared consent gate** (AC: 1, 5, 6, 13)
  - [ ] 1.1 Lift `serviceIdToIntegrationType` (`IntegrationDetailDialog.tsx:61-65`) into a shared module and re-import it there; do not duplicate.
  - [ ] 1.2 Extract a `useConsentGatedConnect` hook: reads consent, opens the dialog on absent-or-revoked, invokes the caller's connect action on granted. Decide up front whether it subsumes `consentGate.ts` (Fact 4) or leaves it alone — say which in the PR.
  - [ ] 1.3 Wire it at `IntegrationsPanel.handleConnect` (`:81`) or `connectIntegration` (`:320`), gmail + macContacts only.
  - [ ] 1.4 Wire `GmailOnboarding.tsx:105` through the same hook (AC13).
  - [ ] 1.5 Grant failure path: catch, surface a consent-specific message, never invoke connect.

- [ ] **Task 2 — The dialog** (AC: 2, 3, 4, 10, 12)
  - [ ] 2.1 New component under `src/renderer/src/components/settings/panels/`. Copy structure from `LinkedInCaptureConsentRow.tsx:182-225` (Dialog → DialogHeader/Title/Description → disclosure list → DialogFooter with cancel + confirm and a busy spinner).
  - [ ] 2.2 Render the manifest through the restored `IntegrationDataAccess` (Task 4), not a second copy of the accessed/not-accessed markup — `IntegrationDetailDialog.tsx:320-362` already renders it once and SonarCloud measures duplication on new code.
  - [ ] 2.3 "You can" section, three statements, audit log named (AC3, AC4).
  - [ ] 2.4 New keys in `en.json` **and** `fr.json`. Match the surrounding style: the `settings.manifest.*` block stores **flat dotted keys** (`en.json:1597-1649`) — prefer a nested object for new keys to avoid the flat/nested ambiguity.

- [ ] **Task 3 — Decline audit entry** (AC: 7)
  - [ ] 3.1 Public `ConsentService` method delegating to `createAuditEntry(integrationType, 'decline', scopes)` with **no** Consent entity write.
  - [ ] 3.2 Zod schema + `privacySchemas` registration (`featureSchemas.ts:98-100` is the shape to mirror); handler in `privacyHandlers.ts` beside `grantConsent` (`:149-164`).
  - [ ] 3.3 `PrivacyOperations` method (`miscOperations.ts:145-203`). No `clients.ts` edit, no preload edit.
  - [ ] 3.4 Update the channel list (`tests/unit/handlers/privacyHandlers.test.ts:58-77`) and re-snapshot `ipc-contract-integrity` — verify the snapshot diff is **only** your channel.

- [ ] **Task 4 — Restore `IntegrationDataAccess`** (AC: 11)
  - [ ] 4.1 `git show 0e8eb9ad5^:src/renderer/src/components/settings/privacy/IntegrationDataAccess.tsx > <path>` — restore, do not rewrite.
  - [ ] 4.2 New `tests/unit/components/settings/privacy/IntegrationDataAccess.test.tsx`: loading (`Skeleton`), error (`Alert`), expand/collapse, accessed and not-accessed lists.
  - [ ] 4.3 Do **not** re-mount it in `PrivacySettingsPanel` — `0e8eb9ad5` added guards asserting that section stays gone (`tests/unit/components/settings/PrivacySettingsPanel.test.tsx`, `tests/unit/security/story-6-9-no-account-required.test.ts`). Read those guards before touching either file.

- [ ] **Task 5 — Success confirmation** (AC: 8, 9)
  - [ ] 5.1 Gmail: fire off the existing `gmail:oauth:completed` subscription (`useIntegrationStatus.ts:437-441`), which already owns the Gmail success toast. Extend it; do not add a second subscription.
  - [ ] 5.2 macContacts: fire off the awaited `macContacts:requestPermission` result.
  - [ ] 5.3 Copy states that consent was recorded and where to inspect it (AC4's path wording).

- [ ] **Task 6 — Tests** (AC: 1-13)
  - [ ] 6.1 `tests/unit/components/settings/panels/<Dialog>.test.tsx` — happy-dom. Structural template: `tests/unit/components/settings/panels/LinkedInCaptureConsentRow.test.tsx` (UI barrel pass-through mock `:26-44`, i18n `(key) => key` mock `:47-53`, `fireEvent` throughout, per-file `import '@testing-library/jest-dom'` `:14`).
  - [ ] 6.2 Gate tests: granted → no dialog and connect runs; absent → dialog; `granted: false` → dialog; decline → no grant, no connect, decline audit call; grant failure → connect not invoked.
  - [ ] 6.3 AC9: assert **no** confirmation when the OAuth event never fires, and that a second Connect skips the dialog.
  - [ ] 6.4 Mock `useConsent` and `useIntegrationManifest` per file — the pattern is at `tests/unit/components/settings/panels/IntegrationDetailDialog.test.tsx:57-69`.
  - [ ] 6.5 NFR4 guard: assert the dialog is the only renderer writer of a grant (the property 62.5's AC restates; establish it here).
  - [ ] 6.6 Backend unit test for the decline writer: no Consent entity created, one `consent_change` `AuditLog` row with `action: 'decline'`. Assert on the persisted row, **not** via `getConsentHistory` (Fact 3).

## Dev Notes

### Existing infrastructure to REUSE (do not reinvent)

| Need                                     | Reuse                                                                        | Source                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Consent read + grant from the renderer   | `useConsent()` — `consents`, `hasConsent`, `grantConsent(type, scopes?)`      | `src/renderer/src/hooks/useConsent.ts:62,90,133`                             |
| Manifest read                            | `useIntegrationManifest(integrationType)` → `{ manifest, isLoading, error }`  | `src/renderer/src/hooks/privacy/useIntegrationManifest.ts:76-78`             |
| Manifest rendering with expand/collapse  | restored `IntegrationDataAccess` (Collapsible + Skeleton + Alert)             | `git show 0e8eb9ad5^:…/settings/privacy/IntegrationDataAccess.tsx`           |
| Consent-dialog markup and a11y shape     | `LinkedInCaptureConsentRow`'s dialog block                                    | `src/renderer/src/components/settings/panels/LinkedInCaptureConsentRow.tsx:182-225` |
| serviceId → integration_type mapping     | `serviceIdToIntegrationType` (module-private today — export it)               | `src/renderer/src/components/settings/panels/IntegrationDetailDialog.tsx:61-65` |
| Gmail completion signal                  | existing `gmail:oauth:completed` subscription                                 | `src/renderer/src/hooks/app/useIntegrationStatus.ts:437-441`                 |
| Audit entry writer (private, needs a lid)| `createAuditEntry(integrationType, action, scopes)`                           | `src/services/kg/privacy/ConsentService.ts:443-447`                          |
| Typed IPC client (Proxy-derived channel) | `privacyClient` — adding a `PrivacyOperations` method is enough               | `src/renderer/src/ipc/clients.ts:671-674`                                    |
| Manifest copy, en + fr, already parity   | `settings.manifest.*` — 53 keys, both locales                                 | `src/renderer/src/i18n/locales/en.json:1597-1649`                            |

> ⚠️ **`src/renderer/src/utils/consentGate.ts` is dead code, not infrastructure.** Zero importers; `enableConsentFromContext` (`:67-80`) is a second `granted: true` writer and `INTEGRATION_LABELS` (`:83-87`) is hardcoded English. See Fact 4.

### Architecture decisions and known discrepancies

- **`architecture.md:247` prescribes tsyringe. Do not use it.** Not in `package.json`, zero imports in `src`. Construct plainly; pass dependencies as arguments.
- **The epic's "No new `kg:*` IPC channel is required" is wrong for FR20.** See Fact 2. Two tests go red by design.
- **The IPC integration-type enum has 3 members** — `z.enum(['gmail','mac_contacts','linkedin'])` (`featureSchemas.ts:80`) — while `ConsentService`'s `IntegrationType` has 6 (`ConsentService.ts:22-28`). Fine for this story (gmail + mac_contacts); do not assume it is complete.
- **`PrivacyOperations` has no `getConsent` and no `getConsentHistory`** (`miscOperations.ts:145-203`) despite both channels being registered. Read consent via `useConsent().consents` or `privacyClient.hasConsent`; adding the missing methods is out of scope.
- **`revokeConsent` does not take the module mutex** (`ConsentService.ts:218` vs `grantConsent` at `:133-135`), so a grant/revoke race is unserialised. Not this story's to fix — noted so it is not reported as new.
- **N-7 / boundary with 62.6 and 62.5:** `IntegrationDetailDialog` renders any granted record as `tCompanies('consentGranted')` + `grantedAt` date (`:193-206`) and never reads `consent.source` — so a grandfathered record is indistinguishable from a user grant. **This story does not touch that row.** Surfacing consent provenance and consent-blocked state belongs to 62.6; making the row interactive belongs to 62.5 (`IntegrationConsentRow`, NFR9). Leaving it stale here is deliberate, not an oversight.
- **`tests/CLAUDE.md:29` is stale:** it says new translation keys go in the i18n mock in `tests/setup/vitest.setup.ts`, which is an 8-line re-export shim. The real dictionary is `tests/setup/i18n-setup.ts` (1467 lines), loaded by `tests/setup/vitest.setup.happydom.ts:7`. **But the panel tests do not use it** — all three reference tests `vi.mock` the translation hook per file and assert on raw keys or a per-file map. Follow the per-file pattern; touch `i18n-setup.ts` only if you render with real i18n.
- **`tests/CLAUDE.md` also says three vitest projects; there are four** (`node`, `node-db`, `node-db-isolated`, `happy-dom` — `vitest.config.ts:140-281`).

### What this story does NOT do

No gate becomes strict — `getValidAccessToken` and `appleConsentGate` are untouched (62.3/62.4). No `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` codes and no error surfacing (62.6). No revocation UI and no `IntegrationConsentRow` (62.5). No change to how `IntegrationDetailDialog` renders consent (N-7 stays until 62.6). No fix for `getConsentHistory`'s fail-open (Fact 3) — allowlisting `event_type`/`integration` is a behaviour change needing its own call-site enumeration, exactly as 62.1 scoped its three keys. No `user_id` allowlisting (#788). No migration — `Consent` and `AuditLog` are KG entities with JSON properties.

### Testing standards summary

- Renderer tests run in the **`happy-dom`** vitest project; a new `.test.tsx` under `tests/unit/components/**` is matched by `vitest.config.ts:260` and is in the blocking PR gate (`test:ci:unit`, `package.json:158`).
- `window.kg.invoke` is globally stubbed at `tests/setup/vitest.setup.happydom.ts:102`; the three reference tests reach it three different ways (`globalThis.kg =`, `window.kg =`, `mockImplementation`). Pick one and be consistent.
- `fireEvent`, not `userEvent` — there are zero `userEvent` usages under `tests/unit/components/settings/`, and coverage instrumentation is known to starve `userEvent`.
- **Never run `--coverage` on the blocking renderer suite.**
- Gates: diff coverage ≥80% on changed `src/**` lines (`scripts/diff-coverage.cjs:43`, blocking at `.github/workflows/optimized-unified-ci-cd.yml:297-303`), `check:components`, `check:circular`, typecheck, lint `--max-warnings=0`. The coverage fast path uses `vitest related`, so the new test must import the new component **directly**.
- `validate:i18n` is pre-commit only, not CI (`.lintstagedrc.cjs:48-52`) — verify fr parity by hand.

### Project Structure Notes

**CREATE** — the consent dialog component and the `useConsentGatedConnect` hook (both under `src/renderer/src/`); `tests/unit/components/settings/panels/<Dialog>.test.tsx`; `tests/unit/components/settings/privacy/IntegrationDataAccess.test.tsx`

**RESTORE** — `src/renderer/src/components/settings/privacy/IntegrationDataAccess.tsx` from `0e8eb9ad5^`

**UPDATE** — `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx` and/or `src/renderer/src/hooks/app/useIntegrationStatus.ts` (gate + confirmation); `src/renderer/src/components/settings/panels/IntegrationDetailDialog.tsx` (export the mapping only); `src/renderer/src/pages/onboarding/GmailOnboarding.tsx`; `src/services/kg/privacy/ConsentService.ts`; `src/electron/validation/featureSchemas.ts`; `src/electron/handlers/migrated/privacyHandlers.ts`; `src/renderer/src/ipc/operations/miscOperations.ts`; `src/renderer/src/i18n/locales/en.json` + `fr.json`; `tests/unit/handlers/privacyHandlers.test.ts`; `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md#Story-62.2] — FR1–FR5, FR20, FR24, FR37, FR38; UX-DR1–UX-DR4
- [Source: _bmad-output/planning-artifacts/ux-design-specification.md:2096-2127] — `ConsentDialog` anatomy ("PersonalFlow will:" / "You can:") and props
- [Source: _bmad-output/planning-artifacts/ux-design-specification.md:2667-2684] — Consent Dialogs pattern + the five-step Integration Consent Flow
- [Source: _bmad-output/implementation-artifacts/62-1-grandfather-existing-integrations-without-claiming-a-click.md#Dev-Agent-Record] — the `getConsentHistory` verification trap, confirmed live
- [Source: src/renderer/CLAUDE.md] — a11y checklist, component size gate
- [Source: tests/CLAUDE.md] — vitest projects, CI split, gates (two stale claims corrected above)

## Open Questions for Architect

1. **Does the gate live in the UI layer or the status hook?** `IntegrationsPanel.handleConnect` keeps the dialog next to the card but leaves `GmailOnboarding` needing its own wiring; `connectIntegration` is closer to the channel but is a hook with no dialog surface. AC1 permits either — pick one before implementation so AC13's four call sites resolve consistently.
2. **Should `consentGate.ts` be adopted or deleted?** It is the shape this story needs and has no importers. Adopting it means fixing `INTEGRATION_LABELS` for i18n; deleting it means removing a second `granted: true` writer before 62.5 asserts single-writer. Doing neither leaves a live trap.
3. **Should `event_type` and `integration` be allowlisted now?** `getConsentHistory` and `AuditLogService.getAuditLog` (`src/services/kg/privacy/AuditLogService.ts:363-368`) both filter on them and both currently return every audit row. FR38 promises the user an audit log they can inspect; today that view cannot filter. Out of scope as written — but this story is the one that makes the promise.

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List

## Change Log

- 2026-08-18 — Story 62.2 created on `docs/story-62-2` (baseline `8a17cc7b`). Four preparation findings reshaped the ACs: Gmail's connect never resolves in the renderer (FR38 must key off `gmail:oauth:completed`), no `decline` audit writer exists and adding one needs a new IPC channel (contradicting the epic), `getConsentHistory` is fail-open and unusable as an assertion, and `consentGate.ts` is a dead parallel writer. `IntegrationDataAccess.tsx` restored from `0e8eb9ad5^` and verified to typecheck and lint clean at this baseline.
