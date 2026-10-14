# PersonalFLOW - Knowledge Graph Architecture

Last Updated: 2026-03-06

## Executive Summary

PersonalFLOW is a privacy-focused desktop application built on a **Knowledge Graph-first architecture**. All data is stored as entities and relationships in a graph structure using only three core tables: `entities`, `relations`, and `observations`. This design eliminates data duplication, provides a single source of truth, and allows new data types to be added without schema changes.

The system is composed of seven service facades (Entity, Relationship, Search, Intelligence, Workflow, Settings, User), with IPC handlers built on a factory pattern. All processing and storage happens locally on the user's machine.

## Knowledge Graph Architecture Principles

### Core Principles

1. **Everything is an Entity** -- All data types (contacts, companies, emails, settings) are entities in the graph.
2. **All Connections are Relations** -- No foreign keys; entities are linked exclusively through graph relationships.
3. **All Facts are Observations** -- Temporal, immutable facts recorded about entities.
4. **Single Source of Truth** -- Three core tables (`entities`, `relations`, `observations`) hold all application data.

### Entity Types

**Core**: User, Contact, Company, Tag

**Contact Methods**: Email, Phone, SocialProfile

**Interactions**: Meeting, Call, Note, Activity

**Configuration**: Setting, Preference, Consent, Integration

**Platform**: VideoConferencePlatform, EmailProvider

## Technical Implementation Patterns

### Entity Creation

```typescript
// All entities follow the same pattern
const contact = await entityService.create('Contact', {
  first_name: 'John',
  last_name: 'Doe'
});

const email = await entityService.create('Email', {
  address: 'john@example.com'
});

await relationshipService.create(contact.id, email.id, 'has_email', {
  is_primary: true
});
```

### Search

```typescript
// Unified search across all entity types
const results = await searchService.semantic('engineers at Google');
// Returns contacts, companies, and relationships
```

### Settings

```typescript
// Settings stored as entities
const setting = await entityService.create('Setting', {
  user_id: userId,
  key: 'theme',
  value: 'dark'
});
```

## Related Documentation

- [Epic Breakdown](_bmad-output/planning-artifacts/epics/index.md)
- [Product Requirements](_bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md)
- [Data Architecture](/docs/04-specification/02-data-architecture.md)
- [Service Architecture](/docs/04-specification/01-service-architecture.md)
