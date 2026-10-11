---
stepsCompleted:
  - step-01-init
  - step-02-discovery
  - step-03-success
  - step-04-journeys
  - step-05-domain
  - step-06-innovation
  - step-07-project-type
  - step-08-scoping
  - step-09-functional
  - step-10-nonfunctional
  - step-11-polish
  - step-12-complete
inputDocuments:
  - docs/00-vision/product-vision.md
  - docs/00-vision/personas.md
  - docs/01-roadmap/epic-map.md
  - docs/02-epics/00-overview.md
  - docs/project-overview.md
workflowType: 'prd'
documentCounts:
  visionDocs: 2
  roadmapDocs: 1
  architectureDocs: 1
  overviewDocs: 1
  totalLoaded: 5
classification:
  projectType: Desktop Knowledge Graph Platform (Electron)
  domain: Local-First Graph-Intelligent Relationship Management
  complexity: High (brownfield-incremental PRD scope)
  projectContext: brownfield
---

# Product Requirements Document - PersonalFlow

**Author:** Olivier
**Date:** 2026-01-28

## Success Criteria

### User Success

- **Relationship Memory**: Users can trace a contact's job history across companies and retrieve connections from years ago without manual record-keeping
- **Relationship Awareness**: Users know not just _who_ they know, but _how strong_ the relationship is and _when they last interacted_ — recency and strength are surfaced, not buried
- **Prep Enablement**: Users who previously didn't prepare for meetings now have full relationship context accessible within 3 interactions (clicks/searches) — PersonalFlow makes preparation effortless, not just faster
- **Contact Graph Depth**: Active users reach 100+ entities within the first month (entry), 500+ with relationships mapped (power), 1,000+ (enterprise)
- **Active Graph Engagement**: Adoption measured not just by entity count but by behavioral signal — "active graph users" perform 3+ graph operations (search, create relationship, add observation) per week
- **Change Awareness**: Users are proactively notified when contacts change jobs, update phone numbers, or move companies — without manual checking
- **Effortless Retrieval**: Any contact, company, or relationship found in under 3 seconds through search or graph traversal
- **Data Flow Auditability**: Users can see exactly what data synced, where it went, and when — full transparency over all data movements
- **Data Portability**: Users can export their complete graph in standard formats (vCard, CSV) at any time — no lock-in
- **Compounding Value**: The product becomes more insightful at 6 months than at 1 month — career histories, relationship patterns, and network evolution accumulate in the graph, creating professional memory that no other tool preserves

### Business Success

- **Adoption Tiers**:
  - Entry: 100+ contacts in graph (solo professionals, selective users)
  - Power: 500+ contacts with relationships mapped (networkers, consultants)
  - Enterprise: 1,000+ contacts with company intelligence active (sales leaders)
- **Engagement Metric**: Active graph users (3+ graph operations/week) as the primary behavioral adoption signal, complementing entity count
- **Retention Signal**: Users who return weekly to check relationship updates or add new contacts
- **3-Month Milestone**: Mac Contacts one-way import live, with change detection surfacing profile updates; career history manually buildable and Gmail-inferred from company domains
- **12-Month Milestone**: MCP server integration shipping — PersonalFlow queryable from any LLM client as a relationship knowledge base, with protocol-agnostic integration layer to hedge against protocol evolution
- **Community Signal**: Open-source engagement (stars, forks, issues) indicating developer interest in the KG-first approach

### Technical Success

- **Performance**: <200ms modal load, <3s full graph traversal for 10,000+ entities, <5s for 50,000+ entities, <1s semantic search
- **Sync Reliability**: Mac Contacts one-way import with zero data loss at 3 months; bidirectional write-back with explicit user consent, conflict resolution, and blast-radius protection at later Growth phase
- **KG Integrity**: <5% duplicate rate across contact base, entity resolution accuracy >90%
- **Graph Completeness**: Split metric — auto-relationships (email, phone, company) for data hygiene + meaningful relationships (interactions, introductions, shared history) for user value. Target: >1 meaningful relationship per entity beyond auto-generated ones
- **Privacy Guarantee**: Zero data leaves the device unless user explicitly enables a cloud integration (Gmail, Mac Contacts, future MCP). MCP access requires explicit consent, granular field/contact-level controls, and full audit logging
- **AI Quality**: Entity extraction accuracy >90%, embedding-based duplicate detection precision >85%
- **MCP Compliance**: Full MCP server spec compliance with protocol-agnostic integration layer. Queryable by Claude Desktop, Cursor, and other MCP clients. Field-level and contact-level access controls. Trust boundary explicitly managed — MCP access must feel as secure as the app itself
- **Data Portability**: Full export in vCard, CSV at any time — users own their data unconditionally

### Measurable Outcomes

| Metric                           | Target                                                   | Measurement                                 |
| -------------------------------- | -------------------------------------------------------- | ------------------------------------------- |
| Contact graph depth (entry)      | 100+ entities per active user                            | KG entity count                             |
| Contact graph depth (power)      | 500+ entities with relationships                         | KG entity + relation count                  |
| Contact graph depth (enterprise) | 1,000+ entities                                          | KG entity count                             |
| Active graph users               | 3+ graph operations/week                                 | Local activity tracking (opt-in)            |
| Graph completeness (auto)        | >3 auto-relationships per entity                         | Avg auto-relations per entity               |
| Graph completeness (meaningful)  | >1 meaningful relationship per entity                    | Avg meaningful relations per entity         |
| Career history depth             | >20% of contacts have 2+ company associations by month 6 | KG relation count per contact-company pairs |
| Graph value over time            | Monthly active queries increase month-over-month         | Query log analysis                          |
| Duplicate rate                   | <5%                                                      | Automated dedup scan                        |
| Context accessibility            | Full relationship context in <3 interactions             | UX testing                                  |
| Modal load time                  | <200ms                                                   | Performance monitoring                      |
| Search latency                   | <1s semantic, <200ms text                                | Query timing                                |
| Graph traversal (10K)            | <3s                                                      | Performance benchmarks                      |
| Graph traversal (50K)            | <5s                                                      | Performance benchmarks                      |
| Sync accuracy                    | Zero data loss, full audit trail                         | Integration tests + audit log               |
| Entity extraction                | >90% accuracy                                            | AI evaluation                               |
| MCP query response               | <2s for relationship queries                             | MCP server benchmarks                       |

## Product Scope

### MVP - Minimum Viable Product

- **Knowledge Graph core**: Contacts, companies, emails, phones as entities with full relationship modeling
- **Contact management**: Create, edit, merge, deduplicate contacts with AI-assisted detection
- **Career history tracking**: Timeline of a contact's job history across companies — the core "aha" moment. MVP data sources: manual entry + Gmail-inferred company associations from email domains. Automatic population expands with Growth integrations
- **Company intelligence**: Automatic company extraction, classification, contact-company linking
- **Gmail integration**: OAuth discovery of contacts from email, email-to-contact linking
- **Search**: Text and semantic search across the full Knowledge Graph
- **Local AI**: Transformers.js entity extraction, embeddings, duplicate detection — all on-device
- **Data export**: Full graph export in vCard and CSV formats at any time
- **Settings & privacy**: Encrypted SQLite, user consent management, zero cloud dependency for core

### Growth Features (Post-MVP)

- **Mac Contacts one-way import**: Import from Apple Contacts with change detection (3-month milestone)
- **Mac Contacts bidirectional sync**: Write-back to Apple Contacts with explicit user consent, conflict resolution, and blast-radius protection (later Growth, requires extensive testing)
- **Profile change detection**: Surface job changes, company moves, contact info updates proactively
- **Relationship strength & recency**: Score relationships by interaction frequency, surface "losing touch" warnings
- **CSV bulk import/export**: Large-scale contact migration with intelligent field mapping
- **Relationship timeline**: Visual history of interactions with any contact or company
- **Calendar integration**: Meeting history linked to contacts for recency tracking and prep context
- **Basic network view**: "Show me who connects to this company" — graph made tangible
- **LinkedIn profile enhancement**: Enrich contact and company profiles with publicly available LinkedIn data — job titles, companies, career history

### Vision (Future — 12 months)

- **MCP server integration**: PersonalFlow as an MCP server with protocol-agnostic integration layer, granular access controls, explicit consent model, and full audit logging — any LLM client can query your relationship graph ("Who's my strongest connection at Stripe?", "Who changed jobs this month?")
- **Cross-device sync**: Phone contacts bidirectional sync (Android after Mac)
- **Relationship intelligence**: AI-powered suggestions ("You haven't talked to Sarah in 90 days", "3 of your contacts just joined the same company")
- **Full network visualization**: Interactive Knowledge Graph explorer showing relationship clusters and hidden connections
- **Team/shared graphs**: Optional shared relationship graphs for teams with privacy controls and cross-team queries

## User Journeys

### Journey 1: Léa's First Hour (Solo Professional — Onboarding)

**Opening Scene:**

Léa is a freelance UX consultant with 127 client contacts scattered across Apple Contacts, Gmail, and a half-abandoned Notion table. She just lost a potential project because she forgot she already knew someone at the company. She Googles "private contact manager no subscription" and finds PersonalFlow.

**Rising Action:**

Minute 0 — Léa downloads PersonalFlow. No account creation, no cloud signup. The app opens to a clean, empty graph with a single prompt: "Connect Gmail to discover your contacts, or add them manually."

Minute 2 — She connects Gmail. OAuth flow, one click. PersonalFlow begins extracting contacts from her email history. A progress indicator shows entities appearing: "89 contacts discovered... 34 companies identified... 4 potential duplicates found."

Minute 8 — Import complete. Léa's graph has 89 contacts, 34 companies, and 200+ relationships — all auto-generated from email domains and communication patterns. She didn't type a word.

Minute 12 — Léa has a prospect meeting tomorrow with TechCorp. She searches "TechCorp." The graph shows: 2 contacts there, both discovered from email threads. One is Pierre (from a conference last year), the other is a procurement contact from an old thread. She clicks Pierre's profile and sees the full email history timeline.

**Climax:**

Minute 15 — Léa realizes she just prepared for tomorrow's meeting in under a minute. She knows who she knows at TechCorp, when they last communicated, and through which email threads. Last week, this prep would have meant digging through Gmail search, checking LinkedIn, and scanning her Notion table — if she'd bothered at all. The aha moment landed in the first hour, not the first week.

**Resolution:**

Over the following days, Léa reviews the 4 duplicates (merges 3), manually enriches her top 15 clients with career history and notes, and adds contacts that weren't in Gmail. But the hook was set in the first 15 minutes. PersonalFlow proved its value before she invested any manual effort.

**Requirements revealed:** Zero-friction onboarding, Gmail import with entity extraction (<10 min for 100+ contacts), immediate search on imported data, AI duplicate detection, progressive enrichment, first aha moment within 15 minutes.

---

### Journey 2: Alex's Monday Morning (Power User — Meeting Prep)

**Opening Scene:**

Alex is a BD lead at a SaaS startup. He has 1,400 contacts in PersonalFlow after 3 months of use. It's Monday 8am. He has 6 meetings this week. He opens PersonalFlow with coffee in hand.

**Rising Action:**

Alex checks his calendar (outside PersonalFlow) and sees Tuesday's prospect meeting: DataFlow Inc. He switches to PersonalFlow and searches "DataFlow Inc."

The graph shows: Alex has 2 contacts at DataFlow. One is Ravi — PersonalFlow's career history shows Ravi was at CloudCo until 2025 (where Alex also worked), then moved to DataFlow as CTO 8 months ago. The other contact connected through an intro last year, with 3 email exchanges over the past month.

Alex searches his Wednesday meeting: investor Sarah Chen. Career history shows she moved from Sequoia to a new fund 6 months ago. PersonalFlow flagged this change when he entered it. The graph shows 4 shared connections between Alex and Sarah's network.

He searches Thursday's partner meeting: IntegrationHub. The relationship timeline shows 14 emails over 6 months, a meeting noted in October, and a contract discussion in December.

Alex spends 15 minutes total searching 5 companies. No calendar integration needed — just search, read, prepare.

**Climax:**

During the Tuesday prospect call, Alex casually mentions: "I think you work with Ravi — we were at CloudCo together." The prospect's eyes light up. "You know Ravi? He's our CTO." The meeting shifts from cold pitch to warm conversation. Alex didn't spend hours researching. He searched one company name and the graph gave him the connection.

**Resolution:**

Alex's weekly routine is now: check calendar, search each company in PersonalFlow, walk into every meeting with context. His close rate has improved because he never walks in cold. The graph does the remembering — he does the connecting.

**Requirements revealed:** Company search with contact + relationship context (MVP), career history tracking with change detection (MVP manual/Gmail-inferred, Growth automatic), relationship timeline, network overlap visualization, no calendar integration dependency for core meeting prep.

---

### Journey 3: Sarah's Trust Test (Privacy-Conscious — Trust Building)

**Opening Scene:**

Dr. Sarah is a healthcare attorney who manages referral relationships with 340 physicians, hospital administrators, and legal colleagues. She's been burned before — a cloud-based CRM was breached. A colleague mentions PersonalFlow. Sarah is skeptical but intrigued by "local-first, encrypted, no cloud."

**Rising Action:**

Sarah downloads PersonalFlow. First thing she checks: where is the data stored? The settings panel shows the exact SQLite database path on her machine. Encrypted. No account creation. No telemetry. No "sign in with Google." She exhales slightly.

She tests with low-stakes contacts first. Manually adds 20 colleagues — no Gmail connection, no sync. She adds career histories, professional notes, relationship context. The experience is manual but private. She feels in control.

After a week, she considers connecting Gmail. PersonalFlow shows an explicit consent screen: "Gmail integration will read email headers to discover contacts. Email content is processed locally and never stored. You can revoke access at any time." She sees an audit log option. She enables Gmail — for her professional email only.

**Climax:**

Sarah needs to check whether she has any contacts at a hospital involved in a sensitive case. She searches in PersonalFlow. The answer appears instantly — she has 3 contacts there, with full relationship context. She realizes: if this data were in the cloud, she'd have a conflict-of-interest disclosure problem. Because it's local, she's the only one who knows. The privacy isn't a feature. It's what makes the tool _usable_ for her.

**Resolution:**

Sarah now has 280 contacts in PersonalFlow. She never connected Mac Contacts — she doesn't trust iCloud sync with this data. She uses PersonalFlow as a sealed vault with intelligence. Her trust was earned through transparency, not marketing.

**Requirements revealed:** Visible data storage location, encrypted SQLite with visible status, no mandatory account or cloud, granular integration consent (per-service, per-scope), audit log for all data flows, full functionality without cloud, explicit consent screens with plain language, revocable access, no telemetry without opt-in.

---

### Journey 4: Marcus Discovers Hidden Connections (Consultant — Graph Intelligence)

**Opening Scene:**

Marcus is a management consultant who has been using PersonalFlow for 4 months. His graph has 620 entities with rich relationship data. He's preparing a proposal for a digital transformation project at NovaParts, a manufacturing company. He doesn't think he knows anyone there.

**Rising Action:**

Marcus searches "NovaParts" in PersonalFlow. No direct contacts. In a traditional CRM, this is a dead end.

But Marcus clicks "explore network" on NovaParts. The graph traversal searches 2nd-degree connections.

**Path 1 (MVP-compatible):** His former colleague Thomas left his previous firm 8 months ago. PersonalFlow tracked the career change through a manual entry Marcus made when Thomas announced his move on LinkedIn. Thomas's new company is a key supplier to NovaParts — Thomas mentioned this in an email. Marcus sees: "You → Thomas (former colleague) → SupplierCo (Thomas's current company) → NovaParts (client relationship)." A warm path through career history.

**Path 2 (Growth-dependent):** His contact Isabelle, a supply chain consultant, has worked with NovaParts on projects. At MVP, this connection is invisible — it lives in email body content that mentions NovaParts, not in email domain headers. PersonalFlow's MVP domain extraction knows Isabelle works at ConsultingFirm.com but doesn't yet parse email content to infer client relationships. This path will emerge when Growth-level email content analysis ships — or if Marcus manually adds the observation.

**Climax:**

Marcus calls Thomas. "Congrats on the new role — I see your company supplies NovaParts. Any chance you could introduce me to their CTO?" Thomas does. Marcus walks into the NovaParts pitch with a warm introduction and insider context. He wins the project.

Later, he manually adds a note to Isabelle's profile: "Has worked with NovaParts on supply chain projects." The graph now shows both paths. When Growth-level AI ships, these connections will be discovered automatically.

**Resolution:**

Marcus realizes this was impossible with his old contact management. The Knowledge Graph found a path through career history that he couldn't have traced manually. And he sees the compounding promise: as the AI improves, more hidden connections will surface without manual entry. Four months of graph building paid for itself in one deal.

**Requirements revealed:** Multi-degree network traversal (MVP), career history as connection discovery mechanism (MVP), email domain → company mapping (MVP AI), email content → company inference (Growth AI — distinct capability), manual observation as bridge until AI matures, "explore network" action, relationship chain visualization, progressive AI capability.

---

### Journey Requirements Summary

| Capability                            | Léa         | Alex         | Sarah       | Marcus      | Scope  |
| ------------------------------------- | ----------- | ------------ | ----------- | ----------- | ------ |
| Zero-friction onboarding              | **Primary** |              |             |             | MVP    |
| Gmail import + entity extraction      | **Primary** |              | Secondary   |             | MVP    |
| AI duplicate detection                | **Primary** |              |             |             | MVP    |
| Company search + context              | Secondary   | **Primary**  | **Primary** | **Primary** | MVP    |
| Career history tracking               | Secondary   | **Primary**  |             | **Primary** | MVP    |
| Manual enrichment (notes, history)    | Secondary   |              | **Primary** | Secondary   | MVP    |
| Privacy controls + audit              |             |              | **Primary** |             | MVP    |
| Consent-based integrations            |             |              | **Primary** |             | MVP    |
| Network traversal (multi-degree)      |             | Secondary    |             | **Primary** | MVP    |
| Graph exploration ("explore network") |             |              |             | **Primary** | MVP    |
| Data portability (export)             |             |              | Secondary   |             | MVP    |
| Change detection (job moves)          |             | **Primary**  |             | Secondary   | Growth |
| Relationship timeline                 |             | **Primary**  |             | Secondary   | Growth |
| Relationship strength/recency         |             | Secondary    |             |             | Growth |
| Email content → company inference     |             |              |             | Secondary   | Growth |
| Calendar integration                  |             | Nice-to-have |             |             | Growth |

**AI capability levels:**

- **MVP**: Email domain → company mapping (sender@acme.com → works at Acme Corp)
- **Growth**: Email content → company association (email body mentions "NovaParts project" → has worked with NovaParts)

## Domain-Specific Requirements

### Privacy by Design (GDPR & nLPD Aligned)

PersonalFlow implements core privacy rights as product features, aligned with GDPR (EU) and nLPD (Swiss Federal Act on Data Protection) principles. While the household exemption may apply for personal use, the product supports these rights regardless of usage context — ensuring readiness for personal, professional, and future organizational use.

**Supported Privacy Rights:**

| Right                           | Implementation                                                                                                                            | Scope |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| **Right of Access**             | Users can view all data stored about any entity, including metadata, relationships, and observations                                      | MVP   |
| **Right to Rectification**      | Full edit capability on all entity data, career history, and relationships                                                                | MVP   |
| **Right to Deletion**           | Complete entity removal including all relationships, observations, and associated data. Cascading deletion ensures no orphaned references | MVP   |
| **Right to Data Portability**   | Full export in vCard, CSV formats. Graph export preserving relationships                                                                  | MVP   |
| **Right to Consent Management** | Per-integration consent (Gmail, Mac Contacts, LinkedIn, MCP), revocable at any time, with plain-language explanations                     | MVP   |
| **Right to Information**        | Audit log showing all data flows — what synced, where, when                                                                               | MVP   |

**Privacy Principles Applied:**

- **Data Minimization**: Only data necessary for relationship management is collected. Gmail import reads headers, not email bodies (at MVP). LinkedIn enhancement reads only the specific profile requested by the user — no network crawling, no bulk discovery, no contact list access. No behavioral tracking or profiling beyond explicit user actions
- **Purpose Limitation**: Data is used solely for contact and relationship management. No advertising, no data selling, no third-party sharing
- **Storage Limitation**: All data local by default. Users control retention — no automatic cloud backup, no server-side copies
- **Integrity & Confidentiality**: Encrypted SQLite (better-sqlite3-multiple-ciphers), local key management via keytar, no plaintext storage of sensitive data

### Local-First Technical Constraints

- All AI inference runs on-device (Transformers.js) — no cloud AI dependency for core features
- Performance must be maintained with local-only resources (no server-side processing)
- Offline functionality — core features work without internet connection
- Database encryption with local key management (keytar)
- No mandatory network connectivity for any core feature
- All cloud integrations (Gmail, Mac Contacts, LinkedIn, MCP) are optional and explicitly user-initiated

### AI Governance

- AI suggestions (duplicates, entity extraction, company inference) are always user-reviewable — never auto-applied without confirmation
- Two distinct AI capability levels clearly communicated:
  - **MVP**: Email domain → company mapping, entity extraction from structured data, embedding-based similarity
  - **Growth**: Email content inference, relationship strength scoring, proactive intelligence
- AI accuracy targets are measurable and testable (>90% entity extraction, >85% duplicate detection)
- Provider fallback chain: Ollama → Transformers.js — graceful degradation if preferred provider unavailable
- No AI-generated data is presented as fact — always labeled as "suggested" or "inferred" with confidence indicators where applicable

### Integration Boundaries

| Integration                    | Access Level                             | Data Flow                                             | User Control                                                                  |
| ------------------------------ | ---------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------- |
| **Gmail**                      | Read-only email headers                  | One-way into KG                                       | OAuth consent, revocable, audit logged                                        |
| **Mac Contacts**               | Read (Growth), Read/Write (later Growth) | One-way import (Growth G1), bidirectional (Growth G8) | Explicit consent per direction, conflict resolution, blast-radius protection  |
| **MCP Server**                 | Queryable API (Vision)                   | Read-only from KG to LLM client                       | Field-level and contact-level access controls, explicit consent, audit logged |
| **Data Export**                | Full graph access                        | Out of KG to files                                    | User-initiated, standard formats (vCard, CSV)                                 |
| **LinkedIn** (public profiles) | Read-only public data                    | One-way into KG (enrichment)                          | User-initiated per contact, no bulk scraping, audit logged                    |

### Risk Mitigations

| Risk                                            | Mitigation                                                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **Bidirectional sync corrupts native contacts** | Write-back only with explicit consent, conflict resolution UI, pre-sync backup, blast-radius protection |
| **Encryption key loss**                         | Key recovery documentation, warning on first setup, backup guidance                                     |
| **MCP exposes sensitive data to LLM client**    | Granular access controls, explicit consent, audit log, trust boundary documentation                     |
| **Gmail OAuth token compromise**                | Token stored locally via keytar, scoped to minimum permissions, revocable from Google account           |
| **Database corruption**                         | WAL mode for crash resilience, periodic integrity checks, export-as-backup guidance                     |

> See also: [Innovation Risk Mitigation](#risk-mitigation) for AI accuracy and competitive risks, and [Project Scoping Risk Strategy](#risk-mitigation-strategy) for technical, market, and resource risks.

## Innovation & Novel Patterns

> **Technical precision note:** "Knowledge Graph" is used as user-facing terminology throughout this document. The technical implementation is a graph-modeled entity store with multi-degree traversal on SQLite (an adjacency list model with typed relationships).

### Detected Innovation Areas

**1. Knowledge Graph as CRM Foundation**

PersonalFlow replaces the traditional relational CRM schema (15-50 tables) with a 3-table graph-modeled entity store: entities, relations, observations. Every data type — contacts, companies, emails, phones, meetings, settings — is an entity with typed, directed relationships. This is a structural innovation that eliminates data silos, prevents duplication at the schema level, and enables relationship discovery that relational CRMs cannot perform.

No mainstream CRM uses this architecture. Traditional CRMs model contacts, companies, and deals as separate tables with foreign keys. PersonalFlow models them as nodes in a graph — making it possible to traverse from any entity to any other through relationship chains, regardless of type. Multi-degree traversal ("show me everyone who connects to NovaParts through 2nd-degree relationships") is a graph query that flat entity stores (Airtable, Notion, HubSpot) cannot perform.

**2. Graph-Native Intelligence (Local-First AI)**

PersonalFlow combines three capabilities that don't typically coexist:

- **On-device ML** (Transformers.js with Flan-T5 and MiniLM) for entity extraction, embeddings, and semantic search
- **Knowledge Graph** for relationship modeling and multi-degree traversal
- **Desktop-only execution** with zero cloud dependency

The durable moat is not local AI itself — on-device models will become table stakes as Apple Intelligence, Gemini Nano, and Windows Copilot mature. The moat is the **Knowledge Graph that AI operates on**. Any future local model can run inference, but it won't have your relationship graph. PersonalFlow's data structure is the defensible asset; AI is the intelligence layer that makes it valuable. Neither alone is sufficient.

**AI Capability Tiers:**

- **MVP AI**: Entity extraction from structured email headers, embedding-based duplicate detection, email domain → company mapping. Narrow, well-bounded tasks where small models achieve >90% accuracy.
- **Growth AI**: Email content inference (company associations from email body), relationship strength scoring, proactive intelligence. Broader tasks requiring more sophisticated models or larger context windows.

The provider fallback chain (Ollama → Transformers.js) absorbs better local models as they arrive. The architecture is model-agnostic — the graph query interface stays stable regardless of which AI provider operates on it.

**3. Professional Memory That Compounds**

PersonalFlow delivers value on two distinct curves:

- **Immediate value** (minutes): Gmail import populates the graph with contacts, companies, and relationships in under 10 minutes. Users search and find context within their first hour (Léa's journey).
- **Compounding value** (months): Career histories, relationship chains, and network patterns accumulate over time. At month 4, the graph reveals multi-degree paths (Marcus's journey) that were structurally impossible at month 1. The intelligence emerges from accumulated relationship data, not just more rows.

Traditional contact managers degrade over time — contacts go stale, job titles become outdated. PersonalFlow inverts this: career histories are preserved (not overwritten), relationship chains accumulate, and network patterns emerge. The product becomes more valuable at 6 months than at 1 month.

**Testable compounding metric:** Novel multi-degree paths discoverable per month, beyond what entity count growth alone predicts. If path discovery increases faster than entity count, that's intelligence compounding.

**MVP honesty:** At MVP, compounding value requires partially manual input (career history entries, observation notes) supplemented by Gmail domain inference. The full compounding engine — automatic change detection, Mac Contacts sync, calendar integration — arrives with Growth features.

**4. AI-Queryable Relationship Graph (MCP as First Protocol)**

The vision is not "MCP integration" — it's making personal relationship data programmable and accessible to any AI agent. MCP is the first protocol target; the strategy is protocol-agnostic.

PersonalFlow as an MCP server exposes the Knowledge Graph as a queryable API — accessible from Claude Desktop, Cursor, or any MCP-compatible LLM client. This turns a desktop CRM into a **personal relationship knowledge base** that any AI can consult.

**MCP Usage Sketch:** David asks Claude Desktop: "Who do I know at Acme Corp?" Claude queries PersonalFlow's MCP server. The response returns 3 contacts with relationship context, career history, and last interaction date — all from local data, no cloud round-trip. David follows up: "Which of them changed jobs recently?" Claude queries again. PersonalFlow's graph answers in <2 seconds.

If MCP evolves or a competing protocol emerges, PersonalFlow's relationship query interface stays the same — only the transport layer changes. The defensible asset is the queryable graph, not the protocol.

### Market Context & Competitive Landscape

**Competitive Positioning: Ownership vs. Rental** — PersonalFlow does not compete with cloud CRMs on feature count. It competes on data ownership and graph intelligence. Cloud CRMs rent you access to your own contact data inside their infrastructure. PersonalFlow gives you a Knowledge Graph you own, enriched by AI you control, exportable at any time. The competitive axis is: who owns the professional memory?

**Data Portability Note:** vCard/CSV export preserves entities but not graph relationships. The non-portable graph (relationship chains, career histories, multi-degree paths) is the durable moat. Portability ensures trust and no lock-in at the entity level — but the graph intelligence is what makes switching costly by value, not by restriction.

| Competitor       | Architecture            | AI                             | Privacy                    | Graph   | MCP              |
| ---------------- | ----------------------- | ------------------------------ | -------------------------- | ------- | ---------------- |
| **HubSpot**      | Cloud relational        | Cloud AI                       | Cloud-only                 | No      | No               |
| **Salesforce**   | Cloud relational        | Einstein (cloud)               | Cloud-only                 | No      | No               |
| **Monica CRM**   | Self-hosted relational  | None                           | Self-hosted                | No      | No               |
| **Dex**          | Cloud relational        | Cloud AI                       | Cloud-only                 | No      | No               |
| **Clay**         | Cloud relational        | Cloud AI enrichment            | Cloud-only                 | No      | No               |
| **PersonalFlow** | **Local KG (3 tables)** | **Local AI (Transformers.js)** | **Local-first, encrypted** | **Yes** | **Yes (Vision)** |

### Validation Approach

| Innovation                | Validation Method                                                 | Success Signal                                                                                 |
| ------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| KG as CRM foundation      | User adoption of graph features (explore network, career history) | >30% of active users use multi-degree traversal within 3 months                                |
| Graph-native intelligence | Entity extraction accuracy benchmarks, user trust surveys         | >90% extraction accuracy, >80% user trust score                                                |
| Compounding value         | Novel multi-degree paths per month vs. entity count growth        | Path discovery rate exceeds entity growth rate for 6+ months                                   |
| AI-queryable graph        | Developer adoption, query volume                                  | Preliminary target: >100 MCP queries/week per active MCP user (to be validated when MCP ships) |

### Risk Mitigation

| Innovation Risk                                                 | Mitigation                                                                                                                                                                                                      |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| KG is too abstract for mainstream users                         | Progressive disclosure — surface graph value through familiar UI (search, contact cards) without requiring users to understand graph concepts                                                                   |
| Local AI accuracy insufficient                                  | Scoped to narrow, well-bounded tasks. Fallback chain (Ollama → Transformers.js). User-reviewable suggestions. Accuracy monitoring. Model upgrade path                                                           |
| Local AI becomes table stakes                                   | The graph is the moat, not the AI. PersonalFlow is architectured to absorb better local models as they arrive. Competitive advantage shifts to graph data density                                               |
| Compounding value takes too long                                | Dual value curve: immediate value from import (15 minutes), compounding value over months. Full compounding engine arrives with Growth features                                                                 |
| MCP protocol evolves or fragments                               | Protocol-agnostic integration layer. Relationship query interface decoupled from transport. First protocol target is MCP; additional protocols addable                                                          |
| Privacy positioning limits growth                               | Privacy is the product, not a constraint — it enables use cases (Sarah's journey) that cloud CRMs cannot serve                                                                                                  |
| SQLite graph hits scale ceiling                                 | Performance target: <5s traversal at 50K entities. Scale evaluation triggered if users consistently exceed 50K. Embedded graph engine migration evaluated if needed                                             |
| Competitor launches local KG CRM                                | First-mover advantage in graph data density. Compounding value means early adopters have relationship depth competitors can't replicate                                                                         |
| LinkedIn restricts data access (anti-scraping, API limitations) | User-initiated per-contact enrichment only. No bulk access. Architecture evaluates compliant access methods (manual entry, official API if available). Feature deferred or descoped if no compliant path exists |

## Desktop App Specific Requirements

### Project-Type Overview

PersonalFlow is an Electron-based desktop Knowledge Graph platform targeting **macOS and Windows** — no Linux support in scope. The application follows a local-first architecture where all data resides on the user's machine, with selective connectivity for Gmail OAuth, calendar integration, and optional AI provider access (Ollama). The desktop form factor is a deliberate architectural choice: it enables direct SQLite access, keytar credential storage, and local AI inference without cloud intermediaries.

### Platform Support

**Supported Platforms:**

- **macOS** (primary development platform): macOS 12 Monterey and later. Code-signed and notarized for Gatekeeper. Native keytar integration for credential storage. Mac Contacts API access for contact sync (Growth).
- **Windows**: Windows 10 (version 1903+) and later. Code-signed via Authenticode. Windows Credential Store via keytar. Native installer (NSIS or MSI).
- **Linux**: Not in scope. No build targets, no testing, no support.

**Platform-Specific Considerations:**

- Electron 38 provides the cross-platform runtime. Platform differences are isolated to: credential storage (keytar backends), file paths (app data directories), auto-update mechanisms, and native integrations (Mac Contacts is macOS-only).
- Calendar integration scope varies by platform: macOS Calendar (EventKit) is native; Windows calendar integration requires evaluation (Outlook COM/Graph API or cross-platform approach via CalDAV).

### System Integration

PersonalFlow integrates with the host OS and external services at defined boundaries:

| Integration                       | Platform        | Scope Tier                                             | Direction              | Description                                                                  |
| --------------------------------- | --------------- | ------------------------------------------------------ | ---------------------- | ---------------------------------------------------------------------------- |
| **keytar** (OS credential store)  | macOS + Windows | MVP                                                    | Read/Write             | Secure storage for OAuth tokens, encryption keys                             |
| **Gmail OAuth 2.0**               | Cross-platform  | MVP                                                    | Inbound (import)       | Email metadata import, contact extraction, domain inference                  |
| **Mac Contacts** (CNContactStore) | macOS only      | Growth (3-month: one-way import; later: bidirectional) | Import → Bidirectional | Contact sync with native address book                                        |
| **Calendar**                      | macOS + Windows | Growth                                                 | Inbound                | Meeting history import for relationship context and interaction tracking     |
| **Ollama** (local LLM)            | Cross-platform  | MVP (optional)                                         | Local API              | Enhanced entity extraction, content inference when available                 |
| **GitHub Releases**               | Cross-platform  | MVP                                                    | Inbound                | Auto-update distribution channel                                             |
| **LinkedIn** (public profiles)    | Cross-platform  | Growth                                                 | Inbound (enrichment)   | User-initiated contact/company profile enhancement from public LinkedIn data |
| **MCP Server**                    | Cross-platform  | Vision                                                 | Outbound (expose)      | Expose Knowledge Graph as queryable API for LLM clients                      |

**Calendar Integration (newly scoped):** Calendar data enriches relationship context by providing meeting history — who the user meets, how often, and when they last met. This feeds directly into relationship strength scoring and interaction recency signals. Implementation approach to be determined during architecture (native API per platform vs. CalDAV vs. ICS file import).

### Update Strategy

**Current state:** Auto-update via `electron-updater` using GitHub Releases is nearly functional — this is MVP scope, expected to be operational at v1.0 GA.

**Update Architecture:**

- **Distribution**: GitHub Releases (public). Signed release artifacts per platform.
- **Update mechanism**: `electron-updater` with `autoUpdater` — checks for updates on app launch, user-initiated check, and periodic background checks.
- **Update flow**: Download in background → notify user → install on next restart (no forced restarts).
- **Rollback**: Users can download any previous version from GitHub Releases. No built-in rollback mechanism at MVP.
- **Update channel**: Single stable channel at MVP. Beta channel considered for Growth.

**Release cadence:** Not prescribed in PRD — determined by development velocity. Semantic versioning (currently v1.0.5).

### Offline Capabilities

PersonalFlow is **offline-first by design** — the core value proposition (Knowledge Graph, search, relationship traversal, contact management) works without any network connectivity.

**Fully offline:**

- All Knowledge Graph operations (CRUD on entities, relations, observations)
- Full-text and semantic search (embeddings stored locally in SQLite)
- Graph traversal and network visualization
- Contact creation, editing, merging, deduplication
- Career history tracking and observation management
- Local AI inference via Transformers.js (bundled models)
- Data export (vCard, CSV)

**Requires connectivity:**

- Gmail OAuth authentication and email import
- Mac Contacts sync (local API, but requires initial permission)
- Calendar integration
- Ollama API access (localhost, but requires Ollama running)
- Auto-update checks and downloads
- Contact enhancement capabilities — enrichment features that leverage external data sources for augmenting contact profiles

**Connectivity model:** Graceful degradation. Features requiring connectivity are disabled with clear UI indication when offline. No data loss or corruption on connectivity change. Sync operations resume when connectivity is restored.

### Implementation Considerations

- **Electron process architecture**: Main process owns SQLite database, AI inference, and all IPC handlers. Renderer process is a pure React SPA communicating exclusively through IPC channels. Preload script exposes a typed API surface — no direct `remote` module usage.
- **Database location**: SQLite database stored in Electron's `app.getPath('userData')` — platform-appropriate app data directory. Encrypted at rest via `better-sqlite3-multiple-ciphers`.
- **Memory management**: Transformers.js models loaded lazily and cached. Large graph traversals paginated. Virtual scrolling for list views. Monitor Electron's per-process memory limits.
- **Native module rebuilding**: `better-sqlite3-multiple-ciphers`, `keytar`, and `onnxruntime-node` require native compilation per platform. Managed via `electron-rebuild` in CI/CD pipeline.

## Project Scoping & Phased Development

### MVP Strategy & Philosophy

**MVP Approach:** Problem-Solving MVP (brownfield polish)

PersonalFlow is not a greenfield MVP — it's a v1.0.5 brownfield codebase with 1,196 source files, 7 service facades, 20+ specialized services, and a functional Knowledge Graph. The MVP strategy is **polish and ship**: stabilize what exists, close the remaining gaps, and deliver a reliable v1.0 GA release.

The core value proposition — graph-intelligent relationship management with local-first privacy — is already implemented. The MVP boundary is defined by what must work _reliably_ before the product can be trusted with a user's professional memory.

**Resource Reality:** Solo developer project. This fundamentally shapes scoping:

- Growth features are sequenced, not parallelized — one at a time
- MVP scope must be ruthlessly minimal to reach GA
- Technical debt and stability take priority over new features
- Each Growth feature is a self-contained increment, shippable independently

### MVP Feature Set (Phase 1 — Ship v1.0 GA)

**Core User Journeys Supported:**

- Léa's First Hour (onboarding + Gmail import) — fully supported
- Alex's Monday Morning (search + career history + relationship context) — fully supported
- Sarah's Trust Test (privacy controls + audit + consent) — fully supported
- Marcus's Hidden Connections (Path 1: career history traversal) — fully supported at MVP; Path 2 (email content inference) deferred to Growth

**Must-Have Capabilities (ship-blocking):**

| Capability                                                       | Status            | Ship-Blocking Work                                                                     |
| ---------------------------------------------------------------- | ----------------- | -------------------------------------------------------------------------------------- |
| Knowledge Graph CRUD (entities, relations, observations)         | Implemented       | Graph update/delete propagation — ensure cascading changes are reliable and consistent |
| Contact management (create, edit, merge, dedup)                  | Implemented       | Polish, edge case testing                                                              |
| Career history tracking                                          | Implemented       | Confirm reliability of manual entry + Gmail-inferred company associations              |
| Company intelligence (extraction, classification, linking)       | Implemented       | Validate extraction accuracy meets >90% target                                         |
| Gmail OAuth integration                                          | Implemented       | Polish, error handling, token refresh reliability                                      |
| Text + semantic search                                           | Implemented       | Performance validation at scale targets                                                |
| Local AI (Transformers.js: entity extraction, embeddings, dedup) | Implemented       | Model loading reliability, memory management                                           |
| Data export (vCard, CSV)                                         | Implemented       | Validate completeness and format compliance                                            |
| Settings & privacy (encrypted SQLite, consent management)        | Implemented       | Audit log completeness, consent UI polish                                              |
| Auto-update (electron-updater + GitHub Releases)                 | Nearly functional | Complete and validate update flow end-to-end                                           |
| Graph update/delete propagation                                  | Partial           | **Primary technical risk** — cascading updates and deletes must be reliable before GA  |
| Multi-degree network traversal                                   | Implemented       | Performance testing, UI for "explore network"                                          |

**MVP Quality Bar:**

- All must-have capabilities working reliably on macOS and Windows
- Graph operations (create, update, delete) propagate correctly through all relationships
- Performance targets met: <200ms modal, <3s traversal at 10K entities, <1s search
- Zero data loss scenarios identified and mitigated
- Auto-update functional for both platforms

### Post-MVP Features

**Phase 2 — Growth (sequenced, one feature at a time):**

Ordered by user value and dependency chain:

| Priority | Feature                                       | Rationale                                                                                         | Dependencies                                    |
| -------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| G1       | Mac Contacts one-way import                   | 3-month milestone, Léa + Alex personas, expands graph breadth                                     | MVP stable, macOS native API                    |
| G2       | Profile change detection                      | Enables Alex's "change awareness" journey, surfaces job moves                                     | Mac Contacts import (data source)               |
| G3       | Calendar integration                          | Newly scoped — meeting history for relationship recency and prep context                          | MVP stable, platform API evaluation             |
| G4       | CSV bulk import/export                        | Migration path for users with existing contact databases                                          | MVP export working                              |
| G5       | Relationship strength & recency scoring       | Core differentiator — "losing touch" warnings, interaction frequency                              | Calendar integration (interaction data)         |
| G6       | Relationship timeline                         | Visual history of interactions per contact/company                                                | Calendar + Gmail data accumulated               |
| G7       | Basic network view                            | Graph made tangible — "who connects to this company" visualization                                | Network traversal stable at scale               |
| G8       | Mac Contacts bidirectional sync               | Write-back with consent, conflict resolution, blast-radius protection                             | One-way import proven stable, extensive testing |
| G9       | Email content → company inference (Growth AI) | Marcus's Path 2 — unlock hidden connections from email body                                       | MVP AI stable, Growth AI model evaluation       |
| G10      | LinkedIn profile enhancement                  | Enrich contact/company profiles with LinkedIn public data — job titles, companies, career history | MVP stable, contact/company entities reliable   |

**Solo developer sequencing note:** Each Growth feature is designed as an independent increment. G1-G3 are the 3-month target. G4-G7 fill the 3-to-9-month window. G8-G10 are higher-risk or external-dependency features requiring stability track record. FR57 (recent/frequent entities) and FR58 (bookmark paths) are convenience features that ship alongside any Growth milestone — no dedicated sequencing needed.

**Phase 3 — Vision (12+ months):**

| Feature                                  | Rationale                                                        | Prerequisites                            |
| ---------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------- |
| MCP server integration                   | 12-month milestone — PersonalFlow queryable by any LLM client    | MVP stable, protocol spec finalized      |
| Cross-device sync (Android)              | Expand beyond macOS ecosystem                                    | Mac Contacts bidirectional proven        |
| Relationship intelligence (proactive AI) | "You haven't talked to Sarah in 90 days" — AI-driven suggestions | Growth AI, relationship strength scoring |
| Full network visualization               | Interactive graph explorer with clusters and hidden connections  | Basic network view validated             |
| Team/shared graphs                       | Optional shared graphs with privacy controls                     | Full single-user experience proven       |

### Risk Mitigation Strategy

**Technical Risks:**

| Risk                                        | Severity                 | Mitigation                                                                                                                                                                                                   |
| ------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Graph update/delete propagation failures    | **High** (ship-blocking) | Comprehensive integration tests for cascading operations. Test: update company name → all linked contacts reflect change. Delete contact → all orphaned relations cleaned. This is the #1 priority before GA |
| Auto-update fails on one platform           | Medium                   | Test on both macOS and Windows. Fallback: manual download from GitHub Releases                                                                                                                               |
| SQLite performance degrades at scale        | Medium                   | Indexes already optimized (40+). Monitor at 10K, 25K, 50K entity thresholds. Evaluate if >50K reached                                                                                                        |
| Transformers.js model loading fails         | Medium                   | Fallback chain (Ollama → Transformers.js). Graceful degradation — AI features disabled, core CRUD unaffected                                                                                                 |
| Native module build failures cross-platform | Medium                   | CI/CD with electron-rebuild per platform. Pin native dependency versions                                                                                                                                     |

**Market Risks:**

| Risk                                                 | Mitigation                                                                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Users don't reach 100+ entity threshold              | Léa's journey designed for first-hour value. Gmail import is the primary onramp — minimize friction                |
| Privacy positioning is too niche                     | Privacy enables use cases (Sarah) that cloud CRMs can't serve. Market through differentiation, not limitation      |
| Solo developer velocity too slow for Growth features | Strict sequential prioritization. Each Growth feature is independently shippable. Cut scope before cutting quality |

**Resource Risks (solo developer):**

| Risk                                      | Mitigation                                                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Burnout or velocity drop                  | MVP scope is polish, not build. Growth features are sequential, not parallel. No artificial deadlines   |
| Critical bug in production with no backup | Auto-update enables rapid patch deployment. WAL mode prevents corruption. Export-as-backup for users    |
| Platform-specific issues double the work  | macOS is primary. Windows is tested but secondary. If platform issues arise, prioritize macOS stability |

## Functional Requirements

> **Capability Contract**: This FR list is binding. Every downstream activity — UX design, architecture, epic breakdown — is scoped to what's listed here. If a capability is not listed, it does not exist in the product unless explicitly added. FRs 1–46 define MVP. FRs 47–59 define Growth. FRs 60–64 define Vision. FRs 65–74 are cross-cutting (apply across all phases).

### Contact Management

- FR1: Users can create contacts with structured fields (name, title, company, notes) directly in the Knowledge Graph
- FR2: Users can edit any field on an existing contact entity
- FR3: Users can delete a contact, with all associated relationships, observations, and linked data cascading correctly — full graph propagation guaranteed
- FR4: Users can merge two or more duplicate contacts into a single entity, preserving the union of all relationships and observations
- FR5: Users can view AI-detected duplicate contacts and decide whether to merge, dismiss, or defer each suggestion
- FR6: Users can search for contacts by name, email, company, or any stored observation using text search
- FR7: Users can search for contacts using semantic (meaning-based) search across the full Knowledge Graph
- FR8: Users can view the complete profile of a contact including all relationships, career history, observations, linked entities, and most recent interaction date
- FR9: Users can undo a contact merge operation, restoring the original separate entities

### Company Intelligence

- FR10: The system can automatically extract and associate company entities from connected Gmail account data during import
- FR11: Users can create and edit company entities with structured fields
- FR12: Users can link contacts to companies with typed relationships (e.g., "works_at", "formerly_at")
- FR13: Users can view all contacts associated with a given company
- FR14: The system can classify companies by inferred attributes (industry, size category) when sufficient data is available — classification accuracy measured against manually labeled test set

### Career History & Relationship Context

- FR15: Users can record a contact's job history across multiple companies as a timeline of positions
- FR16: Users can view a contact's career history showing company transitions over time
- FR17: Users can add freeform observations (notes, context, meeting notes) to any entity
- FR18: Users can view all observations associated with a contact, company, or relationship
- FR19: Users can view the date of their most recent interaction with any contact

### Graph Intelligence & Network Traversal

- FR20: Users can traverse the Knowledge Graph to discover multi-degree connections between any two entities
- FR21: Users can explore a contact's or company's network to find indirect connections (2nd and 3rd degree)
- FR22: Users can view the relationship chain between themselves and any entity (e.g., "You → Thomas → SupplierCo → NovaParts")
- FR23: The system can present graph traversal results showing the path and relationship types between entities

### Gmail Integration

- FR24: Users can connect their Gmail account via OAuth to discover contacts from email history
- FR25: The system can discover contacts, companies, and relationships from connected Gmail account data
- FR26: Users can review and approve contacts discovered through Gmail import before they are added to the graph
- FR27: Users can revoke Gmail access at any time, with clear confirmation of what happens to already-imported data
- FR28: The system can refresh Gmail import to discover new contacts from recent emails

### Local AI & Intelligence

- FR29: The system can extract structured entities (contacts, companies) from email metadata using on-device AI
- FR30: The system can compute similarity between entities to enable semantic search and duplicate detection
- FR31: The system can detect potential duplicate contacts using similarity analysis
- FR32: The system can operate all AI features using bundled on-device models without any network connectivity
- FR33: The system can fall back between AI providers based on availability, ensuring AI features degrade gracefully
- FR34: All AI-generated suggestions require explicit user confirmation before being applied to the Knowledge Graph

### Privacy, Security & Consent

- FR35: Users can view exactly where their data is stored (database file path) from within the application
- FR36: Users can view encryption status of their data
- FR37: Users can manage consent per integration (Gmail, Mac Contacts, LinkedIn, future MCP) independently — enabling, disabling, or revoking each
- FR38: Users can view an audit log showing all data flow events (what synced, where, when) including AI processing operations
- FR39: Users can export their complete contact graph in standard formats including vCard and CSV — flat export preserves entities and attributes; graph relationships are not preserved in flat formats
- FR40: Users can use all core features (CRUD, search, graph traversal) without any network connectivity
- FR41: The system securely stores all data locally with encryption and manages credentials using the operating system's native secure storage
- FR42: Users can view recently created or modified entities

### Settings & Application

- FR43: Users can configure application preferences (language, display settings)
- FR44: Users can view and manage connected integrations from a central settings panel
- FR45: Users can manage user profile information
- FR46: The application can check for, download, and install updates — both automatically and via user-initiated check — notifying the user and applying on next restart

### Growth Capabilities (Post-MVP)

- FR47: Users can import contacts from Mac Contacts (macOS only) into the Knowledge Graph
- FR48: The system can detect changes in imported Mac Contacts (job changes, phone updates, company moves) and surface them to the user
- FR49: Users can import contacts from CSV files with intelligent field mapping
- FR50: Users can export contacts to CSV with configurable field selection
- FR51: Users can view meeting history linked to contacts from calendar data for relationship context
- FR52: Users can view a relationship strength score based on interaction frequency and recency
- FR53: Users can view a visual timeline of interactions with any contact or company
- FR54: Users can view a network visualization showing how contacts and companies are connected
- FR55: Users can write back changes to Mac Contacts with explicit consent and conflict resolution (bidirectional sync)
- FR56: The system can infer company associations from email body content (Growth AI capability)
- FR57: Users can access recently and frequently visited entities for faster navigation
- FR58: Users can save or bookmark discovered relationship paths for future reference
- FR59: Users can enhance contact and company profiles with publicly accessible LinkedIn profile data (no LinkedIn authentication required from the user), including current job title, company, professional summary, and career history

**Note:** Multi-select / batch operations on entities are deferred to Growth, arriving with CSV bulk import (FR49).

### Vision Capabilities (Future)

- FR60: External LLM clients can query PersonalFlow's Knowledge Graph through an MCP server interface with granular access controls
- FR61: Users can receive proactive AI-generated relationship suggestions (e.g., "You haven't contacted X in 90 days")
- FR62: Users can explore an interactive graph visualization showing relationship clusters and hidden connections
- FR63: Users can sync contacts bidirectionally with Android devices
- FR64: Teams can optionally share relationship graphs with privacy controls

### Cross-Cutting Capabilities (All Phases)

- FR65: Users can use the application without creating an account or providing personal information
- FR66: Users can view graph statistics including entity count, relationship count, and growth indicators
- FR67: The system does not collect or transmit usage telemetry unless the user explicitly opts in
- FR68: Users can view plain-language descriptions of what data each integration accesses before enabling it
- FR69: The system displays confidence indicators alongside AI-generated suggestions where applicable
- FR70: The system indicates connectivity status and which features require network access
- FR71: The system does not transmit data to advertising networks, behavioral profiling systems, or third parties — all data processing occurs locally for relationship management purposes only
- FR72: Users can monitor the progress of data import operations including entity count and completion status
- FR73: The application guides new users toward connecting Gmail or adding their first contact through a first-run onboarding experience
- FR74: Users can create a new entity directly from a search context when no existing match is found

## Non-Functional Requirements

### Performance

| Metric                         | Target               | Context                                                                      |
| ------------------------------ | -------------------- | ---------------------------------------------------------------------------- |
| Modal/dialog load time         | <200ms               | Contact profile, edit forms, merge UI — perceived as instant                 |
| Text search response           | <200ms               | Name, email, company search across full graph                                |
| Semantic search response       | <1s                  | Meaning-based search using similarity computation                            |
| Graph traversal (10K entities) | <3s                  | Multi-degree network exploration at power-user scale                         |
| Graph traversal (50K entities) | <5s                  | Enterprise-scale upper bound — triggers scale evaluation if exceeded         |
| Gmail import (100 contacts)    | <10 minutes          | Léa's first-hour journey — import must complete within the onboarding window |
| Entity CRUD operations         | <100ms               | Create, update, delete single entities — must feel instant                   |
| AI entity extraction           | <5s per batch        | On-device inference for entity extraction from email metadata                |
| AI duplicate detection scan    | <30s for 1K entities | Full-graph similarity scan for duplicate detection                           |
| Application cold start         | <5s to interactive   | From launch to usable UI, not counting model preloading                      |
| Application warm start         | <2s to interactive   | Subsequent launches with cached state                                        |

**Degradation policy:** If any operation exceeds 2x its target, display a progress indicator. No operation should block the UI thread — long-running operations (import, AI inference, graph traversal) run in background with progress feedback (FR71).

### Security & Privacy

- **NFR-S1**: All data at rest encrypted using SQLite encryption (AES-256 or equivalent)
- **NFR-S2**: Encryption keys managed through the operating system's native credential store — never stored in plaintext, never in application config files
- **NFR-S3**: OAuth tokens (Gmail) stored in OS credential store with scoped permissions — minimum necessary access
- **NFR-S4**: No data transmitted over the network unless the user has explicitly enabled a specific integration (Gmail, Mac Contacts, Calendar, LinkedIn)
- **NFR-S5**: All IPC communication between Electron main and renderer processes uses a typed, validated API surface — no arbitrary code execution via IPC
- **NFR-S6**: Preload script exposes only explicitly defined API methods — no `remote` module, no `nodeIntegration` in renderer
- **NFR-S7**: All user-provided input sanitized before database operations — no SQL injection vectors
- **NFR-S8**: Export files written to user-selected directories only — no writes to system directories or temp files containing sensitive data
- **NFR-S9**: Audit log (FR38) tamper-resistant — append-only within a session, visible to user, not editable by application logic
- **NFR-S10**: Privacy by Design: zero data collection by default. Every data flow requires explicit user action. Principle: "silent until activated."

### Data Integrity

- **NFR-D1**: Graph consistency — when an entity is updated, all dependent relationships, observations, and cached views reflect the change within the same transaction or operation cycle. No stale references.
- **NFR-D2**: Cascading delete — when an entity is deleted, all associated relationships, observations, and derived data are removed atomically. No orphaned records.
- **NFR-D3**: Merge atomicity — contact merge operations (FR4) are atomic. Either the merge completes fully or rolls back entirely. No partial merge states.
- **NFR-D4**: Undo merge integrity — undo merge (FR9) restores both original entities with all their pre-merge relationships and observations intact.
- **NFR-D5**: Import idempotency — re-running a Gmail import does not create duplicate entities for contacts already in the graph. Deduplication runs as part of import pipeline.
- **NFR-D6**: WAL mode enabled for crash resilience — database recovers to last consistent state after unexpected termination.
- **NFR-D7**: Duplicate rate <5% across the contact base — measured by automated dedup scan against the full graph.
- **NFR-D8**: Entity extraction accuracy >90% — measured against labeled test data for contact/company extraction from email metadata.
- **NFR-D9**: Duplicate detection precision >85% — measured by false-positive rate in similarity-based duplicate suggestions.

### Reliability

- **NFR-R1**: Application crash does not result in data loss — WAL mode, atomic transactions, and periodic integrity checks ensure recovery to last consistent state
- **NFR-R2**: Auto-update failure does not prevent application use — update mechanism is non-blocking; users can continue using current version if update fails
- **NFR-R3**: AI provider failure does not prevent core features — if AI models fail to load, CRUD, search (text-based), graph traversal, and export continue to function normally
- **NFR-R4**: Network connectivity loss does not interrupt active work — all in-progress operations on local data complete normally; only integration features (Gmail, sync) are affected
- **NFR-R5**: Database file corruption detected and reported — periodic integrity check on startup with clear user notification if issues found; export-as-backup guidance provided
- **NFR-R6**: Gmail OAuth token expiry handled gracefully — automatic refresh when possible, clear re-authentication prompt when not, no silent failure

### Scalability (Local Data)

PersonalFlow scales on a single machine, not across servers. Scalability means handling growing graph density without degradation.

| Entity Count       | Expected Profile               | Performance Target                                                            |
| ------------------ | ------------------------------ | ----------------------------------------------------------------------------- |
| 100 (entry)        | Solo professional, first month | All operations <100ms, traversal instant                                      |
| 500 (power)        | Networker, 3 months            | Search <200ms, traversal <1s                                                  |
| 1,000 (enterprise) | Sales leader, 6 months         | Search <500ms, traversal <2s                                                  |
| 10,000             | Heavy user, 12+ months         | Search <1s, traversal <3s                                                     |
| 50,000             | Upper bound target             | Search <1s, traversal <5s. If exceeded consistently, trigger scale evaluation |

- **NFR-SC1**: Search performance degrades linearly, not exponentially, with entity count
- **NFR-SC2**: Graph traversal depth (2nd, 3rd degree) is the primary scaling challenge — traversal algorithms must handle dense relationship graphs without combinatorial explosion
- **NFR-SC3**: Memory usage scales proportionally with loaded data — no unbounded memory growth during graph operations
- **NFR-SC4**: SQLite database file size remains manageable — target <500MB at 50K entities with embeddings

### Accessibility

- **NFR-A1**: Full keyboard navigation — all features accessible without mouse input. Tab order logical and consistent across all views
- **NFR-A2**: Screen reader compatibility — semantic HTML structure, ARIA labels on interactive elements, status announcements for async operations
- **NFR-A3**: Color contrast — text meets WCAG 2.1 AA contrast ratios (4.5:1 for normal text, 3:1 for large text)
- **NFR-A4**: Focus indicators — visible focus state on all interactive elements for keyboard users
- **NFR-A5**: No information conveyed by color alone — icons, labels, or patterns supplement color indicators (e.g., AI confidence not shown only as a color bar)

### Integration Reliability

- **NFR-I1**: Gmail OAuth flow completes within 30 seconds including browser redirect — timeout with clear error if exceeded
- **NFR-I2**: Gmail import is resumable — if interrupted (app crash, network loss), import can resume from last checkpoint without re-processing already-imported contacts
- **NFR-I3**: Mac Contacts import (Growth) performs pre-import validation — reports expected entity count and potential conflicts before committing
- **NFR-I4**: All integration errors produce user-readable error messages — no raw API errors, HTTP codes, or stack traces shown to users
- **NFR-I5**: Integration rate limiting — Gmail API calls respect Google's rate limits with automatic backoff. No user action required for rate limit handling
- **NFR-I6**: MCP server (Vision) responds to queries within <2s — latency budget: graph query <1s + serialization <500ms + transport <500ms

---

## Addendum — 2026-07-03 (Architecture-Remediation Program, Epics 50–59)

> Amendments PRD-A1..A3 from `implementation-readiness-report-2026-07-03.md`. The program's full requirement set (FR-AR1–51) lives in `epics.md`; this addendum extends the PRD capability contract only where the program exceeds it.

### New Growth capabilities

- **FR79 (Growth):** Users can sync their Microsoft 365 / Outlook contacts into the Knowledge Graph via Microsoft Graph **delta queries** (per-folder deltaLink, tombstones, resync-first). v1 is **read + tombstone handling only**; write-back to Outlook is a separately-consented, explicitly-scoped later increment. No EWS or Outlook-REST code paths (EWS blocking begins 2026-10-01). Integration boundary: read-only Graph `Contacts.Read` scope · one-way into KG · OAuth consent, revocable, audit-logged.
- **FR80 (Growth, EEA/CH only):** Users located in the EEA or Switzerland can connect LinkedIn's **Member Data Portability API (3rd Party)** to pull consented snapshots of their own connections (company + position) on a configurable cadence; snapshots are diffed **locally** into job-change suggestions (never silent edits). Consent lasts ≤1 year, is revocable, geo-gated, and audit-logged.

> **Numbering note (2026-07-23):** FR79/FR80 were originally drafted as FR75/FR76 in this addendum; renumbered to avoid a collision with Epic 29's pre-existing, shipped FR75 (multi-tier LLM provider abstraction) and FR76 (NL Knowledge Graph query) — see `epics/index.md`'s FR Namespacing Convention and `implementation-readiness-report-2026-07-23.md` Epic Coverage Validation, Check 4.

### Amendments to existing clauses

- **Data-minimization clause (LinkedIn):** amended from "no contact list access" to: no contact list access **except via the user's own consented, officially sanctioned data-portability API (FR80)** — scoped to the user's own connections, processed locally, revocable at any time. Scraping-based bulk discovery remains prohibited.
- **FR59 wording:** LinkedIn profile enhancement operates through **user-initiated capture in the user's own browser session** (Chrome extension and embedded profile tab) plus local AI extraction — per-profile, no bulk crawling, no credential storage; "no LinkedIn authentication required _from PersonalFLOW_" (the user's own session is used, never stored credentials).
- **FR61 (Vision → Growth pull-forward):** proactive relationship staleness suggestions ship earlier than the Vision phase via the Freshness Cockpit (Epic 55), scoped to verification staleness + interaction recency; the broader Vision intelligence scope is unchanged.
- **FR80 "never silent edits" (amended 2026-10-03, Evidence Ledger program, Epic 76):** "never silent" means automatic application of a DMA-observed job change is **off by default, enabled only by the user's explicit opt-in** (Settings → AI, "Apply what's verified"), **audited**, and **reversible** with one action. Without the opt-in, DMA snapshots still diff locally into job-change suggestions the user confirms. Geo-gating, consent lifetime and revocability are unchanged. See `epics-evidence-ledger.md` Stories 76.1–76.5.
