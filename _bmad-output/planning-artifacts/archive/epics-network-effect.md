---
stepsCompleted:
  [
    'step-01-validate-prerequisites',
    'step-02-design-epics',
    'step-03-create-stories',
    'step-04-validate',
  ]
workflowType: 'epics'
inputDocuments:
  - docs/plans/2026-03-03-network-effect-blind-matchmaker-design.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - _bmad-output/planning-artifacts/ux-designs/ux-PersonalFlow-2026-01-30/ux-design-specification.md
---

# PersonalFlow Network Effect — Epic Breakdown

## Overview

This document provides the complete epic and story breakdown for the **PersonalFLOW Network Effect (Blind Matchmaker)** feature, decomposing the requirements from the Network Effect Design Plan, cross-referenced with the PRD, Architecture, and UX Design specifications, into implementable stories.

## Requirements Inventory

### Functional Requirements

FR1: User can join the PersonalFLOW network from Settings/Profile by authenticating with Clerk (email/phone verification)
FR2: On network join, the system generates an X25519 key pair, stores private key in platform Keychain, and publishes public key to Convex
FR3: On network join, the system hashes all local contact identifiers (emails/phones) using SHA-256 with per-generation salt and publishes hashes to Convex
FR4: User can leave the network, which deletes all their data from Convex (hashes, keys, cards, permission requests) and local key material
FR5: User can configure a shared contact card with selectable fields: name (always included), company (default on), job title, city, LinkedIn URL — never email/phone
FR6: User can toggle discoverability on/off (controls whether their hashes appear in bloom filter)
FR7: System downloads the latest bloom filter from Convex (authenticated, rate-limited to 1/hour) and checks all local contacts locally
FR8: System sends only candidate hashes (bloom filter positives, ~1% of contacts) to Convex for confirmation (Phase 2 of hybrid protocol)
FR9: System displays "X contacts found on network" after discovery completes
FR10: User can request an N+2 introduction through an N+1 intermediary by selecting a confirmed network contact
FR11: N+1 intermediary receives an in-app notification for pending permission requests (reactive Convex subscription)
FR12: Intermediary can grant a permission request, which triggers: build shared card for N+2 contact, encrypt with requester's public key (X25519 + AES-256-GCM), upload encrypted card to Convex
FR13: Intermediary can deny a permission request, with a 30-day cooldown before re-requesting
FR14: Requester receives the encrypted introduction card via reactive subscription, decrypts it locally, and sees the N+2 contact's shared card (name + company by default)
FR15: Permission requests expire automatically after 7 days if unanswered
FR16: A user can have at most 10 pending outbound permission requests (spam prevention)
FR17: User can view received introduction cards in an inbox-style UI
FR18: System stores network metadata as Setting entities in local KG (network.enabled, network.clerk_id, network.key_id, network.shared_card)
FR19: Convex server rebuilds the bloom filter periodically (every 6 hours) via scheduled action
FR20: System supports auto-accept from trusted contacts (starred contacts) as an optional privacy setting
FR21: The intermediary's client resolves the mutual contact hash locally to show the actual contact name in the permission request UI
FR22: N+2 shared cards show only configured fields — requester CANNOT contact N+2 directly (no email/phone ever shared)

### NonFunctional Requirements

NFR1: Zero-knowledge relay — Convex cloud never sees plaintext names, emails, phones, contact lists, or card contents
NFR2: All shared contact cards are end-to-end encrypted using X25519 + HKDF-SHA256 + AES-256-GCM with ephemeral keys for forward secrecy
NFR3: Bloom filter authenticated access only (verified Clerk users) with rate limiting (max 1 download/hour)
NFR4: Enumeration attack mitigation: per-generation salt rotation, generation rotation every 6 hours, differential privacy (future)
NFR5: Phone number hashes stored ONLY in the bloom filter, never individually in identifier_hashes table (small input space vulnerability)
NFR6: GDPR compliance: right to erasure via leaveNetwork() deleting all Convex data; explicit opt-in consent; data minimization
NFR7: Network feature is strictly additive — does NOT modify existing 7 services, 3 database tables, 7 IPC handlers, or repository layer
NFR8: Private key stored securely via SecureStorageService (macOS Keychain / Windows DPAPI) — never in plain storage
NFR9: Strict N+2 boundary — no deeper graph traversal (no N+3 or beyond)
NFR10: In-app notifications only — no email, no push notifications for permission requests
NFR11: Bloom filter size remains trivial for desktop (max ~117KB for 100K users)
NFR12: INetworkBackend abstract interface ensures backend portability (can swap Convex for Supabase/custom server)
NFR13: Max 10 pending permission requests per user to prevent spam/abuse
NFR14: 30-day cooldown on denied requests to prevent harassment
NFR15: All hashing uses SHA-256; encryption uses established libraries (tweetnacl or @noble/curves)

### Additional Requirements

- **Convex project setup**: Schema definition with 5 tables (users, identifier_hashes, bloom_filters, permission_requests, introduction_cards) with proper indexes
- **Clerk integration**: ConvexProviderWithClerk for authentication, JWT validation on all server functions
- **New services**: NetworkService and E2EEncryptionService extending BaseService, following existing service patterns (ServiceResult return type)
- **New IPC handler**: networkHandlers.ts with `network:*` channel prefix (14 channels total)
- **Local KG integration**: Network metadata stored as Setting entities — no new local tables, no schema changes
- **Convex server functions**: Mutations (registerUser, publishHashes, requestPermission, grantPermission, denyPermission, publishCard), Queries (getBloomFilter, getMatches, getPendingRequests, getIntroductions), Actions (rebuildBloomFilter, cleanupExpired)
- **Dependencies**: `convex`, `@clerk/clerk-react`, `convex/react-clerk`, `tweetnacl` or `@noble/curves`, `bloom-filters` (Callidon)
- **Existing architecture patterns**: snake_case backend, camelCase frontend, ServiceResult pattern, options object pattern for >4 params
- **Settings/Profile UI**: Network card section with join/leave/configure actions, privacy controls panel
- **Accessibility**: All new modals must include DialogDescription, keyboard navigation, WCAG AA contrast
- **i18n**: All user-facing strings must use translation keys via useTranslation()
- **Testing**: Unit tests for encryption/hashing, integration tests for discovery flow, E2E tests for full introduction flow
- **No starter template**: This is a feature addition to an existing codebase, not a greenfield project

### FR Coverage Map

| FR   | Epic    | Description                                           |
| ---- | ------- | ----------------------------------------------------- |
| FR1  | Epic 19 | Join network via Clerk authentication                 |
| FR2  | Epic 19 | Generate X25519 key pair, store in Keychain           |
| FR3  | Epic 19 | Hash contact identifiers, publish to Convex           |
| FR4  | Epic 19 | Leave network, delete all remote data                 |
| FR5  | Epic 19 | Configure shared contact card fields                  |
| FR6  | Epic 19 | Toggle discoverability on/off                         |
| FR7  | Epic 20 | Download bloom filter, check contacts locally         |
| FR8  | Epic 20 | Send candidate hashes for Phase 2 confirmation        |
| FR9  | Epic 20 | Display "X contacts found on network"                 |
| FR10 | Epic 21 | Request N+2 introduction                              |
| FR11 | Epic 21 | Intermediary receives permission request notification |
| FR12 | Epic 21 | Grant permission → encrypt and upload card            |
| FR13 | Epic 21 | Deny permission with 30-day cooldown                  |
| FR14 | Epic 21 | Receive and decrypt introduction card                 |
| FR15 | Epic 21 | Permission requests expire after 7 days               |
| FR16 | Epic 21 | Max 10 pending outbound requests                      |
| FR17 | Epic 22 | View received introduction cards in inbox UI          |
| FR18 | Epic 19 | Store network metadata as Setting entities            |
| FR19 | Epic 20 | Convex scheduled bloom filter rebuild (6h)            |
| FR20 | Epic 19 | Auto-accept from trusted/starred contacts             |
| FR21 | Epic 21 | Intermediary resolves mutual contact hash locally     |
| FR22 | Epic 21 | N+2 cards show only configured fields                 |

**Coverage: 22/22 FRs mapped — no gaps.**

## Epic List

### Epic 19: Network Identity & Registration

Users can join/leave the PersonalFLOW network, configure their shared contact card, and control their privacy settings — establishing their identity on the network.

**FRs covered:** FR1, FR2, FR3, FR4, FR5, FR6, FR18, FR20

**User value:** After this epic, users have a fully functional network identity with registration, key generation, hash publishing, shared card configuration, and privacy controls.

**Standalone justification:** Complete identity lifecycle (join → configure → leave) delivers value without requiring discovery or introductions.

**NFRs addressed:** NFR1 (zero-knowledge), NFR2 (E2E encryption keys), NFR6 (GDPR opt-in/erasure), NFR7 (additive architecture), NFR8 (secure key storage), NFR12 (INetworkBackend interface), NFR15 (crypto libraries)

---

### Epic 20: Contact Discovery

Users can discover which of their local contacts are also on the network using the privacy-preserving hybrid bloom filter protocol, seeing a count of matched contacts.

**FRs covered:** FR7, FR8, FR9, FR19

**User value:** After this epic, users know who in their contact list is discoverable on the network — the first tangible network benefit.

**Standalone justification:** Builds on Epic 19 (requires network identity + published hashes). Discovery works end-to-end independently of the introduction system.

**NFRs addressed:** NFR1 (zero-knowledge), NFR3 (authenticated + rate-limited bloom filter), NFR4 (enumeration mitigation), NFR5 (phone hash restriction), NFR11 (bloom filter size)

---

### Epic 21: N+2 Introductions & Permissions

Users can request introductions to contacts-of-contacts (N+2), intermediaries can grant/deny requests with consent controls, and requesters receive encrypted introduction cards — the core matchmaker flow.

**FRs covered:** FR10, FR11, FR12, FR13, FR14, FR15, FR16, FR21, FR22

**User value:** After this epic, the full introduction lifecycle works: request → intermediary review → approve/deny → encrypted card delivery with privacy guarantees.

**Standalone justification:** Builds on Epic 19 (identity + encryption keys) and Epic 20 (confirmed network contacts). The complete permission and introduction flow operates independently.

**NFRs addressed:** NFR1 (zero-knowledge), NFR2 (E2E encrypted cards), NFR9 (strict N+2 boundary), NFR10 (in-app notifications only), NFR13 (max 10 pending requests), NFR14 (30-day cooldown)

---

### Epic 22: Introduction Inbox & Network Management

Users can view, browse, and manage received introduction cards in an organized inbox UI, providing a persistent view of their N+2 connections.

**FRs covered:** FR17

**User value:** After this epic, users have a dedicated space to review and manage all received introductions rather than relying on ephemeral notifications.

**Standalone justification:** Builds on Epic 21 (requires introduction cards to exist). Provides enhanced UX for managing network connections.

---

## Epic 19: Network Identity & Registration

### Story 19.1: Convex Project Setup & Clerk Authentication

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

## Epic 20: Contact Discovery

### Story 20.1: Bloom Filter Server-Side Generation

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

## Epic 21: N+2 Introductions & Permissions

### Story 21.1: Request N+2 Introduction

As a network member,
I want to request an introduction to a contact-of-contact (N+2) through our mutual connection (N+1),
So that I can expand my professional network with consent-gated introductions.

**Acceptance Criteria:**

**Given** the user has a confirmed network contact (N+1 intermediary)
**When** they select "Request Introduction" for that contact
**Then** the system sends a permission request to Convex via `INetworkBackend.requestPermission()` with the intermediary's user ID and a mutual contact hash (FR10)
**And** the request status is set to "pending" with a 7-day expiry timestamp (FR15)

**Given** the user already has 10 pending outbound permission requests
**When** they attempt to request another introduction
**Then** the system blocks the request and shows a message explaining the limit (FR16, NFR13)

**Given** the user previously had a request denied by the same intermediary within the last 30 days
**When** they attempt to re-request
**Then** the system blocks the request and shows the cooldown remaining time (FR13, NFR14)

**Given** the request is submitted
**When** it succeeds
**Then** the `network:request-intro` IPC handler returns a ServiceResult with the request ID
**And** the request appears in the user's outbound requests list

---

### Story 21.2: Intermediary Permission Request Notification

As an N+1 intermediary on the network,
I want to receive an in-app notification when someone requests an introduction through me,
So that I can review and respond to the request with full consent.

**Acceptance Criteria:**

**Given** the intermediary's client has an active Convex reactive subscription via `INetworkBackend.subscribePendingRequests()`
**When** a new permission request is created targeting the intermediary
**Then** the subscription fires and the intermediary's client receives the pending request data in real-time (FR11)

**Given** a pending permission request arrives
**When** the intermediary's client processes it
**Then** it resolves the `mutual_contact_hash` locally against the intermediary's own contacts in the KG to display the actual contact name (FR21)
**And** the notification shows: "[Requester name] wants to connect with [resolved contact name]"

**Given** the notification
**When** displayed
**Then** it uses in-app notification only — no email, no push notification (NFR10)
**And** the notification badge appears on the network section in Settings/Profile

**Given** the intermediary cannot resolve the mutual contact hash locally
**When** the request is displayed
**Then** it shows the request with a generic label like "one of your contacts" instead of failing

---

### Story 21.3: Grant Permission & Encrypted Card Delivery

As an N+1 intermediary,
I want to grant a permission request by building and encrypting my contact's shared card for the requester,
So that the introduction is delivered securely with end-to-end encryption.

**Acceptance Criteria:**

**Given** the intermediary reviews a pending permission request
**When** they click "Grant" / "Approve"
**Then** the intermediary's client builds a SharedContactCard for the N+2 contact using the intermediary's configured card fields (FR12)
**And** the card includes only the configured fields: name (always), company (default on), optionally job title, city, LinkedIn URL — never email or phone (FR22)

**Given** the shared card is built
**When** the grant flow continues
**Then** the client retrieves the requester's public key from Convex
**And** encrypts the card using E2EEncryptionService: X25519 + HKDF-SHA256 + AES-256-GCM with an ephemeral key pair for forward secrecy (NFR2)
**And** uploads the encrypted card payload to Convex via `INetworkBackend.grantPermission()` (FR12)

**Given** the encrypted card is uploaded
**When** the Convex mutation completes
**Then** the permission request status is updated to "granted"
**And** the encrypted card is stored in the `introduction_cards` table
**And** the requester's reactive subscription fires with the new card

**Given** the grant operation
**When** it returns
**Then** the `network:grant` IPC handler returns a ServiceResult confirming success
**And** the permission request is removed from the intermediary's pending list

---

### Story 21.4: Deny Permission with Cooldown

As an N+1 intermediary,
I want to deny a permission request with a 30-day cooldown preventing re-requests,
So that I can control introductions without being repeatedly asked.

**Acceptance Criteria:**

**Given** the intermediary reviews a pending permission request
**When** they click "Deny" / "Decline"
**Then** the system calls `INetworkBackend.denyPermission()` with the request ID (FR13)
**And** the permission request status is updated to "denied"
**And** the denied timestamp is recorded for cooldown enforcement

**Given** a request has been denied
**When** the same requester attempts to request an introduction through the same intermediary for the same mutual contact
**Then** the system enforces a 30-day cooldown and blocks the request (FR13, NFR14)

**Given** the deny operation
**When** it completes
**Then** the `network:deny` IPC handler returns a ServiceResult confirming success
**And** the request is removed from the intermediary's pending list
**And** the requester is NOT notified of the denial reason (privacy of the intermediary's decision)

---

### Story 21.5: Receive & Decrypt Introduction Card

As a network member who requested an introduction,
I want to receive and decrypt the encrypted introduction card when the intermediary grants permission,
So that I can see the N+2 contact's shared information securely.

**Acceptance Criteria:**

**Given** the requester's client has an active Convex reactive subscription via `INetworkBackend.subscribeIntroductions()`
**When** the intermediary grants a permission request and uploads an encrypted card
**Then** the subscription fires and the requester's client receives the encrypted card payload (FR14)

**Given** the encrypted card payload is received
**When** the client processes it
**Then** it retrieves the user's private key from Keychain via SecureStorageService
**And** decrypts the card using E2EEncryptionService: reconstruct shared secret from ephemeral public key + private key, derive AES key via HKDF, decrypt via AES-256-GCM (FR14, NFR2)
**And** the decrypted SharedContactCard is displayed to the user

**Given** the decrypted card
**When** displayed
**Then** it shows only the fields the intermediary configured: name (always), and optionally company, job title, city, LinkedIn URL (FR22)
**And** no email, phone, or other private identifiers are ever present
**And** the card clearly indicates this is an introduction (not a direct contact)

**Given** the user views the introduction card
**When** they want to connect with the N+2 contact
**Then** the UI indicates they should ask the intermediary to make a proper out-of-band introduction — no direct messaging capability is provided (NFR9 — strict N+2 boundary)

---

### Story 21.6: Permission Request Expiry

As a system administrator,
I want permission requests to automatically expire after 7 days if unanswered,
So that stale requests don't accumulate and users aren't indefinitely waiting.

**Acceptance Criteria:**

**Given** a permission request with status "pending" and an `expires_at` timestamp 7 days from creation
**When** the current time exceeds `expires_at`
**Then** a Convex scheduled action (`cleanupExpired`) sets the request status to "expired" (FR15)

**Given** a permission request has expired
**When** the requester checks their outbound requests
**Then** the request shows as "Expired" and the requester can submit a new request (no cooldown for expiry, only for denials)

**Given** a permission request has expired
**When** the intermediary checks their pending requests
**Then** the expired request is no longer shown in their pending list

**Given** the `cleanupExpired` action
**When** it runs on its schedule
**Then** it processes all requests where `expires_at < now()` and `status = "pending"`, setting them to "expired"

---

### Story 21.7: Auto-Accept from Trusted Contacts

As a network member with auto-accept enabled,
I want permission requests from my starred (trusted) contacts to be automatically granted,
So that trusted contacts can get introductions without manual approval.

**Acceptance Criteria:**

**Given** the intermediary has "Auto-accept from trusted contacts" enabled (FR20, configured in Story 19.6)
**When** a permission request arrives from a requester who is starred in the intermediary's local KG
**Then** the system automatically grants the request: builds the shared card, encrypts it, and uploads it — without requiring manual review

**Given** auto-accept triggers
**When** the grant flow executes
**Then** it follows the exact same encryption and card-building logic as manual grant (Story 21.3)
**And** the auto-granted request is logged so the intermediary can review it later

**Given** auto-accept is disabled (default)
**When** any permission request arrives
**Then** it remains pending until manual review — no automatic granting occurs

**Given** a request from a non-starred contact
**When** auto-accept is enabled
**Then** the request still requires manual review (auto-accept only applies to starred contacts)

---

## Epic 22: Introduction Inbox & Network Management

### Story 22.1: Introduction Inbox UI

As a network member,
I want to view all my received introduction cards in an organized inbox-style interface,
So that I have a persistent, browseable view of my N+2 connections from the network.

**Acceptance Criteria:**

**Given** the user has received one or more introduction cards
**When** they navigate to the Network Introductions section (accessible from Settings/Profile or a dedicated tab)
**Then** they see an inbox-style list of all received introduction cards, sorted by most recent first (FR17)
**And** each card shows: the introduced contact's name, company (if shared), the intermediary who granted it, and the date received

**Given** the user clicks on an introduction card in the inbox
**When** the card detail view opens
**Then** it displays all shared fields from the decrypted SharedContactCard: name, company, job title, city, LinkedIn URL (as configured by the intermediary — FR22)
**And** a clear notice states "Introduced by [intermediary name]"
**And** no email or phone is ever shown

**Given** the inbox is empty (no introductions received)
**When** the user views it
**Then** they see an empty state with guidance: "No introductions yet — discover contacts on the network and request introductions"

**Given** the inbox UI
**When** rendered
**Then** it uses semantic HTML for the list, keyboard navigation works for all items, and all user-facing strings use translation keys via `useTranslation()`
**And** the inbox is accessible: proper ARIA roles, focus management, WCAG AA contrast ratios

**Given** the inbox
**When** new introduction cards arrive via reactive subscription
**Then** the inbox updates in real-time without requiring a page refresh
