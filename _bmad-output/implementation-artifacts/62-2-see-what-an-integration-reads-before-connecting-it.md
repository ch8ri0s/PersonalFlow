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

**Fact 1 — Gmail's connect action never resolves in the renderer.** `invokeConnectChannel` returns the result of `globalThis.kg.invoke('gmail:startOAuth', {})` (`src/renderer/src/hooks/app/useIntegrationStatus.ts:210`), which resolves as soon as the system browser opens — RFC 8252 loopback completes in the main process. `connectIntegration` deliberately suppresses the Gmail success toast for exactly this reason (`:332-343`), and the real completion arrives on a `globalThis.kg.on('gmail:oauth:completed', …)` subscription (`:437-461`; emitted at `src/plugins/gmail/handlers/gmailHandlers.ts:587`). **FR38's "after the connect action resolves" therefore means the `gmail:oauth:completed` event for Gmail, and the awaited invoke result for `macContacts:requestPermission`** (`useIntegrationStatus.ts:220` → `src/plugins/apple-contacts/handlers/macContactHandlers.ts:143-152`, which does resolve with the real TCC outcome). Keying the confirmation off the `startOAuth` invoke would claim success for every abandoned OAuth — and AC9 exists to fail that implementation.

**Fact 2 — nothing in the codebase can record a `decline` audit entry, and adding one needs a new IPC channel.** `ConsentAuditAction` already includes `'decline'` (`src/services/kg/privacy/ConsentService.ts:45`) and `AUDIT_ACTION_VERB` maps it to `'declined'` (`:51-56`) — 62.1 landed the type with no writer. `createAuditEntry` is **private** (`:443-447`) and has exactly two callers: `writeGrant` (`:198-202`) and `revokeConsent` (`:257`). No public method records an audit entry without also writing a Consent entity. The epic's Additional Requirements claim "No new `kg:*` IPC channel is required" — **that is wrong for FR20.** A new channel turns two tests red: the explicit 15-channel list at `tests/unit/handlers/privacyHandlers.test.ts:58-77`, and the contract snapshot at `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`. Fix both in this PR.

**Fact 3 — `getConsentHistory` is fail-open and unbounded.** It filters `AuditLog` on `event_type` and `integration` (`ConsentService.ts:338-344`); neither key is in `ALLOWED_JSON_PATHS` (`src/services/kg/query/EntityQueryBuilder.ts:30-73` — 62.1 added only `integration_type`, `consent_type`, `granted`). Dropped filters are logged and discarded (`EntityQueryBuilder.ts:247-260`), and no `limit` is passed, so it returns **every** `AuditLog` row in the database and relabels each one with the requested integration (`ConsentService.ts:364`), defaulting a missing action to `'grant'` (`:350`). **Do not assert the decline entry through `getConsentHistory`** — it will pass for the wrong reason. 62.1's Dev Agent Record hit this exact trap. Assert against the persisted `AuditLog` rows, as `tests/integration/plugins/consent-revoke-gate.test.ts` now does.

**Fact 4 — `src/renderer/src/utils/consentGate.ts` looks like this story's helper and is a trap.** It exports `checkConsent`, `requireConsent` and `enableConsentFromContext` (a live second `granted: true` writer, `:67-80`) and has **zero importers anywhere in `src/` or `tests/`** (verified by grep). Its `INTEGRATION_LABELS` (`:83-87`) is hardcoded English, violating NFR6. NFR4 makes "who writes `granted: true`" a testable property, so leaving it in place is not neutral — **AC14 deletes the file in this PR.**

## Acceptance Criteria

1. **AC1 — Connect is gated on `granted === true`, at one choke point (FR1, FR5).** For `gmail` and `macContacts`, clicking Connect consults consent before any connect channel is invoked. `granted === true` → the existing path runs unchanged, no dialog. **Absent record and `granted: false` both open the dialog** — record existence alone must not bypass it, so revoke → disconnect → reconnect re-discloses. `linkedin` and `calendar` are untouched.
   **Placement — decided, not optional.** The gate lives at the **call sites**, inside a shared `useConsentGatedConnect` hook that owns the dialog state and hands back the element to render: wired at `IntegrationsPanel.handleConnect` (`src/renderer/src/components/settings/panels/IntegrationsPanel.tsx:81`) and at `GmailOnboarding.tsx:105`. _Rationale:_ `useIntegrationStatus.connectIntegration` (`:320`) is a hook with no render surface, and every other activation path calls `kg.invoke('gmail:startOAuth')` **directly** instead of going through it (`GmailOnboarding.tsx:105`, `useGmailStatus.ts:60`, `GmailSyncPanel.tsx:146`, `useIntegrationStatus.ts:306` — verified by grep), so gating inside `connectIntegration` would cover the Integrations card and nothing else while AC13 stayed open. _Alternative, noted and rejected:_ placing it in `connectIntegration` sits closer to the channel but forces a second, parallel gate for onboarding — two writers of the same decision is exactly what NFR4 makes testable.
   **Read consent fresh at click time.** The gate calls `privacyClient.hasConsent({ integrationType })` when Connect is clicked. Do **not** branch on `useConsent().consents` or `useConsent().hasConsent` — both read a snapshot fetched once on mount (`useConsent.ts:67-88`), so a revoke performed elsewhere in the session would silently bypass the dialog. `src/renderer/CLAUDE.md:29`: "Renderer caches must not gate fetches; a cache is a fallback, not a guard." A boolean is enough here: `true` → proceed, anything else (absent, `false`, error) → dialog.
   **Mapping trap:** connect is keyed by renderer service id (`macContacts`), consent and manifest by `integration_type` (`mac_contacts`). The table exists but is module-private — `serviceIdToIntegrationType` at `IntegrationDetailDialog.tsx:61-65`. Export it or lift it to a shared module; do not duplicate it.

2. **AC2 — The dialog discloses accessed and not-accessed data from the manifest (FR2).** Sourced from `useIntegrationManifest(integrationType)` (`src/renderer/src/hooks/privacy/useIntegrationManifest.ts:76-78`), whose `accessedData` / `notAccessedData` items are `{ labelKey, descriptionKey }` (`:12-15`) resolved through `tSettings(...)`. Manifest copy already exists for both integrations (`src/renderer/src/i18n/locales/en.json:1606-1637`); **write no new manifest strings.**

3. **AC3 — The "You can" section is present and complete (FR37, UX-DR1).** Below the accessed / not-accessed lists, three statements: revoke access at any time in Settings; view everything synced in the audit log; export or delete the data at any time. **All three, or the criterion fails.** No `settings.*` key family for this exists today (grep for `youCan` / `revokeAnytime` in `en.json` returns nothing) — these are new keys in both locales.

4. **AC4 — The audit log is named explicitly (FR37, UX-DR2).** The copy names the audit log, per the UX Consent Dialogs pattern's "Audit log mention". Describe the path (Settings → Privacy → Audit Log) rather than promising a link: the tab is React-local state (`src/renderer/src/pages/settings/useSettingsLogic.ts:392`) and the section is a collapsible with id `audit` (`src/renderer/src/components/settings/panels/PrivacySettingsPanel.tsx:52-57`) — there is no deep link to build against.

5. **AC5 — Allow writes consent before the connect action (FR4).** `grantConsent` resolves successfully **before** the connect channel is invoked, with `source: 'user_granted'`. Use `useConsent().grantConsent` (`src/renderer/src/hooks/useConsent.ts:90-110`) — it omits `source` deliberately and the backend defaults it (`src/electron/validation/featureSchemas.ts:92-95`). Do **not** send `source` from the renderer.

6. **AC6 — A failed grant aborts the connect (FR24).** The connect channel is not invoked, and the failure is surfaced **on the dialog itself**: it stays open, shows a consent-specific message, and keeps Cancel available (UX-DR3). `useConsent.grantConsent` rethrows on failure (`useConsent.ts:102-107`), so the gate must catch it — and must not reuse either of the two existing "failed to connect _<service>_" surfaces, both of which misattribute a consent-write failure to the integration:
   - `IntegrationsPanel.tsx:116-122` — an inline panel banner via `onShowMessage('error', …)`, **not** a toast. This is the one a throw escaping the gate would reach, because the gate sits inside `handleConnect`'s `try`.
   - `useIntegrationStatus.ts:348-353` — `connectIntegration`'s `toast.error`, which then rethrows at `:354`. On a genuine connect failure **both** fire (toast, then banner); on a consent-write failure neither should.

7. **AC7 — Decline writes no Consent entity, does not connect, and records a `decline` audit entry (FR3, FR20).** Requires, per Fact 2: a public `ConsentService` method that delegates to the existing private `createAuditEntry` **without** writing a Consent entity; a new `kg:privacy:*` channel with a Zod schema mirroring `privacyRevokeConsentSchema` (`featureSchemas.ts:98-100`); a method on `PrivacyOperations` (`src/renderer/src/ipc/operations/miscOperations.ts:145-203` — the `createIPCClient` Proxy derives the channel, so `clients.ts` needs no edit and there is no privacy preload module to touch). Update `tests/unit/handlers/privacyHandlers.test.ts:58-77` and re-snapshot the contract test in the same PR.

8. **AC8 — Success confirmation naming the audit entry, correlated to _this_ grant (FR38, UX-DR4 step 4).** After the connect action **resolves** (Fact 1: `gmail:oauth:completed` for Gmail; the awaited invoke for `macContacts`), a confirmation states that consent was recorded and points to where it can be inspected (AC4's path wording). It must not fire on the grant write alone.
   **Correlation is part of the criterion, not an implementation detail.** The existing `gmail:oauth:completed` subscription (`useIntegrationStatus.ts:437-461`) fires on **every** Gmail OAuth completion — including `handleGmailReauth` (`:306`), which AC13 deliberately exempts from the gate, and a grandfathered user reconnecting. Extending its toast unconditionally would announce "your consent was recorded" for a flow that wrote no consent — the audit-honesty failure Epic 62 exists to prevent. So: **the confirmation fires only if this flow performed a grant write.** The gate sets a pending marker (a ref/flag keyed by integration) when `grantConsent` resolves; the completion handler fires the confirmation only when that marker is set; the marker is cleared both when it fires and on unmount. AC9 tests the same mechanism from the abandoned-flow side.
   **Scope: the Integrations card.** `GmailOnboarding.tsx` has no `gmail:oauth:completed` subscription — it polls `gmail:getStatus` (`:118-140`) and, on `connected`, advances to its own `discovery` step, which already tells the user the connection landed. AC13 gates that path; AC8 requires no second confirmation there. If you add one anyway, it must hang off the poll's `connected` transition carrying the same pending-grant marker — never off the `startOAuth` invoke, which resolves when the browser opens (Fact 1).

9. **AC9 — Abandoned OAuth (FR5).** Allow, then abandon the browser flow → consent remains granted, **no** success confirmation was shown, and clicking Connect again proceeds straight to the connect path with no dialog. This is the test that fails a Fact-1-ignoring implementation.

10. **AC10 — a11y and i18n (NFR6, NFR7).** `DialogDescription` present (`sr-only` acceptable); icon-only controls carry `aria-label`; no consent state conveyed by colour alone; Cancel always available (UX-DR3). Every new string is a translation key added to **both** `en.json` and `fr.json`. A missing `fr` key **turns CI red**: `tests/unit/architecture/locale-parity.test.ts` asserts whole-tree en/fr leaf-key parity and runs in the blocking unit job (`test:ci:unit` globs `tests/unit` — `package.json:158`; `.github/workflows/optimized-unified-ci-cd.yml:212`). `validate:i18n` is the earlier, structural net and is pre-commit only (`.lintstagedrc.cjs:48-52`, not in any workflow) — so a locally skipped hook does not buy you a green PR, it just moves the failure to CI.

11. **AC11 — `IntegrationDataAccess.tsx` is restored, not rewritten, is the component the dialog renders the manifest with, and gets its own test.** All three clauses, or the criterion fails — restoring 228 lines, unit-testing them, and then rendering the manifest inline in the dialog would produce a **third** copy of the accessed / not-accessed markup (`IntegrationDetailDialog.tsx:320-362` is the second) plus 228 lines of new dead code. `git show 0e8eb9ad5^:src/renderer/src/components/settings/privacy/IntegrationDataAccess.tsx` (228 lines). **Verified during story preparation:** restored verbatim at this baseline it passes `tsc --project tsconfig.renderer.json --noEmit` and `eslint --max-warnings=0` with zero errors, and it adds no entry to `check:components`' pre-existing violation list (AC12). It has **never had a test** in git history (`git log --all -- '**/IntegrationDataAccess*test*'` → empty), and as 228 uncovered lines under `src/` it would sink the diff-coverage gate on its own.

12. **AC12 — The dialog ships as its own file (NFR9) and the gate as its own hook.** Not grown into `IntegrationsPanel.tsx` (325 code lines), `IntegrationDetailDialog.tsx` (386 code lines), or — the file AC13 actually sends you to edit — **`GmailOnboarding.tsx`, already at 481/500 and reported as a warning today**, 19 lines from a violation. Keep the AC13 wiring there to a handful of lines.
    For a new small component the 500-line file cap is not the binding limit. The two that bite are `MAX_FUNCTION_LINES: 100` and `MAX_JSX_DEPTH: 6` (`scripts/check-component-sizes.cjs:12-17`) — a `Dialog > DialogContent > DialogHeader > section > ul > li > span` tree reaches depth 6 on its own, so lift the disclosure lists into `IntegrationDataAccess` (AC11) rather than nesting them inline.
    **`check:components` and `check:circular` are local checks, not CI gates.** Neither runs in any GitHub workflow — the `quality` job runs typecheck, lint, `check:repo-coverage` and `npm audit` only (`.github/workflows/optimized-unified-ci-cd.yml:153-183`). And `check:components` is **already failing on `dev`** with a long pre-existing violation list, so a green run is not achievable and is not the bar: run it locally and confirm your new files add nothing to that baseline.

13. **AC13 — The other four `gmail:startOAuth` call sites are enumerated and dispositioned, not sampled.** A gate on the Integrations card alone leaves four ungated activation paths, and once 62.3 makes the token gate strict each becomes a connected-but-blocked Gmail:
    - `src/renderer/src/pages/onboarding/GmailOnboarding.tsx:105` — **must adopt the gate in this story.** It is a first-run activation; leaving it out means every new user is bricked by 62.3. Mind the file's size headroom (AC12) and note it has no confirmation obligation (AC8).
    - `src/renderer/src/components/ContactIntelligence/hooks/useGmailStatus.ts:60` and `src/renderer/src/components/AIAssistant/GmailSyncPanel.tsx:146` — adopt the gate, or file one issue naming both and link it here.
    - `useIntegrationStatus.ts:306` (`handleGmailReauth`) — **exempt with rationale recorded**: it re-authenticates an already-consented integration, so FR5 bypasses the dialog anyway. Because it is exempt it still reaches the shared `gmail:oauth:completed` handler, which is why AC8 requires correlation.

14. **AC14 — `src/renderer/src/utils/consentGate.ts` is deleted in this PR (NFR4).** Decided here so the dev has no judgement call to make (Fact 4). The file has **zero importers** in `src/` or `tests/` (verified by grep), its `enableConsentFromContext` (`:67-80`) is a live second `granted: true` writer, and its `INTEGRATION_LABELS` (`:83-87`) is hardcoded English in breach of NFR6. Its `checkConsent` / `requireConsent` read helpers are exactly what `useConsentGatedConnect` now owns, with copy routed through `useTranslation` — so adopting it would mean rewriting most of it anyway. Delete the file (87 lines); typecheck and lint must stay clean, which they will because nothing imports it. Without this deletion the single-writer property Task 6.6 asserts is not true of the tree, and 62.5 inherits the trap.

## Tasks / Subtasks

- [ ] **Task 1 — The shared consent gate** (AC: 1, 5, 6, 13, 14)
  - [ ] 1.1 Lift `serviceIdToIntegrationType` (`IntegrationDetailDialog.tsx:61-65`) into a shared module and re-import it there; do not duplicate.
  - [ ] 1.2 Extract a `useConsentGatedConnect` hook: reads consent **fresh via `privacyClient.hasConsent`** on click (AC1), opens the dialog on anything but `true`, invokes the caller's connect action on granted, and sets the pending-grant marker AC8 correlates on.
  - [ ] 1.3 Wire it at `IntegrationsPanel.handleConnect` (`:81`), gmail + macContacts only (placement decided in AC1).
  - [ ] 1.4 Wire `GmailOnboarding.tsx:105` through the same hook (AC13) — a few lines only, the file is at 481/500 (AC12).
  - [ ] 1.5 Grant failure path: catch, keep the dialog open with a consent-specific message, never invoke connect, never let the throw reach `handleConnect`'s banner (AC6).
  - [ ] 1.6 Delete `src/renderer/src/utils/consentGate.ts` (AC14). Re-run typecheck and lint after deleting; there are no importers to fix.

- [ ] **Task 2 — The dialog** (AC: 2, 3, 4, 10, 12)
  - [ ] 2.1 New component under `src/renderer/src/components/settings/privacy/` — **not** `settings/panels/`: `pages/onboarding/GmailOnboarding.tsx` imports it (AC13), and `settings/privacy/` is where every other privacy component lives, including the `IntegrationDataAccess.tsx` it renders (Task 4). Copy structure from `LinkedInCaptureConsentRow.tsx:182-225` (Dialog → DialogHeader/Title/Description → disclosure list → DialogFooter with cancel + confirm and a busy spinner).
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
  - [ ] 5.1 Gmail: extend the existing `gmail:oauth:completed` subscription (`useIntegrationStatus.ts:437-461`) — do not add a second one — and **guard the new confirmation on the pending-grant marker from Task 1.2**. Unguarded it also fires for `handleGmailReauth` (`:306`) and for grandfathered reconnects, claiming a consent write that never happened (AC8).
  - [ ] 5.2 macContacts: fire off the awaited `macContacts:requestPermission` result, same marker guard.
  - [ ] 5.3 Clear the marker when the confirmation fires and on unmount (AC9 depends on it not surviving an abandoned flow).
  - [ ] 5.4 Copy states that consent was recorded and where to inspect it (AC4's path wording).

- [ ] **Task 6 — Tests** (AC: 1-14)
  - [ ] 6.1 `tests/unit/components/settings/privacy/<Dialog>.test.tsx` — happy-dom, mirroring the source path from Task 2.1. Structural template: `tests/unit/components/settings/panels/LinkedInCaptureConsentRow.test.tsx` (UI barrel pass-through mock `:26-44`, i18n `(key) => key` mock `:47-53`, `fireEvent` throughout, per-file `import '@testing-library/jest-dom'` `:14`).
  - [ ] 6.2 Gate tests: granted → no dialog and connect runs; absent → dialog; `granted: false` → dialog; decline → no grant, no connect, decline audit call; grant failure → connect not invoked.
  - [ ] 6.3 AC9: assert **no** confirmation when the OAuth event never fires, and that a second Connect skips the dialog.
  - [ ] 6.4 AC8 correlation: emit `gmail:oauth:completed` with **no** preceding gated grant (the reauth / grandfathered case) and assert no consent confirmation is shown — the existing connection toast is unaffected.
  - [ ] 6.5 Mock `useConsent` and `useIntegrationManifest` per file — the pattern is at `tests/unit/components/settings/panels/IntegrationDetailDialog.test.tsx:57-69`.
  - [ ] 6.6 NFR4 guard: assert the dialog is the only renderer writer of a grant (the property 62.5's AC restates; establish it here). This is only assertable **after** Task 1.6 deletes `consentGate.ts` (AC14) — a static sweep for `privacyClient.grantConsent` / `useConsent().grantConsent` callers under `src/renderer/` must return exactly the gate.
  - [ ] 6.7 Backend unit test for the decline writer: no Consent entity created, one `consent_change` `AuditLog` row with `action: 'decline'`. Assert on the persisted row, **not** via `getConsentHistory` (Fact 3).

## Dev Notes

### Existing infrastructure to REUSE (do not reinvent)

| Need                                      | Reuse                                                                        | Source                                                                              |
| ----------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Consent **write** from the renderer       | `useConsent().grantConsent(type, scopes?)`                                   | `src/renderer/src/hooks/useConsent.ts:90-110`                                       |
| Consent **read at click time**            | `privacyClient.hasConsent({ integrationType })` — not the mount-time cache   | `src/renderer/src/ipc/operations/miscOperations.ts:147-151`                         |
| Manifest read                             | `useIntegrationManifest(integrationType)` → `{ manifest, isLoading, error }` | `src/renderer/src/hooks/privacy/useIntegrationManifest.ts:76-78`                    |
| Manifest rendering with expand/collapse   | restored `IntegrationDataAccess` (Collapsible + Skeleton + Alert)            | `git show 0e8eb9ad5^:…/settings/privacy/IntegrationDataAccess.tsx`                  |
| Consent-dialog markup and a11y shape      | `LinkedInCaptureConsentRow`'s dialog block                                   | `src/renderer/src/components/settings/panels/LinkedInCaptureConsentRow.tsx:182-225` |
| serviceId → integration_type mapping      | `serviceIdToIntegrationType` (module-private today — export it)              | `src/renderer/src/components/settings/panels/IntegrationDetailDialog.tsx:61-65`     |
| Gmail completion signal                   | existing `gmail:oauth:completed` subscription (guard it — AC8)               | `src/renderer/src/hooks/app/useIntegrationStatus.ts:437-461`                        |
| Audit entry writer (private, needs a lid) | `createAuditEntry(integrationType, action, scopes)`                          | `src/services/kg/privacy/ConsentService.ts:443-447`                                 |
| Typed IPC client (Proxy-derived channel)  | `privacyClient` — adding a `PrivacyOperations` method is enough              | `src/renderer/src/ipc/clients.ts:671-674`                                           |
| Manifest copy, en + fr, already parity    | `settings.manifest.*` — 53 keys, both locales                                | `src/renderer/src/i18n/locales/en.json:1597-1649`                                   |

> ⚠️ **`src/renderer/src/utils/consentGate.ts` is dead code, not infrastructure — and this story deletes it.** See Fact 4 and AC14.

### Architecture decisions and known discrepancies

- **`architecture.md:247` prescribes tsyringe. Do not use it.** Not in `package.json`, zero imports in `src`. Construct plainly; pass dependencies as arguments.
- **The epic's "No new `kg:*` IPC channel is required" is wrong for FR20.** See Fact 2. Two tests go red by design.
- **The IPC integration-type enum has 3 members** — `z.enum(['gmail','mac_contacts','linkedin'])` (`featureSchemas.ts:80`) — while `ConsentService`'s `IntegrationType` has 6 (`ConsentService.ts:22-28`). Fine for this story (gmail + mac_contacts); do not assume it is complete.
- **`PrivacyOperations` has no `getConsent` and no `getConsentHistory`** (`miscOperations.ts:145-203`) despite both channels being registered. `hasConsent` (`:147-151`) is the only fresh read available and is enough for AC1's boolean branch; adding the missing methods is out of scope.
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
- **Blocking CI gates** for this PR: `test:ci:unit` (`.github/workflows/optimized-unified-ci-cd.yml:212`), typecheck, lint `--max-warnings=0`, `check:repo-coverage` and `npm audit` (the `quality` job, `:153-183`), and diff coverage ≥80% on changed `src/**` lines (`scripts/diff-coverage.cjs:43`, enforced at `:297-303`). The coverage fast path uses `vitest related`, so the new test must import the new component **directly**.
- **Local-only checks** — `check:components` and `check:circular` appear in no workflow, and `check:components` is already red on `dev` (AC12). Useful signal, not a pass/fail bar.
- `validate:i18n` is pre-commit only (`.lintstagedrc.cjs:48-52`), but fr parity itself **is** enforced in CI by `tests/unit/architecture/locale-parity.test.ts` (AC10).

### Project Structure Notes

**CREATE** — the consent dialog at `src/renderer/src/components/settings/privacy/<Dialog>.tsx` and the `useConsentGatedConnect` hook (`src/renderer/src/hooks/privacy/`); `tests/unit/components/settings/privacy/<Dialog>.test.tsx`; `tests/unit/components/settings/privacy/IntegrationDataAccess.test.tsx`

**RESTORE** — `src/renderer/src/components/settings/privacy/IntegrationDataAccess.tsx` from `0e8eb9ad5^`

**DELETE** — `src/renderer/src/utils/consentGate.ts` (AC14)

**UPDATE** — `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx` (gate) and `src/renderer/src/hooks/app/useIntegrationStatus.ts` (guarded confirmation); `src/renderer/src/components/settings/panels/IntegrationDetailDialog.tsx` (export the mapping only); `src/renderer/src/pages/onboarding/GmailOnboarding.tsx`; `src/services/kg/privacy/ConsentService.ts`; `src/electron/validation/featureSchemas.ts`; `src/electron/handlers/migrated/privacyHandlers.ts`; `src/renderer/src/ipc/operations/miscOperations.ts`; `src/renderer/src/i18n/locales/en.json` + `fr.json`; `tests/unit/handlers/privacyHandlers.test.ts`; `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md#Story-62.2] — FR1–FR5, FR20, FR24, FR37, FR38; UX-DR1–UX-DR4
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md:2096-2127] — `ConsentDialog` anatomy ("PersonalFlow will:" / "You can:") and props
- [Source: _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md:2667-2684] — Consent Dialogs pattern + the five-step Integration Consent Flow
- [Source: _bmad-output/implementation-artifacts/62-1-grandfather-existing-integrations-without-claiming-a-click.md#Dev-Agent-Record] — the `getConsentHistory` verification trap, confirmed live
- [Source: src/renderer/CLAUDE.md] — a11y checklist, component size gate
- [Source: tests/CLAUDE.md] — vitest projects, CI split, gates (two stale claims corrected above)

## Open Questions for Architect

Two of the three are now **decided in the AC text** — a dev agent has no architect to ask, so they are not left open:

- ~~Gate placement (UI layer vs status hook)~~ → **decided in AC1**: call sites via a shared hook, because the other four activation paths never go through `connectIntegration`.
- ~~Adopt or delete `consentGate.ts`~~ → **decided in AC14**: delete.

1. **Should `event_type` and `integration` be allowlisted now?** `getConsentHistory` and `AuditLogService.getAuditLog` (`src/services/kg/privacy/AuditLogService.ts:363-368`) both filter on them and both currently return every audit row. FR38 promises the user an audit log they can inspect; today that view cannot filter. Out of scope as written — but this story is the one that makes the promise.

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List

## Change Log

- 2026-08-18 — Story 62.2 created on `docs/story-62-2` (baseline `8a17cc7b`). Four preparation findings reshaped the ACs: Gmail's connect never resolves in the renderer (FR38 must key off `gmail:oauth:completed`), no `decline` audit writer exists and adding one needs a new IPC channel (contradicting the epic), `getConsentHistory` is fail-open and unusable as an assertion, and `consentGate.ts` is a dead parallel writer. `IntegrationDataAccess.tsx` restored from `0e8eb9ad5^` and verified to typecheck and lint clean at this baseline.
- 2026-08-18 — Validation pass applied (13 → 14 ACs). Five defects found by independent review, all re-verified against the tree before editing. **AC10's rationale was factually wrong**: `validate:i18n` is indeed pre-commit only, but `tests/unit/architecture/locale-parity.test.ts` asserts whole-tree en/fr parity inside the blocking `test:ci:unit` job, so a missing `fr` key fails CI rather than shipping green. **AC8 would have made the confirmation lie**: `gmail:oauth:completed` fires for every Gmail OAuth completion including the AC13-exempt `handleGmailReauth` and grandfathered reconnects, so AC8 now requires a pending-grant marker correlating the confirmation to _this_ flow's write, and scopes the confirmation to the Integrations card (`GmailOnboarding` polls `gmail:getStatus`, it has no such subscription). **AC11 permitted new dead code** — it now requires the restored component to be what the dialog renders the manifest with, not a third copy of the accessed/not-accessed markup. **Task 6.5 was unimplementable** while Open Question 2 left `consentGate.ts` undecided: new **AC14** deletes it. **AC12 cited the wrong limits** — `MAX_FUNCTION_LINES: 100` / `MAX_JSX_DEPTH: 6` bind a small new component, not the 500-line cap — and called `check:components` / `check:circular` blocking CI gates when neither runs in any workflow and `check:components` is already red on `dev`; it also now warns about `GmailOnboarding.tsx` at 481/500, the file AC13 sends the dev to edit. Also: AC6 distinguishes the panel banner (`onShowMessage`) from `connectIntegration`'s toast; AC1 resolves Open Question 1 (gate at the call sites) and requires a fresh `privacyClient.hasConsent` read at click time instead of the mount-time cache; the dialog moves out of `settings/panels/` into `settings/privacy/`.
