# Story 24.5: Data-Aware Premium Previews

Status: ready-for-dev

## Story

As a user,
I want to see how many contacts I could import from locked integrations,
so that I understand the concrete value of upgrading before I purchase.

This story is the final story of Epic 24 (Premium Feature Licensing). It layers **data-aware marketing copy** onto the `<PremiumGate>` overlay built in Story 24.3 and applied to the integration panels in Story 24.4. Instead of showing only static copy ("Import and sync contacts from your macOS Contacts app"), a locked Apple Contacts gate reads the user's real contact count via a **read-only, no-import, no-permission-prompt** connector method and renders "You have N Apple contacts — import them in one click". Gmail and LinkedIn gates get a lighter treatment (connection-aware copy for Gmail, static copy for LinkedIn — no count). Implements **FR89** (locked connectors perform read-only count/preview checks to display data-aware PremiumGate copy).

**Hard dependency**: Stories 24.3 (`<PremiumGate>` component + `useLicense` hook + `LicenseContext` + `premium.gate.*` i18n keys) and 24.4 (panels wrapped with `<PremiumGate>`) MUST be implemented first. This story **modifies** `PremiumGate.tsx` (adds an optional `previewData` prop) and adds a new hook — it does not create the gate from scratch.

**Privacy-critical invariants** (non-negotiable — these are the reason the feature exists in a privacy-first product):

- The count check is **read-only**: it never writes to the Knowledge Graph, never triggers a sync/import, and never mutates any store.
- The count check **never triggers an OS permission dialog**. Permission is requested only _after_ the feature is unlocked (via the existing `requestPermission()` flow in the unlocked panel). The preview uses the non-prompting `status` path only.
- On any failure/timeout the gate silently falls back to the generic Story 24.3 copy — no error is surfaced to the user.

## Acceptance Criteria

1. **Apple count shown with i18n interpolation (macOS + permission granted)**: Given the user is on macOS, has already granted Contacts permission, and has N contacts, when the Apple Contacts `<PremiumGate>` overlay renders, then it displays the interpolated string from key `premium.gate.apple_contacts_count` — "You have {{count}} Apple contacts — import them in one click" — with the real count, and the count is obtained via a read-only connector method that imports no data.

2. **No permission → generic copy, no prompt**: Given the user is on macOS but has NOT granted Contacts permission (`permission !== 'authorized'`), when the Apple Contacts `<PremiumGate>` renders, then it shows the generic Story 24.3 marketing copy (`premium.gate.apple_contacts.description`) with no count, AND no macOS permission dialog is triggered (the `authorize` / `requestPermission` path is never invoked by the preview).

3. **Non-macOS → "Available on macOS"**: Given the user is not on macOS (`process.platform !== 'darwin'`, surfaced as `supported: false`), when the Apple Contacts `<PremiumGate>` renders, then it shows the string from key `premium.gate.apple_contacts_available_macos` ("Available on macOS") instead of a contact count, and no count IPC call is made.

4. **Read-only count is fast and side-effect-free**: Given the read-only Apple count check executes, when it runs, then it completes in <500ms, does NOT write to the Knowledge Graph, does NOT trigger any sync or import operation, and does NOT call any prompting native RPC (`authorize`). It only reads via the non-prompting `status` path and the count/list read path.

5. **Gmail connection-aware copy**: Given the Gmail connector is in locked state, when the Gmail full-sync `<PremiumGate>` renders, then if Gmail is already connected (`GmailStatus.connected === true`, basic suggestions active) it shows `premium.gate.gmail_full_connected` ("Discover all contacts from your email history"), and if Gmail is not connected it shows the generic `premium.gate.gmail_full.description`. No count is fetched or shown.

6. **LinkedIn static copy (no preview count)**: Given the LinkedIn connector is in locked state, when the LinkedIn `<PremiumGate>` renders, then it shows the existing feature-specific marketing copy (`premium.gate.linkedin.description`) with no preview count (LinkedIn data requires active enrichment and has no local count source).

7. **Graceful fallback on failure/timeout**: Given any connector preview check fails, throws, or times out, when the `<PremiumGate>` resolves its copy, then it falls back to the generic Story 24.3 marketing copy for that feature, and no error message or toast is shown to the user.

8. **i18n compliance (both locales, interpolation registered)**: Given any data-aware preview string, when rendered, then it uses `useTranslation()` keys (no hardcoded text), the count key uses i18next `{{count}}` interpolation, and all new keys exist in both `en.json` and `fr.json` (and are registered in the test i18n setup).

## Tasks / Subtasks

- [ ] Task 1: Add a read-only `count` RPC to the native Contacts helper (AC: 1, 4)
  - [ ] 1.1: In `native/mac/ContactsHelper/Sources/main.swift`, add a `handleCount(_ req:)` function that returns `{ count: <Int> }` using `CNContactStore.unifiedContacts` count (or an enumerate-and-count that fetches only the identifier key, NOT full contact records) — mirror the read-only shape of `handleStatus`. It MUST check `CNContactStore.authorizationStatus(for: .contacts) == .authorized` and return an error (not prompt) if unauthorized.
  - [ ] 1.2: Add `case "count": handleCount(req)` to the RPC dispatch switch (alongside `status`, `list`, `getGroups` at ~line 673).
  - [ ] 1.3: Rebuild the native helper (Swift `swift build -c release` under `native/mac/ContactsHelper/`) so the updated `ContactsHelper` binary is picked up by `MacContactsBridge.defaultHelperCandidates()`.
  - [ ] 1.4 (fallback, if native rebuild is deferred): document that `MacContactsBridge.count()` falls back to `this.list()` length when the `count` RPC is unavailable — see Task 2.2. The native RPC is preferred to keep AC-4's <500ms bound on large address books (marshaling full records over stdio can exceed it).

- [ ] Task 2: Add `count()` to `MacContactsBridge` (AC: 1, 4)
  - [ ] 2.1: In `src/plugins/apple-contacts/native/MacContactsBridge.ts`, add `'count'` to the `RpcRequest['method']` union.
  - [ ] 2.2: Add `async count(): Promise<number>` — first call `getStatus()` (uses the non-prompting `status` RPC); if `!authorized` return `0` immediately (mirrors the existing `list()`/`getGroups()` guard pattern). If authorized, `try { const data = await this.call<{ count: number }>('count', undefined, 5000); return data.count; } catch { const all = await this.list(); return all.length; }` — native RPC preferred, `list().length` as fallback.
  - [ ] 2.3: NEVER call `enable()` or the `authorize` RPC from `count()` — those trigger the OS prompt. Only `getStatus()` (status RPC) is permitted.

- [ ] Task 3: Add `getContactCount()` to `AppleContactsSyncService` (AC: 1, 2, 4)
  - [ ] 3.1: In `src/plugins/apple-contacts/services/AppleContactsSyncService.ts`, add `async getContactCount(): Promise<ServiceResult<{ count: number; supported: boolean; authorized: boolean }>>`.
  - [ ] 3.2: Resolve platform/permission WITHOUT prompting: call the existing `getPermissionStatus()` (delegates to `StatusOperations.getPermissionStatus`, returns `{ permission, canRequest }`) and/or `getStatus()` (`StatusOperations`, returns `{ platform, supported, authorized/connected }`). If `!supported` return `{ success: true, data: { count: 0, supported: false, authorized: false } }`. If `supported && permission !== 'authorized'` return `{ success: true, data: { count: 0, supported: true, authorized: false } }` (no count call).
  - [ ] 3.3: Only when `authorized`, call `this.getMacContactsBridge().count()` and return `{ count, supported: true, authorized: true }`. Return `ServiceResult` shape via the service's existing `ServiceResultBuilder`.
  - [ ] 3.4: Do NOT touch the Knowledge Graph, do NOT call `importContacts`/`syncContacts`, do NOT call `requestPermission`.

- [ ] Task 4: Expose `getContactCount()` on `AppleContactsConnector` (AC: 1, 4)
  - [ ] 4.1: In `src/plugins/apple-contacts/connector/AppleContactsConnector.ts`, add `async getContactCount(): Promise<ServiceResult<{ count: number; supported: boolean; authorized: boolean }>>` delegating to `this.appleSyncService.getContactCount()` (matches the existing `getPermissionStatus()` / `getSyncStats()` delegation pattern).

- [ ] Task 5: Add the `macContacts:getCount` IPC handler + schema (AC: 1, 4)
  - [ ] 5.1: In `src/plugins/apple-contacts/handlers/macContactHandlers.ts`, register `macContacts:getCount` inside `registerStatusHandlers` — `schema: schemas.macContacts.getCount`, `rateLimit: { maxRequests: 30, windowMs: 60000 }`, handler calls `assertService(services, 'appleSyncService')` then `return await services.appleSyncService.getContactCount()`, wrapped in the existing `try/catch (error: any) { return { success: false, error: error.message } }` block.
  - [ ] 5.2: In `src/electron/validation/schemas.ts`, add `macContactsGetCountSchema` (empty `z.object({})` — same as `macContactsGetStatusSchema`), export it, and add `getCount: macContactsGetCountSchema` to the `macContactsSchemas` object.
  - [ ] 5.3: No `securityConfig.ts` change needed — `'macContacts:*'` wildcard already allowlists the channel (verified: `securityConfig.ts:58`).
  - [ ] 5.4: No preload change needed — the typed client routes through generic `window.kg.invoke('macContacts:getCount', {})`.

- [ ] Task 6: Add `getCount` to the typed IPC client (AC: 1)
  - [ ] 6.1: In `src/renderer/src/ipc/operations/appleSyncOperations.ts`, add `getCount: () => Promise<ServiceResult<{ count: number; supported: boolean; authorized: boolean }>>` to the `AppleSyncOperations` interface. The channel `macContacts:getCount` is derived automatically from the method name by `createIPCClient` (`${namespace}:${prop}`). No client wiring change beyond the interface.

- [ ] Task 7: Fix the two IPC contract tests that a new channel turns red (AC: 1)
  - [ ] 7.1: Run `npx vitest -u` for the contract-integrity snapshot; verify the ONLY diff is the added `macContacts:getCount` channel.
  - [ ] 7.2: Update the macContacts handler registration-count test (the file asserting the number of registered `macContacts:*` handlers) to include the new handler.

- [ ] Task 8: Create the `usePremiumPreview` hook (AC: 1, 2, 3, 5, 6, 7)
  - [ ] 8.1: Create `src/renderer/src/hooks/app/usePremiumPreview.ts`. Signature: `usePremiumPreview(feature: string): { previewData: PremiumPreviewData | null; isLoading: boolean }`.
  - [ ] 8.2: Define `PremiumPreviewData` (in the hook file or a colocated types file): a discriminated union — `{ kind: 'count'; count: number }` | `{ kind: 'connected' }` | `{ kind: 'platform_unavailable' }` | `{ kind: 'generic' }`.
  - [ ] 8.3: For `apple_contacts`: call `appleSyncClient.getCount()` (from `../../ipc/clients`). Map `!result.success` → `{ kind: 'generic' }`; `!data.supported` → `{ kind: 'platform_unavailable' }`; `data.supported && !data.authorized` → `{ kind: 'generic' }`; `data.authorized && data.count > 0` → `{ kind: 'count', count }`; else `{ kind: 'generic' }`.
  - [ ] 8.4: For `gmail_full`: call `gmailClient.getStatus()`; `data.connected === true` → `{ kind: 'connected' }`; else `{ kind: 'generic' }`. No count.
  - [ ] 8.5: For `linkedin` (and any unknown feature): return `{ kind: 'generic' }` without any IPC call.
  - [ ] 8.6: Only run the fetch when the gate is actually locked — accept the hook being called from `PremiumGate` after `isUnlocked === false` (unlocked gates never render the overlay, so no preview fetch). Wrap the fetch in a `useEffect` with an `AbortController`/mounted guard and a `try/catch` that resolves to `{ kind: 'generic' }` on any throw. Typed IPC clients never throw, but guard anyway (AC-7).
  - [ ] 8.7: Export from the hooks barrel `src/renderer/src/hooks/index.ts`.

- [ ] Task 9: Extend `<PremiumGate>` with an optional `previewData` prop and copy resolution (AC: 1, 3, 5, 6, 7, 8)
  - [ ] 9.1: In `src/renderer/src/components/common/PremiumGate.tsx` (created in Story 24.3), either (a) call `usePremiumPreview(feature)` internally when locked, or (b) accept an optional `previewData?: PremiumPreviewData` prop. Prefer (a) — keep the gate self-contained so Story 24.4's panel wrappers need no change. If a panel wants to inject preview data (e.g. test), the optional prop overrides the hook.
  - [ ] 9.2: Replace the static description render with a resolver: `count` → `t('premium.gate.apple_contacts_count', { count })`; `platform_unavailable` → `t('premium.gate.apple_contacts_available_macos')`; `connected` → `t('premium.gate.gmail_full_connected')`; `generic`/null → the existing `t('premium.gate.<feature>.description')` (Story 24.3 default). This resolver is the ONLY behavioral change to the overlay body.
  - [ ] 9.3: Preserve everything else from Story 24.3 unchanged: the blur/overlay structure, "Purchase Premium" CTA, "I have a license" link, `role="region"` + `aria-label`, no focus trap.

- [ ] Task 10: Add i18n keys (AC: 1, 3, 5, 8)
  - [ ] 10.1: Add to `src/renderer/src/i18n/locales/en.json` under the existing `premium.gate` object (created in Story 24.3):
    - `"apple_contacts_count": "You have {{count}} Apple contacts — import them in one click"`
    - `"apple_contacts_available_macos": "Available on macOS"`
    - `"gmail_full_connected": "Discover all contacts from your email history"`
  - [ ] 10.2: Add the matching keys to `src/renderer/src/i18n/locales/fr.json` (French — see Dev Notes for suggested values).
  - [ ] 10.3: Register the new keys in the test i18n setup (`tests/setup/i18n-setup.ts` or the equivalent resources block used by Story 24.3's tests) so `PremiumGate` tests render real strings.

- [ ] Task 11: Unit tests for the read-only count path (AC: 1, 2, 4)
  - [ ] 11.1: Create/extend `tests/unit/plugins/apple-contacts/AppleContactsSyncService.getContactCount.test.ts` (or the existing service test file). Mock the bridge (`getStatus`, `count`) and `StatusOperations`. Assert: authorized → returns `{ count: N, supported: true, authorized: true }`; not authorized → `{ count: 0, authorized: false }` and `bridge.count()` is NOT called; non-macOS (`supported: false`) → `{ count: 0, supported: false }`.
  - [ ] 11.2: Assert NO side effects: `bridge.enable`, the `authorize` RPC, `importContacts`, `syncContacts`, and any KG/repository write are NEVER invoked (spy + `expect(...).not.toHaveBeenCalled()`).
  - [ ] 11.3: `MacContactsBridge.count()` unit test: authorized + native `count` RPC → returns count; native RPC throws → falls back to `list().length`; not authorized → returns `0` without calling `count`/`list`.
  - [ ] 11.4: IPC handler test (`tests/unit/.../macContactHandlers.test.ts` or equivalent): `macContacts:getCount` validates the empty schema and delegates to `appleSyncService.getContactCount()`.

- [ ] Task 12: Unit tests for `usePremiumPreview` + `PremiumGate` preview rendering (AC: 1, 3, 5, 6, 7, 8)
  - [ ] 12.1: Create `tests/unit/hooks/usePremiumPreview.test.tsx`. Mock `appleSyncClient.getCount` and `gmailClient.getStatus`. Test each branch: count / platform_unavailable / generic (no permission) / gmail connected / gmail not-connected / linkedin (no IPC call) / error → generic.
  - [ ] 12.2: Extend `tests/unit/components/common/PremiumGate.test.tsx` (from Story 24.3): locked + `previewData.kind==='count'` → renders interpolated count string; `platform_unavailable` → renders "Available on macOS"; `connected` → renders Gmail connected copy; `generic`/null → renders the Story 24.3 default description; failure path → default description (no error UI).
  - [ ] 12.3: Platform-conditional test hygiene: drive platform via the mocked `getCount`/`getStatus` return values (`supported`, `authorized`) — do NOT stub `process.platform` in the renderer (platform is a main-process concern surfaced through IPC).

## Dev Notes

### Dependency on the Story 24.3 PremiumGate API

`<PremiumGate>` and `useLicense` are created in Story 24.3 (`24-3-premiumgate-component-and-feature-gating-hook.md`) and are NOT yet on disk in this worktree (verified: `find src -iname 'PremiumGate*' -o -iname 'useLicense*'` returns nothing; `en.json` has no `premium` section). This story is **blocked on 24.3 + 24.4** and must not be started until they land.

Story 24.3 defines the gate as:

```tsx
// src/renderer/src/components/common/PremiumGate.tsx  (Story 24.3)
interface PremiumGateProps { feature: string; children: ReactNode }
```

It renders children as-is when `useLicense(feature).isUnlocked`, otherwise renders the blurred children plus an overlay whose description comes from `premium.gate.<feature>.description`. **This story's only change to the overlay body is the description resolver** (Task 9.2). Feature keys already established by 24.3: `apple_contacts`, `linkedin`, `gmail_full`, `external_llm` (mirroring the `PremiumFeature` enum in `src/types/license.ts`). Reuse those exact strings for the `feature` prop — do not invent new feature ids.

Because 24.4 wraps the panels as `<PremiumGate feature="apple_contacts"><AppleContactsSyncPanel/></PremiumGate>`, keeping the preview logic INSIDE `PremiumGate` (Task 9.1 option a) means **no change to the 24.4 wrapping** — the data-aware copy "just appears". This is the preferred design.

### Real connector / count path (what exists vs what to build)

**Must be built — there is no read-only count today.** Grounding:

- `AppleContactsConnector` (`src/plugins/apple-contacts/connector/AppleContactsConnector.ts`) has `getSyncStats()` but it returns `totalContacts: 0` as a hardcoded placeholder (line ~355: _"Would need to count Contact entities with apple_identifier"_) — that counts imported KG entities, NOT the address book. It is **not** a preview source. There is no `getContactCount()`.
- `MacContactsBridge` (`src/plugins/apple-contacts/native/MacContactsBridge.ts`) is the JSON-RPC bridge to the Swift `ContactsHelper`. Its `RpcRequest['method']` union is `status | authorize | list | search | getById | getChanges | create | update | delete | bulkImport | bulkExport | getGroups` — **no `count`**. `list()`, `getGroups()`, and `bulkImport()` all guard on `(await this.getStatus()).authorized` and return empties when unauthorized. `getGroups()` returns per-group `{ id, name, count }`; `bulkImport()` returns `{ contacts, total, hasMore }`.
- The Swift helper (`native/mac/ContactsHelper/Sources/main.swift`) dispatches `status, authorize, list, getById, search, create, update, delete, getChanges, bulkImport, getGroups` (switch at ~line 673) — **no `count` case**. Add one (Task 1).

**The no-prompt guarantee is real and load-bearing:**

- `bridge.enable()` calls the `authorize` RPC which is documented as _"Proactively request authorization (one-time prompt)"_ — this PROMPTS. Never call it from the preview.
- `bridge.getStatus()` calls the `status` RPC (Swift `handleStatus` reads `CNContactStore.authorizationStatus` — does NOT prompt). In its not-enabled branch it may spawn the helper and query `status` (5s timeout), auto-enabling only if already authorized, then killing the helper if not. This is the non-prompting path the preview must use.
- `AppleContactsSyncService.getPermissionStatus()` (line ~231, delegates to `appleContactsSync/StatusOperations.getPermissionStatus`) returns `{ permission: 'authorized' | 'denied' | 'notDetermined' | 'restricted'; canRequest }` — the non-prompting way to decide count-vs-generic-vs-macOS copy. `getStatus()` (line ~203) returns `{ platform, supported, authorized/connected }`.

**Recommended count implementation** (native RPC preferred for AC-4's <500ms bound):

1. Swift `handleCount` → `{ count }` from `CNContactStore` with an identifier-only keys-to-fetch (avoid marshaling full records).
2. `MacContactsBridge.count()` → `getStatus()` guard, then `count` RPC, fallback to `list().length`.
3. `AppleContactsSyncService.getContactCount()` → permission gate (no prompt) → `bridge.count()`.
4. `AppleContactsConnector.getContactCount()` → delegate.

**Scope of preview counts (from the epic):**

- **Apple Contacts** — full count preview (the flagship data-aware case). In scope.
- **Gmail full sync** — connection-aware copy only (connected vs not), **no count**. Source: `gmailClient.getStatus()` → `GmailStatus.connected` (`src/renderer/src/ipc/operations/gmailOperations.ts:71,97`).
- **LinkedIn** — static feature copy, **no count** (LinkedIn data requires active enrichment; no local count source exists).
- **external_llm** — no preview (not mentioned in the story's ACs); leave the Story 24.3 static copy.

### IPC wiring (typed clients, no preload/allowlist change)

- Channel: `macContacts:getCount`. Handler registered in `macContactHandlers.ts` → `registerStatusHandlers` (the existing plugin handler file, factory pattern with `assertService` + `try/catch` → `{ success: false, error }`).
- Schema: add `getCount` to `macContactsSchemas` in `src/electron/validation/schemas.ts` (empty object schema, like `getStatus`). Zod field names stay snake_case, but this schema has no fields.
- Allowlist: `securityConfig.ts` already has `'macContacts:*'` (line 58) — **no change**.
- Typed client: `appleSyncClient = createIPCClient<AppleSyncOperations>('macContacts', integrationConfig)` (`src/renderer/src/ipc/clients.ts:757`). `createIPCClient` builds the channel as `` `${namespace}:${prop}` `` and calls `window.kg.invoke(channel, params)` (`createIPCClient.ts:247,256`). Adding `getCount` to the `AppleSyncOperations` interface (`appleSyncOperations.ts`) is sufficient — **no preload edit** (the change-detection sub-API in `src/main/preload/macContacts.ts` is unrelated and must not be touched).
- Typed IPC clients **never throw** — always check `result.success` (project-context IPC rule). The hook still wraps in try/catch for AC-7 defense-in-depth.
- **A new `kg:*`/`macContacts:*` channel turns TWO tests red** (project-context rule): the contract-integrity snapshot (`vitest -u`, verify the diff is only `macContacts:getCount`) and the handler registration-count test. Fix both in this PR (Task 7).

### Privacy guarantee — read-only + no permission prompt (the core of this story)

Enforce and test these invariants (AC-2, AC-4):

- `getContactCount()` MUST short-circuit to `count: 0` when `permission !== 'authorized'` and MUST NOT call `requestPermission()` / `bridge.enable()` / the `authorize` RPC.
- `getContactCount()` MUST NOT call `importContacts`, `syncContacts`, or any repository/KG write. It reads from the OS Contacts store into memory only (never persisted).
- The renderer must NOT infer platform from `process.platform` (not available in the SPA) — derive `supported`/`authorized` from the IPC result.
- The native `count` RPC must guard on `CNContactStore.authorizationStatus(for: .contacts) == .authorized` and error (not prompt) otherwise.

### i18n count interpolation

New keys live under the `premium.gate` object created by Story 24.3. i18next `{{count}}` interpolation (not pluralization categories — a single template is required by the AC copy). English:

```json
"premium": {
  "gate": {
    "apple_contacts_count": "You have {{count}} Apple contacts — import them in one click",
    "apple_contacts_available_macos": "Available on macOS",
    "gmail_full_connected": "Discover all contacts from your email history"
  }
}
```

French (`fr.json`) suggested values:

```json
"premium": {
  "gate": {
    "apple_contacts_count": "Vous avez {{count}} contacts Apple — importez-les en un clic",
    "apple_contacts_available_macos": "Disponible sur macOS",
    "gmail_full_connected": "Découvrez tous les contacts de votre historique d'e-mails"
  }
}
```

Register these in the test i18n setup so `PremiumGate` tests assert real strings (per Story 24.3 convention). All strings via `useTranslation()` from the hooks barrel — never `react-i18next` directly (project rule). Product name is **PersonalFLOW** in user-facing copy (not relevant to these keys but keep in mind for any additions).

### Accessibility

No new interactive elements are introduced — the preview only changes the overlay's description text. Preserve the Story 24.3 overlay a11y verbatim: `role="region"` + `aria-label` describing the locked state, both CTAs keyboard-focusable, NO focus trap. The count is plain text inside the region (already announced via the region label + content). Do not add `aria-live` (the copy resolves once on mount, not on user action).

### Testing strategy

- **Unit, native-module-free**: import `better-sqlite3` as type-only and mock the bridge — red→green must not require `npm run rebuild:node` (project rule). The count path is pure service logic over a mocked `MacContactsBridge`; no real Swift helper is spawned in tests.
- **Side-effect assertions** (AC-2/AC-4): spy on `bridge.enable`, `bridge.count`, `appleSyncService.importContacts`, `syncContacts`, and any KG write; assert not-called in the unauthorized and non-macOS branches.
- **Platform-conditional tests**: drive macOS vs non-macOS and granted vs not-granted purely through mocked IPC return values (`supported`, `authorized`, `count`). Do NOT toggle `process.platform` in renderer tests (`feedback_e2e-...`/project rule: platform is a main-process concern surfaced via IPC).
- **Component tests**: `@vitest-environment happy-dom`; reuse the Story 24.3 `PremiumGate.test.tsx` mocks for `window.kg.license` and `useLicense`, add `appleSyncClient`/`gmailClient` mocks. happy-dom has no `innerText` — assert with `textContent` (MEMORY rule).
- **Fallback test** (AC-7): make `appleSyncClient.getCount` resolve `{ success: false }` and assert the generic description renders with no error UI.
- **Coverage**: do NOT run `--coverage` on the blocking renderer suite (project rule — v8 instrumentation flakes `userEvent`/`waitFor`).

### Project Structure Notes

| File | Action | Notes |
| ---- | ------ | ----- |
| `native/mac/ContactsHelper/Sources/main.swift` | Modify | Add `handleCount` + `case "count"`; rebuild helper. Fallback path avoids this if deferred. |
| `src/plugins/apple-contacts/native/MacContactsBridge.ts` | Modify | Add `'count'` to method union + `count()` method (no-prompt guard + `list().length` fallback) |
| `src/plugins/apple-contacts/services/AppleContactsSyncService.ts` | Modify | Add `getContactCount()` (permission-gated, no side effects) |
| `src/plugins/apple-contacts/connector/AppleContactsConnector.ts` | Modify | Add `getContactCount()` delegating to the service |
| `src/plugins/apple-contacts/handlers/macContactHandlers.ts` | Modify | Register `macContacts:getCount` in `registerStatusHandlers` |
| `src/electron/validation/schemas.ts` | Modify | Add `macContactsGetCountSchema` + `getCount` in `macContactsSchemas` |
| `src/renderer/src/ipc/operations/appleSyncOperations.ts` | Modify | Add `getCount` to `AppleSyncOperations` |
| `src/renderer/src/hooks/app/usePremiumPreview.ts` | Create | New hook; discriminated-union `PremiumPreviewData` |
| `src/renderer/src/hooks/index.ts` | Modify | Export `usePremiumPreview` |
| `src/renderer/src/components/common/PremiumGate.tsx` | Modify | Add preview description resolver (from Story 24.3) |
| `src/renderer/src/i18n/locales/en.json` | Modify | Add 3 keys under `premium.gate` |
| `src/renderer/src/i18n/locales/fr.json` | Modify | Same keys in French |
| `tests/setup/i18n-setup.ts` (or equivalent) | Modify | Register new keys for tests |
| `tests/unit/hooks/usePremiumPreview.test.tsx` | Create | Hook branch tests |
| `tests/unit/components/common/PremiumGate.test.tsx` | Modify | Preview rendering + fallback (from Story 24.3) |
| Apple service/bridge/handler test files | Create/Modify | Count path + side-effect + handler tests |

**Do NOT modify**: `src/main/preload/macContacts.ts` (unrelated change-detection sub-API), `src/types/license.ts` / `LicenseService.ts` (Story 24.1), `LicenseContext.tsx` / `useLicense.ts` (Story 24.3), the 24.4 panel wrappers (design keeps preview inside `PremiumGate`).

**Unverifiable / decisions to confirm during dev:**

- **Native `count` RPC vs `list().length`**: The Swift helper has no `count` today. The native RPC (Task 1) is the recommended path to guarantee AC-4 (<500ms) on large address books; the `list().length` fallback works without a Swift rebuild but may be slower. If native rebuild/signing is out of scope for this sprint, ship the fallback and open a follow-up for the native RPC.
- **`PremiumGate.tsx` exact shape** depends on Story 24.3's final implementation; Task 9 assumes the props/overlay described in `24-3-*.md`. Re-read the shipped `PremiumGate.tsx` before editing.
- **Test i18n setup file path** (`tests/setup/i18n-setup.ts`) is the convention referenced by 24.3's Dev Notes — confirm the actual resources block used by the shipped `PremiumGate.test.tsx`.

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-24-premium-feature-licensing.md#Story 24.5] — Story ACs (Given/When/Then) and Tasks 5.1–5.8; FR89
- [Source: _bmad-output/implementation-artifacts/24-3-premiumgate-component-and-feature-gating-hook.md] — `<PremiumGate>` props, `useLicense`, `premium.gate.*` i18n, overlay a11y (dependency)
- [Source: _bmad-output/implementation-artifacts/24-1-license-types-verification-service-and-ipc-handlers.md] — `PremiumFeature` enum / feature ids; factory-handler + Zod conventions
- [Source: src/plugins/apple-contacts/connector/AppleContactsConnector.ts] — connector delegation pattern; `getSyncStats()` placeholder is NOT a count source
- [Source: src/plugins/apple-contacts/native/MacContactsBridge.ts] — `status` (no-prompt) vs `authorize` (prompts); `list`/`getGroups` guard pattern; RPC method union to extend
- [Source: native/mac/ContactsHelper/Sources/main.swift] — RPC dispatch switch (~line 673); add `count`
- [Source: src/plugins/apple-contacts/services/AppleContactsSyncService.ts] — `getStatus()` (203), `getPermissionStatus()` (231), `getMacContactsBridge()` (187), `requestPermission()` (269)
- [Source: src/plugins/apple-contacts/services/appleContactsSync/StatusOperations.ts] — `getPermissionStatus` returns `{ permission, canRequest }` (191); `supported`/`authorized` mapping
- [Source: src/plugins/apple-contacts/handlers/macContactHandlers.ts] — `registerStatusHandlers` factory pattern, `assertService`, rate limits
- [Source: src/electron/validation/schemas.ts] — `macContactsSchemas` (425), per-channel schemas
- [Source: src/electron/handlers/securityConfig.ts:58] — `'macContacts:*'` wildcard (no change needed)
- [Source: src/renderer/src/ipc/operations/appleSyncOperations.ts] — `AppleSyncOperations` interface to extend
- [Source: src/renderer/src/ipc/clients.ts:757] — `appleSyncClient` registration; [gmailOperations.ts:71,97] — `GmailStatus.connected`
- [Source: src/renderer/src/ipc/createIPCClient.ts:247,256] — channel = `${namespace}:${prop}`, `window.kg.invoke`
- [Source: _bmad-output/project-context.md] — IPC contract dual-test rule, typed clients never throw, native-module-free tests, no `--coverage` on renderer suite, i18n via hooks barrel
- [Source: CLAUDE.md] — snake_case backend / camelCase frontend, i18n mandatory, accessibility checklist, plugin access via IPluginContext

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List

## Change Log

| Date | Version | Description | Author |
| ---- | ------- | ----------- | ------ |
| 2026-07-06 | 0.1 | Initial story context created (ready-for-dev) | Story Context Engineer |
