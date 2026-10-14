# Story 21.6: Permission Request Expiry

Status: ready-for-dev

## Story

As a system administrator,
I want permission requests to automatically expire after 7 days if unanswered,
So that stale requests don't accumulate and users aren't indefinitely waiting.

## Acceptance Criteria

1. **Given** a permission request with status "pending" and an `expires_at` timestamp 7 days from creation **When** the current time exceeds `expires_at` **Then** a Convex scheduled action (`cleanupExpired`) sets the request status to "expired" (FR15)

2. **Given** a permission request has expired **When** the requester checks their outbound requests **Then** the request shows as "Expired" and the requester can submit a new request (no cooldown for expiry, only for denials)

3. **Given** a permission request has expired **When** the intermediary checks their pending requests **Then** the expired request is no longer shown in their pending list

4. **Given** the `cleanupExpired` action **When** it runs on its schedule **Then** it processes all requests where `expires_at < now()` and `status = "pending"`, setting them to "expired"

## Tasks / Subtasks

- [ ] Task 1: Convex `cleanupExpired` scheduled action (AC: #1, #4)
  - [ ] 1.1: Create `cleanupExpiredPermissionRequests` internal mutation in the Convex `permission_requests` module — query all documents where `status === "pending"` AND `expires_at < Date.now()`, then patch each to `status: "expired"`
  - [ ] 1.2: Register the scheduled action in `convex/crons.ts` alongside the existing `rebuildBloomFilter` schedule — run every 15 minutes (`crons.interval("cleanupExpiredPermissionRequests", { minutes: 15 }, internal.permission_requests.cleanupExpired)`)
  - [ ] 1.3: Add a `status` index to the `permission_requests` table schema if not already present — `by_status: defineIndex("by_status", ["status"])` for efficient pending-only queries
  - [ ] 1.4: Add a compound index `by_status_expires` on `["status", "expires_at"]` for the cleanup query to avoid full table scans

- [ ] Task 2: Update `requestPermission` mutation — exclude expired from 10-request limit (AC: #2)
  - [ ] 2.1: In the `requestPermission` mutation (Story 21.1), update the pending-request count query to filter `status === "pending"` only — expired requests must NOT count toward the NFR13 10-request limit
  - [ ] 2.2: Verify that the `expires_at` field is correctly set to `Date.now() + 7 * 24 * 60 * 60 * 1000` on new request creation (already implemented in Story 21.1 — verify only)

- [ ] Task 3: Outbound requests list — show "Expired" status + re-request (AC: #2)
  - [ ] 3.1: Update the outbound requests query (Story 21.1) to include requests with `status === "expired"` in results (alongside "pending", "approved", "denied")
  - [ ] 3.2: Add an "Expired" `Badge` variant in the outbound requests list component — use a muted/neutral color (e.g., `variant="secondary"` or a gray badge) to distinguish from "Denied" (which uses red/destructive)
  - [ ] 3.3: Add a "Re-request" `Button` next to expired requests — clicking it calls `requestPermission` mutation with the same target entity and intermediary, creating a fresh request with a new `expires_at`
  - [ ] 3.4: The "Re-request" button must NOT apply the denial cooldown — only denied requests have a cooldown period; expired requests allow immediate re-request

- [ ] Task 4: Intermediary pending list — filter out expired (AC: #3)
  - [ ] 4.1: Update the intermediary's pending requests query (Story 21.2) to filter strictly on `status === "pending"` — expired requests must not appear
  - [ ] 4.2: Verify that the query uses the `by_status` index (Task 1.3) for performance

- [ ] Task 5: Add i18n keys (AC: #2, #3)
  - [ ] 5.1: Add keys to `src/renderer/src/i18n/locales/en.json` under `network.permissions.*`:
    - `network.permissions.status.expired` = "Expired"
    - `network.permissions.reRequest` = "Re-request"
    - `network.permissions.reRequestTooltip` = "This request expired. You can submit a new one."
    - `network.permissions.expiredDescription` = "This request expired after 7 days without a response."
  - [ ] 5.2: Add corresponding French translations to `src/renderer/src/i18n/locales/fr.json`:
    - `network.permissions.status.expired` = "Expir\u00e9e"
    - `network.permissions.reRequest` = "Redemander"
    - `network.permissions.reRequestTooltip` = "Cette demande a expir\u00e9. Vous pouvez en soumettre une nouvelle."
    - `network.permissions.expiredDescription` = "Cette demande a expir\u00e9 apr\u00e8s 7 jours sans r\u00e9ponse."
  - [ ] 5.3: Add all new i18n keys to `tests/setup/vitest.setup.ts` resources

- [ ] Task 6: Test coverage (AC: all)
  - [ ] 6.1: Unit test `cleanupExpiredPermissionRequests` mutation — given 3 pending requests (2 expired, 1 not), verify only the 2 expired ones are set to "expired"
  - [ ] 6.2: Unit test `cleanupExpiredPermissionRequests` — given no expired requests, verify no mutations occur
  - [ ] 6.3: Unit test `cleanupExpiredPermissionRequests` — given requests with status "approved" or "denied" that have `expires_at < now()`, verify they are NOT modified (only "pending" requests are cleaned up)
  - [ ] 6.4: Unit test `requestPermission` — verify expired requests do NOT count toward the 10-request limit (create 10 expired + 1 new pending, expect success)
  - [ ] 6.5: Unit test outbound requests list — verify expired requests display "Expired" badge and "Re-request" button
  - [ ] 6.6: Unit test intermediary pending list — verify expired requests are NOT shown
  - [ ] 6.7: Unit test "Re-request" action — verify it creates a new request with fresh `expires_at` and does NOT trigger cooldown logic
  - [ ] 6.8: Integration test cron schedule — verify `cleanupExpiredPermissionRequests` is registered in `convex/crons.ts`

- [ ] Task 7: Verify build passes (AC: all)
  - [ ] 7.1: `npm run typecheck` passes with zero errors
  - [ ] 7.2: `npm run lint` passes with zero warnings
  - [ ] 7.3: `npm run test:unit` passes

## Dev Notes

### Expiry vs Denial -- Key Distinction

This is the most critical semantic difference in the permission system:

| Aspect                                 | Expired                              | Denied                                    |
| -------------------------------------- | ------------------------------------ | ----------------------------------------- |
| Cause                                  | 7 days elapsed without response      | Intermediary explicitly rejected          |
| Cooldown before re-request             | None -- immediate re-request allowed | Cooldown period applies (Story 21.1)      |
| Badge color                            | Neutral/gray (`variant="secondary"`) | Red/destructive (`variant="destructive"`) |
| Intermediary sees it                   | No -- removed from pending list      | Yes -- shown in resolved list             |
| Counts toward 10-request limit (NFR13) | No                                   | No (only "pending" counts)                |

The `requestPermission` mutation must check `status === "pending"` when counting active requests for the NFR13 limit. Both expired and denied requests are terminal states and must not block new requests.

### Scheduled Action Design

The `cleanupExpired` action runs as a Convex cron job every 15 minutes (more frequent than the 6-hour `rebuildBloomFilter` because expiry precision matters for UX):

```typescript
// convex/crons.ts
import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();

// Existing
crons.interval('rebuildBloomFilter', { hours: 6 }, internal.bloom.rebuild);

// New -- Story 21.6
crons.interval(
  'cleanupExpiredPermissionRequests',
  { minutes: 15 },
  internal.permission_requests.cleanupExpired
);

export default crons;
```

The cleanup mutation itself:

```typescript
// convex/permission_requests.ts (add to existing file)
export const cleanupExpired = internalMutation({
  handler: async (ctx) => {
    const now = Date.now();
    const expired = await ctx.db
      .query('permission_requests')
      .withIndex('by_status_expires', (q) =>
        q.eq('status', 'pending').lt('expires_at', now)
      )
      .collect();

    for (const request of expired) {
      await ctx.db.patch(request._id, { status: 'expired' });
    }

    return { processed: expired.length };
  },
});
```

**Important**: Use `internalMutation` (not `mutation`) since this is triggered by the cron scheduler, not by a client. The compound index `by_status_expires` ensures the query is efficient even with many requests.

### Naming Conventions

- **Backend (Convex mutations, queries)**: `snake_case` -- `expires_at`, `cleanup_expired`, `permission_requests`, `by_status_expires`
- **Frontend (React components)**: `camelCase` -- `isExpired`, `handleReRequest`, `expiresAt`
- **i18n keys**: dot-delimited lowercase -- `network.permissions.status.expired`

### Existing Code to Reuse

| Component/Module             | Path                                       | Purpose                                                          |
| ---------------------------- | ------------------------------------------ | ---------------------------------------------------------------- |
| `permission_requests` table  | `convex/schema.ts`                         | Table definition with `status`, `expires_at` fields (Story 19.1) |
| `requestPermission` mutation | `convex/permission_requests.ts`            | Create request, check limits (Story 21.1)                        |
| `crons.ts`                   | `convex/crons.ts`                          | Cron schedule registry (Story 20.1)                              |
| Outbound requests list       | Story 21.1 component                       | Display requester's outbound requests                            |
| Intermediary pending list    | Story 21.2 component                       | Display intermediary's pending requests                          |
| `Badge`                      | `src/renderer/src/ui/Badge.tsx`            | Status indicator variants                                        |
| `Button`                     | `src/renderer/src/ui/Button.tsx`           | Re-request action                                                |
| `useTranslation`             | `src/renderer/src/hooks/useTranslation.ts` | i18n hook                                                        |

### i18n Keys to Add

**English (`en.json`)**:

```json
{
  "network": {
    "permissions": {
      "status": {
        "expired": "Expired"
      },
      "reRequest": "Re-request",
      "reRequestTooltip": "This request expired. You can submit a new one.",
      "expiredDescription": "This request expired after 7 days without a response."
    }
  }
}
```

**French (`fr.json`)**:

```json
{
  "network": {
    "permissions": {
      "status": {
        "expired": "Expir\u00e9e"
      },
      "reRequest": "Redemander",
      "reRequestTooltip": "Cette demande a expir\u00e9. Vous pouvez en soumettre une nouvelle.",
      "expiredDescription": "Cette demande a expir\u00e9 apr\u00e8s 7 jours sans r\u00e9ponse."
    }
  }
}
```

### Testing Approach

- Convex mutation tests: Use Convex test utilities to seed `permission_requests` documents with various statuses and `expires_at` values, then invoke `cleanupExpired` and assert final states
- Frontend component tests: Mock the Convex queries to return requests with `status: "expired"`, verify badge rendering and re-request button behavior
- All new i18n keys must be added to `tests/setup/vitest.setup.ts` `resources.en.translation`
- Use `vi.useFakeTimers()` to control `Date.now()` for deterministic expiry testing

### DO NOT

- Do NOT expire requests with status "approved" or "denied" -- only "pending" requests are eligible for expiry
- Do NOT add a cooldown for expired requests -- cooldown logic (Story 21.1) applies only to denied requests
- Do NOT modify the `expires_at` value after request creation -- it is immutable once set
- Do NOT use `mutation` for the cleanup action -- use `internalMutation` since it is cron-triggered
- Do NOT hardcode the 7-day duration in multiple places -- derive from a shared constant (e.g., `PERMISSION_REQUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000`)
- Do NOT use array indices as React keys in request lists

### What This Story Does NOT Include

- No changes to the approval/denial flow (Story 21.2, 21.3)
- No notification when a request expires (could be a future enhancement)
- No admin override to extend expiry
- No bulk expiry management UI

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-21-introductions-permissions.md#Story 21.6] -- Full epic requirements, FR15
- [Source: convex/schema.ts] -- `permission_requests` table schema with `status`, `expires_at`
- [Source: convex/crons.ts] -- Existing cron schedule with `rebuildBloomFilter`
- [Source: convex/permission_requests.ts] -- `requestPermission` mutation (Story 21.1)
- [Source: Story 21.1 implementation] -- Outbound requests list, 10-request limit (NFR13)
- [Source: Story 21.2 implementation] -- Intermediary pending requests list

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
