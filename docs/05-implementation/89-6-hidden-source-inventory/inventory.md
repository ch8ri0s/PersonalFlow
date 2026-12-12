# Hidden-source entry-point inventory (Story 89.6, FR-L9)

> Source: Story 89.6 in `_bmad-output/planning-artifacts/epics/epic-89-only-supported-sources.md`, starting from PRD addendum §A (`_bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-11-25/addendum.md`). Checked 2026-12-10 against `origin/dev` @ `341d1c13c` plus the Story 89.6 changes (rows closed by 89.6).
> Kept honest by `tests/unit/architecture/hiddenSourceInventory.test.ts`: every code path cited in the tables exists, the three reused screens are named, every row has a status and an upgrade cell, and the reused screens' strings (en, fr) name no hidden source.

FR-L9 is a release gate: no visible screen, command or background job calls a hidden capability, and the user never sees an error, an endless spinner or an offer that leads to a hidden feature. The hidden sources are `HIDDEN_SOURCES` in `src/shared/hiddenSources.ts` (Gmail, the LinkedIn extension, calendar, Outlook). The gate is walked twice:

- **Fresh install** — automated by `tests/e2e/workflows/hidden-source-fresh-install.spec.ts` (Settings every tab, Suggestions every status and menu, activity center, command palette, a contact page, the graph). It runs on every PR that runs E2E. Rows marked "walk" are on a surface it visits; rows marked "unit" are pinned by the named unit test only.
- **Upgraded install** (an install that had each hidden source connected) — Story 94.6, Epic 94. It reuses `tests/e2e/helpers/hiddenSourceWalk.ts` on an upgraded profile and flips every upgrade cell below from "pending" to "checked".

## Status values

- **closed** — the entry point is gone, not mounted, redirected or skipped while its source is hidden; the code stays in the tree (AD-31: unreachable, not removed).
- **dead** — already unmounted before Epic 89; nothing reaches it.
- **kept** — a supported surface that stays (for example Apple Contacts, CSV import).
- **open** — still visible; the DW entry says who closes it.

## Renderer entry points

| Entry point | Code path | Status | Closed by | Pinned by | Fresh install | Upgrade |
| --- | --- | --- | --- | --- | --- | --- |
| Onboarding Gmail and LinkedIn cards | `src/renderer/src/pages/onboarding/step1/waysIn.ts` | closed | 93.3 | `src/renderer/src/pages/onboarding/step1/__tests__/waysIn.test.ts` | unit | pending — Epic 94 (Story 94.6) |
| `/onboarding/gmail`, `/onboarding/linkedin` routes | `src/renderer/src/layout/onboardingRoutes.tsx` | closed (redirect to `/welcome`) | 93.3, 89.2 | `tests/unit/pages/OnboardingRouting.test.tsx` | unit | pending — Epic 94 (Story 94.6) |
| Settings → Integrations: Gmail, LinkedIn, calendar, Outlook cards and dialogs | `src/renderer/src/pages/settings/integrationServices.ts` | closed | 89.2 | `tests/unit/hooks/useSettingsLogic.test.ts`, `tests/unit/components/settings/IntegrationsPanel.test.tsx` | walk | pending — Epic 94 (Story 94.6) |
| Settings → Integrations: status reads of hidden channels | `src/renderer/src/hooks/app/useIntegrationStatus.ts` | closed | 89.2 | `tests/unit/hooks/useIntegrationStatus.test.ts` | walk | pending — Epic 94 (Story 94.6) |
| Settings → Integrations: LinkedIn DMA card | `src/renderer/src/components/settings/panels/LinkedInDmaCard.tsx` | closed | 89.2 | `tests/unit/components/settings/IntegrationsPanel.test.tsx` | walk | pending — Epic 94 (Story 94.6) |
| Settings → Diagnostics: LinkedIn capture snapshot, Outlook connector row | `src/renderer/src/components/settings/panels/DiagnosticsPanel.tsx`, `src/renderer/src/components/settings/panels/diagnostics/ConnectorSyncHealthList.tsx` | closed | 89.2 | `tests/unit/components/settings/panels/DiagnosticsPanel.test.tsx` | walk | pending — Epic 94 (Story 94.6) |
| Settings search items (`gmail`, `linkedin`, `capture-health`) | `src/renderer/src/pages/settings/useSettingsLogic.ts` | closed | 89.2 | `tests/unit/hooks/useSettingsLogic.test.ts` | unit | pending — Epic 94 (Story 94.6) |
| Settings → Profile: email note named calendar data | `src/renderer/src/i18n/locales/en.json`, `src/renderer/src/i18n/locales/fr.json` (`settings.profile.emailNote`) | closed (copy) | 89.6 | the fresh-install walk | walk | pending — Epic 94 (Story 94.6) |
| App-level Gmail / Outlook OAuth listeners, Outlook sync progress | `src/renderer/src/App.tsx` | closed (not mounted) | 89.2 | `tests/unit/renderer/App.oauthCompletionBridges.test.tsx` | unit | pending — Epic 94 (Story 94.6) |
| `/oauth/callback` route (`OAuthCallback`) | `src/renderer/src/layout/AppRoutes.tsx`, `src/renderer/src/pages/OAuthCallback.tsx` | closed (redirect to `/`) | 89.2 | `src/renderer/src/layout/__tests__/AppRoutes.classicRouter.test.tsx` | unit | pending — Epic 94 (Story 94.6) |
| Activity center: `gmail_scan` / `data_source_scan` rows and their retry | `src/renderer/src/hooks/activity/useActivityCenter.ts`, `src/renderer/src/components/activity/activityConstants.ts` | closed | 89.2 | `tests/unit/hooks/activity/useActivityCenter.test.ts`, `tests/unit/components/activity/ActivityCard.test.tsx` | walk (empty on a fresh install) | pending — Epic 94 (Story 94.6) |
| Suggestions view: mailbox scan when empty and on refresh, tag scan, connect offers | `src/renderer/src/components/suggestions/useSuggestionsInbox.ts` | closed | 89.3 | `tests/unit/components/suggestions/SuggestionsInbox.hiddenSources.test.tsx` | walk | pending — Epic 94 (Story 94.6) |
| Contact page: LinkedIn Enrich action and column | `src/renderer/src/components/ContactDetail/ContactDetailLoadedView.tsx` | closed | 89.2 | `tests/unit/pages/ContactDetail.test.tsx`, `tests/e2e/contacts/contact-linkedin-column.spec.ts` | walk | pending — Epic 94 (Story 94.6) |
| Contact page: "No LinkedIn profile on file" gap (and the What to Fix list and badge) | `src/services/kg/intelligence/hiddenGaps.ts` | closed | 89.6 (DW-1081) | `tests/unit/services/kg/intelligence/gapReview.test.ts`, `tests/unit/services/kg/intelligence/InsightsService.gapRollup.test.ts`, `tests/unit/services/kg/agentSurface/AgentReadService.test.ts` | walk | pending — Epic 94 (Story 94.6) |
| Contact form: LinkedIn search button | `src/renderer/src/components/contact/StreamlinedContactAdvanced.tsx` | closed | 89.2 | `tests/unit/components/contact/StreamlinedContactAdvanced.hiddenSources.test.tsx` | unit | pending — Epic 94 (Story 94.6) |
| Contact form: LinkedIn URL field | `src/renderer/src/components/contact/StreamlinedContactAdvanced.tsx` | kept (FR-L10: contact data, not the extension; matcher exemption DW-1080) | — | `tests/unit/mcp/hiddenSourceText.test.ts` | walk | pending — Epic 94 (Story 94.6) |
| Command palette | `src/renderer/src/components/CommandPalette/useCommandPaletteLogic.ts` | kept (never had a hidden-source command) | — | the fresh-install walk | walk | pending — Epic 94 (Story 94.6) |
| Graph: company-mode empty state "import them from LinkedIn" / "Import from LinkedIn" | `src/renderer/src/components/RelationshipGraph/GraphModeEmptyState.tsx` | closed | 90.8 (#1193, DW-1180) | the fresh-install walk | walk | pending — Epic 94 (Story 94.6) |
| Unmounted AI assistant panel, Gmail sync panel | `src/renderer/src/components/AIAssistant/AIAssistantPanel.tsx`, `src/renderer/src/components/AIAssistant/GmailSyncPanel.tsx` | dead | before Epic 89 | — | — | pending — Epic 94 (Story 94.6) |
| Apple Contacts card and consent | `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx` | kept (darwin only) | — | `tests/unit/components/settings/IntegrationsPanel.test.tsx` | walk (darwin) | pending — Epic 94 (Story 94.6) |
| CSV import | `src/renderer/src/pages/ImportContacts.tsx` | kept | — | — | — | pending — Epic 94 (Story 94.6) |

## Main-process and assistant entry points

| Entry point | Code path | Status | Closed by | Pinned by | Fresh install | Upgrade |
| --- | --- | --- | --- | --- | --- | --- |
| Hidden plugins' `onLoad` (schedulers, OAuth routes, startup backfill) and channels | `src/electron/initialization/integration-services.ts`, `src/plugins/core/PluginRegistry.ts` | closed | 89.1 | `tests/unit/architecture/hidden-sources-boot.test.ts`, `tests/unit/electron/initialization/integration-services.registration.test.ts` | unit | pending — Epic 94 (Story 94.6) |
| Core handler groups (LinkedIn tab, email/calendar tag workflow) | `src/electron/handlers/registerHandlerGroups.ts` | closed | 89.1, 89.3 | `tests/unit/handlers/registerHandlers.test.ts` | unit | pending — Epic 94 (Story 94.6) |
| External connectors (`loadExternalConnectors`) | `src/electron/connectorInit.ts` | closed | 89.1 | `tests/unit/electron/connectorInit.hiddenSources.test.ts` | unit | pending — Epic 94 (Story 94.6) |
| OAuth loopback callback server | `src/electron/oauthCallbackServer.ts` | closed | 89.1 | `tests/unit/electron/oauthCallbackServer.hiddenSources.test.ts` | unit | pending — Epic 94 (Story 94.6) |
| Consent backfill marking a hidden source connected | `src/electron/initialization/consent-backfill.ts` | closed | 89.1 | `tests/unit/electron/initialization/consent-backfill.test.ts` | unit | pending — Epic 94 (Story 94.6) |
| Deep Gmail pre-scan before a duplicate scan | `src/services/kg/workflows/DuplicateScanDeepGmail.ts` | closed | 89.1 | `tests/unit/services/kg/workflows/DuplicateScanDeepGmail.test.ts` | unit | pending — Epic 94 (Story 94.6) |
| Assistant catalog, Skill, prompts, App Intents text | `src/mcp/catalog/entries.ts`, `src/macos/app-intents/Sources` | closed | 89.4 | `tests/unit/mcp/hiddenSourceText.test.ts` | unit | pending — Epic 94 (Story 94.6) |
| "Last contacted" fed by hidden-source interactions | `src/database/migrations/20261210000000-last-interaction-recorded-sources-only.ts`, `src/repositories/helpers/recordedSources.ts` | closed | 89.5 | `tests/unit/database/migrations/20261210000000-last-interaction-recorded-sources-only.test.ts`, `tests/unit/repositories/helpers/recordedSources.test.ts` | unit | pending — Epic 94 (Story 94.6) |
| Credentials and consent of already-connected hidden sources | — (AD-32 upgrade runner) | open | Epic 94 | — | — (nothing connected on a fresh install) | pending — Epic 94 (Story 94.6) |

## Reused screens

The new onboarding reuses two existing screens; the third listed, `ManualOnboarding`, was removed by Story 93.6 (addendum §A, UX review F22). Each is walked at release.

| Screen | Code path | Status | How it is walked |
| --- | --- | --- | --- |
| `OnboardingComplete` | `src/renderer/src/pages/onboarding/OnboardingComplete.tsx` | closed: rewritten (Epic 93); no longer imports `LinkedInIcon` or shows LinkedIn capture stats | its strings (`onboarding.summary.*`) are checked by the inventory unit test; no e2e spec reaches it yet (step 3 of the new onboarding, Epic 93), so it is walked by hand at release |
| `ManualOnboarding` | removed by Story 93.6 (#1213); "Create a contact" is now the in-step form at `src/renderer/src/pages/onboarding/step1/ContactForm.tsx` | dead (the page, its `onboarding.manual.*` keys and its e2e spec are deleted; `/onboarding/manual` redirects to step 1) | the step-1 form's strings (`onboarding.contacts.createContact.*`) are checked by the inventory unit test; `tests/e2e/workflows/onboarding-manual-create-contact.spec.ts` walks the form |
| `AppleContactsWelcomeModal` | `src/renderer/src/components/settings/panels/AppleContactsWelcomeModal.tsx` | kept (darwin only, opened from `IntegrationsPanel.tsx` after Apple Contacts consent) | its strings (`settings.integrations.macContacts.*`) are checked by the inventory unit test; the modal itself needs a granted macOS Contacts permission, so it is walked by hand on macOS at release |

## Refreshing at release

1. Re-run the locale sweep: every en/fr string that the hidden-source matcher (`tests/helpers/hiddenSourceText.ts`) flags must belong to a row above whose surface is closed or dead.
2. Run `npx playwright test tests/e2e/workflows/hidden-source-fresh-install.spec.ts` on a macOS build.
3. Walk the `AppleContactsWelcomeModal` by hand on macOS.
4. After Story 94.6 passes, set every upgrade cell to "checked — Story 94.6".
