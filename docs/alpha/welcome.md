# Welcome to the PersonalFLOW Closed Alpha

Thank you for joining the PersonalFLOW alpha. This document covers everything you need to know before you start.

---

## What is PersonalFLOW?

PersonalFLOW is a privacy-first desktop CRM. It helps you track your professional relationships as a knowledge graph — contacts, companies, interactions — all stored locally on your machine. No cloud, no subscription, no data sharing.

---

## What "Alpha" Means

This is early software. You'll encounter rough edges. Here's what you're signing up for:

- **Bugs**: Things will break. Please report them (see Feedback below).
- **Data**: Your contact data *may be wiped* before the beta release if a migration cannot be safely applied. We will always warn you before this happens.
- **Export**: You can export your data at any time from Settings → Export. Do this regularly if you're adding real contacts.
- **Updates**: You'll receive automatic updates. We'll announce them in the alpha channel 24 hours in advance.

---

## Where Is Your Data?

Your entire Knowledge Graph lives in a single SQLite file on your machine:

| Platform | Location |
|----------|----------|
| macOS    | `~/Library/Application Support/PersonalFLOW/personalflow.db` |
| Windows  | `%APPDATA%\PersonalFLOW\personalflow.db` |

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

You can also reach us directly: [TBD — fill in before Wave 1]

---

## How to Get Support

**Alpha support channel:** [TBD — fill in before Wave 1]

Response time: within 24 hours (usually faster).

**What to include in a bug report:**
- What you were doing
- What happened
- Your platform (Mac / Windows) and app version (shown in Help → About)

---

## Your Cohort Guide

| If you are... | When you hit a problem... |
|---------------|--------------------------|
| **Technical** (developer, engineer, power user) | Try: restart the app, check Console logs, try again. If it persists, report it. |
| **Non-technical** | Report it immediately — don't spend time debugging. We'll investigate. |

---

## Known Limitations

- Gmail integration requires completing OAuth setup on first launch
- LinkedIn capture requires the Chrome extension (see [chrome-extension-install.md](./chrome-extension-install.md))
- Auto-update requires an internet connection to check for new versions

---

Thank you for helping us build PersonalFLOW. Your feedback shapes what this becomes.

— Olivier
