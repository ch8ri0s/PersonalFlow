# Story 20.4: Discovery Results Display

Status: draft

## Story

As a network member,
I want to see how many of my contacts are on the network after discovery completes,
So that I understand the value of the network and can initiate introductions.

## Acceptance Criteria

1. **Given** Phase 2 confirmation has completed successfully **When** the discovery results are displayed **Then** the Settings/Profile network card shows "X contacts found on network" with the confirmed match count (FR9)

2. **Given** discovery results exist **When** the user views the network section **Then** they can see a list of their confirmed network contacts (names resolved locally from their KG, never from the cloud) **And** each network contact shows a badge or indicator on their contact profile

3. **Given** the discovery flow **When** it runs end-to-end (Phase 1 + Phase 2) **Then** NetworkService returns a `ServiceResult<DiscoveryResult>` containing: `totalChecked`, `candidateCount`, `confirmedCount`, `contacts` array **And** all user-facing strings use translation keys via `useTranslation()`

4. **Given** no contacts are found on the network **When** discovery completes **Then** the UI shows an encouraging message like "No contacts found yet — the network is growing!" (not an error state)

5. **Given** the discovery flow fails at any step (download, local check, confirmation) **When** the error occurs **Then** the user sees an actionable error message and can retry

## Tasks / Subtasks

- [ ] Task 1: Define DiscoveryResult type and finalize NetworkService return (AC: #3)
  - [ ] 1.1: Define `DiscoveryResult` type in `src/services/kg/network/types.ts`:
    ```typescript
    interface DiscoveryResult {
      totalChecked: number;
      candidateCount: number;
      confirmedCount: number;
      contacts: { contactId: string; name: string; networkUserId: string }[];
    }
    ```
  - [ ] 1.2: Update `NetworkService.runDiscovery()` to return `ServiceResult<DiscoveryResult>`
  - [ ] 1.3: Resolve local contact names from KG for the `contacts` array — never from cloud

- [ ] Task 2: Build NetworkDiscoveryPanel component (AC: #1, #2, #4, #5)
  - [ ] 2.1: Create `src/renderer/src/components/settings/panels/NetworkDiscoveryPanel.tsx`
  - [ ] 2.2: "Run Discovery" button triggers `network:discover` IPC
  - [ ] 2.3: Loading state while discovery runs (Phase 1 + Phase 2 can take a few seconds)
  - [ ] 2.4: On success: show "X contacts found on network" count (FR9)
  - [ ] 2.5: On success: show scrollable list of matched contacts (name from local KG)
  - [ ] 2.6: Empty state: "No contacts found yet — the network is growing!" (not an error)
  - [ ] 2.7: On error: show actionable error message with "Try Again" button
  - [ ] 2.8: Show only when `network.enabled === 'true'`

- [ ] Task 3: Network badge on individual contact profiles (AC: #2)
  - [ ] 3.1: Read `network_match` observations on Contact entities
  - [ ] 3.2: Add a small network badge/indicator to contact cards and contact profile pages where a `network_match` observation exists
  - [ ] 3.3: Badge uses `aria-label` for accessibility (e.g., "On PersonalFLOW network")

- [ ] Task 4: i18n (AC: #3)
  - [ ] 4.1: Add all NetworkDiscoveryPanel strings to `en.json` and `fr.json`
  - [ ] 4.2: Use `useTranslation()` for all displayed text including count interpolation

- [ ] Task 5: Test coverage
  - [ ] 5.1: Unit test: `DiscoveryResult` contact names resolved from local KG (not from Convex)
  - [ ] 5.2: Unit test: `confirmedCount = 0` results in empty state, not error state
  - [ ] 5.3: Component test: loading state shown while `network:discover` IPC is in-flight
  - [ ] 5.4: Component test: confirmed contacts list renders with local names
  - [ ] 5.5: Component test: error state shows "Try Again" button
  - [ ] 5.6: Component test: network badge visible on contact card when `network_match` observation exists
  - [ ] 5.7: Integration test: end-to-end discovery flow returns correct DiscoveryResult shape

## Dev Notes

### Contact Name Resolution

Contact names are ALWAYS resolved locally from the KG. The cloud only returns `{ hash, user_id }` pairs. The client maps these back to local Contact entities (via the hash comparison done in Story 20.3) and reads `first_name`/`last_name` from the local entity attributes.

```typescript
// contacts array in DiscoveryResult — all local, zero cloud exposure
const contacts = confirmedMatches
  .filter((m) => m.localContactId !== null)
  .map((m) => ({
    contactId: m.localContactId,
    name: `${m.contact.firstName} ${m.contact.lastName}`,
    networkUserId: m.convexUserId,
  }));
```

### Network Badge Implementation

The badge reads from locally-stored observations on Contact entities, so it's offline-capable and doesn't require a Convex query on the contacts list view. This keeps list rendering performant.

Consider adding a `hasNetworkMatch` computed field to the contact query in EntityServiceFacade or ContactListService rather than loading observations per-contact.

### Discovery Trigger

Discovery should be manually triggered by the user (not automatic on app start) to:

- Respect the 1-hour rate limit (NFR3)
- Give the user control over when their contact hashes are checked
- Avoid surprising network activity

A "Last checked: X minutes ago" timestamp informs the user of staleness.

### i18n Keys to Add

```json
"settings.network.discovery.runButton": "Discover Contacts",
"settings.network.discovery.running": "Discovering...",
"settings.network.discovery.found": "{{count}} contact found on network",
"settings.network.discovery.found_plural": "{{count}} contacts found on network",
"settings.network.discovery.empty": "No contacts found yet — the network is growing!",
"settings.network.discovery.lastChecked": "Last checked {{time}}",
"settings.network.discovery.error": "Discovery failed. Please try again.",
"settings.network.discovery.retryButton": "Try Again",
"contact.networkBadge": "On PersonalFLOW network"
```

### References

- [epics-network-effect.md — Story 20.4] — Full acceptance criteria source
- [CLAUDE.md#Accessibility Checklist] — Badge aria-label requirement
- [CLAUDE.md#i18n] — Translation requirements with count interpolation
- [src/renderer/src/components/settings/panels/] — Settings panel pattern reference
