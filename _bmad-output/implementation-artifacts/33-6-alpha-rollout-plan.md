# Story 33.6: Alpha Rollout Plan Document

**Epic:** 33 — Closed Alpha Release Readiness
**Story ID:** 33-6
**Story Key:** 33-6-alpha-rollout-plan
**Status:** review

---

## User Story

**As** Olivier running the PersonalFLOW alpha,
**I want** a documented rollout plan with clear wave sizes, timelines, and graduation criteria,
**so that** the alpha has a hard end date, support load stays within 1hr/day, and I collect clean product signal for the beta roadmap.

---

## Business Context

Without a documented plan, alphas drift indefinitely. Users lose urgency. Feedback tapers. The 1hr/day support budget gets consumed by re-answering the same questions. A staged rollout (3 → 5 → remainder) limits blast radius when early bugs surface, and a hard 6-week end date creates a forcing function for both users (use it now) and Olivier (act on feedback before beta).

---

## Acceptance Criteria

### AC1: Wave sizes and timing are explicit

- **Given** the rollout plan is read
- **When** looking for cohort structure
- **Then** Wave 1 = 3 users (technical), Wave 2 = 5 users (mix), Wave 3 = remainder are specified with target start weeks

### AC2: Hard alpha end date is stated

- **Given** the rollout plan is read
- **When** looking for the timeline
- **Then** a hard alpha end date is stated as 6 weeks from Wave 1 start date (to be filled in when Wave 1 launches)

### AC3: Graduation criteria are defined

- **Given** the rollout plan is read
- **When** looking for "what does alpha done look like"
- **Then** specific graduation criteria are listed (not vague — measurable)

### AC4: Pre-open-source checklist is present

- **Given** the rollout plan is read
- **When** looking for the open source transition steps
- **Then** a checklist including the gitleaks secret scan and GitHub Releases access control steps is present

### AC5: Cohort table is present

- **Given** the rollout plan is read
- **When** looking for who is in the alpha
- **Then** a table with name, wave assignment, platform, tech level, and contact is present (to be filled in by Olivier)

---

## Implementation Notes

**File:** `docs/alpha/rollout-plan.md`

```markdown
# PersonalFLOW Closed Alpha — Rollout Plan

**Alpha start date (Wave 1):** _[Fill in when Wave 1 invites go out]_
**Hard alpha end date:** _[Wave 1 start date + 42 days]_

---

## Wave Structure

| Wave   | Users     | Profile             | Target Start | Goal                                                |
| ------ | --------- | ------------------- | ------------ | --------------------------------------------------- |
| Wave 1 | 3         | Most technical      | Week 1       | Validate install + update pipeline; fix P0 blockers |
| Wave 2 | 5         | Mixed tech/non-tech | Week 3       | Validate onboarding + feature completeness          |
| Wave 3 | Remainder | Full cohort         | Week 5       | Collect product signal for beta roadmap             |

**Support budget:** 1 hour/day. If Wave 1 generates >4 support incidents/day, pause Wave 2 until resolved.

---

## Cohort List

| Name | Wave | Platform | Tech Level | Contact | Notes |
| ---- | ---- | -------- | ---------- | ------- | ----- |
|      |      |          |            |         |       |
|      |      |          |            |         |       |

_Tech levels: Technical (engineer/developer/power user) | Non-technical (professional user)_

---

## Alpha Graduation Criteria

The alpha is complete when ALL of the following are true:

- [ ] Update pipeline verified end-to-end (install → auto-update → relaunch) on Mac and Windows
- [ ] No P0 bugs open (app crash on launch, data loss, complete feature failure)
- [ ] At least 3 users have been active for 2+ weeks
- [ ] At least 10 feedback items collected and triaged
- [ ] Beta feature backlog prioritised based on alpha signal
- [ ] Hard end date reached (6 weeks from Wave 1)

---

## Update Process

Before pushing any build to alpha users:

1. **24 hours before:** Post in the alpha channel with:
   - Version number
   - What changed (changelog)
   - Expected time of update
2. **In the GitHub Release draft body:** Write clear release notes — the app displays them in the update notification banner
3. **Timing:** Avoid pushing updates on Friday afternoon or before a weekend

---

## Pre-Open-Source Checklist

Run these steps before flipping the GitHub repo from private to public:
```

[ ] Run secret scan: npx gitleaks detect --source . --no-git
→ Fix any findings before proceeding
[ ] Confirm all alpha builds are GitHub Draft releases (not published)
→ Draft releases are not publicly listed even in public repos
[ ] Remove any alpha user data, emails, or personal info from docs/
[ ] Review README for accuracy before public exposure
[ ] Decide: keep alpha docs (docs/alpha/) in repo or gitignore them

```

---

## Clean Machine Pre-Alpha Checklist

Run these before inviting Wave 1:

```

[ ] Install DMG on a non-dev Mac (fresh machine, no dev tools)
→ Full first-launch flow, Gmail OAuth, LinkedIn extension
[ ] Install EXE on Windows VM
→ Verify SmartScreen behavior, full install flow
[ ] Test update: install v0.2.0, trigger v0.2.1, verify update banner + relaunch
[ ] Test Gmail OAuth with a real non-dev Google account
[ ] Follow docs/alpha/chrome-extension-install.md cold on a clean Chrome install
[ ] Verify FeedbackWidget opens correct alpha feedback URL
[ ] Run: npx gitleaks detect --source .

```

---

## Support Triage

**Channel:** [SUPPORT_CHANNEL_LINK]
**Daily check-in:** Once per day (batch responses)
**Escalation:** If a user reports data loss, respond within 2 hours

| Severity | Example | Response Time |
|----------|---------|--------------|
| P0 | App won't launch, data loss | Same day |
| P1 | Feature completely broken | Within 24hrs |
| P2 | Feature partially broken, workaround exists | Within 48hrs |
| P3 | UX confusion, minor annoyance | Next wave planning |
```

**Notes:**

- Fill in cohort table and exact dates before Wave 1 invites go out
- Replace `[SUPPORT_CHANNEL_LINK]` with actual channel URL
- The pre-open-source checklist should be run when the EUPL open source transition is ready — not necessarily tied to alpha end date

---

## Completion Notes

- [x] Created `docs/alpha/rollout-plan.md` with full content from Implementation Notes
- [x] Replaced `[SUPPORT_CHANNEL_LINK]` with `[TBD — fill in before Wave 1]`
- Completed: 2026-03-22
