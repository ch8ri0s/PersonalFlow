// SPDX-License-Identifier: EUPL-1.2
/**
 * AttributeValueService — the single writer of `entity_attribute_values`
 * (ADR-0047 decision 3) and of custom-field history (ADR-0048).
 *
 * `setValues` validates every value through the codec first, then, in ONE
 * transaction, writes each changed value and appends one `field_update`
 * observation for it. A value equal to the stored one after normalisation is
 * skipped (no row, no history, no event). An observation failure rolls the
 * whole call back. After commit it emits one change through the injected
 * `GraphChangeSink` (AD-28 port shape); nothing is emitted on rollback.
 *
 * Logs carry ids only — never a value (values may be personal data).
 */
import { randomUUID } from 'node:crypto';
import { ValidationError } from '../../../utils/errors';
import { logger } from '../../../utils/logger';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { AttributeDefinitionRepository } from '../../../repositories/AttributeDefinitionRepository';
import type { EntityAttributeValueRepository } from '../../../repositories/EntityAttributeValueRepository';
import type { ObservationRepository } from '../../../repositories/ObservationRepository';
import type { RecordQueryRepository } from '../../../repositories/RecordQueryRepository';
import {
  encodeAttributeValue,
  historyValue,
  sameEncodedValue,
} from './attributeCodec';
import type { EncodedValue, GraphChangeSink } from './records.types';

export const MAX_VALUES_PER_WRITE = 100;

export interface SetValuesInput {
  entity_id: string;
  values: Record<string, unknown>;
  /** `'user' | 'import:<id>' | 'agent:<host_id>' | 'system'` (ADR-0048 `source`). */
  set_by: string;
}

export interface AttributeValueServiceDeps {
  db: IDatabaseAccess;
  definitions: AttributeDefinitionRepository;
  values: EntityAttributeValueRepository;
  observations: ObservationRepository;
  records: RecordQueryRepository;
  changes?: GraphChangeSink;
  now?: () => number;
  newId?: () => string;
}

interface PlannedWrite {
  attribute_id: string;
  previous: EncodedValue | null;
  next: EncodedValue | null;
}

export class AttributeValueService {
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(private readonly deps: AttributeValueServiceDeps) {
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId ?? randomUUID;
  }

  setValues(input: SetValuesInput): { changed: string[] } {
    const attributeIds = Object.keys(input.values);
    if (
      attributeIds.length === 0 ||
      attributeIds.length > MAX_VALUES_PER_WRITE
    ) {
      throw new ValidationError(
        `Set between 1 and ${MAX_VALUES_PER_WRITE} values per call`
      );
    }
    const entityType = this.deps.records.currentEntityType(input.entity_id);
    if (entityType !== 'Contact') {
      throw new ValidationError('Values can only be set on a current contact', {
        entity_id: input.entity_id,
      });
    }

    const plan = this.plan(input, entityType);
    if (plan.length > 0) {
      this.deps.db.withTransaction(() => this.apply(input, plan));
    }

    const changed = plan.map((p) => p.attribute_id);
    if (changed.length > 0) {
      this.deps.changes?.emit({
        entity_type: 'contact',
        operation: 'updated',
        entity_ids: [input.entity_id],
      });
      logger.info('Custom attribute values written', {
        entity_id: input.entity_id,
        attribute_ids: changed,
        source: input.set_by,
      });
    }
    return { changed };
  }

  /** Validate every value before any write; drop no-ops. */
  private plan(input: SetValuesInput, entityType: string): PlannedWrite[] {
    const plan: PlannedWrite[] = [];
    for (const [attribute_id, raw] of Object.entries(input.values)) {
      const attribute = this.deps.definitions.findById(attribute_id);
      if (
        attribute?.target_kind !== 'entity' ||
        attribute.entity_type !== entityType ||
        attribute.is_archived === 1
      ) {
        throw new ValidationError('Unknown or archived attribute', {
          attribute_id,
        });
      }
      const next = encodeAttributeValue(attribute, raw);
      const stored = this.deps.values.get(input.entity_id, attribute_id);
      const previous: EncodedValue | null = stored
        ? {
            value_text: stored.value_text,
            value_number: stored.value_number,
            value_json: stored.value_json,
          }
        : null;
      if (!sameEncodedValue(previous, next)) {
        plan.push({ attribute_id, previous, next });
      }
    }
    return plan;
  }

  private apply(input: SetValuesInput, plan: PlannedWrite[]): void {
    const at = this.now();
    const observed_at = new Date(at).toISOString();
    for (const write of plan) {
      if (write.next === null) {
        this.deps.values.delete(input.entity_id, write.attribute_id);
      } else {
        this.deps.values.upsert({
          entity_id: input.entity_id,
          attribute_id: write.attribute_id,
          ...write.next,
          value_set_at: at,
          set_by: input.set_by,
        });
      }
      this.deps.observations.appendFieldUpdate({
        id: this.newId(),
        entity_id: input.entity_id,
        observed_at,
        data: {
          field: `attr:${write.attribute_id}`,
          list_id: null,
          old_value: historyValue(write.previous),
          new_value: historyValue(write.next),
          source: input.set_by,
        },
      });
    }
  }
}
