# Story 21.1: Request N+2 Introduction

Status: ready-for-dev

## Story

As a network member,
I want to request an introduction to a contact-of-contact (N+2) through our mutual connection (N+1),
So that I can expand my professional network with consent-gated introductions.

## Acceptance Criteria

1. **Given** the user has a confirmed network contact (N+1 intermediary) **When** they select "Request Introduction" for that contact **Then** the system sends a permission request to Convex via `INetworkBackend.requestPermission()` with the intermediary's user ID and a mutual contact hash (FR10) **And** the request status is set to "pending" with a 7-day expiry timestamp (FR15)

2. **Given** the user already has 10 pending outbound permission requests **When** they attempt to request another introduction **Then** the system blocks the request and shows a message explaining the limit (FR16, NFR13)

3. **Given** the user previously had a request denied by the same intermediary within the last 30 days **When** they attempt to re-request **Then** the system blocks the request and shows the cooldown remaining time (FR13, NFR14)

4. **Given** the request is submitted **When** it succeeds **Then** the `network:request-intro` IPC handler returns a ServiceResult with the request ID **And** the request appears in the user's outbound requests list

## Tasks / Subtasks

- [ ] Task 1: Convex server-side enforcement — permission request mutation (AC: #1, #2, #3)
  - [ ] 1.1: Add `requestPermission` mutation to Convex `convex/permission_requests.ts` — accepts `intermediary_id`, `mutual_contact_hash`, authenticated requester ID from Clerk JWT
  - [ ] 1.2: Enforce 10-pending-request limit server-side — query `permission_requests` where `requester_id = ctx.auth.userId` and `status = "pending"`, reject with `MAX_PENDING_REQUESTS_EXCEEDED` if count >= 10 (NFR13)
  - [ ] 1.3: Enforce 30-day cooldown server-side — query `permission_requests` where `requester_id = ctx.auth.userId` AND `intermediary_id = args.intermediary_id` AND `status = "denied"` AND `denied_at > now - 30 days`, reject with `COOLDOWN_ACTIVE` and include `cooldown_remaining_ms` in error details (NFR14)
  - [ ] 1.4: Set `status: "pending"`, `created_at: Date.now()`, `expires_at: Date.now() + 7 * 24 * 60 * 60 * 1000` on the new request record (FR15)
  - [ ] 1.5: Return the new request `_id` on success

- [ ] Task 2: Convex server-side query — outbound pending requests (AC: #4)
  - [ ] 2.1: Add `getOutboundRequests` query to `convex/permission_requests.ts` — returns all requests where `requester_id = ctx.auth.userId`, ordered by `created_at` descending
  - [ ] 2.2: Index `permission_requests` by `requester_id` and `status` for efficient lookups (verify schema index exists from Story 19.1)

- [ ] Task 3: `INetworkBackend` interface extension & `ConvexNetworkBackend` implementation (AC: #1, #2, #3, #4)
  - [ ] 3.1: Verify `requestPermission(intermediary_id: string, mutual_contact_hash: string)` exists on `INetworkBackend` interface (defined in Story 19.1) — returns `Promise<ServiceResult<{ request_id: string }>>`
  - [ ] 3.2: Verify `getOutboundRequests()` exists on `INetworkBackend` interface — returns `Promise<ServiceResult<PermissionRequest[]>>`
  - [ ] 3.3: Implement `requestPermission()` in `ConvexNetworkBackend` — call the Convex `requestPermission` mutation, map Convex errors (`MAX_PENDING_REQUESTS_EXCEEDED`, `COOLDOWN_ACTIVE`) to ServiceResult error codes
  - [ ] 3.4: Implement `getOutboundRequests()` in `ConvexNetworkBackend` — call the Convex `getOutboundRequests` query

- [ ] Task 4: `NetworkService.requestIntroduction()` method (AC: #1, #2, #3, #4)
  - [ ] 4.1: Add `requestIntroduction(params: RequestIntroductionParams)` to `NetworkService` (`src/services/kg/NetworkService.ts`) — accepts `{ intermediary_entity_id: string; mutual_contact_hash: string }`
  - [ ] 4.2: Resolve `intermediary_entity_id` to a `networkUserId` by reading the `network_match` observation on the Contact entity (from Story 20.3)
  - [ ] 4.3: Validate network is enabled (`network.enabled` Setting must be `true`) — return `NETWORK_NOT_ENABLED` error if disabled
  - [ ] 4.4: Delegate to `INetworkBackend.requestPermission(networkUserId, mutual_contact_hash)`
  - [ ] 4.5: Return `ServiceResult<{ request_id: string }>` — propagate `MAX_PENDING_REQUESTS_EXCEEDED` and `COOLDOWN_ACTIVE` error codes from backend

- [ ] Task 5: `NetworkService.getOutboundRequests()` method (AC: #4)
  - [ ] 5.1: Add `getOutboundRequests()` to `NetworkService` — delegates to `INetworkBackend.getOutboundRequests()`
  - [ ] 5.2: Return `ServiceResult<PermissionRequest[]>` with each request including `request_id`, `intermediary_id`, `mutual_contact_hash`, `status`, `created_at`, `expires_at`

- [ ] Task 6: Types & Zod schemas (AC: #1, #2, #3, #4)
  - [ ] 6.1: Add `RequestIntroductionParams` and `PermissionRequest` types to `src/types/network.ts` (or create if not existing from prior stories) — all fields `snake_case`
  - [ ] 6.2: Add Zod schemas to `src/electron/validation/schemas.ts` under `schemas.network.requestIntro` and `schemas.network.getOutboundRequests` — validate `intermediary_entity_id` as UUID, `mutual_contact_hash` as non-empty string

- [ ] Task 7: IPC handlers — `network:request-intro` and `network:get-outbound-requests` (AC: #1, #2, #3, #4)
  - [ ] 7.1: Create `src/electron/handlers/migrated/networkIntroHandlers.ts` — separate from the existing `networkHandlers.ts` (which handles `app:getNetworkStatus` for offline detection)
  - [ ] 7.2: Register `network:request-intro` handler using factory pattern — validate with Zod schema, delegate to `NetworkService.requestIntroduction()`, return `ServiceResult<{ request_id: string }>`
  - [ ] 7.3: Register `network:get-outbound-requests` handler using factory pattern — validate with Zod schema (empty object), delegate to `NetworkService.getOutboundRequests()`, return `ServiceResult<PermissionRequest[]>`
  - [ ] 7.4: Add rate limiting to `network:request-intro` — max 20 requests per minute (defensive measure on top of Convex server-side limit)
  - [ ] 7.5: Import and register `registerNetworkIntroHandlers` in `src/electron/handlers/registerHandlers.ts`

- [ ] Task 8: Security configuration (AC: #1)
  - [ ] 8.1: Add `'network:*'` to `channelWhitelist` in `src/electron/handlers/securityConfig.ts`
  - [ ] 8.2: Add `'network:'` to `allowedChannelPrefixes` in `src/preload/security.ts`
  - [ ] 8.3: Add `'network:request-intro'` to `auditSensitiveChannels` in `securityConfig.ts` (introduction requests are a sensitive action)

- [ ] Task 9: UI — "Request Introduction" button on confirmed network contact (AC: #1, #2, #3, #4)
  - [ ] 9.1: Create `src/renderer/src/components/network/RequestIntroButton.tsx` — renders a button on contacts that have a `network_match` observation with a `networkUserId`
  - [ ] 9.2: On click, call `window.kg.invoke('network:request-intro', { intermediary_entity_id, mutual_contact_hash })` via the preload bridge
  - [ ] 9.3: Handle `MAX_PENDING_REQUESTS_EXCEEDED` error — show translated message explaining the 10-request limit
  - [ ] 9.4: Handle `COOLDOWN_ACTIVE` error — show translated message with remaining cooldown time (compute from `cooldown_remaining_ms` in error details)
  - [ ] 9.5: On success, show a confirmation toast with the request status
  - [ ] 9.6: Disable the button while request is in flight (loading state)

- [ ] Task 10: UI — Outbound requests list (AC: #4)
  - [ ] 10.1: Create `src/renderer/src/components/network/OutboundRequestsList.tsx` — fetches and displays the user's pending outbound requests via `window.kg.invoke('network:get-outbound-requests', {})`
  - [ ] 10.2: Display each request with: intermediary name (resolved locally from KG), status badge ("pending" / "expired" / "granted" / "denied"), time submitted, expiry countdown for pending requests
  - [ ] 10.3: Use stable `request_id` as React key — NEVER array index
  - [ ] 10.4: Empty state when no outbound requests exist — translated message
  - [ ] 10.5: Wire into the network section of Settings/Profile (or a dedicated Network tab depending on layout from Story 19.3)

- [ ] Task 11: i18n keys (AC: #1, #2, #3, #4)
  - [ ] 11.1: Add keys to `src/renderer/src/i18n/locales/en.json` under `network.introduction.*`:
    - `network.introduction.requestButton` — "Request Introduction"
    - `network.introduction.requestSuccess` — "Introduction request sent"
    - `network.introduction.pendingLimitReached` — "You have reached the maximum of 10 pending introduction requests. Please wait for existing requests to be resolved."
    - `network.introduction.cooldownActive` — "You cannot request an introduction through this contact for {{days}} more days."
    - `network.introduction.networkNotEnabled` — "Join the network to request introductions."
    - `network.introduction.outboundTitle` — "Your Introduction Requests"
    - `network.introduction.outboundEmpty` — "No pending introduction requests."
    - `network.introduction.statusPending` — "Pending"
    - `network.introduction.statusExpired` — "Expired"
    - `network.introduction.statusGranted` — "Granted"
    - `network.introduction.statusDenied` — "Denied"
    - `network.introduction.expiresIn` — "Expires in {{days}} days"
    - `network.introduction.requestedOn` — "Requested on {{date}}"
  - [ ] 11.2: Add corresponding French translations to `src/renderer/src/i18n/locales/fr.json`
  - [ ] 11.3: Add all new i18n keys to `tests/setup/vitest.setup.ts` `resources.en.translation`

- [ ] Task 12: Accessibility (AC: #1, #4)
  - [ ] 12.1: `RequestIntroButton` — add `aria-label` with translated "Request introduction through {{contactName}}"
  - [ ] 12.2: `OutboundRequestsList` — use semantic `<ul>` / `<li>` structure, `aria-current` on active items, `role="status"` on status badges
  - [ ] 12.3: Any confirmation or error dialogs must include `DialogDescription` (even `sr-only`)
  - [ ] 12.4: All interactive elements keyboard-navigable with visible focus indicators

- [ ] Task 13: Unit tests — Convex mutations (AC: #1, #2, #3)
  - [ ] 13.1: Test `requestPermission` mutation — happy path creates request with `status: "pending"` and correct `expires_at`
  - [ ] 13.2: Test `requestPermission` mutation — rejects when user has 10 pending requests (`MAX_PENDING_REQUESTS_EXCEEDED`)
  - [ ] 13.3: Test `requestPermission` mutation — rejects when 30-day cooldown is active (`COOLDOWN_ACTIVE`) with remaining time
  - [ ] 13.4: Test `requestPermission` mutation — allows request after cooldown expires (31+ days since denial)
  - [ ] 13.5: Test `getOutboundRequests` query — returns only requests for authenticated user

- [ ] Task 14: Unit tests — NetworkService (AC: #1, #2, #3, #4)
  - [ ] 14.1: Test `requestIntroduction()` — happy path resolves entity to networkUserId and delegates to backend
  - [ ] 14.2: Test `requestIntroduction()` — returns `NETWORK_NOT_ENABLED` when network is disabled
  - [ ] 14.3: Test `requestIntroduction()` — returns entity not found error when intermediary has no `network_match` observation
  - [ ] 14.4: Test `requestIntroduction()` — propagates `MAX_PENDING_REQUESTS_EXCEEDED` from backend
  - [ ] 14.5: Test `requestIntroduction()` — propagates `COOLDOWN_ACTIVE` with remaining time from backend
  - [ ] 14.6: Test `getOutboundRequests()` — delegates to backend and returns results

- [ ] Task 15: Unit tests — IPC handlers (AC: #1, #4)
  - [ ] 15.1: Test `network:request-intro` handler — validates params via Zod, delegates to service, returns ServiceResult
  - [ ] 15.2: Test `network:request-intro` handler — rejects invalid UUID for `intermediary_entity_id`
  - [ ] 15.3: Test `network:get-outbound-requests` handler — returns outbound requests list

- [ ] Task 16: Unit tests — UI components (AC: #1, #2, #3, #4)
  - [ ] 16.1: Test `RequestIntroButton` renders for contacts with `network_match` observation
  - [ ] 16.2: Test `RequestIntroButton` shows loading state during request
  - [ ] 16.3: Test `RequestIntroButton` displays limit-reached message on `MAX_PENDING_REQUESTS_EXCEEDED`
  - [ ] 16.4: Test `RequestIntroButton` displays cooldown message with remaining days on `COOLDOWN_ACTIVE`
  - [ ] 16.5: Test `OutboundRequestsList` renders requests with correct status badges
  - [ ] 16.6: Test `OutboundRequestsList` renders empty state when no requests
  - [ ] 16.7: Test all components use i18n keys (no raw strings)
  - [ ] 16.8: Test accessibility — `aria-label` on button, semantic list structure

- [ ] Task 17: Verify build passes (AC: all)
  - [ ] 17.1: `npm run typecheck` passes with zero errors
  - [ ] 17.2: `npm run lint` passes with zero warnings
  - [ ] 17.3: `npm run test:unit` passes — all new and existing tests green

## Dev Notes

### Architecture Patterns (MUST follow)

- **Backend snake_case**: All service methods, DB fields, IPC params, Convex schema fields use `snake_case` — `intermediary_id`, `mutual_contact_hash`, `request_id`, `created_at`, `expires_at`, `cooldown_remaining_ms`
- **Frontend camelCase**: React component props and local state use `camelCase` — `intermediaryEntityId`, `mutualContactHash`, `requestId`, `isLoading`
- **Factory-pattern IPC handlers**: Follow the exact pattern in `src/electron/handlers/migrated/` — register via `factory.register({ channel, schema, handler })` with Zod validation
- **ServiceResult pattern**: All service methods return `Promise<ServiceResult<T>>` with `{ success, data?, error? }`
- **Options object pattern**: Functions with >4 parameters must use an options object

### Handler File Strategy

The existing `networkHandlers.ts` registers `app:getNetworkStatus` for offline detection (Story 6-8). Create a **separate** `networkIntroHandlers.ts` for the PersonalFLOW network introduction channels (`network:request-intro`, `network:get-outbound-requests`). This avoids polluting the offline-detection handler with unrelated network-effect logic and follows the single-responsibility pattern seen in the codebase (e.g., `contactDetailHandlers.ts` vs `contactTagHandlers.ts`).

### Convex Mutation Design

The `requestPermission` Convex mutation MUST enforce both the 10-request limit and 30-day cooldown server-side (not just client-side). Client-side checks are a UX convenience; server-side enforcement is the security boundary. The mutation should:

```typescript
// convex/permission_requests.ts (pseudocode)
export const requestPermission = mutation({
  args: {
    intermediary_id: v.id('users'),
    mutual_contact_hash: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError('UNAUTHENTICATED');

    // 1. Check 10-pending limit
    const pending = await ctx.db
      .query('permission_requests')
      .withIndex('by_requester_status', (q) =>
        q.eq('requester_id', identity.subject).eq('status', 'pending')
      )
      .collect();
    if (pending.length >= 10) {
      throw new ConvexError({ code: 'MAX_PENDING_REQUESTS_EXCEEDED' });
    }

    // 2. Check 30-day cooldown
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const denied = await ctx.db
      .query('permission_requests')
      .withIndex('by_requester_intermediary', (q) =>
        q
          .eq('requester_id', identity.subject)
          .eq('intermediary_id', args.intermediary_id)
      )
      .filter((q) =>
        q.and(
          q.eq(q.field('status'), 'denied'),
          q.gt(q.field('denied_at'), thirtyDaysAgo)
        )
      )
      .first();
    if (denied) {
      const remaining =
        denied.denied_at + 30 * 24 * 60 * 60 * 1000 - Date.now();
      throw new ConvexError({
        code: 'COOLDOWN_ACTIVE',
        cooldown_remaining_ms: remaining,
      });
    }

    // 3. Create the request
    const request_id = await ctx.db.insert('permission_requests', {
      requester_id: identity.subject,
      intermediary_id: args.intermediary_id,
      mutual_contact_hash: args.mutual_contact_hash,
      status: 'pending',
      created_at: Date.now(),
      expires_at: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });

    return { request_id };
  },
});
```

### NetworkService Entity Resolution

The `requestIntroduction()` method receives an `intermediary_entity_id` (local KG entity UUID) and must resolve it to a Convex `networkUserId`. This comes from the `network_match` observation stored on the Contact entity during discovery (Story 20.3). The resolution flow:

```
intermediary_entity_id (local UUID)
  → EntityService.getEntity(id)
  → find observation where type = "network_match"
  → extract networkUserId from observation data
  → pass to INetworkBackend.requestPermission(networkUserId, mutual_contact_hash)
```

### Error Code Mapping

| Convex Error                    | ServiceResult Error Code        | User-Facing i18n Key                        |
| ------------------------------- | ------------------------------- | ------------------------------------------- |
| `MAX_PENDING_REQUESTS_EXCEEDED` | `MAX_PENDING_REQUESTS_EXCEEDED` | `network.introduction.pendingLimitReached`  |
| `COOLDOWN_ACTIVE`               | `COOLDOWN_ACTIVE`               | `network.introduction.cooldownActive`       |
| `UNAUTHENTICATED`               | `NETWORK_NOT_AUTHENTICATED`     | (should not happen — network join required) |
| Network failure                 | `NETWORK_REQUEST_FAILED`        | Generic error toast                         |

### Mutual Contact Hash

The `mutual_contact_hash` identifies which specific N+2 contact the requester wants to be introduced to. It is a SHA-256 hash of the contact's identifier (from the discovery phase). The intermediary resolves this hash locally to determine which of their contacts is being asked about (Story 21.2). The requester obtains this hash from the `DiscoveryResult.contacts` array (Story 20.4), where each confirmed match includes the hash used during discovery.

### 7-Day Expiry

The `expires_at` timestamp is set server-side during creation. Expiry enforcement is handled by the `cleanupExpired` Convex scheduled action (Story 21.6). This story only needs to **set** the expiry; it does not need to implement the cleanup job.

### Files to Create

| File                                                                   | Purpose                                                                    |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `src/electron/handlers/migrated/networkIntroHandlers.ts`               | IPC handlers for `network:request-intro`, `network:get-outbound-requests`  |
| `src/renderer/src/components/network/RequestIntroButton.tsx`           | UI button to request introduction on confirmed network contacts            |
| `src/renderer/src/components/network/OutboundRequestsList.tsx`         | UI list of user's outbound introduction requests                           |
| `convex/permission_requests.ts`                                        | Convex mutation + query (may already exist from Story 19.1 — extend if so) |
| `tests/unit/services/NetworkService.requestIntroduction.test.ts`       | Unit tests for NetworkService method                                       |
| `tests/unit/handlers/networkIntroHandlers.test.ts`                     | Unit tests for IPC handlers                                                |
| `tests/unit/renderer/components/network/RequestIntroButton.test.tsx`   | UI component tests                                                         |
| `tests/unit/renderer/components/network/OutboundRequestsList.test.tsx` | UI component tests                                                         |

### Files to Modify

| File                                        | Change                                                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `src/services/kg/NetworkService.ts`         | Add `requestIntroduction()` and `getOutboundRequests()` methods                            |
| `src/types/network.ts`                      | Add `RequestIntroductionParams`, `PermissionRequest` types                                 |
| `src/electron/validation/schemas.ts`        | Add `schemas.network.requestIntro`, `schemas.network.getOutboundRequests`                  |
| `src/electron/handlers/registerHandlers.ts` | Import and register `registerNetworkIntroHandlers`                                         |
| `src/electron/handlers/securityConfig.ts`   | Add `network:*` to `channelWhitelist`, `network:request-intro` to `auditSensitiveChannels` |
| `src/preload/security.ts`                   | Add `'network:'` to `allowedChannelPrefixes`                                               |
| `src/renderer/src/i18n/locales/en.json`     | Add `network.introduction.*` keys                                                          |
| `src/renderer/src/i18n/locales/fr.json`     | Add French translations                                                                    |
| `tests/setup/vitest.setup.ts`               | Add new i18n keys to mock resources                                                        |

### Dependencies (from prior stories)

- **Story 19.1**: `INetworkBackend` interface, `ConvexNetworkBackend`, Convex schema with `permission_requests` table and indexes
- **Story 19.3**: `NetworkService` class, `network.enabled` Setting entity, `network:*` IPC channel infrastructure
- **Story 20.3**: `network_match` observations on Contact entities with `networkUserId`
- **Story 20.4**: `DiscoveryResult.contacts` array with confirmed matches and `mutual_contact_hash`

### What This Story Does NOT Include

- No intermediary notification UI (Story 21.2)
- No grant/deny permission flow (Stories 21.3, 21.4)
- No encrypted card delivery (Story 21.5)
- No expiry cleanup job (Story 21.6)
- No auto-accept logic (Story 21.7)
- No introduction inbox (Story 22.1)

### Testing Approach

- **Convex mutations**: Test with Convex test utilities (`convex-test` or equivalent) — verify limit enforcement, cooldown logic, and expiry timestamp
- **NetworkService**: Mock `INetworkBackend` and `EntityService` — verify entity resolution, error propagation, network-enabled check
- **IPC handlers**: Mock `NetworkService` — verify Zod validation, ServiceResult wrapping, rate limiting
- **UI components**: Mock `window.kg.invoke` — verify rendering, error handling, loading states, i18n usage, accessibility attributes
- All tests must use `vi.mock` for external dependencies — no real Convex calls in unit tests

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-21-introductions-permissions.md#Story 21.1] — Full story and epic context
- [Source: _bmad-output/planning-artifacts/archive/epics-network-effect.md#Requirements] — FR10, FR13, FR15, FR16, NFR13, NFR14
- [Source: src/electron/handlers/migrated/networkHandlers.ts] — Existing network status handler (separate concern)
- [Source: src/electron/handlers/migrated/macContactHandlers.ts] — Factory-pattern handler reference
- [Source: src/electron/validation/schemas.ts] — Zod schema conventions
- [Source: src/electron/handlers/registerHandlers.ts] — Handler registration pattern
- [Source: src/electron/handlers/securityConfig.ts] — Channel whitelist and audit config
- [Source: src/preload/security.ts] — Preload channel allowlist

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
