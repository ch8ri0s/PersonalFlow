// SPDX-License-Identifier: EUPL-1.2
/**
 * Typed-records IPC operations (ADR-0047 / ADR-0048, slice 1a).
 *
 * Renderer-side (camelCase) shapes for the channels handled by
 * `src/electron/handlers/migrated/recordsHandlers.ts`:
 *
 *   kg:attribute:{list,create} · kg:attribute:option:upsert ·
 *   kg:attribute:value:set · kg:records:query · kg:view:{list,create,update} ·
 *   kg:history:field
 *
 * Map keys inside `values` are attribute ids and cross the bridge unchanged.
 */
import type { ServiceResult } from '../createIPCClient';

export type RecordFieldType = 'text' | 'number' | 'select' | 'date';
export type OptionColor =
  'gray' | 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink';
export type RecordValue = string | number | null;

export interface AttributeOptionRecord {
  id: string;
  attributeId: string;
  title: string;
  color: OptionColor;
  position: number;
  isArchived: 0 | 1;
  createdAt: number;
}

export interface AttributeDefinitionRecord {
  id: string;
  targetKind: 'entity' | 'list';
  entityType: string | null;
  listId: string | null;
  apiSlug: string;
  title: string;
  description: string | null;
  fieldType: RecordFieldType;
  isRequired: 0 | 1;
  isArchived: 0 | 1;
  config: Record<string, unknown>;
  position: number;
  createdAt: number;
  updatedAt: number;
  options: AttributeOptionRecord[];
}

export type FilterFieldRef =
  | {
      kind: 'builtin';
      name: 'id' | 'name' | 'created_at' | 'updated_at' | 'last_interaction_at';
    }
  | { kind: 'attr'; attributeId: string };

export type FilterOperator =
  'eq' | 'neq' | 'in' | 'contains' | 'is_empty' | 'not_empty' | 'lt' | 'gt';

export interface FilterLeafInput {
  field: FilterFieldRef;
  operator: FilterOperator;
  value?: RecordValue | RecordValue[];
}

export interface FilterGroupInput {
  op: 'and' | 'or';
  children: FilterNodeInput[];
}

export type FilterNodeInput = FilterGroupInput | FilterLeafInput;

export interface ViewConfigInput {
  filter?: FilterNodeInput | null;
  sorts?: Array<{ field: FilterFieldRef; direction?: 'asc' | 'desc' }>;
  columns?: string[];
}

export interface SavedViewRecord {
  id: string;
  scopeKind: 'entity' | 'list';
  entityType: string | null;
  listId: string | null;
  name: string;
  viewType: 'table' | 'kanban';
  config: ViewConfigInput;
  position: number;
  isDefault: 0 | 1;
  createdAt: number;
  updatedAt: number;
}

export interface RecordRowRecord {
  id: string;
  name: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  lastInteractionAt: string | null;
  values: Record<string, RecordValue>;
}

export interface FieldChangeRecord {
  id: string;
  entityId: string;
  observedAt: string;
  field: string;
  listId: string | null;
  oldValue: RecordValue;
  newValue: RecordValue;
  source: string;
}

export interface AttributeOperations {
  list: (params: {
    entityType: 'Contact';
    includeArchived?: boolean;
  }) => Promise<ServiceResult<AttributeDefinitionRecord[]>>;
  create: (params: {
    target: { entityType: 'Contact' };
    title: string;
    fieldType: RecordFieldType;
    description?: string | null;
    options?: Array<{ title: string; color?: OptionColor }>;
  }) => Promise<ServiceResult<AttributeDefinitionRecord>>;
}

export interface AttributeOptionOperations {
  upsert: (params: {
    attributeId: string;
    option: {
      id?: string;
      title: string;
      color?: OptionColor;
      position?: number;
    };
  }) => Promise<ServiceResult<AttributeOptionRecord>>;
}

export interface AttributeValueOperations {
  set: (params: {
    entityId: string;
    values: Record<string, RecordValue>;
  }) => Promise<ServiceResult<{ changed: string[] }>>;
}

export interface RecordsOperations {
  query: (params: {
    entityType: 'Contact';
    viewConfig: ViewConfigInput;
    limit?: number;
    offset?: number;
  }) => Promise<ServiceResult<{ rows: RecordRowRecord[]; total: number }>>;
}

export interface ViewOperations {
  list: (params: {
    entityType: 'Contact';
  }) => Promise<ServiceResult<SavedViewRecord[]>>;
  create: (params: {
    entityType: 'Contact';
    name: string;
    config: ViewConfigInput;
  }) => Promise<ServiceResult<SavedViewRecord>>;
  update: (params: {
    id: string;
    patch: { name?: string; config?: ViewConfigInput };
  }) => Promise<ServiceResult<SavedViewRecord>>;
}

export interface HistoryOperations {
  field: (params: {
    entityId: string;
    field: string;
  }) => Promise<ServiceResult<FieldChangeRecord[]>>;
}
