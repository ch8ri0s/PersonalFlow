---
title: 'Story 89.2 — No screen offers a hidden source'
type: 'feature'
created: '2026-12-09'
status: 'done'
baseline_commit: '30381cf35caf08897eacf04778378ea75a527e12'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/epics/epic-89-only-supported-sources.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-89-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-89-1-the-hidden-sources-never-start.md'
final_revision: '4110cdc27a3740514872a54b594af671e63753ed'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Since 89.1 the hidden sources (Gmail, the LinkedIn extension, calendar, Outlook) no longer start or register channels, but the renderer still offers them: Settings → Integrations cards and dialogs, the LinkedIn DMA card, Settings → Diagnostics rows, app-level OAuth listeners, the `/oauth/callback` route, old `gmail_scan` activity rows, and the contact page's LinkedIn "Enrich" column. Each leads to a dead offer or an error (FR-L7, FR-L9, UX-DR69).

**Approach:** The renderer reads `HIDDEN_SOURCES` through a new typed IPC channel `kg:settings:getHiddenSources` (Zod schema, operations type, contract snapshot in one change) behind one hook `useHiddenSources`, seeded from the shared constant so nothing hidden flashes before the answer and an IPC failure fails closed. Every listed surface reads that hook and is not rendered or mounted; the code stays in the tree.

## Boundaries & Constraints

**Always:** one list (AD-31) — no screen keeps its own; Apple Contacts card stays (darwin only); the contact's LinkedIn URL field stays editable (FR-L10); a hidden route stays registered and redirects (an unregistered path falls into the shell's `*`); hooks are never called conditionally (listener components instead); each gate tested in both branches (list active and list inactive); i18n en+fr for any new string, none naming a hidden source; stable React keys; `DialogDescription` on dialogs.

**Never:** delete hidden code; touch the Suggestions view or its scan / `ScanConsentBanner` (89.3); change assistant / catalog / gap-analysis text, including the `missing_linkedin` profile gap (89.4); revoke consent or credentials (Epic 94); rewrite the onboarding imports of `isHiddenSource` made by 93.x.

## I/O & Edge-Case Matrix

| Scenario                          | Input / State                                      | Expected Output / Behavior                                                                                                      | Error Handling  |
| --------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Settings → Integrations, darwin   | list active                                        | only Apple Contacts card + assistant section; no LinkedIn DMA card; no status call to a hidden channel                          | N/A             |
| Settings → Integrations, other OS | list active                                        | no source card at all; panel still renders                                                                                      | N/A             |
| Diagnostics                       | list active                                        | no LinkedIn capture snapshot; connector list shows Apple Contacts only; no `outlook:*` call                                     | N/A             |
| App start                         | list active                                        | Gmail / Outlook OAuth-completed and Outlook sync-progress listeners not mounted                                                 | N/A             |
| `/oauth/callback`                 | list active (gmail + calendar hidden)              | redirects to `/`; `OAuthCallback` never mounts                                                                                  | N/A             |
| Activity center                   | stored `gmail_scan` / `data_source_scan` rows      | not listed, not counted, no retry                                                                                               | N/A             |
| Contact page                      | list active; LinkedIn column remembered in session | no Enrich action; column never mounts                                                                                           | N/A             |
| Contact form advanced             | list active                                        | LinkedIn URL field editable; no LinkedIn search button                                                                          | N/A             |
| Welcome / legacy routes           | list active                                        | no Gmail or LinkedIn way in; `/onboarding/gmail`, `/onboarding/linkedin` → `/welcome` (already shipped by 93.3; pinned by test) | N/A             |
| IPC answer                        | channel fails or returns a non-array               | hook keeps the shared constant (fail closed)                                                                                    | logged at debug |
| List inactive (tests)             | list mocked empty                                  | today's behaviour on every surface                                                                                              | N/A             |

</frozen-after-approval>

## Code Map

- `src/shared/hiddenSources.ts` -- `HIDDEN_SOURCES`, `isHiddenSource`, `areAllHidden`; reuse, do not duplicate. `tests/helpers/hiddenSourcesMock.ts` switches it per test.
- Channel template (`git show 01a6ddcd0`, `kg:settings:listAssistants`): `src/electron/validation/settingsSchemas.ts` + `schemas.ts`, `src/electron/handlers/migrated/settingsHandlers.ts`, `src/renderer/src/ipc/operations/settingsOperations.ts`, `tests/**/ipc-contract-integrity.test.ts.snap`, channel lists in `tests/unit/handlers/settingsHandlers{,.database,.export}.test.ts`. `kg:settings:` prefix already allowlisted. Name must not contain a hidden substring (89.1 boot test).
- `src/renderer/src/pages/settings/integrationServices.ts` -- card list; filter by visibility. Called from `useSettingsLogic.ts:294`.
- `src/renderer/src/hooks/app/useIntegrationStatus.ts` (486 lines, near size gate) `loadAllStatuses` -- skip hidden loaders; extract a helper rather than grow the file. Check `useOutlookIntegrationStatus.ts`.
- `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx` -- `<LinkedInDmaCard />` unconditional (DMA lives in the linkedin plugin).
- `src/renderer/src/components/settings/panels/DiagnosticsPanel.tsx` (`CaptureSnapshot`, `useCaptureDiagnostics` = linkedin) and `diagnostics/ConnectorSyncHealthList.tsx` (`KNOWN_CONNECTORS`, `outlookClient`).
- `src/renderer/src/App.tsx` -- `useGmailOAuthCompleted`, `useOutlookOAuthCompleted`, `useOutlookSyncProgress`.
- `src/renderer/src/layout/AppRoutes.tsx:104` -- `/oauth/callback` (Google OAuth: gmail, calendar); pattern for a redirecting route in `layout/onboardingRoutes.tsx`.
- `src/renderer/src/hooks/activity/useActivityCenter.ts:456` `visibleActivities` -- filter there; `components/activity/useGmailConsentRetry.ts` lists the Gmail-sourced workflow types (`data_source_scan` is only produced by the Gmail plugin's scan orchestrator).
- `src/renderer/src/components/ContactDetail/ContactDetailLoadedView.tsx` -- `enrich` (optional in `contactDetailHeaderActions.tsx`) and `column.isMounted` render; `useLinkedInColumn` reopens from session memory.
- `src/renderer/src/components/contact/StreamlinedContactAdvanced.tsx` -- LinkedIn search button (`linkedinClient.searchWithManualSelection`).
- Welcome already satisfied: `pages/onboarding/step1/waysIn.ts`, `layout/onboardingRoutes.tsx`; tests `waysIn.test.ts`, `OnboardingFrame.test.tsx`.

## Tasks & Acceptance

**Execution:**

- [x] Main channel: schema, handler returning `[...HIDDEN_SOURCES]`, operations type, snapshot, handler channel-list tests + a handler test.
- [x] `src/renderer/src/hooks/app/useHiddenSources.ts` (new) -- module store seeded from the constant, one IPC read per session, validates array of strings, `isHidden(source)`; test reset hook.
- [x] Gate each surface in the Code Map; listener components for the App hooks; redirect for `/oauth/callback` via `areAllHidden(['gmail','calendar'])`-equivalent through the hook.
- [x] Update existing renderer tests that pin hidden cards/listeners to run with the list inactive; add list-active tests per surface.
- [x] `deferred-work.md` -- annotate the 89.1 bullet: all but the Suggestions tag scan resolved here.

**Acceptance Criteria:**

- Given the renderer reads `HIDDEN_SOURCES` through the new typed IPC channel, when Settings → Integrations renders, then the Gmail, LinkedIn, calendar and Outlook cards and their dialogs are not shown, and Apple Contacts stays (darwin only).
- Given `App.tsx`, `useGmailOAuthCompleted`, the `OAuthCallback` route, the `gmail_scan` activity type and the contact page's LinkedIn column, when the app runs, then none of them mounts or is reachable.
- Given today's welcome screen, when it renders, then the Gmail and LinkedIn cards are gone and `/onboarding/gmail`, `/onboarding/linkedin` redirect to `/welcome`.
- Given any hidden code path, when this story lands, then it stays in the tree, unreachable, and no new string names a hidden source.

## Implementation Notes

- Hook API: `useHiddenSources()` → `{ hiddenSources, isHidden, areAllHidden }` over a `useSyncExternalStore` module store; a confirming answer keeps the same snapshot so consumers keyed on it do not re-run. Tests switch it with `setHiddenSourcesForTests` / `resetHiddenSourcesForTests` (existing suites pin today's behaviour with `[]`).
- Card → source mapping lives in `hooks/app/integrationServiceSources.ts` (`macContacts` → `apple-contacts`), shared by the card list and the status loaders.
- Settings search items `gmail` / `linkedin` are filtered too (they pointed at the hidden cards).
- `useCaptureDiagnostics({ enabled })` instead of a listener component: the panel header reads its state, and a disabled hook makes no read.
- Contact page: `ContactDetailLoadedView` renders `ContactDetailWithLinkedInColumn` (the only caller of `useLinkedInColumn`) only while LinkedIn is visible, so session memory never reopens the column or flips `enhancementSidebarOpen`.
- `useActivityCenter` and `useIntegrationStatus` gained module-level helper hooks to stay under their function-size baselines (baselines tightened 243→240, 261→254).
- Review patches: Settings search items map to a source (`capture-health` → linkedin); `/oauth/callback` redirects whenever Gmail is hidden (the page completes only a Gmail connect); a consent-stopped Gmail-sourced activity row shows the Gmail consent row only while Gmail is visible; the "Connected services" card is not rendered when it would be empty (off macOS).
- E2E: positive Gmail / LinkedIn / calendar specs skip on `isHiddenSource(...)` (kept for un-hide); list-active e2e tests assert no hidden card, no DMA card and no Enrich button. Run locally on macOS: 9 passed, 11 skipped.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-12-09; blind hunter, edge-case hunter, verification gap).

| #   | Finding                                                                                                      | Verdict | Route  | Evidence                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------ | ------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Settings search still offers `capture-health` (LinkedIn capture) while LinkedIn is hidden (all three layers) | medium  | patch  | Filter matched `item.id` only; item keyword `linkedin`, target section hidden. Search items now map to a source explicitly; test added.            |
| 2   | `/oauth/callback` mounts `OAuthCallback` when only Gmail is hidden                                           | low     | patch  | `OAuthCallback` calls only `gmailClient.completeOAuth`; gate is now `isHidden('gmail')`.                                                           |
| 3   | Diagnostics `last-reported` line not gated by `captureVisible`; disabled hook keeps old data                 | low     | patch  | Line gated on `captureVisible`; the list never changes in-session in a real build (same constant both sides), so the hook reset is not added.      |
| 4   | Consent-stopped `suggestion_pipeline` rows still show the Gmail consent row in the activity center           | medium  | patch  | `ActivityCard` routes every Gmail-sourced row to `GmailConsentActivityCard`; now only while Gmail is visible.                                      |
| 5   | Off macOS the "Connected services" card renders empty                                                        | low     | patch  | Card skipped when no service card and no DMA card; assistant section unchanged.                                                                    |
| 6   | `INTEGRATION_SERVICE_SOURCES` duplicates `integrationServiceMapping.ts`                                      | false   | reject | That table maps card ids to consent `integration_type` (`mac_contacts`); this one maps to plugin names (`apple-contacts`). Different vocabularies. |
| 7   | Unknown card id fails open                                                                                   | low     | reject | Every card id `createIntegrationServices` builds is in the map; no caller adds ids dynamically.                                                    |
| 8   | `SOURCE_ONLY_WORKFLOWS` duplicates `GMAIL_SOURCED_WORKFLOWS`                                                 | false   | reject | Different sets by design: `suggestion_pipeline` is Gmail-consent-gated but not Gmail-only, so it is not filtered out of the list.                  |
| 9   | Recent activity (limit 10) shrinks when old hidden rows fill it                                              | low     | reject | Only upgraded installs with recent Gmail rows; fix needs a main-side query change. Upgrade path is Epic 94.                                        |
| 10  | Retry of a hidden row by id via stale toast                                                                  | false   | reject | Hidden workflows never run (89.1), so no progress toast for them is emitted; the rows are not rendered, so no Retry control exists.                |
| 11  | Onboarding routes use the constant, `/oauth/callback` the hook                                               | false   | reject | Spec boundary keeps the 93.x imports; both read the same `HIDDEN_SOURCES`.                                                                         |
| 12  | Contact page remounts if the IPC answer differs from the seed                                                | low     | reject | Seed and answer are the same build-time constant; never differs in a real build.                                                                   |
| 13  | Negative "no column" checks may pass before an async reopen                                                  | false   | reject | `readInitialOpen` decides the open state synchronously at first render; the list-inactive unit test proves the remembered column mounts.           |
| 14  | No direct unit test for `integrationServiceSources.ts`, partial listener case, apple-contacts row            | low     | reject | Covered through `useIntegrationStatus`, `useSettingsLogic` and Diagnostics tests in both branches.                                                 |
| 15  | Skipped positive e2e suites drift with no job running them                                                   | low     | reject | Intended: they read the real list and run again on un-hide; the unit suites keep the hidden code covered with the list inactive.                   |
| 16  | `readStarted` stays true after a failed boot read                                                            | low     | reject | Handlers register before window creation; a failed read keeps the seed, which equals the answer.                                                   |

## Design Notes

The hook is seeded from the build-time constant and replaced by the IPC answer: the channel is the contract the renderer depends on (AC), the seed only prevents a flash and makes a failed read fail closed. Old `data_source_scan` rows are filtered with `gmail_scan` because only GmailPlugin produces them and their retry needs it.

## Verification

**Commands:**

- `npm run typecheck` -- no errors
- `npm run lint` -- no errors
- `npm run validate:ipc` -- pass
- `npx vitest run tests/unit/handlers tests/unit/architecture <touched renderer tests>` -- pass
