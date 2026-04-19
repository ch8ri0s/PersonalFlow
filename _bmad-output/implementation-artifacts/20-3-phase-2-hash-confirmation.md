# Story 20.3: Phase 2 Hash Confirmation

Status: draft

## Story

As a network member,
I want the system to confirm bloom filter candidates with the server using only the candidate hashes,
So that false positives are eliminated while exposing only ~1% of my hashed contacts to the cloud.

## Acceptance Criteria

1. **Given** Phase 1 (local bloom filter check) has produced a list of candidate hashes **When** Phase 2 runs **Then** the system sends ONLY the candidate hashes (not the full contact list) to Convex via `INetworkBackend.confirmMatches()` (FR8) **And** the server returns confirmed matches with associated user IDs

2. **Given** the server receives candidate hashes **When** it processes them **Then** it checks each hash against the `identifier_hashes` table, excluding the requester's own hashes **And** returns only true matches (eliminating bloom filter false positives)

3. **Given** confirmed matches are returned **When** the system processes them **Then** it stores the confirmed network contacts locally (associated with the local Contact entity where possible) **And** the UI updates to show the discovery results

4. **Given** the confirmation request **When** sent to Convex **Then** the requester is authenticated and the request is rate-limited to prevent enumeration (NFR4)

## Tasks / Subtasks

- [ ] Task 1: Add `confirmMatches` Convex query + INetworkBackend method (AC: #1, #2, #4)
  - [ ] 1.1: Add `confirmMatches(candidateHashes: string[])` mutation in `convex/network.ts`
  - [ ] 1.2: Server-side: for each hash, query `identifier_hashes` table — exclude requester's own user_id
  - [ ] 1.3: Return array of `{ hash: string, user_id: string }` for true matches only
  - [ ] 1.4: Rate-limit: max 10 confirmation requests per user per hour (store request count in Convex)
  - [ ] 1.5: Implement `INetworkBackend.confirmMatches(hashes)` in `ConvexNetworkBackend`

- [ ] Task 2: Implement Phase 2 in NetworkService (AC: #1, #3)
  - [ ] 2.1: Add `confirmCandidates(candidateHashes: string[])` to NetworkService
  - [ ] 2.2: Send only candidate hashes (from Phase 1 in-memory store) to `INetworkBackend.confirmMatches()`
  - [ ] 2.3: Receive confirmed matches: `{ hash: string, user_id: string }[]`
  - [ ] 2.4: For each confirmed match, attempt to resolve hash back to a local Contact entity:
    - Re-hash local contact emails/phones and compare against confirmed hashes
    - If resolved: associate Convex `user_id` with local Contact entity via a new `network_user_id` observation
  - [ ] 2.5: Return `ServiceResult<ConfirmedMatch[]>` with resolved contact references

- [ ] Task 3: Persist confirmed network contacts locally (AC: #3)
  - [ ] 3.1: For each confirmed match with a resolved local Contact:
    - Create an Observation on the Contact entity: `{ type: 'network_match', value: convexUserId, confirmed_at: timestamp }`
  - [ ] 3.2: For unresolved matches (no local contact found): store as a Setting entity `network.unresolved_match.<hash> = userId` for future reference
  - [ ] 3.3: This local storage enables Epic 21 introduction requests without re-running discovery

- [ ] Task 4: Wire Phase 2 into `network:discover` IPC flow (AC: #1)
  - [ ] 4.1: Update `NetworkService.runDiscovery()` to call Phase 1 then Phase 2 sequentially
  - [ ] 4.2: `network:discover` IPC now returns full `ServiceResult<DiscoveryResult>` (used by Story 20.4)

- [ ] Task 5: Test coverage
  - [ ] 5.1: Unit test: only candidate hashes sent — full contact list never included
  - [ ] 5.2: Unit test: requester's own hashes excluded from server results
  - [ ] 5.3: Unit test: bloom filter false positives eliminated (hash not in `identifier_hashes` → not returned)
  - [ ] 5.4: Unit test: confirmed match associated with correct local Contact entity
  - [ ] 5.5: Unit test: unresolved match stored as Setting entity
  - [ ] 5.6: Unit test: rate limit blocks >10 confirmation requests per hour
  - [ ] 5.7: Integration test: `confirmMatches` Convex mutation returns only true matches

## Dev Notes

### Privacy Properties of Phase 2

Phase 2 exposes ~1% of contact hashes to the server (bloom filter false positive rate + true positives). This is by design:

- Only hashed identifiers are sent — no plaintext names, emails, or phones
- The server cannot reconstruct the original contact list from hashes
- Convex sees only: "this authenticated user has contacts whose hashes match these values"

### Local Contact Resolution

To associate a confirmed hash with a local Contact:

```typescript
// For each confirmed { hash, user_id }:
// Re-hash all local contacts and compare
for (const contact of localContacts) {
  for (const email of contact.emails) {
    const localHash = await hashIdentifier(email, currentSalt);
    if (localHash === confirmedHash) {
      // Found the local contact — store network_user_id observation
      await entityService.addObservation(contact.id, {
        type: 'network_match',
        value: userId,
        confirmed_at: new Date().toISOString(),
      });
      break;
    }
  }
}
```

### Observation Pattern

PersonalFLOW uses immutable observations for temporal facts. A `network_match` observation is appropriate here since:

- It's a fact about the contact (they're on the network) recorded at a point in time
- It may become stale (contact leaves network) — future cleanup can invalidate via a new observation

### Rate Limiting on Convex

Store confirmation request count in a per-user counter in Convex with a 1-hour TTL. This prevents enumeration attacks (NFR4) where an attacker submits many small batches to probe the full hash space.

### References

- [epics-network-effect.md — Story 20.3] — Full acceptance criteria source
- [docs/plans/2026-03-03-network-effect-blind-matchmaker-design.md] — Two-phase protocol design
- [CLAUDE.md#Architecture] — Observation pattern
- NFR1: Zero-knowledge — only hashes sent, no plaintext
- NFR4: Enumeration attack mitigation via rate limiting
