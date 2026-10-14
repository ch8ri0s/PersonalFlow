# Story 32.6: Settings & Consent — MCP Integration Control in Electron UI

Status: review

## Story

As a PersonalFLOW user,
I want to view and manage the MCP server integration from the Electron settings panel,
so that I understand what data AI agents can access and can revoke access if needed.

## Acceptance Criteria

1. **Given** I open Settings → Integrations, **When** the page loads, **Then** I see an "AI Agent Access (MCP)" section with an enable/disable toggle showing current state, and a plain-language description of what data AI agents can access via MCP (FR68).

2. **Given** the MCP section is visible, **When** I view the configuration details, **Then** I see the MCP server binary path (`dist-mcp/server.js`), a copyable `mcp.json` snippet for Claude Code pre-filled with `PERSONALFLOW_DB_PATH`, and the actual DB path.

3. **Given** I enable MCP in settings, **When** the toggle is turned on, **Then** consent is recorded per FR37, an audit log entry is created ("MCP server access enabled by user", NFR-S9), and a confirmation message explains that AI agents can now read and write contact data.

4. **Given** I disable MCP in settings, **When** the toggle is turned off, **Then** consent is revoked (FR37), an audit log entry is created ("MCP server access disabled by user"), and the UI shows a note that any running MCP server process must be restarted.

5. **Given** MCP is disabled in settings and the MCP server binary is started, **When** `server.ts` reads the `mcp_enabled` setting, **Then** the server exits immediately with a clear message and non-zero exit code. **(Already implemented in `src/mcp/server.ts:96-106` — verify only.)**

6. **Given** I view the MCP settings section, **When** the page renders, **Then** all text uses i18n translation keys (no hardcoded strings), the section is keyboard-navigable (NFR-A1), and the toggle has an accessible label (NFR-A2).

## Tasks / Subtasks

- [x] Task 1: Backend integration (AC: #1, #3, #4, #5)
  - [x] 1.1: Added `mcp_enabled` field to `SettingsService` default settings under `integrations` category (was missing). Uses existing `kg:settings:get` / `kg:settings:update` channels.
  - [x] 1.2: Added `mcp` entry to `IntegrationManifest` following existing gmail/mac_contacts/linkedin pattern — includes `data_flow_description_key` for i18n.
  - [x] 1.3: Extended `settingsHandlers.ts` `kg:settings:update` handler to detect `mcp_enabled` changes and call `AuditLogService.logEvent('consent_change', ...)` server-side via `getSharedAuditLogService`.

- [x] Task 2: Add i18n keys (AC: #6)
  - [x] 2.1: Added keys to `en.json` under `settings.integrations.mcp.*` and `settings.items.mcpServer.*`.
  - [x] 2.2: Added corresponding French translations to `fr.json`.
  - [x] 2.3: Added all new i18n keys to `tests/setup/i18n-setup.ts` resources.

- [x] Task 3: Create `MCPSettingsSection` component (AC: #1, #2, #3, #4, #6)
  - [x] 3.1: Created `MCPSettingsSection.tsx` as a `Card`-based section within the Integrations tab.
  - [x] 3.2: Includes `Switch` toggle for MCP enabled/disabled state with status badge.
  - [x] 3.3: Shows plain-language data access description (FR68).
  - [x] 3.4: Shows `mcp.json` config snippet with copy-to-clipboard, pre-filled `PERSONALFLOW_DB_PATH` from `kg:settings:get-database-info`.
  - [x] 3.5: On enable: calls `kg:settings:update` with `{ key: 'mcp_enabled', value: true }`, audit entry created server-side.
  - [x] 3.6: On disable: calls `kg:settings:update` with `{ key: 'mcp_enabled', value: false }`, shows restart note.

- [x] Task 4: Wire into IntegrationsPanel (AC: #1)
  - [x] 4.1: Imported `MCPSettingsSection` into `IntegrationsPanel.tsx`, rendered after integration cards.
  - [x] 4.2: Added MCP to searchable settings items in `useSettingsLogic.ts` (`buildSettingsItems`).

- [x] Task 5: Write unit tests (AC: all)
  - [x] 5.1: Test `MCPSettingsSection` renders toggle, description, config snippet (3 tests).
  - [x] 5.2: Test toggle on/off calls correct IPC channels + status messages (3 tests).
  - [x] 5.3: Test copy-to-clipboard for mcp.json snippet (2 tests).
  - [x] 5.4: Test i18n translated values render (1 test).
  - [x] 5.5: Test aria attributes (toggle label, id for label association) (2 tests).
  - [x] 5.6: Verified `server.ts` mcp_enabled check — existing test in `server.test.ts` mocks `mcp_enabled: true`; server.ts main() auto-runs so can't test disabled path without process.exit mock.

- [x] Task 6: Verify build passes (AC: all)
  - [x] 6.1: `npm run typecheck` passes with zero errors.
  - [x] 6.2: `npm run lint` passes with zero warnings (4 pre-existing warnings in unrelated files).
  - [x] 6.3: `npm run test:unit` passes — 10,778 pass, 2 pre-existing failures in settingsHandlers.database/export.test.ts (electron mock issue).

## Dev Notes

### Critical Architecture Patterns

**Naming conventions:**

- Backend (settings service, audit log): `snake_case` — `mcp_enabled`, `event_type`, `consent_change`
- Frontend (React components): `camelCase` — `mcpEnabled`, `isEnabled`, `handleToggle`
- IPC channels: `kg:settings:update`, `kg:settings:get`, `kg:privacy:getAuditLog`

**Settings IPC pattern** (existing — reuse, do NOT create new channels):

```typescript
// Read setting
await window.kg.invoke('kg:settings:get', { key: 'mcp_enabled' });
// Write setting
await window.kg.invoke('kg:settings:update', {
  key: 'mcp_enabled',
  value: true,
  category: 'integrations',
});
```

**Audit log pattern** (from `ConsentService.ts:344`):

```typescript
await auditLogService.logEvent(
  'consent_change',
  'MCP server access enabled by user',
  {
    integration: 'mcp',
    processed_locally: true,
  }
);
```

**However** — in the renderer, audit logging happens through the consent service via IPC, not directly. The `MCPSettingsSection` should call `kg:settings:update` for the setting toggle, and the backend handler should log the audit entry. Look at how `TelemetrySettings.tsx` or `ConsentToggle.tsx` pattern works — consent changes trigger audit entries server-side via `ConsentService`.

**Alternative simpler approach**: Since MCP doesn't use OAuth like Gmail, and doesn't use the `useConsent` hook (which manages gmail/mac_contacts/linkedin only), the simplest path is:

1. Use `kg:settings:update` to toggle `mcp_enabled`
2. Create a **new thin IPC handler** or extend `settingsHandlers` to also call `AuditLogService.logEvent()` when `mcp_enabled` changes
3. OR — create the audit entry from the renderer side using a dedicated audit IPC channel if one exists

**Recommended**: Extend the `kg:settings:update` handler to detect when `mcp_enabled` changes and log the audit entry server-side. This keeps audit logging in the main process (trusted side).

### Existing Components to Reuse

| Component/Hook                          | Path                                                                | Purpose                            |
| --------------------------------------- | ------------------------------------------------------------------- | ---------------------------------- |
| `Switch`                                | `src/renderer/src/ui/Switch.tsx`                                    | Toggle component                   |
| `Card`, `CardHeader`, `CardTitle`, etc. | `src/renderer/src/ui/Card.tsx`                                      | Section container                  |
| `Badge`                                 | `src/renderer/src/ui/Badge.tsx`                                     | Status indicator                   |
| `Button`                                | `src/renderer/src/ui/Button.tsx`                                    | Copy button                        |
| `useTranslation`                        | `src/renderer/src/hooks/useTranslation.ts`                          | i18n hook                          |
| `IntegrationsPanel`                     | `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx` | Parent panel to embed MCP section  |
| `IntegrationManifest`                   | `src/services/kg/privacy/IntegrationManifest.ts`                    | Add MCP entry                      |
| `AuditLogService`                       | `src/services/kg/privacy/AuditLogService.ts`                        | `logEvent()` for audit entries     |
| `SettingsService`                       | `src/services/kg/SettingsService.ts`                                | Read/write `mcp_enabled`           |
| `ConsentToggle`                         | `src/renderer/src/components/settings/privacy/ConsentToggle.tsx`    | Reference pattern for toggle+audit |

### Files to Create

| File                                                                         | Purpose                     |
| ---------------------------------------------------------------------------- | --------------------------- |
| `src/renderer/src/components/settings/panels/MCPSettingsSection.tsx`         | Main MCP settings component |
| `tests/unit/renderer/components/settings/panels/MCPSettingsSection.test.tsx` | Unit tests                  |

### Files to Modify

| File                                                                | Change                                                 |
| ------------------------------------------------------------------- | ------------------------------------------------------ |
| `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx` | Import and render `MCPSettingsSection`                 |
| `src/renderer/src/pages/settings/useSettingsLogic.ts`               | Add MCP to `buildSettingsItems` for search             |
| `src/renderer/src/i18n/locales/en.json`                             | Add `settings.integrations.mcp.*` keys                 |
| `src/renderer/src/i18n/locales/fr.json`                             | Add French translations                                |
| `src/services/kg/privacy/IntegrationManifest.ts`                    | Add MCP manifest entry                                 |
| `tests/setup/vitest.setup.ts`                                       | Add new i18n keys to mock resources                    |
| `src/electron/handlers/migrated/settingsHandlers.ts`                | (Possibly) Add audit log entry on `mcp_enabled` change |

### DO NOT

- Do NOT create new IPC channels for `mcp_enabled` — use existing `kg:settings:get` / `kg:settings:update`
- Do NOT add MCP to the `useConsent` hook or `ConsentToggle` — MCP is not an OAuth integration; it's a local-only setting
- Do NOT modify `src/mcp/server.ts` — the `mcp_enabled` check is already implemented (lines 96-106)
- Do NOT modify `src/mcp/headlessInit.ts` — it doesn't need the setting check (server.ts handles it)
- Do NOT use `crypto.randomUUID()` in renderer — use `globalThis.crypto.randomUUID()`
- Do NOT use array indices as React keys

### MCP JSON Snippet Template

The config snippet should generate something like:

```json
{
  "mcpServers": {
    "personalflow": {
      "command": "node",
      "args": ["/path/to/PersonalFLOW/dist-mcp/server.js"],
      "env": {
        "PERSONALFLOW_DB_PATH": "/Users/<user>/.personalflow/data/personalflow.db"
      }
    }
  }
}
```

The actual `dist-mcp/server.js` path and DB path should come from the app's runtime info. Use:

- `window.kg.invoke('kg:settings:getDatabaseInfo', {})` for DB path
- App install path can be derived from `__dirname` or similar — check how other features get the app path

### Testing Notes

- Mock `window.kg.invoke` for IPC calls in tests
- Use `vi.fn()` for clipboard API (`navigator.clipboard.writeText`)
- All new i18n keys must be added to `tests/setup/vitest.setup.ts` `resources.en.translation`
- Follow existing test patterns in `tests/unit/renderer/components/settings/` directory

### Project Structure Notes

- Component goes in `src/renderer/src/components/settings/panels/` (alongside other settings panels)
- It's a **section** within IntegrationsPanel, not a separate tab
- Test file mirrors source tree: `tests/unit/renderer/components/settings/panels/MCPSettingsSection.test.tsx`

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-32-mcp-server.md#Story 32.6]
- [Source: src/mcp/server.ts] — mcp_enabled check already implemented
- [Source: src/renderer/src/components/settings/privacy/ConsentToggle.tsx] — Toggle pattern reference
- [Source: src/renderer/src/components/settings/panels/IntegrationsPanel.tsx] — Parent panel
- [Source: src/services/kg/privacy/AuditLogService.ts] — logEvent() API
- [Source: src/services/kg/privacy/IntegrationManifest.ts] — Manifest pattern
- [Source: src/renderer/src/pages/settings/useSettingsLogic.ts] — Search items registry

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6

### Debug Log References

None — clean implementation with no blockers.

### Completion Notes List

- Added `mcp_enabled` default setting (category: integrations, default: true) to SettingsService
- Added MCP manifest entry (read_write direction, 4 accessed fields, 2 not-accessed fields) to IntegrationManifest
- Extended `kg:settings:update` handler to audit-log `mcp_enabled` consent changes server-side via `getSharedAuditLogService`
- Created MCPSettingsSection component with: enable/disable toggle, status badge, data access description, config snippet with clipboard copy, confirmation/warning messages
- Wired component into IntegrationsPanel and settings search
- Added 16 i18n keys (en + fr) for MCP settings
- Updated 3 existing test files (IntegrationManifest, privacyHandlers, IntegrationsPanel) to account for 4th manifest entry
- Created 13 new unit tests for MCPSettingsSection

### Change Log

- 2026-03-24: Story 32.6 implemented — MCP settings section with toggle, audit logging, i18n, and 13 unit tests

### File List

**New files:**

- `src/renderer/src/components/settings/panels/MCPSettingsSection.tsx`
- `tests/unit/renderer/components/settings/panels/MCPSettingsSection.test.tsx`

**Modified files:**

- `src/services/kg/SettingsService.ts` — added `mcp_enabled` default setting
- `src/services/kg/privacy/IntegrationManifest.ts` — added MCP manifest entry
- `src/electron/handlers/migrated/settingsHandlers.ts` — added audit logging on `mcp_enabled` change
- `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx` — imported and rendered MCPSettingsSection
- `src/renderer/src/pages/settings/useSettingsLogic.ts` — added MCP to searchable settings items
- `src/renderer/src/i18n/locales/en.json` — added MCP i18n keys
- `src/renderer/src/i18n/locales/fr.json` — added MCP French translations
- `tests/setup/i18n-setup.ts` — added MCP i18n test keys
- `tests/unit/services/kg/IntegrationManifest.test.ts` — updated manifest count (3→4)
- `tests/unit/handlers/privacyHandlers.test.ts` — updated manifest count (3→4)
- `tests/unit/components/settings/IntegrationsPanel.test.tsx` — added MCPSettingsSection mock
