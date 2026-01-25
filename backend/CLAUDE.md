# Backend Development Guide

Backend-specific guidance for PersonalFlow services, repositories, and IPC handlers.

**Naming Convention**: Backend uses `snake_case` for all properties and parameters.
→ See [Naming Conventions](/docs/04-specification/patterns/naming-conventions.md)

**IPC Pattern**: Use Factory Pattern with Zod validation.
→ **Skill**: `personalflow-backend` for quick templates
→ **Agent**: `@personalflow-backend` for complex multi-file work

## Service Architecture

### Core Services (7 Facades)

| Service             | Purpose                          |
| ------------------- | -------------------------------- |
| EntityService       | Entity CRUD, validation, queries |
| RelationshipService | Relationship CRUD, traversal     |
| SearchService       | Semantic search, deduplication   |
| IntelligenceService | AI embeddings, entity extraction |
| SettingsService     | Application settings             |
| UserService         | User preferences, authentication |
| WorkflowService     | Contact workflows, bulk ops      |

→ **Migration Details**: [`/docs/05-implementation/service-facade-migrations.md`](/docs/05-implementation/service-facade-migrations.md)

### Import Patterns

```typescript
// Production code - Type-only imports (avoid circular deps)
import type { Entity, EntityType } from '../services/kg/EntityService.types';

// Tests - Import facade
import { EntityService } from '../services/kg/EntityServiceFacade';
```

### Workflow Services

Specialized services for multi-step operations:
- `ContactWorkflowService` - Contact creation with relationships
- `ContactRelationService` - Contact relationship management
- `EntityMergeService` - Entity deduplication and merging
- `BulkImportService` - Batch entity import/export

## Repository Pattern

```typescript
class BaseRepository<T> implements IRepository<T> {
  async findById(id: string): Promise<T | null>;
  async findAll(filter?: Filter): Promise<T[]>;
  async create(data: Partial<T>): Promise<T>;
  async update(id: string, data: Partial<T>): Promise<T>;
  async delete(id: string): Promise<void>;
}
```

## Error Handling

### Error Types

| Error                 | HTTP | When                          |
| --------------------- | ---- | ----------------------------- |
| EntityNotFoundError   | 404  | Entity doesn't exist          |
| ValidationError       | 400  | Invalid input data            |
| DuplicateEntityError  | 409  | Entity already exists         |
| RelationError         | 409  | Relationship constraint       |
| DatabaseError         | 500  | SQLite errors                 |

### Service Layer Pattern

```typescript
async function getContact(id: string): Promise<Entity> {
  const entity = await entityRepo.findById(id);
  if (!entity) {
    throw new EntityNotFoundError(`Contact ${id} not found`);
  }
  return entity;
}
```

## Performance Best Practices

### Use Indexed Fields

```typescript
// CORRECT - Uses indexed entity_type field
const contacts = db.prepare(`
  SELECT * FROM entities
  WHERE entity_type = 'Contact' AND deleted_at IS NULL
`).all();

// WRONG - JSON extraction without index is slow
const contacts = db.prepare(`
  SELECT * FROM entities
  WHERE json_extract(data, '$.email') LIKE '%@example.com'
`).all();
```

**Available Indexes:**
- `idx_entities_type_deleted` - entity_type + deleted_at
- `idx_entities_created` - created_at
- `idx_relations_source_type` - source_id + relation_type
- `idx_relations_target_type` - target_id + relation_type

### Batch Operations

```typescript
// CORRECT - Single transaction
const insertMany = db.transaction((entities) => {
  const stmt = db.prepare('INSERT INTO entities (id, entity_type, data) VALUES (?, ?, ?)');
  for (const entity of entities) {
    stmt.run(entity.id, entity.entity_type, JSON.stringify(entity.data));
  }
});
insertMany(contacts); // 100x faster

// WRONG - Individual inserts
for (const entity of entities) {
  await entityService.createEntity(entity.entity_type, entity.data);
}
```

### Avoid N+1 Queries

```typescript
// CORRECT - Single batch query
const contactIds = contacts.map(c => c.id);
const relations = await relationService.batchTraverse(contactIds, 'has_email');

// WRONG - N+1 queries
for (const contact of contacts) {
  const emails = await relationService.traverse(contact.id, 'has_email');
}
```

## Testing

### Service Tests (Real SQLite)

```typescript
describe('EntityService', () => {
  let service: EntityService;
  let db: Database;

  beforeEach(() => {
    db = setupTestDatabase(); // Real SQLite in-memory
    service = new EntityService(db);
  });

  it('creates contact with snake_case data', async () => {
    const contact = await service.createEntity('Contact', {
      first_name: 'John',
      last_name: 'Doe'
    });
    expect(contact.data.first_name).toBe('John');
  });
});
```

## Troubleshooting

### Database Issues

**SQLITE_CORRUPT**: Reset development database
```bash
rm ~/Library/Application\ Support/PersonalFlow/database-dev.db
npm run migration:up
```

**SQLITE_LOCKED**: Use singleton database instance
```typescript
const db = DatabaseManager.getInstance(); // Correct
```

### AI Provider Issues

**Ollama connection failed**: Falls back to Transformers.js automatically

**Model download timeout**: Run `npm run setup-ai`

### IPC Issues

**Handler not responding**: Ensure handler registered before window creation

---

→ **Return to**: [Main CLAUDE.md](/CLAUDE.md)
→ **See also**: [Frontend Guide](/frontend/CLAUDE.md) | [Database Guide](/database/CLAUDE.md)
