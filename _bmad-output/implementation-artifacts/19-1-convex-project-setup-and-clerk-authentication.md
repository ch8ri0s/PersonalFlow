# Story 19.1: Convex Project Setup & Clerk Authentication

Status: review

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

- [x] Task 1: Install dependencies and initialize Convex project (AC: #1)
  - [x] 1.1: Install `convex`, `@clerk/react` packages (convex/react-clerk is a subpath export; @clerk/backend not needed — Convex handles JWT verification)
  - [x] 1.2: Create `convex/` directory with tsconfig.json (npx convex init requires interactive login — deferred to manual step)
  - [x] 1.3: Add Convex and Clerk env vars to `.env.example` (VITE_CONVEX_URL, VITE_CLERK_PUBLISHABLE_KEY)

- [x] Task 2: Define Convex schema with 5 tables (AC: #1)
  - [x] 2.1: Create `convex/schema.ts` with `users` table (clerk_id, public_key, is_discoverable, created_at) + index by_clerk_id
  - [x] 2.2: Add `identifier_hashes` table (user_id, hash, generation, created_at) with indexes by_hash, by_user_id
  - [x] 2.3: Add `bloom_filters` table (generation, data, salt, created_at) with index by_generation
  - [x] 2.4: Add `permission_requests` table (requester_id, intermediary_id, mutual_hash, status, expires_at, denied_at) with indexes by_intermediary, by_requester
  - [x] 2.5: Add `introduction_cards` table (request_id, requester_id, encrypted_card, ephemeral_public_key, created_at) with index by_requester

- [x] Task 3: Wire Clerk authentication in Electron renderer (AC: #2)
  - [x] 3.1: Create ConvexClerkProvider component with props-driven config (not modifying main.tsx — NFR7)
  - [x] 3.2: Configure Clerk JWT template for Convex — deferred to manual dashboard step
  - [x] 3.3: Add `convex/auth.config.ts` with Clerk domain and application ID
  - [x] 3.4: Verify authenticated queries work — deferred to manual end-to-end verification after Convex/Clerk dashboard setup

- [x] Task 4: Define INetworkBackend abstraction (AC: #3)
  - [x] 4.1: Create `src/plugins/network/INetworkBackend.ts` with full interface definition (following plugin architecture)
  - [x] 4.2: Create `src/plugins/network/ConvexNetworkBackend.ts` implementing the interface
  - [x] 4.3: Add all Convex server functions: mutations (registerUser, publishHashes, requestPermission, grantPermission, denyPermission, publishCard), queries (getBloomFilter, getMatches, getPendingRequests, getIntroductions), actions (rebuildBloomFilter, cleanupExpired)

- [x] Task 5: Verify no existing files are modified (AC: #4)
  - [x] 5.1: Confirmed no changes to existing services, handlers, migrations, or repository files
  - [x] 5.2: Network module lives entirely in new files under `src/plugins/network/`, `src/plugins/core/`, `convex/`, and `src/renderer/src/providers/`

- [x] Task 6: Test coverage
  - [x] 6.1: Unit tests for PluginRegistry (15 tests), NetworkPlugin lifecycle (4 tests), ConvexNetworkBackend (11 tests), ConvexClerkProvider (2 tests)
  - [x] 6.2: Convex schema validation deferred to deploy-time (npx convex dev)
  - [x] 6.3: Additive constraint verified via git diff — only new files created, existing files unchanged (except .env.example and vitest.config.ts)

## Dev Notes

### Architecture Constraints

**NFR7 — Strictly Additive**: This story MUST NOT modify any existing service, handler, migration file, or repository. All new code goes in:

- `convex/` — Convex schema and server functions
- `src/plugins/network/` — New network plugin (INetworkBackend + ConvexNetworkBackend)
- `src/plugins/core/` — General-purpose plugin infrastructure (IPlugin, PluginRegistry)
- `src/renderer/src/providers/` — Convex/Clerk provider wiring

### Architecture Change: Plugin Structure

Per the plugin architecture analysis (`docs/architecture-decisions/plugin-architecture-analysis.md`), the network module was implemented as the first plugin using the new `src/plugins/` structure (Approach B — Internal Plugin Boundaries):

- `IPlugin` interface extends the pattern from `MCPPlugin` but is general-purpose
- `PluginRegistry` manages lifecycle: register → initialize → activate → shutdown
- `NetworkPlugin` implements `IPlugin` with zero core service dependencies

### INetworkBackend Interface Shape

```typescript
// src/plugins/network/INetworkBackend.ts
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

## Dev Agent Record

### Implementation Plan

- Installed convex@1.34.0 and @clerk/react@6.1.3
- Created general-purpose plugin infrastructure (IPlugin, PluginRegistry) inspired by existing MCPPlugin
- Implemented NetworkPlugin as first consumer of the plugin system
- Created ConvexClerkProvider as props-driven React provider (no env coupling)
- All Convex server functions (6 mutations, 4 queries, 3 internal functions) implemented

### Debug Log

- `import.meta.env` not supported in renderer tsconfig → switched to props-driven provider
- ESLint `react/function-component-definition` requires arrow functions → converted ConvexClerkProvider
- ESLint `no-console` → replaced with project logger
- Unused `ConvexAPI` type alias → removed
- `vi.fn().mockImplementation(() => ({}))` not usable as constructor → used class mock
- vitest.config.ts node project didn't include `tests/unit/plugins/` → added to include array

### Completion Notes

- 32 new tests (15 PluginRegistry + 4 NetworkPlugin + 11 ConvexNetworkBackend + 2 ConvexClerkProvider)
- Full test suite: 13,425 passed, 43 failed (pre-existing GraphSidebar.test.tsx), 191 skipped
- typecheck and lint pass clean
- No existing services/handlers/migrations modified (NFR7 satisfied)

## File List

### New Files

- `convex/tsconfig.json`
- `convex/schema.ts`
- `convex/auth.config.ts`
- `convex/network.ts`
- `convex/bloomFilter.ts`
- `src/plugins/core/types.ts`
- `src/plugins/core/PluginRegistry.ts`
- `src/plugins/core/index.ts`
- `src/plugins/network/INetworkBackend.ts`
- `src/plugins/network/ConvexNetworkBackend.ts`
- `src/plugins/network/index.ts`
- `src/renderer/src/providers/ConvexClerkProvider.tsx`
- `tests/unit/plugins/core/PluginRegistry.test.ts`
- `tests/unit/plugins/network/NetworkPlugin.test.ts`
- `tests/unit/plugins/network/ConvexNetworkBackend.test.ts`
- `tests/unit/renderer/providers/ConvexClerkProvider.test.tsx`

### Modified Files

- `.env.example` — added VITE_CONVEX_URL, VITE_CLERK_PUBLISHABLE_KEY
- `vitest.config.ts` — added tests/unit/plugins/ to node project include

## Change Log

- 2026-03-27: Story implementation complete — Convex schema, Clerk auth provider, INetworkBackend interface, ConvexNetworkBackend implementation, plugin infrastructure, 32 tests (Date: 2026-03-27)
