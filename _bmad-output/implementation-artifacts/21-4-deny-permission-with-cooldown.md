# Story 21.4: Deny Permission with Cooldown

Status: ready-for-dev

## Story

As an N+1 intermediary,
I want to deny a permission request with a 30-day cooldown preventing re-requests,
So that I can control introductions without being repeatedly asked.

## Acceptance Criteria

1. **Given** the intermediary reviews a pending permission request **When** they click "Deny" / "Decline" **Then** the system calls `INetworkBackend.denyPermission()` with the request ID (FR13) **And** the permission request status is updated to "denied" **And** the denied timestamp is recorded for cooldown enforcement

2. **Given** a request has been denied **When** the same requester attempts to request an introduction through the same intermediary for the same mutual contact **Then** the system enforces a 30-day cooldown and blocks the request (FR13, NFR14)

3. **Given** the deny operation **When** it completes **Then** the `network:deny` IPC handler returns a ServiceResult confirming success **And** the request is removed from the intermediary's pending list **And** the requester is NOT notified of the denial reason (privacy of the intermediary's decision)

## Tasks / Subtasks

- [ ] Task 1: Convex `denyPermission` mutation (AC: 1)
  - [ ] 1.1: Implement `denyPermission` mutation in `convex/permission_requests.ts` — accepts `request_id`, validates the caller is the intermediary on that request, sets `status = "denied"` and `denied_at = Date.now()`
  - [ ] 1.2: Add index on `permission_requests` table: `by_requester_intermediary_mutual` on `[requester_id, intermediary_id, mutual_hash, status]` for efficient cooldown lookups
  - [ ] 1.3: Return the updated permission request row (or just `{ success: true }`) to the caller

- [ ] Task 2: Convex `requestPermission` cooldown check (AC: 2)
  - [ ] 2.1: In the existing `requestPermission` mutation (Story 21.1), add a pre-check query: find any `permission_requests` row where `requester_id`, `intermediary_id`, `mutual_hash` match AND `status = "denied"` AND `denied_at + 30 days > Date.now()`
  - [ ] 2.2: If a cooldown-active denial exists, throw a ConvexError with code `COOLDOWN_ACTIVE` and include `cooldown_remaining_ms` in the error data
  - [ ] 2.3: Ensure expiry (Story 21.6) does NOT trigger cooldown — only rows with `status = "denied"` are checked, not `status = "expired"`

- [ ] Task 3: `NetworkService.denyPermission()` (AC: 1, 3)
  - [ ] 3.1: Add `denyPermission(request_id: string): Promise<ServiceResult<void>>` to `NetworkService` in `src/services/kg/NetworkService.ts`
  - [ ] 3.2: Delegate to `INetworkBackend.denyPermission(request_id)` which calls the Convex mutation
  - [ ] 3.3: Return `ServiceResult` with success/error following established pattern
  - [ ] 3.4: Log denial at `info` level (request ID only, no user-identifying data)

- [ ] Task 4: `INetworkBackend` interface update (AC: 1)
  - [ ] 4.1: Verify `denyPermission(request_id: string): Promise<void>` exists on the `INetworkBackend` interface (defined in Story 19.1) — if missing, add it
  - [ ] 4.2: Implement `denyPermission` in the Convex backend adapter (`ConvexNetworkBackend`) — calls the Convex `denyPermission` mutation via the Convex client

- [ ] Task 5: `network:deny` IPC handler (AC: 3)
  - [ ] 5.1: Add `DenyPermissionRequest` and `DenyPermissionResponse` contract types in `src/electron/contracts/`
  - [ ] 5.2: Create Zod schema `DenyPermissionRequestSchema = z.object({ request_id: z.string() })`
  - [ ] 5.3: Register handler via factory pattern in `src/electron/handlers/migrated/networkHandlers.ts`:
    ```typescript
    factory.register<DenyPermissionRequest, DenyPermissionResponse>({
      channel: 'network:deny',
      schema: DenyPermissionRequestSchema,
      handler: async (params) => {
        return services.networkService.denyPermission(params.request_id);
      },
    });
    ```
  - [ ] 5.4: Verify `network:` prefix is in the allowed channel list in `src/preload/security.ts` (should exist from Story 19.1)

- [ ] Task 6: "Deny" button in pending requests UI (AC: 1, 3)
  - [ ] 6.1: In the pending requests list component (Story 21.2), wire the "Deny" / "Decline" button to call `window.kg.network.deny({ request_id })`
  - [ ] 6.2: Add confirmation step before denial — a brief inline confirmation or small dialog (not a full modal) asking "Decline this introduction request?"
  - [ ] 6.3: On success, optimistically remove the request from the pending list (Convex reactive subscription will also remove it)
  - [ ] 6.4: On error, show error toast with translated message
  - [ ] 6.5: Add `aria-label` to the Deny button: `t('network.denyRequestAriaLabel', { requester: requesterName })`
  - [ ] 6.6: If using a confirmation dialog, include `DialogDescription` (use `sr-only` class if visually hidden)

- [ ] Task 7: Requester-side handling (AC: 2, 3)
  - [ ] 7.1: On the requester's outbound requests view, denied requests should NOT show "Denied" status — they should silently disappear or show a neutral "No longer available" status after some delay
  - [ ] 7.2: When the requester attempts a new request that hits the cooldown, display a user-friendly message: `t('network.cooldownActive', { days: remainingDays })` — do NOT reveal it was denied, just say "You can request again in X days"
  - [ ] 7.3: The Convex reactive subscription for outbound requests should filter out denied requests or map them to a neutral display status

- [ ] Task 8: i18n keys (AC: 1, 2, 3)
  - [ ] 8.1: Add all new translation keys to `src/renderer/src/i18n/locales/en.json` under `network` namespace
  - [ ] 8.2: Add all new translation keys to `src/renderer/src/i18n/locales/fr.json` under `network` namespace

- [ ] Task 9: Test coverage
  - [ ] 9.1: Unit test — `NetworkService.denyPermission()` calls backend adapter and returns ServiceResult
  - [ ] 9.2: Unit test — `NetworkService.denyPermission()` handles backend errors gracefully
  - [ ] 9.3: Unit test — IPC handler validates `request_id` via Zod schema (rejects missing/invalid)
  - [ ] 9.4: Unit test — IPC handler delegates to `NetworkService.denyPermission()`
  - [ ] 9.5: Integration test — Convex `denyPermission` mutation sets `status = "denied"` and records `denied_at`
  - [ ] 9.6: Integration test — Convex `requestPermission` mutation rejects requests within 30-day cooldown window
  - [ ] 9.7: Integration test — Convex `requestPermission` mutation allows requests after 30-day cooldown expires
  - [ ] 9.8: Integration test — Expiry (status = "expired") does NOT trigger cooldown
  - [ ] 9.9: Unit test — Requester-side UI does not display "denied" status (shows neutral text or hides)
  - [ ] 9.10: Unit test — Cooldown error displays remaining days without revealing denial
  - [ ] 9.11: Accessibility test — Deny button has proper `aria-label`, confirmation dialog has `DialogDescription`

## Dev Notes

### Cooldown Enforcement

The 30-day cooldown is enforced **server-side in Convex**, not locally. This is critical because:

1. The requester's local client must not be trusted to enforce cooldowns — a modified client could bypass them
2. The Convex `requestPermission` mutation is the single point of enforcement
3. The cooldown query uses: `denied_at + (30 * 24 * 60 * 60 * 1000) > Date.now()` (30 days in milliseconds)

**Cooldown scope**: The cooldown applies to the specific triple of `(requester_id, intermediary_id, mutual_hash)`. The same requester CAN request introductions through the same intermediary for a DIFFERENT mutual contact. The same requester CAN request introductions through a DIFFERENT intermediary for the same mutual contact.

**Cooldown constant**: Define `DENY_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000` in `convex/constants.ts` (or equivalent shared location) so it is not a magic number.

### Privacy Considerations

This is the most privacy-sensitive operation in the introduction flow:

1. **Requester must NOT know they were denied** — The denied request should silently disappear from the requester's view or show a neutral "No longer available" status. Never show "Denied" or "Declined" text
2. **No notification to requester** — Unlike grants (which trigger card delivery), denials produce NO notification, NO push, NO in-app alert to the requester
3. **Cooldown message is neutral** — When the requester hits the cooldown, the message says "You can request again in X days" without explaining WHY the cooldown exists. This could be mistaken for a rate limit, which is intentional
4. **Audit logging omits user data** — Log only `request_id` at info level, never requester email/name or mutual contact identity
5. **Intermediary's decision is private** — The intermediary's denial reason (if we ever add one) must never be transmitted to the requester

### Convex Schema Reference

The `permission_requests` table (from Story 19.1):

```typescript
// convex/schema.ts
permission_requests: defineTable({
  requester_id: v.id('users'),
  intermediary_id: v.id('users'),
  mutual_hash: v.string(), // SHA-256 hash of the mutual contact
  status: v.union(
    v.literal('pending'),
    v.literal('granted'),
    v.literal('denied'),
    v.literal('expired')
  ),
  created_at: v.number(),
  denied_at: v.optional(v.number()), // Set only when status = "denied"
  granted_at: v.optional(v.number()), // Set only when status = "granted"
  expired_at: v.optional(v.number()), // Set only when status = "expired"
})
  .index('by_intermediary_status', ['intermediary_id', 'status'])
  .index('by_requester_status', ['requester_id', 'status'])
  .index('by_requester_intermediary_mutual', [
    'requester_id',
    'intermediary_id',
    'mutual_hash',
    'status',
  ]);
```

### IPC Contract Types

```typescript
// src/electron/contracts/networkContracts.ts (extend existing)
export interface DenyPermissionRequest {
  request_id: string;
}

export interface DenyPermissionResponse {
  denied: boolean;
}
```

### Convex Mutation Pseudocode

```typescript
// convex/permission_requests.ts
export const denyPermission = mutation({
  args: { request_id: v.id('permission_requests') },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError('UNAUTHENTICATED');

    const request = await ctx.db.get(args.request_id);
    if (!request) throw new ConvexError('REQUEST_NOT_FOUND');
    if (request.status !== 'pending')
      throw new ConvexError('REQUEST_NOT_PENDING');

    // Verify caller is the intermediary
    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk_id', (q) => q.eq('clerk_id', identity.subject))
      .unique();
    if (!user || request.intermediary_id !== user._id) {
      throw new ConvexError('UNAUTHORIZED');
    }

    await ctx.db.patch(args.request_id, {
      status: 'denied',
      denied_at: Date.now(),
    });

    return { success: true };
  },
});
```

### Cooldown Check in `requestPermission`

```typescript
// Add to existing requestPermission mutation (Story 21.1)
const recentDenial = await ctx.db
  .query('permission_requests')
  .withIndex('by_requester_intermediary_mutual', (q) =>
    q
      .eq('requester_id', requesterUser._id)
      .eq('intermediary_id', args.intermediary_id)
      .eq('mutual_hash', args.mutual_hash)
      .eq('status', 'denied')
  )
  .order('desc')
  .first();

if (recentDenial && recentDenial.denied_at) {
  const cooldownEnd = recentDenial.denied_at + DENY_COOLDOWN_MS;
  if (cooldownEnd > Date.now()) {
    throw new ConvexError({
      code: 'COOLDOWN_ACTIVE',
      cooldown_remaining_ms: cooldownEnd - Date.now(),
    });
  }
}
```

### i18n Keys to Add

**en.json:**

```json
{
  "network": {
    "denyRequest": "Decline",
    "denyRequestAriaLabel": "Decline introduction request from {{requester}}",
    "denyConfirmation": "Decline this introduction request?",
    "denyConfirmationDescription": "The requester will not be notified of your decision.",
    "denySuccess": "Request declined",
    "denyError": "Could not decline request. Please try again.",
    "requestNoLongerAvailable": "No longer available",
    "cooldownActive": "You can request again in {{days}} days",
    "cooldownActiveDetailed": "This introduction cannot be requested right now. You can try again in {{days}} days."
  }
}
```

**fr.json:**

```json
{
  "network": {
    "denyRequest": "Refuser",
    "denyRequestAriaLabel": "Refuser la demande de mise en relation de {{requester}}",
    "denyConfirmation": "Refuser cette demande de mise en relation ?",
    "denyConfirmationDescription": "Le demandeur ne sera pas notifie de votre decision.",
    "denySuccess": "Demande refusee",
    "denyError": "Impossible de refuser la demande. Veuillez reessayer.",
    "requestNoLongerAvailable": "Plus disponible",
    "cooldownActive": "Vous pourrez refaire une demande dans {{days}} jours",
    "cooldownActiveDetailed": "Cette mise en relation ne peut pas etre demandee pour le moment. Vous pourrez reessayer dans {{days}} jours."
  }
}
```

### Existing Code to Reuse

| What                                 | Location                                                         | Use Instead Of              |
| ------------------------------------ | ---------------------------------------------------------------- | --------------------------- |
| INetworkBackend interface            | `src/services/kg/network/INetworkBackend.ts` (Story 19.1)        | Creating new interface      |
| NetworkService                       | `src/services/kg/NetworkService.ts` (Story 19.1)                 | Creating new service        |
| networkHandlers.ts                   | `src/electron/handlers/migrated/networkHandlers.ts` (Story 19.1) | Creating new handler file   |
| Pending requests UI                  | Story 21.2 component                                             | Creating new list component |
| Convex permission_requests table     | `convex/schema.ts` (Story 19.1)                                  | Creating new table          |
| Factory-pattern handler registration | `src/electron/handlers/registerHandlers.ts`                      | Direct `ipcMain.handle()`   |

### What This Story Does NOT Include

- No notification system for denials (intentionally absent per privacy design)
- No "reason for denial" field (may be added in a future story)
- No admin/moderator override of cooldowns
- No configurable cooldown duration (hardcoded 30 days per NFR14)
- No batch deny (one request at a time)
- No undo for denials (denial is final, though the cooldown eventually expires)

### Architecture Compliance

**Naming Conventions (CRITICAL):**

- Backend/Convex: `snake_case` — `request_id`, `denied_at`, `cooldown_remaining_ms`, `mutual_hash`
- Frontend/React: `camelCase` — `requestId`, `deniedAt`, `cooldownRemainingMs`, `mutualHash`
- Transformer layer converts at IPC boundary in `networkHandlers.ts`

**IPC Pattern:**

- Channel: `network:deny` (follows existing `network:*` prefix)
- Handler: factory-pattern `factory.register<DenyPermissionRequest, DenyPermissionResponse>(...)`
- Validation: Zod schema for `request_id`
- Return: `ServiceResult<DenyPermissionResponse>`

### Pre-mortem Risk Analysis

| Risk                                          | Severity | Mitigation                                                             |
| --------------------------------------------- | -------- | ---------------------------------------------------------------------- |
| **Requester sees "Denied" status**            | Critical | Filter denied status in requester's subscription; map to neutral text  |
| **Cooldown bypassed client-side**             | Critical | Enforce server-side in Convex mutation only; client check is UX-only   |
| **Race condition: deny + grant same request** | Major    | Convex mutation checks `status = "pending"` atomically before updating |
| **Cooldown query performance**                | Minor    | Compound index `by_requester_intermediary_mutual` ensures O(1) lookup  |
| **30-day constant drift**                     | Minor    | Use `DENY_COOLDOWN_MS` constant, not magic numbers                     |

### Testing Requirements

**Test Framework:** Vitest (unit/integration), Convex test harness (Convex mutations)

**Coverage Target:** 80%+ for new code

**Required Tests:**

1. `NetworkService.denyPermission()` — success path returns `{ success: true }`
2. `NetworkService.denyPermission()` — backend error returns `{ success: false, error: { code, message } }`
3. IPC handler rejects missing `request_id`
4. IPC handler rejects non-string `request_id`
5. Convex `denyPermission` — sets status to "denied" and records `denied_at`
6. Convex `denyPermission` — rejects if caller is not the intermediary
7. Convex `denyPermission` — rejects if request is not "pending"
8. Convex `requestPermission` — blocks request within 30-day cooldown
9. Convex `requestPermission` — allows request after 30-day cooldown expires
10. Convex `requestPermission` — expiry does NOT trigger cooldown
11. Cooldown error includes `cooldown_remaining_ms` for UI display
12. UI Deny button has correct `aria-label`
13. UI does not display "denied" status to requester

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-21-introductions-permissions.md#Story 21.4] — Story requirements
- [Source: _bmad-output/planning-artifacts/archive/epics-network-effect.md#FR13] — Deny with cooldown requirement
- [Source: _bmad-output/planning-artifacts/archive/epics-network-effect.md#NFR14] — 30-day cooldown mandate
- [Source: _bmad-output/planning-artifacts/archive/epics-network-effect.md#NFR12] — INetworkBackend portability interface
- [Source: _bmad-output/planning-artifacts/epics/epic-19-network-identity-registration.md#Story 19.1] — Backend setup, schema, INetworkBackend
- [Source: _bmad-output/planning-artifacts/epics/epic-21-introductions-permissions.md#Story 21.1] — requestPermission mutation (cooldown check added here)
- [Source: _bmad-output/planning-artifacts/epics/epic-21-introductions-permissions.md#Story 21.2] — Pending requests UI (Deny button lives here)
- [Source: _bmad-output/planning-artifacts/epics/epic-21-introductions-permissions.md#Story 21.6] — Expiry (no cooldown, contrast with denial)

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
