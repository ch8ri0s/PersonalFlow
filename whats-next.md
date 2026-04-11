# Architecture Correction Step 4 — Session Handoff (Post 4.3)

## What Was Done This Session

### Schema Normalization (all domains)

- **schemas.ts** — ~80 camelCase fields renamed to snake_case across all Zod schemas
- **18 handler files** — all `params.camelCaseField` → `params.snake_case`
- **~25 test files** — handler test params updated
- Fixed duplicate `linkedin_url` in `workflowStreamlinedCreateSchema`
- Fixed `UnifiedDataService.handleStreamlinedContactCreation` to send `streamlined_data`/`workflow_options` with inner fields transformed to snake_case

### Contact Hook Migration (Step 4.3)

- **12 production files** migrated from `window.kg.*` → typed IPC clients
- **8 new IPC clients** created in `ipc/clients.ts`:
  - `contactStreamlinedClient` — `contact:streamlined:*`
  - `contactQuickClient` — `contact:quick:*`
  - `contactBatchClient` — `contact:batch:*`
  - `workflowContactClient` — `kg:workflow:*`
  - `entityDirectClient` — `window.kg.entity.*`
  - `searchClient` — `kg:search:*`
  - `systemClient` — `system:*`
- **5 hook test files** updated to mock IPC clients
- Fixed `ContactsModal` bug: `company:getContactsByCompanyId` (non-existent) → `companyClient.getContacts`

### Verification

- Typecheck: clean
- Lint: clean (0 errors, 0 warnings)
- Tests: 13,801 pass, 0 failures

## What Remains (~100 files with `window.kg.*` calls)

### `hooks/domain/useStreamlinedContact.ts` (5 calls)

- Still uses `window.kg.invoke('contact:streamlined:*')` directly
- The OTHER `hooks/useStreamlinedContact.ts` (no `domain/`) was already migrated
- This one is used by `UnifiedDataService` routing, needs careful migration

### Intelligence/AI domain (~15 files) — Step 4.4

- `components/intelligence/` (7 files)
- `components/ContactIntelligence/hooks/` (3 files)
- `components/ContactEnhancement/hooks/`
- `components/suggestions/useSuggestionsInbox.ts`
- `hooks/ai/` (4 files)
- `components/CompanyInsightsPanel/hooks/useCompanyInsights.ts`
- `components/AIAssistant/AIAssistantPanel.tsx` (partially migrated)

### Graph/Network domain (~10 files) — Step 4.5

- `components/RelationshipGraph/KnowledgeGraphView.tsx`
- `graph-mode/overlays/NodeDetailOverlay.tsx`
- `hooks/domain/useAllPaths.ts`, `useConnectionDegrees.ts`, `useConnectionPath.ts`
- `hooks/domain/useEntityNavigation.ts`, `useNavigationHistory.ts`, `useSavedPaths.ts`
- `pages/Network/helpers/`

### Duplicate/Merge domain (~7 files) — Step 4.6

- `components/DuplicateManagement/hooks/`
- `hooks/domain/useDuplicateCount.ts`, `useDuplicateDetection.ts`
- `hooks/mergeOperations/` (5 files)

### BulkImport (~4 files)

- `components/BulkImport/hooks/` (4 files)
- `pages/ImportContacts.tsx`

### Settings (remaining ~6 files)

- `components/settings/panels/` (4 files)

### App-level hooks (~8 files)

- `hooks/app/` (useConnectors, useOnboarding, useServiceReadiness, etc.)
- `hooks/activity/useActivityCenter.ts`

### Utilities (~8 files)

- `utils/analytics.ts`, `api.ts`, `consentGate.ts`, etc.
- `hooks/useConsent.ts`, `useEncryption.ts`, `useNetworkStatus.ts`
- `hooks/export/useExport.ts`
- `hooks/privacy/` (4 files)

### Misc components (~15 files)

- `components/AboutModal.tsx`, `UpdateNotification.tsx`, `FeedbackWidget.tsx`
- `components/CommandPalette/useCommandPaletteLogic.ts`
- `components/Drawer/ContextualDrawer.tsx`
- `components/Notes/wikiLinkSuggestion.ts`
- `pages/BookmarkDetail.tsx`, `pages/OAuthCallback.tsx`
- `pages/onboarding/` (3 files)
- `services/LinkedInEnhancementService.ts`
- `hooks/domain/useEntityNotes.ts`, `useLastInteraction.ts`, `useSemanticSearch.ts`
- `hooks/integrations/` (6 files — some may be gmail/linkedin, skip those)

### DO NOT TOUCH (per instructions)

- Gmail, LinkedIn, macContacts handlers/hooks/schemas — Epics 33-35 plugin migration
- `window.kg.on()` / `window.kg.off()` event listeners — createIPCClient doesn't handle subscriptions

## Key Patterns Established

### IPC Client Usage

- `createIPCClient<T>(namespace, defaultConfig)` — for `window.kg.invoke('namespace:method')` paths
  - Auto-transforms camelCase → snake_case params, snake_case → camelCase responses
- `createDirectIPCClient<T>(apiPath, defaultConfig)` — for `window.kg[apiPath].method()` paths
  - Same auto-transform behavior
- Colon-separated channels (e.g., `contact:streamlined:create`) need separate clients with the prefix namespace

### Error Shape

- Old `window.kg.*` calls throw on error → hooks use `try/catch`
- New typed clients NEVER throw → return `{success: false, error: string}`
- Most hooks already check `result.success` so migration is mostly drop-in
- Where hooks used `try/catch` around `window.kg`, keep the catch for unexpected errors but check `result.success` first

### Schema Convention

- All Zod schemas now use snake_case field names
- Handlers access `params.snake_case_field`
- Handlers map to service calls with camelCase (e.g., `params.contact_id` → `service.method(contactId)`)
- Frontend sends camelCase → IPC client auto-transforms → handler receives snake_case

## Commit

- `030787d8` on `dev` branch
- 66 files changed, 2156 insertions, 1498 deletions
