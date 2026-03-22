# Story 33.4: Alpha Welcome Document

**Epic:** 33 — Closed Alpha Release Readiness
**Story ID:** 33-4
**Story Key:** 33-4-alpha-welcome-doc
**Status:** review

---

## User Story

**As a** PersonalFLOW alpha user,
**I want** a clear welcome document that answers my trust and expectations questions upfront,
**so that** I can use the app confidently knowing what it is, where my data lives, and how to get help.

---

## Business Context

Alpha users — even friends — will hesitate to add real contact data without knowing (1) where it's stored, (2) what the open source license means for them, (3) what "alpha" implies for their data, and (4) how to get help. Silent churn from unanswered questions is the biggest risk to alpha signal quality. This document is sent to every alpha user before they install.

---

## Acceptance Criteria

### AC1: Data location is explicitly stated

- **Given** a user reads the welcome doc
- **When** they look for where their data is stored
- **Then** the document states the exact file path for Mac (`~/Library/Application Support/PersonalFLOW/`) and Windows (`%APPDATA%\PersonalFLOW\`)
- **And** confirms data never leaves the device

### AC2: EUPL is explained in plain English

- **Given** a user reads the welcome doc
- **When** they look for the license section
- **Then** the document explains EUPL-1.2 in 2–3 sentences without legal jargon
- **And** clarifies what it means for a user (nothing — they're just using the software)

### AC3: Alpha data expectations are set

- **Given** a user reads the welcome doc
- **When** they look for what "alpha" means
- **Then** the document states that data may be wiped before the beta release
- **And** that an export option is always available

### AC4: NDA-lite is present

- **Given** a user reads the welcome doc
- **When** they look for sharing guidelines
- **Then** the document includes a one-paragraph ask not to post publicly about the alpha yet

### AC5: Feedback and support paths are clear

- **Given** a user reads the welcome doc
- **When** they want to give feedback or get help
- **Then** the document provides a direct link to the feedback channel and describes the support process (async, response within 24hrs)

### AC6: Cohort segmentation guide is present

- **Given** a user reads the welcome doc
- **When** they encounter a problem
- **Then** the document tells them whether to self-serve (technical users) or report immediately (non-technical users)

---

## Implementation Notes

**File:** `docs/alpha/welcome.md`

```markdown
# Welcome to the PersonalFLOW Closed Alpha

Thank you for joining the PersonalFLOW alpha. This document covers everything you need to know before you start.

---

## What is PersonalFLOW?

PersonalFLOW is a privacy-first desktop CRM. It helps you track your professional relationships as a knowledge graph — contacts, companies, interactions — all stored locally on your machine. No cloud, no subscription, no data sharing.

---

## What "Alpha" Means

This is early software. You'll encounter rough edges. Here's what you're signing up for:

- **Bugs**: Things will break. Please report them (see Feedback below).
- **Data**: Your contact data _may be wiped_ before the beta release if a migration cannot be safely applied. We will always warn you before this happens.
- **Export**: You can export your data at any time from Settings → Export. Do this regularly if you're adding real contacts.
- **Updates**: You'll receive automatic updates. We'll announce them in the alpha channel 24 hours in advance.

---

## Where Is Your Data?

Your entire Knowledge Graph lives in a single SQLite file on your machine:

| Platform | Location                                                     |
| -------- | ------------------------------------------------------------ |
| macOS    | `~/Library/Application Support/PersonalFLOW/personalflow.db` |
| Windows  | `%APPDATA%\PersonalFLOW\personalflow.db`                     |

**Your data never leaves your device.** There is no server, no sync, no telemetry.

---

## The License (EUPL-1.2)

PersonalFLOW is open source under the [European Union Public Licence 1.2 (EUPL)](https://eupl.eu/).

**What this means for you as a user:** Nothing. You can use the software freely. The licence mainly governs what happens if someone distributes or modifies the code. Using the app carries no obligations.

---

## Please Don't Share Publicly (Yet)

We're in a controlled closed alpha. Please don't post screenshots, reviews, or mentions of PersonalFLOW on social media, Product Hunt, Reddit, or elsewhere until we give the green light. We want to control the narrative around the first public launch.

A DM or private message to a friend is fine. Public posts are not yet.

---

## How to Give Feedback

The fastest way is the in-app feedback button (bottom-right corner of the app). One click opens a form.

You can also reach us directly: [FEEDBACK_CHANNEL_LINK]

---

## How to Get Support

**Alpha support channel:** [SUPPORT_CHANNEL_LINK]

Response time: within 24 hours (usually faster).

**What to include in a bug report:**

- What you were doing
- What happened
- Your platform (Mac / Windows) and app version (shown in Help → About)

---

## Your Cohort Guide

| If you are...                                   | When you hit a problem...                                                       |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| **Technical** (developer, engineer, power user) | Try: restart the app, check Console logs, try again. If it persists, report it. |
| **Non-technical**                               | Report it immediately — don't spend time debugging. We'll investigate.          |

---

## Known Limitations

- Gmail integration requires completing OAuth setup on first launch
- LinkedIn capture requires the Chrome extension (see [chrome-extension-install.md](./chrome-extension-install.md))
- Auto-update requires an internet connection to check for new versions

---

Thank you for helping us build PersonalFLOW. Your feedback shapes what this becomes.

— Olivier
```

**Notes:**

- Replace `[FEEDBACK_CHANNEL_LINK]` and `[SUPPORT_CHANNEL_LINK]` with actual URLs before sending to Wave 1
- Update "Known Limitations" section based on what's actually discovered during clean-machine testing (Story 33 pre-alpha checklist)
- This file is NOT committed to the public repo — keep in `docs/alpha/` which can be gitignored or shared separately

---

## Completion Notes

- [x] Created `docs/alpha/welcome.md` with full content from Implementation Notes
- [x] Replaced `[FEEDBACK_CHANNEL_LINK]` with `[TBD — fill in before Wave 1]`
- [x] Replaced `[SUPPORT_CHANNEL_LINK]` with `[TBD — fill in before Wave 1]`
- Completed: 2026-03-22
