---
name: personalflow-backend
description: Use when creating IPC handlers, services, repositories, or migrations in PersonalFlow's Electron main process. Enforces Factory Pattern, ServiceResult, snake_case conventions, and migration file format.
allowed-tools: Read, Write, Edit
---

# PersonalFlow Backend Skill

PersonalFlow-specific backend scaffolding with correct IPC Factory Pattern, ServiceResult, and repository patterns.

## When I Activate

- New handler created in `src/electron/handlers/`
- New service created in `src/services/kg/`
- User mentions "handler", "IPC", "service", or "backend"

## Quick Templates

### IPC Handler (Factory Pattern)

```typescript
// 1. Contract types in specs/NNN-feature/contracts/myFeature.contract.ts (or src/contracts/<domain>/)
//    NOTE: /src/electron/contracts/ does NOT exist
import { z } from 'zod';

export interface MyFeatureRequest {
  entity_id: string;
  options?: {
    include_relations: boolean;
  };
}

export interface MyFeatureResponse {
  data: Entity;
  relations?: Relation[];
}

export const MyFeatureRequestSchema = z.object({
  entity_id: z.string().uuid(),
  options: z
    .object({
      include_relations: z.boolean().default(false),
    })
    .optional(),
});

// 2. Handler in /src/electron/handlers/migrated/myFeatureHandlers.ts
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import {
  MyFeatureRequestSchema,
  MyFeatureRequest,
  MyFeatureResponse,
} from '../../../../specs/NNN-feature/contracts/myFeature.contract';

export function registerMyFeatureHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  factory.register<MyFeatureRequest, MyFeatureResponse>({
    channel: 'my-feature:execute',
    schema: MyFeatureRequestSchema,
    handler: async (params, _event, _context) => {
      return services.myFeatureService.execute(params);
    },
  });
}

// 3. Register in /src/electron/handlers/registerHandlers.ts
registerAndLog(
  'My Feature handlers',
  factory,
  registerMyFeatureHandlers,
  services
);

// 4. Add to /src/main/preload.ts allowlist
const allowedChannelPrefixes = ['my-feature:'];
```

### Service with ServiceResult

```typescript
import type { ServiceResult } from '@/types/service';
import { EntityRepository } from '@/repositories/EntityRepository';

export class MyFeatureService {
  constructor(private entityRepo: EntityRepository) {}

  async execute(
    params: MyFeatureRequest
  ): Promise<ServiceResult<MyFeatureResponse>> {
    try {
      const entity = await this.entityRepo.findById(params.entity_id);

      if (!entity) {
        return {
          success: false,
          error: {
            code: 'ENTITY_NOT_FOUND',
            message: `Entity ${params.entity_id} not found`,
          },
        };
      }

      let relations: Relation[] | undefined;
      if (params.options?.include_relations) {
        relations = await this.entityRepo.getRelations(params.entity_id);
      }

      return {
        success: true,
        data: { data: entity, relations },
      };
    } catch (error) {
      return {
        success: false,
        error: {
          code: 'EXECUTION_FAILED',
          message: error instanceof Error ? error.message : 'Unknown error',
        },
      };
    }
  }
}
```

### Repository Method

```typescript
import Database from 'better-sqlite3';

export class EntityRepository {
  constructor(private db: Database.Database) {}

  async findById(id: string): Promise<Entity | null> {
    const stmt = this.db.prepare(`
      SELECT id, entity_type, data, created_at, updated_at
      FROM entities
      WHERE id = ? AND deleted_at IS NULL
    `);

    const row = stmt.get(id) as EntityRow | undefined;
    if (!row) return null;

    return {
      id: row.id,
      entity_type: row.entity_type,
      data: JSON.parse(row.data),
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  async create(
    entity_type: EntityType,
    data: Record<string, unknown>
  ): Promise<Entity> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    const stmt = this.db.prepare(`
      INSERT INTO entities (id, entity_type, data, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `);

    stmt.run(id, entity_type, JSON.stringify(data), now, now);

    return { id, entity_type, data, created_at: now, updated_at: now };
  }
}
```

### Workflow Service (Multi-step)

```typescript
import type { ServiceResult } from '@/types/service';

export class ContactWorkflowService {
  constructor(
    private entityService: EntityService,
    private relationService: RelationshipService
  ) {}

  async createContactWithCompany(
    params: CreateContactParams
  ): Promise<ServiceResult<Contact>> {
    // 1. Create contact
    const contactResult = await this.entityService.createEntity('Contact', {
      first_name: params.first_name,
      last_name: params.last_name,
    });

    if (!contactResult.success) {
      return contactResult;
    }

    // 2. Create company relation if provided
    if (params.company_id) {
      const relationResult = await this.relationService.createRelation(
        contactResult.data.id,
        params.company_id,
        'works_at',
        { is_current: true }
      );

      if (!relationResult.success) {
        // Rollback contact creation
        await this.entityService.deleteEntity(contactResult.data.id);
        return {
          success: false,
          error: {
            code: 'RELATION_FAILED',
            message: 'Failed to link contact to company',
          },
        };
      }
    }

    return contactResult;
  }
}
```

## Naming Convention: snake_case

**Backend always uses snake_case:**

```typescript
// Database columns and service params
interface CreateContactParams {
  first_name: string; // NOT firstName
  last_name: string; // NOT lastName
  company_id?: string; // NOT companyId
  is_current: boolean; // NOT isCurrent
}

// SQL queries
const query = `
  SELECT first_name, last_name, is_current
  FROM entities
  WHERE entity_type = 'Contact' AND deleted_at IS NULL
`;

// Service responses
return {
  success: true,
  data: {
    first_name: 'John',
    last_name: 'Doe',
    created_at: new Date().toISOString(),
  },
};
```

## ServiceResult Pattern

```typescript
interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}

// Always return ServiceResult from services
async function doSomething(): Promise<ServiceResult<Data>> {
  try {
    const data = await performAction();
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: {
        code: 'ACTION_FAILED',
        message: error.message,
      },
    };
  }
}
```

## Performance Patterns

```typescript
// Batch operations with transactions
const insertMany = this.db.transaction((entities: Entity[]) => {
  const stmt = this.db.prepare(`
    INSERT INTO entities (id, entity_type, data)
    VALUES (?, ?, ?)
  `);
  for (const entity of entities) {
    stmt.run(entity.id, entity.entity_type, JSON.stringify(entity.data));
  }
});
insertMany(contacts); // 100x faster than individual inserts

// Avoid N+1 - use batch queries
const entityIds = entities.map((e) => e.id);
const relations = await this.relationRepo.batchFindBySourceIds(entityIds);

// Use prepared statements (auto-cached by better-sqlite3)
const stmt = this.db.prepare('SELECT * FROM entities WHERE id = ?');
```

## IPC Handler Checklist

- [ ] Contract types in `specs/NNN-feature/contracts/` or `src/contracts/<domain>/` (NOT `/src/electron/contracts/` — it doesn't exist)
- [ ] Zod schema for request validation
- [ ] Handler uses `factory.register<TReq, TRes>(...)`
- [ ] Registered in `registerHandlers.ts`
- [ ] Exposed in preload — BOTH `src/main/preload.ts` allowlist AND the matching channel module in `src/main/preload/`
- [ ] Handler-count assertion updated in the registration test
- [ ] Returns `ServiceResult<T>`
- [ ] Uses `snake_case` for all parameters

## File Structure

```
specs/NNN-feature/
└── contracts/            # IPC request/response types (spec-kit layout)
src/
├── contracts/            # Shared contract types (e.g. dedup/)
├── electron/
│   └── handlers/
│       └── migrated/     # Factory-pattern handlers
├── services/kg/          # Business logic
│   ├── EntityService.ts
│   └── workflows/        # Multi-step operations
└── repositories/         # Data access
```

## Gotchas

> **MUST READ before backend work.** See [gotchas.md](gotchas.md) for critical pitfalls in migrations, handlers, and services.
> Migration scaffold: Run `bash .claude/skills/personalflow-backend/scripts/new-migration.sh <name>` to generate a correctly formatted migration file.

## Escalation

For complex handlers (multi-step workflows, batch operations, AI integration):

→ Use **@personalflow-backend** agent

```
@personalflow-backend implement a bulk contact import handler with deduplication
```

## Full Reference

→ `src/services/CLAUDE.md` + `src/electron/CLAUDE.md` - Backend & IPC guides (auto-loaded when editing those dirs)
