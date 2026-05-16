# Story 46.7: Settings UI — Connection Card + Scan Progress UX

Status: draft

## Story

As a PersonalFLOW user,
I want a clear Outlook Web integration card in Settings that shows my connection status, when the last scan ran, and lets me trigger a scan or disconnect,
so that I have visibility and control over the Outlook contact discovery feature without needing to understand how it works technically.

**Epic context:** This is the user-facing story that makes the entire Epic 46 feature visible. All backend stories (46.1–46.6) work in the background — this story is the only user-visible surface until contact suggestions start appearing in the review UI (Epic 20). It mirrors the Gmail integration card pattern used in Settings › Integrations.

**Dependency:** Stories 46.1–46.6 must be merged. The settings page structure and the Gmail integration card are existing code to reference for UI patterns.

## Acceptance Criteria

1. **AC1 — Outlook Web card in Settings › Integrations.** A new integration card appears in the Settings › Integrations section. Card structure mirrors the Gmail card:
   - Header: Outlook Web icon (Microsoft envelope icon or generic mail icon) + "Outlook Web" label (i18n: `outlookWeb.settings.title`).
   - Status badge: "Connected" (green) / "Not connected" (neutral) based on `kg:outlook-web:get-status`.
   - When connected: show `account_type` label ("Personal" or "Work" — i18n: `outlookWeb.accountType.personal` / `outlookWeb.accountType.work`) + `connected_at` formatted as relative time.
   - When connected: "Last scan: [relative time]" or "Never scanned" if no completed scan yet.
   - When connected: "Contacts discovered: [count from last scan]" — read from `outlook_web_scan_state` via `kg:outlook-web:scan-status`.

2. **AC2 — Connect flow.** When not connected:
   - Show "Connect Outlook" primary button (i18n: `outlookWeb.settings.connect`).
   - Clicking opens an account type selector: two radio options — "Personal (outlook.com, hotmail.com, live.com)" and "Work or school (Office 365)".
   - Confirm button calls `kg:outlook-web:connect` with selected `account_type`.
   - A visible WebContentsView opens (Story 46.1's `kg:outlook-web:show-browser`) sized to fill the settings pane or open as a modal overlay (implementer's call — document in Dev Notes).
   - On `outlook-web:sign-in-detected` renderer event: dismiss the browser view, update card to connected state.

3. **AC3 — Disconnect flow.** When connected:
   - "Disconnect" text button (secondary, destructive styling).
   - Clicking shows a confirmation dialog: "This will remove your Outlook connection and clear all discovered interaction history. Your existing contacts and suggestions are not affected." (i18n: `outlookWeb.settings.disconnect.confirm`).
   - On confirm: call `kg:outlook-web:disconnect`.
   - Card returns to disconnected state.
   - `DialogDescription` present (even `sr-only`) per project accessibility checklist.

4. **AC4 — "Scan now" button.** When connected and no scan is currently running:
   - "Scan now" button (secondary) calls `kg:outlook-web:scan-start`.
   - Button is disabled during scan.

5. **AC5 — Scan progress UI.** When a scan is running (detected via `outlook-web:scan-progress` renderer event):
   - Replace "Scan now" button with a progress indicator: folder label ("Scanning inbox…" / "Scanning sent items…") + rows count + a spinner or indeterminate progress bar.
   - "Cancel scan" text button calls `kg:outlook-web:scan-cancel`.
   - On `outlook-web:scan-complete`: replace progress with "Scan complete — [N] new contacts found" toast/inline message. Refresh card stats.
   - i18n keys: `outlookWeb.settings.scan.inProgress`, `outlookWeb.settings.scan.folder.inbox`, `outlookWeb.settings.scan.folder.sent`, `outlookWeb.settings.scan.complete`, `outlookWeb.settings.scan.cancel`.

6. **AC6 — Error state.** When scan emits `scan-error`:
   - Show inline error message: "Scan failed: [error reason]" (i18n: `outlookWeb.settings.scan.error`).
   - "Retry" button re-triggers `kg:outlook-web:scan-start`.
   - If error reason is `'cancelled'`, show "Scan cancelled" instead (neutral, not error color).

7. **AC7 — React hook `useOutlookWebStatus`.** Created at `src/renderer/src/ipc/hooks/useOutlookWebStatus.ts`:
   - On mount: call `kg:outlook-web:get-status` to get initial state.
   - Subscribe to `outlook-web:scan-progress` and `outlook-web:scan-complete` renderer events.
   - Returns `{ connected, accountType, connectedAt, scanStatus, lastScanAt, rowsExtracted }`.
   - Unsubscribes on unmount.

8. **AC8 — Full i18n parity.** All strings use `useTranslation()`. Keys added to both `en.json` AND `fr.json` under `outlookWeb.*` namespace:
   - `outlookWeb.settings.title` — "Outlook Web"
   - `outlookWeb.settings.description` — brief feature description
   - `outlookWeb.settings.connect` — "Connect Outlook"
   - `outlookWeb.settings.disconnect.button` — "Disconnect"
   - `outlookWeb.settings.disconnect.confirm` — confirmation dialog body
   - `outlookWeb.settings.disconnect.title` — confirmation dialog title
   - `outlookWeb.settings.accountType.label` — "Account type"
   - `outlookWeb.settings.accountType.personal` — "Personal (outlook.com, Hotmail, Live)"
   - `outlookWeb.settings.accountType.work` — "Work or school (Office 365)"
   - `outlookWeb.settings.lastScan.never` — "Never scanned"
   - `outlookWeb.settings.lastScan.label` — "Last scan"
   - `outlookWeb.settings.contactsFound` — "{{count}} contacts discovered"
   - `outlookWeb.settings.scan.now` — "Scan now"
   - `outlookWeb.settings.scan.inProgress` — "Scanning…"
   - `outlookWeb.settings.scan.folder.inbox` — "Scanning inbox"
   - `outlookWeb.settings.scan.folder.sent` — "Scanning sent items"
   - `outlookWeb.settings.scan.complete` — "Scan complete — {{count}} new contacts found"
   - `outlookWeb.settings.scan.cancel` — "Cancel scan"
   - `outlookWeb.settings.scan.error` — "Scan failed"
   - `outlookWeb.settings.scan.cancelled` — "Scan cancelled"
   - `outlookWeb.accountType.personal` — "Personal"
   - `outlookWeb.accountType.work` — "Work"
   - `outlookWeb.status.connected` — "Connected"
   - `outlookWeb.status.disconnected` — "Not connected"

9. **AC9 — Accessibility.**
   - All interactive elements keyboard-reachable.
   - Status badge uses `aria-label` conveying full state ("Outlook Web: Connected, personal account").
   - Disconnect confirmation uses `Dialog` with `DialogDescription` (not `sr-only` — the text is visible).
   - Progress state announces via `aria-live="polite"` region.
   - "Scan now" button has `aria-disabled="true"` when scan is in progress (not `disabled` — keeps keyboard focus).
   - Account type radio group uses `<fieldset>` + `<legend>`.

10. **AC10 — Additive architecture.** No modifications to the Settings page routing or layout beyond adding the Outlook Web card to the integrations list. The card is a new self-contained component at `src/renderer/src/components/Settings/integrations/OutlookWebIntegrationCard.tsx`.

## Tasks / Subtasks

- [ ] **Task 1 — IPC hook** (AC: 7)
  - [ ] 1.1 Create `src/renderer/src/ipc/hooks/useOutlookWebStatus.ts`
  - [ ] 1.2 Subscribe to renderer events `outlook-web:scan-progress` and `outlook-web:scan-complete`
  - [ ] 1.3 Unit test: mock IPC, verify state transitions on events

- [ ] **Task 2 — OutlookWebIntegrationCard component** (AC: 1, 2, 3, 4, 5, 6, 9, 10)
  - [ ] 2.1 Create `src/renderer/src/components/Settings/integrations/OutlookWebIntegrationCard.tsx`
  - [ ] 2.2 Disconnected state: account type selector + Connect button
  - [ ] 2.3 Connected state: status, account type, last scan info, Scan now, Disconnect
  - [ ] 2.4 Scan-in-progress state: progress indicator + Cancel
  - [ ] 2.5 Error + cancelled states
  - [ ] 2.6 Disconnect confirmation dialog with DialogDescription
  - [ ] 2.7 Register card in Settings › Integrations list

- [ ] **Task 3 — i18n** (AC: 8)
  - [ ] 3.1 Add all `outlookWeb.*` keys to `en.json`
  - [ ] 3.2 Add all `outlookWeb.*` keys to `fr.json` (translated)
  - [ ] 3.3 Update `tests/setup/i18n-setup.ts` to mirror new keys

- [ ] **Task 4 — Component tests** (AC: 1–6, 9)
  - [ ] 4.1 `tests/unit/renderer/components/Settings/OutlookWebIntegrationCard.test.tsx`
  - [ ] 4.2 Test disconnected → connect flow (account type selection, connect IPC call)
  - [ ] 4.3 Test connected → scan flow (progress events, complete event)
  - [ ] 4.4 Test disconnect confirmation dialog (DialogDescription present)
  - [ ] 4.5 Test accessibility: aria-live, aria-disabled, fieldset/legend

## Dev Notes

**Browser view placement during connect:** Two options — (a) display the Outlook login page as a modal overlay over Settings, full-screen; (b) embed it in the right portion of the Settings pane. Option (a) is recommended for simplicity — it's a one-time flow. The modal approach matches how system dialogs work. Close the modal overlay when `sign-in-detected` fires. Implement as a `Dialog`-like overlay (not a native OS dialog) so focus management works correctly.

**Last scan stats source:** `kg:outlook-web:scan-status` returns `ScanState` from `outlook_web_scan_state`. The `rows_extracted` and `rows_classified` fields give the "contacts discovered" count for the most recent scan. This is an approximation — the exact suggestions-created count lives in the `ai_suggestions` table. Using `interactions_upserted` from `ScanSummary` (emitted on `scan-complete`) is more accurate for the "just scanned" toast; the persistent count from `scan_state` is used for the card's "last scan" display.

**Gmail card reference:** Find the Gmail integration card in `src/renderer/src/components/Settings/` to match spacing, typography, icon sizing, and button hierarchy. The Outlook card should look like a sibling, not a fork.
