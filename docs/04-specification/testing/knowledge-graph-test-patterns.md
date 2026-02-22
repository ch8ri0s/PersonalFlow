# Knowledge Graph Testing Patterns

## Overview

This document provides comprehensive testing patterns for PersonalFLOW's Knowledge Graph architecture. These patterns ensure data integrity, relationship consistency, and proper graph operations.

## 1. Entity Testing Patterns

### 1.1 Entity CRUD Operations

```typescript
describe('Entity CRUD Operations', () => {
  let entityService: EntityService;
  let testDb: MainDatabaseService;

  beforeEach(async () => {
    testDb = new MainDatabaseService(':memory:');
    await testDb.initialize();
    entityService = new EntityService(testDb);
  });

  describe('Creating Entities', () => {
    it('should create a Contact entity with required fields', async () => {
      const result = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      });

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        type: 'Contact',
        name: 'John Doe',
        properties: expect.objectContaining({
          first_name: 'John',
          last_name: 'Doe'
        })
      });
    });

    it('should validate entity data before creation', async () => {
      const result = await entityService.createEntity('Contact', {
        // Missing required fields
        email: 'invalid-email'
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('validation');
    });

    it('should generate unique IDs for entities', async () => {
      const entity1 = await entityService.createEntity('Contact', {
        first_name: 'Alice'
      });
      const entity2 = await entityService.createEntity('Contact', {
        first_name: 'Bob'
      });

      expect(entity1.data.id).not.toBe(entity2.data.id);
    });
  });

  describe('Updating Entities', () => {
    it('should update entity properties', async () => {
      const created = await entityService.createEntity('Contact', {
        first_name: 'John',
        last_name: 'Doe'
      });

      const updated = await entityService.updateEntity(created.data.id, {
        title: 'Software Engineer',
        company: 'TechCorp'
      });

      expect(updated.success).toBe(true);
      expect(updated.data.properties.title).toBe('Software Engineer');
      expect(updated.data.properties.first_name).toBe('John'); // Original preserved
    });

    it('should track entity update history', async () => {
      const entity = await entityService.createEntity('Contact', {
        first_name: 'John'
      });

      await entityService.updateEntity(entity.data.id, { last_name: 'Doe' });
      await entityService.updateEntity(entity.data.id, { title: 'CEO' });

      const history = await entityService.getEntityHistory(entity.data.id);
      expect(history.data.length).toBe(3); // Create + 2 updates
    });
  });

  describe('Deleting Entities', () => {
    it('should soft delete entities', async () => {
      const entity = await entityService.createEntity('Contact', {
        first_name: 'John'
      });

      const deleted = await entityService.deleteEntity(entity.data.id);
      expect(deleted.success).toBe(true);

      // Should not appear in normal queries
      const search = await entityService.searchEntities({ type: 'Contact' });
      expect(search.data.find(e => e.id === entity.data.id)).toBeUndefined();

      // Should be retrievable with includeDeleted flag
      const withDeleted = await entityService.getEntity(entity.data.id, {
        includeDeleted: true
      });
      expect(withDeleted.data.deleted_at).toBeDefined();
    });

    it('should cascade delete relationships', async () => {
      const contact = await entityService.createEntity('Contact', {
        first_name: 'John'
      });
      const email = await entityService.createEntity('Email', {
        address: 'john@example.com'
      });

      await relationshipService.createRelation(
        contact.data.id,
        email.data.id,
        'has_email'
      );

      await entityService.deleteEntity(contact.data.id, {
        cascadeRelationships: true
      });

      const relations = await relationshipService.getRelatedEntities(
        contact.data.id
      );
      expect(relations.data.length).toBe(0);
    });
  });
});
```

### 1.2 Entity Type Testing

```typescript
describe('Entity Type Validation', () => {
  it('should enforce type-specific validation rules', async () => {
    // Email entity requires valid email format
    const invalidEmail = await entityService.createEntity('Email', {
      address: 'not-an-email'
    });
    expect(invalidEmail.success).toBe(false);

    // Phone entity requires valid phone format
    const invalidPhone = await entityService.createEntity('Phone', {
      number: '123' // Too short
    });
    expect(invalidPhone.success).toBe(false);

    // Meeting entity requires start_time
    const invalidMeeting = await entityService.createEntity('Meeting', {
      title: 'Team Sync'
      // Missing start_time
    });
    expect(invalidMeeting.success).toBe(false);
  });

  it('should apply type-specific normalization', async () => {
    // Email normalization
    const email = await entityService.createEntity('Email', {
      address: '  John.DOE@Example.COM  '
    });
    expect(email.data.properties.address).toBe('john.doe@example.com');

    // Phone normalization
    const phone = await entityService.createEntity('Phone', {
      number: '(555) 123-4567'
    });
    expect(phone.data.properties.number).toBe('+15551234567');
  });
});
```

## 2. Relationship Testing Patterns

### 2.1 Relationship CRUD

```typescript
describe('Relationship Operations', () => {
  let relationshipService: RelationshipService;

  beforeEach(async () => {
    // Setup...
    relationshipService = new RelationshipService(testDb);
  });

  it('should create bidirectional relationships', async () => {
    const contact1 = await entityService.createEntity('Contact', {
      first_name: 'Alice'
    });
    const contact2 = await entityService.createEntity('Contact', {
      first_name: 'Bob'
    });

    const relation = await relationshipService.createRelation(
      contact1.data.id,
      contact2.data.id,
      'knows',
      { since: '2023-01-01' }
    );

    expect(relation.success).toBe(true);

    // Check both directions
    const aliceKnows = await relationshipService.getRelatedEntities(
      contact1.data.id,
      'knows'
    );
    expect(aliceKnows.data).toContainEqual(
      expect.objectContaining({ id: contact2.data.id })
    );

    const bobKnownBy = await relationshipService.getRelatedEntities(
      contact2.data.id,
      'known_by'
    );
    expect(bobKnownBy.data).toContainEqual(
      expect.objectContaining({ id: contact1.data.id })
    );
  });

  it('should prevent duplicate relationships', async () => {
    const contact = await entityService.createEntity('Contact', {
      first_name: 'John'
    });
    const email = await entityService.createEntity('Email', {
      address: 'john@example.com'
    });

    await relationshipService.createRelation(
      contact.data.id,
      email.data.id,
      'has_email'
    );

    // Attempt to create duplicate
    const duplicate = await relationshipService.createRelation(
      contact.data.id,
      email.data.id,
      'has_email'
    );

    expect(duplicate.success).toBe(false);
    expect(duplicate.error).toContain('already exists');
  });

  it('should update relationship properties', async () => {
    const contact = await entityService.createEntity('Contact', {
      first_name: 'John'
    });
    const company = await entityService.createEntity('Company', {
      name: 'TechCorp'
    });

    const employment = await relationshipService.createRelation(
      contact.data.id,
      company.data.id,
      'works_at',
      { title: 'Engineer', start_date: '2023-01-01' }
    );

    const updated = await relationshipService.updateRelation(
      employment.data.id,
      { title: 'Senior Engineer', department: 'R&D' }
    );

    expect(updated.data.properties.title).toBe('Senior Engineer');
    expect(updated.data.properties.start_date).toBe('2023-01-01'); // Preserved
  });
});
```

### 2.2 Graph Traversal Testing

```typescript
describe('Graph Traversal', () => {
  it('should find paths between entities', async () => {
    // Create a network: Alice -> Bob -> Charlie -> David
    const alice = await createContact('Alice');
    const bob = await createContact('Bob');
    const charlie = await createContact('Charlie');
    const david = await createContact('David');

    await createRelation(alice.id, bob.id, 'knows');
    await createRelation(bob.id, charlie.id, 'knows');
    await createRelation(charlie.id, david.id, 'knows');

    const paths = await relationshipService.findPath(
      alice.id,
      david.id,
      { maxHops: 3 }
    );

    expect(paths.data.length).toBeGreaterThan(0);
    expect(paths.data[0].hops).toBe(3);
    expect(paths.data[0].path).toEqual([
      alice.id,
      bob.id,
      charlie.id,
      david.id
    ]);
  });

  it('should retrieve entity network to specified depth', async () => {
    const center = await createContact('Center');
    const level1 = await Promise.all([
      createContact('L1-1'),
      createContact('L1-2'),
      createContact('L1-3')
    ]);
    const level2 = await Promise.all([
      createContact('L2-1'),
      createContact('L2-2')
    ]);

    // Create network
    for (const l1 of level1) {
      await createRelation(center.id, l1.id, 'knows');
    }
    await createRelation(level1[0].id, level2[0].id, 'knows');
    await createRelation(level1[1].id, level2[1].id, 'knows');

    const network = await relationshipService.getEntityNetwork(
      center.id,
      2 // depth
    );

    expect(network.data.nodes.length).toBe(6); // center + 3 level1 + 2 level2
    expect(network.data.edges.length).toBe(5); // 3 + 2 relationships
  });
});
```

## 3. Search and Query Testing

### 3.1 Semantic Search Testing

```typescript
describe('Semantic Search', () => {
  let searchService: SearchService;

  beforeEach(async () => {
    searchService = new SearchService(testDb);
    // Initialize with test embeddings
  });

  it('should find semantically similar entities', async () => {
    // Create entities with embeddings
    await createContactWithEmbedding('John Doe', 'Software Engineer at Google');
    await createContactWithEmbedding('Jane Smith', 'Program Manager at Microsoft');
    await createContactWithEmbedding('Bob Johnson', 'Software Developer at Amazon');

    const results = await searchService.semanticSearch(
      'programmer at tech company',
      { limit: 2, threshold: 0.7 }
    );

    expect(results.data.length).toBe(2);
    expect(results.data[0].score).toBeGreaterThan(0.7);
    // Should return John and Bob (software engineers)
    expect(results.data.map(r => r.name)).toContain('John Doe');
    expect(results.data.map(r => r.name)).toContain('Bob Johnson');
  });

  it('should respect entity type filters in semantic search', async () => {
    await createContactWithEmbedding('TechCorp', 'Technology company');
    await createCompanyWithEmbedding('TechCorp', 'Technology company');

    const contactResults = await searchService.semanticSearch(
      'technology',
      { entityType: 'Contact' }
    );

    const companyResults = await searchService.semanticSearch(
      'technology',
      { entityType: 'Company' }
    );

    expect(contactResults.data[0].type).toBe('Contact');
    expect(companyResults.data[0].type).toBe('Company');
  });
});
```

### 3.2 Deduplication Testing

```typescript
describe('Deduplication', () => {
  it('should detect exact duplicates', async () => {
    const contact1 = await entityService.createEntity('Contact', {
      first_name: 'John',
      last_name: 'Doe',
      email: 'john.doe@example.com'
    });

    const contact2 = await entityService.createEntity('Contact', {
      first_name: 'John',
      last_name: 'Doe',
      email: 'john.doe@example.com'
    });

    const duplicates = await searchService.findDuplicateContacts(contact1.data);

    expect(duplicates.data.groups.length).toBe(1);
    expect(duplicates.data.groups[0].confidence).toBe('exact');
    expect(duplicates.data.groups[0].entities).toContainEqual(
      expect.objectContaining({ id: contact2.data.id })
    );
  });

  it('should detect fuzzy duplicates', async () => {
    await entityService.createEntity('Contact', {
      first_name: 'Jonathan',
      last_name: 'Doe',
      email: 'j.doe@example.com'
    });

    await entityService.createEntity('Contact', {
      first_name: 'Jon',
      last_name: 'Doe',
      email: 'jdoe@example.com'
    });

    const duplicates = await searchService.findDuplicateContacts({
      first_name: 'John',
      last_name: 'Doe'
    });

    expect(duplicates.data.groups.length).toBeGreaterThan(0);
    expect(duplicates.data.groups[0].confidence).toBe('likely');
  });

  it('should merge duplicate entities correctly', async () => {
    const primary = await entityService.createEntity('Contact', {
      first_name: 'John',
      last_name: 'Doe',
      title: 'CEO'
    });

    const duplicate = await entityService.createEntity('Contact', {
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
      phone: '+1234567890'
    });

    const merged = await workflowService.mergeContacts(
      primary.data.id,
      [duplicate.data.id]
    );

    expect(merged.success).toBe(true);
    expect(merged.data.properties).toMatchObject({
      first_name: 'John',
      last_name: 'Doe',
      title: 'CEO',
      email: 'john@example.com',
      phone: '+1234567890'
    });

    // Duplicate should be marked as merged
    const duplicateAfter = await entityService.getEntity(
      duplicate.data.id,
      { includeDeleted: true }
    );
    expect(duplicateAfter.data.merged_into).toBe(primary.data.id);
  });
});
```

## 4. Data Integrity Testing

### 4.1 Constraint Testing

```typescript
describe('Data Integrity Constraints', () => {
  it('should enforce referential integrity', async () => {
    const contact = await entityService.createEntity('Contact', {
      first_name: 'John'
    });

    // Try to create relation with non-existent entity
    const invalidRelation = await relationshipService.createRelation(
      contact.data.id,
      'non-existent-id',
      'knows'
    );

    expect(invalidRelation.success).toBe(false);
    expect(invalidRelation.error).toContain('entity not found');
  });

  it('should validate relationship types', async () => {
    const contact = await entityService.createEntity('Contact', {
      first_name: 'John'
    });
    const meeting = await entityService.createEntity('Meeting', {
      title: 'Team Sync',
      start_time: '2024-01-01T10:00:00Z'
    });

    // Invalid relationship type
    const invalid = await relationshipService.createRelation(
      contact.data.id,
      meeting.data.id,
      'has_email' // Wrong type - meeting can't be an email
    );

    expect(invalid.success).toBe(false);
    expect(invalid.error).toContain('invalid relationship type');
  });

  it('should maintain graph consistency during transactions', async () => {
    await testDb.transaction(async (tx) => {
      const contact = await tx.createEntity('Contact', {
        first_name: 'John'
      });
      const email = await tx.createEntity('Email', {
        address: 'john@example.com'
      });

      // This should fail and rollback entire transaction
      await tx.createRelation(
        contact.id,
        'invalid-id',
        'has_email'
      );
    }).catch(err => {
      // Expected to fail
    });

    // Nothing should be created
    const contacts = await entityService.searchEntities({ type: 'Contact' });
    expect(contacts.data.length).toBe(0);
  });
});
```

### 4.2 Embedding Integrity

```typescript
describe('Embedding Integrity', () => {
  it('should maintain embedding consistency', async () => {
    const contact = await entityService.createEntity('Contact', {
      first_name: 'John',
      last_name: 'Doe',
      bio: 'Software engineer'
    });

    // Generate and store embedding
    const embedding = await transformersService.generateEmbedding(
      'John Doe Software engineer'
    );
    await entityService.updateEmbedding(contact.data.id, embedding);

    // Update entity
    await entityService.updateEntity(contact.data.id, {
      bio: 'Senior software engineer'
    });

    // Check if embedding needs update
    const needsUpdate = await entityService.embeddingNeedsUpdate(contact.data.id);
    expect(needsUpdate).toBe(true);

    // Regenerate embedding
    await intelligenceService.updateEntityEmbedding(contact.data.id);

    const updated = await entityService.getEntity(contact.data.id);
    expect(updated.data.embedding).toBeDefined();
    expect(updated.data.embedding_model).toBe('all-MiniLM-L6-v2');
  });

  it('should handle embedding failures gracefully', async () => {
    const contact = await entityService.createEntity('Contact', {
      first_name: 'John',
      bio: 'x'.repeat(10000) // Very long text
    });

    const result = await intelligenceService.generateEntityEmbedding(
      contact.data.id
    );

    // Should truncate and succeed
    expect(result.success).toBe(true);
    expect(result.data.truncated).toBe(true);
  });
});
```

## 5. Performance Testing

### 5.1 Load Testing

```typescript
describe('Performance Tests', () => {
  it('should handle bulk entity creation efficiently', async () => {
    const startTime = Date.now();
    const entities = [];

    for (let i = 0; i < 1000; i++) {
      entities.push({
        type: 'Contact',
        data: {
          first_name: `User${i}`,
          last_name: 'Test',
          email: `user${i}@example.com`
        }
      });
    }

    const results = await entityService.createBatch(entities);
    const duration = Date.now() - startTime;

    expect(results.success).toBe(true);
    expect(results.data.length).toBe(1000);
    expect(duration).toBeLessThan(5000); // Should complete in < 5 seconds
  });

  it('should query large graphs efficiently', async () => {
    // Create a network of 100 contacts
    const contacts = await createContactNetwork(100);

    const startTime = Date.now();
    const network = await relationshipService.getEntityNetwork(
      contacts[0].id,
      3 // depth
    );
    const duration = Date.now() - startTime;

    expect(network.success).toBe(true);
    expect(duration).toBeLessThan(1000); // Should complete in < 1 second
  });

  it('should perform semantic search on large datasets', async () => {
    // Create 10,000 entities with embeddings
    await createEntitiesWithEmbeddings(10000);

    const startTime = Date.now();
    const results = await searchService.semanticSearch(
      'software engineer',
      { limit: 20 }
    );
    const duration = Date.now() - startTime;

    expect(results.success).toBe(true);
    expect(results.data.length).toBeLessThanOrEqual(20);
    expect(duration).toBeLessThan(500); // Should complete in < 500ms
  });
});
```

## 6. Test Utilities

### 6.1 Test Data Factories

```typescript
// Test data factory for creating entities
export class TestDataFactory {
  static createContact(overrides: Partial<ContactData> = {}): ContactData {
    return {
      first_name: faker.person.firstName(),
      last_name: faker.person.lastName(),
      email: faker.internet.email(),
      phone: faker.phone.number(),
      title: faker.person.jobTitle(),
      company: faker.company.name(),
      ...overrides
    };
  }

  static createCompany(overrides: Partial<CompanyData> = {}): CompanyData {
    return {
      name: faker.company.name(),
      description: faker.company.catchPhrase(),
      industry: faker.commerce.department(),
      website: faker.internet.url(),
      size: faker.helpers.arrayElement(['1-10', '11-50', '51-200', '201-500']),
      ...overrides
    };
  }

  static async createContactWithRelationships() {
    const contact = await entityService.createEntity(
      'Contact',
      this.createContact()
    );

    const email = await entityService.createEntity('Email', {
      address: faker.internet.email()
    });

    const phone = await entityService.createEntity('Phone', {
      number: faker.phone.number()
    });

    const company = await entityService.createEntity(
      'Company',
      this.createCompany()
    );

    await relationshipService.createRelation(
      contact.data.id,
      email.data.id,
      'has_email'
    );

    await relationshipService.createRelation(
      contact.data.id,
      phone.data.id,
      'has_phone'
    );

    await relationshipService.createRelation(
      contact.data.id,
      company.data.id,
      'works_at'
    );

    return { contact, email, phone, company };
  }
}
```

### 6.2 Test Database Setup

```typescript
export class TestDatabaseSetup {
  static async createTestDatabase(): Promise<MainDatabaseService> {
    const db = new MainDatabaseService(':memory:');
    await db.initialize();
    await db.runMigrations();
    return db;
  }

  static async seedTestData(db: MainDatabaseService) {
    const entityService = new EntityService(db);
    const relationshipService = new RelationshipService(db);

    // Create sample contacts
    const contacts = await Promise.all(
      Array(10).fill(0).map(() =>
        entityService.createEntity(
          'Contact',
          TestDataFactory.createContact()
        )
      )
    );

    // Create sample companies
    const companies = await Promise.all(
      Array(5).fill(0).map(() =>
        entityService.createEntity(
          'Company',
          TestDataFactory.createCompany()
        )
      )
    );

    // Create relationships
    for (let i = 0; i < contacts.length; i++) {
      const companyIndex = i % companies.length;
      await relationshipService.createRelation(
        contacts[i].data.id,
        companies[companyIndex].data.id,
        'works_at'
      );
    }

    return { contacts, companies };
  }

  static async cleanup(db: MainDatabaseService) {
    await db.close();
  }
}
```

## 7. Integration Test Patterns

### 7.1 Service Integration Tests

```typescript
describe('Service Integration', () => {
  let services: {
    entity: EntityService;
    relationship: RelationshipService;
    search: SearchService;
    intelligence: IntelligenceService;
    workflow: WorkflowService;
  };

  beforeAll(async () => {
    const db = await TestDatabaseSetup.createTestDatabase();
    services = {
      entity: new EntityService(db),
      relationship: new RelationshipService(db),
      search: new SearchService(db),
      intelligence: new IntelligenceService(db),
      workflow: new WorkflowService(db)
    };
  });

  it('should complete full contact enrichment workflow', async () => {
    // Create contact from LinkedIn
    const linkedInHTML = loadTestHTML('linkedin-profile.html');
    const extractResult = await services.intelligence.extractEntities({
      html: linkedInHTML,
      url: 'https://linkedin.com/in/johndoe',
      parse_html: true,
      use_llm: true
    });

    expect(extractResult.success).toBe(true);
    const contact = extractResult.data.entities.find(e => e.type === 'Contact');
    expect(contact).toBeDefined();

    // Create contact entity
    const created = await services.entity.createEntity('Contact', contact.data);

    // Generate embedding
    await services.intelligence.generateEntityEmbedding(created.data.id);

    // Find duplicates
    const duplicates = await services.search.findDuplicateContacts(created.data);

    if (duplicates.data.groups.length > 0) {
      // Merge duplicates
      const mergeResult = await services.workflow.mergeContacts(
        created.data.id,
        duplicates.data.groups[0].entities.map(e => e.id)
      );
      expect(mergeResult.success).toBe(true);
    }

    // Verify final state
    const final = await services.entity.getEntity(created.data.id);
    expect(final.data.embedding).toBeDefined();
  });
});
```

## 8. Best Practices

### Test Organization
- Group tests by domain (entities, relationships, search)
- Use descriptive test names that explain the behavior
- Keep tests focused on single behaviors
- Use beforeEach/afterEach for clean state

### Performance Testing
- Always use in-memory database for unit tests
- Use real database for integration tests
- Test with realistic data volumes
- Monitor test execution time

### Data Integrity
- Test both success and failure cases
- Verify cascade operations
- Check transaction rollback behavior
- Validate constraint enforcement

### Mocking Strategy
- Mock external services (AI models, APIs)
- Use real database for KG operations
- Mock only at service boundaries
- Maintain mock consistency

---

This comprehensive testing guide ensures robust Knowledge Graph operations and maintains data integrity throughout PersonalFLOW's architecture.