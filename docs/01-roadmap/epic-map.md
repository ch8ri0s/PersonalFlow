# PersonalFLOW -- Epic Map and Product Roadmap

**Version**: 0.2.0 | **Last Updated**: 2026-02-22

---

## Epic Dependency Graph

```mermaid
graph TD
    subgraph MVP["Phase 1: MVP (v1.0 GA)"]
        E01[01 Contact Management]
        E02[02 Company Intelligence]
        E03[03 Gmail Integration]
        E04[04 Contact Deduplication]
        E05[05 CSV Import/Export]
        E06[06 Analytics & Observability]
        E07[07 Settings & Configuration]
        E08[08 Apple Contacts Integration]
        E09[09 Application Update Management]
    end

    subgraph Growth["Phase 2: Growth (Post-MVP)"]
        G01[G1 Mac Contacts One-Way Import]
        G02[G2 Profile Change Detection]
        G03[G3 Calendar Integration]
        G04[G4 Relationship Strength & Recency]
        G05[G5 Relationship Timeline]
        G06[G6 Basic Network Visualization]
        G07[G7 Mac Contacts Bidirectional Sync]
        G08[G8 Email Content Inference]
        G09[G9 LinkedIn Profile Enhancement]
    end

    subgraph Vision["Phase 3: Vision (12+ months)"]
        V01[V1 MCP Server Integration]
        V02[V2 Cross-Device Sync]
        V03[V3 Relationship Intelligence]
        V04[V4 Full Network Visualization]
        V05[V5 Team/Shared Graphs]
    end

    %% MVP dependencies
    E07 --> E03
    E01 --> E02
    E01 --> E04
    E03 --> E02
    E01 --> E05

    %% Growth dependencies
    E08 --> G01
    G01 --> G02
    E03 --> G03
    G03 --> G04
    G03 --> G05
    E01 --> G06
    G01 --> G07
    E03 --> G08
    E01 --> G09

    %% Vision dependencies
    E01 --> V01
    G07 --> V02
    G04 --> V03
    G06 --> V04
    V01 --> V05
```

## Epic Status Overview

### Phase 1: MVP Epics

| # | Epic | Status | Docs | Description |
|---|------|--------|------|-------------|
| 01 | Contact Management | Implemented | [docs](../02-epics/01-contact-management/) | Entity CRUD, contact creation, editing, career history tracking |
| 02 | Company Intelligence | Implemented | [docs](../02-epics/02-company-intelligence/) | Company extraction, classification, contact-company linking |
| 03 | Gmail Integration | Implemented | [docs](../02-epics/03-gmail-integration/) | OAuth discovery, email import, contact extraction from headers |
| 04 | Contact Deduplication | Implemented | [docs](../02-epics/04-contact-deduplication/) | AI-assisted duplicate detection, merge workflows |
| 05 | CSV Import/Export | Implemented | [docs](../02-epics/05-csv-import-export/) | Bulk import with field mapping, vCard/CSV export |
| 06 | Analytics & Observability | Implemented | [docs](../02-epics/06-analytics-observability/) | LLM monitoring, performance dashboards, A/B testing |
| 07 | Settings & Configuration | Implemented | [docs](../02-epics/07-settings-configuration/) | User preferences, privacy settings, consent management |
| 08 | Apple Contacts Integration | Planned | [docs](../02-epics/08-apple-contacts-integration/) | macOS native contact sync (bridges to Growth G1/G7) |
| 09 | Application Update Management | Implemented | [docs](../02-epics/09-application-update-management/) | Auto-update via electron-updater and GitHub Releases |

### Phase 2: Growth Epics

| # | Epic | Status | Target | Dependencies |
|---|------|--------|--------|--------------|
| G1 | Mac Contacts One-Way Import | Planned | 3-month | Epic 08 (Apple Contacts) |
| G2 | Profile Change Detection | Planned | 3-month | G1 (data source for changes) |
| G3 | Calendar Integration | Planned | 3-month | MVP stable |
| G4 | Relationship Strength & Recency | Planned | 3-9 months | G3 (interaction data) |
| G5 | Relationship Timeline | Planned | 3-9 months | G3 + Gmail data accumulated |
| G6 | Basic Network Visualization | Planned | 3-9 months | Network traversal stable at scale |
| G7 | Mac Contacts Bidirectional Sync | Planned | 9+ months | G1 proven stable |
| G8 | Email Content to Company Inference | Planned | 9+ months | MVP AI stable |
| G9 | LinkedIn Profile Enhancement | Planned | 9+ months | Contact/company entities reliable |

### Phase 3: Vision Epics

| # | Epic | Status | Target | Dependencies |
|---|------|--------|--------|--------------|
| V1 | MCP Server Integration | Planned | 12+ months | MVP stable, protocol spec finalized |
| V2 | Cross-Device Sync | Planned | 12+ months | G7 (bidirectional sync proven) |
| V3 | Relationship Intelligence | Planned | 12+ months | G4 (relationship strength scoring) |
| V4 | Full Network Visualization | Planned | 12+ months | G6 (basic network view validated) |
| V5 | Team/Shared Graphs | Planned | 12+ months | V1 (single-user experience proven) |

## Phased Delivery Plan

### Phase 1: MVP (v1.0 GA) -- Ship reliable foundation

**Goal**: Stabilize the Knowledge Graph core and ship a reliable v1.0 GA release.

All 4 core user journeys supported:
- Onboarding + Gmail import (solo professional)
- Search + career history + relationship context (power user)
- Privacy controls + audit + consent (privacy-conscious)
- Career history traversal for hidden connections (consultant)

**Quality bar**: All KG operations reliable, <200ms modal load, <3s traversal at 10K entities, <1s search, zero data loss, auto-update functional on macOS and Windows.

### Phase 2: Growth -- Expand graph intelligence

**3-month milestone (G1-G3)**: Mac Contacts import with change detection, calendar integration for meeting history and relationship recency.

**3-9 month window (G4-G6)**: Relationship strength scoring, interaction timeline, basic network visualization. These features transform raw graph data into actionable relationship intelligence.

**9+ month window (G7-G9)**: Higher-risk features requiring stability track record -- bidirectional sync, Growth AI (email content inference), LinkedIn enrichment.

**Solo developer constraint**: Growth features are sequenced, not parallelized. Each is a self-contained increment, shippable independently.

### Phase 3: Vision -- AI-queryable professional memory

**12-month milestone**: MCP server integration -- PersonalFLOW queryable by any LLM client as a relationship knowledge base.

**Beyond**: Cross-device sync, proactive relationship intelligence ("You haven't talked to Sarah in 90 days"), full interactive graph explorer, and optional team/shared graphs with privacy controls.

## Summary

**Total epics**: 23 (9 MVP + 9 Growth + 5 Vision)

**Architecture**: Knowledge Graph (3 tables) with 7 service facades, 7 IPC handlers, local-first AI

**Competitive axis**: Data ownership + graph intelligence. PersonalFLOW gives you a Knowledge Graph you own, enriched by AI you control, exportable at any time.

---

*Full requirements: [`_bmad-output/planning-artifacts/prd.md`](../../_bmad-output/planning-artifacts/prd.md)*
*Executive PRD: [`docs/00-vision/executive-prd.md`](../00-vision/executive-prd.md)*
*KG Architecture: [`docs/02-epics/00-overview.md`](../02-epics/00-overview.md)*
