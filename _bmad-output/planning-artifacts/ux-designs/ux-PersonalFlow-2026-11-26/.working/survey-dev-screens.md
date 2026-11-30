# Survey: onboarding and setup surfaces on `origin/dev` (2026-11-26)

Read with `git show "origin/dev:<path>"`; the checkout was 124 commits behind. Paths are under `src/renderer/src/` unless noted. Working material for this UX run, not a contract.

## First run

- Routes in `layout/AppRoutes.tsx`: `/welcome`, `/onboarding/gmail`, `/onboarding/linkedin`, `/onboarding/manual`, `/onboarding/complete`. All render outside the app shell, full screen.
- Gate: while onboarding is not completed, `/` and `/dashboard` redirect to `/welcome`; once completed, the onboarding routes redirect to `/dashboard`.
- Completion is stored as `onboarding_completed` plus a step on the User entity (`hooks/app/useOnboarding.ts`, IPC `kg:user:getOnboarding` / `kg:user:updateOnboarding`), cached in localStorage `personalflow:onboarding_status`.
- `pages/Welcome.tsx`: centred full page on `var(--gradient-hero)`; three raw `<button>` cards (Gmail marked recommended, LinkedIn, Manual), a Skip link, a language dropdown (system, en, fr). Hard-coded `#FA9819` and inline styles. Keys `onboarding.welcome.*`.
- `pages/onboarding/ManualOnboarding.tsx`: glass-card form (first name required, last name, email, company, job title); states form, success ("Add another", "Continue"), error (Retry). Raw inputs. Keys `onboarding.manual.*`.
- `OnboardingComplete.tsx`: reads URL params `path` (gmail, linkedin, manual) and counts; stat tiles, non-interactive next-step rows; CTA completes onboarding and opens the dashboard. Keys `onboarding.complete.*`.
- Platform: preload exposes `window.electron.platform`; `utils/platform.ts` has `isMac()` and `formatShortcut()`.
- No shared stepper or wizard component exists; the Gmail wizard and the import page each hand-roll one.

## File import

- `pages/ImportContacts.tsx`, route `/import-contacts`, inside the shell. Steps: upload, mapping, validation, options ("Configure"), execution (which also shows the summary: "View Contacts", "Import Another").
- `components/BulkImport/`: `CSVUploadZone`, `ColumnMappingInterface`, `ValidationResults`, `ImportOptionsPanel`, `ImportExecution`, `ImportHistory`. Keys `bulkImport.*`.
- Gaps: the drop zone has hard-coded English, accepts `.csv` only, 50MB cap, no aria labels; the stepper has no `aria-current` or list semantics.
- vCard: export only. No renderer import UI accepts `.vcf`; `ContactImportService.ts` declares a `'vcard'` format type.

## Apple Contacts

- Settings card in `components/settings/panels/IntegrationsPanel.tsx` (darwin only), details in `IntegrationDetailDialog` with `AppleContactsSyncPanel`.
- Consent: `hooks/privacy/useConsentGatedConnect.ts` with `components/settings/privacy/IntegrationConsentDialog.tsx`.
- Panel branches on permission: `notDetermined` (explainer, request), `denied` (instructions, "Open System Settings"), `authorized` (import with confirm, sync, auto-sync switch, health, write-back). Keys `settings.integrations.macContacts.*`.
- `AppleContactsWelcomeModal`: Dialog with states preview (privacy line, sample names, how it works), importing (progress, not closable), complete (created, matched, needs review, errors). "Not now" writes `macContacts.importDismissed`.

## Empty states

- Contacts page: the empty table shows one untranslated row "No results found." and no call to action.
- Graph: `components/RelationshipGraph/GraphModeEmptyState.tsx`; one variant links to `/onboarding/linkedin`.
- Shared `components/ui/EmptyState.tsx`: icon, title, description, primary and secondary action, three sizes, `role="status"`.

## Suggestions

- `pages/Suggestions.tsx`: `PageHeader`, `SyncConflictsSection`, `SuggestionsInbox` with filters and a per-status empty state (`suggestions.empty*`).
- `components/suggestions/useSuggestionsInbox.ts` starts a Gmail scan once per mount when the list is empty, and again on manual Refresh.

## AI settings

- `settings/panels/AIProvidersPanel.tsx`: radio cards Local SLM or Ollama (cloud hidden by flag). Keys `settings.aiProviders.*`.
- Ollama status today: Running or Not running, a Refresh button, a help link. Backend `ai:getOllamaStatus` probes `localhost:11434/api/tags` with a 2s timeout; "installed" is a reachability guess. No model-present detection.
- `HardwareProfileCard` shows a verdict (`local-capable`, `ollama-recommended`, `ai-limited`).
- No-provider today: command palette shows a plain line (`intelligence.nlQuery.noProvider`); chat posts an assistant message (`chat.query.noProvider`); extraction has no such state.
- `components/ai/AIStatusBanner.tsx` and `HardwareRecommendationBanner.tsx` exist but are mounted nowhere.

## Assistant (MCP) settings

- `settings/panels/MCPSettingsSection.tsx` inside the Integrations tab: master switch (`mcp_enabled`) opening `AgentAccessConsentDialog`, `MCPPermissionToggles` (read, write, delete on one grant), "Agent activity", "What the assistant sees", and a collapsible `AgentAccessConfigSnippet` with copyable snippets for Claude Code, Codex and generic `mcp.json`. Keys `settings.integrations.mcp.*`.
- Not present: per-host grant UI, automatic registration into Claude Desktop, a connection-status indicator.

## Notices

- Toasts via `hooks/app/useToast.ts`. `components/UpdateNotification.tsx` is for updater downloads.
- `components/onboarding/ContextualTip.tsx` with `hooks/app/useContextualTips.ts` (dismissed ids in setting `app.dismissedTips`) exists but is mounted nowhere.
- No "what's new" or last-seen-version mechanism exists.

## Conventions from the 2026-10-02 shell spine

- Voice: labels are nouns; status text counts and reports and never cheers; errors say what still works; one name per state; en and fr keys required.
- States: no flash of empty state; failures inline with Retry; one-time hints persisted and suppressed under `window.__E2E__`; reduced motion makes transitions instant; dark tokens everywhere.
- Accessibility: WCAG 2.1 AA; shape as well as colour; dialogs manage focus and close on Esc; hit targets 24×24 or more; nothing hover-only.
- Platform: minimum window width 1024px; macOS traffic-light clearance; Windows and Linux native frame and Ctrl shortcuts.
- Token families in `docs/04-specification/design-system.md`: primary, neutral, semantic (success, warning, error, each with `-muted`), accent, graph, chart; type `--text-xs` to `--text-2xl`; spacing `--space-0` to `--space-12`; radius sm, md, lg, xl; density Comfortable and Compact.
