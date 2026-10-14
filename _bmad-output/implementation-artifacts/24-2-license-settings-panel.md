# Story 24.2: License Settings Panel

Status: ready-for-dev

## Story

As a user,
I want a License panel in Settings where I can import my license file and view my license status,
so that I can activate and manage my premium features in one place.

## Acceptance Criteria

1. **License tab visible in Settings**: When the Settings panel loads, a "License" tab is visible in the navigation alongside existing tabs (General, Profile, Privacy, Integrations, AI).

2. **Free state display**: When the user has no license activated and opens the License panel, they see: a "Free" status indicator, a list of premium features available with brief descriptions, an "Import license file" button, a "Paste license key" text input as fallback, and a "Purchase Premium" link.

3. **File picker — valid file**: When the user clicks "Import license file" and accepts a valid `.lic` file, the file picker filters for `.lic` files only, triggers verification, and displays success with entitled features listed.

4. **File picker — invalid file**: When the user accepts an invalid file (wrong format, invalid signature, or revoked), a clear i18n error message is displayed.

5. **Paste key — success**: When the user pastes a raw license key string and submits, the system wraps it in PEM format and verifies it, displaying success with entitled features.

6. **Paste key — error**: When the user pastes an invalid key string and submits, a clear i18n error message is displayed.

7. **Premium state display**: When the user has an active premium license and opens the License panel, they see: "Premium" status with activation date, a list of entitled features with checkmarks, the email associated with the license, and an option to replace the license with a new one.

8. **License replacement**: When the user has an active license and imports a new valid one, the old license is replaced and the UI updates immediately to reflect the new entitlements.

9. **i18n compliance**: All license UI strings use i18n translation keys (`useTranslation()`) and translations exist in both `en.json` and `fr.json` under `settings.license.*`.

10. **Accessibility**: The panel includes `DialogDescription` if any modal is used, all icon-only buttons have `aria-label`, and the panel passes the project accessibility checklist.

## Tasks / Subtasks

- [ ] Task 1: Add preload/IPC bridge methods (AC: 3, 5, 7, 8)
  - [ ] 1.1: In `src/main/preload.ts`, add `licenseAPI` object with `verify(payload: string)`, `status()`, `remove()` methods using `ipcRenderer.invoke` with the correct channel names (`license:verify`, `license:status`, `license:remove`)
  - [ ] 1.2: Expose `licenseAPI` on the `window.kg` context bridge object alongside existing APIs
  - [ ] 1.3: Add TypeScript types for the license API to `src/renderer/src/types/window.d.ts` (or wherever `window.kg` is typed)

- [ ] Task 2: Add i18n keys (AC: 9)
  - [ ] 2.1: Add `settings.license.*` keys to `src/renderer/src/i18n/locales/en.json` — see Dev Notes for complete key list
  - [ ] 2.2: Add matching keys to `src/renderer/src/i18n/locales/fr.json`
  - [ ] 2.3: Add `settings.tabs.license` key to both locale files

- [ ] Task 3: Create LicensePanel component (AC: 2, 3, 4, 5, 6, 7, 8, 10)
  - [ ] 3.1: Create `src/renderer/src/components/settings/panels/LicensePanel.tsx`
  - [ ] 3.2: Implement free state: status badge "Free", feature list with brief descriptions, Import button, Paste input, Purchase link
  - [ ] 3.3: Implement import flow: call `window.kg.invoke('system:show-open-dialog', { filters: [{ name: 'License', extensions: ['lic'] }] })` or the appropriate file-picker IPC, read file content, pass to `window.kg.license.verify(content)`, handle success/error
  - [ ] 3.4: Implement paste flow: textarea for raw key, submit wraps in PEM delimiters if not already present, calls `window.kg.license.verify(wrapped)`, handles success/error
  - [ ] 3.5: Implement premium state: "Premium" badge, activation date, entitled features with check icons, email display, "Replace license" button that re-opens the import/paste UI
  - [ ] 3.6: Loading states during verification (spinner on button)
  - [ ] 3.7: Error display with i18n error messages for each error code (INVALID_SIGNATURE, REVOKED, INVALID_FORMAT, EXPIRED)

- [ ] Task 4: Wire License tab into Settings (AC: 1)
  - [ ] 4.1: In `src/renderer/src/pages/settings/SettingsTabs.tsx`, add `{ id: 'license', label: tSettings('tabs.license'), icon: Key }` to the `tabs` array (import `Key` from lucide-react)
  - [ ] 4.2: Update `grid-cols-5` to `grid-cols-6` on the `TabsList` className
  - [ ] 4.3: Add `<TabsContent value="license" data-testid="page-settings-license-panel">` block rendering `<LicensePanel />`
  - [ ] 4.4: Import `LicensePanel` in `SettingsTabs.tsx`

- [ ] Task 5: Unit tests (AC: 1–10)
  - [ ] 5.1: Create `tests/unit/components/settings/LicensePanel.test.tsx`
  - [ ] 5.2: Test free state renders correctly (status badge, feature list, import button, paste input, purchase link)
  - [ ] 5.3: Test import flow — mock `window.kg.license.verify` success → shows premium state
  - [ ] 5.4: Test import flow — mock `window.kg.license.verify` failure → shows error message
  - [ ] 5.5: Test paste flow — success and error paths
  - [ ] 5.6: Test premium state renders correctly (premium badge, features with checkmarks, email, replace button)
  - [ ] 5.7: Test replace flow — shows import UI when replace button clicked
  - [ ] 5.8: Test accessibility — all buttons have accessible names, no hardcoded strings

## Dev Notes

### Architecture Patterns

**Backend snake_case / Frontend camelCase**: All IPC params are `snake_case` (e.g., `license_payload`), all React props/state are `camelCase`. The preload bridge adapts between them.

**IPC Channel Names** (from Story 24-1):

- `license:verify` — accepts `{ payload: string }` (the raw .lic file content), returns `ServiceResult<LicenseStatus>`
- `license:status` — no params, returns `ServiceResult<LicenseStatus>`
- `license:remove` — no params, returns `ServiceResult<void>`

**Window.kg pattern**: The preload exposes APIs as `window.kg.<namespace>.<method>()`. For license, add:

```typescript
// In preload.ts licenseAPI object:
const licenseAPI = {
  verify: (payload: string) =>
    ipcRenderer.invoke('license:verify', { payload }),
  status: () => ipcRenderer.invoke('license:status'),
  remove: () => ipcRenderer.invoke('license:remove'),
};
// Then add to the contextBridge.exposeInMainWorld('kg', { ..., license: licenseAPI })
```

**File picker IPC**: Check if `window.kg.invoke('system:show-open-dialog', ...)` exists in the preload. If it does, use it. If not, use `window.kg.system(...)` or check `src/electron/handlers/migrated/systemHandlers.ts` for the correct channel name. The dialog should filter for `.lic` files only.

**`useTranslation()` import**: Always import from `'../../../hooks'` (the project barrel), NEVER from `'react-i18next'` directly.

**useEffect + IPC pattern for status**: On mount, call `window.kg.license.status()` to load current license state. Example:

```tsx
const [licenseStatus, setLicenseStatus] = React.useState<LicenseStatus | null>(
  null
);
useEffect(() => {
  window.kg.license.status().then((result) => {
    if (result.success) setLicenseStatus(result.data);
  });
}, []);
```

### Settings Tab Integration

**Current SettingsTabs.tsx** (`src/renderer/src/pages/settings/SettingsTabs.tsx`):

- 5 tabs: general, profile, privacy, integrations, ai
- `TabsList` uses `grid-cols-5` — update to `grid-cols-6`
- Each tab needs: entry in `tabs` array, `<TabsContent>` block
- Props interface `SettingsTabsProps` does NOT need updating — `LicensePanel` manages its own state via IPC

**LicensePanel is self-contained**: Unlike `IntegrationsPanel` which receives `services` and `actions` props from the parent, `LicensePanel` should manage all its state internally via direct IPC calls. No new props need to be added to `SettingsTabsProps`.

**Tab icon**: Use `Key` from `lucide-react` for the license tab (not already imported in SettingsTabs).

**i18n tab key**: Add `settings.tabs.license: "License"` (EN) / `"Licence"` (FR) to locale files.

### LicensePanel Component Structure

```
LicensePanel
├── Loading state (spinner while fetching initial status)
├── Free state
│   ├── StatusBadge (Free)
│   ├── FeatureList (apple_contacts, linkedin, gmail_full, external_llm with descriptions)
│   ├── ImportSection
│   │   ├── Import file button → file picker → verify
│   │   └── Paste textarea + submit button
│   └── PurchaseLink → window.kg.system / shell.openExternal
└── Premium state
    ├── StatusBadge (Premium)
    ├── LicenseInfo (email, activation date)
    ├── EntitledFeatures (checkmarks)
    └── ReplaceSection (shows ImportSection when clicked)
```

**shadcn/ui components to use**: `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `Button`, `Badge`, `Textarea`, `Label`, `Separator` — all available in `'../../../ui'`.

**Icons to use** (from `lucide-react`): `Key`, `CheckCircle`, `XCircle`, `Loader2`, `Upload`, `ExternalLink`, `Star`.

### i18n Keys Required

Add ALL of these to `en.json` under `settings.license`:

```json
"license": {
  "title": "License",
  "description": "Manage your PersonalFLOW premium license",
  "statusFree": "Free",
  "statusPremium": "Premium",
  "activatedOn": "Activated on {{date}}",
  "associatedEmail": "License registered to {{email}}",
  "importButton": "Import license file",
  "pasteLabel": "Or paste your license key",
  "pastePlaceholder": "Paste your license key here...",
  "pasteSubmit": "Activate",
  "purchaseLink": "Purchase Premium",
  "replaceButton": "Replace license",
  "verifying": "Verifying...",
  "successTitle": "License activated!",
  "successDescription": "You now have access to premium features.",
  "featuresUnlocked": "Features unlocked",
  "featuresAvailable": "Premium features",
  "featureAppleContacts": "Apple Contacts Sync",
  "featureAppleContactsDesc": "Import and sync contacts from your macOS Contacts app",
  "featureLinkedIn": "LinkedIn Enrichment",
  "featureLinkedInDesc": "Enrich contacts with LinkedIn profile data",
  "featureGmailFull": "Gmail Full Sync",
  "featureGmailFullDesc": "Discover all contacts from your complete email history",
  "featureExternalLlm": "External AI (Ollama)",
  "featureExternalLlmDesc": "Use Ollama or cloud AI for enhanced intelligence",
  "errorInvalidSignature": "Invalid license — signature verification failed",
  "errorRevoked": "This license has been revoked",
  "errorInvalidFormat": "Invalid file format — expected a .lic license file",
  "errorUnknown": "License activation failed — please try again",
  "removeButton": "Remove license",
  "removeConfirm": "Are you sure you want to remove your license?"
}
```

Add `"tabs": { ..., "license": "License" }` to `settings.tabs`.

**FR (fr.json)**: Provide French translations for all keys above.

### File Picker Implementation

Check if `window.kg.system` has an `openFileDialog` or similar. Look in `src/main/preload.ts` for the `system` API shape. The file picker should:

1. Open a native OS dialog filtered to `.lic` files
2. Read the file contents as a string
3. Pass the string to `window.kg.license.verify(content)`

If no file dialog IPC exists yet, use `<input type="file" accept=".lic" onChange={...} style={{ display: 'none' }} ref={fileInputRef} />` as a hidden HTML input with `fileInputRef.current?.click()` triggered from the button. Read with `FileReader.readAsText()`.

### PremiumFeature Enum Values (from Story 24-1)

```typescript
enum PremiumFeature {
  APPLE_CONTACTS = 'apple_contacts',
  LINKEDIN = 'linkedin',
  GMAIL_FULL = 'gmail_full',
  EXTERNAL_LLM = 'external_llm',
}
```

Use these exact string values when displaying features from `licenseStatus.features`.

### LicenseStatus Shape (from Story 24-1 types)

```typescript
interface LicenseStatus {
  type: 'free' | 'premium';
  payload?: {
    id: string;
    email: string;
    name: string;
    features: string[]; // PremiumFeature values
    issued_at: number; // Unix timestamp
    version: number;
  };
}
```

Display `issued_at` as a formatted date: `new Date(payload.issued_at * 1000).toLocaleDateString()`.

### Accessibility Checklist

- All icon-only buttons MUST have `aria-label`
- The panel is not a modal — no `DialogDescription` needed here
- If any confirmation dialog is shown (e.g., "Remove license?"), it MUST have `DialogDescription`
- `data-testid` attributes on all interactive elements and key display sections
- Use `role="status"` or `aria-live="polite"` on the success/error message area

### Testing Approach

**Test file location**: `tests/unit/components/settings/LicensePanel.test.tsx`

**Mock `window.kg.license`**:

```typescript
const mockLicense = {
  verify: vi.fn(),
  status: vi.fn().mockResolvedValue({ success: true, data: { type: 'free' } }),
  remove: vi.fn(),
};
// In beforeEach:
(window.kg as any).license = mockLicense;
```

**Test the free state, premium state, loading, error, and replace flows.**

Use `@vitest-environment happy-dom` at the top of the test file.

Wrap component in `<MemoryRouter>` if it uses `useNavigate` (probably not needed here), and in translation provider (handled by global i18n setup).

**Add i18n keys to `tests/setup/i18n-setup.ts`** under `settings.license` — per project memory, all translation keys used in tests must be registered in `i18n-setup.ts` resources. However, since the settings area uses real i18n (as seen in the ImportContacts test investigation), verify whether the test picks up en.json automatically or if explicit registration is needed.

### Previous Story Intelligence (Story 24-1)

Story 24-1 created:

- `src/types/license.ts` — `LicensePayload`, `PremiumFeature`, `LicenseStatus`, `LicenseError` types
- `src/config/license.config.ts` — public key, feature definitions
- `src/assets/revoked_keys.json` — empty revocation list
- `src/services/kg/LicenseService.ts` — full verification service
- `src/electron/handlers/migrated/licenseHandlers.ts` — IPC handlers for `license:verify`, `license:status`, `license:remove`
- `tests/fixtures/license/` — test keypair and .lic fixture files

**This story (24-2) builds entirely on 24-1's IPC layer.** The IPC channels are already registered and functional. This story adds only the frontend: preload bridge + UI.

### Project Structure Notes

| File                                                           | Action | Notes                                                     |
| -------------------------------------------------------------- | ------ | --------------------------------------------------------- |
| `src/main/preload.ts`                                          | Modify | Add `licenseAPI` and expose on `window.kg`                |
| `src/renderer/src/i18n/locales/en.json`                        | Modify | Add `settings.license.*` and `settings.tabs.license` keys |
| `src/renderer/src/i18n/locales/fr.json`                        | Modify | Same keys in French                                       |
| `src/renderer/src/components/settings/panels/LicensePanel.tsx` | Create | New self-contained panel                                  |
| `src/renderer/src/pages/settings/SettingsTabs.tsx`             | Modify | Add license tab (6th tab), update grid-cols-5→6           |
| `tests/unit/components/settings/LicensePanel.test.tsx`         | Create | Panel unit tests                                          |

**Do NOT modify**:

- `src/renderer/src/pages/settings/index.tsx` — does not need changes (SettingsTabs handles the new tab)
- `src/renderer/src/hooks/app/useSettings.ts` — license is not a "setting", it's managed via its own IPC
- `src/electron/handlers/migrated/licenseHandlers.ts` — already complete from Story 24-1
- `src/types/serviceManager.ts` — already updated in Story 24-1

### Git Intelligence

Recent work has been in the MCP server (Epic 32) and CSV import/export (Epic 10). The settings area has been stable. The most recent change to SettingsTabs.tsx was in commit `3ed7bfb3` (TypeScript/ESLint fixes). No structural changes are pending.

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-24-premium-feature-licensing.md#Epic 24] — Full FR75-FR90 requirements
- [Source: _bmad-output/planning-artifacts/epics/epic-24-premium-feature-licensing.md#Story 24.2] — Story acceptance criteria and tasks
- [Source: _bmad-output/implementation-artifacts/24-1-license-types-verification-service-and-ipc-handlers.md] — Backend service details, LicensePayload type, PremiumFeature enum, IPC channel names
- [Source: src/renderer/src/pages/settings/SettingsTabs.tsx] — Exact tab structure to extend
- [Source: src/main/preload.ts] — Preload bridge pattern for adding licenseAPI
- [Source: src/renderer/src/components/settings/panels/IntegrationsPanel.tsx] — Panel component pattern to follow
- [Source: CLAUDE.md] — Naming conventions, i18n rules, accessibility checklist

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

### Completion Notes List

### File List
