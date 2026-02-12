# Story 7.1: Configure Application Preferences

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to configure language, theme, and display settings,
so that I can personalize the application to my preferences.

## Acceptance Criteria

**AC1: Theme Selection (Light/Dark/System)**
- **Given** I am on the Settings > General tab
- **When** I select Light, Dark, or System theme
- **Then** the UI immediately updates to reflect the new theme
- **And** the preference is persisted to the Knowledge Graph via `app.theme` setting
- **And** on restart, the saved theme is applied before first paint (no flash)

**AC2: Language Selection**
- **Given** I am on the Settings > General tab
- **When** I select a different language (English / Francais)
- **Then** all UI text updates immediately to the selected language
- **And** the preference is persisted via `app.language` setting AND localStorage (`personalflow-language`)
- **And** on restart, the saved language is loaded from KG settings

**AC3: Display Density (Comfortable/Compact)**
- **Given** I am on the Settings > General tab
- **When** I select Comfortable or Compact display density
- **Then** UI spacing adjusts accordingly via CSS variables
- **And** the preference is persisted via `app.displayDensity` setting

**AC4: Items Per Page Configuration**
- **Given** I am on the Settings > General tab
- **When** I change items per page for contacts/companies
- **Then** list views update to show the selected number of items
- **And** the preference is persisted via `app.contactsPerPage` / `app.companiesPerPage`

**AC5: Persistence Across Sessions**
- **Given** I have configured preferences
- **When** I restart the application
- **Then** all my preferences are retained (theme, language, density, pagination)
- **And** theme is applied before first paint (theme-init.js preload)

## Tasks / Subtasks

- [ ] Task 1: Add theme selector to GeneralSettingsPanel (AC: #1)
  - [ ] 1.1: Add theme radio group / segmented control (Light / Dark / System) to `GeneralSettingsPanel.tsx`
  - [ ] 1.2: Wire theme change to `useTheme` hook's `setThemeMode` + persist via `updateSetting('theme', value)`
  - [ ] 1.3: Ensure `useTheme` hook reads initial theme from KG settings (not just localStorage)
  - [ ] 1.4: Add i18n keys for theme options: `settings.theme`, `settings.themeLight`, `settings.themeDark`, `settings.themeSystem`

- [ ] Task 2: Consolidate theme persistence with KG settings (AC: #1, #5)
  - [ ] 2.1: Update `useTheme` hook to persist theme to KG via `useSettings.updateSetting('theme', mode)` in addition to localStorage
  - [ ] 2.2: On app load, read theme from KG settings and sync to localStorage + `useTheme`
  - [ ] 2.3: Verify `theme-init.js` (preload) still prevents flash by reading from localStorage (KG sync happens after)

- [ ] Task 3: Add display density setting (AC: #3)
  - [ ] 3.1: Add `app.displayDensity` to default settings in `SettingsService.initializeDefaultSettings()` (value: `'comfortable'`)
  - [ ] 3.2: Add `displayDensity` to `Settings` interface and `SETTING_KEY_MAP` in `useSettings.ts`
  - [ ] 3.3: Add density selector (Comfortable / Compact) to `GeneralSettingsPanel.tsx`
  - [ ] 3.4: Create CSS variables for density (e.g., `--density-spacing`, `--density-padding`) and toggle via `<html>` class or data attribute
  - [ ] 3.5: Add i18n keys: `settings.displayDensity`, `settings.comfortable`, `settings.compact`

- [ ] Task 4: Enhance GeneralSettingsPanel UI (AC: #1, #2, #3, #4)
  - [ ] 4.1: Reorganize panel layout: Theme section, Language section, Display section, Pagination section
  - [ ] 4.2: Add `DialogDescription` (sr-only) if panel is used in any modal context
  - [ ] 4.3: Ensure all interactive elements have accessible labels (`aria-label` / visible text)
  - [ ] 4.4: Add keyboard navigation support for theme/density selectors

- [ ] Task 5: Testing (AC: All)
  - [ ] 5.1: Unit test `GeneralSettingsPanel` renders all sections (theme, language, density, pagination)
  - [ ] 5.2: Unit test theme change calls `updateSetting` + `setThemeMode`
  - [ ] 5.3: Unit test language change calls `changeLanguage` + `updateSetting`
  - [ ] 5.4: Unit test display density change persists and toggles CSS class
  - [ ] 5.5: Unit test `useSettings` maps `app.theme` <-> `theme`, `app.displayDensity` <-> `displayDensity`
  - [ ] 5.6: Add i18n keys to `tests/setup/vitest.setup.ts` for all new translation keys

## Dev Notes

### Existing Infrastructure (DO NOT REINVENT)

**The settings infrastructure is already comprehensive. This story enhances the existing GeneralSettingsPanel, not creates a new one.**

| Component | Path | Purpose |
|-----------|------|---------|
| `SettingsService` | `src/services/kg/SettingsService.ts` | Backend settings CRUD via KG entities |
| `settingsHandlers` | `src/electron/handlers/migrated/settingsHandlers.ts` | IPC: `kg:settings:get`, `kg:settings:update`, `kg:settings:get-all` |
| `useSettings` hook | `src/renderer/src/hooks/app/useSettings.ts` | Frontend settings state + save/load |
| `useTheme` hook | `src/renderer/src/hooks/app/useTheme.ts` | Theme state + DOM class toggle |
| `ThemeManager` | `src/renderer/src/utils/themeManager.ts` | Singleton theme manager with event emitter |
| `theme-init.js` | `src/renderer/public/theme-init.js` | Pre-paint theme from localStorage (prevents flash) |
| `GeneralSettingsPanel` | `src/renderer/src/components/settings/panels/GeneralSettingsPanel.tsx` | Already has language + pagination selectors |
| `SettingsTabs` | `src/renderer/src/pages/settings/SettingsTabs.tsx` | Tab container with General, Privacy, Integrations, AI, Sync tabs |
| `i18n/index.ts` | `src/renderer/src/i18n/index.ts` | i18next setup with `changeLanguage()`, localStorage detection |

### Key Architecture Decisions

**Naming Conventions (CRITICAL):**
- Backend/Database: `snake_case` (e.g., `app.theme`, `app.display_density`)
- Frontend: `camelCase` (e.g., `theme`, `displayDensity`)
- `SETTING_KEY_MAP` in `useSettings.ts` handles the mapping

**Theme Persistence Chain:**
1. User selects theme -> `useTheme.setThemeMode()` toggles `dark` class on `<html>`
2. `useSettings.updateSetting('theme', mode)` persists to KG via IPC `kg:settings:update`
3. `localStorage.setItem('theme', mode)` for pre-paint loading
4. On restart: `theme-init.js` reads localStorage (instant), then KG settings loads and syncs

**Settings Storage Pattern:**
- Settings stored as `Setting` entity type in KG with `key`, `value`, `category` properties
- Default settings initialized in `SettingsService.initializeDefaultSettings()` -- add new defaults there
- The `useSettings` hook maps UI keys <-> backend keys via `SETTING_KEY_MAP` / `BACKEND_TO_UI_KEY_MAP`

**Existing Default Settings (already in SettingsService):**
- `app.theme` -> `'light'` (category: `ui`)
- `app.language` -> `'en'` (category: `ui`)
- `app.contactsPerPage` -> `20` (category: `ui`)
- `app.companiesPerPage` -> `20` (category: `ui`)
- `app.showColumnStats` -> `true` (category: `ui`)

### What Needs to Be Added

1. **Theme selector UI** in `GeneralSettingsPanel.tsx` (currently only has language + pagination)
2. **Display density** setting + UI + CSS variables
3. **Theme <-> KG sync** -- `useTheme` currently only uses localStorage, needs to also persist to KG
4. **New i18n keys** for theme options and density options in `en.json` / `fr.json`
5. **New default setting** `app.displayDensity` in `SettingsService.initializeDefaultSettings()`

### What Already Works (Don't Break)

- Language selection and `changeLanguage()` -- already functional
- Theme toggle via `useTheme` -- already toggles dark class
- Settings save/load via `useSettings` hook -- already maps keys
- `theme-init.js` preload -- prevents theme flash on startup
- `SettingsTabs` container with 6 tabs -- don't restructure

### Testing Standards

**Unit tests required (>80% coverage):**
- Use Vitest with happy-dom (renderer tests)
- Mock `window.kg.invoke` for IPC calls
- Add all new i18n keys to `tests/setup/vitest.setup.ts` `resources.en.translation`
- Use `role="tab"` + `aria-controls` queries (custom Tabs don't forward `data-testid`)

### Project Structure Notes

- Settings panels: `src/renderer/src/components/settings/panels/`
- Settings hooks: `src/renderer/src/hooks/app/`
- i18n locales: `src/renderer/src/i18n/locales/{en,fr}.json`
- Theme utilities: `src/renderer/src/utils/themeManager.ts`
- Preload theme: `src/renderer/public/theme-init.{js,ts}`

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story 7.1]
- [Source: _bmad-output/planning-artifacts/architecture.md#Zustand Store Pattern]
- [Source: _bmad-output/planning-artifacts/ux-design-specification.md#Theme toggle]
- [Source: src/services/kg/SettingsService.ts#initializeDefaultSettings]
- [Source: src/renderer/src/hooks/app/useSettings.ts#SETTING_KEY_MAP]
- [Source: src/renderer/src/hooks/app/useTheme.ts]
- [Source: src/renderer/src/components/settings/panels/GeneralSettingsPanel.tsx]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (claude-opus-4-6)

### Completion Notes List

- Story created with comprehensive existing infrastructure analysis
- All existing settings components documented to prevent reinvention
- Theme persistence chain fully mapped (localStorage + KG + preload)
- Display density is new feature -- requires new default setting, CSS variables, and UI
- All i18n considerations documented

### File List

_To be filled during implementation_
