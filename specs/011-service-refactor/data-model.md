# Data Model: Service Layer Refactoring

**Feature**: 011-service-refactor
**Date**: 2026-01-23
**Status**: N/A - Refactoring Only

## Overview

This feature is a pure refactoring effort. **No data model changes are required.**

The existing Knowledge Graph schema remains unchanged:
- `entities` table: All entity types (Contact, Company, Email, etc.)
- `relations` table: All relationship types
- `observations` table: Entity observations and metadata

## Entity Relationships (Preserved)

```
┌──────────────┐     ┌──────────────┐
│  Entities    │────▶│  Relations   │
│              │◀────│              │
│ - id         │     │ - from_id    │
│ - type       │     │ - to_id      │
│ - properties │     │ - type       │
│ - embeddings │     │ - properties │
└──────────────┘     └──────────────┘
        │
        ▼
┌──────────────┐
│ Observations │
│              │
│ - entity_id  │
│ - type       │
│ - data       │
└──────────────┘
```

## Service Dependencies (Refactoring Impact)

### Current State

```
┌─────────────────────────────────────────────────────────┐
│                  IntelligenceService                     │
│                    (1,250 lines)                        │
│  ┌─────────────┐ ┌─────────────┐ ┌─────────────────────┐│
│  │ extraction  │ │ embedding   │ │ duplicate detection ││
│  │ logic       │ │ logic       │ │ logic               ││
│  └─────────────┘ └─────────────┘ └─────────────────────┘│
└─────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────┐
│                  RelationshipService                     │
│                    (2,386 lines)                        │
│  ┌─────────┐ ┌───────────┐ ┌─────────┐ ┌─────────────┐ │
│  │ CRUD    │ │ traversal │ │ queries │ │ validation  │ │
│  └─────────┘ └───────────┘ └─────────┘ └─────────────┘ │
└─────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────┐
│                   EntityRepository                       │
│                     (762 lines)                         │
│  ┌─────────────┐ ┌─────────────┐ ┌─────────────────────┐│
│  │ type-specific│ │ embedding   │ │ validation          ││
│  │ operations  │ │ operations  │ │ logic               ││
│  └─────────────┘ └─────────────┘ └─────────────────────┘│
└─────────────────────────────────────────────────────────┘
```

### Target State (Post-Refactoring)

```
┌─────────────────────────────────────────────────────────┐
│           IntelligenceService (Facade) <500 lines       │
└───────────────────────┬─────────────────────────────────┘
                        │ delegates to
        ┌───────────────┼───────────────┐
        ▼               ▼               ▼
┌───────────────┐ ┌───────────┐ ┌─────────────────────────┐
│EntityExtraction│ │Embedding  │ │DuplicationIntelligence  │
│Service (556)  │ │Service    │ │Service (582)            │
└───────────────┘ │(137)      │ └─────────────────────────┘
                  └───────────┘

┌─────────────────────────────────────────────────────────┐
│          RelationshipService (Facade) <500 lines        │
└───────────────────────┬─────────────────────────────────┘
                        │ delegates to
    ┌───────────┬───────┼───────┬───────────────┐
    ▼           ▼       ▼       ▼               ▼
┌────────┐ ┌─────────┐ ┌───────┐ ┌─────────┐ ┌─────────┐
│CRUD    │ │Network  │ │Query  │ │Helper   │ │Helpers/ │
│(443)   │ │(569)    │ │(277)  │ │(613)    │ │(~400)   │
└────────┘ └─────────┘ └───────┘ └─────────┘ └─────────┘

┌─────────────────────────────────────────────────────────┐
│            EntityRepository (Core) <500 lines           │
└───────────────────────┬─────────────────────────────────┘
                        │ delegates to
        ┌───────────────┼───────────────┐
        ▼               ▼               ▼
┌───────────────┐ ┌───────────┐ ┌─────────────────────────┐
│EntityMapper   │ │Embedding  │ │EntityValidation         │
│Helper         │ │Helper     │ │Helper                   │
└───────────────┘ └───────────┘ └─────────────────────────┘
```

## Validation Rules (Preserved)

All existing validation rules remain unchanged:
- Entity type validation via Zod schemas
- Relationship type constraints
- Required field validation
- Format validation (email, phone, etc.)

## State Transitions (N/A)

No state machine changes - refactoring only affects code organization.
