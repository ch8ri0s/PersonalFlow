# Epic 89 Context: Only the sources this release supports

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

The Contact-Focused Release ships with four sources hidden for every user, new and existing: Gmail, the LinkedIn extension, calendar (every provider) and Outlook / Microsoft 365. This epic switches them off in code from one build-time list. None of them starts, registers a channel, shows an entry point, appears in assistant text or produces an error. Everything they imported stays in the graph and stays editable. "Last contacted" is recomputed so it reflects only interactions the user or an assistant recorded. The hidden code stays in the tree, unreachable, so the product can bring these sources back later. A maintained entry-point inventory and a fresh-install check keep the "nothing hidden leaks" release gate walkable.

## Stories

- Story 89.1: The hidden sources never start
- Story 89.2: No screen offers a hidden source
- Story 89.3: The Suggestions view no longer scans a mailbox
- Story 89.4: Assistants are never pointed to a hidden source
- Story 89.5: "Last contacted" counts only what I or an assistant recorded
- Story 89.6: Hidden-source entry-point inventory and fresh-install check

## Requirements & Constraints

- **Hidden for everyone, no switch.** There is no entry point in onboarding, settings, Suggestions, the activity center, prompts or empty states, and nothing runs in the background. No setting turns a source back on in this release, and a stored `plugin.<name>.enabled=true` must not either.
- **Nothing visible depends on something hidden.** No screen, command or background job calls a hidden capability. The user never sees an error, a toast, a spinner that does not end, a blocked screen or an offer that leads to a hidden feature. This is a release gate: an entry-point inventory is walked on a fresh install (this epic) and on an upgraded install (Epic 94).
- **Data is kept.** Contacts, relations, notes and interactions from hidden sources stay visible and editable. Hiding a source deletes none of them.
- **Honest signals.** "Last contacted" and everything derived from it (engagement suggestions, gap-analysis recency, the NL filter `last_interaction_before_days`, suggestion recency) count only interactions recorded by the user or an assistant. They are empty where only hidden-source interactions exist or none exist. Hidden-source interactions still show in the contact's history with their dates.
- **Suggestions view stays.** It shows assistant proposals and anything not tied to a hidden source, with provenance unchanged. It never starts a mailbox or data-source scan and never offers to connect a source.
- **Assistant surface.** No tool, tool description, result or Skill text names a hidden source. For example, gap analysis does not report a missing LinkedIn profile. An assistant's own tools (such as its own mail access) are unaffected.
- **Copy.** No new string names a hidden source. All strings go through i18n (en/fr).

## Technical Decisions

- **One list (AD-31).** A build-time constant `HIDDEN_SOURCES` (gmail, linkedin, calendar, outlook) lives in `src/shared/`. It is not a user setting, and `PluginRegistry`'s per-plugin `enabled` setting (which defaults to enabled) cannot override it. No screen keeps its own list.
- **Every startup site reads the list.** For a hidden source:
  - the composition root skips the plugin's `onLoad`, so no scheduler, OAuth callback route or startup backfill starts;
  - core handler groups such as `linkedinTabHandlers` and `emailTagWorkflowHandlers` are not registered;
  - `loadExternalConnectors()` and the deep Gmail pre-scan before duplicate scans skip it.

  Disabling the Gmail plugin also removes the generic data-source scan handlers, which only GmailPlugin registers.

- **Composition root (AD-7).** The skipping is wired in `src/core/composition/` under the composition-root gate test. No DI container is used, and no new construction of core services happens outside the approved sites.
- **CI gate (AD-20).** A boot test with the list active enumerates registered IPC channels and asserts that no `gmail:*`, `linkedin*`, calendar or Outlook family is registered. A snapshot assertion over the catalog and Skill output fails if any text names a hidden source.
- **Renderer access.** The renderer reads the list through a new typed IPC channel: `IPCHandlerFactory` plus a Zod schema, with the allowlist, preload and contract snapshot updated in one change (`npm run validate:ipc`). Backend code uses snake_case and typed clients use camelCase. Services throw, and handlers return `ServiceResult`.
- **Catalog and Skills (AD-26).** `mcpLaunchConfig.ts` and the tool catalog render every install artefact and the Skill Pack, so filtering happens at that single source and is covered by its CI snapshot.
- **Spotlight / App Intents (AD-13).** The text they generate names no hidden source. Intents stay broker clients and get no parallel method set.
- **Consent (AD-25).** The consent backfill must not mark a hidden source as connected. Withdrawing consent and credentials for already-connected hidden sources belongs to the AD-32 upgrade runner (Epic 94), not to this epic or to the hidden plugins.
- **Schema change (AD-17).** "Last contacted" is fixed by a forward migration that recomputes `entities.last_interaction_at` and `last_interaction_type` from `contact_interactions` rows whose `source` is not hidden, and sets null where no such row exists. New interactions written through `record-interaction` feed every recency consumer.
- **Unreachable, not removed.** Hidden code paths stay in the tree. Some renderer pieces are already unmounted and dead (`AIAssistantPanel`, `GmailSyncPanel`, `ContactIntelligence/*`). The command palette, navigation, dashboard and graph have no Gmail entry today, but the LinkedIn profile tab on the contact page does exist.

## UX & Interaction Patterns

- **Settings → Integrations.** The Gmail, LinkedIn, calendar and Outlook cards and their dialogs are not rendered: GmailScan, GmailDisconnect, the IntegrationConsent views and the detail dialogs. Apple Contacts stays (darwin only).
- **Unmounted pieces.** The app-level Gmail OAuth listener, the `OAuthCallback` route, the `gmail_scan` activity type and the contact page's LinkedIn profile tab are neither mounted nor reachable.
- **Welcome screen bridge.** The Gmail and LinkedIn cards are removed, and `/onboarding/gmail` and `/onboarding/linkedin` redirect to `/welcome` until Epic 93 rewrites onboarding.
- **Empty Suggestions pending tab.** It shows a muted icon, a title and one sentence saying that proposals from a connected assistant appear here. It offers no source to connect. The other tabs keep today's empty states.
- **Naming rule.** No onboarding or empty screen names Gmail, the LinkedIn extension, calendar or Outlook sync. The only exceptions belong to other epics: the upgrade dialog (Epic 94) and the Windows export hints (Epic 90).
- **Conventions.** Every dialog has a `DialogDescription`, icon-only buttons have an `aria-label`, and React keys are stable.

## Cross-Story Dependencies

- 89.1 creates `HIDDEN_SOURCES`, which every other story reads. 89.2 adds the typed IPC channel the renderer uses. 89.3 builds on the Suggestions surfaces that 89.2 has already filtered.
- 89.6's inventory starts from the PRD addendum's list of hidden-feature entry points. It must name the three reused screens (`OnboardingComplete`, `AppleContactsWelcomeModal`, `ManualOnboarding`), and its e2e walk covers Settings, Suggestions, the activity center, the command palette, the contact page and the graph.
- Other epics:
  - Epic 92 needs this epic, because the hidden-source list filters the registration skills.
  - Epic 94 handles credentials and consent on upgrade (AD-32), walks the upgraded half of the inventory and needs this epic.
  - Epic 93 replaces the welcome-screen redirect bridge.
  - Epics 89, 90 and 91 can start in parallel.
- 89.3 keeps assistant-proposal provenance as Epic 77 defined it.
