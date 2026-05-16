---
epicNumber: 21
title: 'N+2 Introductions & Permissions'
status: 'validated'
dependencies: []
sourceFile: 'epics-network-effect.md'
---

## Epic 21: N+2 Introductions & Permissions

### Story 21.1: Request N+2 Introduction

**FRs covered:** FR-NE10, FR-NE11, FR-NE12, FR-NE13, FR-NE14, FR-NE15, FR-NE16, FR-NE21, FR-NE22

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
