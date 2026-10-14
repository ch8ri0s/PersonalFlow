# Story 24.3: PremiumGate Component & Feature Gating Hook

Status: ready-for-dev

## Story

As a user,
I want to see what premium features are available with a clear path to unlock them,
so that I understand the value of upgrading and can do so frictionlessly.

## Acceptance Criteria

1. **PremiumGate overlay renders when feature is locked**: When a `<PremiumGate feature="apple_contacts">` wraps a UI area and the user has no license with that entitlement, a semi-transparent overlay is displayed over the feature area showing a feature-specific marketing description (from i18n), a "Purchase Premium" button, and an "I have a license" link.

2. **Purchase button opens URL with email pre-fill**: When the user clicks "Purchase Premium" and their profile has an email set, the purchase URL is opened via `shell.openExternal` (IPC) with the email appended as a `?email=` query parameter to pre-fill checkout.

3. **"I have a license" link navigates to Settings > License**: When the user clicks the "I have a license" link, the app navigates to `/settings` with the `license` tab pre-selected.

4. **Accessibility compliance**: The `<PremiumGate>` overlay has an `aria-label` describing the locked state, both CTA buttons are keyboard-focusable, and the overlay does NOT trap focus away from the rest of the page.

5. **`useLicense` returns `isUnlocked: false` when no license**: When a component calls `useLicense('apple_contacts')` and no valid license is stored, `isUnlocked` returns `false`.

6. **`useLicense` returns `isUnlocked: true` when feature is entitled**: When a component calls `useLicense('apple_contacts')` and a valid license with `apple_contacts` entitlement is stored, `isUnlocked` returns `true`.

7. **Reactive update on license activation**: When the `license:status-changed` IPC event is broadcast (after license verify or remove), all components using `useLicense()` re-render immediately, `<PremiumGate>` overlays unmount for newly-entitled features, and no app restart is required.

8. **Per-feature marketing copy**: When `<PremiumGate>` renders for different features (`apple_contacts`, `linkedin`, `gmail_full`, `external_llm`), each instance shows unique marketing copy loaded from `premium.gate.<feature>.*` i18n keys.

9. **LicenseContext provides global license state**: A `LicenseProvider` wraps the app, provides `licenseStatus` via context, subscribes once to `license:status-changed`, and calls `window.kg.license.status()` on mount to hydrate initial state.

10. **i18n compliance**: All `<PremiumGate>` strings use `useTranslation()` with keys under `premium.gate.*`. No hardcoded user-facing text.

## Tasks / Subtasks

- [ ] Task 1: Add `license:status-changed` to `VALID_EVENT_CHANNELS` in preload (AC: 7, 9)
  - [ ] 1.1: In `src/main/preload.ts`, add `'license:status-changed'` to the `VALID_EVENT_CHANNELS` Set (around line 69-86)
  - [ ] 1.2: No other preload changes needed — `window.kg.license.*` methods were added in Story 24-2

- [ ] Task 2: Add `license:status-changed` emission to LicenseService (AC: 7)
  - [ ] 2.1: In `src/electron/handlers/migrated/licenseHandlers.ts`, after a successful `license:verify` or `license:remove` call, emit the `license:status-changed` event to all renderer windows using `BrowserWindow.getAllWindows().forEach(w => w.webContents.send('license:status-changed', result.data))`
  - [ ] 2.2: Emit `LicenseStatus` shape: `{ type: 'free' | 'premium', payload?: LicensePayload }`

- [ ] Task 3: Create LicenseContext (AC: 9, 7)
  - [ ] 3.1: Create `src/renderer/src/contexts/LicenseContext.tsx`
  - [ ] 3.2: Define `LicenseContextType`: `{ licenseStatus: LicenseStatus | null }`
  - [ ] 3.3: `LicenseProvider` subscribes to `license:status-changed` via `window.kg.on(...)` in `useEffect` with cleanup, calls `window.kg.license.status()` on mount to hydrate
  - [ ] 3.4: Export `useLicenseContext()` hook (throws if used outside provider)

- [ ] Task 4: Create `useLicense` hook (AC: 5, 6, 7)
  - [ ] 4.1: Create `src/renderer/src/hooks/app/useLicense.ts`
  - [ ] 4.2: Signature: `useLicense(feature: string): { isUnlocked: boolean; licenseStatus: LicenseStatus | null }`
  - [ ] 4.3: Consumes `LicenseContext` via `useLicenseContext()`; derives `isUnlocked` by checking `licenseStatus.type === 'premium' && licenseStatus.payload?.features.includes(feature)`
  - [ ] 4.4: Export from hooks barrel `src/renderer/src/hooks/index.ts`

- [ ] Task 5: Add i18n keys (AC: 8, 10)
  - [ ] 5.1: Add `premium.gate.*` keys to `src/renderer/src/i18n/locales/en.json` — see Dev Notes for complete key list
  - [ ] 5.2: Add matching keys to `src/renderer/src/i18n/locales/fr.json`

- [ ] Task 6: Create `PremiumGate` component (AC: 1, 2, 3, 4, 8, 10)
  - [ ] 6.1: Create `src/renderer/src/components/common/PremiumGate.tsx`
  - [ ] 6.2: Props: `{ feature: string; children: ReactNode }`
  - [ ] 6.3: Call `useLicense(feature)` — if `isUnlocked`, render children as-is
  - [ ] 6.4: If locked: render `children` (greyed/blurred) with an absolutely-positioned overlay on top
  - [ ] 6.5: Overlay content: feature title + description from `premium.gate.<feature>.title` / `.description`, "Purchase Premium" `<Button>` + "I have a license" `<button>` link
  - [ ] 6.6: "Purchase Premium" calls `window.kg.system.openExternal(url)` — fetch user email from `window.kg.user.getProfile()`, append `?email=<email>` if set. Purchase URL is `https://buy.personalflow.app` (placeholder — use i18n key `premium.purchaseUrl` or a constant)
  - [ ] 6.7: "I have a license" uses `useNavigate()` to navigate to `/settings?tab=license`
  - [ ] 6.8: Accessibility: `role="region"` with `aria-label={t('premium.gate.lockedRegionLabel', { feature: featureTitle })}`, both CTAs keyboard-focusable, NO `tabIndex={-1}` on focusable children, NO focus trap
  - [ ] 6.9: Export from `src/renderer/src/components/common/index.ts` (or create barrel if it doesn't exist)

- [ ] Task 7: Wire `LicenseProvider` into app root (AC: 9)
  - [ ] 7.1: Find the root provider tree — likely `src/renderer/src/App.tsx` or `src/renderer/src/providers/index.tsx`
  - [ ] 7.2: Import `LicenseProvider` and wrap the app tree with it (inside `ServiceReadinessGate` or similar, after services are ready)

- [ ] Task 8: Unit tests for `useLicense` hook (AC: 5, 6, 7)
  - [ ] 8.1: Create `tests/unit/hooks/useLicense.test.tsx`
  - [ ] 8.2: Test: returns `isUnlocked: false` when licenseStatus is null
  - [ ] 8.3: Test: returns `isUnlocked: false` when `type === 'free'`
  - [ ] 8.4: Test: returns `isUnlocked: true` when `type === 'premium'` and feature is in `payload.features`
  - [ ] 8.5: Test: returns `isUnlocked: false` when `type === 'premium'` but feature NOT in `payload.features`
  - [ ] 8.6: Test: re-renders when `LicenseContext` value changes (simulating `license:status-changed` event)

- [ ] Task 9: Unit tests for `PremiumGate` component (AC: 1, 2, 3, 4, 8)
  - [ ] 9.1: Create `tests/unit/components/common/PremiumGate.test.tsx`
  - [ ] 9.2: Test: renders children directly when feature is unlocked (no overlay)
  - [ ] 9.3: Test: renders overlay when feature is locked — shows feature title, description, purchase button, license link
  - [ ] 9.4: Test: "Purchase Premium" button calls `window.kg.system.openExternal` with correct URL
  - [ ] 9.5: Test: "I have a license" link calls `navigate('/settings?tab=license')`
  - [ ] 9.6: Test: overlay has `aria-label` containing feature name
  - [ ] 9.7: Test: each feature renders unique copy (apple_contacts vs linkedin)

## Dev Notes

### Architecture Patterns

**Backend snake_case / Frontend camelCase**: IPC params are `snake_case`; React props/state are `camelCase`. The preload bridge adapts.

**IPC Event Subscription Pattern** (from `useUpdateNotification.ts`):

```typescript
useEffect(() => {
  const cleanup = window.kg.on(
    'license:status-changed',
    (data: LicenseStatus) => {
      setLicenseStatus(data);
    }
  );
  return () => cleanup();
}, []);
```

`window.kg.on` returns an unsubscribe function directly. The `cleanups.push(fn)` pattern from `useUpdateNotification.ts` is also valid for multiple subscriptions.

**`window.kg.on` requires VALID_EVENT_CHANNELS**: The preload validates channels against a Set. `license:status-changed` is NOT yet in this Set — Task 1.1 must add it. Without this, `window.kg.on('license:status-changed', ...)` silently does nothing.

**`useTranslation()` import**: Always import from `'../../../hooks'` (the project barrel), NEVER from `'react-i18next'` directly.

**`useNavigate`** is available from `react-router-dom`. The settings navigation pattern: `navigate('/settings?tab=license')` — or check how existing code routes to settings tabs (look for existing `navigate('/settings')` usages).

### LicenseContext Pattern

Follow `src/renderer/src/contexts/ConfirmationModalContext.tsx` as the reference:

```typescript
// LicenseContext.tsx
import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface LicenseContextType {
  licenseStatus: LicenseStatus | null;
}

const LicenseContext = createContext<LicenseContextType | undefined>(undefined);

export const useLicenseContext = () => {
  const context = useContext(LicenseContext);
  if (!context) {
    throw new Error('useLicenseContext must be used within a LicenseProvider');
  }
  return context;
};

export const LicenseProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null);

  useEffect(() => {
    // Hydrate on mount
    window.kg.license.status().then((result) => {
      if (result.success) setLicenseStatus(result.data);
    });

    // Subscribe to changes
    const cleanup = window.kg.on('license:status-changed', (data: LicenseStatus) => {
      setLicenseStatus(data);
    });
    return () => cleanup();
  }, []);

  return (
    <LicenseContext.Provider value={{ licenseStatus }}>
      {children}
    </LicenseContext.Provider>
  );
};
```

### `useLicense` Hook Pattern

```typescript
// useLicense.ts
import { useLicenseContext } from '../../contexts/LicenseContext';

export function useLicense(feature: string): {
  isUnlocked: boolean;
  licenseStatus: LicenseStatus | null;
} {
  const { licenseStatus } = useLicenseContext();
  const isUnlocked =
    licenseStatus?.type === 'premium' &&
    (licenseStatus.payload?.features.includes(feature) ?? false);
  return { isUnlocked, licenseStatus };
}
```

### PremiumGate Component Structure

```
PremiumGate
├── if isUnlocked → render children as-is
└── if locked → wrapper div (relative position)
    ├── children (blurred/dimmed, pointer-events: none)
    └── overlay div (absolute inset-0, backdrop, centered content)
        ├── feature icon (Star or Lock from lucide-react)
        ├── feature title (premium.gate.<feature>.title)
        ├── feature description (premium.gate.<feature>.description)
        ├── <Button> "Purchase Premium" → openExternal
        └── <button> "I have a license" → navigate to settings
```

**shadcn/ui components to use**: `Button`, `Badge` — from `'../../../ui'`. Use `Card` for the overlay content box if needed.

**Icons**: `Lock`, `Star`, `ExternalLink` from `lucide-react`.

**CSS approach**: Tailwind classes for the overlay:

```tsx
<div className="relative">
  <div className={cn(!isUnlocked && 'blur-sm pointer-events-none select-none')}>
    {children}
  </div>
  {!isUnlocked && (
    <div
      className="absolute inset-0 bg-background/80 backdrop-blur-sm flex flex-col items-center justify-center gap-4 rounded-lg p-6 z-10"
      role="region"
      aria-label={t('premium.gate.lockedRegionLabel')}
    >
      {/* overlay content */}
    </div>
  )}
</div>
```

### Emitting `license:status-changed` from IPC Handlers

In `src/electron/handlers/migrated/licenseHandlers.ts`, after verify and remove succeed:

```typescript
import { BrowserWindow } from 'electron';

// After successful verify:
const statusResult = await licenseService.getStatus();
BrowserWindow.getAllWindows().forEach((win) => {
  win.webContents.send(
    'license:status-changed',
    statusResult.data ?? { type: 'free' }
  );
});

// After successful remove:
BrowserWindow.getAllWindows().forEach((win) => {
  win.webContents.send('license:status-changed', { type: 'free' });
});
```

**NOTE**: This requires Story 24-1 to be implemented first (LicenseService + licenseHandlers.ts must exist). Story 24-2 (preload + LicensePanel) must also be complete for `window.kg.license.*` to exist.

### LicenseStatus and PremiumFeature Types (from Story 24-1)

These types are defined in `src/types/license.ts` (created by Story 24-1):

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

enum PremiumFeature {
  APPLE_CONTACTS = 'apple_contacts',
  LINKEDIN = 'linkedin',
  GMAIL_FULL = 'gmail_full',
  EXTERNAL_LLM = 'external_llm',
}
```

Import types as: `import type { LicenseStatus } from '../../../../types/license';`

### i18n Keys Required

Add to `en.json` under `"premium"` (new top-level key):

```json
"premium": {
  "purchaseUrl": "https://buy.personalflow.app",
  "gate": {
    "lockedRegionLabel": "Premium feature — upgrade to unlock",
    "purchaseButton": "Purchase Premium",
    "licenseLink": "I have a license",
    "apple_contacts": {
      "title": "Apple Contacts Sync",
      "description": "Import and sync contacts from your macOS Contacts app. Keep your address book in sync automatically."
    },
    "linkedin": {
      "title": "LinkedIn Enrichment",
      "description": "Enrich contacts with LinkedIn profile data including job titles, companies, and career history."
    },
    "gmail_full": {
      "title": "Gmail Full Sync",
      "description": "Discover all contacts from your complete email history, not just recent messages."
    },
    "external_llm": {
      "title": "External AI (Ollama)",
      "description": "Use Ollama or cloud AI for enhanced entity extraction and relationship intelligence."
    }
  }
}
```

**FR (fr.json)** — French translations:

```json
"premium": {
  "purchaseUrl": "https://buy.personalflow.app",
  "gate": {
    "lockedRegionLabel": "Fonctionnalité premium — mettez à niveau pour débloquer",
    "purchaseButton": "Acheter Premium",
    "licenseLink": "J'ai une licence",
    "apple_contacts": {
      "title": "Synchronisation Apple Contacts",
      "description": "Importez et synchronisez les contacts depuis votre application Contacts macOS. Gardez votre carnet d'adresses synchronisé automatiquement."
    },
    "linkedin": {
      "title": "Enrichissement LinkedIn",
      "description": "Enrichissez les contacts avec des données de profil LinkedIn, y compris les titres de poste, les entreprises et l'historique de carrière."
    },
    "gmail_full": {
      "title": "Synchronisation Gmail complète",
      "description": "Découvrez tous les contacts de l'intégralité de votre historique d'e-mails, pas seulement les messages récents."
    },
    "external_llm": {
      "title": "IA externe (Ollama)",
      "description": "Utilisez Ollama ou une IA cloud pour une extraction d'entités et une intelligence relationnelle améliorées."
    }
  }
}
```

### `window.kg.system.openExternal` — Check Before Using

Verify the `system` API in preload has `openExternal`. If not, use `window.kg.invoke('system:open-external', { url })` pattern. Search `src/main/preload.ts` for `openExternal` or `shell`.

### App Provider Tree

Find the root provider location:

```bash
# Look for where existing providers are composed
grep -r "ConfirmationModalProvider" src/renderer/src/ --include="*.tsx"
```

Add `LicenseProvider` in the same location. `LicenseProvider` should be OUTSIDE `ConfirmationModalProvider` (it has no modal to render). It can wrap the entire app tree as it just provides state.

### Testing Approach

**Test setup**: `@vitest-environment happy-dom` at top of test file.

**Mock `window.kg.license`** (same pattern as LicensePanel tests from Story 24-2):

```typescript
const mockLicense = {
  verify: vi.fn(),
  status: vi.fn().mockResolvedValue({ success: true, data: { type: 'free' } }),
  remove: vi.fn(),
};
const mockKgOn = vi.fn().mockReturnValue(() => {}); // returns unsubscribe fn

beforeEach(() => {
  (window.kg as any).license = mockLicense;
  (window.kg as any).on = mockKgOn;
});
```

**Test LicenseContext reactivity**: Render a component consuming `useLicense`, then call the captured `license:status-changed` callback manually, then assert state updates.

**Add i18n keys to `tests/setup/i18n-setup.ts`** (or `vitest.setup.ts` resources) under `premium.gate.*` — per project convention, all translation keys used in tests must be registered in the test setup.

**`window.kg.user.getProfile()`** for email pre-fill: mock as `vi.fn().mockResolvedValue({ success: true, data: { email: 'test@example.com' } })`.

**`useNavigate` mock**: In tests, `vi.mock('react-router-dom', () => ({ ...actual, useNavigate: () => mockNavigate }))`.

### Project Structure Notes

| File                                                 | Action | Notes                                                                  |
| ---------------------------------------------------- | ------ | ---------------------------------------------------------------------- |
| `src/main/preload.ts`                                | Modify | Add `'license:status-changed'` to `VALID_EVENT_CHANNELS` Set           |
| `src/electron/handlers/migrated/licenseHandlers.ts`  | Modify | Add `BrowserWindow.getAllWindows()` event emission after verify/remove |
| `src/renderer/src/contexts/LicenseContext.tsx`       | Create | New context following `ConfirmationModalContext.tsx` pattern           |
| `src/renderer/src/hooks/app/useLicense.ts`           | Create | Thin hook consuming LicenseContext                                     |
| `src/renderer/src/hooks/index.ts`                    | Modify | Export `useLicense`                                                    |
| `src/renderer/src/components/common/PremiumGate.tsx` | Create | Overlay component                                                      |
| `src/renderer/src/i18n/locales/en.json`              | Modify | Add `premium.gate.*` keys (new top-level `premium` section)            |
| `src/renderer/src/i18n/locales/fr.json`              | Modify | Same keys in French                                                    |
| `src/renderer/src/App.tsx` (or root provider file)   | Modify | Wrap with `LicenseProvider`                                            |
| `tests/unit/hooks/useLicense.test.tsx`               | Create | Hook tests                                                             |
| `tests/unit/components/common/PremiumGate.test.tsx`  | Create | Component tests                                                        |

**Do NOT modify**:

- `src/types/license.ts` — types defined in Story 24-1, import only
- `src/services/kg/LicenseService.ts` — service defined in Story 24-1
- `src/renderer/src/components/settings/panels/LicensePanel.tsx` — defined in Story 24-2
- `src/renderer/src/pages/settings/SettingsTabs.tsx` — already updated in Story 24-2

### Dependencies

**This story requires Stories 24-1 and 24-2 to be complete** before implementation:

- Story 24-1: `src/types/license.ts` (types), `src/services/kg/LicenseService.ts`, `src/electron/handlers/migrated/licenseHandlers.ts` — must exist
- Story 24-2: `window.kg.license.*` preload methods — must be exposed

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-24-premium-feature-licensing.md#Epic 24] — FR80-FR82, FR86 requirements
- [Source: _bmad-output/planning-artifacts/epics/epic-24-premium-feature-licensing.md#Story 24.3] — Story ACs and tasks
- [Source: _bmad-output/implementation-artifacts/24-1-license-types-verification-service-and-ipc-handlers.md] — LicenseStatus type, PremiumFeature enum, IPC handlers
- [Source: _bmad-output/implementation-artifacts/24-2-license-settings-panel.md] — preload licenseAPI pattern, window.kg.license.\*
- [Source: src/main/preload.ts] — VALID_EVENT_CHANNELS Set (add license:status-changed), window.kg.on pattern
- [Source: src/renderer/src/contexts/ConfirmationModalContext.tsx] — Context + Provider pattern to follow
- [Source: src/renderer/src/hooks/app/useUpdateNotification.ts] — window.kg.on subscription + cleanup pattern
- [Source: CLAUDE.md] — Naming conventions, i18n rules, accessibility checklist

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

### Completion Notes List

### File List
