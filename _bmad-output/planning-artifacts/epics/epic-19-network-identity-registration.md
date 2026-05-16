---
epicNumber: 19
title: 'Network Identity & Registration'
status: 'validated'
dependencies: []
sourceFile: 'epics-network-effect.md'
---

## Epic 19: Network Identity & Registration

### Story 19.1: Convex Project Setup & Clerk Authentication

**FRs covered:** FR-NE1, FR-NE2, FR-NE3, FR-NE4, FR-NE5, FR-NE6, FR-NE18, FR-NE20

As a developer,
I want the Convex backend deployed with schema, Clerk authentication wired up, and the INetworkBackend abstraction in place,
So that all subsequent network stories have a working cloud backend and auth layer to build upon.

**Acceptance Criteria:**

**Given** the PersonalFLOW project has Convex dependencies installed (`convex`, `@clerk/clerk-react`, `convex/react-clerk`)
**When** the Convex dev server starts
**Then** the schema is deployed with 5 tables (users, identifier_hashes, bloom_filters, permission_requests, introduction_cards) with proper indexes

**Given** a user in the Electron renderer
**When** the ConvexProviderWithClerk component initializes
**Then** authenticated Convex queries and mutations work with Clerk JWT tokens

**Given** the codebase
**When** a developer inspects the network module
**Then** an `INetworkBackend` TypeScript interface exists defining all backend operations (registerUser, publishHashes, getBloomFilter, getMatches, requestPermission, grantPermission, denyPermission, publishCard, getPendingRequests, getIntroductions)
**And** a `ConvexNetworkBackend` class implements this interface using Convex client functions

**Given** the existing architecture
**When** the network module is added
**Then** no existing services, handlers, tables, or repository files are modified (NFR7 — strictly additive)

---

### Story 19.2: E2E Encryption Service & Key Management

As a developer,
I want an E2EEncryptionService that handles X25519 key generation, secure storage, and encrypt/decrypt operations,
So that all cryptographic operations are encapsulated in a tested, reusable service following existing patterns.

**Acceptance Criteria:**

**Given** the E2EEncryptionService extends BaseService
**When** `generateKeyPair()` is called
**Then** it returns an X25519 key pair using tweetnacl or @noble/curves

**Given** a generated key pair
**When** `storePrivateKey(keyId, privateKey)` is called
**Then** the private key is stored in platform Keychain via SecureStorageService (macOS Keychain / Windows DPAPI — NFR8)
**And** only the key ID is returned for future reference

**Given** a recipient's public key and plaintext data
**When** `encryptCard(recipientPublicKey, plaintext)` is called
**Then** it returns ciphertext encrypted with X25519 + HKDF-SHA256 + AES-256-GCM using an ephemeral key pair for forward secrecy (NFR2)

**Given** ciphertext, sender's ephemeral public key, and the recipient's private key
**When** `decryptCard(senderEphemeralPublicKey, ciphertext, privateKey)` is called
**Then** it returns the original plaintext

**Given** an email or phone string and a salt
**When** `hashIdentifier(identifier, salt)` is called
**Then** it returns a SHA-256 hex digest (NFR15)

**Given** the service
**When** unit tests run
**Then** all encrypt/decrypt round-trips pass, key storage/retrieval works, and hash determinism is verified

---

### Story 19.3: Join the PersonalFLOW Network

As a privacy-conscious professional,
I want to join the PersonalFLOW network by authenticating with Clerk,
So that my identity is established on the network with encryption keys and my contacts are discoverable (if I choose).

**Acceptance Criteria:**

**Given** the user is on the Settings/Profile page and has NOT joined the network
**When** the user clicks "Join Network"
**Then** a Clerk sign-in modal appears for email or phone verification (FR1)

**Given** Clerk authentication succeeds
**When** the join flow continues
**Then** the system generates an X25519 key pair, stores the private key in Keychain, and publishes the public key to Convex (FR2)
**And** the system hashes all local contact email identifiers using SHA-256 with the current generation salt and publishes hashes to Convex (FR3)
**And** phone number identifiers are NOT published individually to identifier_hashes (NFR5 — only added to bloom filter server-side)

**Given** the join flow completes
**When** the UI refreshes
**Then** Setting entities are created/updated in local KG: `network.enabled=true`, `network.clerk_id`, `network.key_id`, `network.shared_card` (FR18)
**And** the Settings/Profile page shows the network as "Connected" with the user's Clerk identity

**Given** the join flow
**When** any step fails (Clerk auth, key generation, hash publishing)
**Then** the operation rolls back cleanly, no partial state is left on Convex or locally, and the user sees an actionable error message

**Given** the `network:join` IPC handler
**When** invoked from the renderer
**Then** it returns a ServiceResult following existing PersonalFLOW patterns

---

### Story 19.4: Leave the PersonalFLOW Network

As a user who has joined the network,
I want to leave the network and have all my data deleted from the cloud,
So that I can fully exercise my right to erasure (GDPR).

**Acceptance Criteria:**

**Given** the user is on the Settings/Profile page and IS on the network
**When** the user clicks "Leave Network"
**Then** a confirmation dialog appears warning that all network data will be permanently deleted

**Given** the user confirms leaving
**When** the leave flow executes
**Then** all user data is deleted from Convex: identifier_hashes, introduction_cards (sent and received), permission_requests (sent and received), and the user record itself (FR4, NFR6)
**And** the local private key is deleted from Keychain
**And** local Setting entities are cleared: `network.enabled=false`, `network.clerk_id` removed, `network.key_id` removed, `network.shared_card` removed (FR18)

**Given** the leave flow completes
**When** the UI refreshes
**Then** the Settings/Profile page shows the network as "Not Connected" with a "Join Network" button

**Given** the leave flow
**When** any deletion step fails
**Then** the system retries and logs the failure, ensuring best-effort complete erasure

---

### Story 19.5: Configure Shared Contact Card

As a network member,
I want to configure which fields appear on my shared contact card,
So that I control exactly what information is shared during introductions — never my email or phone.

**Acceptance Criteria:**

**Given** the user is on the network
**When** they open the "Shared Card" section in Settings/Profile
**Then** they see a card editor with toggleable fields: name (always included, non-toggleable), company (default on), job title, city, LinkedIn URL (FR5)
**And** email and phone fields are NOT available as options — they are explicitly excluded (FR22)

**Given** the user toggles field visibility
**When** they save the card configuration
**Then** the `network.shared_card` Setting entity is updated in local KG with the selected fields
**And** the card configuration is persisted for use during grant-permission flows (Epic 21)

**Given** the card editor
**When** displayed
**Then** it shows a live preview of the card as others would see it
**And** includes a clear statement: "Your email and phone are never shared"

**Given** accessibility requirements
**When** the card editor renders
**Then** all toggles are keyboard-navigable, have accessible labels, and the modal includes a DialogDescription (sr-only)
**And** all user-facing strings use translation keys via useTranslation()

---

### Story 19.6: Network Privacy Controls

As a network member,
I want to control my discoverability and auto-accept behavior,
So that I have fine-grained privacy control over who can find me and how permission requests are handled.

**Acceptance Criteria:**

**Given** the user is on the network
**When** they open the Privacy Controls panel in Settings/Profile
**Then** they see a "Discoverable" toggle (FR6) and an "Auto-accept from trusted contacts" toggle (FR20)

**Given** discoverability is toggled OFF
**When** the next bloom filter generation is built (server-side, every 6 hours)
**Then** the user's hashes are excluded from the bloom filter — other users cannot discover them
**And** existing confirmed matches remain valid (discovery is one-way: you can still discover others)

**Given** discoverability is toggled ON (default)
**When** the next bloom filter generation is built
**Then** the user's hashes are included in the bloom filter

**Given** auto-accept is enabled
**When** a permission request arrives from a contact that the user has starred in their local KG
**Then** the system automatically grants the request without user intervention (FR20)
**And** the shared card is built and encrypted as if the user manually approved

**Given** auto-accept is disabled (default)
**When** any permission request arrives
**Then** it remains pending until the user manually reviews it

**Given** the privacy controls
**When** toggled
**Then** the corresponding Setting entities are updated in local KG immediately
**And** the Convex user record's `is_discoverable` field is updated via mutation

---
