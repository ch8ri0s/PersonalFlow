# PersonalFLOW Code Generation CLI

## Overview

The PersonalFLOW Code Generation CLI provides automated code generation tools to accelerate development and ensure consistency across the codebase. Generate services, entities, migrations, IPC handlers, and tests with a single command.

## Installation

The CLI tools are included in the PersonalFLOW repository and don't require separate installation. All generators are available via npm scripts.

## Available Generators

### 1. Service Generator

Generate a new Knowledge Graph service following PersonalFLOW patterns.

**Command:**
```bash
npm run generate service <ServiceName>
# or
npm run generate:service <ServiceName>
```

**Example:**
```bash
npm run generate service TaskService
```

**Generated Files:**
- `src/services/kg/TaskService.ts` - Service implementation with:
  - BaseService extension
  - Metrics tracking
  - Structured logging
  - Request context handling
  - Example CRUD operations

**Next Steps:**
1. Implement service methods
2. Add service to dependency injection
3. Generate IPC handlers: `npm run generate handler taskHandlers`
4. Generate tests: `npm run generate test src/services/kg/TaskService.ts`

---

### 2. Entity Generator

Generate entity type definitions, Zod schemas, and transformers.

**Command:**
```bash
npm run generate entity <EntityType>
# or
npm run generate:entity <EntityType>
```

**Example:**
```bash
npm run generate entity Task
```

**Generated Files:**
- `src/types/entities/Task.ts` - TypeScript interfaces
- `src/schemas/entities/TaskSchema.ts` - Zod validation schemas
- `src/lib/transformers/TaskTransformer.ts` - snake_case ↔ camelCase converters

**Generated Components:**

**1. Type Definition (`Task.ts`)**
```typescript
export interface TaskProperties {
  name: string;
  description?: string;
  created_at?: string;
  updated_at?: string;
}

export interface TaskEntity extends Entity {
  type: 'Task';
  properties: TaskProperties;
}

export interface Task {
  id: string;
  name: string;
  description?: string;
  createdAt?: Date;
  updatedAt?: Date;
}
```

**2. Zod Schema (`TaskSchema.ts`)**
```typescript
export const TaskPropertiesSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
  // ...
});

export const CreateTaskSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
});
```

**3. Transformer (`TaskTransformer.ts`)**
```typescript
export async function transformEntityToTask(
  entity: Entity,
  db?: DatabaseService
): Promise<Task> {
  // Converts database entity (snake_case) to frontend model (camelCase)
}

export function transformTaskToEntity(
  task: Partial<Task>
): Partial<Entity> {
  // Converts frontend model to database entity
}
```

**Next Steps:**
1. Add `Task` to `EntityType` union in `EntityService.ts`
2. Update `ValidationService` with Task validation
3. Add transformer to export in `src/lib/transformers/index.ts`
4. Create migration if needed: `npm run generate migration add-task-entity`

---

### 3. Migration Generator

Generate timestamped database migration files.

**Command:**
```bash
npm run generate migration <description>
# or
npm run generate:migration <description>
```

**Example:**
```bash
npm run generate migration add-task-priority-field
```

**Generated Files:**
- `src/database/migrations/20251030T120000-add-task-priority-field.ts`

**Generated Structure:**
```typescript
export const migrationId = '20251030T120000';
export const migrationName = 'add-task-priority-field';

export function up(db: Database): void {
  // Apply migration
  // Includes examples for:
  // - Creating tables
  // - Adding columns
  // - Creating indexes
  // - Data migrations
}

export function down(db: Database): void {
  // Rollback migration
  // Includes examples for:
  // - Dropping tables
  // - Removing columns
  // - Dropping indexes
  // - Reversing data changes
}
```

**Next Steps:**
1. Implement `up()` and `down()` methods
2. Test migration: `npm run migration:up`
3. Test rollback: `npm run migration:down`
4. Commit the migration file

**Migration Examples:**

**Creating a Table:**
```typescript
export function up(db: Database): void {
  db.exec(`
    CREATE TABLE tasks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT,
      priority INTEGER DEFAULT 0,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.exec(`
    CREATE INDEX idx_tasks_status ON tasks(status);
    CREATE INDEX idx_tasks_priority ON tasks(priority DESC);
  `);
}
```

**Adding a Column:**
```typescript
export function up(db: Database): void {
  db.exec(`
    ALTER TABLE entities
    ADD COLUMN priority INTEGER DEFAULT 0
  `);

  db.exec(`
    CREATE INDEX idx_entities_priority ON entities(priority)
  `);
}
```

---

### 4. IPC Handler Generator

Generate IPC handlers with factory pattern and Zod validation.

**Command:**
```bash
npm run generate handler <handlerName>
# or
npm run generate:handler <handlerName>
```

**Example:**
```bash
npm run generate handler taskHandlers
```

**Generated Files:**
- `src/electron/handlers/migrated/taskHandlers.ts`

**Generated Structure:**
```typescript
// Zod validation schemas
const CreateTaskSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
});

// IPC handlers using factory pattern
export function registerTaskHandlers() {
  ipcHandlerFactory.register({
    channel: 'task:create',
    schema: CreateTaskSchema,
    handler: async (params, _event, context) => {
      // Implementation
    },
  });

  // Handlers for: create, get, update, delete, list
}
```

**Features:**
- ✅ Factory pattern integration
- ✅ Automatic error handling
- ✅ Request/response logging
- ✅ Metrics tracking
- ✅ Zod validation
- ✅ Type-safe parameters

**Next Steps:**
1. Implement handler logic
2. Register handlers in `registerHandlers.ts`
3. Add additional validation rules
4. Test handlers in renderer process

---

### 5. Test Generator

Generate Vitest test files for existing code.

**Command:**
```bash
npm run generate test <filePath>
# or
npm run generate:test <filePath>
```

**Example:**
```bash
npm run generate test src/services/kg/TaskService.ts
```

**Generated Files:**
- `src/services/kg/TaskService.test.ts`

**Generated Structure:**

**For Services:**
```typescript
describe('TaskService', () => {
  let service: TaskService;
  let db: DatabaseService;

  beforeEach(async () => {
    db = createTestDatabase();
    service = new TaskService(db);
    await service.initialize();
  });

  afterEach(() => {
    cleanupTestDatabase(db);
  });

  describe('initialization', () => {
    it('should initialize successfully', async () => {
      // Test implementation
    });
  });

  describe('core operations', () => {
    // CRUD operation tests
  });

  describe('edge cases', () => {
    // Edge case tests
  });

  describe('performance', () => {
    // Performance tests
  });
});
```

**For Components:**
```typescript
describe('TaskList', () => {
  it('should render without crashing', () => {
    render(<TaskList />);
  });

  it('should display tasks correctly', () => {
    // Test implementation
  });

  it('should handle user interactions', () => {
    // Test implementation
  });
});
```

**Next Steps:**
1. Implement test cases
2. Run tests: `npm test src/services/kg/TaskService.test.ts`
3. Add edge cases and error scenarios
4. Aim for >90% code coverage

---

## Common Workflows

### Creating a New Feature

**1. Generate Entity:**
```bash
npm run generate entity Meeting
```

**2. Generate Service:**
```bash
npm run generate service MeetingService
```

**3. Generate Migration:**
```bash
npm run generate migration add-meeting-entity
```

**4. Generate IPC Handlers:**
```bash
npm run generate handler meetingHandlers
```

**5. Generate Tests:**
```bash
npm run generate test src/services/kg/MeetingService.ts
```

### Adding a Database Field

**1. Generate Migration:**
```bash
npm run generate migration add-meeting-duration-field
```

**2. Implement Migration:**
```typescript
export function up(db: Database): void {
  db.exec(`
    ALTER TABLE entities
    ADD COLUMN duration INTEGER
  `);
}
```

**3. Update Schema:**
Update `MeetingSchema.ts` to include duration field

**4. Update Transformer:**
Update `MeetingTransformer.ts` to handle duration

### Creating Custom IPC Handlers

**1. Generate Handler Template:**
```bash
npm run generate handler analyticsHandlers
```

**2. Customize Handlers:**
```typescript
// Add custom handlers beyond CRUD
ipcHandlerFactory.register({
  channel: 'analytics:generate-report',
  schema: GenerateReportSchema,
  handler: async (params, _event, context) => {
    // Custom logic
  },
});
```

---

## Best Practices

### Service Generation

✅ **DO:**
- Follow naming convention: `<Feature>Service`
- Implement all CRUD operations
- Add comprehensive logging and metrics
- Use request context for tracing
- Handle errors gracefully

❌ **DON'T:**
- Skip error handling
- Forget to add metrics tracking
- Miss request context propagation
- Ignore validation

### Entity Generation

✅ **DO:**
- Use PascalCase for entity types (Task, Meeting, Note)
- Define clear property types
- Include created_at and updated_at
- Create comprehensive Zod schemas
- Implement bidirectional transformers

❌ **DON'T:**
- Use ambiguous names
- Skip validation schemas
- Forget snake_case ↔ camelCase conversion
- Miss optional field handling

### Migration Generation

✅ **DO:**
- Use descriptive migration names
- Implement both up() and down()
- Test migrations before committing
- Add indexes for query optimization
- Include data migration logic if needed

❌ **DON'T:**
- Skip rollback implementation
- Forget to test on production-like data
- Miss foreign key constraints
- Ignore index performance

### Handler Generation

✅ **DO:**
- Use factory pattern consistently
- Add Zod validation for all inputs
- Implement error handling
- Return ServiceResult types
- Add rate limiting for expensive operations

❌ **DON'T:**
- Bypass validation
- Return raw errors to client
- Skip authentication checks
- Forget correlation IDs

### Test Generation

✅ **DO:**
- Test happy path and error cases
- Include edge case scenarios
- Test performance for critical operations
- Use test data builders
- Aim for >90% coverage

❌ **DON'T:**
- Skip error scenario tests
- Test only happy paths
- Ignore performance testing
- Forget cleanup in afterEach()

---

## Troubleshooting

### Generator Fails to Create File

**Error:** `Generator failed: File already exists`

**Solution:** Delete existing file or rename it before generating.

### Import Paths Not Resolving

**Error:** Module not found errors after generation

**Solution:**
1. Run `npm run typecheck` to verify paths
2. Check `tsconfig.json` path mappings
3. Restart TypeScript server in IDE

### Generated Tests Don't Run

**Error:** Test file not found or import errors

**Solution:**
1. Verify file is in correct location
2. Check test file extension (.test.ts)
3. Run `npm test` to ensure Vitest is configured

### Migration Timestamp Conflict

**Error:** Migration ID already exists

**Solution:** Delete conflicting migration or wait 1 second before regenerating.

---

## Examples

### Complete Feature Example

Let's create a complete "Task" feature:

```bash
# 1. Generate entity
npm run generate entity Task

# 2. Generate service
npm run generate service TaskService

# 3. Generate migration
npm run generate migration add-task-entity

# 4. Implement migration
# Edit: src/database/migrations/<timestamp>-add-task-entity.ts

# 5. Generate IPC handlers
npm run generate handler taskHandlers

# 6. Generate tests
npm run generate test src/services/kg/TaskService.ts

# 7. Run tests
npm test src/services/kg/TaskService.test.ts

# 8. Run type check
npm run typecheck
```

### Custom Entity with Relations

```bash
# Generate main entity
npm run generate entity Project

# Generate related entities
npm run generate entity ProjectMember
npm run generate entity ProjectTask

# Generate service
npm run generate service ProjectService

# Generate migration with relations
npm run generate migration add-project-relations
```

---

## Advanced Usage

### Custom Templates

To customize generator templates, edit files in:
- `scripts/generators/service-generator.cjs`
- `scripts/generators/entity-generator.cjs`
- `scripts/generators/migration-generator.cjs`
- `scripts/generators/handler-generator.cjs`
- `scripts/generators/test-generator.cjs`

### Extending Generators

Add new generators by:

1. Create new generator file: `scripts/generators/my-generator.cjs`
2. Export generator function
3. Add to `scripts/generate.cjs`:
```javascript
const generators = {
  // ... existing generators
  myfeature: require('./generators/my-generator.cjs'),
};
```
4. Add npm script to `package.json`:
```json
{
  "scripts": {
    "generate:myfeature": "node scripts/generate.cjs myfeature"
  }
}
```

---

## Contributing

When adding new generators:

1. Follow existing patterns
2. Include comprehensive examples
3. Add validation and error handling
4. Update this documentation
5. Add tests for generator logic
6. Submit PR with examples

---

## See Also

- [Service Architecture](./01-service-architecture.md)
- [Data Architecture](./02-data-architecture.md)
- [Testing Guide](./testing-guide.md)
- [Migration Guide](./migration-guide.md)
