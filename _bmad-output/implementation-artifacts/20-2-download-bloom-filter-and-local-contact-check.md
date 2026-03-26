# Story 20.2: Download Bloom Filter & Local Contact Check

Status: draft

## Story

As a network member,
I want my app to download the latest bloom filter and check my local contacts against it entirely on my device,
So that I can discover which contacts are on the network without exposing my contact list to the cloud (zero-knowledge).

## Acceptance Criteria

1. **Given** the user is on the network and has not downloaded a bloom filter in the last hour **When** the `network:discover` IPC handler is invoked **Then** the system downloads the latest bloom filter from Convex via `INetworkBackend.getBloomFilter()` (FR7) **And** the download requires Clerk authentication (NFR3)

2. **Given** the bloom filter has been downloaded **When** the system runs the local check **Then** it iterates all local Contact entities' email identifiers, hashes each with the current generation salt, and checks against the bloom filter locally (FR7) **And** phone identifiers are hashed and checked locally against the bloom filter but are NOT sent to the server individually (NFR5) **And** the Convex cloud learns nothing about which contacts were checked (NFR1)

3. **Given** the local bloom filter check produces candidate matches **When** the check completes **Then** candidates (bloom filter positives, ~1% of contacts) are stored temporarily for Phase 2 confirmation

4. **Given** the user has downloaded a bloom filter within the last hour **When** the `network:discover` handler is invoked again **Then** the system uses the cached filter instead of re-downloading (NFR3 — rate limit 1/hour)

## Tasks / Subtasks

- [ ] Task 1: Add `getBloomFilter` to INetworkBackend + ConvexNetworkBackend (AC: #1)
  - [ ] 1.1: Ensure `INetworkBackend.getBloomFilter()` is defined (should exist from Story 19.1)
  - [ ] 1.2: Implement `ConvexNetworkBackend.getBloomFilter()` calling the Convex query from Story 20.1
  - [ ] 1.3: Verify Clerk JWT is attached to the request (authenticated query)

- [ ] Task 2: Implement bloom filter caching in NetworkService (AC: #4)
  - [ ] 2.1: Add in-memory cache to NetworkService: `{ filter, salt, generation, downloadedAt }`
  - [ ] 2.2: In `runDiscovery()`, check if cached filter is < 1 hour old — skip download if so
  - [ ] 2.3: On successful download, update cache with new filter + timestamp

- [ ] Task 3: Implement Phase 1 local contact check in NetworkService (AC: #2, #3)
  - [ ] 3.1: Add `runDiscovery()` method to NetworkService
  - [ ] 3.2: Fetch all local Contact entities with email addresses via EntityService
  - [ ] 3.3: Fetch all local Contact entities with phone numbers separately
  - [ ] 3.4: For each email: compute `SHA-256(SHA-256(email) + salt)`, check against bloom filter
  - [ ] 3.5: For each phone: compute hash locally, check against bloom filter — collect positives but DO NOT send to server
  - [ ] 3.6: Collect all bloom filter positives (email + phone) as candidate list
  - [ ] 3.7: Store candidates in-memory (or temp Setting entity) for Phase 2 (Story 20.3)
  - [ ] 3.8: Return `ServiceResult<{ candidateHashes: string[], totalChecked: number }>`

- [ ] Task 4: Create `network:discover` IPC handler (AC: #1)
  - [ ] 4.1: Add `network:discover` channel to `networkHandlers.ts`
  - [ ] 4.2: Handler verifies user is on network (network.enabled === 'true'), calls `NetworkService.runDiscovery()`
  - [ ] 4.3: Returns ServiceResult from NetworkService

- [ ] Task 5: Test coverage
  - [ ] 5.1: Unit test: cache hit — `getBloomFilter` NOT called if filter downloaded < 1 hour ago
  - [ ] 5.2: Unit test: cache miss — `getBloomFilter` called if filter > 1 hour old or absent
  - [ ] 5.3: Unit test: phone hashes checked locally but NOT included in candidates sent to server
  - [ ] 5.4: Unit test: email hashes included in candidates list
  - [ ] 5.5: Unit test: contacts with no email/phone are skipped gracefully
  - [ ] 5.6: Unit test: cloud learns nothing — no contact data sent during Phase 1 (verify INetworkBackend not called with contact data)
  - [ ] 5.7: Integration test: `network:discover` IPC returns ServiceResult with candidateHashes

## Dev Notes

### Zero-Knowledge Guarantee (NFR1)

Phase 1 is entirely local. The only network call is downloading the bloom filter. No contact identifiers, names, or emails are sent to Convex during Phase 1. The cloud cannot correlate the bloom filter download with any specific contact check.

### Hash Computation

Clients must re-hash using the same double-hash scheme used server-side:

```typescript
// Step 1: hash the raw identifier
const rawHash = await crypto.subtle.digest(
  'SHA-256',
  new TextEncoder().encode(email.toLowerCase().trim())
);

// Step 2: hash again with the generation salt from the downloaded filter
const saltedInput = new Uint8Array([
  ...new Uint8Array(rawHash),
  ...new TextEncoder().encode(salt),
]);
const finalHash = await crypto.subtle.digest('SHA-256', saltedInput);

const hexHash = Array.from(new Uint8Array(finalHash))
  .map((b) => b.toString(16).padStart(2, '0'))
  .join('');
// Check hexHash against bloom filter
```

### Phone Hash Handling (NFR5)

Phone numbers have a small input space vulnerability (easily enumerable). Therefore:

- Hash phones locally and check against bloom filter → collect positives
- These phone-based positives ARE included in Phase 2 candidate hashes sent to server
- But the server cannot know which hash came from a phone vs email (all are just hashes)
- What's forbidden: publishing individual phone hashes to `identifier_hashes` table (done in Story 19.3)

### Candidate Storage

Store Phase 1 candidates in-memory within NetworkService for the duration of the discovery session. Do NOT persist to local KG — candidates are transient. If the app is closed between Phase 1 and Phase 2, re-run Phase 1.

### Rate Limit Logic

```typescript
const ONE_HOUR_MS = 60 * 60 * 1000;
if (
  this.filterCache &&
  Date.now() - this.filterCache.downloadedAt < ONE_HOUR_MS
) {
  return this.filterCache.filter; // use cached
}
// else download fresh
```

### References

- [epics-network-effect.md — Story 20.2] — Full acceptance criteria source
- [CLAUDE.md#Architecture] — NetworkService + IPC handler patterns
- NFR1: Zero-knowledge relay
- NFR3: Authenticated + rate-limited bloom filter (1/hour)
- NFR5: Phone hash restriction
