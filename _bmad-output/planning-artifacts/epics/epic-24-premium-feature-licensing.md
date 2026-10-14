---
epicNumber: 24
title: 'Premium Feature Licensing'
status: 'validated'
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 24: Premium Feature Licensing

Enable users to purchase and activate a premium license to unlock advanced integrations (Apple Contacts sync, LinkedIn enrichment, Gmail full sync, external LLM). License verification is fully offline via Ed25519 signature — no phone-home, no device lock, coherent with the privacy-first product promise. Payment-provider-agnostic (Polar.sh preferred). One-time purchase in the $29-39 range.

**FRs covered:** FR-L1 through FR-L6 (premium licensing track — see archived source)

### Functional Requirements

```
FR75: Users can import a license file (.lic) or paste a license key in Settings to unlock premium features
FR76: Users can view their license status (free/premium, entitled features, activation date) in Settings
FR77: The system verifies license files offline using Ed25519 signature verification against a bundled public key
FR78: The license key payload contains a list of feature entitlements enabling per-feature gating
FR79: The system stores the validated license locally via SecureConfigService (encrypted at rest)
FR80: Users see locked premium features as visible but disabled with a per-feature styled overlay showing feature-specific marketing copy and linking to purchase/activation
FR81: Users can navigate to the purchase page via shell.openExternal, with email pre-fill from profile if available
FR82: The system gates Apple Contacts sync, LinkedIn enrichment, Gmail full sync, and Ollama/external LLM behind license entitlement checks
FR83: No device fingerprinting or online activation required — license is personal and trust-based
FR84: The system checks a bundled revoked_keys.json during verification to reject revoked licenses
FR85: Users can replace an existing license with a new one (upgrade path) — new key replaces old
FR86: License state changes broadcast via IPC event, triggering immediate UI re-render across all gated components without app restart
FR87: The .lic file uses a PEM-like format with BEGIN/END PERSONALFLOW LICENSE delimiters containing an EdDSA JWT (signed with Ed25519 via the jose library)
FR88: Premium is priced as a one-time purchase in the $29-39 range (exact price determined at launch)
FR89: Locked connectors can perform read-only count/preview checks to display data-aware PremiumGate copy (e.g., "You have 472 Apple contacts — import them in one click")
FR90: The signing server is a separate infrastructure component (Cloudflare Worker / Vercel Edge Function) that receives payment provider webhooks, signs JWTs with the Ed25519 private key, and delivers .lic files via transactional email — tracked as a separate spec
```

### Non-Functional Requirements

```
NFR-L1: License verification must complete in <50ms (local crypto operation only)
NFR-L2: The licensing system must be payment-provider-agnostic (key signing happens on a separate serverless function, app only verifies EdDSA JWTs)
NFR-L3: Ed25519 public key ships with the app; private key exists only on the signing server
NFR-L4: Feature entitlements in the key payload must be extensible without app updates
NFR-L5: Premium feature gating must not degrade free-tier performance
NFR-L6: Revocation list must be updatable via app releases without requiring online checks
```

### Additional Requirements

```
- Follow existing connector/plugin architecture for premium connector gating
- Use SecureConfigService for encrypted license storage
- Follow factory-pattern IPC handlers for new license channels
- All license UI strings must use i18n (en.json + fr.json)
- PremiumGate component needs per-feature i18n keys with unique marketing descriptions
- License state managed via React context, fed by IPC event license:status-changed
- File picker dialog filtered to .lic files with paste fallback for raw key string
- Clear error messages (i18n) for: wrong file type, corrupt file, invalid signature, revoked key
- Purchase URL supports email pre-fill query param from user profile
- Signing server (out of app scope) sends .lic file via transactional email, separate from payment provider receipt
- Apple Contacts connector exposes a read-only count method usable by free users
- PremiumGate component receives connector-specific preview data (count, sample names)
- Version field in license payload supports future major-version gating (not enforced in v1)
- .lic file format: PEM-like with BEGIN/END PERSONALFLOW LICENSE delimiters
- Revoked_keys.json bundled in app, updated with each release
- License key replacement: new key replaces old, no stacking
- License payload is a standard EdDSA JWT (jose library, Ed25519) — inspectable by users for transparency
- Signing server spec tracked separately — see _bmad-output/planning-artifacts/signing-server-spec.md
- Test keypair fixtures in tests/fixtures/license/ for CI/CD
- LicenseService uses dependency injection for revocation list path
- Launch price: $29 (attraction pricing, adjustable based on conversion data)
```

### FR Coverage Map

```
FR75: Epic 24 — License file import and key paste in Settings
FR76: Epic 24 — License status display with entitled features
FR77: Epic 24 — Offline Ed25519 signature verification
FR78: Epic 24 — Feature entitlements in key payload
FR79: Epic 24 — Encrypted local license storage
FR80: Epic 24 — Per-feature PremiumGate overlay with marketing copy
FR81: Epic 24 — Purchase link via shell.openExternal with email pre-fill
FR82: Epic 24 — Gate premium connectors behind entitlement checks
FR83: Epic 24 — Trust-based personal key, no device lock
FR84: Epic 24 — Bundled revocation list checked on verification
FR85: Epic 24 — License replacement (upgrade path)
FR86: Epic 24 — Reactive license state broadcast via IPC
FR87: Epic 24 — PEM-like .lic file format definition
FR88: Epic 24 — Pricing strategy ($29-39 one-time)
FR89: Epic 24 — Data-aware PremiumGate with connector preview counts
FR90: Separate spec — Signing server infrastructure (out of app scope)
```

### Dependencies

- **Builds on:** Epic 6 (SecureConfigService), Epic 7 (Settings infrastructure), Epic 9 (Apple Contacts — will be gated)
- **Enables future:** Network identity epic (keypair generation), Android Contacts sync, team sharing, new pricing tiers via entitlements, major version gating
- **Standalone:** Yes — delivers complete licensing without requiring future epics

### Story 24.1: License Types, Verification Service & IPC Handlers

As a developer,
I want a license verification backend that validates Ed25519-signed license files offline,
So that premium features can be securely gated without any network dependency.

**Acceptance Criteria:**

**Given** a valid `.lic` file with `BEGIN/END PERSONALFLOW LICENSE` delimiters
**When** the LicenseService parses it
**Then** it extracts the base64url payload and signature
**And** decodes the payload to a `LicensePayload` containing `id`, `email`, `name`, `features`, `issued_at`, `version`

**Given** a `.lic` file with a valid Ed25519 signature
**When** the LicenseService verifies it against the bundled public key
**Then** verification succeeds in <50ms
**And** the license payload is returned with the entitled features list

**Given** a `.lic` file with a tampered payload or forged signature
**When** the LicenseService verifies it
**Then** verification fails with a clear error code (`INVALID_SIGNATURE`)

**Given** a valid license whose `id` appears in the bundled `revoked_keys.json`
**When** the LicenseService verifies it
**Then** verification fails with error code `REVOKED`

**Given** a successfully verified license
**When** the LicenseService stores it
**Then** the license payload is encrypted and persisted via SecureConfigService
**And** can be retrieved on subsequent app launches without re-verification

**Given** the LicenseService is initialized
**When** `isFeatureUnlocked(feature)` is called
**Then** it returns `true` if the stored license contains that feature in its entitlements list
**And** returns `false` if no license is stored or the feature is not entitled

**Given** the LicenseService is constructed
**When** a revocationListPath is provided
**Then** it loads the revocation list from that path
**And** in production, defaults to the bundled `revoked_keys.json`
**And** in tests, uses `tests/fixtures/license/test-revoked-keys.json`

**Given** the IPC handlers are registered
**When** the renderer calls `license:verify`, `license:status`, or `license:remove`
**Then** each channel validates input via Zod schema and delegates to LicenseService
**And** follows the factory-pattern handler convention

**Tasks:**

- [ ] 1.1: Create `src/types/license.ts` — `LicensePayload`, `PremiumFeature` enum, `LicenseStatus`, `LicenseError` types
- [ ] 1.2: Create `src/config/license.config.ts` — bundled Ed25519 public key, purchase URL, feature definitions
- [ ] 1.3: Create `src/assets/revoked_keys.json` — empty array initially
- [ ] 1.4: Create `src/services/kg/LicenseService.ts` — parse .lic format, verify Ed25519 signature, check revocation, store/retrieve via SecureConfigService, `isFeatureUnlocked()` API
- [ ] 1.5: Create `src/electron/handlers/migrated/licenseHandlers.ts` — IPC handlers with Zod validation
- [ ] 1.6: Register handlers in `registerHandlers.ts`
- [ ] 1.7: Add LicenseService to `serviceManager.ts`
- [ ] 1.8: Write unit tests for LicenseService (valid key, invalid sig, revoked key, missing key, feature check)
- [ ] 1.9: Write unit tests for IPC handlers
- [ ] 1.10: Generate Ed25519 test keypair and store in `tests/fixtures/license/` (test-private.pem, test-public.pem)
- [ ] 1.11: Create test .lic fixture files (test-valid.lic, test-expired.lic, test-revoked.lic) using test keypair
- [ ] 1.12: Create `scripts/generate-test-license.ts` helper for generating arbitrary test licenses
- [ ] 1.13: LicenseService constructor accepts revocationListPath parameter (dependency injection) for testability

---

### Story 24.2: License Settings Panel

As a user,
I want a License panel in Settings where I can import my license file and view my license status,
So that I can activate and manage my premium features in one place.

**Acceptance Criteria:**

**Given** the user navigates to Settings
**When** the Settings panel loads
**Then** a "License" tab is visible in the navigation alongside existing panels

**Given** the user has no license activated
**When** they open the License panel
**Then** they see a "Free" status indicator
**And** a list of premium features available with brief descriptions
**And** an "Import license file" button
**And** a "Paste license key" text input as fallback
**And** a "Purchase Premium" link

**Given** the user clicks "Import license file"
**When** the file picker dialog opens
**Then** it filters for `.lic` files only
**And** accepting a valid file triggers verification and displays success with entitled features
**And** accepting an invalid file displays a clear i18n error message (wrong format, invalid signature, or revoked)

**Given** the user pastes a raw license key string
**When** they submit it
**Then** the system wraps it in the PEM-like format and verifies it
**And** displays success or a clear i18n error message

**Given** the user has an active premium license
**When** they open the License panel
**Then** they see "Premium" status with activation date
**And** a list of entitled features with checkmarks
**And** the email associated with the license
**And** an option to replace the license with a new one

**Given** the user has an active license and imports a new one
**When** the new license is verified successfully
**Then** the old license is replaced
**And** the UI updates immediately to reflect the new entitlements

**Given** any license UI text
**When** rendered
**Then** all strings use i18n translation keys (`useTranslation()`)
**And** translations exist in both `en.json` and `fr.json`

**Tasks:**

- [ ] 2.1: Create `src/renderer/src/components/settings/panels/LicensePanel.tsx` — full panel with import, paste, status display
- [ ] 2.2: Add License tab to Settings navigation
- [ ] 2.3: Add preload/IPC bridge methods for `license:verify`, `license:status`, `license:remove`
- [ ] 2.4: Add i18n keys to `en.json` and `fr.json` (`settings.license.*`)
- [ ] 2.5: Write unit tests for LicensePanel (free state, premium state, import flow, paste flow, error states, replace flow)
- [ ] 2.6: Ensure `DialogDescription` and accessibility checklist compliance

---

### Story 24.3: PremiumGate Component & Feature Gating Hook

As a user,
I want to see what premium features are available with a clear path to unlock them,
So that I understand the value of upgrading and can do so frictionlessly.

**Acceptance Criteria:**

**Given** a premium feature is rendered in the UI
**When** the user does not have a valid license with that feature's entitlement
**Then** a `<PremiumGate>` overlay is displayed over the feature area
**And** the overlay shows a feature-specific marketing description (i18n)
**And** a "Purchase Premium" button that opens the purchase URL via `shell.openExternal`
**And** an "I have a license" link that navigates to Settings > License panel

**Given** the purchase URL is opened
**When** the user's profile has an email set
**Then** the email is appended as a query parameter to pre-fill the checkout

**Given** a `<PremiumGate>` overlay is rendered
**When** inspected for accessibility
**Then** it has appropriate `aria-label` describing the locked state
**And** both CTA buttons are keyboard-focusable
**And** the overlay does not trap focus away from the rest of the page

**Given** a React component calls `useLicense('apple_contacts')`
**When** no valid license is stored
**Then** `isUnlocked` returns `false`

**Given** a React component calls `useLicense('apple_contacts')`
**When** a valid license with `apple_contacts` entitlement is stored
**Then** `isUnlocked` returns `true`

**Given** the user activates a license in Settings
**When** the `license:status-changed` IPC event is broadcast
**Then** all components using `useLicense()` re-render immediately
**And** `<PremiumGate>` overlays unmount for newly-entitled features
**And** no app restart is required

**Given** the `<PremiumGate>` component
**When** rendered for different features
**Then** each instance shows unique marketing copy from i18n keys (`premium.gate.apple_contacts`, `premium.gate.linkedin`, etc.)

**Tasks:**

- [ ] 3.1: Create `src/renderer/src/hooks/useLicense.ts` — hook that returns `{ isUnlocked, licenseStatus }` for a given feature, subscribes to `license:status-changed` IPC event
- [ ] 3.2: Create `src/renderer/src/contexts/LicenseContext.tsx` — React context providing license state, updated via IPC listener
- [ ] 3.3: Create `src/renderer/src/components/common/PremiumGate.tsx` — overlay component with per-feature copy, purchase CTA, and license link
- [ ] 3.4: Add `license:status-changed` IPC event emission in LicenseService after any license change
- [ ] 3.5: Add i18n keys for per-feature marketing copy in `en.json` and `fr.json` (`premium.gate.*`)
- [ ] 3.6: Write unit tests for `useLicense` hook (unlocked, locked, state change reactivity)
- [ ] 3.7: Write unit tests for `PremiumGate` (render per feature, accessibility, CTA links)

---

### Story 24.4: Gate Existing Premium Features

As a user,
I want premium integrations to be visibly locked until I activate my license,
So that I understand what's available and the free experience remains clean and unbroken.

**Acceptance Criteria:**

**Given** the user has no premium license
**When** they navigate to the Apple Contacts sync panel
**Then** the `<PremiumGate>` overlay is displayed with Apple Contacts-specific copy
**And** the underlying sync controls are not interactive

**Given** the user has no premium license
**When** they navigate to LinkedIn enrichment settings
**Then** the `<PremiumGate>` overlay is displayed with LinkedIn-specific copy

**Given** the user has no premium license
**When** they navigate to Gmail full contact sync settings
**Then** the `<PremiumGate>` overlay is displayed with Gmail full sync-specific copy
**And** Gmail basic suggestions remain functional and ungated

**Given** the user has no premium license
**When** the external LLM / Ollama configuration is rendered
**Then** the `<PremiumGate>` overlay is displayed with external LLM-specific copy
**And** the bundled Flan-T5 local AI continues to work normally

**Given** the ConnectorRegistry initializes at startup
**When** no premium license is present
**Then** premium connectors (Apple Contacts, LinkedIn, Gmail full) are registered but marked as gated
**And** free connectors continue to function normally
**And** gated connectors do not execute sync operations

**Given** the user activates a premium license with all entitlements
**When** the license state changes
**Then** all `<PremiumGate>` overlays unmount immediately
**And** all premium connectors become fully operational
**And** no app restart is required

**Given** the free tier features (CRM, local AI, search, dedup, Gmail suggestions, CSV)
**When** the licensing system is active
**Then** free features perform identically to an unlicensed app
**And** no degradation in speed, functionality, or UX (NFR-L5)

**Tasks:**

- [ ] 4.1: Wrap `AppleContactsSyncPanel.tsx` with `useLicense('apple_contacts')` + `<PremiumGate>` fallback
- [ ] 4.2: Wrap LinkedIn enrichment panel with `useLicense('linkedin')` + `<PremiumGate>` fallback
- [ ] 4.3: Wrap Gmail full sync panel with `useLicense('gmail_full')` + `<PremiumGate>` fallback, ensuring basic suggestions remain ungated
- [ ] 4.4: Wrap external LLM / Ollama configuration with `useLicense('external_llm')` + `<PremiumGate>` fallback
- [ ] 4.5: Update `connectorInit.ts` to check license status before allowing premium connector sync operations
- [ ] 4.6: Write unit tests for each gated panel covering: locked state renders PremiumGate, unlocked state renders original panel unchanged, premium users' sync functionality works exactly as before, free features (Gmail suggestions) completely unaffected
- [ ] 4.7: Write integration test verifying free features are unaffected by licensing system
- [ ] 4.8: Write smoke test verifying licensing gate adds zero overhead to the free-tier path (NFR-L5)

---

### Story 24.5: Data-Aware Premium Previews

As a user,
I want to see how many contacts I could import from locked integrations,
So that I understand the concrete value of upgrading before I purchase.

**Acceptance Criteria:**

**Given** the user is on macOS with Apple Contacts containing contacts
**When** the Apple Contacts `<PremiumGate>` overlay renders
**Then** it displays "You have N Apple contacts — import them in one click" (i18n, with count interpolation)
**And** the count is fetched via a read-only connector method that does not import any data

**Given** the user has not granted macOS Contacts permission
**When** the Apple Contacts `<PremiumGate>` renders
**Then** it shows generic marketing copy without a count
**And** does not prompt for permission (permission is requested only after unlock)

**Given** the user is not on macOS
**When** the Apple Contacts `<PremiumGate>` renders
**Then** it shows "Available on macOS" instead of a contact count

**Given** the read-only count check for Apple Contacts
**When** it executes
**Then** it completes in <500ms
**And** it does not write to the Knowledge Graph
**And** it does not trigger any sync or import operations

**Given** the Gmail connector in locked state
**When** the Gmail full sync `<PremiumGate>` renders
**Then** if Gmail is already connected (basic suggestions active), it shows "Discover all contacts from your email history"
**And** if Gmail is not connected, it shows generic marketing copy

**Given** the LinkedIn connector in locked state
**When** the LinkedIn `<PremiumGate>` renders
**Then** it shows feature-specific marketing copy (no preview count — LinkedIn data requires active enrichment)

**Given** any connector preview count check
**When** it fails or times out
**Then** the `<PremiumGate>` gracefully falls back to generic marketing copy
**And** no error is shown to the user

**Tasks:**

- [ ] 5.1: Add `getContactCount()` read-only method to `AppleContactsConnector` — returns count without importing
- [ ] 5.2: Add IPC handler `macContacts:getCount` for the read-only count
- [ ] 5.3: Update `<PremiumGate>` to accept optional `previewData` prop (count, platform availability)
- [ ] 5.4: Create `usePremiumPreview('apple_contacts')` hook that fetches preview data for a locked connector
- [ ] 5.5: Add i18n keys with interpolation for data-aware copy (`premium.gate.apple_contacts_count: "You have {{count}} Apple contacts — import them in one click"`)
- [ ] 5.6: Wire Apple Contacts PremiumGate to use preview data with graceful fallback
- [ ] 5.7: Write unit tests for `getContactCount()` (returns count, no side effects)
- [ ] 5.8: Write unit tests for `PremiumGate` with preview data (count shown, fallback on error, platform check)

---
