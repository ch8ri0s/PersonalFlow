# Knowledge Graph Integration Test Suite

Comprehensive integration tests for the PersonalFlow Knowledge Graph architecture, testing all services working together with real SQLite databases.

## Overview

This test suite validates the entire Knowledge Graph system including:
- **Entity CRUD operations** across all entity types
- **Relationship networks** and graph traversal
- **Search and intelligence** features
- **Workflow services** (Contact, Merge, BulkImport, WorkflowExecution)
- **Cross-service data integrity**
- **Repository layer** and database operations

## Test Structure

```
tests/integration/kg/
├── entity-workflows.test.ts           # Entity CRUD with real database
├── relationship-networks.test.ts      # Network traversal and relations
├── search-intelligence.test.ts        # Search, dedup, and intelligence
├── workflow-services.test.ts          # Workflow service integration
├── cross-service-integrity.test.ts    # Data integrity across services
├── repository-integration.test.ts     # Repository layer and DB operations
├── fixtures/
│   ├── kg-test-data.ts               # Test data fixtures
│   └── complex-networks.ts           # Complex network scenarios
└── helpers/
    ├── kg-test-setup.ts              # Test environment setup
    └── assertions.ts                 # Custom KG assertions
```

## Running Tests

### All KG Integration Tests
```bash
npm test tests/integration/kg/
```

### Specific Test Files
```bash
# Entity workflows
npm test tests/integration/kg/entity-workflows.test.ts

# Relationship networks
npm test tests/integration/kg/relationship-networks.test.ts

# Search and intelligence
npm test tests/integration/kg/search-intelligence.test.ts

# Workflow services
npm test tests/integration/kg/workflow-services.test.ts

# Cross-service integrity
npm test tests/integration/kg/cross-service-integrity.test.ts

# Repository layer
npm test tests/integration/kg/repository-integration.test.ts
```

### With Coverage
```bash
npm run test:coverage -- tests/integration/kg/
```

## Test Files

### 1. entity-workflows.test.ts

**Purpose**: Test end-to-end entity CRUD workflows with real SQLite database.

**Coverage**:
- ✅ Contact creation with emails, phones, companies
- ✅ Entity update operations
- ✅ Soft delete and hard delete
- ✅ Entity retrieval and querying
- ✅ Temporal tracking and versioning
- ✅ Data integrity and validation
- ✅ Complex nested properties

**Test Count**: 35+ tests

**Key Scenarios**:
```typescript
// Create contact with multiple contact methods
it('should create contact with multiple emails and phones', async () => {
  const contact = await entityService.createEntity({...});
  const email1 = await entityService.createEntity({...});
  const phone1 = await entityService.createEntity({...});

  await relationshipService.createRelation({...});
  // Verifies 4 relations created
});

// Cascade delete with relations
it('should hard delete entity and cascade relations', async () => {
  // Creates contact with email and phone
  // Hard deletes contact
  // Verifies all relations are deleted
});
```

### 2. relationship-networks.test.ts

**Purpose**: Test complex relationship traversal and network graph operations.

**Coverage**:
- ✅ Multi-level relationship networks
- ✅ Outgoing/incoming/bidirectional traversal
- ✅ Network graph with depth 1, 2, N
- ✅ Circular relationship handling
- ✅ Relationship properties and metadata
- ✅ Foreign key constraints
- ✅ Cascading deletes
- ✅ Performance with 50+ relations

**Test Count**: 30+ tests

**Key Scenarios**:
```typescript
// Complex network with 6 entities and 9 relations
it('should build multi-level relationship network', async () => {
  // Creates: Alice manages Bob/Carol, all work at BigCorp
  // Verifies network structure and traversal
});

// Circular relationships
it('should handle circular relationships', async () => {
  // Creates: A -> B -> C -> A
  // Detects cycles in network graph
});
```

### 3. search-intelligence.test.ts

**Purpose**: Test full-text search, semantic search, and duplicate detection.

**Coverage**:
- ✅ Search by name, email, phone
- ✅ Cross-entity type search
- ✅ Case-insensitive search
- ✅ Search pagination
- ✅ Duplicate detection (exact, fuzzy, by email)
- ✅ Confidence-based ranking
- ✅ Company dashboard search
- ✅ Search with relations
- ✅ Unicode and special characters
- ✅ Performance with 100+ entities

**Test Count**: 40+ tests

**Key Scenarios**:
```typescript
// Duplicate detection
it('should detect exact duplicates', async () => {
  // Creates two identical contacts
  // Finds both as duplicates with confidence scores
});

// Fast search with 100 entities
it('should search efficiently with 100 entities', async () => {
  // Creates 100 contacts
  // Search completes in < 500ms
});
```

### 4. workflow-services.test.ts

**Purpose**: Test ContactWorkflowService, EntityMergeService, BulkImportService, and WorkflowExecutionService.

**Coverage**:
- ✅ Contact creation with all relations
- ✅ Auto-deduplication during creation
- ✅ Contact update workflows
- ✅ Entity merge with property intelligence
- ✅ Relation preservation during merge
- ✅ Bulk import (50, 500 entities)
- ✅ Import validation and error handling
- ✅ Progress tracking
- ✅ Workflow execution and tracking

**Test Count**: 35+ tests

**Key Scenarios**:
```typescript
// Complete contact workflow
it('should create contact with all relations', async () => {
  // Creates contact with email, phone, company, tags
  // Verifies all relations created correctly
});

// Bulk import 500 entities
it('should handle large batch import (500 entities)', async () => {
  // Imports 500 contacts
  // Completes in < 30 seconds
  // All 500 successfully imported
});

// Intelligent merge
it('should merge contact properties intelligently', async () => {
  // Merges two contacts with complementary data
  // Result has properties from both
});
```

### 5. cross-service-integrity.test.ts

**Purpose**: Test data integrity across all services working together.

**Coverage**:
- ✅ Entity → Relationship → Search pipeline
- ✅ Network integrity after updates
- ✅ Cascading deletes across services
- ✅ Concurrent entity creation (10 simultaneous)
- ✅ Concurrent relation creation
- ✅ Race conditions in duplicate detection
- ✅ Transaction isolation
- ✅ Property consistency across services
- ✅ Referential integrity during bulk ops
- ✅ Performance under load (200 entities)

**Test Count**: 30+ tests

**Key Scenarios**:
```typescript
// Full CRUD pipeline
it('should maintain integrity through full CRUD cycle', async () => {
  // CREATE → SEARCH → UPDATE → SEARCH → DELETE
  // Verifies data consistency at each step
});

// Concurrent operations
it('should handle concurrent entity creation', async () => {
  // Creates 10 entities simultaneously
  // All succeed without corruption
});

// Bulk operations integrity
it('should maintain referential integrity during bulk operations', async () => {
  // Bulk imports 20 contacts
  // Creates relations for all
  // Verifies all 20 relations exist
});
```

### 6. repository-integration.test.ts

**Purpose**: Test repository layer and low-level database operations.

**Coverage**:
- ✅ Database schema validation
- ✅ Foreign key constraints
- ✅ Index creation and usage
- ✅ Basic CRUD operations
- ✅ JSON property queries
- ✅ Temporal queries (is_current, deleted_at)
- ✅ Performance and indexing
- ✅ Transaction support
- ✅ Observation table operations

**Test Count**: 25+ tests

**Key Scenarios**:
```typescript
// Foreign key enforcement
it('should enforce foreign key constraints', async () => {
  // Tries to create relation with non-existent entity
  // Throws error due to FK constraint
});

// Transaction rollback
it('should rollback failed transaction', async () => {
  // Starts transaction with duplicate insert
  // Transaction rolls back
  // Database unchanged
});

// Prepared statement performance
it('should handle prepared statements efficiently', async () => {
  // Inserts 100 entities using prepared statement
  // Completes in < 1 second
});
```

## Test Helpers

### kg-test-setup.ts

Provides test environment setup and utilities:

```typescript
// Setup full KG environment
const env = await setupKGTestEnvironment();
// Returns: db, dbService, entityService, relationshipService,
//          searchService, contactWorkflowService, etc.

// Teardown
await teardownKGTestEnvironment(env);

// Utilities
cleanKGTables(db);                    // Clean all tables
getEntityCount(db, 'Contact');        // Count by type
getRelationCount(db, 'has_email');   // Count by relation type
getDatabaseStats(db);                 // Full stats
```

### assertions.ts

Custom assertions for KG validation:

```typescript
// Entity assertions
assertEntityExists(db, entityId);
assertEntityNotExists(db, entityId);
assertEntityType(entity, 'Contact');
assertEntityProperties(entity, { first_name: 'John' });

// Relation assertions
assertRelationExists(db, fromId, toId, 'has_email');
assertEntityRelationCount(db, entityId, 'has_email', 2);
assertNetworkIntegrity(db, entityId, [...relations]);

// Service result assertions
assertServiceSuccess(result);
assertServiceFailure(result);

// Other assertions
assertCascadingDelete(db, entityId);
assertValidTimestamps(entity);
assertSearchResultsContain(results, entityId);
```

## Test Fixtures

### kg-test-data.ts

Realistic test data:

```typescript
// Samples
sampleContacts        // 4 sample contacts
sampleCompanies       // 3 sample companies
sampleEmails          // 3 sample emails
samplePhones          // 2 sample phones
sampleTags            // 3 sample tags
sampleMeetings        // 2 sample meetings

// Generators
generateBulkContacts(100)   // Generate 100 contacts
generateBulkCompanies(50)   // Generate 50 companies

// Complex scenarios
completeContactExample      // Contact with all relation types
duplicateContactScenarios   // Various duplicate scenarios
complexNetworkScenario      // 6 entities, 9 relations
```

## Best Practices

### 1. Always Use Real Database

```typescript
// ✅ GOOD - Real SQLite database
let db = new Database(':memory:');
db.pragma('foreign_keys = ON');
db.exec(KG_SCHEMA);

// ❌ BAD - Mock database
const mockDb = vi.fn();
```

### 2. Clean Between Tests

```typescript
beforeEach(async () => {
  env = await setupKGTestEnvironment();
});

afterEach(async () => {
  await teardownKGTestEnvironment(env);
});
```

### 3. Use Custom Assertions

```typescript
// ✅ GOOD - Descriptive custom assertion
assertEntityExists(db, contact.data!.id);
assertRelationExists(db, contactId, emailId, 'has_email');

// ❌ BAD - Generic assertion
expect(result).toBeDefined();
```

### 4. Test Real Scenarios

```typescript
// ✅ GOOD - Real workflow
it('should create contact with email and company', async () => {
  const contact = await contactWorkflowService.createContact({...});
  assertServiceSuccess(contact);
  expect(contact.data!.created_relations.length).toBeGreaterThan(0);
});

// ❌ BAD - Trivial test
it('should return success', async () => {
  const result = await service.method();
  expect(result.success).toBe(true);
});
```

### 5. Verify Data Integrity

```typescript
// Always verify database state after operations
await entityService.deleteEntity(contactId, true);
assertCascadingDelete(db, contactId);  // Verify relations deleted too
```

## Performance Benchmarks

Tests include performance validation:

- **Entity creation**: 100 entities in < 5s
- **Bulk import**: 500 entities in < 30s
- **Search**: 100 entities searched in < 500ms
- **Network traversal**: 30-node network in < 500ms
- **Prepared statements**: 100 inserts in < 1s

## Coverage Goals

Target coverage for Knowledge Graph:

- **EntityService**: 70%+
- **RelationshipService**: 70%+
- **SearchService**: 60%+
- **WorkflowServices**: 65%+
- **Overall Integration**: 60%+

## Running Specific Test Suites

```bash
# Entity workflows only
npm test -- entity-workflows

# Search and intelligence
npm test -- search-intelligence

# All workflow services
npm test -- workflow-services

# Just the fast tests
npm test -- --testTimeout=5000

# With detailed output
npm test -- --verbose
```

## Debugging Tests

### Enable Verbose Output

```bash
VERBOSE_TESTS=1 npm test tests/integration/kg/
```

### Run Single Test

```typescript
it.only('should create contact with email', async () => {
  // Only this test runs
});
```

### Inspect Database

```typescript
it('should create entity', async () => {
  const result = await entityService.createEntity({...});

  // Inspect raw database
  const entities = db.prepare('SELECT * FROM entities').all();
  console.log('All entities:', entities);

  assertServiceSuccess(result);
});
```

## Common Patterns

### Testing Entity Creation

```typescript
const contact = await env.entityService.createEntity({
  type: 'Contact',
  name: 'Test Contact',
  data: { first_name: 'Test', last_name: 'Contact' },
});
assertServiceSuccess(contact);
assertEntityExists(env.db, contact.data!.id);
```

### Testing Relationships

```typescript
await env.relationshipService.createRelation({
  from: contactId,
  to: emailId,
  type: 'has_email',
  properties: { is_primary: true },
});
assertRelationExists(env.db, contactId, emailId, 'has_email');
```

### Testing Search

```typescript
const results = await env.searchService.searchByName('John');
assertServiceSuccess(results);
assertSearchResultsContain(
  results.data!.entities.map(e => ({ entity: e })),
  expectedEntityId
);
```

### Testing Workflows

```typescript
const result = await env.contactWorkflowService.createContact({
  contact_data: { first_name: 'John', email: 'john@example.com' },
  create_relations: true,
});
assertServiceSuccess(result);
expect(result.data!.created_relations.length).toBeGreaterThan(0);
```

## Continuous Integration

These tests run in CI:

```yaml
- name: Run KG Integration Tests
  run: npm test tests/integration/kg/

- name: Upload Coverage
  run: npm run test:coverage -- tests/integration/kg/
```

## Contributing

When adding new KG features:

1. **Add test fixtures** in `fixtures/kg-test-data.ts`
2. **Create integration test** in appropriate test file
3. **Use custom assertions** from `helpers/assertions.ts`
4. **Verify with real database** - no mocks
5. **Test data integrity** across services
6. **Include performance checks** for bulk operations

## Troubleshooting

### Foreign Key Errors

```typescript
// Ensure foreign keys are enabled
db.pragma('foreign_keys = ON');
expect(verifyForeignKeysEnabled(db)).toBe(true);
```

### JSON Property Issues

```typescript
// Properties must be JSON string in database
properties: JSON.stringify({ first_name: 'John' })

// Parse when reading
const props = JSON.parse(entity.properties);
```

### Slow Tests

```typescript
// Use prepared statements for bulk operations
const stmt = db.prepare('INSERT INTO entities ...');
for (const entity of entities) {
  stmt.run(...);
}
```

## Summary

**Total Tests**: 195+
**Test Files**: 6
**Helper Modules**: 2
**Fixture Files**: 1
**Coverage**: Entity CRUD, Relations, Search, Workflows, Cross-Service Integrity, Repository Layer

This comprehensive test suite ensures the Knowledge Graph architecture is robust, performant, and maintains data integrity across all operations.
