# Story 20.1: Bloom Filter Server-Side Generation

Status: draft

## Story

As a developer,
I want Convex to build and store a bloom filter from all discoverable users' identifier hashes on a 6-hour schedule,
So that clients can download a single compact data structure for privacy-preserving local contact checking.

## Acceptance Criteria

1. **Given** the Convex schema includes a `bloom_filters` table with `generation`, `data`, `salt`, `created_at` fields **When** the `rebuildBloomFilter` scheduled action runs **Then** it queries all identifier_hashes from discoverable users (where user `is_discoverable = true`) **And** builds a bloom filter using the `bloom-filters` (Callidon) library with optimal parameters for the current user count (~1% false positive rate) **And** generates a new per-generation salt used for hash computation **And** stores the serialized filter as a new generation record (FR19)

2. **Given** the `rebuildBloomFilter` action **When** it completes **Then** the previous generation's filter remains available until the next rebuild (no gap in availability)

3. **Given** the Convex project **When** a developer inspects the scheduled jobs **Then** `rebuildBloomFilter` is configured to run every 6 hours (NFR4 — generation rotation)

4. **Given** users with `is_discoverable = false` **When** the bloom filter is rebuilt **Then** their identifier hashes are excluded from the filter (FR6 enforcement)

## Tasks / Subtasks

- [ ] Task 1: Install bloom filter dependency on Convex (AC: #1)
  - [ ] 1.1: Install `bloom-filters` (Callidon) package — verify it works in Convex action environment
  - [ ] 1.2: If not compatible, use a lightweight pure-JS alternative (e.g., `bloomfilter` or custom bitarray implementation)

- [ ] Task 2: Implement `rebuildBloomFilter` Convex action (AC: #1, #2, #4)
  - [ ] 2.1: Create `convex/bloomFilter.ts` with the `rebuildBloomFilter` action
  - [ ] 2.2: Query all `identifier_hashes` where the linked user has `is_discoverable = true`
  - [ ] 2.3: Generate a new random per-generation salt (crypto.randomUUID or random bytes)
  - [ ] 2.4: Re-hash all qualifying identifier hashes using new salt (double-hash: existing hash + new salt)
  - [ ] 2.5: Build bloom filter with optimal parameters: n = hash count, false positive rate ~1%
  - [ ] 2.6: Serialize bloom filter to base64 string
  - [ ] 2.7: Insert new record into `bloom_filters` table with `generation`, `data`, `salt`, `created_at`
  - [ ] 2.8: Do NOT delete previous generation record — keep it available until next rebuild

- [ ] Task 3: Schedule `rebuildBloomFilter` every 6 hours (AC: #3)
  - [ ] 3.1: Register scheduled job in `convex/crons.ts` with `cron("0 */6 * * *", ...)`
  - [ ] 3.2: Verify schedule runs in Convex dashboard after deployment

- [ ] Task 4: Expose `getBloomFilter` query for client download (dependency for Story 20.2)
  - [ ] 4.1: Add `getBloomFilter` query in `convex/bloomFilter.ts` returning latest generation record
  - [ ] 4.2: Query requires authenticated Clerk user (NFR3)
  - [ ] 4.3: Return `{ data: string, salt: string, generation: number }`

- [ ] Task 5: Test coverage
  - [ ] 5.1: Unit test: `rebuildBloomFilter` excludes hashes from users with `is_discoverable = false`
  - [ ] 5.2: Unit test: each rebuild generates a different salt
  - [ ] 5.3: Unit test: previous generation record preserved after rebuild
  - [ ] 5.4: Unit test: bloom filter has ~1% false positive rate for expected user count
  - [ ] 5.5: Integration test: `getBloomFilter` query returns authenticated data and requires Clerk JWT

## Dev Notes

### Bloom Filter Parameters

Optimal params for a counting bloom filter (Callidon):

```typescript
import { BloomFilter } from 'bloom-filters';

// For n items with 1% false positive rate → m ≈ 9.6n bits
const filter = BloomFilter.create(hashCount, 0.01);
hashes.forEach((h) => filter.add(h));
const serialized = JSON.stringify(filter.saveAsJSON());
```

Max size at 100K users: ~117KB serialized (NFR11 — trivial for desktop).

### Per-Generation Salt & Double Hashing

The salt prevents pre-computation attacks (NFR4). The flow:

1. Each hash in `identifier_hashes` was created with the **previous** generation's salt during `publishHashes`
2. When rebuilding, create a **new** salt
3. Re-hash stored hashes with new salt: `SHA-256(storedHash + newSalt)` → add to bloom filter
4. Store new salt alongside the filter so clients can re-hash their local identifiers the same way

Clients check: `SHA-256(SHA-256(email) + newSalt)` against the bloom filter.

### Discoverability Enforcement (FR6 / AC #4)

```typescript
// In rebuildBloomFilter action
const discoverableUsers = await ctx.db
  .query('users')
  .filter((q) => q.eq(q.field('is_discoverable'), true))
  .collect();

const discoverableUserIds = new Set(discoverableUsers.map((u) => u._id));

const hashes = await ctx.db
  .query('identifier_hashes')
  .filter((q) =>
    q.or(...[...discoverableUserIds].map((id) => q.eq(q.field('user_id'), id)))
  )
  .collect();
```

### No Gap Availability (AC #2)

Keep the two most recent generations. Clients caching the previous generation's filter can still use it. Clean up generations older than 2 cycles to prevent unbounded growth.

### References

- [epics-network-effect.md — Story 20.1] — Full acceptance criteria source
- [docs/plans/2026-03-03-network-effect-blind-matchmaker-design.md] — Bloom filter design details
- NFR3: Authenticated bloom filter download
- NFR4: Per-generation salt rotation every 6 hours
- NFR11: Max ~117KB bloom filter size
