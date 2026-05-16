---
epicNumber: 22
title: 'Introduction Inbox & Network Management'
status: 'validated'
dependencies: []
sourceFile: 'epics-network-effect.md'
---

## Epic 22: Introduction Inbox & Network Management

### Story 22.1: Introduction Inbox UI

**FRs covered:** FR-NE17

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
