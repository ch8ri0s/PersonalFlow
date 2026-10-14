---
epicNumber: 37
title: 'Outlook 365 Integration Plugin'
status: 'superseded' # retired 2026-07-06 — folded into Epic 54 (Outlook Contacts Sync, Graph-only per NFR-AR9). 37.2's People-vs-Mail-API ADR is answered by Epic 54's Graph delta mandate; 54.1 stands up the plugin + OAuth this epic proposed.
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 37: Outlook 365 Integration Plugin _(NEW)_

Users can connect their Microsoft Outlook 365 account to discover and sync contacts — built as a connector plugin from day one using the established IPluginContext and IConnectorPlugin interfaces. This is the first integration built natively as a plugin, validating that the architecture works for new integrations (not just extractions).

**FRs covered:** FR-P1 (IPlugin interface), FR-P8 (Outlook 365 new plugin), FR-P9 (license headers)
**NFRs covered:** NFR-P1 (tests pass), NFR-P2 (typecheck + lint), NFR-P3 (no direct core imports), NFR-P5 (EUPL boundary)

**Dependency:** Epic 34 (Plugin Core Infrastructure)

---

### Story 37.1: Microsoft OAuth Validation

As a developer,
I want to validate that the existing OAuthRedirectHandler works with Microsoft Identity Platform,
So that Outlook 365 can authenticate using proven infrastructure.

**Acceptance Criteria:**

**Given** the existing `OAuthRedirectHandler` in `src/electron/oauth/`
**When** I configure it for Microsoft Identity Platform (MSAL authorization code + PKCE)
**Then** the OAuth flow completes: redirect → authorization code → token exchange → access token stored in keychain
**And** the token can be used to call Microsoft Graph API (`/me` endpoint)

**Given** OAuthRedirectHandler needs modifications for Microsoft
**When** changes are needed
**Then** they are made in a backward-compatible way (Gmail flow unaffected)
**And** changes are documented in an ADR

**Given** the OAuth flow completes
**When** tokens are stored
**Then** access token and refresh token are in the OS keychain under a Microsoft-specific service name
**And** token refresh works when access token expires

**Tasks:**

- [ ] 1.1: Register a Microsoft Azure AD app for development (client ID, redirect URI)
- [ ] 1.2: Test OAuthRedirectHandler with Microsoft OAuth2 endpoints
- [ ] 1.3: If modifications needed, update OAuthRedirectHandler with backward compatibility
- [ ] 1.4: Write integration test: Microsoft OAuth token exchange + /me API call
- [ ] 1.5: Document findings in `docs/architecture-decisions/outlook-oauth-validation.md`

---

### Story 37.2: Outlook Architecture Spike — People API vs Mail API

As a product owner,
I want to understand whether Outlook 365 should sync contacts directly via People API or discover them from email like Gmail,
So that we choose the right architecture before building.

**Acceptance Criteria:**

**Given** Microsoft Graph API access is available (from Story 37.1)
**When** I evaluate the two approaches
**Then** I produce an ADR comparing:

- **People API**: Direct contact sync (like Apple Contacts) — `GET /me/contacts`, `GET /me/people`
- **Mail API**: Email-based discovery (like Gmail) — `GET /me/messages`, extract contacts from headers
- Hybrid: People API for known contacts + Mail for discovering new ones

**Given** the ADR is complete
**When** the decision is documented
**Then** it includes: API capabilities, rate limits, data quality, user experience implications, and a recommendation
**And** Stories 37.3+ can be scoped based on the chosen approach

**Tasks:**

- [ ] 2.1: Explore Microsoft Graph People API — endpoints, data fields, pagination, rate limits
- [ ] 2.2: Explore Microsoft Graph Mail API — message headers, contact extraction feasibility
- [ ] 2.3: Compare data quality: People API contacts vs email-extracted contacts
- [ ] 2.4: Write ADR to `docs/architecture-decisions/outlook-contact-source.md`
- [ ] 2.5: Scope Stories 37.3+ based on ADR decision

---

### Stories 37.3+: To Be Detailed After Architecture Spike

Stories for Outlook 365 contact sync, company extraction, review flow, and disconnect will be scoped after Story 37.2 resolves the People API vs Mail API decision. The architecture spike determines whether Outlook follows Gmail's scan-discover-suggest pipeline or Apple Contacts' direct sync model.

---
