# Story 21.2: Intermediary Permission Request Notification

Status: ready-for-dev

## Story

As an N+1 intermediary on the network,
I want to receive an in-app notification when someone requests an introduction through me,
So that I can review and respond to the request with full consent.

## Acceptance Criteria

1. **Given** the intermediary's client has an active Convex reactive subscription via `INetworkBackend.subscribePendingRequests()` **When** a new permission request is created targeting the intermediary **Then** the subscription fires and the intermediary's client receives the pending request data in real-time (FR11)

2. **Given** a pending permission request arrives **When** the intermediary's client processes it **Then** it resolves the `mutual_contact_hash` locally against the intermediary's own contacts in the KG to display the actual contact name (FR21) **And** the notification shows: "[Requester name] wants to connect with [resolved contact name]"

3. **Given** the notification **When** displayed **Then** it uses in-app notification only — no email, no push notification (NFR10) **And** the notification badge appears on the network section in Settings/Profile

4. **Given** the intermediary cannot resolve the mutual contact hash locally **When** the request is displayed **Then** it shows the request with a generic label like "one of your contacts" instead of failing

## Tasks / Subtasks

- [ ] Task 1: Add Convex reactive query for pending requests (AC: #1)
  - [ ] 1.1: Add `subscribePendingRequests` query in `convex/network.ts` — returns all `permission_requests` where `intermediary_id` matches the authenticated user and `status === 'pending'`, ordered by `created_at` desc
  - [ ] 1.2: Ensure the query is authenticated (requires Clerk JWT via `ctx.auth.getUserIdentity()`)
  - [ ] 1.3: Query includes fields: `_id`, `requester_id`, `mutual_hash`, `status`, `expires_at`, `_creationTime`
  - [ ] 1.4: Add `subscribePendingRequests` to `INetworkBackend` interface (if not already present from Story 19.1 `getPendingRequests`)
  - [ ] 1.5: Implement in `ConvexNetworkBackend` — this is a Convex query (not mutation), making it reactive when used with `useQuery` in the renderer

- [ ] Task 2: Create `usePendingIntroRequests` React hook (AC: #1, #2, #4)
  - [ ] 2.1: Create `src/renderer/src/hooks/network/usePendingIntroRequests.ts`
  - [ ] 2.2: Use `useQuery` from `convex/react` to subscribe to `subscribePendingRequests` — this provides real-time reactivity without polling
  - [ ] 2.3: Hook only activates when `network.enabled === 'true'` (read from settings via existing `useSettings` hook or IPC)
  - [ ] 2.4: For each pending request, resolve `mutual_contact_hash` to a local contact name (Task 3)
  - [ ] 2.5: Return `{ pendingRequests: ResolvedPendingRequest[], count: number, isLoading: boolean }`
  - [ ] 2.6: Type definition:
    ```typescript
    interface ResolvedPendingRequest {
      requestId: string;
      requesterName: string; // from Convex user record
      resolvedContactName: string | null; // from local KG or null
      mutualContactHash: string;
      expiresAt: string;
      createdAt: string;
    }
    ```

- [ ] Task 3: Implement mutual hash resolution service (AC: #2, #4)
  - [ ] 3.1: Create `src/renderer/src/hooks/network/useMutualHashResolver.ts` (or add to existing network utility)
  - [ ] 3.2: Fetch all local Contact entities with their email and phone identifiers via `window.api.invoke('kg:entity:query', ...)`
  - [ ] 3.3: Fetch the current generation salt from cached bloom filter data or via `window.api.invoke('network:get-salt')`
  - [ ] 3.4: For each local contact, re-hash their email identifiers using `E2EEncryptionService.hashIdentifier(email, salt)` — invoke via IPC `network:hash-identifier`
  - [ ] 3.5: Build an in-memory lookup map: `Map<string, { contactId: string, firstName: string, lastName: string }>`
  - [ ] 3.6: For a given `mutual_contact_hash`, look up the map — return the resolved contact name or `null`
  - [ ] 3.7: Cache the hash-to-contact map for the session to avoid re-hashing on every subscription update
  - [ ] 3.8: When hash resolution returns `null`, the display falls back to the i18n key `network.notification.unknownContact` ("one of your contacts")

- [ ] Task 4: Create `network:hash-identifier` IPC handler (AC: #2)
  - [ ] 4.1: Add `network:hash-identifier` channel to `networkHandlers.ts`
  - [ ] 4.2: Handler accepts `{ identifier: string, salt: string }` and returns `ServiceResult<{ hash: string }>`
  - [ ] 4.3: Uses `E2EEncryptionService.hashIdentifier()` (from Story 20.2) to compute `SHA-256(SHA-256(identifier) + salt)`
  - [ ] 4.4: Add `network:get-salt` channel that returns the current generation salt from cached bloom filter or fetches from Convex

- [ ] Task 5: Create `network:resolve-requester` IPC handler (AC: #2)
  - [ ] 5.1: Add `network:resolve-requester` channel to `networkHandlers.ts`
  - [ ] 5.2: Handler accepts `{ requesterId: string }` and queries the Convex `users` table for the requester's display name
  - [ ] 5.3: Returns `ServiceResult<{ displayName: string }>` — or a fallback like "A network member" if unresolvable

- [ ] Task 6: Build notification badge component (AC: #3)
  - [ ] 6.1: Create `src/renderer/src/components/network/NetworkNotificationBadge.tsx`
  - [ ] 6.2: Badge renders a count indicator (e.g., red dot with number) when `pendingRequests.length > 0`
  - [ ] 6.3: Badge renders nothing (returns `null`) when count is 0
  - [ ] 6.4: Add `aria-label` with interpolated count: `t('network.notification.badgeLabel', { count })` (e.g., "3 pending introduction requests")
  - [ ] 6.5: Use shadcn/ui `Badge` component styled for notification count
  - [ ] 6.6: Integrate badge into the Settings/Profile network section header (or sidebar nav item for network)

- [ ] Task 7: Build pending requests list UI (AC: #2, #3, #4)
  - [ ] 7.1: Create `src/renderer/src/components/network/PendingIntroRequestsList.tsx`
  - [ ] 7.2: Render a list of pending requests using semantic HTML (`<ul>` with `<li>` items, `role="list"`)
  - [ ] 7.3: Each item shows: "[Requester name] wants to connect with [resolved contact name]"
  - [ ] 7.4: When `resolvedContactName` is `null`, display `t('network.notification.unknownContact')` ("one of your contacts")
  - [ ] 7.5: Each item has "Review" action button navigating to the request detail / approval flow (Story 21.3+)
  - [ ] 7.6: Show `expiresAt` as relative time (e.g., "Expires in 2 days") using i18n-formatted date
  - [ ] 7.7: Empty state: `t('network.notification.noRequests')` ("No pending introduction requests")
  - [ ] 7.8: Use stable `requestId` as React key for list items — NEVER array index
  - [ ] 7.9: Memoize the list with `useMemo` and individual items with `React.memo`

- [ ] Task 8: Integrate into Settings/Profile page (AC: #3)
  - [ ] 8.1: Add `PendingIntroRequestsList` to the network section of the Settings/Profile or IntegrationsPanel
  - [ ] 8.2: Add `NetworkNotificationBadge` next to the "Network" section header/tab
  - [ ] 8.3: Only render network notification components when `network.enabled === 'true'`

- [ ] Task 9: i18n — add translation keys (AC: #2, #3, #4)
  - [ ] 9.1: Add all keys to `src/renderer/src/i18n/locales/en.json` (see Dev Notes below)
  - [ ] 9.2: Add all keys to `src/renderer/src/i18n/locales/fr.json`
  - [ ] 9.3: Verify all user-facing strings in new components use `useTranslation()` — no hardcoded text

- [ ] Task 10: Test coverage
  - [ ] 10.1: Unit test: `usePendingIntroRequests` returns resolved requests when Convex subscription fires
  - [ ] 10.2: Unit test: `usePendingIntroRequests` returns empty array when network is disabled
  - [ ] 10.3: Unit test: mutual hash resolution — known contact email hashes to correct `firstName lastName`
  - [ ] 10.4: Unit test: mutual hash resolution — unknown hash returns `null`, display falls back to "one of your contacts"
  - [ ] 10.5: Unit test: hash-to-contact map is cached — second resolution call does not re-hash all contacts
  - [ ] 10.6: Component test: `NetworkNotificationBadge` renders count when `pendingRequests.length > 0`
  - [ ] 10.7: Component test: `NetworkNotificationBadge` renders nothing when count is 0
  - [ ] 10.8: Component test: `NetworkNotificationBadge` has correct `aria-label` with count
  - [ ] 10.9: Component test: `PendingIntroRequestsList` renders requester name and resolved contact name
  - [ ] 10.10: Component test: `PendingIntroRequestsList` renders fallback "one of your contacts" for unresolved hash
  - [ ] 10.11: Component test: `PendingIntroRequestsList` renders empty state when no requests
  - [ ] 10.12: Component test: `PendingIntroRequestsList` uses `requestId` as React key (not array index)
  - [ ] 10.13: Unit test: `network:hash-identifier` IPC handler returns correct SHA-256 double-hash
  - [ ] 10.14: Unit test: `network:resolve-requester` IPC handler returns display name or fallback
  - [ ] 10.15: Integration test: Convex `subscribePendingRequests` query returns only requests for authenticated intermediary

## Dev Notes

### Architecture Notes

**Convex Reactive Subscriptions in Electron**: Convex subscriptions work best via `useQuery` in the React renderer (not via IPC to the main process). Since `ConvexProviderWithClerk` already wraps the app (Story 19.1), the `usePendingIntroRequests` hook can call `useQuery(api.network.subscribePendingRequests)` directly in the renderer. This gives real-time reactivity — when a new permission request is created on Convex, the subscription fires instantly in all connected clients.

**No system notifications (NFR10)**: This story explicitly avoids `Notification` API, Electron `notification` module, email, or push notifications. All notifications are in-app only — a badge count and a list component within the Settings/Profile network section. This respects the privacy-first ethos: no data leaks to OS notification center or external services.

**Separation of concerns**:

- Convex query (`subscribePendingRequests`) returns raw `permission_requests` rows — `snake_case` fields
- React hook (`usePendingIntroRequests`) transforms to `camelCase` and resolves names locally
- Components receive fully resolved `ResolvedPendingRequest[]` — no IPC or hash logic in UI components

### Mutual Hash Resolution Algorithm

The intermediary must resolve `mutual_contact_hash` locally to display the actual contact name. The cloud never reveals the contact's identity (FR21).

```typescript
// Step 1: Build hash lookup map (cached per session)
async function buildHashLookupMap(
  salt: string
): Promise<Map<string, ContactInfo>> {
  const map = new Map<string, ContactInfo>();
  const contacts = await window.api.invoke('kg:entity:query', {
    type: 'Contact',
    include: ['emails', 'phones'],
  });

  for (const contact of contacts.data) {
    for (const email of contact.emails) {
      // Double-hash: SHA-256(SHA-256(email) + salt) — same scheme as Story 20.2
      const hash = await window.api.invoke('network:hash-identifier', {
        identifier: email.toLowerCase().trim(),
        salt,
      });
      if (hash.success) {
        map.set(hash.data.hash, {
          contactId: contact.id,
          firstName: contact.firstName,
          lastName: contact.lastName,
        });
      }
    }
    // Also hash phone numbers for resolution (even though they were not
    // published to identifier_hashes, the requester may have used a phone-based
    // mutual hash from the bloom filter)
    for (const phone of contact.phones) {
      const hash = await window.api.invoke('network:hash-identifier', {
        identifier: phone.replace(/\D/g, ''),
        salt,
      });
      if (hash.success) {
        map.set(hash.data.hash, {
          contactId: contact.id,
          firstName: contact.firstName,
          lastName: contact.lastName,
        });
      }
    }
  }
  return map;
}

// Step 2: Resolve a mutual_contact_hash
function resolveContactName(
  mutualHash: string,
  lookupMap: Map<string, ContactInfo>
): string | null {
  const info = lookupMap.get(mutualHash);
  return info ? `${info.firstName} ${info.lastName}` : null;
}
```

**Performance consideration**: Hashing all local contacts is O(n) and involves crypto operations. Cache the map in the hook's `useRef` and only rebuild when the salt changes (salt rotates with bloom filter generations, roughly infrequently). For users with thousands of contacts, consider batching the hash computation or running it in a Web Worker.

### Notification Display Format

```
[Requester name] wants to connect with [resolved contact name]
────────────────────────────────────────────────────────────
  "Alice Smith wants to connect with Bob Johnson"
  "A network member wants to connect with one of your contacts"  (both unresolvable)
  "Alice Smith wants to connect with one of your contacts"       (mutual hash unresolvable)
```

### i18n Keys to Add

```json
// en.json
"network.notification.badgeLabel": "{{count}} pending introduction request",
"network.notification.badgeLabel_plural": "{{count}} pending introduction requests",
"network.notification.requestMessage": "{{requesterName}} wants to connect with {{contactName}}",
"network.notification.unknownContact": "one of your contacts",
"network.notification.unknownRequester": "A network member",
"network.notification.noRequests": "No pending introduction requests",
"network.notification.reviewButton": "Review",
"network.notification.expiresIn": "Expires {{time}}",
"network.notification.sectionTitle": "Introduction Requests"
```

```json
// fr.json
"network.notification.badgeLabel": "{{count}} demande de mise en relation en attente",
"network.notification.badgeLabel_plural": "{{count}} demandes de mise en relation en attente",
"network.notification.requestMessage": "{{requesterName}} souhaite entrer en contact avec {{contactName}}",
"network.notification.unknownContact": "un de vos contacts",
"network.notification.unknownRequester": "Un membre du r\u00e9seau",
"network.notification.noRequests": "Aucune demande de mise en relation en attente",
"network.notification.reviewButton": "Examiner",
"network.notification.expiresIn": "Expire {{time}}",
"network.notification.sectionTitle": "Demandes de mise en relation"
```

### References

- [epics-network-effect.md -- Story 21.2] -- Full acceptance criteria source
- [Story 19.1] -- `INetworkBackend` interface, Convex schema with `permission_requests` table, `ConvexProviderWithClerk`
- [Story 19.3] -- NetworkService, `network.enabled` Setting
- [Story 19.5] -- SharedContactCard configuration (used in approval flow, Story 21.3+)
- [Story 20.2] -- `E2EEncryptionService.hashIdentifier()` for double-hash computation
- [Story 21.1] -- `permission_requests` Convex mutation creates requests targeting an `intermediary_id`
- [CLAUDE.md#Naming Conventions] -- Backend `snake_case`, Frontend `camelCase`
- [CLAUDE.md#i18n] -- Translation key requirements
- [CLAUDE.md#Accessibility Checklist] -- `aria-label` on badges, semantic list roles
- [CLAUDE.md#React Keys] -- Stable IDs, never array indices
- FR11: Real-time notification via reactive subscription
- FR21: Mutual contact hash resolved locally -- cloud never reveals contact name
- NFR10: In-app notifications only -- no email, no push, no system notifications
