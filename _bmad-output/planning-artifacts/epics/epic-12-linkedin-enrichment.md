---
epicNumber: 12
title: 'LinkedIn Enrichment (Growth)'
status: 'superseded' # retired 2026-07-06 — 12.1/12.2 delivered by Epic 44 (embedded-tab auth + opt-in diff/enrich; 12.1's cookie-capture design explicitly rejected there); 12.3 throttling parked, only relevant to a future bulk-enrichment epic. Enrichment writes must now land as source records per Epic 52.
dependencies: []
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
---

## Epic 12: LinkedIn Enrichment (Growth)

Users can enhance contact and company profiles with publicly accessible LinkedIn profile data for richer, more complete records.

**FRs covered:** FR59

### Story 12.1: LinkedIn Authentication via Embedded Browser

As a user,
I want to log into LinkedIn via an embedded browser,
So that my session can be used to fetch profile data.

**Acceptance Criteria:**

**Given** I am in the integrations settings
**When** I click "Connect LinkedIn"
**Then** an embedded browser window opens to LinkedIn login page

**Given** the embedded browser is open
**When** I enter my LinkedIn credentials and log in
**Then** the session token/cookies are captured securely
**And** they are stored in the OS keychain (not plain text)

**Given** I successfully authenticate
**When** the login completes
**Then** LinkedIn shows as connected in integrations
**And** I see my LinkedIn profile name/email as confirmation

**Given** my LinkedIn session expires
**When** I try to use enrichment
**Then** I am prompted to re-authenticate
**And** the embedded browser opens for fresh login

**Given** I want to disconnect LinkedIn
**When** I click "Disconnect"
**Then** the stored session token is deleted from keychain
**And** LinkedIn shows as disconnected

---

### Story 12.2: Enrich Contact with LinkedIn Data

As a user,
I want to fetch LinkedIn profile data for a contact,
So that I have richer information without manual data entry.

**Acceptance Criteria:**

**Given** LinkedIn is connected and I am viewing a contact
**When** I click "Enrich from LinkedIn"
**Then** I can search for their LinkedIn profile or enter a profile URL

**Given** I search for a contact on LinkedIn
**When** results are displayed
**Then** I see matching profiles with name, headline, and photo
**And** I can select the correct profile

**Given** I select a LinkedIn profile
**When** enrichment runs
**Then** the embedded browser scrapes public profile data
**And** data includes: headline, current company, job title, profile photo, summary

**Given** enrichment completes
**When** data is fetched
**Then** I see a preview of what will be added/updated
**And** I can approve or reject each field

**Given** I approve enrichment data
**When** the data is applied
**Then** the contact is updated with LinkedIn information
**And** the LinkedIn profile URL is stored for future reference

**Given** I am about to use LinkedIn enrichment for the first time
**When** the feature is accessed
**Then** I see a consent dialog explaining that embedded browser scraping may violate LinkedIn ToS
**And** I must acknowledge the legal risk before proceeding
**And** this acknowledgment is stored to avoid repeat prompts
**And** an audit log entry is created

**Given** the LinkedIn profile is private or not found
**When** enrichment is attempted
**Then** I see a clear message explaining limited data availability

---

### Story 12.3: Throttling and Rate Limiting for LinkedIn

As a user,
I want LinkedIn requests to be throttled,
So that my account doesn't get flagged or banned.

**Acceptance Criteria:**

**Given** I request LinkedIn enrichment
**When** the request is processed
**Then** a minimum delay of 30 seconds is enforced between requests

**Given** I try to enrich multiple contacts
**When** requests are queued
**Then** they are processed sequentially with throttling delays
**And** I see a queue status ("3 enrichments pending...")

**Given** I have made many LinkedIn requests recently
**When** I try another enrichment
**Then** additional delays are added (exponential backoff)
**And** I see a message about rate limiting for account safety

**Given** the daily limit is reached (configurable, default 20/day)
**When** I try to enrich another contact
**Then** I see "Daily limit reached. Try again tomorrow."
**And** the request is not sent

**Given** I am in settings
**When** I view LinkedIn enrichment settings
**Then** I can see and adjust throttling parameters
**And** I see usage stats (requests today, this week)

**Given** LinkedIn returns an error suggesting rate limiting
**When** the error is detected
**Then** all pending requests are paused
**And** I see a warning about potential account restrictions
**And** requests resume after a longer cooldown period (e.g., 1 hour)

---
