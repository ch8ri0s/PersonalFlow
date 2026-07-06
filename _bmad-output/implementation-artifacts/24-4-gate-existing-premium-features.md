# Story 24.4: Gate Existing Premium Features

Status: ready-for-dev

## Story

As a user,
I want premium integrations (Apple Contacts sync, LinkedIn enrichment, Gmail full contact sync, external LLM/Ollama) to be visibly locked behind a `<PremiumGate>` until I activate my license,
so that I understand what's available to unlock while the free experience stays clean, fast, and fully functional.

**Epic context:** Epic 24 (Premium Feature Licensing) delivers an offline, Ed25519-signed licensing system. Stories 24.1–24.3 built the substrate: 24.1 the `LicenseService` + `license:*` IPC handlers + `PremiumFeature` enum, 24.2 the preload `window.kg.license.*` bridge + License settings panel, and 24.3 the `LicenseProvider` context, the `useLicense(feature)` hook, and the `<PremiumGate>` overlay component. **This story does the wiring**: it wraps the four already-shipping premium feature surfaces with `useLicense` + `<PremiumGate>` so unlicensed users see the styled overlay, and it adds a defense-in-depth license guard at the premium sync entrypoints. The hard constraint is **NFR-L5: premium feature gating must not degrade free-tier performance or behaviour** — Gmail basic suggestions, the bundled local Gemma/Flan SLM, CRM, search, dedup, and CSV must behave identically to an unlicensed-but-license-system-absent app. This is the last app-scope story before 24.5 (data-aware previews); it creates NO new services or IPC channels of its own — it only consumes 24.1–24.3.

## Acceptance Criteria

1. **Apple Contacts sync is gated**: **Given** the user has no premium license, **when** they open the Apple Contacts sync surface (`AppleContactsSyncPanel`, rendered inside `IntegrationDetailDialog`), **then** a `<PremiumGate feature="apple_contacts">` overlay is displayed with Apple-Contacts-specific copy **and** the underlying sync/import controls are non-interactive (blurred + `pointer-events:none`). The panel's existing non-macOS behaviour (renders `null` when `status.available === false`) is preserved.

2. **LinkedIn enrichment is gated**: **Given** the user has no premium license, **when** the LinkedIn enrichment surface renders, **then** a `<PremiumGate feature="linkedin">` overlay is displayed with LinkedIn-specific copy over the enrichment controls.

3. **Gmail full contact sync is gated, basic suggestions are NOT**: **Given** the user has no premium license, **when** the Gmail full contact-scan control renders, **then** a `<PremiumGate feature="gmail_full">` overlay is displayed with Gmail-full-sync-specific copy **and** Gmail basic suggestion review (add/reject/undo of already-surfaced `ContactSuggestion`s), the Gmail connection panel, recent-emails/upcoming-events previews, and the OAuth connect flow all remain fully functional and ungated.

4. **External LLM / Ollama is gated, local SLM is NOT**: **Given** the user has no premium license, **when** the AI Providers panel renders, **then** the Ollama mode section is wrapped in a `<PremiumGate feature="external_llm">` overlay with external-LLM-specific copy **and** the Local SLM mode (bundled Gemma/Flan Transformers.js) and its download/inspect controls continue to work normally and ungated. (Cloud-provider mode gating is out of scope for this story — `external_llm` maps to Ollama per the 24.1 `PremiumFeature` definitions.)

5. **Backend defense-in-depth: premium sync entrypoints refuse when locked**: **Given** no premium license is present, **when** a premium sync/enrich/scan operation is invoked at its IPC entrypoint (`macContacts:import`, `macContacts:sync`, `gmail:scan:start`, LinkedIn enrich), **then** the operation short-circuits with a `ServiceResult` error (feature-locked) and performs no sync/import/scan work; **and** free connectors and free operations are unaffected.

6. **Reactive unlock with no restart**: **Given** the user activates a premium license granting all entitlements, **when** the `license:status-changed` event fires (already emitted by 24.3), **then** every `<PremiumGate>` overlay in scope unmounts immediately, the underlying premium controls become interactive, the backend guards from AC5 now permit the operations, **and** no app restart is required.

7. **Free-tier parity (NFR-L5)**: **Given** the licensing system is active, **when** a user exercises free-tier features (CRM, local AI, search, dedup, Gmail basic suggestions, CSV import/export), **then** those features perform identically to an app with no licensing system — no added blocking IPC round-trips on the free path, no measurable latency regression, no behavioural change. License state is read from the already-hydrated `LicenseProvider` context (a synchronous context read, not a per-render IPC call).

8. **i18n + accessibility compliance**: **Given** any gated surface renders its overlay, **when** inspected, **then** all overlay copy comes from `premium.gate.*` i18n keys (added in 24.3) in both `en.json` and `fr.json` with zero hardcoded strings, the overlay exposes an accessible name describing the locked state, both CTAs are keyboard-focusable, and no focus trap is introduced. React lists continue to key on stable IDs.

## Tasks / Subtasks

- [ ] Task 1: Gate Apple Contacts sync (AC: 1, 6, 8)
  - [ ] 1.1: In `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx`, import `useLicense` from the hooks barrel (`../../../hooks`) and `PremiumGate` from `../../common/PremiumGate`
  - [ ] 1.2: Keep the existing early returns intact: loading skeleton (`!status && !error`) and the non-macOS `return null` (`status && !status.available`) MUST remain BEFORE any gate logic so a locked overlay never shows on unsupported platforms
  - [ ] 1.3: Wrap the panel's main content `<div className="p-6 space-y-6">…</div>` in `<PremiumGate feature="apple_contacts">…</PremiumGate>` (gate at the component so every render site — currently `IntegrationDetailDialog` — is covered without editing the dialog)
  - [ ] 1.4: Verify no double-gating is introduced elsewhere for `macContacts`

- [ ] Task 2: Gate LinkedIn enrichment (AC: 2, 6, 8)
  - [ ] 2.1: Wrap the enrichment surface `src/renderer/src/components/ContactDetail/tabs/LinkedInEnrichPanel.tsx` (the "Enrich with AI" trigger + rich-profile render) in `<PremiumGate feature="linkedin">`, calling `useLicense('linkedin')`
  - [ ] 2.2: Do NOT gate `LinkedInExtensionCard.tsx` / `LinkedInTab` "Check for Updates" selector flow in this task unless the architect confirms scope — those are the free capture path (see Open Questions). Enrichment (LLM profile extraction) is the premium capability
  - [ ] 2.3: Preserve the panel's existing error-state rendering when unlocked

- [ ] Task 3: Gate Gmail full contact sync while keeping basic suggestions free (AC: 3, 6, 8)
  - [ ] 3.1: In `src/renderer/src/components/ContactIntelligence/GmailSuggestionsPanel.tsx`, isolate ONLY the full-history scan trigger (the "Scan Gmail for contacts" control surfaced via `useGmailScan()` → `GmailSuggestionsListStates`/`GmailScanProgress`) and wrap that control in `<PremiumGate feature="gmail_full">`
  - [ ] 3.2: Leave the suggestion list, add/reject/undo actions, `useGmailStatus`, connection status, and disconnect flow UNGATED — these are free "basic suggestions"
  - [ ] 3.3: Do NOT gate `src/renderer/src/components/AIAssistant/GmailSyncPanel.tsx` (connection + recent emails/events preview) — connecting Gmail and viewing recent activity is free; only the full contact-history scan is premium
  - [ ] 3.4: Confirm the gate boundary with the architect (see Open Questions) — the epic's "Gmail full sync panel" does not exist as a discrete component

- [ ] Task 4: Gate external LLM / Ollama section (AC: 4, 6, 8)
  - [ ] 4.1: In `src/renderer/src/components/settings/panels/AIProvidersPanel.tsx`, in `renderSectionBody` for the Ollama branch (`value === 'ollama'` → `<OllamaContent … />`), wrap the returned `<OllamaContent>` in `<PremiumGate feature="external_llm">`
  - [ ] 4.2: Do NOT wrap `LocalContent` (bundled SLM) or the mode selector — Local mode must stay free; the mode selector must remain interactive so users can inspect Ollama read-only
  - [ ] 4.3: Add `useLicense`/`PremiumGate` imports; note this file imports `useTranslation` from `react-i18next` directly today — do NOT "fix" that here (out of scope), just add the gate
  - [ ] 4.4: Verify the migration banner, cloud consent dialog, and usage card behaviour are unchanged

- [ ] Task 5: Backend defense-in-depth guard at premium sync entrypoints (AC: 5, 7)
  - [ ] 5.1: In `src/plugins/apple-contacts/handlers/macContactHandlers.ts`, guard the `macContacts:import` and `macContacts:sync` handlers: before executing, check `LicenseService.isFeatureUnlocked('apple_contacts')` (via the plugin context / injected service) and return a `ServiceResult` error (e.g. `{ success: false, error: 'FEATURE_LOCKED' }`) if locked. Do NOT gate read-only status/count channels (`macContacts:getStatus`, `getSyncStates`) — 24.5 needs the free count preview
  - [ ] 5.2: In `src/plugins/gmail/handlers/gmailScanSuggestions.ts`, guard the `gmail:scan:start` handler with `isFeatureUnlocked('gmail_full')`. Leave suggestion CRUD / status channels ungated
  - [ ] 5.3: For LinkedIn enrich, guard the enrich entrypoint used by `linkedinTabOperations` with `isFeatureUnlocked('linkedin')`
  - [ ] 5.4: Ensure guards are early-return, add NO overhead to non-premium/free channels, and do NOT touch `connectorInit.ts` (see Project Structure Notes — the epic's task 4.5 references the wrong file)
  - [ ] 5.5: Resolve how a plugin handler reads license status — prefer `IPluginContext` exposure of `LicenseService`; if the context does not yet surface it, inject `LicenseService` into the handler registration alongside existing services (mirror how other services reach these handlers). Confirm with architect (Open Questions)

- [ ] Task 6: Unit tests for each gated surface (AC: 1, 2, 3, 4, 6)
  - [ ] 6.1: `AppleContactsSyncPanel` — locked (`useLicense` → `isUnlocked:false`) renders `PremiumGate`; unlocked renders original panel unchanged; non-macOS still returns `null` (no overlay); premium sync controls behave as before when unlocked
  - [ ] 6.2: `LinkedInEnrichPanel` — locked renders gate; unlocked renders enrich trigger
  - [ ] 6.3: `GmailSuggestionsPanel` — locked: full-scan trigger is gated BUT suggestion list + add/reject/undo remain interactive and rendered; unlocked: scan trigger active
  - [ ] 6.4: `AIProvidersPanel` — Ollama section gated when locked; Local SLM section always interactive regardless of license
  - [ ] 6.5: Reactivity — simulate `LicenseContext` value change (as in 24.3's `useLicense` tests) and assert overlays unmount without remount of the whole tree
  - [ ] 6.6: Mock `useLicense` per test (`vi.mock` the hooks barrel or the `LicenseProvider` context) — see Testing Approach

- [ ] Task 7: Backend guard tests (AC: 5)
  - [ ] 7.1: `macContactHandlers` — `import`/`sync` return locked error when `isFeatureUnlocked` is false; execute normally when true; status/count channels never gated
  - [ ] 7.2: `gmailScanSuggestions` — `gmail:scan:start` gated; suggestion channels ungated
  - [ ] 7.3: LinkedIn enrich entrypoint gated when locked

- [ ] Task 8: Free-tier parity guard tests (AC: 7)
  - [ ] 8.1: Integration test: with the licensing system present but no license, assert Gmail basic suggestions, local SLM extraction, search, and dedup entrypoints behave identically to baseline (no locked error, no added blocking IPC on the free path)
  - [ ] 8.2: Smoke/parity assertion that the free-tier render path reads license state from context (synchronous) and does not issue a `window.kg.license.status()` call per gated render (NFR-L5)

## Dev Notes

### Dependencies — this story consumes 24.1–24.3 (do not re-implement)

- **24.1** (`src/types/license.ts`, `src/services/kg/LicenseService.ts`, `src/electron/handlers/migrated/licenseHandlers.ts`): the `PremiumFeature` enum and `LicenseService.isFeatureUnlocked(feature)` API used by the backend guards. Enum values are the exact strings `apple_contacts`, `linkedin`, `gmail_full`, `external_llm`.
- **24.2** (`src/main/preload.ts` `licenseAPI`, `LicensePanel.tsx`): the `window.kg.license.*` bridge and the "I have a license" destination (`/settings` → License tab).
- **24.3** (`src/renderer/src/contexts/LicenseContext.tsx`, `src/renderer/src/hooks/app/useLicense.ts`, `src/renderer/src/components/common/PremiumGate.tsx`, `premium.gate.*` i18n keys): the pieces this story wires. `<PremiumGate feature="…">{children}</PremiumGate>` renders children as-is when unlocked and overlays them when locked; `useLicense(feature)` returns `{ isUnlocked, licenseStatus }` from the already-hydrated context (synchronous read — this is what makes AC7 hold). `LicenseProvider` must already wrap the app root and the `license:status-changed` event must already be in `VALID_EVENT_CHANNELS`.

**Blocking:** Do NOT start until 24.1, 24.2, and 24.3 are merged. If `PremiumGate`/`useLicense` are absent, this story cannot compile.

### Real file locations (verified against the codebase)

| Feature | Surface to gate (frontend) | Rendered by | Backend entrypoint to guard |
| --- | --- | --- | --- |
| `apple_contacts` | `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx` | `IntegrationDetailDialog.tsx` (line ~300, `isMacContacts`) | `src/plugins/apple-contacts/handlers/macContactHandlers.ts` — `macContacts:import`, `macContacts:sync` |
| `linkedin` | `src/renderer/src/components/ContactDetail/tabs/LinkedInEnrichPanel.tsx` | LinkedIn tab in ContactDetail | LinkedIn enrich op via `src/renderer/src/ipc/operations/linkedinTabOperations.ts` → plugin handler |
| `gmail_full` | full-scan trigger inside `src/renderer/src/components/ContactIntelligence/GmailSuggestionsPanel.tsx` (via `useGmailScan()` / `GmailSuggestionsListStates`) | `ContactIntelligencePanel.tsx` (line ~230) | `src/plugins/gmail/handlers/gmailScanSuggestions.ts` — `gmail:scan:start` |
| `external_llm` | Ollama section in `src/renderer/src/components/settings/panels/AIProvidersPanel.tsx` (`renderSectionBody`, `'ollama'` branch → `OllamaContent` in `AIProvidersPanel.sections.tsx`) | `SettingsTabs.tsx` (line ~165, "ai" tab) | n/a (Ollama config is renderer/AIProviderManager; no premium sync channel to guard) |

Consumed infra (from 24.3): `src/renderer/src/components/common/PremiumGate.tsx`, `src/renderer/src/hooks/app/useLicense.ts` (re-exported from `src/renderer/src/hooks/index.ts`). The `components/common/` directory is created by 24.3.

### Gating pattern (frontend)

Gate at the feature component so every render site is covered by one edit:

```tsx
import { useLicense, useTranslation } from '../../../hooks';
import { PremiumGate } from '../../common/PremiumGate';

export const AppleContactsSyncPanel: React.FC = () => {
  // ... existing hooks/early-returns FIRST (loading skeleton, non-macOS null) ...
  if (!status && !error) return <LoadingSkeleton/>;
  if (status && !status.available) return null; // preserve — no gate on unsupported platform

  return (
    <PremiumGate feature="apple_contacts">
      <div className="p-6 space-y-6">{/* existing content */}</div>
    </PremiumGate>
  );
};
```

`PremiumGate` internally calls `useLicense(feature)`; you do NOT also need to call `useLicense` in the panel unless you want to branch behaviour. For the Ollama section and the Gmail scan trigger, wrap only the specific sub-element, not the whole panel, so free siblings stay ungated.

### Gating pattern (backend, defense-in-depth)

The frontend gate is the primary UX; the backend guard prevents a determined caller from invoking a premium op via IPC. Guard is an early return inside the existing handler, before any work:

```ts
// inside macContacts:import handler, before importing
if (!licenseService.isFeatureUnlocked('apple_contacts')) {
  return { success: false, error: 'FEATURE_LOCKED' };
}
```

Keep the guard cheap and only on premium channels — free/status/count channels must add zero overhead (AC7). `isFeatureUnlocked` reads the in-memory stored license (no crypto, no IO), so the check is O(1).

### What must NOT change (NFR-L5 hard boundary)

- **Gmail basic suggestions** (`GmailSuggestionsPanel` list + add/reject/undo, `useGmailStatus`, connection status) — free, ungated.
- **Gmail connection & preview** (`GmailSyncPanel` in AIAssistant: connect OAuth, recent emails, upcoming events) — free, ungated.
- **Bundled local SLM** (`LocalContent` in AIProvidersPanel; Gemma/Flan Transformers.js; embeddings, entity extraction, dedup that always run local per `AIProviderManager`) — free, ungated.
- **Apple read-only status/count** (`macContacts:getStatus`, `getSyncStates`, preview count) — free; 24.5 depends on the free count preview.
- **LinkedIn free capture** (extension card / "Check for Updates" selector flow) — treat as free unless architect scopes it in (Open Questions).
- CRM, search, dedup, CSV — untouched. No new blocking IPC on any free render path; license state comes from the already-hydrated context.

### i18n / accessibility reminders

- All overlay copy is owned by 24.3's `premium.gate.<feature>.{title,description}` + `premium.gate.{lockedRegionLabel,purchaseButton,licenseLink}` keys, present in `en.json` and `fr.json`. This story adds NO new user-facing strings — if a new string is needed, add it to BOTH locale files under `premium.gate.*` and register it in `tests/setup/i18n-setup.ts`.
- Accessibility is delivered by `PremiumGate` (region role + `aria-label`, focusable CTAs, no focus trap). Do not add `tabIndex={-1}` to gated children beyond what `PremiumGate` applies. Icon-only buttons in the panels retain their existing `aria-label`s.
- React keys: existing lists (sample names, suggestions, sync states) already key on stable IDs/names — do not regress to indices when editing surrounding JSX.

### Testing strategy

- **Renderer tests**: `@vitest-environment happy-dom`. Mock the license layer — either `vi.mock('../../../hooks', …)` to stub `useLicense`, or wrap in a real `LicenseProvider` with a mocked `window.kg.license.status()` (pattern from 24.3's `useLicense.test.tsx` / `PremiumGate.test.tsx`). Prefer stubbing `useLicense` for panel tests to keep them focused. Follow the `personalflow-testing` skill for mock setup (SQLite type-only, toast, IPC).
- **Gmail test nuance**: assert BOTH that the scan trigger is gated AND that suggestion actions remain rendered/clickable in the locked state — this is the AC3 regression guard.
- **AIProviders test nuance**: assert Local section is interactive while Ollama section is gated with the same license state.
- **Backend handler tests**: unit-test the guard with `isFeatureUnlocked` mocked true/false; assert no service work happens on the locked path (spy the sync service). Mirror existing `macContactHandlers`/gmail handler test setup (mock the db handle, native-module-free).
- **New `kg:*` channels**: none are added by this story — no contract-integrity snapshot churn expected. If a guard requires exposing `LicenseService` through the plugin context, that is a wiring change, not a new channel.
- Before done: `npm run typecheck`, `npm run lint` (`--max-warnings=0`), and the affected unit/integration suites must be green.

### Project Structure Notes

| File | Action | Notes |
| --- | --- | --- |
| `src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx` | Modify | Wrap content in `PremiumGate`, preserve early returns |
| `src/renderer/src/components/ContactDetail/tabs/LinkedInEnrichPanel.tsx` | Modify | Wrap enrich surface in `PremiumGate` |
| `src/renderer/src/components/ContactIntelligence/GmailSuggestionsPanel.tsx` | Modify | Gate ONLY the full-scan trigger; keep suggestions free |
| `src/renderer/src/components/settings/panels/AIProvidersPanel.tsx` | Modify | Gate the `OllamaContent` branch only |
| `src/plugins/apple-contacts/handlers/macContactHandlers.ts` | Modify | Guard `macContacts:import`, `macContacts:sync` |
| `src/plugins/gmail/handlers/gmailScanSuggestions.ts` | Modify | Guard `gmail:scan:start` |
| LinkedIn enrich plugin handler (via `linkedinTabOperations`) | Modify | Guard enrich entrypoint |
| Test files under `tests/unit/components/**` and `tests/unit/handlers/**` (+ one integration test) | Create | Per Tasks 6–8 |

**Do NOT modify**:
- `src/renderer/src/components/common/PremiumGate.tsx`, `src/renderer/src/hooks/app/useLicense.ts`, `src/renderer/src/contexts/LicenseContext.tsx` — owned by 24.3, import only.
- `src/types/license.ts`, `src/services/kg/LicenseService.ts`, `src/electron/handlers/migrated/licenseHandlers.ts` — owned by 24.1.
- `src/renderer/src/components/AIAssistant/GmailSyncPanel.tsx` — free connection surface, stays ungated.
- `src/renderer/src/components/settings/panels/LinkedInExtensionCard.tsx` — free capture path (unless architect scopes in).

### Discrepancies vs the epic (read before starting)

- **Epic task 4.5 says "Update `connectorInit.ts` to check license status before allowing premium connector sync."** This is based on an outdated model. `src/electron/connectorInit.ts` today ONLY loads *external* (user-installed) connectors from `<userData>/connectors/`; the Apple/LinkedIn/Gmail connectors are registered by their plugins via `PluginRegistry` (`ctx.connectorRegistry.register(...)`, e.g. `src/plugins/apple-contacts/index.ts:142`), and `ConnectorRegistry` has NO gating/entitlement concept. Registering-but-marking-gated at init would also require a new gated flag on `IDataConnector`. **This story instead enforces at the sync IPC entrypoints** (Task 5), which is the actual execution boundary and keeps free connectors overhead-free. `connectorInit.ts` is NOT modified.
- **Epic task 4.1 references `AppleContactsSyncPanel.tsx`** — this file exists and is correct.
- **Epic task 4.2 "LinkedIn enrichment panel"** — there is no single settings panel by that name. The enrichment feature lives in `LinkedInEnrichPanel.tsx` (ContactDetail tab). The settings surface for LinkedIn is only the sideload `LinkedInExtensionCard`. Gating the enrichment panel matches the `linkedin` entitlement intent; see Open Questions.
- **Epic task 4.3 "Gmail full sync panel"** — no discrete component exists. The full-history scan trigger is embedded in the basic `GmailSuggestionsPanel` (via `useGmailScan`), and the connection lives in `GmailSyncPanel` (AIAssistant). Gating must therefore target the scan *control*, not a panel, to keep basic suggestions free.
- **Epic task 4.4 "external LLM / Ollama configuration"** — this is the Ollama *mode section* within the single-mode `AIProvidersPanel`, not a standalone panel. Gate the `OllamaContent` branch only; Local SLM is a sibling mode that stays free.

### Open Questions (for the architect)

1. **LinkedIn scope**: gate only `LinkedInEnrichPanel` (LLM enrichment), or also the "Check for Updates" selector flow / extension capture? Current assumption: enrichment only is premium; capture stays free.
2. **Gmail gate boundary**: confirm gating the full-history scan trigger inside `GmailSuggestionsPanel` (vs. a coarser gate). Assumption: scan trigger only, suggestions free.
3. **Backend license access from plugin handlers**: does `IPluginContext` already expose `LicenseService`, or should `LicenseService` be injected into the plugin handler registration? Task 5.5 depends on this. If neither is trivial and the frontend gate is deemed sufficient for v1, confirm whether Task 5 can be deferred/narrowed (frontend gate is the primary UX; backend guard is defense-in-depth).

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-24-premium-feature-licensing.md#Story 24.4] — ACs (Given/When/Then) and tasks 4.1–4.8; FR80, FR82, FR86; NFR-L5
- [Source: _bmad-output/implementation-artifacts/24-1-license-types-verification-service-and-ipc-handlers.md] — `PremiumFeature` enum, `isFeatureUnlocked`, `license:*` handlers
- [Source: _bmad-output/implementation-artifacts/24-2-license-settings-panel.md] — `window.kg.license.*` bridge, License tab destination
- [Source: _bmad-output/implementation-artifacts/24-3-premiumgate-component-and-feature-gating-hook.md] — `PremiumGate`, `useLicense`, `LicenseProvider`, `premium.gate.*` i18n keys, reactivity via `license:status-changed`
- [Source: src/renderer/src/components/settings/panels/AppleContactsSyncPanel.tsx] — panel structure + early returns to preserve
- [Source: src/renderer/src/components/settings/panels/IntegrationDetailDialog.tsx#L300] — where the Apple panel renders
- [Source: src/renderer/src/components/ContactDetail/tabs/LinkedInEnrichPanel.tsx] — LinkedIn enrichment surface
- [Source: src/renderer/src/components/ContactIntelligence/GmailSuggestionsPanel.tsx] — basic suggestions + embedded `useGmailScan` full-scan trigger
- [Source: src/renderer/src/components/AIAssistant/GmailSyncPanel.tsx] — free Gmail connection surface (do not gate)
- [Source: src/renderer/src/components/settings/panels/AIProvidersPanel.tsx + AIProvidersPanel.sections.tsx] — Ollama vs Local mode sections
- [Source: src/electron/connectorInit.ts + src/services/kg/integrations/connectors/ConnectorRegistry.ts] — evidence that connector gating does not belong in connectorInit (task 4.5 discrepancy)
- [Source: src/plugins/apple-contacts/handlers/macContactHandlers.ts] — `macContacts:import`/`sync` entrypoints
- [Source: src/plugins/gmail/handlers/gmailScanSuggestions.ts#L108] — `gmail:scan:start` entrypoint
- [Source: _bmad-output/project-context.md] — snake_case IPC / camelCase renderer, i18n rule, testing rules (native-module-free, no `--coverage` on renderer suite), NFR discipline
- [Source: CLAUDE.md] — naming, i18n, accessibility, React keys

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List

## Change Log

| Date | Version | Description | Author |
| --- | --- | --- | --- |
| 2026-07-06 | 0.1 | Initial draft — story context engineered from Epic 24 + 24.1–24.3 specs, grounded in real panel/handler paths | Bob (SM) |
