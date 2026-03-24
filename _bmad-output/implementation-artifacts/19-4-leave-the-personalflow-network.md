# Story 19.4: Leave the PersonalFLOW Network

Status: draft

## Story

As a user who has joined the network,
I want to leave the network and have all my data deleted from the cloud,
So that I can fully exercise my right to erasure (GDPR).

## Acceptance Criteria

1. **Given** the user is on the Settings/Profile page and IS on the network **When** the user clicks "Leave Network" **Then** a confirmation dialog appears warning that all network data will be permanently deleted

2. **Given** the user confirms leaving **When** the leave flow executes **Then** all user data is deleted from Convex: identifier_hashes, introduction_cards (sent and received), permission_requests (sent and received), and the user record itself (FR4, NFR6) **And** the local private key is deleted from Keychain **And** local Setting entities are cleared: `network.enabled=false`, `network.clerk_id` removed, `network.key_id` removed, `network.shared_card` removed (FR18)

3. **Given** the leave flow completes **When** the UI refreshes **Then** the Settings/Profile page shows the network as "Not Connected" with a "Join Network" button

4. **Given** the leave flow **When** any deletion step fails **Then** the system retries and logs the failure, ensuring best-effort complete erasure

5. **Given** the `network:leave` IPC handler **When** invoked from the renderer **Then** it returns a ServiceResult following existing PersonalFLOW patterns

## Tasks / Subtasks

- [ ] Task 1: Implement `NetworkService.leaveNetwork()` (AC: #2, #4, #5)
  - [ ] 1.1: Add `leaveNetwork()` method to NetworkService (from Story 19.3)
  - [ ] 1.2: Call `INetworkBackend.unregisterUser()` → deletes all Convex data (user, hashes, cards, requests)
  - [ ] 1.3: Retrieve `network.key_id` from local KG, call `E2EEncryptionService.deletePrivateKey(keyId)`
  - [ ] 1.4: Clear all `network.*` Setting entities from local KG via SettingsService
  - [ ] 1.5: On partial failure: retry up to 3 times, log each failure, continue best-effort

- [ ] Task 2: Verify Convex `unregisterUser` mutation covers full erasure (AC: #2)
  - [ ] 2.1: Confirm `convex/network.ts` `unregisterUser` mutation deletes: users record, all identifier_hashes, all permission_requests (as requester or intermediary), all introduction_cards (sent and received)
  - [ ] 2.2: Use Convex transactions to ensure atomicity of deletion

- [ ] Task 3: Create `network:leave` IPC handler (AC: #5)
  - [ ] 3.1: Add `network:leave` channel to `networkHandlers.ts` (from Story 19.3)
  - [ ] 3.2: Handler calls `NetworkService.leaveNetwork()`, returns ServiceResult

- [ ] Task 4: Settings/Profile UI — "Leave Network" button and confirmation (AC: #1, #3)
  - [ ] 4.1: Show "Leave Network" button when `network.enabled === 'true'`
  - [ ] 4.2: On click, show confirmation Dialog with DialogDescription (accessibility requirement)
  - [ ] 4.3: Confirmation message warns: all cloud data permanently deleted, cannot be undone
  - [ ] 4.4: On confirm, invoke `network:leave` IPC
  - [ ] 4.5: On success, update UI to show "Not Connected" + "Join Network" button
  - [ ] 4.6: All UI strings use `useTranslation()` keys; add to `en.json` and `fr.json`

- [ ] Task 5: Test coverage
  - [ ] 5.1: Unit test: `leaveNetwork()` happy path — Convex unregister + key deletion + settings clear all called
  - [ ] 5.2: Unit test: partial failure (Convex delete fails) → retries, logs error, continues
  - [ ] 5.3: Unit test: Setting entities cleared after leave
  - [ ] 5.4: Integration test: `network:leave` IPC handler returns ServiceResult
  - [ ] 5.5: Component test: confirmation dialog shown before leave executes
  - [ ] 5.6: Component test: "Join Network" button visible after successful leave

## Dev Notes

### Leave Flow Sequence

```
1. User clicks "Leave Network" → confirmation dialog
2. User confirms → renderer invokes network:leave IPC
3. NetworkService.leaveNetwork():
   a. INetworkBackend.unregisterUser() → deletes ALL Convex data
   b. Read network.key_id from local KG
   c. E2EEncryptionService.deletePrivateKey(keyId) → removes from Keychain
   d. SettingsService: set network.enabled = 'false'
   e. SettingsService: delete network.clerk_id, network.key_id, network.shared_card
4. Return ServiceResult<void>
```

### GDPR Compliance (NFR6)

- Right to erasure: ALL user data must be deleted from Convex upon leave
- Local KG data (contacts, companies) is NOT deleted — only network metadata Settings
- The Convex `unregisterUser` mutation must be designed as a cascade delete

### Confirmation Dialog Requirements

Per accessibility checklist:

- Must include `DialogDescription` (even `sr-only`)
- Must include `aria-labelledby`
- Escape key closes without action
- Keyboard-navigable confirm/cancel buttons

### i18n Keys to Add

```json
"settings.network.leaveButton": "Leave Network",
"settings.network.leaveConfirmTitle": "Leave PersonalFLOW Network?",
"settings.network.leaveConfirmDescription": "All your network data will be permanently deleted from the cloud. This cannot be undone.",
"settings.network.leaveConfirmAction": "Leave Network",
"settings.network.leaveSuccess": "You have left the network",
"settings.network.leaveError": "Failed to leave network completely. Some data may remain — please try again."
```

### References

- [epics-network-effect.md — Story 19.4] — Full acceptance criteria source
- [CLAUDE.md#Accessibility Checklist] — Dialog requirements
- [CLAUDE.md#i18n] — Translation key requirements
- [CLAUDE.md#Soft Delete] — Pattern reference (leave uses hard delete on Convex, soft delete N/A here)
