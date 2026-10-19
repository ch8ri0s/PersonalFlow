// SPDX-License-Identifier: EUPL-1.2
/**
 * Typed-records IPC handlers (ADR-0047 / ADR-0048, slice 1a):
 *
 *   kg:attribute:{list,create,option:upsert,value:set}
 *   kg:records:query · kg:view:{list,create,update} · kg:history:field
 *
 * Thin by design: Zod at the boundary, delegate, wrap in `ServiceResult`.
 * A `ValidationError` from a service (codec, fail-closed filter compiler)
 * becomes `code: 'VALIDATION_ERROR'`. Value writes from the renderer are
 * always `set_by: 'user'` — the payload cannot choose its own source.
 */
import { z } from 'zod';
import { ValidationError } from '../../../utils/errors';
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { RecordsHandlerServices } from './records-services.types';
import { OPTION_COLORS } from '../../../services/kg/records/AttributeDefinitionService';
import { SUPPORTED_FIELD_TYPES } from '../../../services/kg/records/records.types';

const READ_LIMIT = { maxRequests: 300, windowMs: 60000 };
const WRITE_LIMIT = { maxRequests: 120, windowMs: 60000 };

const Id = z.string().min(1).max(64);
const EntityType = z.literal('Contact');
const Color = z.enum(OPTION_COLORS);
const Scalar = z.union([z.string().max(10_000), z.number(), z.null()]);

const ListAttributesSchema = z.object({
  entity_type: EntityType,
  include_archived: z.boolean().default(false),
});

const CreateAttributeSchema = z.object({
  target: z.object({ entity_type: EntityType }),
  title: z.string().trim().min(1).max(120),
  field_type: z.enum(SUPPORTED_FIELD_TYPES),
  description: z.string().max(2000).nullable().optional(),
  options: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(120),
        color: Color.optional(),
      })
    )
    .max(100)
    .optional(),
});

const UpsertOptionSchema = z.object({
  attribute_id: Id,
  option: z.object({
    id: Id.optional(),
    title: z.string().trim().min(1).max(120),
    color: Color.optional(),
    position: z.number().int().min(0).max(10_000).optional(),
  }),
});

const SetValuesSchema = z.object({
  entity_id: Id,
  values: z.record(Id, Scalar),
});

const RecordsQuerySchema = z.object({
  entity_type: EntityType,
  view_config: z.unknown(),
  limit: z.number().int().min(1).max(200).default(50),
  offset: z.number().int().min(0).default(0),
});

const ListViewsSchema = z.object({ entity_type: EntityType });

const CreateViewSchema = z.object({
  entity_type: EntityType,
  name: z.string().trim().min(1).max(80),
  config: z.unknown(),
});

const UpdateViewSchema = z.object({
  id: Id,
  patch: z
    .object({
      name: z.string().trim().min(1).max(80).optional(),
      config: z.unknown().optional(),
    })
    .refine((p) => p.name !== undefined || p.config !== undefined, {
      message: 'patch must change name or config',
    }),
});

const FieldHistorySchema = z.object({
  entity_id: Id,
  field: z.string().min(1).max(80),
});

type Result =
  | { success: true; data: unknown }
  | { success: false; error: string; code?: string };

/** The services are synchronous (better-sqlite3); the factory wants a promise. */
function run<S>(
  channel: string,
  service: S | null | undefined,
  call: (service: S) => unknown
): Promise<Result> {
  return Promise.resolve(runSync(channel, service, call));
}

function runSync<S>(
  channel: string,
  service: S | null | undefined,
  call: (service: S) => unknown
): Result {
  if (!service) {
    return {
      success: false,
      error: 'Typed records service not available',
      code: 'SERVICE_UNAVAILABLE',
    };
  }
  try {
    return { success: true, data: call(service) };
  } catch (error) {
    if (error instanceof ValidationError) {
      return { success: false, error: error.message, code: 'VALIDATION_ERROR' };
    }
    return {
      success: false,
      error: error instanceof Error ? error.message : `${channel} failed`,
    };
  }
}

export function registerRecordsHandlers(
  factory: IPCHandlerFactory,
  services: RecordsHandlerServices
): void {
  factory.register({
    channel: 'kg:attribute:list',
    schema: ListAttributesSchema,
    rateLimit: READ_LIMIT,
    handler: (params) =>
      run('kg:attribute:list', services.attributeDefinitions, (s) =>
        s.list({
          entity_type: params.entity_type,
          include_archived: params.include_archived,
        })
      ),
  });

  factory.register({
    channel: 'kg:attribute:create',
    schema: CreateAttributeSchema,
    rateLimit: WRITE_LIMIT,
    handler: (params) =>
      run('kg:attribute:create', services.attributeDefinitions, (s) =>
        s.create({
          entity_type: params.target.entity_type,
          title: params.title,
          field_type: params.field_type,
          description: params.description,
          options: params.options,
        })
      ),
  });

  factory.register({
    channel: 'kg:attribute:option:upsert',
    schema: UpsertOptionSchema,
    rateLimit: WRITE_LIMIT,
    handler: (params) =>
      run('kg:attribute:option:upsert', services.attributeDefinitions, (s) =>
        s.upsertOption(params)
      ),
  });

  factory.register({
    channel: 'kg:attribute:value:set',
    schema: SetValuesSchema,
    rateLimit: WRITE_LIMIT,
    handler: (params) =>
      run('kg:attribute:value:set', services.attributeValues, (s) =>
        s.setValues({
          entity_id: params.entity_id,
          values: params.values,
          set_by: 'user',
        })
      ),
  });

  factory.register({
    channel: 'kg:records:query',
    schema: RecordsQuerySchema,
    rateLimit: READ_LIMIT,
    handler: (params) =>
      run('kg:records:query', services.recordsQuery, (s) => s.query(params)),
  });

  factory.register({
    channel: 'kg:view:list',
    schema: ListViewsSchema,
    rateLimit: READ_LIMIT,
    handler: (params) =>
      run('kg:view:list', services.savedViews, (s) => s.list(params)),
  });

  factory.register({
    channel: 'kg:view:create',
    schema: CreateViewSchema,
    rateLimit: WRITE_LIMIT,
    handler: (params) =>
      run('kg:view:create', services.savedViews, (s) => s.create(params)),
  });

  factory.register({
    channel: 'kg:view:update',
    schema: UpdateViewSchema,
    rateLimit: WRITE_LIMIT,
    handler: (params) =>
      run('kg:view:update', services.savedViews, (s) => s.update(params)),
  });

  factory.register({
    channel: 'kg:history:field',
    schema: FieldHistorySchema,
    rateLimit: READ_LIMIT,
    handler: (params) =>
      run('kg:history:field', services.fieldHistory, (s) => s.forField(params)),
  });
}
