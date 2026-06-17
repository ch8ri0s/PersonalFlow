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

| Error                | HTTP | When                    |
| -------------------- | ---- | ----------------------- |
| EntityNotFoundError  | 404  | Entity doesn't exist    |
| ValidationError      | 400  | Invalid input data      |
| DuplicateEntityError | 409  | Entity already exists   |
| RelationError        | 409  | Relationship constraint |
| DatabaseError        | 500  | SQLite errors           |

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

## Non-Obvious Patterns

**ServiceResult.data is not a discriminated union** — `.data` stays `T | undefined` even after `if (!result.success) return;`. Always guard `|| !data` and hoist before spreading.

**Mutations must broadcast** — Handlers that bypass `dataService.query` (merge, undo, importers, plugins) leave live views stale. Always emit `kg:change` via `broadcastKgChange()` with lowercase `entityType`.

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
      last_name: 'Doe',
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
