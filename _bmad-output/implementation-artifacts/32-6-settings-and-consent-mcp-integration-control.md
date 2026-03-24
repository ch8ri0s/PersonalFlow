# Story 32.6: Settings & Consent — MCP Integration Control in Electron UI

Status: ready-for-dev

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

- [ ] Task 1: Backend integration (AC: #1, #3, #4, #5)
  - [ ] 1.1: Verify `mcp_enabled` field exists in `SettingsService` default settings under `integrations` (already present as `integrations.mcp_enabled: true`). Use via `kg:settings:get` / `kg:settings:update` (existing channels). **No schema changes needed.**
  - [ ] 1.2: Add `mcp` entry to `IntegrationManifest` (`src/services/kg/privacy/IntegrationManifest.ts`) following existing gmail/mac_contacts/linkedin pattern — include `data_flow_description_key` for i18n.
  - [ ] 1.3: Add audit log entry on `mcp_enabled` toggle — extend `settingsHandlers.ts` or create a thin wrapper that calls `AuditLogService.logEvent('consent_change', ...)` when `mcp_enabled` changes.

- [ ] Task 2: Add i18n keys (AC: #6)
  - [ ] 2.1: Add keys to `src/renderer/src/i18n/locales/en.json` under `settings.integrations.mcp.*` (title, description, dataAccess, enableConfirmation, disableNote, configTitle, binaryPath, dbPath, mcpJsonTitle, mcpJsonHint, copyButton, copiedMessage) and `settings.mcp.*` for consent labels.
  - [ ] 2.2: Add corresponding keys to `src/renderer/src/i18n/locales/fr.json`.
  - [ ] 2.3: Add all new i18n keys to `tests/setup/vitest.setup.ts` resources.

- [ ] Task 3: Create `MCPSettingsSection` component (AC: #1, #2, #3, #4, #6)
  - [ ] 3.1: Create `src/renderer/src/components/settings/panels/MCPSettingsSection.tsx` as a `Card`-based section (not a full panel — it's a section **within** the Integrations tab).
  - [ ] 3.2: Include toggle (`Switch` from `../../ui`) for MCP enabled/disabled state.
  - [ ] 3.3: Show plain-language data access description (FR68) — what AI agents can read/write.
  - [ ] 3.4: Show `mcp.json` config snippet with copy-to-clipboard functionality (pre-filled `PERSONALFLOW_DB_PATH` using actual DB path from `kg:settings:getDatabaseInfo`).
  - [ ] 3.5: On enable: call `kg:settings:update` with `{ key: 'mcp_enabled', value: true }`, create audit entry via `AuditLogService.logEvent('consent_change', ...)`.
  - [ ] 3.6: On disable: call `kg:settings:update` with `{ key: 'mcp_enabled', value: false }`, create audit entry, show restart note.

- [ ] Task 4: Wire into IntegrationsPanel (AC: #1)
  - [ ] 4.1: Import `MCPSettingsSection` into `IntegrationsPanel.tsx` and render it after the existing integration cards.
  - [ ] 4.2: Add MCP to searchable settings items in `useSettingsLogic.ts` (`buildSettingsItems`) so Settings search finds it.

- [ ] Task 5: Write unit tests (AC: all)
  - [ ] 5.1: Test `MCPSettingsSection` renders toggle, description, config snippet.
  - [ ] 5.2: Test toggle on/off calls correct IPC channels.
  - [ ] 5.3: Test copy-to-clipboard for mcp.json snippet.
  - [ ] 5.4: Test i18n keys render (no raw strings).
  - [ ] 5.5: Test aria attributes (toggle label, keyboard navigability).
  - [ ] 5.6: Verify `server.ts` mcp_enabled check (existing logic, verify test coverage exists in `tests/unit/mcp/server.test.ts`).

- [ ] Task 6: Verify build passes (AC: all)
  - [ ] 6.1: `npm run typecheck` passes with zero errors.
  - [ ] 6.2: `npm run lint` passes with zero warnings.
  - [ ] 6.3: `npm run test:unit` passes.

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

- [Source: _bmad-output/planning-artifacts/epics.md#Story 32.6]
- [Source: src/mcp/server.ts] — mcp_enabled check already implemented
- [Source: src/renderer/src/components/settings/privacy/ConsentToggle.tsx] — Toggle pattern reference
- [Source: src/renderer/src/components/settings/panels/IntegrationsPanel.tsx] — Parent panel
- [Source: src/services/kg/privacy/AuditLogService.ts] — logEvent() API
- [Source: src/services/kg/privacy/IntegrationManifest.ts] — Manifest pattern
- [Source: src/renderer/src/pages/settings/useSettingsLogic.ts] — Search items registry

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
