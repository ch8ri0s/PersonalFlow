# PersonalFLOW -- Executive PRD

**Version**: 0.2.0 | **Author**: Olivier | **Date**: 2026-01-28

---

## Vision

PersonalFLOW is a **privacy-focused desktop application** for graph-intelligent relationship management. Built on a Knowledge Graph-first architecture, it stores all data locally as entities and relationships -- giving professionals a compounding professional memory that grows more valuable over time.

The core insight: traditional contact managers degrade as contacts go stale. PersonalFLOW inverts this -- career histories are preserved, relationship chains accumulate, and hidden network paths emerge. The product becomes more insightful at 6 months than at 1 month.

## Target Users

| Persona | Need | Graph Size |
|---------|------|------------|
| **Solo professionals** (consultants, freelancers) | Effortless contact discovery, meeting prep | 100+ entities |
| **Business development leads** | Career history tracking, relationship context | 500+ entities |
| **Privacy-conscious professionals** (legal, healthcare) | Local-first encrypted data, no cloud dependency | 300+ entities |
| **Power networkers** (founders, investors) | Multi-degree network traversal, hidden connections | 1,000+ entities |

## Key Differentiators

1. **Knowledge Graph architecture** -- 3 tables (entities, relations, observations) replace 15+ relational tables. Any entity connects to any other through typed, directed relationships.
2. **Local-first AI** -- Transformers.js runs entity extraction, embeddings, and duplicate detection entirely on-device. Zero cloud dependency for core features.
3. **Privacy by design** -- Encrypted SQLite, local key management, no telemetry, no mandatory account. All cloud integrations are optional and explicitly user-initiated.
4. **Compounding professional memory** -- Career histories, relationship chains, and network patterns accumulate over time, enabling multi-degree path discovery that flat contact stores cannot perform.
5. **AI-queryable graph (Vision)** -- MCP server integration exposes the Knowledge Graph to any LLM client with granular access controls.

## Core Features (MVP -- v1.0 GA)

- **Knowledge Graph CRUD** -- Contacts, companies, emails, phones, meetings as entities with full relationship modeling
- **Contact management** -- Create, edit, merge, deduplicate with AI-assisted detection (>90% accuracy target)
- **Career history tracking** -- Timeline of job history across companies via manual entry + Gmail-inferred company associations
- **Company intelligence** -- Automatic extraction, classification, and contact-company linking
- **Gmail integration** -- OAuth discovery of contacts from email headers, email-to-contact linking
- **Search** -- Full-text and semantic search across the entire Knowledge Graph (<1s target)
- **Multi-degree network traversal** -- "Who connects to this company?" through 2nd/3rd-degree relationships
- **Data export** -- Full graph export in vCard and CSV formats
- **Settings and privacy** -- Encrypted SQLite, consent management, audit logging, zero cloud dependency
- **Auto-update** -- electron-updater via GitHub Releases for macOS and Windows

## Growth Features (Post-MVP, sequenced)

| Priority | Feature | Target Window |
|----------|---------|---------------|
| G1 | Mac Contacts one-way import | 3-month milestone |
| G2 | Profile change detection (job moves) | 3-month milestone |
| G3 | Calendar integration (meeting history) | 3-month milestone |
| G4 | CSV bulk import/export | 3-9 months |
| G5 | Relationship strength and recency scoring | 3-9 months |
| G6 | Relationship timeline | 3-9 months |
| G7 | Basic network visualization | 3-9 months |
| G8 | Mac Contacts bidirectional sync | 9+ months |
| G9 | Email content to company inference (Growth AI) | 9+ months |
| G10 | LinkedIn profile enhancement | 9+ months |

## Architecture Summary

- **Stack**: Electron 38 | React 19 | TypeScript 5.x | SQLite (KG) | Tailwind CSS v4 | Vite 7
- **Database**: 3 core tables (entities, relations, observations) with 11 critical indexes
- **Services**: 7 core service facades, 20+ specialized services, 7 unified IPC handlers, 150+ channels
- **AI**: Xenova/flan-t5-base (text generation) + Xenova/all-MiniLM-L6-v2 (384-dim embeddings), provider fallback Ollama to Transformers.js
- **Platforms**: macOS 12+ (primary), Windows 10+ (secondary). No Linux.

## Roadmap

| Phase | Scope | Milestone |
|-------|-------|-----------|
| **MVP** (v1.0 GA) | KG core, contact management, Gmail, search, AI, export, auto-update | Ship reliable v1.0 |
| **Growth** (3 months) | Mac Contacts import, change detection, calendar integration | G1-G3 |
| **Growth** (3-9 months) | CSV import, relationship scoring, timeline, network view | G4-G7 |
| **Growth** (9+ months) | Bidirectional sync, Growth AI, LinkedIn enrichment | G8-G10 |
| **Vision** (12+ months) | MCP server, cross-device sync, relationship intelligence, full graph viz, team graphs | Protocol-agnostic AI integration |

## Success Metrics

| Metric | Target |
|--------|--------|
| Modal load time | <200ms |
| Semantic search | <1s |
| Graph traversal (10K entities) | <3s |
| Graph traversal (50K entities) | <5s |
| Entity extraction accuracy | >90% |
| Duplicate detection precision | >85% |
| Duplicate rate | <5% |
| Active graph users | 3+ graph operations/week |

## Privacy and Compliance

- **Local-first**: All data resides on-device. Zero data leaves without explicit user action.
- **Encryption**: SQLite encrypted via better-sqlite3-multiple-ciphers with local key management (keytar).
- **GDPR/nLPD aligned**: Right of access, rectification, deletion, portability, consent management, and audit logging built as product features.
- **AI governance**: All AI suggestions are user-reviewable, never auto-applied. Clearly labeled as "suggested" or "inferred."
- **Integration boundaries**: Gmail (read-only headers), Mac Contacts (explicit consent per direction), MCP (field-level access controls), LinkedIn (user-initiated per contact). All revocable and audit-logged.

---

*Sourced from detailed PRD (2026-01-28). Full requirements: `_bmad-output/planning-artifacts/prd.md`*
