---
epicNumber: 20
title: 'Contact Discovery'
status: 'validated'
dependencies: []
sourceFile: 'epics-network-effect.md'
---

## Epic 20: Contact Discovery

### Story 20.1: Bloom Filter Server-Side Generation

**FRs covered:** FR-NE7, FR-NE8, FR-NE9, FR-NE19

As a developer,
I want Convex to build and store a bloom filter from all discoverable users' identifier hashes on a 6-hour schedule,
So that clients can download a single compact data structure for privacy-preserving local contact checking.

**Acceptance Criteria:**

**Given** the Convex schema includes a `bloom_filters` table with `generation`, `data`, `salt`, `created_at` fields
**When** the `rebuildBloomFilter` scheduled action runs
**Then** it queries all identifier_hashes from discoverable users (where user `is_discoverable = true`)
**And** builds a bloom filter using the `bloom-filters` (Callidon) library with optimal parameters for the current user count (~1% false positive rate)
**And** generates a new per-generation salt used for hash computation
**And** stores the serialized filter as a new generation record (FR19)

**Given** the `rebuildBloomFilter` action
**When** it completes
**Then** the previous generation's filter remains available until the next rebuild (no gap in availability)

**Given** the Convex project
**When** a developer inspects the scheduled jobs
**Then** `rebuildBloomFilter` is configured to run every 6 hours (NFR4 — generation rotation)

**Given** users with `is_discoverable = false`
**When** the bloom filter is rebuilt
**Then** their identifier hashes are excluded from the filter (FR6 enforcement)

---

### Story 20.2: Download Bloom Filter & Local Contact Check

As a network member,
I want my app to download the latest bloom filter and check my local contacts against it entirely on my device,
So that I can discover which contacts are on the network without exposing my contact list to the cloud (zero-knowledge).

**Acceptance Criteria:**

**Given** the user is on the network and has not downloaded a bloom filter in the last hour
**When** the `network:discover` IPC handler is invoked
**Then** the system downloads the latest bloom filter from Convex via the `INetworkBackend.getBloomFilter()` method (FR7)
**And** the download requires Clerk authentication (NFR3)

**Given** the bloom filter has been downloaded
**When** the system runs the local check
**Then** it iterates all local Contact entities' email identifiers, hashes each with the current generation salt, and checks against the bloom filter locally (FR7)
**And** phone identifiers are hashed and checked locally against the bloom filter but are NOT sent to the server individually (NFR5)
**And** the Convex cloud learns nothing about which contacts were checked (NFR1)

**Given** the local bloom filter check produces candidate matches
**When** the check completes
**Then** candidates (bloom filter positives, ~1% of contacts) are stored temporarily for Phase 2 confirmation

**Given** the user has downloaded a bloom filter within the last hour
**When** the `network:discover` handler is invoked again
**Then** the system uses the cached filter instead of re-downloading (NFR3 — rate limit 1/hour)

---

### Story 20.3: Phase 2 Hash Confirmation

As a network member,
I want the system to confirm bloom filter candidates with the server using only the candidate hashes,
So that false positives are eliminated while exposing only ~1% of my hashed contacts to the cloud.

**Acceptance Criteria:**

**Given** Phase 1 (local bloom filter check) has produced a list of candidate hashes
**When** Phase 2 runs
**Then** the system sends ONLY the candidate hashes (not the full contact list) to Convex via `INetworkBackend.confirmMatches()` (FR8)
**And** the server returns confirmed matches with associated user IDs

**Given** the server receives candidate hashes
**When** it processes them
**Then** it checks each hash against the `identifier_hashes` table, excluding the requester's own hashes
**And** returns only true matches (eliminating bloom filter false positives)

**Given** confirmed matches are returned
**When** the system processes them
**Then** it stores the confirmed network contacts locally (associated with the local Contact entity where possible)
**And** the UI updates to show the discovery results

**Given** the confirmation request
**When** sent to Convex
**Then** the requester is authenticated and the request is rate-limited to prevent enumeration (NFR4)

---

### Story 20.4: Discovery Results Display

As a network member,
I want to see how many of my contacts are on the network after discovery completes,
So that I understand the value of the network and can initiate introductions.

**Acceptance Criteria:**

**Given** Phase 2 confirmation has completed successfully
**When** the discovery results are displayed
**Then** the Settings/Profile network card shows "X contacts found on network" with the confirmed match count (FR9)

**Given** discovery results exist
**When** the user views the network section
**Then** they can see a list of their confirmed network contacts (names resolved locally from their KG, never from the cloud)
**And** each network contact shows a badge or indicator on their contact profile

**Given** the discovery flow
**When** it runs end-to-end (Phase 1 + Phase 2)
**Then** NetworkService returns a `ServiceResult<DiscoveryResult>` containing: `totalChecked`, `candidateCount`, `confirmedCount`, `contacts` array
**And** all user-facing strings use translation keys via `useTranslation()`

**Given** no contacts are found on the network
**When** discovery completes
**Then** the UI shows an encouraging message like "No contacts found yet — the network is growing!" (not an error state)

**Given** the discovery flow fails at any step (download, local check, confirmation)
**When** the error occurs
**Then** the user sees an actionable error message and can retry

---
