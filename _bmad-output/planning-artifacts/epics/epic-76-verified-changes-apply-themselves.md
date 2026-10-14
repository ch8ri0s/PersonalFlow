---
epicNumber: 76
title: 'Verified Changes Apply Themselves'
status: 'draft'
program: 'evidence-ledger'
programFile: './program-evidence-ledger.md'
sourceFile: '_bmad-output/planning-artifacts/epics-evidence-ledger.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 76: Verified Changes Apply Themselves

An opt-in for users who want verified facts, job changes above all, to land without a click, with every application audited and reversible, and a lock for users who want to review everything. A job change counts as a fill, under the same switch. The default is unchanged. Depends on Epic 74; 76.5 also depends on Epic 59.

**Order is load-bearing:** 76.1 makes a job change applicable at all, with its undo, and is useful in the default mode; 76.2 adds the switch; 76.3 makes `VERIFIED` facts apply themselves; 76.4 catches up waiting proposals; 76.5 connects DMA.

### Story 76.1: A job change moves the contact, and one click undoes it

As a user approving a job change,
I want approving it to actually move the contact to the new company, with an undo,
So that a confirmed job change is one click, not a manual edit after the click.

**Acceptance Criteria:**

**Given** a `PROPOSED` employer fact or a `job_change` suggestion that names a new company (the Story 59.3 DMA payload, or a ledger employer fact)
**When** the user approves it
**Then** the current `works_at` relation is closed (`is_current = 0`, end date set from the observation date) and a new current `works_at` is opened, through the existing employment writer, in one transaction, the ledger row becomes `ACCEPTED`, and `kg:change` is broadcast (FR-EL31, AD-16)
**And** today's behaviour for a 55.6 email-domain hint, which names no company, is unchanged: approving it still only marks it approved and opens the contact

**Given** the new company name
**When** it is resolved
**Then** it goes through the existing company matcher; one confident match is used; several candidates or none show a picker with "create company" in the approval flow, and nothing is written until the user chooses

**Given** the contact had no current employer
**When** the change is approved
**Then** only the new relation is opened

**Given** an applied job change
**When** the user chooses Undo from the card, the audit row or the career feed
**Then** the new relation is removed and the previous one is restored as current with its original end date cleared, in one transaction, the ledger row returns to `PROPOSED` with `decided_by = user-undo`, and the change is audited and broadcast
**And** a test asserts both halves are reversed together, including the `is_current` flip on the restored relation

**Given** the user edited the contact's employment after the job change
**When** they choose Undo on it
**Then** the undo is refused with an explanation and their edit is kept

**Given** a company created during approval
**When** the job change is undone
**Then** the company is kept and reported in the undo summary, never deleted silently

_Covers: FR-EL31; FR38 (audit of the transition)._

### Story 76.2: Choose how verified changes apply

As a user,
I want to choose between confirming everything, applying what's verified, or manual review only, and to see what feeds each choice,
So that the app matches how much I want to be asked, and never pretends a feed exists.

**Acceptance Criteria:**

**Given** Settings → AI
**When** the user opens it
**Then** three radio options are shown with the copy from UX-DR-EL4: "Confirm everything", "Apply what's verified (you can undo any change)", "Manual review only", keyboard operable, with en/fr keys (NFR-EL7)

**Given** each option
**When** it renders
**Then** it lists the feeds that can produce `VERIFIED` facts for this install and whether each is available, for example "LinkedIn data portability: not available in your region" or "not connected"; an option whose feeds are all unavailable says so in words (FR-EL33)

**Given** a fresh install or an existing install with no stored value
**When** the setting is read
**Then** it is `confirm everything` (AD-10, FR34), and a test reads it from the code path that consumes it, not only from the seed

**Given** the user changes the mode
**When** it is saved
**Then** the change is audited and takes effect on the next `recordFact` call; nothing is applied retroactively by this story

**Given** `manual review only`
**When** any fact arrives, `VERIFIED` included
**Then** it is `PROPOSED` and is never accepted without the user

**Given** the first-run onboarding callout
**When** it renders
**Then** it keeps "You decide what enters your graph" and names the current mode

**Given** the setting channel
**When** it is added
**Then** it is factory-registered and Zod-validated, with the vocabulary test using the values the writer actually stores

_Covers: FR-EL10 (setting), FR-EL33, FR34; UX-DR-EL4; NFR-EL7._

### Story 76.3: Verified changes apply themselves

As a user who opted in,
I want a verified fact, a job change included, to land without a click and show me what happened,
So that my network stays current while I work, and I can always reverse it.

**Acceptance Criteria:**

**Given** mode `apply what's verified`
**When** a `VERIFIED` fact arrives
**Then** `recordFact` makes it `ACCEPTED` with actor `auto-apply` and supersedes the field's other pending rows, including when it replaces a non-human value; an employer fact performs the 76.1 transition (FR-EL10, FR-EL31)

**Given** a `PROBABLE` or lower fact
**When** it arrives in any mode
**Then** it is `PROPOSED`; the band decides, not whether the field is empty

**Given** a human-owned field, a dismissed value, or a field whose outcome is `needs_manual`
**When** a `VERIFIED` fact arrives
**Then** the 74.4 and 74.8 rules win and nothing is accepted automatically

**Given** an employer fact whose company does not resolve to exactly one confident match
**When** it arrives as `VERIFIED`
**Then** it stays `PROPOSED`; an automatic acceptance never creates a company or picks between candidates

**Given** an automatic acceptance
**When** it commits
**Then** an audit row reads "Applied <field> on <contact> from <kind label>" or, for a job change, "<contact> moved to <company> · from <kind label>", each with an Undo whose accessible name includes the field and contact (UX-DR-EL8, FR38)
**And** a job change also appears on the career feed as one line with its source and Undo (UX-DR-EL9)

**Given** the user chooses Undo
**When** it commits
**Then** the row returns to `PROPOSED` with `decided_by = user-undo` (a job change also reverses its transition, 76.1), and neither `recordFact` nor the sweep accepts that row again; it waits in the Inbox for an explicit decision

**Given** an automatic acceptance
**When** it commits
**Then** `last_verified_at` follows the 74.4 rule and `kg:change` is broadcast

**Given** two `VERIFIED` facts for the same field arriving together
**When** they are recorded
**Then** the outcome is the same regardless of arrival order within a tick: survivorship's order decides the displayed value and the other row is settled

**Given** the audit viewer filters
**When** the user filters by automatic changes
**Then** only those rows are listed

_Covers: FR-EL10 (behaviour), FR-EL31 (automatic), FR34 (default preserved), FR38, FR61; UX-DR-EL8, UX-DR-EL9._

### Story 76.4: Proposals already waiting catch up when they are verified

As a user who just opted in,
I want proposals that are already verified to be applied without approving the backlog by hand,
So that switching modes has an effect I can see.

**Acceptance Criteria:**

**Given** pending proposals that band `VERIFIED` (after re-banding, a new observation, or the switch to _apply what's verified_)
**When** the sweep runs under `apply what's verified`
**Then** each is accepted through `recordFact` with the 76.3 rules, and competing proposals for that field are settled (FR-EL13)

**Given** a pass
**When** it finishes
**Then** it has scanned at most 500 rows and reports `accepted`, `settled` and `unscanned` counts to the audit log; it never claims completion while `unscanned` is above zero (NFR-EL5, FR38)

**Given** the sweep
**When** it is scheduled
**Then** it is a domain scheduler in the pattern of the existing auto-sync schedulers, never runs during sign-in or app start, and introduces no generic job table (AD-19)

**Given** a sweep interrupted or run twice
**When** it resumes
**Then** nothing is accepted twice and no row is duplicated

**Given** a row marked `user-undo`
**When** the sweep runs
**Then** it is skipped

**Given** any other mode
**When** the tick fires
**Then** the sweep does nothing

**Given** 2 000 pending proposals
**When** they are swept across passes on the reference machine
**Then** total processing time is under 2 s and the main process event loop is not blocked beyond the existing budget (NFR-EL8)

**Given** proposals for different fields of one contact
**When** one fails
**Then** the others are still processed

_Covers: FR-EL13; NFR-EL5, NFR-EL8 (sweep)._

### Story 76.5: Job changes from my own LinkedIn apply themselves

As a user in the EEA or Switzerland who connected LinkedIn data portability,
I want a job change LinkedIn reports for one of my connections to update the contact on its own,
So that my network stays current without my checking anyone's profile.

**Acceptance Criteria:**

**Given** a DMA-observed employer change (Story 59.3) on a source record aggregated to the contact
**When** it is recorded
**Then** its `dma.snapshot-field` entry is primary, and the fact bands by the 74.1 weights (FR-EL32)

**Given** the fact bands `VERIFIED` and the mode is `apply what's verified`
**When** it is recorded
**Then** it applies through 76.3 and the career feed shows "<contact> moved to <company> · from their own LinkedIn · Undo" (UX-DR-EL9)

**Given** the fact bands below `VERIFIED`
**When** it is recorded
**Then** it is `PROPOSED` and approving it uses 76.1

**Given** the weights approved on 2026-10-03
**When** a DMA employer change has no other evidence
**Then** it scores 0.65 and bands `PROBABLE`, so it does not apply itself; a test pins this, and the open item at the end of this document records the decision this needs

**Given** DMA consent expired or was revoked (Story 59.4)
**When** the mode is read
**Then** the 76.2 feed list shows DMA as unavailable, and no DMA fact is accepted automatically

**Given** the PRD
**When** this story starts
**Then** FR80 in `prd.md` carries the 2026-10-03 amendment (off by default, opt-in, audited, reversible); the story does not ship automatic DMA application against the unamended text

**Depends on:** Stories 59.1–59.4 leaving review; 59.1 AC1 waits on LinkedIn business verification.

_Covers: FR-EL32, FR80 (amended)._
