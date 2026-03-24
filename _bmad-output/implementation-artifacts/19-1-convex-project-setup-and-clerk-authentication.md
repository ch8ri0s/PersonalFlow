# Story 19.1: Convex Project Setup & Clerk Authentication

Status: draft

## Story

As a developer,
I want the Convex backend deployed with schema, Clerk authentication wired up, and the INetworkBackend abstraction in place,
So that all subsequent network stories have a working cloud backend and auth layer to build upon.

## Acceptance Criteria

1. **Given** the PersonalFLOW project has Convex dependencies installed (`convex`, `@clerk/clerk-react`, `convex/react-clerk`) **When** the Convex dev server starts **Then** the schema is deployed with 5 tables (users, identifier_hashes, bloom_filters, permission_requests, introduction_cards) with proper indexes

2. **Given** a user in the Electron renderer **When** the ConvexProviderWithClerk component initializes **Then** authenticated Convex queries and mutations work with Clerk JWT tokens

3. **Given** the codebase **When** a developer inspects the network module **Then** an `INetworkBackend` TypeScript interface exists defining all backend operations (registerUser, publishHashes, getBloomFilter, getMatches, requestPermission, grantPermission, denyPermission, publishCard, getPendingRequests, getIntroductions) **And** a `ConvexNetworkBackend` class implements this interface using Convex client functions

4. **Given** the existing architecture **When** the network module is added **Then** no existing services, handlers, tables, or repository files are modified (NFR7 — strictly additive)

## Tasks / Subtasks

- [ ] Task 1: Install dependencies and initialize Convex project (AC: #1)
  - [ ] 1.1: Install `convex`, `@clerk/clerk-react`, `convex/react-clerk`, `@clerk/backend` packages
  - [ ] 1.2: Run `npx convex init` and configure project
  - [ ] 1.3: Add Convex and Clerk env vars to `.env.example` (CONVEX_URL, CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY)

- [ ] Task 2: Define Convex schema with 5 tables (AC: #1)
  - [ ] 2.1: Create `convex/schema.ts` with `users` table (clerk_id, public_key, is_discoverable, created_at)
  - [ ] 2.2: Add `identifier_hashes` table (user_id, hash, generation, created_at) with index on hash
  - [ ] 2.3: Add `bloom_filters` table (generation, data, salt, created_at) with index on generation
  - [ ] 2.4: Add `permission_requests` table (requester_id, intermediary_id, mutual_hash, status, expires_at, denied_at) with indexes
  - [ ] 2.5: Add `introduction_cards` table (request_id, requester_id, encrypted_card, ephemeral_public_key, created_at)

- [ ] Task 3: Wire Clerk authentication in Electron renderer (AC: #2)
  - [ ] 3.1: Wrap app root with `ConvexProviderWithClerk` in renderer entry point
  - [ ] 3.2: Configure Clerk JWT template for Convex in Clerk dashboard
  - [ ] 3.3: Add `convex/auth.config.ts` with Clerk domain and application ID
  - [ ] 3.4: Verify authenticated queries work end-to-end in dev environment

- [ ] Task 4: Define INetworkBackend abstraction (AC: #3)
  - [ ] 4.1: Create `src/services/kg/network/INetworkBackend.ts` with full interface definition
  - [ ] 4.2: Create `src/services/kg/network/ConvexNetworkBackend.ts` implementing the interface
  - [ ] 4.3: Add all Convex server functions: mutations (registerUser, publishHashes, requestPermission, grantPermission, denyPermission, publishCard), queries (getBloomFilter, getMatches, getPendingRequests, getIntroductions), actions (rebuildBloomFilter, cleanupExpired)

- [ ] Task 5: Verify no existing files are modified (AC: #4)
  - [ ] 5.1: Confirm no changes to existing services, handlers, migrations, or repository files
  - [ ] 5.2: Network module lives entirely in new files under `src/services/kg/network/` and `convex/`

- [ ] Task 6: Test coverage
  - [ ] 6.1: Unit tests for INetworkBackend interface compliance (ConvexNetworkBackend implements all methods)
  - [ ] 6.2: Integration test verifying Convex schema deploys without errors
  - [ ] 6.3: Unit test verifying additive constraint (no existing file fingerprints changed)

## Dev Notes

### Architecture Constraints

**NFR7 — Strictly Additive**: This story MUST NOT modify any existing service, handler, migration file, or repository. All new code goes in:

- `convex/` — Convex schema and server functions
- `src/services/kg/network/` — New network services and abstractions
- `src/renderer/src/providers/` — Convex/Clerk provider wiring

### INetworkBackend Interface Shape

```typescript
// src/services/kg/network/INetworkBackend.ts
export interface INetworkBackend {
  // Registration
  registerUser(
    clerkId: string,
    publicKey: string
  ): Promise<ServiceResult<void>>;
  publishHashes(
    hashes: string[],
    generation: number
  ): Promise<ServiceResult<void>>;
  unregisterUser(): Promise<ServiceResult<void>>;

  // Discovery
  getBloomFilter(): Promise<
    ServiceResult<{ data: string; salt: string; generation: number }>
  >;
  confirmMatches(
    candidateHashes: string[]
  ): Promise<ServiceResult<{ user_id: string; hash: string }[]>>;

  // Permissions
  requestPermission(
    intermediaryId: string,
    mutualHash: string
  ): Promise<ServiceResult<{ request_id: string }>>;
  grantPermission(
    requestId: string,
    encryptedCard: string,
    ephemeralPublicKey: string
  ): Promise<ServiceResult<void>>;
  denyPermission(requestId: string): Promise<ServiceResult<void>>;

  // Subscriptions
  getPendingRequests(): Promise<ServiceResult<PermissionRequest[]>>;
  getIntroductions(): Promise<ServiceResult<IntroductionCard[]>>;
}
```

### Naming Conventions

- Backend files: `snake_case` fields in Convex schema
- TypeScript interfaces: `camelCase` method names
- Convex function files: `camelCase` (`convex/network.ts`, `convex/bloomFilter.ts`)

### References

- [epics-network-effect.md — Story 19.1] — Full acceptance criteria source
- [docs/02-epics/00-overview.md] — Architecture overview
- [CLAUDE.md#Architecture] — Service patterns and IPC conventions
- [docs/plans/2026-03-03-network-effect-blind-matchmaker-design.md] — Full network effect design
