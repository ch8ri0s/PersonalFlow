// SPDX-License-Identifier: EUPL-1.2
/**
 * FieldHistoryService — `kg:history:field`: one field's `field_update` rows,
 * newest first (ADR-0048; contract AC-036).
 *
 * Slice 1a reads custom fields (`attr:<id>`) only: built-in fields gain
 * history when Epic 40.2 lands, so a builtin name is rejected rather than
 * answered with a misleading empty list. Read-through of merged-away
 * contacts (ADR-0048 decision 5) is a follow-up.
 */
import { ValidationError } from '../../../utils/errors';
import {
  FIELD_UPDATE_OBSERVATION_TYPE,
  type ObservationRepository,
} from '../../../repositories/ObservationRepository';
import type { AttributeScalar, FieldChange } from './records.types';

export const CUSTOM_FIELD_PATTERN = /^attr:[A-Za-z0-9_-]{1,64}$/;

function scalar(value: unknown): AttributeScalar | null {
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

export class FieldHistoryService {
  constructor(private readonly deps: { observations: ObservationRepository }) {}

  forField(input: { entity_id: string; field: string }): FieldChange[] {
    if (!CUSTOM_FIELD_PATTERN.test(input.field)) {
      throw new ValidationError(
        'Only custom field history (attr:<id>) is available yet',
        { field: input.field }
      );
    }
    return this.deps.observations
      .findByEntityAndType([input.entity_id], FIELD_UPDATE_OBSERVATION_TYPE)
      .filter((row) => row.data.field === input.field)
      .map((row) => ({
        id: row.id,
        entity_id: row.entity_id,
        observed_at: row.observed_at,
        field: input.field,
        list_id: typeof row.data.list_id === 'string' ? row.data.list_id : null,
        old_value: scalar(row.data.old_value),
        new_value: scalar(row.data.new_value),
        source:
          typeof row.data.source === 'string' ? row.data.source : 'unknown',
      }));
  }
}
