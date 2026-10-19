// SPDX-License-Identifier: EUPL-1.2
/**
 * `FilterAst` and `ViewConfig` — the Zod schemas shared by the IPC boundary,
 * the filter compiler and saved views (replica/architecture.md § Views and
 * filtering). Slice 1a subset: builtin + attr fields, eight operators.
 */
import { z } from 'zod';

export const FILTER_OPERATORS = [
  'eq',
  'neq',
  'in',
  'contains',
  'is_empty',
  'not_empty',
  'lt',
  'gt',
] as const;
export type FilterOperator = (typeof FILTER_OPERATORS)[number];

export const FieldRefSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('builtin'), name: z.string().min(1).max(64) }),
  z.object({
    kind: z.literal('attr'),
    attribute_id: z.string().min(1).max(64),
  }),
]);
export type FieldRef = z.infer<typeof FieldRefSchema>;

export interface FilterLeaf {
  field: FieldRef;
  operator: FilterOperator;
  value?: unknown;
}

export interface FilterGroup {
  op: 'and' | 'or';
  children: FilterNode[];
}

export type FilterNode = FilterGroup | FilterLeaf;

const FilterLeafSchema = z.object({
  field: FieldRefSchema,
  operator: z.enum(FILTER_OPERATORS),
  value: z.unknown().optional(),
});

export const FilterNodeSchema: z.ZodType<FilterNode> = z.lazy(() =>
  z.union([
    z.object({
      op: z.enum(['and', 'or']),
      children: z.array(FilterNodeSchema).max(30),
    }),
    FilterLeafSchema,
  ])
);

export const SortSchema = z.object({
  field: FieldRefSchema,
  direction: z.enum(['asc', 'desc']).default('asc'),
});
export type ViewSort = z.infer<typeof SortSchema>;

/** Persisted in `saved_views.config` and sent to `kg:records:query`. */
export const ViewConfigSchema = z.object({
  filter: FilterNodeSchema.nullable().default(null),
  sorts: z.array(SortSchema).max(3).default([]),
  columns: z.array(z.string().min(1).max(64)).max(100).default([]),
});
export type ViewConfig = z.infer<typeof ViewConfigSchema>;

export function isFilterGroup(node: FilterNode): node is FilterGroup {
  return 'op' in node;
}
