---
epicNumber: 84
title: 'Zero-Cloud Profile, Experimental'
status: 'draft'
program: 'assistant-front-end'
programFile: './program-assistant-front-end.md'
sourceFile: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 84: Zero-Cloud Profile, Experimental

_New 2026-10-05 (was draft Epic 76)._

A documented local-agent path using the slim profile and at least 32k context, a committed zero-egress proof, an in-house eval that gates the "experimental" label, and cold-start paths that work with no host enabled. Covers FR-31, FR-32, FR-33 and AR-31. Governed by AD-27.

### Story 84.1: Reference Local Agent profile

As Sarah,
I want a documented way to use a local assistant with PersonalFLOW,
So that nothing about my relationships leaves my machine.

**Acceptance Criteria:**

**Given** the profile guide
**When** a user follows it
**Then** it covers Hermes end to end (install, connect with the slim snippet, install the Skill, test the connection), with Goose as the documented alternative (FR-31)
**And** it sets a context of at least 32k explicitly (`OLLAMA_CONTEXT_LENGTH` or the app setting) and recommends models by RAM tier

**Given** the host matrix
**When** this story lands
**Then** the Zero-Cloud profile is added to it, labelled "Experimental — lookup and Q&A", with read and propose as defaults
**And** the onboarding connect step (Story 82.3) therefore offers it

**Given** a clean machine
**When** the guide is followed without network access to any AI vendor
**Then** the connection test passes

### Story 84.2: Zero-egress proof

As Sarah,
I want proof that neither process talks to the network,
So that I can verify the claim myself.

**Acceptance Criteria:**

**Given** the guide's verification step
**When** it runs
**Then** it checks that the Local Agent's model endpoint resolves to loopback (FR-32)

**Given** a brief-me session
**When** `lsof -i` (or the platform equivalent) is captured
**Then** it shows zero non-loopback connections from the Local Agent and PersonalFLOW
**And** the reference capture is committed with the guide

### Story 84.3: Local-model eval and the "experimental" exit gate

As the builder,
I want measured local-model success rates on our workflows,
So that "experimental" is dropped on evidence, not hope.

**Acceptance Criteria:**

**Given** the 16 GB and 32 GB RAM tiers and their recommended models
**When** brief, log and propose each run about 20 times per model
**Then** pass^k is recorded per workflow and model (AR-31)
**And** the threshold for dropping "experimental" is written down with the results

### Story 84.4: Cold-start paths unchanged

As a user who never enables an assistant,
I want CSV import, Apple Contacts and the LinkedIn extension to keep working,
So that the assistant path is optional.

**Acceptance Criteria:**

**Given** no host enabled
**When** the CSV import, Apple Contacts and LinkedIn extension e2e tests run
**Then** they pass unchanged (FR-33)
