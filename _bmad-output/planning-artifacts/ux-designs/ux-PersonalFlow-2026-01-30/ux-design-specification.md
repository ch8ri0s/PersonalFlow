---
stepsCompleted: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/architecture.md
  - docs/00-vision/product-vision.md
  - docs/00-vision/personas.md
  - docs/04-specification/03-contact-modal-workflow-architecture.md
  - docs/04-specification/patterns/component-patterns.md
  - docs/04-specification/06-network-graph-architecture.md
---

# UX Design Specification PersonalFlow

**Author:** Olivier
**Date:** 2026-01-30

---

## Executive Summary

### Project Vision

PersonalFlow is a **relationship intelligence platform** built on Knowledge Graph architecture, where all data — contacts, companies, emails, interactions — is modeled as graph entities with typed relationships. The vision is to enable professionals to **discover, understand, and nurture their professional relationships** through intelligent, local-first management that learns from communication patterns while keeping all data on-device.

The primary interaction model is **discover and curate**, not create and manage. The system builds the relationship graph from existing data sources (Gmail, CSV imports, LinkedIn, Mac Contacts) through AI-powered entity extraction. The user's role is to curate what the system discovered, explore what the graph reveals, and act on relationship insights — inverting the traditional CRM paradigm of manual data entry.

**Data sovereignty is the core experience**, not a constraint. PersonalFlow's users chose this app _because_ of privacy. All AI inference (entity extraction, embeddings, deduplication) runs locally via Transformers.js. The UX should make local-first feel like a superpower — showing users their data never left the device, making processing transparency tangible, and embedding sovereignty into every interaction.

The application is built on Electron 38 + React 19 + TypeScript 5.9 with a mature architecture (v1.0.5): 7 facade services, ~38 specialized services, 361 TSX components, 89 hooks, and 765+ tests. The UX must harmonize with this established foundation while addressing 74 functional requirements across MVP, Growth, Vision, and Cross-Cutting tiers.

### Target Users

Five personas span a spectrum of privacy sensitivity, technical comfort, and network scale:

**Primary Personas:**

- **The Networker** (500-2,000 contacts) — Tech-savvy professionals who value relationship visibility, network mapping, and follow-up consistency. Want the graph as primary interface, AI to "just work" with reviewable audit, and power-user efficiency. High adoption potential but demand speed and minimal friction.
- **The Privacy-Conscious Connector** (200-800 contacts) — Legal, healthcare, and finance professionals for whom privacy is the primary tool selection criterion. Require transparent data handling, auditable consent dialogs (consent as compliance evidence, not friction), audit trails for all AI processing, and verifiable data export/portability.
- **The Relationship Manager** (300-1,000 contacts) — Account managers and customer success professionals who prefer intuitive, simple interfaces. Focus on career tracking across companies (temporal relationship visualization), employment history timelines, company change alerts, and relationship context. CSV import from existing CRMs is their primary onboarding path.

**Secondary Personas:**

- **The Solo Professional** (100-500 contacts) — Independent consultants and coaches needing simple, affordable relationship management. Small networks must feel valuable, not empty. The app at 10 contacts needs to be as compelling as at 10,000.
- **The Enterprise Professional** (1,000+ contacts) — Sales leaders using PersonalFlow as a personal supplement to corporate CRM, with privacy from corporate monitoring. Search is their primary navigation paradigm (Cmd+K). Operate in a dual-CRM world requiring clear mental models for what lives where.

**Design implications:** The persona range demands progressive complexity — simple by default for Relationship Managers, powerful on demand for Networkers, transparent at every layer for Privacy-Conscious Connectors, welcoming for Solo Professionals with small networks, and search-first for Enterprise Professionals.

### Key Design Challenges

1. **Multi-Paradigm Navigation** — The Networker wants the graph as primary interface; the Relationship Manager wants timelines; the Enterprise Professional wants search; the Solo Professional needs simple lists that don't feel empty. The UX must support multiple primary paradigms (graph, list, timeline, search) with fluid transitions between them — none feeling secondary.

2. **Relationship Intelligence, Not Contact Management** — PersonalFlow's Knowledge Graph makes relationships the atomic unit, not contacts. The UX vision must be framed around relationship discovery and nurture: "who changed companies this quarter," "which relationships am I neglecting," "what's the introduction path to this person" — not "create contact," "edit contact," "search contacts."

3. **Review-and-Refine vs. Create-and-Manage** — The system discovers relationships from email, imports, and AI extraction. The primary user interaction model should center on curating what the system found — confirming suggestions, resolving duplicates, refining extracted data — not manually entering records. This inverts the traditional CRM paradigm.

4. **Adaptive Consent Depth** — The Privacy-Conscious Connector wants consent dialogs as auditable compliance evidence; the Networker wants AI to auto-approve and stay out of the way. The UX needs persona-adaptive consent: streamlined for trust-oriented users, detailed and auditable for compliance-oriented users. Same engine, different consent surfaces.

5. **Insight Surfacing Without Asking** — The most valuable UX moments are ambient discoveries: "I haven't talked to Sarah in 3 months," "three contacts just moved to the same company," "I have a connection path to that organization." How does PersonalFlow proactively surface relationship patterns, neglected connections, and career movements without requiring the user to search or explore?

6. **Scale-Adaptive Interface (Up and Down)** — Target capacity is 50,000+ entities and 500,000+ relations, but the app must also feel valuable at 10 contacts. UI patterns must work across the full range: empty states and small networks need to feel compelling (not barren), while large networks need virtual scrolling, lazy loading, progressive rendering, and search as primary navigation.

7. **Temporal Relationship Visualization** — Career changes, company movements, and relationship evolution over time require timeline UX patterns beyond static graph views. Employment history (temporal `works_at` relations with `is_current/start_date/end_date`) is a core KG data model feature that needs dedicated UX treatment — timelines, career progression views, and company change alerts.

8. **AI Transparency Spectrum** — Local AI powers deduplication, entity extraction, embeddings, and enrichment. The Networker wants AI to work silently with a reviewable log; the Privacy-Conscious Connector wants to approve each action. Following "AI assists, human decides," the UX needs an AI activity stream that scales from "auto-approve with audit trail" to "approve each action individually."

9. **Accessibility Retrofit** — WCAG 2.1 AA compliance across 361+ existing components requires systematic focus management, aria attributes, keyboard navigation, screen reader support, color contrast, and reduced motion across an established Radix/shadcn component library.

10. **Desktop-First Interaction Model** — Leveraging Electron's native capabilities (keyboard shortcuts, system tray, native menus, file system access) while maintaining consistency with web-standard UI patterns and preparing for future cross-platform expansion.

### Design Opportunities

1. **Relationship Intelligence as Differentiator** — The Knowledge Graph enables insights no flat-list CRM can deliver. The graph visualization is one expression, but equally powerful surfaces include: relationship health dashboards, career movement feeds, introduction path suggestions, neglected-relationship alerts, and contextual summaries. The differentiator is the intelligence the graph enables, not the diagram itself.

2. **Data Sovereignty as Core Experience** — Rather than "celebrating" privacy as marketing, embed data sovereignty into the interaction design. Local AI processing indicators, "your data never left this device" confirmations after operations, sovereignty dashboards showing what's stored and processed, and auditable AI activity logs make privacy tangible and empowering — turning a technical architecture choice into a trust-building UX feature.

3. **Dual Onboarding Paths** — Gmail discovery flow provides immediate value for Networkers and Solo Professionals through smart contact suggestions from email mining. CSV import from existing CRMs provides an equally valid onboarding journey for Relationship Managers and Enterprise Professionals migrating from Salesforce, HubSpot, or spreadsheets. Both paths demonstrate the Knowledge Graph's power.

4. **Adaptive AI Consent** — Surface AI actions as a reviewable activity stream (audit log for the Privacy-Conscious Connector) while allowing the Networker to set "auto-approve" preferences per action type. Same AI engine, persona-appropriate consent UX. This turns AI transparency from a compliance burden into a personalization feature.

5. **Ambient Relationship Awareness** — Move beyond task-oriented CRM sessions toward ambient awareness: smart feeds of relationship changes, proactive alerts for neglected connections, career movement notifications, and contextual relationship summaries surfaced at the right moment. The most valuable CRM interactions are the ones the user didn't initiate.

6. **Multi-Surface Graph Intelligence** — The same Knowledge Graph data expressed through multiple UX paradigms — interactive network visualization for the Networker, timeline views for the Relationship Manager, Cmd+K search for the Enterprise Professional, simple card lists for the Solo Professional — with fluid transitions between views. One graph, many lenses.

## Core User Experience

### Defining Experience

**Core Action: Retrieve and understand contact information instantly.**

The defining experience of PersonalFlow is the moment a user thinks of someone and, within seconds, has their full relationship context — who they are, where they work (and worked before), how they're connected to other contacts, when you last interacted, and what matters about the relationship. This is the interaction that must be flawless.

The core loop is:

1. **Recall** — User thinks of a person (or receives a prompt: email, calendar invite, meeting prep)
2. **Retrieve** — Find the contact instantly via search (Cmd+K), recent list, or graph navigation
3. **Understand** — See the full relationship picture at a glance: current role, company, contact methods, connection paths, interaction history, and relationship health
4. **Act** — Update information inline, add a note, send an email, or navigate to connected contacts
5. **Discover** — Notice something new the system surfaced: a career change, a mutual connection, a neglected relationship

Steps 1-4 are the daily core loop. Step 5 is the ambient intelligence layer that transforms PersonalFlow from a contact database into a relationship intelligence platform. The "discover" moment — connecting two or more contacts together, revealing a relationship path the user didn't know existed — is the critical success moment that proves the Knowledge Graph's value.

**Primary interaction model:** Retrieve and curate, not create and manage. The system builds the graph from Gmail, calendar, CSV imports, and LinkedIn. The user curates, corrects, and explores. Manual contact creation exists but is the exception, not the rule.

### Platform Strategy

**Native macOS desktop application** (Electron) with future cross-platform expansion.

**Design Language:**

- **Purposeful on macOS** — Follows macOS interaction conventions where they serve the user: sidebar navigation, inspector panels, system-native keyboard shortcuts. PersonalFlow does not compete with Apple Contacts on native feel or launch speed. Electron introduces unavoidable gaps (font rendering, scrolling momentum, 2-3 second cold start vs. instant). The platform strategy compensates with superior functionality: Cmd+K global search, menu bar widget for zero-launch lookups, and relationship intelligence that no native contact app offers. The goal is "worth opening instead of Contacts.app," not "indistinguishable from Contacts.app."
- **Menu bar presence** — A lightweight menu bar widget provides a quick interaction surface: search for a contact, see recent interactions, get notified of relationship updates — without opening the full app. The menu bar is the "glance" layer; the main window is the "deep dive" layer. This compensates for Electron's slower cold start and positions the menu bar as the "instant recall" surface.
- **Open when needed** — PersonalFlow is not an always-on dashboard. Users open it with intent (meeting prep, contact lookup, relationship review) and close it when done. Launch speed and time-to-information are critical.
- **Keyboard-first** — Cmd+K global search as the primary entry point. Keyboard shortcuts for all frequent actions. Power users should never need the mouse for core workflows.
- **Offline-first** — All functionality works without network. Gmail sync, LinkedIn enrichment, and calendar integration run when connectivity is available and queue when it's not. Users should never encounter a "no connection" error for core operations.

**Platform capabilities to leverage:**

- System notifications for relationship alerts (career changes, neglected contacts)
- Menu bar widget for quick lookups without full app launch
- Native file system access for CSV import/export and data backup
- OS keychain for credential storage (OAuth tokens, encryption keys)
- Spotlight integration (future) for system-wide contact search

### Effortless Interactions

**1. Contact retrieval must be instant and obvious.**
Finding a contact should take under 2 seconds from app launch to full context display. Cmd+K search with fuzzy matching, recent contacts list, and company-based browsing are parallel paths to the same destination. Search results display rich context — company, role, last interaction date, and avatar — so users can identify the right contact without opening each result. Search works across names, companies, email addresses, and notes. Company-name search returns all contacts at that company.

**2. Inline editing everywhere, with safety.**
Contact information should be editable in-place — click a phone number to edit it, click a job title to update it. No "edit mode" toggle, no separate edit screen. Changes persist immediately with undo support (Cmd+Z). Inline editing has clear visual affordances (hover highlight, cursor change) and immediate save confirmation (subtle checkmark or "saved" indicator). Entity-linked fields (company, job title) offer smart behavior: typing into a company field searches existing companies first, creating a new entity only with explicit confirmation. This prevents accidental entity creation from typos or reformatting. Undo is always available via Cmd+Z with a visible toast notification.

**3. Suggestions Inbox, not auto-import.**
Contact suggestions from Gmail, calendar, and LinkedIn appear in a dedicated **Suggestions Inbox** — a staging area separate from the main contact list. Nothing enters the graph without explicit user action. Users can approve individually, approve in batches, or dismiss. Privacy-oriented users can set suggestions to "manual review only" mode. All suggestion actions are audit-logged with timestamps. The curation step must feel empowering, not burdensome — batch-approve controls, smart sorting (highest confidence first), and one-click accept/dismiss make curation feel lightweight even at volume. Frame as a feature: "You decide what enters your graph."

**4. Relationship connections surface naturally.**
When viewing a contact, related contacts appear contextually — colleagues at the same company, mutual connections, people met at the same event, contacts who share a professional domain. The Knowledge Graph powers this, but the UX presents it as natural context, not as "graph query results."

**5. Bulk operations feel lightweight.**
CSV import, duplicate merge, and batch updates should feel like simple drag-and-drop or one-click operations, not database administration. Progress is visible, errors are recoverable, and the user maintains control without managing complexity.

### Critical Success Moments

**1. The Connection Revelation (Primary)**
The moment PersonalFlow connects two or more contacts the user didn't realize were related — "You know 3 people at this company" or "Sarah and James both worked at Acme in 2022" — is the defining success moment. This depends on robust company name normalization and entity resolution ("Google," "Google Inc," "Google LLC" must resolve to the same company entity). This moment must be visually clear, contextually relevant, and emotionally satisfying.

**2. The Instant Recall**
A user gets a calendar notification for a meeting in 10 minutes. They open PersonalFlow, type the person's name, and within 2 seconds see: who they are, their company, last interaction, relationship context, and key notes. The user walks into the meeting prepared. This is the daily value proposition.

**3. The Menu Bar Lookup**
A user gets a calendar notification, clicks the PersonalFlow menu bar icon, types a name, and sees the contact's context in 2 seconds without opening the full app. This positions the menu bar as the "instant recall" surface that compensates for Electron's cold start and delivers intelligence that Apple Contacts cannot match.

**4. The Effortless Update**
A user notices a contact changed companies (from a LinkedIn update, Gmail signature, or system suggestion). They click the company field, type the new company, and the system automatically creates the employment history record, links to the company entity, and updates the graph. What would be 5 minutes of manual data entry in a traditional CRM takes 3 seconds.

**5. The First Import Payoff**
During onboarding — whether through Gmail sync or CSV import — the user sees their contacts organized, deduplicated, and connected with company relationships automatically extracted. The moment they see "247 contacts imported, 12 duplicates merged, 43 companies identified" is when they trust the system.

**6. The Relationship Reminder**
For users with smaller networks, the first "you haven't talked to Marie in 47 days" notification is the value realization moment. At small scale, temporal awareness beats structural awareness. The system adapts its intelligence surface: timeline-based insights for small networks, graph-based connections for large ones.

**7. The Privacy Confidence**
The first time a user checks where their data is stored and sees everything is local — no cloud sync, no external API calls for core features, AI running on their device — they feel a sense of control that no cloud CRM offers. This moment must be discoverable, not hidden in settings.

### Experience Principles

**1. Information at a Glance, Depth on Demand**
Every screen should answer the user's immediate question without interaction. Detailed information is one click away, never zero clicks (which creates overwhelm) or three clicks (which creates frustration). Contact cards show the essentials; expanding reveals the full picture.

**2. The System Works, You Curate**
PersonalFlow does the heavy lifting — extracting contacts from email, detecting duplicates, identifying company relationships, tracking career changes. The user's role is to confirm, correct, and explore. Every manual action the user must perform is a failure of the system to automate it.

**3. Purposeful, Not Mimicking**
PersonalFlow feels purposeful on macOS — following platform conventions where they serve the user (keyboard shortcuts, menu bar, system notifications) while delivering capabilities no native app can match (relationship intelligence, graph visualization, AI-powered suggestions). The technology is invisible; the value is unmistakable.

**4. Connections Are the Value**
Every feature decision prioritizes relationship intelligence over contact management. A feature that helps users understand how contacts relate to each other is more valuable than a feature that adds another field to a contact card. The graph is the product.

**5. Privacy Is Power**
Data sovereignty isn't a limitation — it's a capability. The UX celebrates local-first processing as a feature: "analyzed on your device," "your data never left this Mac," "AI ran locally." Privacy indicators are confidence builders, not compliance checkboxes.

**6. Responsive to Intent**
The app adapts to what the user is doing. Meeting prep mode surfaces relevant contacts and context. Relationship review mode highlights neglected connections. Import mode focuses on data quality and deduplication. The same data, presented differently based on user intent.

## Desired Emotional Response

### Primary Emotional Goals

**1. Empowered and In Control (Foundation)**
The dominant emotional state across all interactions. Users should feel they own their data, understand their network, and make informed decisions. This isn't passive confidence — it's active agency. The user is the authority on their relationships; PersonalFlow is the instrument that amplifies their awareness.

This emotion manifests as:

- "I know exactly where my data is and what's happening with it"
- "I decide what enters my graph, what gets merged, what gets deleted"
- "I understand my professional network better than anyone"
- "This tool works for me, not the other way around"

**2. Impressed and Surprised (Spark)**
The emotional catalyst that drives word-of-mouth and long-term engagement. Users should regularly experience moments of genuine surprise — insights they didn't expect, connections they didn't see, patterns they didn't know existed. These "aha moments" are what make PersonalFlow worth talking about.

This emotion manifests as:

- "I had no idea Sarah and James both worked at Acme"
- "Wait, I actually have 4 connections at that company?"
- "The system figured out they changed jobs before I noticed"
- "I never would have seen that introduction path on my own"

**The interplay:** Empowerment without surprise becomes boring (just a database). Surprise without empowerment becomes unsettling ("how does it know that?"). The two emotions must always coexist — every surprising insight is delivered through the lens of user control and transparency.

### Emotional Journey Mapping

| Stage                        | Target Emotion        | Anti-Emotion to Avoid    | Design Implication                                                                                        |
| ---------------------------- | --------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------- |
| **First launch**             | Curious, welcomed     | Overwhelmed, intimidated | Clean onboarding, no feature overload, clear first action (connect Gmail or import CSV)                   |
| **Onboarding import**        | Impressed, reassured  | Anxious, uncertain       | Show progress ("247 imported, 12 dupes found"), privacy confirmation ("processed locally"), clear results |
| **First contact retrieval**  | Efficient, satisfied  | Frustrated, lost         | Instant search results with rich context, obvious navigation paths                                        |
| **Connection revelation**    | Surprised, delighted  | Skeptical, confused      | Clear visual connection display, explainable ("via shared company"), not magical black box                |
| **Inline editing**           | Fluid, effortless     | Confused, hesitant       | Clear affordances, immediate feedback, safe undo — editing should feel like thought                       |
| **Suggestions inbox**        | In control, empowered | Overwhelmed, invaded     | Clear staging separate from contacts, batch controls, "you decide" framing                                |
| **AI processing**            | Trusting, confident   | Suspicious, violated     | Local processing indicators, transparent explanations, reviewable audit trail                             |
| **Error / failure**          | Supported, calm       | Panicked, abandoned      | Clear error messages with recovery actions, never data loss anxiety, graceful degradation                 |
| **Return visit**             | Anticipated, valued   | Dutiful, obligated       | New insights surfaced since last visit, relationship reminders, "welcome back" intelligence               |
| **Deep exploration (graph)** | Fascinated, powerful  | Lost, overwhelmed        | Progressive complexity, clear navigation breadcrumbs, always one click from simplicity                    |

### Micro-Emotions

**Confidence over Confusion**
The most critical micro-emotion. At every decision point — "should I merge these duplicates?", "is this the right company?", "will this edit break something?" — the user must feel confident, not confused. Design must provide enough context for informed decisions without requiring expertise.

- Merge confirmation shows exactly what will change and what's reversible
- Company field edits show existing matches before creating new entities
- Destructive actions have clear warnings with undo paths
- System state is always visible: "saved," "syncing," "processing"

**Trust over Skepticism**
Privacy-first users arrive skeptical. Every interaction must build trust incrementally:

- First launch: "All data stays on this device" — prominent, not buried
- First AI action: "Analyzed locally using on-device AI" — visible indicator
- First suggestion: Staged in inbox, not auto-added — user sees the system respects boundaries
- Over time: Audit trail accessible, sovereignty dashboard available, export always works

The trust trajectory: Skeptical → Cautious → Trusting → Advocate. Design for the full arc.

**Accomplishment over Frustration**
After any task — importing contacts, merging duplicates, updating a company — the user should feel they accomplished something meaningful, not that they performed data entry:

- Import complete: "Your network is now organized" (not "247 rows inserted")
- Merge complete: "3 duplicate contacts unified" (not "records merged successfully")
- Update complete: "Career history updated" (not "entity modified")

Language frames database operations as relationship management achievements.

**Delight over Mere Satisfaction**
Satisfaction says "it works." Delight says "I love this." The difference is unexpected value:

- Search returns not just the contact but "you last talked 12 days ago"
- Viewing a contact shows "3 mutual connections" without asking
- Opening the app surfaces "Sarah changed companies last week" before you search
- The graph reveals a cluster of contacts you didn't know were connected

Delight comes from the system knowing something useful that you didn't ask for.

### Design Implications

**Empowered and In Control → Design Choices:**

| Feeling             | UX Pattern                | Implementation                                                                   |
| ------------------- | ------------------------- | -------------------------------------------------------------------------------- |
| "My data, my rules" | Sovereignty indicators    | Subtle "local" badge on AI-processed content, "on this Mac" in settings          |
| "I decide"          | Staging before commitment | Suggestions inbox, merge preview, import review — nothing auto-committed         |
| "I understand"      | Transparent operations    | Progress indicators with detail ("analyzing 247 emails..."), not spinners        |
| "I can undo"        | Universal reversibility   | Cmd+Z everywhere, undo toast with "undo" action, merge reversal, import rollback |
| "I can leave"       | Data portability          | Export always available, standard formats, "your data, your choice" framing      |

**Impressed and Surprised → Design Choices:**

| Feeling               | UX Pattern                       | Implementation                                                                  |
| --------------------- | -------------------------------- | ------------------------------------------------------------------------------- |
| "I didn't know that"  | Connection surfacing             | Relationship badges on contact cards, "X mutual connections" prominent          |
| "It figured that out" | Proactive intelligence           | Career change alerts, neglected relationship nudges, introduction paths         |
| "That was fast"       | Instant performance              | Sub-200ms search, instant inline edits, smooth graph rendering                  |
| "That's beautiful"    | Information density with clarity | Dense but readable contact cards, elegant graph visualization, clean typography |
| "It remembers"        | Contextual awareness             | Recent contacts, last interaction dates, "you were looking at..." on return     |

**Emotions to Actively Prevent:**

| Anti-Emotion | Trigger                              | Prevention                                                                          |
| ------------ | ------------------------------------ | ----------------------------------------------------------------------------------- |
| Anxiety      | "Did I lose data?"                   | Auto-save, visible save state, backup indicators, undo everywhere                   |
| Invasion     | "It added contacts I didn't approve" | Suggestions inbox, explicit approval, clear opt-in for each data source             |
| Overwhelm    | "Too many features/options"          | Progressive disclosure, sensible defaults, complexity on demand                     |
| Distrust     | "What is the AI doing?"              | Processing indicators, audit trail, "analyzed locally" confirmations                |
| Abandonment  | "Something broke and I'm stuck"      | Clear error recovery, contextual help, never a dead end                             |
| Guilt        | "I should use this more"             | No guilt-inducing metrics, gentle reminders framed as opportunities not obligations |

### Emotional Design Principles

**1. Every Surprise Is Explainable**
When the system reveals a surprising connection or insight, it must immediately show _why_ — "via shared company," "both attended Web Summit 2025," "email thread from March." Unexplained intelligence feels creepy. Explained intelligence feels empowering.

**2. Control Is Always Visible**
The user should never wonder "can I undo this?" or "where is my data?" Control surfaces — undo, export, audit trail, privacy settings — should be discoverable within one interaction from any screen. Control that's hidden isn't control.

**3. Silence Is Respect**
The system should surface insights when valuable, but never nag, guilt-trip, or create anxiety. "You haven't contacted Marie in 47 days" is an insight. "You're falling behind on 12 relationships!" is guilt. Frame intelligence as opportunity, never obligation.

**4. Progress Feels Like Achievement**
Every interaction should leave the user feeling they accomplished something meaningful for their professional relationships — not that they performed database maintenance. Language, animation, and feedback should celebrate relationship management, not record management.

**5. Trust Compounds**
Each positive interaction deposits into an emotional trust account. Privacy indicators, successful undos, accurate suggestions, and transparent AI processing compound over time. One privacy violation or data loss withdraws the entire balance. Design for trust accumulation, protect against trust bankruptcy.

## UX Pattern Analysis & Inspiration

### Inspiring Products Analysis

Three products exemplify the UX qualities PersonalFlow should embody: **Day.ai** for zero-input relationship intelligence, **Attio** for fluid data interaction and visual polish, and **Granola** for seamless human-AI collaboration.

#### Day.ai — Zero-Input Relationship Intelligence

**What they solve:** CRM data entry. Day.ai eliminates manual input by building your relationship graph automatically from email, calendar, and meetings.

**UX excellence:**

- **Relationship timeline as primary view** — Instead of static contact cards, Day.ai shows a chronological stream of interactions. This matches how humans remember relationships: "when did I last talk to them?"
- **Meeting prep automation** — Before meetings, relevant attendee context surfaces automatically. No searching required.
- **Calm despite intelligence** — Powerful AI presented through a minimal, uncluttered interface. Intelligence appears contextually, not as dashboard overload.
- **Zero-input philosophy** — You don't "use" Day.ai in the traditional sense. It just knows.

**Key insight for PersonalFlow:** The feeling of "the system already knows" creates delight and trust. Every manual action we require is friction Day.ai has eliminated. Our local-first architecture can't match their real-time cloud sync, but we CAN deliver the same zero-input intelligence through local AI processing of Gmail, calendar, and imports.

#### Attio — Fluid Data Interaction

**What they solve:** CRM flexibility without Salesforce complexity. Beautiful, modern interface for relationship data.

**UX excellence:**

- **Information density with clarity** — Dense data tables that remain readable. Every pixel serves a purpose.
- **Inline editing everywhere** — Click any field to edit. No edit mode. Changes persist immediately.
- **Cmd+K command palette** — Keyboard-first navigation. Power users never touch the mouse for core workflows.
- **Smooth micro-animations** — Transitions between views, expanding records, filtering — everything feels connected and alive. Not flashy, just polished.
- **Visual relationship indicators** — Clean badges and connectors show how entities relate without cluttering the view.

**Key insight for PersonalFlow:** Attio proves that dense information and delightful interaction can coexist. Their inline editing sets the bar: if Attio users can click-to-edit any field, PersonalFlow users should expect the same. Their keyboard-first approach validates our Cmd+K strategy.

#### Granola — Seamless Human-AI Collaboration

**What they solve:** Meeting notes that are complete without losing the human touch. AI transcription blended with your own notes.

**UX excellence:**

- **Augmentation, not replacement** — Granola enhances your notes with AI context; it doesn't generate notes for you. You stay the author; AI fills gaps.
- **Invisible background processing** — Recording and transcription happen silently. You don't "operate" Granola during meetings — you just take notes.
- **Blended information display** — Your notes and AI additions feel unified, not like separate sources stitched together. One coherent document.
- **Post-interaction intelligence** — After meetings, action items and key decisions surface. Value compounds after the interaction ends.
- **Minimal chrome during action** — The interface stays out of the way when you're working. Features reveal when needed, hide when not.

**Key insight for PersonalFlow:** Granola's collaboration model is exactly right for relationship intelligence. The user's knowledge + system discovery = complete picture. Neither alone is sufficient. This validates our "discover and curate" interaction model: the system finds, the user confirms, the result is unified.

### Transferable UX Patterns

#### Navigation Patterns

| Pattern                    | Source  | PersonalFlow Application                                                                                                                           |
| -------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Cmd+K command palette**  | Attio   | Primary entry point for all navigation. Search contacts, companies, run commands, access features — all from one keyboard shortcut.                |
| **Timeline as navigation** | Day.ai  | Relationship timeline view as a first-class navigation paradigm alongside graph, list, and search. "When did I last..." queries answered visually. |
| **Contextual reveal**      | Granola | Features appear when relevant, hide when not. Hover reveals edit affordances. Click reveals detail panels. No permanent UI clutter.                |

#### Interaction Patterns

| Pattern                         | Source          | PersonalFlow Application                                                                                                                |
| ------------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **Click-to-edit everywhere**    | Attio           | Any field on a contact card is editable with a single click. No edit mode toggle. Changes persist immediately with undo.                |
| **Invisible background sync**   | Day.ai, Granola | Gmail sync, contact extraction, embedding generation happen without user action. No "sync now" buttons. The system just knows.          |
| **Blended information display** | Granola         | User-entered data and system-discovered data appear unified. No "your notes" vs "AI data" separation. One coherent contact view.        |
| **Post-interaction surfacing**  | Day.ai, Granola | After email threads or calendar events, insights surface: new contacts, role changes, action items. Value compounds after interactions. |

#### Visual Patterns

| Pattern                              | Source        | PersonalFlow Application                                                                                                    |
| ------------------------------------ | ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Information density with clarity** | Attio         | Dense contact cards that remain readable. Company, role, last interaction, connection count — visible without expanding.    |
| **Smooth micro-animations**          | Attio         | Transitions, expansions, and state changes are animated subtly. Not flashy — just polished. Makes the interface feel alive. |
| **Relationship indicators**          | Attio, Day.ai | Visual badges showing connection count, relationship strength, shared companies. Glanceable without clicking.               |
| **Minimal chrome during focus**      | Granola       | When searching, editing, or reviewing, the interface recedes. Toolbars minimize. Focus stays on content.                    |

#### Intelligence Patterns

| Pattern                           | Source  | PersonalFlow Application                                                                                                              |
| --------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Zero-input intelligence**       | Day.ai  | The system builds relationship context without user input. Contact discovery, company linking, interaction tracking — all automatic.  |
| **Augmentation over replacement** | Granola | AI enhances user knowledge, doesn't replace it. Suggestions, not auto-actions. User-entered data has primacy; system data fills gaps. |
| **Meeting-aware context**         | Day.ai  | Calendar integration triggers proactive intelligence. Before meetings, relevant contacts and context surface automatically.           |
| **Explained intelligence**        | Granola | When AI contributes, its source is visible. "From email signature," "via shared company." Intelligence is traceable, not magical.     |

### Anti-Patterns to Avoid

| Anti-Pattern                | Why It Fails                                                                                                   | PersonalFlow Approach                                                                                                                        |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dashboard overload**      | Displaying all intelligence at once creates cognitive overload. Users don't know where to look.                | Progressive disclosure. Surface key insights; depth on demand. One clear primary action per view.                                            |
| **Sync status anxiety**     | "Syncing..." indicators that persist, or ambiguous sync states, create user anxiety about data freshness.      | Clear, momentary sync indicators that disappear. "Last synced 5 min ago" in settings, not prominent UI. Default assumption: data is current. |
| **AI black boxes**          | Unexplained intelligence feels creepy. "We think you know this person" without saying why triggers distrust.   | Every AI insight has a visible source. "via shared company," "from email thread March 2025." Explainable intelligence only.                  |
| **Forced data entry**       | Required fields, mandatory categories, structured input forms. If the system can infer, don't ask.             | Optional everything. System infers company, role, email. User corrects if wrong. Never block progress for missing fields.                    |
| **Edit mode toggles**       | "View mode" vs "Edit mode" creates friction. Users must switch contexts to make changes.                       | Always editable. Click any field to change it. No mode switching. Undo handles mistakes.                                                     |
| **Feature discovery hunts** | Hiding capabilities in menus, requiring users to explore to find basic functions.                              | Core actions visible. Cmd+K reveals everything. Consistent patterns (click to edit, hover for options) that users learn once.                |
| **Notification guilt**      | "You have 47 neglected contacts!" Guilt-inducing metrics that make users feel bad about not using the product. | Opportunity framing. "3 contacts changed companies this week" (insight). Never "You're falling behind on relationships" (guilt).             |

### Design Inspiration Strategy

#### What to Adopt Directly

1. **Cmd+K command palette** (from Attio) — This is the proven pattern for keyboard-first power users. Implement with fuzzy search across contacts, companies, and commands.

2. **Click-to-edit everywhere** (from Attio) — No edit mode. Every field is directly editable. Immediate persistence with undo support.

3. **Invisible background sync** (from Day.ai, Granola) — Gmail sync, contact extraction, and intelligence generation happen automatically. No "sync" buttons or manual triggers.

4. **Blended information display** (from Granola) — User-entered and system-discovered data presented as one unified view. No "AI section" vs "your data" separation.

#### What to Adapt for PersonalFlow

1. **Timeline view** (from Day.ai) — Adapt for local-first architecture. Day.ai has real-time cloud data; PersonalFlow builds timeline from Gmail import and calendar events. Same UX concept, different data source.

2. **Meeting prep automation** (from Day.ai) — Adapt to menu bar widget. Day.ai shows prep in-app; PersonalFlow surfaces it via menu bar notification before calendar events. Lower friction entry point.

3. **Post-interaction intelligence** (from Granola) — Adapt trigger. Granola triggers after meetings end; PersonalFlow triggers after Gmail sync detects new threads or calendar events complete. Same "value after interaction" pattern, different event sources.

4. **Information density** (from Attio) — Adapt for relationship focus. Attio optimizes for deal/pipeline data density; PersonalFlow optimizes for relationship context density (connections, timeline, company history).

#### What to Deliberately Avoid

1. **Cloud-first assumptions** — All three inspirations are cloud-based. PersonalFlow must deliver equivalent UX quality without cloud infrastructure. This means local AI must match cloud AI in perceived intelligence.

2. **Team collaboration features** — Attio and Day.ai have sharing, permissions, team views. PersonalFlow is personal. Don't add collaboration complexity that dilutes the individual-focused experience.

3. **Subscription pressure UI** — Some competitors surface upgrade prompts or feature limitations prominently. PersonalFlow should feel complete at every tier. Upsell through demonstrated value, not artificial constraints.

4. **Real-time sync expectations** — Cloud CRMs update instantly across devices. PersonalFlow users should understand local-first means single-device (with export/backup). Don't create false expectations of sync.

## Design System Foundation

### Design System Choice

**Foundation: shadcn/ui + Radix UI + Tailwind CSS v4** (existing, validated)

PersonalFlow's existing design system foundation is correct for the project's needs. shadcn/ui provides accessible, unstyled primitives built on Radix UI, fully customizable via Tailwind CSS. This "themeable system" approach offers:

- **Accessibility by default** — Radix primitives handle ARIA attributes, keyboard navigation, and focus management. Critical for WCAG 2.1 AA compliance across 361+ components.
- **Full customization** — Unlike opinionated systems (Material, Ant), shadcn components are copied into the codebase and owned by the project. No library updates break customizations.
- **Tailwind integration** — Utility-first styling with design tokens. Consistent spacing, typography, and colors enforced by configuration.
- **Component variants** — class-variance-authority (cva) provides type-safe variant APIs for component states.

**No migration needed.** The existing foundation supports all UX goals. Evolution, not replacement.

### Rationale for Selection

| Requirement                          | shadcn/ui + Tailwind Fit                                                                                                                 |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Native macOS feel                    | Neutral starting point. Components don't impose Material or iOS aesthetics. Can be styled toward macOS conventions.                      |
| Information density (Attio-inspired) | Full control over spacing, typography, padding. No opinionated component sizes to fight.                                                 |
| Inline editing                       | Radix primitives for inputs, popovers, dialogs. Build click-to-edit patterns on solid foundation.                                        |
| Accessibility (WCAG 2.1 AA)          | Radix handles complex accessibility patterns (focus traps, screen reader announcements). Foundation is compliant; components need audit. |
| Keyboard-first (Cmd+K)               | Radix Command primitive (cmdk) is the standard for command palettes. Already available in shadcn.                                        |
| Dark mode                            | Tailwind v4 dark mode with CSS variables. System preference detection built-in.                                                          |

**Why not alternatives:**

- **Material UI (MUI)** — Too opinionated. Material Design aesthetics don't match macOS-native goal. Fighting the system's opinions wastes effort.
- **Ant Design** — Enterprise-focused, heavy bundle, limited customization. Chinese design language doesn't match target aesthetic.
- **Chakra UI** — Good alternative, but shadcn/ui is already established with 361 components. Migration cost exceeds benefit.
- **Custom from scratch** — Unnecessary. shadcn/ui provides the primitives; customization achieves uniqueness without reinventing accessibility.

### Implementation Approach

#### Current Stack (Retain)

| Layer         | Technology                     | Purpose                                   |
| ------------- | ------------------------------ | ----------------------------------------- |
| Primitives    | Radix UI                       | Accessible, unstyled component behaviors  |
| Components    | shadcn/ui                      | Pre-built components copied into codebase |
| Styling       | Tailwind CSS v4                | Utility-first CSS with design tokens      |
| Variants      | class-variance-authority (cva) | Type-safe component variant APIs          |
| Class merging | tailwind-merge + clsx          | Conditional class composition             |
| Icons         | Lucide React                   | Consistent iconography, lazy-loaded       |

#### Additions Required

| Addition                | Purpose                                                                  | Integration                                                                                        |
| ----------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| **Framer Motion**       | Smooth micro-animations (Attio-inspired), transitions, layout animations | Add to design system as wrapper components. Constrained usage pattern (see ADR-UX-001).            |
| **cmdk (Command Menu)** | Cmd+K command palette                                                    | May already be available via shadcn. If not, add Radix Command primitive. Core navigation pattern. |

#### Current Component State Assessment

The existing 361 TSX components represent a mix of:

- **shadcn/ui components** — Copied and customized primitives (buttons, inputs, dialogs, etc.)
- **Custom components** — Application-specific components built on Radix primitives
- **Legacy components** — Older components that may not follow current patterns

**Assessment needed before animation integration:**

- Inventory which components use CSS animations vs. no animation
- Identify components that need density optimization for Attio-level information display
- Flag components that don't meet WCAG 2.1 AA (for retrofit prioritization)
- Document components that will receive animated wrappers

This assessment should be completed before beginning Framer Motion integration.

### Animation Strategy

#### Animation Library Decision (ADR-UX-001)

**Decision:** Framer Motion with constrained usage

**Binding constraints:**

1. **Wrapper components only** — All Framer usage encapsulated in design system components (`AnimatedCard`, `AnimatedListItem`, `AnimatedModal`, etc.). Direct `motion.div` in feature code is forbidden.
2. **Declarative only** — No `useAnimation`, no imperative animation control. All animations defined via props.
3. **Design tokens for timing** — Duration and easing values from CSS variables, not hardcoded.
4. **Standard easings only** — No custom spring physics. Use Framer's `ease`, `easeOut`, `easeInOut` presets.
5. **Never delay user action** — Data persists before animation completes. Animation is feedback, not gating.
6. **Interruptible** — Exit animations skip to final state if user triggers new action.

**Wrapper components (design system):**

| Component             | Purpose                                                |
| --------------------- | ------------------------------------------------------ |
| `AnimatedCard`        | Contact cards, expandable panels with layout animation |
| `AnimatedListItem`    | List items with enter/exit animations                  |
| `AnimatedModal`       | Modal dialogs with enter/exit                          |
| `AnimatedCollapsible` | Expand/collapse sections                               |
| `AnimatedFeedback`    | Save confirmations, toasts, status indicators          |
| `AnimatedPage`        | View/route transitions                                 |

**Why Framer Motion:**

- Exit animations require JavaScript (CSS cannot animate unmounting elements)
- Layout animations (list reordering) extremely difficult without library
- Respects `prefers-reduced-motion` automatically
- Industry standard with strong TypeScript support
- Bundle size (~40KB gzipped) negligible for Electron desktop app

**Why constrained:**

- Prevents API sprawl across 361+ components
- Ensures consistent animation feel
- Enables future library swap if needed (only wrapper components change)

#### Animation Examples (PersonalFlow-Specific)

| Interaction                    | Animation                      | Duration | Easing                         |
| ------------------------------ | ------------------------------ | -------- | ------------------------------ |
| Contact list → Contact detail  | Slide right + fade content     | 200ms    | ease-out                       |
| Contact card expand/collapse   | Height + opacity               | 150ms    | ease-out                       |
| Inline edit save confirmation  | Checkmark scale-in             | 150ms    | ease-out with slight overshoot |
| Suggestions inbox item approve | Slide out + height collapse    | 200ms    | ease-in-out                    |
| Search results appear          | Fade in (no stagger)           | 100ms    | ease-out                       |
| Toast notification             | Slide up + fade                | 200ms    | ease-out                       |
| Modal open                     | Fade + slight scale (0.98 → 1) | 200ms    | ease-out                       |
| Modal close                    | Fade out                       | 150ms    | ease-in                        |

#### Where NOT to Animate

- **Inline text editing** — Instant, no animation delay
- **Search results** — Instant display, no stagger (speed over polish)
- **Error states** — Immediate visibility, not animated in
- **High-frequency updates** — Typing, scrolling, real-time data
- **Initial page render** — Content appears instantly on navigation

**Animation principles:**

- **Duration: 150-250ms** — Fast enough to feel instant, slow enough to be perceived
- **Easing: ease-out** — Quick start, gentle finish. Feels responsive.
- **Reduce motion: respect `prefers-reduced-motion`** — Disable animations for users who request it. Accessibility requirement.

### Customization Strategy

#### Theme Architecture

```
Design Tokens (CSS Variables)
    ↓
Tailwind Config (extends tokens)
    ↓
Component Styles (consume Tailwind)
    ↓
Runtime Theme (light/dark/system)
```

#### Color System

**Mode support:** Light mode, Dark mode, System preference matching

**Implementation:**

- CSS variables for all colors (Tailwind v4 pattern)
- `prefers-color-scheme` media query for system detection
- User override stored in settings (persisted to Knowledge Graph as Setting entity)
- Theme toggle in settings UI with three options: Light / Dark / System

**Color palette direction:**

- **Light mode:** Clean, professional. White/gray backgrounds, subtle borders, high contrast text.
- **Dark mode:** True dark (not gray). Reduce eye strain for extended use. Inverted hierarchy.
- **Accent color:** Subtle. Not a brand color that fights content. Blues/grays for trust and professionalism.
- **Semantic colors:** Success (green), warning (amber), error (red), info (blue). Consistent across modes.

#### Typography System

**Font stack:** System fonts for native feel.

```css
font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
```

**Type scale:** Tailwind defaults with adjustments for density:

- Tighter line-height for dense contact cards
- Smaller base size for data-heavy views
- Larger headings for clear hierarchy

**Monospace:** For IDs, technical data, code snippets.

```css
font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, monospace;
```

#### Spacing System

**Base unit:** 4px (Tailwind default)

**Density modes (deferred):**
Density preferences (Comfortable vs. Compact) are deferred to post-MVP iteration. Rationale:

- Requires systematic spacing token audit across all components
- User research needed to validate demand
- Current Tailwind defaults provide reasonable baseline

**Future implementation path:**

- CSS variable-based spacing that can be toggled
- User preference stored in Settings entity
- Applied via class on root element (`.density-compact`)

#### Border & Shadow System

**Borders:**

- Subtle borders for card separation (`border-border` token)
- Focus rings for accessibility (`ring-2 ring-ring ring-offset-2`)
- Consistent border-radius (Tailwind `rounded-md` as default)

**Shadows:**

- Minimal shadow usage — flat design preferred
- Subtle shadow for elevated elements (modals, dropdowns, command palette)
- Shadow tokens: `shadow-sm`, `shadow-md` only

#### Icon System

**Library:** Lucide React (already in use, lazy-loaded)

**Sizing conventions:**

- Inline with text: 16px (`w-4 h-4`)
- Standalone small: 20px (`w-5 h-5`)
- Standalone medium: 24px (`w-6 h-6`)
- Feature icons: 32px+ as needed

**Usage patterns:**

- Icons accompany text labels (accessibility)
- Icon-only buttons require `aria-label`
- Consistent stroke width (Lucide default: 2px)

**Relationship type icons (for graph visualization):**

- `works_at`: Building icon
- `knows`: Users icon
- `has_email`: Mail icon
- `has_phone`: Phone icon
- `attended`: Calendar icon

### Component Customization Priorities

**High priority (affect core experience):**

1. **Contact card** — Dense information display, inline editing, relationship indicators
2. **Command palette (Cmd+K)** — Search results with rich context, keyboard navigation
3. **Sidebar navigation** — Collapsible, native macOS feel
4. **Data tables** — Sortable, filterable, inline editing
5. **Form inputs** — Click-to-edit behavior, immediate persistence feedback

**Medium priority:** 6. **Modals/dialogs** — Contact creation, merge confirmation, import review 7. **Toasts/notifications** — Undo feedback, sync status, relationship alerts 8. **Dropdowns/menus** — Context menus, action menus 9. **Tooltips** — Relationship explanations, field help

**Lower priority (standard usage):** 10. **Buttons** — Already well-served by shadcn defaults 11. **Badges/tags** — Minor customization for relationship types 12. **Progress indicators** — Import progress, sync status

### Component Documentation Strategy

**Current state:** Verify if Storybook exists in the project.

**Recommendation:**

- If Storybook exists: Continue using for component documentation
- If not: Evaluate adding Storybook for design system governance

**Minimum documentation per component:**

- TypeScript interface (props documentation)
- Usage example in component file
- Accessibility notes (keyboard, screen reader behavior)

**For design system components specifically:**

- Visual variants documented
- Animation behavior noted
- Density behavior noted (when implemented)

### Design System Governance

**Component addition process:**

1. Check if shadcn/ui has the primitive
2. If yes: copy and customize
3. If no: build on Radix primitives with same patterns
4. Wrap with animation component if needed (from approved list)
5. Document in component library
6. Ensure WCAG 2.1 AA compliance before merge

**Style consistency:**

- All colors via CSS variables (no hardcoded values)
- All spacing via Tailwind utilities (no arbitrary pixel values)
- All component variants via cva (type-safe, documented)

**Animation consistency:**

- All animations via Framer Motion wrapper components
- No direct `motion.div` in feature code
- Respect `prefers-reduced-motion`
- Follow duration/easing guidelines from design tokens

## User Mental Model & Experience Mechanics

### User Mental Model

**How users currently solve this problem:**
Users today cobble together Apple Contacts (basic storage), LinkedIn (professional context), email search (interaction history), and memory (relationships). They switch between apps constantly, manually correlating "who is this person" across fragmented sources. The mental effort is remembering _where_ information lives, not just _what_ it is.

**The mental model users bring:**

- **Contact = Person Card** — Users expect a single record per person with all their information. This matches our entity model.
- **Search = Primary Navigation** — From Google to Spotlight, search is how users find things. They don't want to browse categories.
- **Edit = Immediate** — Mobile has trained users that tapping a field lets you edit it. Mode switches feel antiquated.
- **Relationships = Implicit** — Users understand that contacts connect (colleagues, friends, mutual acquaintances) but existing tools don't surface this. They'll be delighted when they see it.
- **Privacy = Control** — Users expect to control what data exists and where it goes, especially professionals in regulated industries.

**Where confusion is likely:**

- **Graph vs. List Paradigm** — Users expect lists; graphs are novel. The graph must feel like an enhancement, not a replacement for the familiar list view.
- **Suggestions Inbox** — The concept of "staging area" is unusual. Users may wonder why contacts aren't just added. Clear framing ("you decide what enters your graph") prevents confusion.
- **Company as Entity** — Users think of companies as attributes of contacts, not separate entities. The benefit (seeing all contacts at a company) must be immediately visible.
- **Local AI** — Users may not initially understand that AI runs on their device. "Local processing" needs tangible proof (speed, no internet required, visible indicators).

**Current solutions users love/hate:**

| Love                                           | Hate                                                           |
| ---------------------------------------------- | -------------------------------------------------------------- |
| Apple Contacts: simple, fast, always there     | Apple Contacts: no intelligence, no relationships, just a list |
| LinkedIn: professional context, career history | LinkedIn: not my data, privacy concerns, requires login        |
| Gmail search: finds old conversations          | Gmail: not organized, can't browse, scattered context          |
| Spreadsheets: full control, customizable       | Spreadsheets: no relationships, manual everything              |

### Success Criteria for Core Experience

**What makes users say "this just works":**

1. **Instant retrieval** — Cmd+K, type 3 letters, see the person. Under 2 seconds from intent to information.
2. **Complete context** — One glance shows: who they are, where they work, when you last talked, how you're connected.
3. **Effortless updates** — Click, type, done. No save buttons, no confirmation dialogs for simple edits.
4. **Obvious connections** — "You know 3 people at this company" is visible without asking.
5. **Zero data entry** — The system knows about contacts before you add them (from Gmail, calendar, imports).

**When users feel smart or accomplished:**

- Finding someone they forgot they knew ("Oh right, I met them at that conference!")
- Discovering a connection path to someone they want to meet
- Seeing their network visualized in a way they never could before
- Updating a contact in 2 seconds that would take 2 minutes in another tool
- Merging duplicates with one click instead of manual comparison

**Feedback that tells them it's working:**

| Action        | Feedback                                                        |
| ------------- | --------------------------------------------------------------- |
| Inline edit   | Subtle checkmark or "Saved" indicator (150ms delay, then fade)  |
| Search        | Results appear as you type, no waiting                          |
| Import        | Progress bar with counts ("247 contacts, 12 duplicates found")  |
| AI processing | "Analyzing locally..." with progress indicator                  |
| Sync complete | Brief toast ("Gmail synced") or silent (default for background) |

**Speed expectations:**

- Search results: < 100ms
- Contact card render: < 200ms
- Inline edit persistence: Immediate (before animation)
- Graph visualization: < 500ms for 1,000 nodes
- Import: < 2 seconds per 1,000 contacts

**What should happen automatically:**

- Company extraction from email domains and signatures
- Duplicate detection and flagging (not auto-merge)
- Contact suggestions from Gmail threads
- Career change detection from email signatures
- Relationship strength calculation from interaction frequency
- Embedding generation for semantic search

### Novel vs. Established UX Patterns

**Established patterns we adopt (users already understand):**

| Pattern               | Source                             | PersonalFlow Implementation      |
| --------------------- | ---------------------------------- | -------------------------------- |
| Cmd+K command palette | Raycast, Slack, VS Code            | Primary navigation and search    |
| Click-to-edit         | Modern web apps (Notion, Airtable) | All contact fields               |
| Sidebar + content     | Email clients, Finder              | Main app layout                  |
| Search as navigation  | Google, Spotlight                  | Contact and company discovery    |
| Dark mode toggle      | System-wide standard               | Light / Dark / System preference |
| Undo (Cmd+Z)          | Universal                          | All destructive and edit actions |

**Novel patterns that need user education:**

| Pattern                                 | What's New                                           | Education Strategy                                                                              |
| --------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Suggestions Inbox**                   | Staging area for contact suggestions                 | Onboarding callout: "New contacts appear here first. You decide what enters your graph."        |
| **Knowledge Graph visualization**       | Contacts as nodes, relationships as edges            | Progressive introduction: show simple connections first, reveal graph view as a "power feature" |
| **Local AI processing**                 | All intelligence runs on-device                      | Visible "Processed locally" indicators build understanding over time                            |
| **Relationship intelligence surfacing** | Proactive insights without search                    | First insight moment is key: "Sarah and James both worked at Acme" with clear explanation       |
| **Company as entity**                   | Companies are first-class objects linked to contacts | Show value immediately: clicking a company shows all contacts there                             |

**Familiar metaphors we leverage:**

- **Inbox metaphor** for suggestions (email users understand staging)
- **Folder/tag metaphor** for contact organization
- **Card metaphor** for contact display (like a business card, but digital)
- **Network/graph metaphor** for relationships (social network visualization)
- **Timeline metaphor** for interaction and career history

**Our unique twist on established interactions:**

- **Search returns context, not just matches** — Results show company, role, last interaction, connection count
- **Inline editing creates relationships** — Editing a company field can create a works_at relation
- **Deletion is soft by default** — Archive metaphor (recoverable) instead of trash (anxiety-inducing)

### Experience Mechanics

#### Core Interaction: Contact Retrieval and Context Display

**1. Initiation**

- **Primary trigger:** User presses Cmd+K (global shortcut, works from any view)
- **Secondary triggers:** Click search icon, start typing from contact list, menu bar widget activation
- **Calendar integration trigger:** Notification before meeting surfaces relevant contact context

**2. Interaction**

- User types partial name, company, or email
- Results appear progressively (streaming, not batch)
- Each result shows: Avatar, Name, Company, Role, Last Interaction Date, Connection Count
- Keyboard navigation: Up/Down arrows, Enter to select, Esc to dismiss
- Fuzzy matching handles typos and partial matches

**3. Feedback**

- Results appear within 100ms of keystroke
- Matching characters highlighted in results
- Selected item has visible highlight
- "No results" message appears after 300ms of no matches (not immediately)
- If AI search available, suggests "Search with AI" for semantic queries

**4. Completion**

- User presses Enter or clicks result
- Contact detail view slides in (200ms transition)
- Full context displayed: all contact methods, company history, relationships, notes
- Previous view preserved in navigation stack (back button works)

#### Core Interaction: Inline Editing

**1. Initiation**

- User hovers over editable field (cursor changes, subtle highlight)
- User clicks field

**2. Interaction**

- Field transforms to input mode (no full-page change)
- Current value is selected/highlighted for easy replacement
- For entity-linked fields (company, job title): autocomplete suggests existing entities
- Typing filters suggestions; no match = offer to create new

**3. Feedback**

- Input border indicates edit mode
- For autocomplete: dropdown with matching options
- Escape cancels edit, restores original value
- Tab moves to next editable field

**4. Completion**

- User clicks away, presses Enter, or presses Tab
- Change persists immediately (before animation)
- Subtle checkmark or "Saved" indicator appears (150ms), then fades
- Undo available via Cmd+Z for 30 seconds (configurable)
- If entity-linked field created new entity: brief toast "New company created: [name]"

#### Core Interaction: Relationship Discovery

**1. Initiation**

- System detects relationship after import, sync, or entity creation
- Example: Two contacts share the same company, attended the same event, or have mutual email threads

**2. Surfacing**

- On contact card: "3 mutual connections" badge appears
- On contact detail: Related contacts section shows connections with relationship type
- In feed/dashboard: "You may know 2 people at [Company]" insight card
- In graph view: Visual edge between connected nodes

**3. Interaction**

- User clicks badge, connection, or insight
- Detail view shows the relationship explanation: "Both work at Acme Corp" or "Mutual connection: John Smith"
- User can navigate to related contact directly

**4. Completion**

- User's mental model updates: they now know this relationship exists
- Relationship is stored in graph (already was, but now surfaced)
- User can add notes to the relationship if desired

## Visual Design Foundation

### Color System

#### Design Philosophy

PersonalFlow's color system serves two emotional goals: **Empowerment** (through clarity, trust, and control) and **Surprise** (through moments of delight without overwhelming). The palette is intentionally restrained — professional blues and neutrals provide a calm foundation, with accent colors reserved for meaningful moments.

**Guiding principles:**

- **Neutral-first:** Most UI is grayscale. Color draws attention to what matters.
- **Trust through blue:** Primary actions and interactive elements use blue — universally associated with trust, stability, and professionalism.
- **Semantic consistency:** Success is always green, warning always amber, error always red. Users learn once, understand everywhere.
- **Accessibility-first:** All color combinations meet WCAG 2.1 AA contrast requirements (4.5:1 for text, 3:1 for UI elements).

#### Color Palette

**Primary Colors (Trust & Action)**

| Token             | Light Mode           | Dark Mode            | Usage                                 |
| ----------------- | -------------------- | -------------------- | ------------------------------------- |
| `--primary`       | `hsl(222, 47%, 50%)` | `hsl(222, 47%, 60%)` | Primary buttons, active states, links |
| `--primary-hover` | `hsl(222, 47%, 45%)` | `hsl(222, 47%, 65%)` | Hover state for primary elements      |
| `--primary-muted` | `hsl(222, 30%, 95%)` | `hsl(222, 30%, 15%)` | Subtle backgrounds, selected states   |

**Neutral Colors (Foundation)**

| Token                | Light Mode           | Dark Mode            | Usage                                  |
| -------------------- | -------------------- | -------------------- | -------------------------------------- |
| `--background`       | `hsl(0, 0%, 100%)`   | `hsl(220, 15%, 8%)`  | Page background                        |
| `--foreground`       | `hsl(220, 15%, 10%)` | `hsl(0, 0%, 95%)`    | Primary text                           |
| `--muted`            | `hsl(220, 10%, 96%)` | `hsl(220, 15%, 12%)` | Secondary backgrounds, disabled states |
| `--muted-foreground` | `hsl(220, 10%, 45%)` | `hsl(220, 10%, 55%)` | Secondary text, placeholders           |
| `--border`           | `hsl(220, 10%, 90%)` | `hsl(220, 15%, 18%)` | Borders, dividers                      |
| `--ring`             | `hsl(222, 47%, 50%)` | `hsl(222, 47%, 60%)` | Focus rings                            |

**Semantic Colors (Meaning)**

| Token             | Light Mode           | Dark Mode            | Usage                         |
| ----------------- | -------------------- | -------------------- | ----------------------------- |
| `--success`       | `hsl(142, 70%, 40%)` | `hsl(142, 70%, 50%)` | Success states, confirmations |
| `--success-muted` | `hsl(142, 50%, 95%)` | `hsl(142, 30%, 15%)` | Success backgrounds           |
| `--warning`       | `hsl(38, 90%, 50%)`  | `hsl(38, 90%, 55%)`  | Warnings, attention needed    |
| `--warning-muted` | `hsl(38, 60%, 95%)`  | `hsl(38, 40%, 15%)`  | Warning backgrounds           |
| `--error`         | `hsl(0, 70%, 50%)`   | `hsl(0, 70%, 55%)`   | Errors, destructive actions   |
| `--error-muted`   | `hsl(0, 50%, 95%)`   | `hsl(0, 30%, 15%)`   | Error backgrounds             |

**Accent Colors (Delight)**

| Token            | Light Mode           | Dark Mode            | Usage                                     |
| ---------------- | -------------------- | -------------------- | ----------------------------------------- |
| `--accent`       | `hsl(262, 50%, 55%)` | `hsl(262, 50%, 65%)` | Relationship insights, "surprise" moments |
| `--accent-muted` | `hsl(262, 30%, 95%)` | `hsl(262, 30%, 15%)` | Insight card backgrounds                  |

**Graph Visualization Colors**

| Token                  | Value                | Usage                      |
| ---------------------- | -------------------- | -------------------------- |
| `--graph-contact`      | `hsl(222, 47%, 55%)` | Contact nodes              |
| `--graph-company`      | `hsl(142, 50%, 45%)` | Company nodes              |
| `--graph-email`        | `hsl(38, 70%, 50%)`  | Email nodes                |
| `--graph-event`        | `hsl(262, 50%, 55%)` | Event/meeting nodes        |
| `--graph-edge-default` | `hsl(220, 10%, 70%)` | Default relationship edges |
| `--graph-edge-strong`  | `hsl(222, 47%, 50%)` | Strong relationship edges  |

#### Dark Mode Strategy

**True dark, not gray.** Dark mode uses near-black backgrounds (`hsl(220, 15%, 8%)`) for maximum contrast and reduced eye strain during extended use. The slight blue tint in the hue prevents the coldness of pure black while maintaining depth.

**Inverted hierarchy:** In dark mode, elevation is shown through lightening, not shadows. Higher elements are slightly lighter than their backgrounds.

**Semantic color adjustment:** All semantic colors shift slightly lighter in dark mode to maintain perceived brightness and contrast against dark backgrounds.

### Typography System

#### Font Stack

**Primary (UI):**

```css
font-family:
  -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue',
  Arial, sans-serif;
```

Native system fonts provide:

- Zero load time (already on device)
- Native macOS feel (San Francisco on Mac)
- Optimal rendering per platform
- Accessibility features built-in

**Monospace (Technical):**

```css
font-family:
  ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Monaco, Consolas, monospace;
```

Used for: Entity IDs, technical identifiers, code snippets, email addresses (when shown as data).

#### Type Scale

Based on a 1.25 ratio (major third) with 16px base, optimized for information density:

| Level         | Size | Line Height | Weight | Usage                                   |
| ------------- | ---- | ----------- | ------ | --------------------------------------- |
| `--text-xs`   | 11px | 1.4         | 400    | Timestamps, metadata, tertiary labels   |
| `--text-sm`   | 13px | 1.4         | 400    | Secondary text, table cells, compact UI |
| `--text-base` | 15px | 1.5         | 400    | Body text, form inputs, primary content |
| `--text-lg`   | 18px | 1.4         | 500    | Section headers, card titles            |
| `--text-xl`   | 22px | 1.3         | 600    | Page titles, modal headers              |
| `--text-2xl`  | 28px | 1.2         | 600    | Major headings, empty states            |

**Note:** Base size is 15px (not 16px) to achieve higher information density while maintaining readability. This matches native macOS system font sizing.

#### Font Weights

| Weight   | Value | Usage                                         |
| -------- | ----- | --------------------------------------------- |
| Regular  | 400   | Body text, descriptions                       |
| Medium   | 500   | Labels, emphasized text, interactive elements |
| Semibold | 600   | Headings, important values                    |

**No bold (700) in regular UI.** Reserve for rare emphasis. Over-bolding reduces its impact.

#### Typography Patterns

**Contact names:** `text-base` semibold — the most important identifier
**Company names:** `text-sm` medium — secondary but important
**Metadata (dates, counts):** `text-xs` regular muted — present but not competing
**Section headers:** `text-lg` medium — clear hierarchy without shouting
**Empty states:** `text-2xl` semibold centered — draws attention to action needed

### Spacing & Layout Foundation

#### Spacing Scale

Based on 4px unit, with common multipliers:

| Token        | Value | Usage                         |
| ------------ | ----- | ----------------------------- |
| `--space-0`  | 0px   | Reset                         |
| `--space-1`  | 4px   | Tight spacing (icon-to-text)  |
| `--space-2`  | 8px   | Default element gap           |
| `--space-3`  | 12px  | Related element groups        |
| `--space-4`  | 16px  | Section padding, card padding |
| `--space-5`  | 20px  | Larger gaps                   |
| `--space-6`  | 24px  | Section separation            |
| `--space-8`  | 32px  | Major section breaks          |
| `--space-10` | 40px  | Page-level padding            |
| `--space-12` | 48px  | Large empty space             |

#### Layout Structure

**Primary layout:** Sidebar + Content (Finder-style)

```
┌─────────────────────────────────────────────────┐
│  Menu Bar (system)                              │
├────────────┬────────────────────────────────────┤
│            │  Toolbar (search, actions)         │
│  Sidebar   ├────────────────────────────────────┤
│  (240px)   │                                    │
│            │  Content Area                      │
│  - Nav     │  (flexible)                        │
│  - Lists   │                                    │
│  - Filters │                                    │
│            │                                    │
├────────────┴────────────────────────────────────┤
│  Status Bar (optional)                          │
└─────────────────────────────────────────────────┘
```

**Sidebar:** Fixed 240px width (collapsible to 64px icon-only mode). Contains navigation, contact lists, filters.

**Content area:** Flexible, minimum 600px. Contains contact details, graph view, search results.

**Detail panel (optional):** Slide-in from right, 400px width. For contact editing, relationship details.

#### Component Spacing

**Contact card (compact):**

- Padding: 12px
- Gap between elements: 8px
- Avatar size: 40px
- Name/company stack: 4px gap

**Contact card (expanded):**

- Padding: 16px
- Gap between sections: 16px
- Avatar size: 64px

**Form inputs:**

- Height: 36px (compact), 40px (default)
- Horizontal padding: 12px
- Label-to-input gap: 6px
- Input-to-input gap: 16px

**Buttons:**

- Height: 32px (small), 36px (default), 40px (large)
- Horizontal padding: 12px (small), 16px (default), 20px (large)
- Icon-to-text gap: 8px

### Accessibility Considerations

#### Color Contrast

All text and interactive elements meet WCAG 2.1 AA requirements:

| Element              | Requirement   | PersonalFlow Target |
| -------------------- | ------------- | ------------------- |
| Normal text (< 18px) | 4.5:1 minimum | 7:1 target          |
| Large text (≥ 18px)  | 3:1 minimum   | 4.5:1 target        |
| UI components        | 3:1 minimum   | 4.5:1 target        |
| Focus indicators     | 3:1 minimum   | 4.5:1 target        |

**Testing requirement:** All color combinations validated with contrast checker before implementation.

#### Focus Management

**Visible focus:** All interactive elements show visible focus ring (`--ring` color, 2px offset).

**Focus order:** Logical tab order following visual layout (left-to-right, top-to-bottom).

**Focus trap:** Modals and dialogs trap focus within until dismissed.

**Skip links:** Hidden skip-to-content link for keyboard users (reveals on focus).

#### Motion & Animation

**Reduced motion support:** All animations respect `prefers-reduced-motion: reduce`. When enabled:

- Transitions reduce to instant or minimal (opacity only)
- No sliding, scaling, or complex motion
- Functionality remains identical

**Animation principles:**

- Never block interaction waiting for animation
- Keep durations under 300ms for UI feedback
- Use ease-out for enters, ease-in for exits

#### Screen Reader Support

**Semantic HTML:** Use appropriate elements (`<button>`, `<nav>`, `<main>`, `<article>`).

**ARIA labels:** All icon-only buttons have `aria-label`. Complex widgets have `aria-describedby`.

**Live regions:** Status updates (save confirmations, sync status) announced via `aria-live="polite"`.

**Landmark roles:** Main content, navigation, and complementary regions properly marked.

#### Keyboard Navigation

**All functionality accessible via keyboard:**

- Tab/Shift+Tab for navigation
- Enter/Space for activation
- Arrow keys for lists and menus
- Escape for dismissal
- Cmd+K for global search (always available)

**Keyboard shortcuts documented:** Discoverable via `?` or help menu.

## Design Direction Decision

### Design Directions Explored

Six distinct design directions were created and evaluated:

1. **Classic Sidebar** — Traditional Finder-style layout with persistent sidebar navigation
2. **Search-First** — Cmd+K command palette as primary entry point with rich result cards
3. **Graph-First** — Network visualization as primary view with sidebar entity list
4. **Dense Table** — Attio-inspired spreadsheet view for maximum information density
5. **Card Grid** — Visual, approachable card layout for scanning
6. **Timeline-Focused** — Day.ai-inspired with relationship history front and center

### Chosen Direction

**Hybrid: Search + Graph + Timeline**

The chosen direction combines three paradigms into a cohesive experience:

| State               | Primary Paradigm | Entry Point                 | Purpose                                                        |
| ------------------- | ---------------- | --------------------------- | -------------------------------------------------------------- |
| **Command Palette** | Search-First     | Cmd+K (global)              | Fast retrieval — "I know who I'm looking for"                  |
| **Network Graph**   | Graph-First      | Default view (configurable) | Discovery — "Show me my network, surprise me with connections" |
| **Contact Detail**  | Timeline-Focused | Select from search or graph | Deep context — "Tell me everything about this relationship"    |

**Flow between states:**

- **Cmd+K** is available from any state — universal entry point
- **Home view is configurable** — Graph, List, or Relationship Health Dashboard based on user preference
- **Detail/Timeline** is the deep dive — where users understand and edit

### Design Rationale

**Why this combination:**

1. **Matches user intent diversity:**
   - Enterprise Professionals get Cmd+K for fast retrieval (their primary workflow)
   - Networkers get graph visualization for discovery (PersonalFlow's differentiator)
   - Relationship Managers get timeline for context (Day.ai-inspired)
   - Privacy-Conscious Connectors see data provenance on every detail view

2. **Supports the core experience:**
   - Instant retrieval (Cmd+K < 2 seconds)
   - Relationship discovery ("connection revelation" in graph view)
   - Full context (timeline shows complete relationship history)

3. **Progressive complexity:**
   - Search is immediately familiar (everyone knows Cmd+K)
   - Graph is visually engaging but optional for basic use
   - Timeline reveals depth when users want it

4. **Emotional alignment:**
   - **Empowered and In Control** — Search gives instant access, configurable home view, inline editing everywhere
   - **Impressed and Surprised** — Graph reveals connections users didn't know existed

**What we deliberately excluded:**

- Dense table as primary view (available as secondary view toggle, not default)
- Card grid (too consumer-focused, not information-dense enough)
- Sidebar-only navigation (too traditional, doesn't showcase graph)

### Persona-Validated Enhancements

Based on focus group feedback from all five personas, the hybrid design includes:

#### Configurable Experience

| Enhancement                   | Rationale                                                                  | Persona Driver                          |
| ----------------------------- | -------------------------------------------------------------------------- | --------------------------------------- |
| **Configurable default view** | Users choose their home: Graph, List, or Relationship Health Dashboard     | Relationship Manager, Solo Professional |
| **Custom smart lists**        | User-defined filtered lists in sidebar (e.g., "Key Accounts", "Prospects") | Relationship Manager                    |
| **Small network adaptations** | Relationship health emphasis, follow-up suggestions for <300 contacts      | Solo Professional                       |

#### Graph Improvements

| Enhancement               | Rationale                                                                                 | Persona Driver          |
| ------------------------- | ----------------------------------------------------------------------------------------- | ----------------------- |
| **Graph hover preview**   | Quick card on hover showing name, company, last interaction; double-click for full detail | Networker               |
| **Graph filtering**       | Filter by company, tag, recency, connection strength — essential at scale                 | Enterprise Professional |
| **Sparse graph handling** | Highlight clusters and suggest introduction paths for small networks                      | Solo Professional       |

#### Search & Timeline Improvements

| Enhancement                     | Rationale                                                          | Persona Driver              |
| ------------------------------- | ------------------------------------------------------------------ | --------------------------- |
| **Recency weighting**           | Recent contacts and searches boosted in Cmd+K results              | Enterprise Professional     |
| **Upcoming events in timeline** | Show future meetings and reminders, not just history               | Enterprise Professional     |
| **Data provenance on timeline** | Source attribution on every item ("From Gmail", "From CSV import") | Privacy-Conscious Connector |

#### Privacy Enhancements

| Enhancement                    | Rationale                                                             | Persona Driver              |
| ------------------------------ | --------------------------------------------------------------------- | --------------------------- |
| **Privacy indicator in Cmd+K** | "🔒 Local search" visible during search to build trust                | Privacy-Conscious Connector |
| **Insight attribution**        | "Career Change Detected" explains data source (email signature, etc.) | Privacy-Conscious Connector |

### Implementation Approach

**Navigation Architecture:**

```
┌─────────────────────────────────────────────────────────┐
│  Menu Bar (system) — includes PersonalFlow quick-lookup │
├──────────────────────────────────────────────────────────┤
│  ┌────────────────────────────────────────────────────┐ │
│  │    Command Palette (Cmd+K) — 🔒 Local search       │ │
│  │    [overlay on any state, recency-weighted]        │ │
│  └────────────────────────────────────────────────────┘ │
├────────────┬─────────────────────────────────────────────┤
│            │  View Toggle: [Graph] [List] [Dashboard]   │
│  Sidebar   ├─────────────────────────────────────────────┤
│  (260px)   │                                            │
│            │  Content Area                              │
│  - Filter  │  (User's configured default view)          │
│  - Smart   │                                            │
│    Lists   │  Graph: with hover preview + filtering     │
│  - Custom  │  List: sortable, groupable                 │
│    Lists   │  Dashboard: relationship health focus      │
│            │                                            │
│            │  OR                                        │
│            │                                            │
│            │  Contact Detail (Timeline + Panel)         │
│            │  [with data provenance + upcoming events]  │
├────────────┴─────────────────────────────────────────────┤
│  Status Bar (sync status, privacy indicator)            │
└──────────────────────────────────────────────────────────┘
```

**State Transitions:**

| From            | To              | Trigger                        | Animation                    |
| --------------- | --------------- | ------------------------------ | ---------------------------- |
| Any             | Command Palette | Cmd+K                          | Fade overlay + scale palette |
| Command Palette | Contact Detail  | Enter on result                | Slide content right          |
| Graph           | Contact Detail  | Double-click node              | Slide content right          |
| Graph           | Hover Preview   | Hover on node                  | Fade in card (no navigation) |
| Contact Detail  | Graph           | Back button or "View in Graph" | Slide content left           |
| Contact Detail  | Graph (focused) | Click connection               | Slide left, center on node   |

**Component Mapping:**

| State           | Primary Components                                                                             |
| --------------- | ---------------------------------------------------------------------------------------------- |
| Command Palette | `CommandPalette`, `CommandItem`, `CommandSection`, `PrivacyBadge`                              |
| Graph View      | `NetworkGraph`, `GraphNode`, `GraphEdge`, `GraphHoverCard`, `GraphFilter`, `EntitySidebar`     |
| List View       | `ContactList`, `ContactListItem`, `SmartListSidebar`                                           |
| Dashboard       | `RelationshipHealthDashboard`, `NeglectedContactsWidget`, `UpcomingWidget`                     |
| Contact Detail  | `ContactHeader`, `Timeline`, `TimelineItem`, `ProvenanceBadge`, `DetailPanel`, `EditableField` |

**Shared Components:**

- `Avatar` — consistent across all states
- `Badge` — connection counts, tags, provenance
- `Button` — primary/secondary variants
- `InlineEdit` — click-to-edit pattern
- `PrivacyIndicator` — "Processed locally" badge
- `ProvenanceBadge` — "From Gmail", "Manual entry", etc.

## User Journey Flows

### Journey 1: Léa's First Hour (Onboarding Flow)

**Journey Goal:** Zero-friction onboarding with multiple import paths leading to first "aha" moment within 15 minutes.

**Entry Points:**

- Fresh app launch (first run)
- Download from website or GitHub

**User Intent:** "I want to see if this app is worth my time"

```mermaid
flowchart TD
    A[App Launch - First Run] --> B{Onboarding: Choose Data Source}

    B -->|Connect Gmail| C[Gmail OAuth Flow]
    B -->|Import Mac Contacts| D[Mac Contacts Permission]
    B -->|Import CSV| E[CSV File Picker]
    B -->|Start Empty| F[Empty State with Guidance]

    C --> G[OAuth Consent Screen]
    G -->|Authorize| H[Email Analysis Begins]
    G -->|Cancel| B

    D --> I[macOS Permission Dialog]
    I -->|Allow| J[Contact Sync Begins]
    I -->|Deny| B

    E --> K[Select CSV File]
    K --> L[Field Mapping Preview]
    L -->|Confirm| M[CSV Import Begins]
    L -->|Cancel| B

    H --> N[Progress: Extracting from Gmail...]
    J --> O[Progress: Importing Contacts...]
    M --> P[Progress: Processing CSV...]

    N --> Q[Detecting Companies & Duplicates]
    O --> Q
    P --> Q

    Q --> R[Import Summary Screen]
    R --> S["247 contacts, 43 companies, 4 duplicates"]

    S --> T{User Action}
    T -->|View Graph| U[Graph View - First Discovery]
    T -->|View Duplicates| V[Suggestions Inbox]
    T -->|Search Contact| W[Cmd+K Search]

    U --> X["Aha! I know 3 people at TechCorp"]
    V --> Y[Review & Merge Duplicates]
    W --> Z[Instant Result with Context]

    X --> AA[Success: Value Realized]
    Y --> AA
    Z --> AA

    style A fill:#e1f5fe
    style AA fill:#c8e6c9
    style R fill:#fff3e0
    style X fill:#f3e5f5
```

**Flow Design Details:**

| Import Source    | Permission Required       | Data Extracted                   | Processing                            |
| ---------------- | ------------------------- | -------------------------------- | ------------------------------------- |
| **Gmail**        | OAuth consent             | Email headers, signatures        | Company extraction, contact discovery |
| **Mac Contacts** | macOS Contacts permission | Names, emails, phones, companies | Direct import with dedup              |
| **CSV**          | File system access        | User-mapped fields               | Field mapping, validation, dedup      |

| Step             | Information Needed       | Feedback                                | Error Recovery                       |
| ---------------- | ------------------------ | --------------------------------------- | ------------------------------------ |
| Source Selection | What data do I have?     | Clear icons + descriptions              | Can select multiple sources          |
| Gmail OAuth      | What will be accessed?   | "Email headers only, processed locally" | Cancel returns to choices            |
| Mac Contacts     | Why permission needed?   | "Import your existing contacts"         | "Open System Preferences" link       |
| CSV Mapping      | Which columns are which? | Preview with auto-detection             | Manual field mapping available       |
| Import Progress  | How long will this take? | Progress bar with entity counts         | Resume if interrupted                |
| Import Summary   | What was found?          | Counts + "View" actions                 | If 0 contacts: suggest other sources |

**Success Criteria:**

- First contact retrieved in under 15 minutes from install
- All three import paths lead to same "aha" moment
- User understands their data is local ("Processed locally" visible)

---

### Journey 2: Alex's Monday Morning (Meeting Prep Flow)

**Journey Goal:** Full relationship context for a meeting in under 60 seconds.

**Entry Points:**

- App already running (return user)
- Calendar notification trigger (future)
- Menu bar quick lookup

**User Intent:** "I have a meeting in 10 minutes. Who is this person?"

```mermaid
flowchart TD
    A[Meeting Reminder: DataFlow Inc] --> B{Entry Point}
    B -->|Full App| C[Cmd+K Search]
    B -->|Menu Bar| D[Menu Bar Quick Lookup]

    C --> E[Type: "DataFlow"]
    D --> E

    E --> F[Results: 2 contacts at DataFlow]
    F --> G[Result Cards Show:]
    G --> H["Ravi - CTO - Last: 3 months ago"]
    G --> I["Procurement - Last: 2 weeks ago"]

    H --> J{Select Ravi}
    J --> K[Contact Detail - Timeline View]

    K --> L[Career History Section]
    L --> M["CloudCo (2020-2025) → DataFlow (2025-now)"]

    K --> N[Relationship Section]
    N --> O["You both worked at CloudCo!"]

    K --> P[Recent Interactions]
    P --> Q["Last email: October 2025"]

    O --> R[Aha: Warm Connection Path]
    R --> S[User Walks into Meeting Prepared]

    style A fill:#fff3e0
    style S fill:#c8e6c9
    style O fill:#f3e5f5
    style R fill:#f3e5f5
```

**Flow Design Details:**

| Step             | Information Needed        | Cognitive Load          | Delight Moment                |
| ---------------- | ------------------------- | ----------------------- | ----------------------------- |
| Search           | Company or person name    | Low - just type         | Results appear as you type    |
| Result Selection | Which contact?            | Medium - scan 2-5 cards | Rich preview without clicking |
| Context Review   | Full relationship picture | Low - scan timeline     | "You both worked at CloudCo!" |
| Action Decision  | What to do with this?     | Low - obvious actions   | Confidence going into meeting |

**Optimization: Recency Weighting**

- Recent searches appear first in Cmd+K
- Recent interactions highlighted in results
- "Last interaction: 3 months ago" visible on cards

**Success Criteria:**

- Company search → full context in < 60 seconds
- Career history immediately visible on detail view
- Mutual connections surfaced automatically

---

### Journey 3: Sarah's Trust Test (Privacy Verification Flow)

**Journey Goal:** Build trust through transparency; verify data stays local.

**Entry Points:**

- First launch (skeptical user)
- Settings → Privacy section
- "Where is my data?" question

**User Intent:** "Can I trust this app with sensitive relationship data?"

```mermaid
flowchart TD
    A[Download PersonalFlow] --> B[First Launch]
    B --> C[Notice: No account creation]
    C --> D[Notice: No cloud sync prompt]

    D --> E{Explore Privacy}
    E -->|Check Settings| F[Settings → Privacy Panel]
    E -->|Test Features| G[Manual Contact Entry]

    F --> H[Data Storage Location]
    H --> I["~/Library/Application Support/PersonalFlow"]

    F --> J[Encryption Status]
    J --> K["Database encrypted with AES-256"]

    F --> L[Integration Consents]
    L --> M[All toggles OFF by default]

    G --> N[Add 20 Test Contacts]
    N --> O[No network requests visible]

    O --> P{Consider Gmail?}
    P -->|View Consent| Q[Gmail Consent Screen]

    Q --> R[Plain Language Explanation]
    R --> S["Reads email headers only"]
    R --> T["Processed locally"]
    R --> U["Revoke anytime"]
    R --> V["Full audit log available"]

    Q --> W{Decision}
    W -->|Enable| X[Gmail Connected - Professional Only]
    W -->|Skip| Y[Continue Manual Only]

    X --> Z[Audit Log Available]
    Z --> AA[Every sync logged with timestamp]

    AA --> AB[Trust Established]
    Y --> AB

    style A fill:#fff3e0
    style AB fill:#c8e6c9
    style R fill:#e8f5e9
    style Z fill:#e8f5e9
```

**Flow Design Details:**

| Trust Checkpoint | What User Sees         | Trust Signal                            |
| ---------------- | ---------------------- | --------------------------------------- |
| First launch     | No signup required     | "They don't need my email"              |
| Data location    | Actual file path       | "I can see it on my disk"               |
| Encryption       | Status indicator       | "Even if stolen, it's encrypted"        |
| Integrations     | All OFF by default     | "I choose what to connect"              |
| Consent screen   | Plain language         | "They tell me exactly what they access" |
| Audit log        | Every sync timestamped | "I can verify what happened"            |

**Privacy Indicators Throughout App:**

- 🔒 Badge on Cmd+K: "Local search"
- "Processed locally" on AI-generated insights
- Data provenance on timeline items ("From Gmail", "From Mac Contacts", "From CSV", "Manual entry")

**Success Criteria:**

- Trust built incrementally, not demanded upfront
- Full functionality available without any cloud connection
- Every data flow auditable and explainable

---

### Journey 4: Marcus Discovers Hidden Connections (Graph Discovery Flow)

**Journey Goal:** Discover introduction path to a company with no direct contacts.

**Entry Points:**

- Graph view exploration
- Company search with no results
- "Explore Network" action

**User Intent:** "How can I get introduced to someone at NovaParts?"

```mermaid
flowchart TD
    A[Preparing Proposal: NovaParts] --> B[Cmd+K: "NovaParts"]
    B --> C[No Direct Contacts]
    C --> D["No contacts at NovaParts. Explore network?"]

    D -->|Yes| E[Graph View: Network Exploration]

    E --> F[2nd Degree Search]
    F --> G[Finding Connection Paths...]

    G --> H[Path 1 Found]
    H --> I["You → Thomas → SupplierCo → NovaParts"]

    G --> J[Path 2 Found]
    J --> K["You → Isabelle → ConsultingFirm → NovaParts (via project)"]

    I --> L[Hover Thomas Node]
    L --> M[Preview Card:]
    M --> N["Former colleague at PreviousFirm"]
    M --> O["Now at SupplierCo (NovaParts supplier)"]

    N --> P[Double-Click Thomas]
    P --> Q[Contact Detail - Timeline]

    Q --> R[Career History Shows Move]
    R --> S["Left PreviousFirm 8 months ago"]

    Q --> T[Action: Request Introduction]
    T --> U[Draft Email to Thomas]

    U --> V[Meeting Secured via Warm Intro]

    style A fill:#fff3e0
    style D fill:#e3f2fd
    style V fill:#c8e6c9
    style H fill:#f3e5f5
    style J fill:#f3e5f5
```

**Flow Design Details:**

| Step           | Graph Interaction             | Information Revealed                             | User Emotion   |
| -------------- | ----------------------------- | ------------------------------------------------ | -------------- |
| Initial search | No results                    | "No direct contacts"                             | Disappointment |
| Network prompt | Offer exploration             | "But you might know someone who knows..."        | Curiosity      |
| Path discovery | Visual graph animation        | 2nd-degree connections highlighted               | Surprise       |
| Hover preview  | Quick card without navigation | Key context: relationship type, last interaction | Understanding  |
| Deep dive      | Double-click to detail        | Full timeline, career history                    | Planning mode  |
| Action         | Clear next step               | "Request introduction" action                    | Empowerment    |

**Graph Filtering for Scale:**

- Filter by company, tag, recency
- Highlight strongest connection paths
- Dim weak/old connections

**Success Criteria:**

- "Dead end" transformed into actionable path
- Connection chain visually clear
- Warm introduction feels achievable

---

### Journey Patterns

#### Navigation Patterns

| Pattern                     | Usage                           | Implementation                               |
| --------------------------- | ------------------------------- | -------------------------------------------- |
| **Cmd+K Universal Entry**   | Any journey starts with search  | Global shortcut, available from all views    |
| **Progressive Depth**       | Overview → Detail → Action      | List/Graph → Contact Card → Timeline → Edit  |
| **Breadcrumb Return**       | Always know where you came from | Visual back path, Escape returns to previous |
| **View Toggle Persistence** | Remember user's preferred view  | Store last view (Graph/List/Dashboard)       |

#### Decision Patterns

| Pattern                   | Usage                        | Implementation                                  |
| ------------------------- | ---------------------------- | ----------------------------------------------- |
| **Soft Suggestion**       | System offers, user confirms | "No results. Explore network?" with Yes/No      |
| **Preview Before Commit** | See before acting            | Hover cards in graph, result previews in search |
| **Staged Actions**        | Review before finalize       | Suggestions Inbox, merge preview, import review |
| **Escape Hatch**          | Cancel any flow              | Escape key always dismisses/cancels             |

#### Feedback Patterns

| Pattern                   | Usage                   | Implementation                                        |
| ------------------------- | ----------------------- | ----------------------------------------------------- |
| **Immediate Persistence** | No save anxiety         | Inline edits persist instantly, "Saved" indicator     |
| **Progress Transparency** | Long operations visible | "Extracting 247 contacts... Identifying companies..." |
| **Success Celebration**   | Acknowledge completion  | "Import complete!" with summary counts                |
| **Error Recovery**        | Clear next steps        | "Gmail connection failed. Retry or continue offline?" |

#### Trust Patterns

| Pattern                    | Usage                      | Implementation                                                |
| -------------------------- | -------------------------- | ------------------------------------------------------------- |
| **Local Processing Badge** | AI operations visible      | 🔒 "Processed locally" on insights                            |
| **Data Provenance**        | Source attribution         | "From Gmail", "From Mac Contacts", "From CSV", "Manual entry" |
| **Consent Transparency**   | Plain language permissions | Full explanation before any integration                       |
| **Audit Trail**            | Verifiable history         | Timestamped log of all sync operations                        |

---

### Flow Optimization Principles

#### Minimize Steps to Value

| Journey                 | Traditional CRM          | PersonalFlow                         | Improvement       |
| ----------------------- | ------------------------ | ------------------------------------ | ----------------- |
| First contact retrieval | 5+ min (manual entry)    | < 15 min (Gmail/Contacts/CSV import) | Zero manual entry |
| Meeting prep            | 10+ min (multiple tools) | < 60 sec (Cmd+K → detail)            | Single search     |
| Privacy verification    | Hidden in ToS            | Visible in settings                  | Transparent       |
| Connection discovery    | Impossible               | Graph traversal                      | New capability    |

#### Reduce Cognitive Load

| Principle                       | Implementation                                          |
| ------------------------------- | ------------------------------------------------------- |
| **One clear action per screen** | Primary CTA obvious, secondary actions subdued          |
| **Information hierarchy**       | Name > Company > Last Interaction > Details             |
| **Consistent patterns**         | Cmd+K works the same everywhere                         |
| **Smart defaults**              | Suggestions sorted by confidence, recent contacts first |

#### Create Delight Moments

| Moment                | Trigger                     | Emotional Response              |
| --------------------- | --------------------------- | ------------------------------- |
| Connection revelation | Graph shows unexpected link | "I didn't know that!"           |
| Instant retrieval     | Search returns in < 100ms   | "That was fast"                 |
| Career insight        | Timeline shows job changes  | "It tracked that automatically" |
| Privacy confirmation  | "Processed locally" visible | "This is mine"                  |

#### Handle Errors Gracefully

| Error                | User Message                     | Recovery Action                          |
| -------------------- | -------------------------------- | ---------------------------------------- |
| Gmail OAuth failed   | "Couldn't connect to Gmail"      | Retry button + "Continue without Gmail"  |
| Mac Contacts denied  | "Permission required to import"  | "Open System Preferences" link           |
| CSV parse error      | "Some rows couldn't be imported" | Show errors + "Import valid rows" option |
| No search results    | "No contacts found"              | "Explore network?" or "Create contact?"  |
| Import interrupted   | "Import paused. Resume?"         | Resume from checkpoint                   |
| AI processing failed | "Couldn't analyze"               | "Skip AI suggestions" + manual path      |

## Component Strategy

### Design System Components

PersonalFlow builds on **shadcn/ui + Radix UI + Tailwind CSS v4**, leveraging these foundation components:

#### Foundation Components (Use As-Is)

| Component        | Usage in PersonalFlow                                   |
| ---------------- | ------------------------------------------------------- |
| `Button`         | All actions, primary/secondary/ghost variants           |
| `Input`          | Inline editing, search fields, form inputs              |
| `Dialog`         | Confirmations, modals (contact creation, merge preview) |
| `Sheet`          | Side panels (contact detail, settings)                  |
| `Popover`        | Tooltips, mini-menus, field help                        |
| `DropdownMenu`   | Context menus, action menus                             |
| `Command` (cmdk) | Foundation for Cmd+K palette                            |
| `Avatar`         | Contact/company avatars throughout                      |
| `Badge`          | Tags, counts, status indicators                         |
| `Toast`          | Save confirmations, sync status, undo notifications     |
| `Progress`       | Import progress bars                                    |
| `Tabs`           | View toggles (Graph/List/Dashboard)                     |
| `ScrollArea`     | Virtualized lists, timeline scrolling                   |
| `Accordion`      | Collapsible sections in settings, contact detail        |
| `Switch`         | Privacy toggles, integration enables                    |
| `Table`          | Contact list view, import field mapping                 |
| `Skeleton`       | Loading states                                          |

#### Enhanced Components (Extend shadcn)

These components extend shadcn primitives with PersonalFlow-specific behavior:

| Component       | Base        | Enhancement                                          |
| --------------- | ----------- | ---------------------------------------------------- |
| `InlineEdit`    | Input       | Click-to-edit with instant save, entity autocomplete |
| `SearchInput`   | Input       | Debounced search with clear button, loading state    |
| `ConfirmDialog` | AlertDialog | Destructive action confirmation with undo preview    |

---

### Custom Components

#### Critical Path Components

##### ContactCard

**Purpose:** Display contact summary with key context at a glance.

**Anatomy:**

```
┌─────────────────────────────────────────┐
│ [Avatar]  Name                    [...] │
│           Company • Role                │
│           Last: 3 days ago   [3 conn]   │
└─────────────────────────────────────────┘
```

**Props:**
| Prop | Type | Description |
|---|---|---|
| `contact` | Contact | Contact entity with relations |
| `variant` | `'compact' \| 'expanded' \| 'hover'` | Display density |
| `showActions` | boolean | Show action menu |
| `onSelect` | function | Click handler |

**States:**

- Default, Hover (highlight + action reveal), Selected (ring), Loading (skeleton)

**Accessibility:**

- Focusable with keyboard
- `aria-label` with full name and company
- Action menu accessible via Enter/Space

---

##### CommandPalette

**Purpose:** Global search and navigation entry point (Cmd+K).

**Anatomy:**

```
┌─────────────────────────────────────────────────┐
│ 🔍 Search contacts, companies...    🔒 Local   │
├─────────────────────────────────────────────────┤
│ Recent                                          │
│   [ContactCard variant="compact"]               │
│   [ContactCard variant="compact"]               │
├─────────────────────────────────────────────────┤
│ Results                                         │
│   [ContactCard variant="compact"]               │
│   [CompanyCard variant="compact"]               │
├─────────────────────────────────────────────────┤
│ Actions                                         │
│   + Create Contact                              │
│   ⚙ Settings                                    │
└─────────────────────────────────────────────────┘
```

**Props:**
| Prop | Type | Description |
|---|---|---|
| `open` | boolean | Controlled open state |
| `onOpenChange` | function | Open/close handler |
| `recentContacts` | Contact[] | Recent items to show |

**Keyboard:**

- `Cmd+K` — Open from anywhere
- `↑↓` — Navigate results
- `Enter` — Select item
- `Esc` — Close

**Privacy Badge:** Always visible "🔒 Local" indicator

---

##### NetworkGraph

**Purpose:** Interactive Knowledge Graph visualization.

**Anatomy:**

```
┌─────────────────────────────────────────────────┐
│ [Filter: Company ▾] [Filter: Recency ▾] [Reset] │
├─────────────────────────────────────────────────┤
│                                                 │
│         ●──────●                                │
│        /        \                               │
│       ●          ●──────●                       │
│        \        /                               │
│         ●──────●                                │
│                                                 │
│ [+ Zoom] [- Zoom] [Fit] [Fullscreen]           │
└─────────────────────────────────────────────────┘
```

**Props:**
| Prop | Type | Description |
|---|---|---|
| `entities` | Entity[] | Nodes to display |
| `relations` | Relation[] | Edges to display |
| `selectedId` | string | Currently selected node |
| `onNodeSelect` | function | Node click handler |
| `onNodeHover` | function | Node hover handler |
| `filters` | GraphFilters | Active filters |

**Node Types:**

- Contact (blue circle)
- Company (green square)
- Email (amber diamond)
- Event (purple hexagon)

**Interaction:**

- Pan: Click + drag
- Zoom: Scroll wheel
- Select: Click node
- Preview: Hover node (shows GraphNodeCard)
- Detail: Double-click node

**Built on:** @xyflow/react with custom node/edge components

---

##### GraphNodeCard

**Purpose:** Hover preview card on graph nodes.

**Anatomy:**

```
┌────────────────────────────────┐
│ [Avatar] John Smith            │
│          CTO at DataFlow       │
│          Last: 3 months        │
│ ─────────────────────────────  │
│ "Former CloudCo colleague"     │
│ [View] [Add Note]              │
└────────────────────────────────┘
```

**Props:**
| Prop | Type | Description |
|---|---|---|
| `entity` | Entity | Node entity |
| `position` | {x, y} | Card position |
| `onView` | function | Navigate to detail |
| `onDismiss` | function | Close card |

**Behavior:**

- Appears on hover after 300ms delay
- Follows cursor near node
- Dismisses on mouse leave or Esc
- Double-click node bypasses card → goes to detail

---

##### Timeline

**Purpose:** Chronological display of interactions, career events, and notes.

**Anatomy:**

```
┌─────────────────────────────────────────────────┐
│ Upcoming                                        │
│ ├─ 📅 Meeting with DataFlow team     Feb 10    │
│                                                 │
│ Recent                                          │
│ ├─ 📧 Email thread: Q1 Planning       Jan 28   │
│ │      [From Gmail] "Discussed roadmap..."     │
│ ├─ 💼 Joined DataFlow as CTO          Jan 15   │
│ │      [From CSV] Previously at CloudCo        │
│ ├─ 📝 Note added                       Dec 12   │
│ │      [Manual] "Key contact for enterprise"   │
│                                                 │
│ Earlier                                         │
│ ├─ 💼 Left CloudCo                     Dec 2024 │
│ └─ 📧 First contact                    Mar 2023 │
└─────────────────────────────────────────────────┘
```

**Props:**
| Prop | Type | Description |
|---|---|---|
| `events` | TimelineEvent[] | Events to display |
| `groupBy` | `'day' \| 'month' \| 'year'` | Grouping strategy |
| `showProvenance` | boolean | Show data source badges |

**Event Types:**

- Email (📧) — Gmail interactions
- Meeting (📅) — Calendar events
- Career (💼) — Job changes
- Note (📝) — User observations
- Contact (👤) — First/last contact

**Provenance Badges:** Each item shows source ("From Gmail", "From Mac Contacts", "From CSV", "Manual entry")

---

##### ProvenanceBadge

**Purpose:** Indicate data source for transparency and trust.

**Variants:**
| Source | Badge | Color |
|---|---|---|
| Gmail | "From Gmail" | Blue |
| Mac Contacts | "From Contacts" | Green |
| CSV Import | "From CSV" | Amber |
| Manual Entry | "Manual" | Gray |
| AI Inferred | "AI Suggested" | Purple |

**Props:**
| Prop | Type | Description |
|---|---|---|
| `source` | DataSource | Source enum |
| `timestamp` | Date | When data was added |
| `showTooltip` | boolean | Show full details on hover |

---

##### PrivacyIndicator

**Purpose:** Build trust by showing local processing status.

**Variants:**
| State | Display | Usage |
|---|---|---|
| Local search | "🔒 Local search" | In CommandPalette |
| Local AI | "🔒 Processed locally" | On AI-generated insights |
| Encrypted | "🔒 Encrypted" | In settings |

**Props:**
| Prop | Type | Description |
|---|---|---|
| `variant` | `'search' \| 'ai' \| 'storage'` | Context |
| `size` | `'sm' \| 'md'` | Badge size |

---

#### High Priority Components

##### ImportProgress

**Purpose:** Show import progress with entity counts and stage information.

**Anatomy:**

```
┌─────────────────────────────────────────────────┐
│ Importing from Gmail...                         │
│ ████████████░░░░░░░░  60%                      │
│                                                 │
│ 📧 247 contacts extracted                       │
│ 🏢 43 companies identified                      │
│ 👥 4 potential duplicates                       │
│                                                 │
│ Currently: Detecting companies...               │
└─────────────────────────────────────────────────┘
```

**Props:**
| Prop | Type | Description |
|---|---|---|
| `source` | ImportSource | Gmail, Contacts, CSV |
| `progress` | number | 0-100 percentage |
| `stage` | ImportStage | Current processing stage |
| `counts` | EntityCounts | Extracted entity counts |

---

##### ConsentDialog

**Purpose:** Plain-language permission request with audit information.

**Anatomy:**

```
┌─────────────────────────────────────────────────┐
│ Connect Gmail                                   │
├─────────────────────────────────────────────────┤
│ PersonalFlow will:                              │
│ ✓ Read email headers to discover contacts       │
│ ✓ Process data locally on your Mac              │
│ ✓ Never store email content                     │
│                                                 │
│ You can:                                        │
│ • Revoke access anytime in Settings             │
│ • View all synced data in Audit Log             │
│ • Export or delete your data at any time        │
│                                                 │
│ [Cancel]                        [Connect Gmail] │
└─────────────────────────────────────────────────┘
```

**Props:**
| Prop | Type | Description |
|---|---|---|
| `integration` | Integration | Gmail, Contacts, etc. |
| `permissions` | Permission[] | What will be accessed |
| `onConsent` | function | Approval handler |
| `onCancel` | function | Cancellation handler |

---

##### CareerHistory

**Purpose:** Display contact's employment timeline across companies.

**Anatomy:**

```
┌─────────────────────────────────────────────────┐
│ Career History                                  │
│                                                 │
│ ● DataFlow                    Jan 2025 → Now   │
│   CTO                         [From CSV]        │
│                                                 │
│ ● CloudCo                     Mar 2020 → Dec 24│
│   VP Engineering              [From Gmail]      │
│                                                 │
│ ● StartupXYZ                  2017 → 2020      │
│   Senior Engineer             [Manual]          │
└─────────────────────────────────────────────────┘
```

**Props:**
| Prop | Type | Description |
|---|---|---|
| `positions` | Position[] | Employment history |
| `onCompanyClick` | function | Navigate to company |
| `editable` | boolean | Allow inline editing |

---

##### ConnectionPath

**Purpose:** Visualize multi-degree connection path to target.

**Anatomy:**

```
┌─────────────────────────────────────────────────┐
│ Path to NovaParts                               │
│                                                 │
│ You ──[colleague]──▶ Thomas ──[works at]──▶    │
│      SupplierCo ──[supplies]──▶ NovaParts      │
│                                                 │
│ Thomas can introduce you to NovaParts           │
│ [View Thomas] [Request Intro]                   │
└─────────────────────────────────────────────────┘
```

**Props:**
| Prop | Type | Description |
|---|---|---|
| `path` | PathNode[] | Connection chain |
| `target` | Entity | Destination entity |
| `onNodeClick` | function | Navigate to node |

---

##### SuggestionsInbox

**Purpose:** Staged review area for contact suggestions before graph entry.

**Anatomy:**

```
┌─────────────────────────────────────────────────┐
│ Suggestions (12)                    [Batch ▾]  │
├─────────────────────────────────────────────────┤
│ High Confidence                                 │
│ ☐ [ContactCard] Sarah Chen      [✓] [✗]       │
│ ☐ [ContactCard] Mike Johnson    [✓] [✗]       │
├─────────────────────────────────────────────────┤
│ Review Recommended                              │
│ ☐ [ContactCard] J. Smith        [✓] [✗]       │
│     ⚠️ Possible duplicate of John Smith        │
├─────────────────────────────────────────────────┤
│ [Approve Selected] [Dismiss Selected]           │
└─────────────────────────────────────────────────┘
```

**Props:**
| Prop | Type | Description |
|---|---|---|
| `suggestions` | Suggestion[] | Pending suggestions |
| `onApprove` | function | Add to graph |
| `onDismiss` | function | Reject suggestion |
| `onBatchAction` | function | Bulk operations |

---

### Component Implementation Strategy

#### Build Principles

1. **Composition over inheritance** — Build complex components from simple primitives
2. **Design tokens first** — All colors, spacing, typography from CSS variables
3. **Accessibility by default** — ARIA labels, keyboard nav, focus management built-in
4. **Animation via wrappers** — Framer Motion through AnimatedX components only
5. **Type safety** — Full TypeScript interfaces for all props

#### Component Architecture

```
src/components/
├── ui/                      # shadcn/ui primitives (managed)
│   ├── button.tsx
│   ├── input.tsx
│   └── ...
├── enhanced/                # Enhanced shadcn components
│   ├── InlineEdit.tsx
│   ├── SearchInput.tsx
│   └── ConfirmDialog.tsx
├── domain/                  # PersonalFlow-specific components
│   ├── ContactCard.tsx
│   ├── CommandPalette.tsx
│   ├── NetworkGraph/
│   │   ├── NetworkGraph.tsx
│   │   ├── GraphNode.tsx
│   │   ├── GraphEdge.tsx
│   │   └── GraphNodeCard.tsx
│   ├── Timeline/
│   │   ├── Timeline.tsx
│   │   └── TimelineItem.tsx
│   ├── CareerHistory.tsx
│   ├── ConnectionPath.tsx
│   ├── SuggestionsInbox.tsx
│   ├── ImportProgress.tsx
│   └── ConsentDialog.tsx
├── indicators/              # Trust and status indicators
│   ├── ProvenanceBadge.tsx
│   └── PrivacyIndicator.tsx
└── animated/                # Framer Motion wrappers
    ├── AnimatedCard.tsx
    ├── AnimatedListItem.tsx
    └── AnimatedModal.tsx
```

#### Storybook Documentation

Each custom component should have:

- **Stories** for all variants and states
- **Accessibility tests** via @storybook/addon-a11y
- **Interaction tests** for keyboard navigation
- **Documentation** with usage examples

---

### Implementation Roadmap

#### Phase 1: Core Journey Components (MVP Critical)

| Component          | Journey Dependency               | Priority |
| ------------------ | -------------------------------- | -------- |
| `CommandPalette`   | All journeys start with Cmd+K    | P0       |
| `ContactCard`      | All journeys display contacts    | P0       |
| `Timeline`         | Alex's meeting prep, detail view | P0       |
| `ImportProgress`   | Léa's onboarding                 | P0       |
| `ProvenanceBadge`  | Sarah's trust, all detail views  | P0       |
| `PrivacyIndicator` | Sarah's trust, CommandPalette    | P0       |

#### Phase 2: Graph and Discovery (MVP Important)

| Component        | Journey Dependency                     | Priority |
| ---------------- | -------------------------------------- | -------- |
| `NetworkGraph`   | Marcus's discovery, graph view         | P1       |
| `GraphNodeCard`  | Marcus's discovery, hover preview      | P1       |
| `ConnectionPath` | Marcus's discovery, path visualization | P1       |
| `CareerHistory`  | Alex's meeting prep, career context    | P1       |

#### Phase 3: Review and Trust (MVP Polish)

| Component          | Journey Dependency                 | Priority |
| ------------------ | ---------------------------------- | -------- |
| `SuggestionsInbox` | Léa's onboarding, duplicate review | P2       |
| `ConsentDialog`    | Sarah's trust, integration setup   | P2       |
| `InlineEdit`       | All edit interactions              | P2       |

#### Phase 4: Enhancement Components (Post-MVP)

| Component             | Feature Dependency     | Priority |
| --------------------- | ---------------------- | -------- |
| Dashboard widgets     | Configurable home view | P3       |
| Relationship strength | Growth feature         | P3       |
| Menu bar widget       | Quick lookup           | P3       |

## UX Consistency Patterns

### Button Hierarchy

#### Primary Actions

| Level           | Variant          | Usage                       | Example                                        |
| --------------- | ---------------- | --------------------------- | ---------------------------------------------- |
| **Primary**     | Solid blue fill  | One per screen, main action | "Connect Gmail", "Save Contact", "Approve All" |
| **Secondary**   | Outline/ghost    | Supporting actions          | "Cancel", "Skip", "View Details"               |
| **Destructive** | Red fill/outline | Irreversible actions        | "Delete Contact", "Revoke Access"              |
| **Ghost**       | Text only        | Tertiary actions, inline    | "Edit", "Add Note", "View in Graph"            |

**Rules:**

- Maximum one primary button per view
- Primary button positioned right (dialog) or prominent (page)
- Destructive actions require confirmation dialog
- Ghost buttons for inline actions that don't need emphasis

#### Button States

| State          | Visual                    | Behavior                       |
| -------------- | ------------------------- | ------------------------------ |
| Default        | Normal styling            | Clickable                      |
| Hover          | Slightly darker/lighter   | Cursor pointer                 |
| Active/Pressed | Darker, slight scale down | Visual feedback                |
| Disabled       | Muted, 50% opacity        | Not clickable, `aria-disabled` |
| Loading        | Spinner replaces text     | Not clickable, shows progress  |

#### Keyboard Shortcuts

| Action         | Shortcut | Scope          |
| -------------- | -------- | -------------- |
| Primary action | `Enter`  | Dialogs, forms |
| Cancel/Close   | `Esc`    | Global         |
| Search         | `Cmd+K`  | Global         |
| Undo           | `Cmd+Z`  | Global         |
| Save           | `Cmd+S`  | Edit contexts  |

---

### Feedback Patterns

#### Save & Persistence Feedback

**Philosophy:** "No save anxiety" — users should never wonder if their changes were saved.

| Action               | Feedback             | Duration        | Visual               |
| -------------------- | -------------------- | --------------- | -------------------- |
| Inline edit saved    | Subtle checkmark     | 1.5s then fade  | ✓ next to field      |
| Bulk action complete | Toast notification   | 3s auto-dismiss | "12 contacts merged" |
| Background sync      | Status bar indicator | While syncing   | Subtle spinner       |
| Import complete      | Summary modal        | Until dismissed | Counts + actions     |

**Undo Pattern:**

- All edit actions support `Cmd+Z` for 30 seconds
- Toast shows "Saved" with inline "Undo" link
- Destructive actions show confirmation first, then offer undo in toast

```
┌────────────────────────────────────┐
│ ✓ Company updated          [Undo] │
└────────────────────────────────────┘
```

#### Status Feedback

| Type    | Color               | Icon        | Usage                           |
| ------- | ------------------- | ----------- | ------------------------------- |
| Success | Green (`--success`) | ✓ Checkmark | Completed actions               |
| Warning | Amber (`--warning`) | ⚠ Triangle  | Attention needed, not blocking  |
| Error   | Red (`--error`)     | ✗ Circle X  | Failed actions, blocking issues |
| Info    | Blue (`--primary`)  | ℹ Circle i  | Neutral information             |

#### Progress Feedback

| Context               | Pattern            | Example                         |
| --------------------- | ------------------ | ------------------------------- |
| Quick action (< 1s)   | No indicator       | Inline edit save                |
| Short action (1-3s)   | Button spinner     | Form submission                 |
| Medium action (3-10s) | Progress bar       | CSV validation                  |
| Long action (> 10s)   | Progress + details | Gmail import with entity counts |

**Long Action Pattern (Import):**

```
┌─────────────────────────────────────────────────┐
│ Importing from Gmail...                         │
│ ████████████░░░░░░░░  60%                       │
│                                                 │
│ 📧 247 contacts extracted                       │
│ 🏢 43 companies identified                      │
│ 👥 4 potential duplicates                       │
│                                                 │
│ Currently: Detecting companies...               │
│                                        [Cancel] │
└─────────────────────────────────────────────────┘
```

---

### Form Patterns

#### Inline Editing

**Pattern:** Click any field to edit in-place. No "edit mode" toggle.

| Interaction    | Behavior                                 |
| -------------- | ---------------------------------------- |
| **Hover**      | Subtle highlight, cursor changes to text |
| **Click**      | Field becomes input, value selected      |
| **Type**       | Replace or edit value                    |
| **Enter/Tab**  | Save and move to next field              |
| **Escape**     | Cancel, restore original value           |
| **Click away** | Save current value                       |

**Entity Autocomplete (Company, Job Title):**

- Typing searches existing entities
- Dropdown shows matches with create option
- Selecting existing entity creates/updates relation
- Selecting "Create new" prompts confirmation

```
┌─────────────────────────────────────┐
│ Company: [Acme C|                 ] │
├─────────────────────────────────────┤
│ 🏢 Acme Corp                        │
│ 🏢 Acme Industries                  │
│ ─────────────────────────────────── │
│ + Create "Acme C" as new company    │
└─────────────────────────────────────┘
```

#### Form Validation

| Timing    | Usage                  | Example                |
| --------- | ---------------------- | ---------------------- |
| On blur   | Field-level validation | Email format check     |
| On submit | Full form validation   | Required field check   |
| Real-time | Critical fields only   | Duplicate name warning |

**Error Display:**

- Inline error below field (not tooltip)
- Red border on invalid field
- Error message in plain language
- Focus moves to first error on submit

```
┌─────────────────────────────────────┐
│ Email: [not-an-email              ] │
│ ⚠ Please enter a valid email        │
└─────────────────────────────────────┘
```

#### Required vs Optional Fields

- **No asterisks** — Mark optional fields instead ("optional" label)
- Most fields optional (system infers, user corrects)
- Required fields: Contact name only for manual creation
- Import: No required fields (accept partial data)

---

### Navigation Patterns

#### Three-State Navigation (Hybrid Design)

| State               | Purpose             | Entry                         | Exit                     |
| ------------------- | ------------------- | ----------------------------- | ------------------------ |
| **Command Palette** | Fast retrieval      | `Cmd+K` anywhere              | `Esc` or select result   |
| **Graph/List View** | Browse and discover | Home view or back             | Select entity or `Cmd+K` |
| **Detail View**     | Deep context        | Select from graph/list/search | Back button or `Esc`     |

**Transitions:**
| From | To | Animation | Duration |
|---|---|---|---|
| Any | Command Palette | Fade in overlay | 150ms |
| Command Palette | Detail | Slide right | 200ms |
| Graph/List | Detail | Slide right | 200ms |
| Detail | Graph/List | Slide left | 200ms |
| Detail | Graph (focused) | Slide left + center node | 250ms |

#### Breadcrumb & Back Navigation

- **Back button** always visible in detail view
- **Breadcrumb** shows path: Home > Company > Contact
- **Escape key** goes back one level
- **Browser-style** navigation history (back/forward work)

#### View Persistence

- Last selected view (Graph/List/Dashboard) persisted
- Scroll position restored when returning
- Filter states preserved per session
- Search history available in Command Palette

---

### Modal & Overlay Patterns

#### Modal Types

| Type                | Usage                      | Close Behavior                          |
| ------------------- | -------------------------- | --------------------------------------- |
| **Dialog**          | Confirmations, small forms | Esc, click outside, X button            |
| **Sheet**           | Detail panels, settings    | Esc, click outside, X button            |
| **Command Palette** | Search and navigation      | Esc, select item, click outside         |
| **Alert**           | Destructive confirmations  | Explicit button only (no click-outside) |

#### Modal Guidelines

- **Focus trap** — Tab cycles within modal
- **Restore focus** — Return focus to trigger element on close
- **Scroll lock** — Page behind modal doesn't scroll
- **Escape to close** — Always works except for alerts
- **Max width** — Dialogs: 500px, Sheets: 400px, Command Palette: 600px

#### Destructive Action Confirmation

```
┌─────────────────────────────────────────────────┐
│ Delete Contact                                  │
├─────────────────────────────────────────────────┤
│ Are you sure you want to delete John Smith?     │
│                                                 │
│ This will also remove:                          │
│ • 3 email addresses                             │
│ • 2 phone numbers                               │
│ • 5 relationship connections                    │
│                                                 │
│ This action can be undone for 30 days.          │
│                                                 │
│ [Cancel]                     [Delete Contact]   │
└─────────────────────────────────────────────────┘
```

**Rules:**

- Show what will be affected
- Mention undo availability
- Destructive button on right, styled as destructive
- Require explicit click (no Enter shortcut)

---

### Empty & Loading States

#### Empty States

| Context               | Message                           | Action                                        |
| --------------------- | --------------------------------- | --------------------------------------------- |
| **First launch**      | "Welcome to PersonalFlow"         | Connect Gmail / Import Contacts / Start Empty |
| **No search results** | "No contacts found for '[query]'" | "Explore network?" or "Create contact?"       |
| **Empty graph**       | "Your network will appear here"   | "Import contacts to see your graph"           |
| **No suggestions**    | "No new suggestions"              | "Connect Gmail to discover contacts"          |
| **Empty timeline**    | "No interactions yet"             | "Add a note to start tracking"                |

**Empty State Pattern:**

```
┌─────────────────────────────────────────────────┐
│                                                 │
│              [Illustration]                     │
│                                                 │
│         Your network will appear here           │
│                                                 │
│    Import contacts to see your relationship     │
│           graph come to life.                   │
│                                                 │
│        [Connect Gmail] [Import CSV]             │
│                                                 │
└─────────────────────────────────────────────────┘
```

**Small Network Adaptation (< 50 contacts):**

- Show relationship health instead of network complexity
- Emphasize follow-up suggestions
- "Add more contacts" prompts available but not pushy

#### Loading States

| Context         | Pattern                     | Duration Threshold |
| --------------- | --------------------------- | ------------------ |
| Page navigation | Instant (prefetch)          | N/A                |
| Search results  | Skeleton in results area    | > 100ms            |
| Contact card    | Skeleton avatar + lines     | > 200ms            |
| Graph render    | Progressive node appearance | > 500ms            |
| Import          | Full progress modal         | Any                |

**Skeleton Pattern:**

- Match exact layout of content
- Subtle pulse animation
- No text placeholders (just shapes)

---

### Search & Filter Patterns

#### Command Palette (Cmd+K)

**Sections:**

1. Recent (last 5 accessed contacts)
2. Results (contacts + companies matching query)
3. Actions (Create Contact, Settings, etc.)

**Result Display:**

- Avatar + Name + Company + Role
- Last interaction date
- Connection count badge
- Keyboard navigable (↑↓ to select, Enter to open)

**Recency Weighting:**

- Recently accessed contacts boosted
- Recent searches shown as suggestions
- "Last interaction: X days ago" visible

#### List Filtering

| Filter Type        | UI Pattern                                  | Persistence           |
| ------------------ | ------------------------------------------- | --------------------- |
| Quick filters      | Toggle buttons (All / Contacts / Companies) | Session               |
| Search within list | Search input above list                     | Cleared on navigation |
| Advanced filters   | Dropdown panel                              | Saved to smart list   |

**Filter Visibility:**

- Active filters shown as removable chips
- "Clear all" when filters active
- Filter count in toggle button

---

### Trust & Privacy Patterns

#### Privacy Indicators

| Location        | Indicator               | Purpose                   |
| --------------- | ----------------------- | ------------------------- |
| Command Palette | "🔒 Local search"       | Confirm search is local   |
| AI insights     | "🔒 Processed locally"  | Confirm AI runs on device |
| Settings        | "🔒 Encrypted database" | Confirm data protection   |
| Timeline items  | Provenance badge        | Show data source          |

#### Consent Dialogs

**Pattern:**

- Plain language (no legal jargon)
- Bullet points for what will be accessed
- Clear "You can" section showing user control
- Audit log mention
- Cancel always available

**Integration Consent Flow:**

1. User initiates connection
2. Consent dialog explains access
3. OAuth/permission prompt (system)
4. Success confirmation with audit info
5. Settings shows connected status

#### Data Provenance

Every piece of data shows its source:
| Source | Badge | Color |
|---|---|---|
| Gmail import | "From Gmail" | Blue |
| Mac Contacts | "From Contacts" | Green |
| CSV import | "From CSV" | Amber |
| Manual entry | "Manual" | Gray |
| AI suggested | "AI Suggested" | Purple (with confidence) |

---

### Error & Recovery Patterns

#### Error Types & Handling

| Error Type            | Display                 | Recovery                                 |
| --------------------- | ----------------------- | ---------------------------------------- |
| **Network error**     | Toast + retry           | "Retry" button, auto-retry in background |
| **Validation error**  | Inline on field         | Fix and resubmit                         |
| **Permission denied** | Dialog with explanation | Link to System Preferences               |
| **Import error**      | Summary with details    | "Import valid rows" option               |
| **Sync conflict**     | Merge dialog            | Choose version or merge                  |

#### Error Messages

**Principles:**

- Say what happened (not technical details)
- Say what user can do
- Offer recovery action
- Never blame the user

**Pattern:**

```
┌─────────────────────────────────────────────────┐
│ ⚠ Couldn't connect to Gmail                     │
│                                                 │
│ We couldn't reach Gmail. This might be a        │
│ temporary network issue.                        │
│                                                 │
│ [Try Again]  [Continue Offline]                 │
└─────────────────────────────────────────────────┘
```

#### Graceful Degradation

| Feature      | Without Network         | Without Permissions           |
| ------------ | ----------------------- | ----------------------------- |
| Search       | Works (local)           | Works                         |
| Graph        | Works (local)           | Works                         |
| Gmail sync   | Queued                  | Disabled with explanation     |
| Mac Contacts | Queued                  | Disabled with permission link |
| AI features  | Works (Transformers.js) | Works                         |

---

### Keyboard Navigation Patterns

#### Global Shortcuts

| Shortcut      | Action                  | Context           |
| ------------- | ----------------------- | ----------------- |
| `Cmd+K`       | Open Command Palette    | Global            |
| `Cmd+Z`       | Undo last action        | Global            |
| `Cmd+Shift+Z` | Redo                    | Global            |
| `Cmd+,`       | Open Settings           | Global            |
| `Cmd+N`       | Create new contact      | Global            |
| `Esc`         | Close/Back              | Context-dependent |
| `?`           | Show keyboard shortcuts | Global            |

#### Focus Management

- **Visible focus ring** on all interactive elements
- **Logical tab order** following visual layout
- **Skip to main content** link (hidden until focused)
- **Focus restoration** after modal close
- **Arrow keys** for list/menu navigation

#### Screen Reader Support

- **Landmarks** for main regions (nav, main, complementary)
- **Live regions** for status updates (`aria-live="polite"`)
- **Descriptive labels** for icon-only buttons
- **State announcements** for loading, success, error

## Responsive Design & Accessibility

### Responsive Strategy

#### Desktop-First Approach

PersonalFlow is a **desktop Electron application**, not a responsive web app. The responsive strategy focuses on:

1. **Window resizing** — Graceful adaptation from minimum (1024×700) to maximum (4K displays)
2. **Display density** — Support for standard and HiDPI/Retina displays
3. **Multi-monitor** — Proper behavior when moving between displays

**Not in scope:** Mobile phones, tablets, or mobile browsers. Cross-platform mobile is a Vision-tier feature (FR64).

#### Window Size Strategy

| Window Size                 | Layout Behavior                                         | Use Case                   |
| --------------------------- | ------------------------------------------------------- | -------------------------- |
| **Minimum (1024×700)**      | Sidebar collapses to icons, single-column content       | Small laptop, split-screen |
| **Standard (1280×800)**     | Full sidebar (240px), content area, no detail panel     | Typical laptop             |
| **Comfortable (1440×900+)** | Full sidebar, content area, optional detail panel       | External monitor           |
| **Large (1920×1080+)**      | Full sidebar, expanded content, persistent detail panel | Desktop setup              |
| **4K (2560×1440+)**         | Same as Large with more content visible                 | High-resolution display    |

#### Layout Adaptations

**Sidebar Behavior:**
| Window Width | Sidebar State |
|---|---|
| < 1100px | Collapsed (64px icons only), expand on hover |
| 1100-1400px | Narrow (200px), full labels |
| > 1400px | Standard (240px), full labels |

**Content Area Behavior:**
| Window Width | Content Layout |
|---|---|
| < 1200px | Single column, detail view replaces list |
| 1200-1600px | List + detail panel (slide-in) |
| > 1600px | List + persistent detail panel |

**Graph View Behavior:**
| Window Width | Graph Layout |
|---|---|
| < 1200px | Full-screen graph, filters in dropdown |
| 1200-1600px | Graph + collapsible sidebar |
| > 1600px | Graph + persistent entity sidebar |

---

### Breakpoint Strategy

#### Tailwind CSS v4 Breakpoints

Using Tailwind's default breakpoints, adapted for desktop context:

| Breakpoint | Width  | PersonalFlow Usage                       |
| ---------- | ------ | ---------------------------------------- |
| `sm`       | 640px  | Not used (below minimum)                 |
| `md`       | 768px  | Not used (below minimum)                 |
| `lg`       | 1024px | **Minimum window size** — compact layout |
| `xl`       | 1280px | **Standard layout** — sidebar visible    |
| `2xl`      | 1536px | **Expanded layout** — detail panel       |

#### Custom Application Breakpoints

```css
/* Application-specific breakpoints */
--breakpoint-compact: 1024px; /* Minimum supported */
--breakpoint-standard: 1280px; /* Sidebar visible */
--breakpoint-comfortable: 1440px; /* Detail panel available */
--breakpoint-expanded: 1680px; /* Persistent detail panel */
```

#### Implementation Pattern

```typescript
// Use Tailwind responsive classes
<div className="lg:w-64 xl:w-72 2xl:w-80">
  {/* Sidebar content */}
</div>

// Or CSS custom properties for complex logic
const sidebarWidth = windowWidth < 1100 ? 64 : windowWidth < 1400 ? 200 : 240;
```

---

### Accessibility Strategy

#### WCAG 2.1 AA Compliance

PersonalFlow targets **WCAG 2.1 Level AA** compliance, as specified in NFR-A1. This is the industry standard for professional software and covers:

- Color contrast requirements
- Keyboard accessibility
- Screen reader support
- Focus management
- Reduced motion support

**Why AA (not AAA):**

- AA is achievable without compromising information density
- AAA contrast requirements would limit the color palette significantly
- AA meets legal and professional accessibility standards

#### Accessibility Requirements by Category

##### Perceivable (WCAG 2.1 Principle 1)

| Requirement                   | Standard          | PersonalFlow Implementation               |
| ----------------------------- | ----------------- | ----------------------------------------- |
| **Color contrast (text)**     | 4.5:1 minimum     | All text meets 7:1 target                 |
| **Color contrast (UI)**       | 3:1 minimum       | Interactive elements meet 4.5:1           |
| **Non-text contrast**         | 3:1 minimum       | Icons, focus rings, borders               |
| **Don't rely on color alone** | Required          | Icons + color for status (✓ green, ✗ red) |
| **Text resizing**             | 200% without loss | Tested with system font scaling           |
| **Images of text**            | Avoided           | No text in images                         |

##### Operable (WCAG 2.1 Principle 2)

| Requirement             | Standard                         | PersonalFlow Implementation          |
| ----------------------- | -------------------------------- | ------------------------------------ |
| **Keyboard accessible** | All functionality                | Every action reachable via keyboard  |
| **No keyboard traps**   | Required                         | Tab cycles through, Esc exits modals |
| **Skip to content**     | Required                         | Skip link (visible on focus)         |
| **Focus visible**       | Required                         | 2px ring with offset on all elements |
| **Focus order**         | Logical                          | Left-to-right, top-to-bottom         |
| **Target size**         | 44×44px minimum                  | All clickable targets meet minimum   |
| **Motion**              | Respect `prefers-reduced-motion` | All animations disabled when set     |

##### Understandable (WCAG 2.1 Principle 3)

| Requirement              | Standard               | PersonalFlow Implementation         |
| ------------------------ | ---------------------- | ----------------------------------- |
| **Language**             | Page language declared | `<html lang="en">`                  |
| **Predictable**          | Consistent navigation  | Same patterns throughout app        |
| **Input assistance**     | Error prevention       | Validation messages, undo support   |
| **Labels**               | Inputs labeled         | All form fields have visible labels |
| **Error identification** | Clear error messages   | Inline errors with recovery actions |

##### Robust (WCAG 2.1 Principle 4)

| Requirement           | Standard            | PersonalFlow Implementation       |
| --------------------- | ------------------- | --------------------------------- |
| **Valid HTML**        | Required            | Semantic HTML5 elements           |
| **Name, Role, Value** | Programmatic        | ARIA attributes on custom widgets |
| **Status messages**   | `aria-live` regions | Toast notifications, sync status  |

#### Specific Accessibility Implementations

##### Keyboard Navigation

| Context         | Keys        | Behavior                     |
| --------------- | ----------- | ---------------------------- |
| **Global**      | `Cmd+K`     | Open Command Palette         |
| **Global**      | `Cmd+Z`     | Undo                         |
| **Global**      | `Esc`       | Close modal / Go back        |
| **Lists**       | `↑↓`        | Navigate items               |
| **Lists**       | `Enter`     | Select item                  |
| **Graph**       | `Tab`       | Cycle through nodes          |
| **Graph**       | `Enter`     | Select focused node          |
| **Modals**      | `Tab`       | Cycle within modal (trapped) |
| **Inline Edit** | `Enter/Tab` | Save and move                |
| **Inline Edit** | `Esc`       | Cancel edit                  |

##### Screen Reader Support

**ARIA Landmarks:**

```html
<nav role="navigation" aria-label="Main navigation">
  <main role="main" aria-label="Contact list">
    <aside role="complementary" aria-label="Contact details"></aside>
  </main>
</nav>
```

**Live Regions:**

```html
<!-- For status updates -->
<div aria-live="polite" aria-atomic="true">
  {/* "Contact saved" announcements */}
</div>

<!-- For errors -->
<div role="alert" aria-live="assertive">{/* Error messages */}</div>
```

**Custom Widgets:**

```html
<!-- Command Palette -->
<div role="combobox" aria-haspopup="listbox" aria-expanded="true">
  <input aria-autocomplete="list" />
  <ul role="listbox">
    <li role="option" aria-selected="true">Result 1</li>
  </ul>
</div>

<!-- Graph Node -->
<div
  role="button"
  aria-label="John Smith, CTO at DataFlow, 3 connections"
></div>
```

##### Reduced Motion

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

**Framer Motion integration:**

```typescript
const prefersReducedMotion = window.matchMedia(
  '(prefers-reduced-motion: reduce)'
).matches;

const variants = prefersReducedMotion
  ? { initial: {}, animate: {}, exit: {} }
  : { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } };
```

##### High Contrast Mode

Support for `prefers-contrast: more`:

- Increase border visibility
- Use solid fills instead of subtle backgrounds
- Ensure all interactive elements have visible boundaries

```css
@media (prefers-contrast: more) {
  .card {
    border: 2px solid var(--foreground);
  }
  .button-ghost {
    border: 1px solid currentColor;
  }
}
```

---

### Testing Strategy

#### Automated Accessibility Testing

| Tool                       | Purpose                      | Integration              |
| -------------------------- | ---------------------------- | ------------------------ |
| **@axe-core/react**        | Runtime accessibility checks | Development mode overlay |
| **eslint-plugin-jsx-a11y** | Lint-time accessibility      | ESLint config            |
| **jest-axe**               | Unit test accessibility      | Test suite               |
| **Playwright**             | E2E accessibility testing    | CI pipeline              |

**Vitest Integration:**

```typescript
import { axe, toHaveNoViolations } from 'jest-axe';

expect.extend(toHaveNoViolations);

test('ContactCard has no accessibility violations', async () => {
  const { container } = render(<ContactCard contact={mockContact} />);
  const results = await axe(container);
  expect(results).toHaveNoViolations();
});
```

#### Manual Testing Checklist

**Keyboard Testing:**

- [ ] All interactive elements reachable via Tab
- [ ] Focus order matches visual order
- [ ] No keyboard traps
- [ ] Escape closes modals/overlays
- [ ] Enter activates buttons/links
- [ ] Arrow keys navigate lists/menus

**Screen Reader Testing (VoiceOver on macOS):**

- [ ] Page landmarks announced
- [ ] Buttons/links have accessible names
- [ ] Form labels associated with inputs
- [ ] Status changes announced
- [ ] Error messages announced immediately
- [ ] Graph nodes navigable and described

**Visual Testing:**

- [ ] Zoom to 200% without horizontal scroll
- [ ] High contrast mode readable
- [ ] Reduced motion respects preference
- [ ] Focus indicators visible
- [ ] Color is not only indicator

#### Device Testing Matrix

| Platform            | Display             | Priority |
| ------------------- | ------------------- | -------- |
| macOS 14 (Sonoma)   | Standard (1440×900) | P0       |
| macOS 14 (Sonoma)   | Retina (2880×1800)  | P0       |
| macOS 12 (Monterey) | Standard            | P1       |
| Windows 11          | 1920×1080           | P1       |
| Windows 11          | 4K (3840×2160)      | P2       |
| Windows 10          | 1920×1080           | P2       |

---

### Implementation Guidelines

#### Responsive Development

**Use Relative Units:**

```css
/* ✓ Preferred */
font-size: 0.875rem; /* 14px at default */
padding: 1rem; /* 16px at default */
width: 15rem; /* 240px at default */

/* ✗ Avoid for flexible layouts */
font-size: 14px;
padding: 16px;
```

**Tailwind Responsive Classes:**

```tsx
// Sidebar that collapses on narrow windows
<aside className="w-16 lg:w-60 xl:w-72 transition-width">

// Content that adapts
<main className="ml-16 lg:ml-60 xl:ml-72">

// Grid that reflows
<div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-4">
```

**Window Size Hook:**

```typescript
function useWindowSize() {
  const [size, setSize] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });

  useEffect(() => {
    const handleResize = () =>
      setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return {
    ...size,
    isCompact: size.width < 1100,
    isStandard: size.width >= 1100 && size.width < 1440,
    isComfortable: size.width >= 1440 && size.width < 1680,
    isExpanded: size.width >= 1680,
  };
}
```

#### Accessibility Development

**Semantic HTML First:**

```tsx
// ✓ Semantic
<button onClick={handleClick}>Save</button>
<nav aria-label="Main navigation">{/* ... */}</nav>
<main>{/* ... */}</main>

// ✗ Avoid
<div onClick={handleClick}>Save</div>
<div className="nav">{/* ... */}</div>
<div className="main">{/* ... */}</div>
```

**ARIA When Needed:**

```tsx
// Icon-only button needs label
<button aria-label="Close dialog">
  <XIcon />
</button>

// Custom widget needs role
<div role="listbox" aria-label="Search results">
  <div role="option" aria-selected={selected}>Result 1</div>
</div>

// Live region for status
<div aria-live="polite" className="sr-only">
  {statusMessage}
</div>
```

**Focus Management:**

```tsx
// Auto-focus first input in modal
useEffect(() => {
  if (isOpen) {
    inputRef.current?.focus();
  }
}, [isOpen]);

// Restore focus after modal closes
const previousFocus = useRef<HTMLElement | null>(null);

useEffect(() => {
  if (isOpen) {
    previousFocus.current = document.activeElement as HTMLElement;
  } else {
    previousFocus.current?.focus();
  }
}, [isOpen]);
```

**Screen Reader Only Text:**

```tsx
// Visually hidden but accessible
<span className="sr-only">3 connections</span>

// Tailwind class
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border-width: 0;
}
```

#### Component Accessibility Checklist

For each custom component, verify:

- [ ] **Focusable** — Can receive keyboard focus
- [ ] **Labeled** — Has accessible name (visible or aria-label)
- [ ] **Role** — Has appropriate ARIA role if not semantic HTML
- [ ] **State** — Communicates state (expanded, selected, disabled)
- [ ] **Keyboard** — Responds to expected keys
- [ ] **Contrast** — Meets 4.5:1 for text, 3:1 for UI
- [ ] **Motion** — Respects reduced motion preference
