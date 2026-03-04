# PersonalFLOW Network Effect — Blind Matchmaker Design

## Document Metadata

| Field | Value |
|-------|-------|
| **Date** | 2026-03-03 |
| **Status** | Draft |
| **Architecture** | Blind Matchmaker with Hybrid Bloom Filter |
| **Cloud Backend** | Convex + Clerk |
| **Privacy Model** | Zero-knowledge relay — cloud never sees plaintext contact data |

---

## 1. Vision & Problem Statement

### The Opportunity

PersonalFLOW users already maintain rich contact graphs locally. If two users both have the same person in their contacts, there is an implicit social connection — but today neither user knows the other exists.

The network effect unlocks **N+2 discovery**: if Alice knows Bob (N+1), and Bob knows Carol (N+2), Alice can discover Carol — but ONLY after Bob explicitly grants permission.

### Design Principles

1. **Privacy-first**: The cloud is deliberately blind. It never sees plaintext contact data, names, or relationship details.
2. **Consent-gated**: Every N+2 introduction requires explicit permission from the N+1 intermediary.
3. **Minimal cloud**: The relay stores only Clerk user IDs, hashed identifiers, permission grants, and encrypted blobs it cannot read.
4. **Local-first**: All matching, bloom filter checking, and contact card assembly happens on the client.
5. **Opt-in**: Users join the network from Settings/Profile, not during onboarding.

### Strict Boundaries

- **N+2 only**: No deeper traversal. No "friends of friends of friends."
- **In-app notifications only**: Permission requests appear inside PersonalFLOW. No email, no push.
- **Configurable shared card**: Users control what appears on their shared card (name + company by default).

---

## 2. Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│                    PersonalFLOW Client                  │
│                                                         │
│  ┌──────────┐  ┌──────────────┐  ┌───────────────────┐  │
│  │ Local KG │  │ NetworkSvc   │  │ E2EEncryptionSvc  │  │
│  │ (SQLite) │  │              │  │                   │  │
│  │          │◄─┤ • Discovery  │  │ • Key generation  │  │
│  │ entities │  │ • Matching   │  │ • Card encryption │  │
│  │ relations│  │ • Permissions│  │ • Card decryption │  │
│  │ observ.  │  │ • N+2 intros │  │ • Key exchange    │  │
│  └──────────┘  └──────┬───────┘  └─────────┬─────────┘  │
│                       │                    │            │
│                       ▼                    ▼            │
│              ┌────────────────────────────────┐         │
│              │      Convex Client SDK         │         │
│              │   (Reactive subscriptions)     │         │
│              └────────────┬───────────────────┘         │
└───────────────────────────┼─────────────────────────────┘
                            │ WebSocket (real-time)
                            ▼
┌─────────────────────────────────────────────────────────┐
│                      Convex Cloud                       │
│                                                         │
│  ┌────────────┐  ┌──────────────┐  ┌─────────────────┐  │
│  │   users    │  │ identifier   │  │   permission    │  │
│  │            │  │   _hashes    │  │   _requests     │  │
│  │ clerk_id   │  │              │  │                 │  │
│  │ public_key │  │ user_id      │  │ requester_id    │  │
│  │ shared_card│  │ hash (blind) │  │ target_id       │  │
│  │ bloom_gen  │  │ hash_type    │  │ mutual_id       │  │
│  │ settings   │  │              │  │ status          │  │
│  └────────────┘  └──────────────┘  │ encrypted_card  │  │
│                                    │ expires_at      │  │
│  ┌────────────┐  ┌──────────────┐  └─────────────────┘  │
│  │   bloom    │  │ introduction │                       │
│  │  _filters  │  │     _cards   │                       │
│  │            │  │              │                       │
│  │ filter_data│  │ from_user_id │                       │
│  │ generation │  │ to_user_id   │                       │
│  │ user_count │  │ encrypted    │                       │
│  │ false_pos  │  │   _payload   │                       │
│  └────────────┘  │ created_at   │                       │
│                  └──────────────┘                       │
│                                                         │
│  ┌──────────────────────────────────────────────────┐   │
│  │              Server Functions                     │   │
│  │                                                   │   │
│  │  Mutations:  registerUser, publishHashes,         │   │
│  │              requestPermission, grantPermission,  │   │
│  │              denyPermission, publishCard          │   │
│  │                                                   │   │
│  │  Queries:    getBloomFilter, getMatches,          │   │
│  │              getPendingRequests, getIntroductions  │   │
│  │                                                   │   │
│  │  Actions:    rebuildBloomFilter, cleanupExpired    │   │
│  └──────────────────────────────────────────────────┘   │
│                                                         │
│  ┌──────────────────────────────────────────────────┐   │
│  │                  Clerk Auth                       │   │
│  │   JWT validation · Email/phone verification       │   │
│  └──────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
```

---

## 3. Cloud Schema (Convex)

### Why Convex

| Criterion | Convex | Supabase | Cloudflare D1 |
|-----------|--------|----------|---------------|
| Real-time | Native on all queries | Requires Realtime channels | Build yourself |
| Clerk integration | First-class `ConvexProviderWithClerk` | Community adapter | Manual JWT |
| TypeScript | End-to-end type safety | Partial (via codegen) | Manual |
| Self-hosting | Open-source (FSL → Apache 2.0) | Open-source | No |
| Pricing (1K users) | Free tier | Free tier | Free tier |
| Pricing (50K users) | ~$55/mo | ~$25/mo + Realtime | ~$5/mo + DO |

**Key advantage**: Permission notifications are reactive by default — when Bob grants Alice's request, Alice's subscription fires instantly without polling or webhook infrastructure.

### Schema Definition

```typescript
// convex/schema.ts
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  // Registered network members
  users: defineTable({
    clerk_id: v.string(),          // Clerk user ID (identity anchor)
    public_key: v.string(),        // X25519 public key for E2E encryption
    shared_card_encrypted: v.optional(v.string()), // Self-encrypted shared card
    bloom_generation: v.number(),  // Last bloom filter generation seen
    network_settings: v.object({
      is_discoverable: v.boolean(),
      card_visibility: v.string(), // "name_company" | "name_only" | "custom"
    }),
    created_at: v.number(),
    updated_at: v.number(),
  })
    .index("by_clerk_id", ["clerk_id"]),

  // Hashed identifiers (emails, phones) — server never sees plaintext
  identifier_hashes: defineTable({
    user_id: v.id("users"),
    hash: v.string(),              // SHA-256(lowercase(identifier) + per-user-salt)
    hash_type: v.string(),         // "email" | "phone"
    created_at: v.number(),
  })
    .index("by_hash", ["hash"])
    .index("by_user", ["user_id"]),

  // Global bloom filter (rebuilt periodically)
  bloom_filters: defineTable({
    generation: v.number(),        // Monotonically increasing version
    filter_data: v.bytes(),        // Serialized bloom filter
    user_count: v.number(),        // Number of users in this generation
    false_positive_rate: v.number(),
    created_at: v.number(),
  })
    .index("by_generation", ["generation"]),

  // Permission requests for N+2 introductions
  permission_requests: defineTable({
    requester_id: v.id("users"),   // Alice (wants to meet Carol)
    target_id: v.id("users"),      // Bob (the intermediary / N+1)
    mutual_contact_hash: v.string(), // Hash identifying the shared contact
    status: v.string(),            // "pending" | "granted" | "denied" | "expired"
    encrypted_card: v.optional(v.string()), // E2E encrypted intro card (set on grant)
    created_at: v.number(),
    expires_at: v.number(),        // Auto-expire after 7 days
    resolved_at: v.optional(v.number()),
  })
    .index("by_target_status", ["target_id", "status"])
    .index("by_requester", ["requester_id"])
    .index("by_expiry", ["expires_at"]),

  // Delivered introduction cards
  introduction_cards: defineTable({
    from_user_id: v.id("users"),   // Bob (who granted)
    to_user_id: v.id("users"),     // Alice (who requested)
    introduced_user_id: v.id("users"), // Carol (N+2 contact)
    encrypted_payload: v.string(), // E2E encrypted card content
    read: v.boolean(),
    created_at: v.number(),
  })
    .index("by_recipient", ["to_user_id", "read"])
    .index("by_introducer", ["from_user_id"]),
});
```

### What the Cloud NEVER Stores

- Plaintext names, emails, phone numbers
- Contact lists or contact counts
- Relationship details (works_at, has_email, etc.)
- Any local KG data
- Unencrypted shared cards

---

## 4. Hybrid Bloom Filter Discovery Protocol

### Why Hybrid (Not Pure Bloom Filter)

A pure bloom filter approach has a critical vulnerability: **enumeration attack**. Phone numbers have ~10^10 possibilities (10 digits), making it feasible to brute-force the entire bloom filter and extract all members' phone numbers. Signal documented this as "an unsolved problem."

The hybrid approach mitigates this:

```
Phase 1: Bloom Filter (privacy-preserving discovery)
  → Server publishes bloom filter of all verified identifier hashes
  → Client downloads and checks locally: "do any of my contacts appear?"
  → Server learns NOTHING about the client's contacts
  → False positives are expected and acceptable (~1%)

Phase 2: Hash Confirmation (precision step)
  → Client sends ONLY the candidate hashes from Phase 1 (~1% of contacts)
  → Server confirms exact matches
  → Exposure: server sees ~1% of hashed contacts, not the full list

Phase 3: N+2 Introduction (consent-gated)
  → For each confirmed match, client can request N+2 introductions
  → N+1 intermediary must explicitly grant permission
  → Encrypted contact card delivered on grant
```

### Bloom Filter Sizing

| Network Size | Filter Size | False Positives (1%) | Memory |
|-------------|-------------|---------------------|--------|
| 1,000 users | 1.2 KB | ~10 per 1K contacts | Trivial |
| 10,000 users | 11.7 KB | ~100 per 1K contacts | Trivial |
| 50,000 users | 58.5 KB | ~500 per 1K contacts | Trivial |
| 100,000 users | 117 KB | ~1K per 1K contacts | Trivial |

For a desktop application, even 117 KB is negligible. The filter is downloaded once per generation and checked entirely locally.

### Security Hardening

1. **Authenticated downloads**: Bloom filter only available to verified Clerk users
2. **Rate limiting**: Maximum 1 bloom filter download per hour per user
3. **Differential privacy** (future): Add noise to bloom filter (DPBloomFilter) to resist statistical inference
4. **Generation rotation**: New bloom filter every 6 hours, old ones invalidated
5. **Hash salting**: Per-generation salt mixed into identifier hashes

### Discovery Flow

```
Alice's PersonalFLOW Client                    Convex Cloud
        │                                          │
        │  1. GET bloom filter (latest gen)         │
        │─────────────────────────────────────────►│
        │◄─────────────────────────────────────────│
        │  filter_data (serialized bloom filter)    │
        │                                          │
        │  2. LOCAL: for each contact email/phone   │
        │     check bloom_filter.has(hash(id))      │
        │     → candidates[] (with false positives) │
        │                                          │
        │  3. CONFIRM: send only candidate hashes   │
        │─────────────────────────────────────────►│
        │                                          │  Match against
        │◄─────────────────────────────────────────│  identifier_hashes
        │  confirmed_matches[] (user IDs)           │
        │                                          │
        │  4. LOCAL: display "3 contacts on network"│
        │     (no names revealed to cloud)          │
        │                                          │
```

---

## 5. N+2 Introduction Protocol

### Terminology

- **N (Self)**: The user (Alice)
- **N+1 (Intermediary)**: A contact Alice knows who is also on the network (Bob)
- **N+2 (Discovery)**: A contact Bob knows whom Alice does not (Carol)

### Protocol Flow

```
Alice                          Convex                         Bob
  │                              │                              │
  │  "I see Bob is on network.   │                              │
  │   Show me his connections."  │                              │
  │                              │                              │
  │  1. Request N+2 intro        │                              │
  │  (Bob's user_id,             │                              │
  │   mutual_contact_hash)       │                              │
  │─────────────────────────────►│                              │
  │                              │  2. Store permission_request │
  │                              │     status: "pending"        │
  │                              │                              │
  │                              │  3. Reactive subscription    │
  │                              │     fires on Bob's client    │
  │                              │─────────────────────────────►│
  │                              │                              │
  │                              │  Bob sees: "Alice wants to   │
  │                              │  see your contact Carol"     │
  │                              │                              │
  │                              │  4. Bob grants permission    │
  │                              │◄─────────────────────────────│
  │                              │                              │
  │                              │  Bob's client:               │
  │                              │  - Builds Carol's shared card│
  │                              │  - Encrypts with Alice's     │
  │                              │    public key (X25519)       │
  │                              │  - Uploads encrypted_card    │
  │                              │                              │
  │  5. Reactive subscription    │                              │
  │     fires on Alice's client  │                              │
  │◄─────────────────────────────│                              │
  │                              │                              │
  │  Alice's client:             │                              │
  │  - Downloads encrypted card  │                              │
  │  - Decrypts with her private │                              │
  │    key                       │                              │
  │  - Displays Carol's info:    │                              │
  │    Name + Company            │                              │
  │                              │                              │
```

### Permission Request Rules

- Requests expire after **7 days** if unanswered
- A user can have at most **10 pending requests** (prevent spam)
- Denied requests have a **30-day cooldown** before re-requesting
- The intermediary sees only: "Alice wants to connect with [hash]" — the intermediary's client resolves the hash locally to show the actual contact name

### What Alice Sees About Carol (N+2)

Only the fields Bob has configured on Carol's shared card:
- **Default**: Name + Company
- **Optional**: Job title, city, LinkedIn URL
- **Never**: Email, phone, or any private identifier

Alice CANNOT contact Carol directly. She can only:
1. See Carol's shared card
2. Ask Bob to make a proper introduction (out-of-band)

---

## 6. E2E Encryption Design

### Key Management

```typescript
// Key generation (on network join)
interface NetworkKeyPair {
  public_key: string;   // X25519 public key (published to Convex)
  private_key: string;  // X25519 private key (stored in platform Keychain)
}

// Key storage
// - Public key: stored in Convex users table
// - Private key: stored via SecureStorageService (macOS Keychain / Windows DPAPI)
// - Key ID: stored in local KG as Setting entity
```

### Encryption Operations

```
Card Encryption (Bob encrypting Carol's card for Alice):
  1. Bob retrieves Alice's public key from Convex
  2. Bob generates ephemeral X25519 key pair
  3. Shared secret = X25519(ephemeral_private, alice_public)
  4. Derived key = HKDF-SHA256(shared_secret, "personalflow-card-v1")
  5. Ciphertext = AES-256-GCM(derived_key, plaintext_card)
  6. Payload = { ephemeral_public, nonce, ciphertext, tag }

Card Decryption (Alice decrypting Carol's card):
  1. Alice retrieves her private key from Keychain
  2. Shared secret = X25519(alice_private, ephemeral_public)
  3. Derived key = HKDF-SHA256(shared_secret, "personalflow-card-v1")
  4. Plaintext = AES-256-GCM-Open(derived_key, ciphertext)
```

### Shared Card Schema

```typescript
interface SharedContactCard {
  version: 1;
  display_name: string;          // Required
  company?: string;              // Default included
  job_title?: string;            // Optional
  city?: string;                 // Optional
  linkedin_url?: string;         // Optional
  // NEVER included: email, phone, address
}
```

---

## 7. Client-Side Integration

### New Services (Electron Main Process)

Two new services integrate with the existing 7-service architecture:

```typescript
// src/services/network/NetworkService.ts
export class NetworkService extends BaseService {
  // Registration
  async joinNetwork(clerkToken: string): Promise<ServiceResult<void>>
  async leaveNetwork(): Promise<ServiceResult<void>>

  // Discovery (Hybrid Bloom Filter)
  async downloadBloomFilter(): Promise<ServiceResult<BloomFilter>>
  async checkLocalContacts(filter: BloomFilter): Promise<ServiceResult<string[]>>
  async confirmMatches(candidateHashes: string[]): Promise<ServiceResult<Match[]>>

  // Permissions
  async requestIntroduction(targetUserId: string, mutualHash: string): Promise<ServiceResult<void>>
  async getPendingRequests(): Promise<ServiceResult<PermissionRequest[]>>
  async grantPermission(requestId: string, card: SharedContactCard): Promise<ServiceResult<void>>
  async denyPermission(requestId: string): Promise<ServiceResult<void>>

  // Subscriptions (Convex reactive)
  subscribeToPermissionRequests(callback: (requests: PermissionRequest[]) => void): Unsubscribe
  subscribeToIntroductions(callback: (cards: IntroductionCard[]) => void): Unsubscribe

  // Network status
  async getNetworkStatus(): Promise<ServiceResult<NetworkStatus>>
  async getNetworkContacts(): Promise<ServiceResult<NetworkContact[]>>
}

// src/services/network/E2EEncryptionService.ts
export class E2EEncryptionService extends BaseService {
  // Key management
  async generateKeyPair(): Promise<ServiceResult<{ publicKey: string }>>
  async getPublicKey(): Promise<ServiceResult<string>>

  // Card encryption/decryption
  async encryptCard(card: SharedContactCard, recipientPublicKey: string): Promise<ServiceResult<string>>
  async decryptCard(encryptedPayload: string): Promise<ServiceResult<SharedContactCard>>

  // Hash operations
  hashIdentifier(identifier: string, salt: string): string
  buildCandidateHashes(contacts: Entity[], salt: string): Map<string, string>
}
```

### New IPC Handlers

```typescript
// src/electron/handlers/migrated/networkHandlers.ts
// Channel prefix: network:*

// Registration
'network:join'                    // Join the network
'network:leave'                   // Leave the network
'network:status'                  // Get network membership status

// Discovery
'network:discover'                // Run hybrid bloom filter discovery
'network:contacts'                // Get confirmed network contacts

// Permissions
'network:request-intro'           // Request N+2 introduction
'network:pending-requests'        // Get pending permission requests
'network:grant'                   // Grant a permission request
'network:deny'                    // Deny a permission request

// Introductions
'network:introductions'           // Get received introduction cards

// Settings
'network:update-card'             // Update shared contact card
'network:update-settings'         // Update network settings
```

### Integration with Existing Architecture

The network feature integrates WITHOUT modifying the existing 7 services or 3 database tables:

```
Existing (unchanged):                    New (additive):
├── EntityService                        ├── NetworkService
├── RelationshipService                  ├── E2EEncryptionService
├── SearchService                        ├── networkHandlers.ts
├── IntelligenceService                  └── Convex client + schema
├── WorkflowService
├── SettingsService (stores network prefs)
└── UserService (stores Clerk link)
```

Local KG stores network metadata as entities:
- `Setting` entity: `network.enabled`, `network.clerk_id`, `network.key_id`
- `Setting` entity: `network.shared_card` (local copy of shared card config)
- No cloud data is replicated into local KG

---

## 8. Settings & Profile Flow

### Network Join Flow

```
Settings Page
└── Profile Section
    └── "PersonalFLOW Network" card
        ├── Status: "Not connected" / "Connected (32 contacts found)"
        ├── [Join Network] button
        │   └── Opens Clerk sign-in modal
        │       └── On success:
        │           1. Generate X25519 key pair
        │           2. Store private key in Keychain
        │           3. Register with Convex (clerk_id + public_key)
        │           4. Hash local contact identifiers
        │           5. Publish hashes to Convex
        │           6. Run initial bloom filter discovery
        │           7. Show "X contacts found on network"
        │
        ├── [Configure Shared Card] button
        │   └── Opens card editor:
        │       ├── Name: "John Doe" (always included)
        │       ├── ☑ Company: "Acme Corp"
        │       ├── ☐ Job Title: "VP Sales"
        │       ├── ☐ City: "San Francisco"
        │       └── ☐ LinkedIn URL
        │
        └── [Leave Network] button
            └── Confirmation dialog
                └── On confirm:
                    1. Delete all data from Convex
                    2. Delete key pair
                    3. Remove local network settings
                    4. Irreversible (must re-join to reconnect)
```

### Privacy Controls

```
Settings > Privacy > Network
├── Discoverable: ON/OFF (controls whether your hashes appear in bloom filter)
├── Auto-accept from trusted: ON/OFF (auto-grant for starred contacts)
├── Shared card visibility: "Name + Company" / "Name only" / "Custom"
└── Request notifications: ON/OFF (in-app notification badge)
```

---

## 9. Privacy Guarantees

### What Each Party Learns

| Actor | Learns | Never Learns |
|-------|--------|-------------|
| **Convex cloud** | Clerk IDs, hashed identifiers, permission graph (who requested whom), encrypted blobs | Plaintext names, emails, phones, contact lists, card contents |
| **Alice (requester)** | Bob is on the network, Carol's shared card (after Bob grants) | Carol's email/phone, Bob's other contacts, anything Bob doesn't share |
| **Bob (intermediary)** | Alice wants intro to one of his contacts | Alice's other contacts, Alice's contact list size |
| **Carol (N+2)** | Nothing (until Bob makes out-of-band intro) | That Alice even looked |

### Threat Model

| Threat | Mitigation |
|--------|-----------|
| Enumeration attack on bloom filter | Authenticated access + rate limiting + generation rotation |
| Server compromise | All cards E2E encrypted; server only has hashes and ciphertext |
| Hash reversal (email) | SHA-256 with per-generation salt; email space is large enough |
| Hash reversal (phone) | Phone space is small (~10^10); bloom filter only, no server-side phone hashes stored individually |
| Rogue user scanning network | Rate-limited hash confirmation; max 10 pending requests |
| Intermediary spam | Max 10 pending requests per user; 7-day expiry |
| Key compromise | Key rotation capability; forward secrecy via ephemeral keys |

### Compliance Notes

- **GDPR**: Right to erasure supported via `leaveNetwork()` which deletes all Convex data
- **Data minimization**: Only hashes and encrypted blobs stored in cloud
- **Consent**: Explicit opt-in from Settings; never automatic
- **Data portability**: Network data is metadata only; actual contacts remain in local KG

---

## 10. Implementation Plan

### Phase 0: Convex Project Setup (1 day)

The Convex backend lives **inside the PersonalFlow repo** — no separate project needed. Convex provides a CLI bundled with the `convex` npm package.

#### Step 1: Install dependencies

```bash
npm install convex @clerk/clerk-react
npm install tweetnacl bloom-filters
```

#### Step 2: Initialize Convex

```bash
npx convex dev
```

This single command:
1. Opens browser for Convex authentication (one-time)
2. Creates the cloud project
3. Creates the `convex/` directory in the repo root
4. Generates `convex/_generated/` with TypeScript types
5. Writes `CONVEX_DEPLOYMENT=dev:<project-name>` to `.env.local`
6. Starts watching for file changes (hot-deploy to dev)

#### Step 3: Configure Clerk integration

Create `convex/auth.config.ts` to wire Clerk as the auth provider.

#### Project structure after setup

```
PersonalFlow/
├── convex/                        # Convex backend (cloud functions)
│   ├── schema.ts                  # 5 tables: users, identifier_hashes, etc.
│   ├── auth.config.ts             # Clerk integration
│   ├── network/
│   │   ├── register.ts            # registerUser, publishHashes, leaveNetwork
│   │   ├── discovery.ts           # getBloomFilter, confirmMatches
│   │   ├── permissions.ts         # requestPermission, grant, deny
│   │   └── actions.ts             # rebuildBloomFilter, cleanupExpired
│   └── _generated/                # Auto-generated types (commit this)
├── src/                           # Existing Electron app (unchanged)
│   ├── services/kg/               # Existing KG services
│   └── services/network/          # NEW: client-side network services
│       ├── INetworkBackend.ts     # Abstract interface for portability
│       ├── ConvexNetworkBackend.ts # Convex implementation
│       ├── NetworkService.ts      # Orchestrator (hash, discover, intro)
│       └── E2EEncryptionService.ts # X25519 + AES-256-GCM
├── convex.json                    # Optional: custom convex/ path config
├── .env.local                     # Auto-created: CONVEX_DEPLOYMENT=...
└── package.json                   # convex, @clerk/clerk-react added
```

#### Key CLI commands

| Command | Purpose |
|---------|---------|
| `npx convex dev` | Start dev server (watches + auto-deploys) |
| `npx convex deploy` | Deploy to production |
| `npx convex run <function>` | Run a server function manually |
| `npx convex logs` | View server-side logs |
| `npx convex dashboard` | Open web dashboard |
| `npx convex env set KEY VALUE` | Set environment variables |
| `npx convex import` / `export` | Data import/export |

#### Files to add to `.gitignore`

```
.env.local
```

#### Files to commit

```
convex/_generated/   # Required for TypeScript type checking
convex.json          # If custom config used
```

### Phase 1: Foundation (5-7 days)

- [ ] Create `convex/schema.ts` with 5-table schema definition
- [ ] Create `convex/auth.config.ts` for Clerk integration
- [ ] Wire `ConvexProviderWithClerk` in renderer's React tree
- [ ] `E2EEncryptionService` — key generation, encryption, decryption
- [ ] `NetworkService` — registration flow (join/leave)
- [ ] Network settings UI in Settings/Profile
- [ ] Unit tests for encryption and hashing

### Phase 2: Discovery (4-5 days)

- [ ] Bloom filter generation (Convex scheduled action)
- [ ] Bloom filter download and local checking
- [ ] Hash confirmation mutation
- [ ] `identifier_hashes` table population on join
- [ ] Discovery UI: "X contacts found on network"
- [ ] Integration tests for discovery flow

### Phase 3: N+2 Introductions (4-5 days)

- [ ] Permission request mutation + reactive subscription
- [ ] In-app notification for pending requests
- [ ] Grant/deny UI with shared card preview
- [ ] Card encryption and delivery
- [ ] Introduction cards inbox UI
- [ ] E2E tests for full introduction flow

### Phase 4: Polish & Hardening (3-4 days)

- [ ] Rate limiting on all endpoints
- [ ] Request expiry (7-day TTL) via scheduled Convex action
- [ ] Shared card configuration UI
- [ ] Privacy controls UI
- [ ] Error handling and offline resilience
- [ ] Security review

### Total Estimate: 17-22 days

### Dependencies

| Package | Purpose |
|---------|---------|
| `convex` | Backend-as-a-service (includes CLI) |
| `@clerk/clerk-react` | Authentication (email/phone verification, JWT) |
| `tweetnacl` | X25519 key exchange + NaCl crypto primitives |
| `bloom-filters` | Client-side Bloom filter checking (Callidon) |

### External Services

| Service | Free Tier | Paid Tier (~50K users) |
|---------|-----------|----------------------|
| Convex | 1K monthly active users | ~$55/month |
| Clerk | 10K monthly active users | ~$25/month |

### No Changes Required To

- Existing 7 core services
- Existing 3 database tables (entities, relations, observations)
- Existing 7 IPC handlers
- Existing repository layer
- Local AI/embedding system

---

## Appendix A: Convex Server Functions

```typescript
// convex/network/register.ts — Mutations
export const registerUser = mutation({
  args: {
    public_key: v.string(),
    network_settings: v.object({
      is_discoverable: v.boolean(),
      card_visibility: v.string(),
    }),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerk_id", identity.subject))
      .unique();

    if (existing) throw new Error("Already registered");

    return ctx.db.insert("users", {
      clerk_id: identity.subject,
      public_key: args.public_key,
      bloom_generation: 0,
      network_settings: args.network_settings,
      created_at: Date.now(),
      updated_at: Date.now(),
    });
  },
});

export const publishHashes = mutation({
  args: {
    hashes: v.array(v.object({
      hash: v.string(),
      hash_type: v.string(),
    })),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUser(ctx);
    for (const h of args.hashes) {
      await ctx.db.insert("identifier_hashes", {
        user_id: user._id,
        hash: h.hash,
        hash_type: h.hash_type,
        created_at: Date.now(),
      });
    }
  },
});

// convex/network/discovery.ts — Queries
export const getBloomFilter = query({
  handler: async (ctx) => {
    await ctx.auth.getUserIdentity(); // Must be authenticated
    const latest = await ctx.db
      .query("bloom_filters")
      .withIndex("by_generation")
      .order("desc")
      .first();
    return latest;
  },
});

export const confirmMatches = mutation({
  args: { candidate_hashes: v.array(v.string()) },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUser(ctx);
    const matches = [];
    for (const hash of args.candidate_hashes) {
      const match = await ctx.db
        .query("identifier_hashes")
        .withIndex("by_hash", (q) => q.eq("hash", hash))
        .first();
      if (match && match.user_id !== user._id) {
        matches.push({ hash, user_id: match.user_id });
      }
    }
    return matches;
  },
});

// convex/network/permissions.ts — Mutations + Queries
export const requestPermission = mutation({
  args: {
    target_id: v.id("users"),
    mutual_contact_hash: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getAuthenticatedUser(ctx);

    // Rate limit: max 10 pending
    const pending = await ctx.db
      .query("permission_requests")
      .withIndex("by_requester", (q) => q.eq("requester_id", user._id))
      .filter((q) => q.eq(q.field("status"), "pending"))
      .collect();

    if (pending.length >= 10) {
      throw new Error("Too many pending requests");
    }

    return ctx.db.insert("permission_requests", {
      requester_id: user._id,
      target_id: args.target_id,
      mutual_contact_hash: args.mutual_contact_hash,
      status: "pending",
      created_at: Date.now(),
      expires_at: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
    });
  },
});

export const getPendingRequests = query({
  handler: async (ctx) => {
    const user = await getAuthenticatedUser(ctx);
    return ctx.db
      .query("permission_requests")
      .withIndex("by_target_status", (q) =>
        q.eq("target_id", user._id).eq("status", "pending"))
      .collect();
  },
});

// convex/network/actions.ts — Background Actions
export const rebuildBloomFilter = action({
  handler: async (ctx) => {
    // Fetch all identifier hashes
    // Build bloom filter using optimal parameters
    // Store as new generation
    // This runs on a schedule (every 6 hours)
  },
});
```

### Appendix B: Abstract Interface for Portability

```typescript
// src/services/network/INetworkBackend.ts
// Allows swapping Convex for another backend without changing client code

export interface INetworkBackend {
  // Auth
  authenticate(token: string): Promise<void>;

  // Registration
  registerUser(publicKey: string, settings: NetworkSettings): Promise<string>;
  unregisterUser(): Promise<void>;

  // Discovery
  getBloomFilter(): Promise<{ data: Uint8Array; generation: number }>;
  confirmMatches(hashes: string[]): Promise<Match[]>;
  publishHashes(hashes: HashEntry[]): Promise<void>;

  // Permissions
  requestPermission(targetId: string, mutualHash: string): Promise<string>;
  grantPermission(requestId: string, encryptedCard: string): Promise<void>;
  denyPermission(requestId: string): Promise<void>;

  // Subscriptions
  subscribePendingRequests(cb: (reqs: PermissionRequest[]) => void): () => void;
  subscribeIntroductions(cb: (cards: IntroductionCard[]) => void): () => void;
}

// src/services/network/ConvexNetworkBackend.ts
export class ConvexNetworkBackend implements INetworkBackend {
  // Convex-specific implementation
}
```

This interface ensures the network feature can be migrated to a different backend (Supabase, custom server, etc.) without rewriting the client-side logic.
