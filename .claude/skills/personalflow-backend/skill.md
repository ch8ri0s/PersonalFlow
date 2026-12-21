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

// 4. Add the prefix once to IPC_CHANNEL_PREFIXES in src/shared/ipcChannelAllowlist.ts,
//    then expose the channel from a family module in src/main/preload/
```

### Service (throws typed errors)

```typescript
export class MyFeatureService {
  constructor(private readonly entityRepo: EntityRepository) {}

  async execute(params: MyFeatureRequest): Promise<MyFeatureResponse> {
    const entity = await this.entityRepo.findById(params.entity_id);
    if (!entity) throw new EntityNotFoundError(params.entity_id);

    const relations = params.options?.include_relations
      ? await this.entityRepo.getRelations(params.entity_id)
      : undefined;
    return { data: entity, relations };
  }
}
```

### Repository Method

```typescript
import type { IDatabaseAccess } from '../database/IDatabaseAccess';

export class EntityRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  async findById(id: string): Promise<Entity | null> {
    // IDatabaseAccess has no .get(): use .all() and take the first row
    const rows = this.db
      .prepare(
        `SELECT id, type, properties, created_at, updated_at
         FROM entities
         WHERE id = ? AND is_current = 1 AND deleted_at IS NULL`
      )
      .all(id) as EntityRow[];
    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      type: row.type,
      properties: JSON.parse(row.properties),
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  async create(
    type: EntityType,
    properties: Record<string, unknown>
  ): Promise<Entity> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO entities (id, type, properties, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(id, type, JSON.stringify(properties), now, now);

    return { id, type, properties, created_at: now, updated_at: now };
  }
}
```

### Workflow Service (Multi-step)

```typescript
export class ContactWorkflowService {
  constructor(
    private entityService: EntityService,
    private relationService: RelationshipService
  ) {}

  async createContactWithCompany(
    params: CreateContactParams
  ): Promise<Contact> {
    // 1. Create contact
    const contact = await this.entityService.createEntity('Contact', {
      first_name: params.first_name,
      last_name: params.last_name,
    });

    // 2. Create company relation if provided
    if (params.company_id) {
      try {
        await this.relationService.createRelation(
          contact.id,
          params.company_id,
          'works_at',
          { is_current: true }
        );
      } catch (error) {
        // Rollback contact creation, then rethrow the original error
        await this.entityService.deleteEntity(contact.id);
        throw error;
      }
    }

    return contact;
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
  WHERE type = 'Contact' AND is_current = 1 AND deleted_at IS NULL
`;

// Service responses
return {
  first_name: 'John',
  last_name: 'Doe',
  created_at: new Date().toISOString(),
};
```

## ServiceResult Pattern

Services throw typed errors (`EntityNotFoundError`, `ValidationError`, ... see `src/services/CLAUDE.md`); `IPCHandlerFactory` converts them to `ServiceResult<T>` (AD-6). `ServiceResult.error` is a string with a sibling `code` (`src/utils/ServiceResultBuilder.ts`).

## IPC Handler Checklist

- [ ] Contract types in `specs/NNN-feature/contracts/` or `src/contracts/<domain>/` (NOT `/src/electron/contracts/` — it doesn't exist)
- [ ] Zod schema for request validation
- [ ] Handler uses `factory.register<TReq, TRes>(...)`
- [ ] Registered in `registerHandlers.ts`
- [ ] Prefix added once in `src/shared/ipcChannelAllowlist.ts` and channel exposed from a family module in `src/main/preload/`
- [ ] New register module asserted in `registerHandlers.test.ts` (per group; no global count)
- [ ] Service throws typed errors; the factory returns `ServiceResult<T>`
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

> Read [gotchas.md](gotchas.md) before backend work: it lists pitfalls in migrations, handlers and services that fail silently.
> Migration scaffold: Run `bash .claude/skills/personalflow-backend/scripts/new-migration.sh <name>` to generate a correctly formatted migration file.

## Escalation

For complex handlers (multi-step workflows, batch operations, AI integration):

→ Use **@personalflow-backend** agent

```
@personalflow-backend implement a bulk contact import handler with deduplication
```

## Full Reference

→ `src/services/CLAUDE.md` + `src/electron/CLAUDE.md` - Backend & IPC guides (auto-loaded when editing those dirs)
