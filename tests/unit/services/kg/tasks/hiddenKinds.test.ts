/**
 * Task kind registration (AD-15) and the shared hidden-kind helpers (AC-201).
 */
import { describe, it, expect } from 'vitest';
import {
  ENTITY_KINDS,
  isTask,
} from '../../../../../src/services/kg/entityType';
import {
  HIDDEN_ENTITY_TYPES,
  HIDDEN_RELATION_TYPES,
  isHiddenEntityType,
  isHiddenRelationType,
  visibleEntityTypeSql,
  visibleRelationTypeSql,
  withoutHiddenRelations,
} from '../../../../../src/types/kg/hiddenKinds';
import type { RelationType } from '../../../../../src/services/kg/RelationshipService.types';
import type { EntityType } from '../../../../../src/types/kg/entity.types';

describe('Task kind registration (AC-201)', () => {
  it('ENTITY_KINDS includes Task and isTask recognises it', () => {
    expect(ENTITY_KINDS).toContain('Task');
    expect(isTask({ type: 'Task' })).toBe(true);
    expect(isTask({ type: 'Contact' })).toBe(false);
    expect(isTask(null)).toBe(false);
  });

  it('Task and task_for are members of the closed unions (compile-time)', () => {
    const relation: RelationType = 'task_for';
    const entity: EntityType = 'Task';
    expect([relation, entity]).toEqual(['task_for', 'Task']);
  });
});

describe('hidden kinds', () => {
  it('lists Task and task_for', () => {
    expect([...HIDDEN_ENTITY_TYPES]).toEqual(['Task']);
    expect([...HIDDEN_RELATION_TYPES]).toEqual(['task_for']);
  });

  it('predicates', () => {
    expect(isHiddenEntityType('Task')).toBe(true);
    expect(isHiddenEntityType('Contact')).toBe(false);
    expect(isHiddenEntityType(null)).toBe(false);
    expect(isHiddenEntityType(undefined)).toBe(false);
    expect(isHiddenRelationType('task_for')).toBe(true);
    expect(isHiddenRelationType('works_at')).toBe(false);
    expect(isHiddenRelationType(undefined)).toBe(false);
  });

  it('SQL fragments', () => {
    expect(visibleRelationTypeSql()).toBe("relation_type NOT IN ('task_for')");
    expect(visibleRelationTypeSql('r.relation_type')).toBe(
      "r.relation_type NOT IN ('task_for')"
    );
    expect(visibleEntityTypeSql('e.type')).toBe("e.type NOT IN ('Task')");
    expect(visibleEntityTypeSql()).toBe("type NOT IN ('Task')");
  });

  it('withoutHiddenRelations drops only task_for rows', () => {
    const rows = [
      { id: 1, relation_type: 'works_at' },
      { id: 2, relation_type: 'task_for' },
      { id: 3 },
    ];
    expect(withoutHiddenRelations(rows).map((r) => r.id)).toEqual([1, 3]);
  });
});
