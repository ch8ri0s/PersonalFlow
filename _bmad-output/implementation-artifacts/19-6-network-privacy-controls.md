# Story 19.6: Network Privacy Controls

Status: draft

## Story

As a network member,
I want to control my discoverability and auto-accept behavior,
So that I have fine-grained privacy control over who can find me and how permission requests are handled.

## Acceptance Criteria

1. **Given** the user is on the network **When** they open the Privacy Controls panel in Settings/Profile **Then** they see a "Discoverable" toggle (FR6) and an "Auto-accept from trusted contacts" toggle (FR20)

2. **Given** discoverability is toggled OFF **When** the next bloom filter generation is built (server-side, every 6 hours) **Then** the user's hashes are excluded from the bloom filter — other users cannot discover them **And** existing confirmed matches remain valid (discovery is one-way)

3. **Given** discoverability is toggled ON (default) **When** the next bloom filter generation is built **Then** the user's hashes are included in the bloom filter

4. **Given** auto-accept is enabled **When** a permission request arrives from a contact that the user has starred in their local KG **Then** the system automatically grants the request without user intervention (FR20) **And** the shared card is built and encrypted as if the user manually approved

5. **Given** auto-accept is disabled (default) **When** any permission request arrives **Then** it remains pending until the user manually reviews it

6. **Given** the privacy controls **When** toggled **Then** the corresponding Setting entities are updated in local KG immediately **And** the Convex user record's `is_discoverable` field is updated via mutation

## Tasks / Subtasks

- [ ] Task 1: IPC handlers for privacy controls (AC: #6)
  - [ ] 1.1: Add `network:set-discoverable` channel to `networkHandlers.ts`
  - [ ] 1.2: Add `network:set-auto-accept` channel to `networkHandlers.ts`
  - [ ] 1.3: `network:set-discoverable` handler: calls NetworkService.setDiscoverable(enabled), updates local Setting + Convex user record
  - [ ] 1.4: `network:set-auto-accept` handler: calls NetworkService.setAutoAccept(enabled), updates local Setting only (Convex not needed for auto-accept)

- [ ] Task 2: NetworkService methods for privacy controls (AC: #2, #3, #4, #6)
  - [ ] 2.1: Add `setDiscoverable(enabled: boolean)` to NetworkService
    - [ ] 2.1.1: Update `network.is_discoverable` Setting entity in local KG
    - [ ] 2.1.2: Call `INetworkBackend.updateDiscoverability(enabled)` → Convex mutation updates `users.is_discoverable`
  - [ ] 2.2: Add `setAutoAccept(enabled: boolean)` to NetworkService
    - [ ] 2.2.1: Update `network.auto_accept` Setting entity in local KG
    - [ ] 2.2.2: No Convex update needed (auto-accept logic runs locally in Epic 21)

- [ ] Task 3: Convex `updateDiscoverability` mutation (AC: #2, #3)
  - [ ] 3.1: Add `updateDiscoverability(isDiscoverable: boolean)` mutation in `convex/network.ts`
  - [ ] 3.2: Mutation updates `users.is_discoverable` for the authenticated user
  - [ ] 3.3: Confirm `rebuildBloomFilter` scheduled action (Story 20.1) filters on `is_discoverable = true`

- [ ] Task 4: Build NetworkPrivacyControls component (AC: #1, #6)
  - [ ] 4.1: Create `src/renderer/src/components/settings/panels/NetworkPrivacyControls.tsx`
  - [ ] 4.2: "Discoverable" toggle: default ON, with explanation text
  - [ ] 4.3: "Auto-accept from trusted contacts" toggle: default OFF, with explanation text
  - [ ] 4.4: Each toggle invokes the corresponding IPC on change (optimistic UI update, rollback on error)
  - [ ] 4.5: Load current values from local KG Settings on mount
  - [ ] 4.6: Show only when `network.enabled === 'true'`

- [ ] Task 5: Accessibility compliance
  - [ ] 5.1: Both toggles have `aria-label` and associated visible label
  - [ ] 5.2: Toggle state change provides visual + text feedback (not color alone)
  - [ ] 5.3: Keyboard navigable: Tab to toggle, Space to activate

- [ ] Task 6: i18n
  - [ ] 6.1: Add all NetworkPrivacyControls strings to `en.json` and `fr.json`
  - [ ] 6.2: Use `useTranslation()` for all displayed text

- [ ] Task 7: Test coverage
  - [ ] 7.1: Unit test: `setDiscoverable(false)` updates Setting entity AND calls Convex mutation
  - [ ] 7.2: Unit test: `setAutoAccept(true)` updates Setting entity only (no Convex call)
  - [ ] 7.3: Unit test: `setDiscoverable(true)` default ON after join (from Story 19.3)
  - [ ] 7.4: Component test: toggles load current values from local KG on mount
  - [ ] 7.5: Component test: discoverable toggle change triggers `network:set-discoverable` IPC
  - [ ] 7.6: Component test: auto-accept toggle change triggers `network:set-auto-accept` IPC

## Dev Notes

### Privacy Control Defaults

| Setting                   | Default   | Stored as                     |
| ------------------------- | --------- | ----------------------------- |
| `network.is_discoverable` | `'true'`  | Setting entity value (string) |
| `network.auto_accept`     | `'false'` | Setting entity value (string) |

Set defaults during `joinNetwork()` in Story 19.3 — ensure those Setting entities are created with these values.

### Discoverability Lag

Toggling discoverability OFF takes effect at the **next bloom filter rebuild** (every 6 hours, Story 20.1). The UI should communicate this:

- "You'll be hidden from new discoveries within 6 hours"

Toggling back ON is similarly delayed. Existing confirmed matches from before the toggle are unaffected — the setting only affects future bloom filter generations.

### Auto-Accept Architecture

Auto-accept logic runs in Epic 21 (Story 21.7), triggered by the reactive Convex subscription for incoming permission requests. This story only:

1. Provides the toggle UI
2. Persists the preference as a Setting entity

The auto-accept **execution** (read preference → auto-grant) is implemented in Story 21.7.

### i18n Keys to Add

```json
"settings.network.privacy.title": "Privacy Controls",
"settings.network.privacy.discoverableLabel": "Discoverable",
"settings.network.privacy.discoverableDescription": "Allow others to find you on the network. Changes take effect within 6 hours.",
"settings.network.privacy.autoAcceptLabel": "Auto-accept from trusted contacts",
"settings.network.privacy.autoAcceptDescription": "Automatically approve introduction requests from your starred contacts.",
"settings.network.privacy.saveError": "Failed to update privacy settings. Please try again."
```

### References

- [epics-network-effect.md — Story 19.6] — Full acceptance criteria source
- [CLAUDE.md#Accessibility Checklist] — Toggle accessibility requirements
- [CLAUDE.md#i18n] — Translation requirements
- [src/services/kg/SettingsService.ts] — Setting entity read/write pattern
