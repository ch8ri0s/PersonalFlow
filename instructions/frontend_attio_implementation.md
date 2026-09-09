> **HISTORICAL** — early brief, not the live stack. See [`instructions/README.md`](./README.md). Prefer root [`CLAUDE.md`](../CLAUDE.md) and [`src/database/migrations/`](../src/database/migrations/).

Frontend Requirements Document: PersonalFlow CRM – Attio-Style UI & Data Model Alignment

Introduction

This document outlines the updated frontend requirements for PersonalFlow CRM to align closely with the functionality and design philosophy of Attio CRM. The goal is to preserve PersonalFlow’s privacy-focused, offline-first architecture while adapting the user interface, component structure, and data model to mirror Attio’s relational, object-based CRM model — incorporating People, Companies, Partnerships, Deals, and related entities.

Objectives

Modernize the UI/UX to reflect Attio’s minimal, elegant interface.

Adopt Attio’s data model (object-first: Person, Company, Deal, Partnership).

Enhance data linking and views for relationship mapping between entities.

Maintain offline-first and encrypted local DB features.

Key Entities & UI Mapping

## Screen‑by‑Screen Breakdown

### Left Nav Bar

- Dashboard
- Contacts
- Reminders
- Reports
- Settings

### Center Main View

- **Dashboard**: Stats cards, activity feed, upcoming reminders, AI suggestions
- **Contacts**: Table with search, filters, group‑by, inline edit
- **Reminders**: Task list/calendar of follow‑ups & birthdays
- **Reports**: Interactive charts & export controls
- **Settings**: General, Security, Integrations, AI, About

### Right Side Panel

- **Contact Details**: Fields, notes, history, reminders, enrich button
- Editable in place or via “Edit” form

Responsive: Side panel overlays on narrow windows; table scrolls horizontally if needed.

1. Person (Contact)

Full name, title, email, phone

Associated Companies, Deals, Notes, Activity Timeline

Related to: Companies (as employees), Deals (as participants)

UI View: Profile-style pane with tabs for Timeline, Notes, Deals, Attachments

2. Organization

Company name, industry, size, location

Associated People, Deals, Partnerships

UI View: Org profile with collapsible list views of People & Deals

3. Deal

Deal name, stage, value, status, close date

Associated Companies, People

Notes, Activity Log, Attachments

UI View: Kanban view (by deal stage) + detail page with participants and timeline

4. Partnership

Partnership type, entities involved, start/end dates, notes

Related to: Companies (primary and partner)

UI View: Grid/table view for all partnerships, with detail view modal

5. Activity & Notes

Centralized timeline view showing interactions across all entities

Includes AI-generated summaries and user notes

Component & View Layouts

A. Workspace-Like Dashboard

Attio Influence: Workspace layout with sidebar + dynamic content area.

Left sidebar navigation (Slack/Notion style): Contacts, Organizations, Workflows, Reports, Settings.

Top of dashboard: Recently viewed, Quick Actions, Metrics widgets.

Central panel dynamically switches based on selected module.

B. Linked Data Panels and Split Views

Attio Influence: Side-panel profile views.

Desktop: Split-pane layout in ContactsListView.

Left: Filterable list view

Right: Live-loaded detail pane

Mobile: Use bottom-sheet modal (e.g., react-native-bottom-sheet) for quick edits.

C. Smart Tags, Views, and Filters

Support reusable filter views ("Smart Views"):

Examples: "Follow-ups this week", "Warm leads", "Recently contacted"

Save filters as labeled tabs with icon

Use tag badges (e.g., #needs-follow-up) for intent-based classification

D. Inline Editing and AI Suggestions

Enable inline editing on focus/hover for editable fields in detail panels

Embed AI triggers next to notes and outreach templates

Tooltip or icon-based triggers for suggestions/summaries

AIService.js integration for contextual smart actions

E. Deal Board (Kanban)

Stage-based drag-and-drop layout for active deals

Card previews show contact/org tags, last activity, quick-edit icons

Design & Styling

Inspired by Attio’s flat, light aesthetic

Use of UI tokens for color, spacing, size consistency

Customizable theme support (light/dark)

Modular layout components:

<Card>, <AvatarList>, <Timeline>, <SideDrawer>, <TagBadge>

Typography: Inter / Helvetica Neue

Accent: #5E5CE6 for buttons, selection states

Component-Level Architecture Enhancements

A. TimelineComponent

Unified feed of timestamped events:

Notes

Sync logs

Enrichment actions

AI summaries (auto-trigger or manual via icon)

B. AvatarStack

Display organization members visually on org pages or deal panels

C. SideDrawer

Slide-over panel for editing, viewing linked data (on both desktop and mobile)

State Management & Data Linking

Use centralized global state (Zustand/Redux)

Reactivity for linked entities: auto-update associated data

Optimistic updates for edits and notes

Relationships modeled and persisted in encrypted SQLLitee schema

Performance & Responsiveness

Lazy loading of list views

Skeleton components while fetching

Responsive layout:

Desktop: Fixed sidebar + flexible panels

Mobile: Bottom sheets, full-screen modals

AI Integration Points (Frontend)

Tag recommendation based on note contents

Summarize activity logs per entity (Person, Deal, Org)

Prefill fields using prompt-enhanced generation

Triggered via hover icons, click buttons, or passive prompts

Final Notes

This frontend plan transforms PersonalFlow CRM into a lightweight yet powerful Attio-style workspace. It enhances both usability and visual clarity while staying true to PersonalFlow's local-first, encrypted core.

All visual components should be implemented as reusable modules, leveraging best practices in styling, testing, and accessibility. The goal is to provide an elegant, powerful, and privacy-respecting CRM for individuals and small teams.
