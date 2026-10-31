// SPDX-License-Identifier: EUPL-1.2
/**
 * Field → strategy dispatch (Story 52.5, absorbs Epic 41.1 AC6).
 *
 * `resolve(field)` maps a field name to the `FieldStrategy` that should
 * merge its candidates. The default field→strategy map below can be
 * overridden per-field via config (`survivorship.fieldStrategies`,
 * `DeduplicationConfig`), without touching this file.
 */

import type { FieldStrategy } from './FieldStrategy.types';

export type FieldStrategyName = 'single' | 'multi' | 'manual';

export interface FieldStrategyMap {
  single: FieldStrategy;
  multi: FieldStrategy;
  manual: FieldStrategy;
}

const SINGLE_FIELDS = new Set([
  'first_name',
  'last_name',
  'company',
  'title',
  'job_title',
  'birthday',
  'linkedin_url',
  'email',
  'phone',
  // Story 54.3: one photo wins; Outlook's is fill-only (SurvivorshipService).
  'avatar_url',
]);

const MULTI_FIELDS = new Set(['emails', 'phones', 'tags']);

const MANUAL_FIELDS = new Set(['bio', 'notes']);

function defaultStrategyName(field: string): FieldStrategyName {
  if (SINGLE_FIELDS.has(field)) return 'single';
  if (MULTI_FIELDS.has(field)) return 'multi';
  if (MANUAL_FIELDS.has(field)) return 'manual';
  return 'single';
}

export class FieldStrategyRegistry {
  constructor(
    private readonly strategies: FieldStrategyMap,
    private readonly overrides: Partial<Record<string, FieldStrategyName>> = {}
  ) {}

  resolve(field: string): FieldStrategy {
    const overrideName = this.overrides[field];
    const name = overrideName ?? defaultStrategyName(field);
    return this.strategies[name];
  }
}
