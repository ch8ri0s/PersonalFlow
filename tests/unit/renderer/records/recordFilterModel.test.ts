// SPDX-License-Identifier: EUPL-1.2
/**
 * Slice 1b — the minimal filter builder's pure model: which operators a field
 * offers, and the round trip between builder rows and the `FilterAst` the
 * backend compiles (camelCase on this side of the bridge).
 */
import { describe, it, expect } from 'vitest';
import {
  NAME_FIELD,
  operatorsFor,
  needsValue,
  toFilterNode,
  fromFilterNode,
  type FilterCondition,
} from '../../../../src/renderer/src/components/records/recordFilterModel';
import type { AttributeDefinitionRecord } from '../../../../src/renderer/src/ipc/operations/recordsOperations';

const attr = (
  id: string,
  fieldType: AttributeDefinitionRecord['fieldType']
): AttributeDefinitionRecord =>
  ({
    id,
    fieldType,
    title: id,
    options: [],
  }) as unknown as AttributeDefinitionRecord;

const ATTRS = [
  attr('tier', 'select'),
  attr('score', 'number'),
  attr('since', 'date'),
  attr('notes', 'text'),
];

const cond = (
  field: string,
  operator: FilterCondition['operator'],
  value = ''
): FilterCondition => ({
  id: `${field}-${operator}`,
  field,
  operator,
  value,
});

describe('recordFilterModel', () => {
  it('offers the operators the backend accepts for each field type', () => {
    expect(operatorsFor('select')).toEqual([
      'eq',
      'neq',
      'is_empty',
      'not_empty',
    ]);
    expect(operatorsFor('text')).toEqual([
      'eq',
      'neq',
      'contains',
      'is_empty',
      'not_empty',
    ]);
    expect(operatorsFor('number')).toEqual([
      'eq',
      'neq',
      'lt',
      'gt',
      'is_empty',
      'not_empty',
    ]);
    expect(operatorsFor('date')).toEqual([
      'eq',
      'neq',
      'lt',
      'gt',
      'is_empty',
      'not_empty',
    ]);
    expect(operatorsFor('name')).toEqual([
      'eq',
      'neq',
      'contains',
      'is_empty',
      'not_empty',
    ]);
  });

  it('knows which operators take a value', () => {
    expect(needsValue('eq')).toBe(true);
    expect(needsValue('is_empty')).toBe(false);
    expect(needsValue('not_empty')).toBe(false);
  });

  it('builds an AND group, typing number values and dropping unfinished rows', () => {
    expect(
      toFilterNode(
        [
          cond('tier', 'eq', 'optA'),
          cond('score', 'gt', '5'),
          cond('notes', 'contains', '   '),
          cond('since', 'is_empty'),
        ],
        'and',
        ATTRS
      )
    ).toEqual({
      op: 'and',
      children: [
        {
          field: { kind: 'attr', attributeId: 'tier' },
          operator: 'eq',
          value: 'optA',
        },
        {
          field: { kind: 'attr', attributeId: 'score' },
          operator: 'gt',
          value: 5,
        },
        { field: { kind: 'attr', attributeId: 'since' }, operator: 'is_empty' },
      ],
    });
  });

  it('maps the name row to the builtin name column and supports OR', () => {
    expect(
      toFilterNode([cond(NAME_FIELD, 'contains', 'ada')], 'or', ATTRS)
    ).toEqual({
      op: 'or',
      children: [
        {
          field: { kind: 'builtin', name: 'name' },
          operator: 'contains',
          value: 'ada',
        },
      ],
    });
  });

  it('returns null when nothing usable is left, or for an unknown field or bad number', () => {
    expect(toFilterNode([], 'and', ATTRS)).toBeNull();
    expect(toFilterNode([cond('gone', 'eq', 'x')], 'and', ATTRS)).toBeNull();
    expect(toFilterNode([cond('score', 'eq', 'abc')], 'and', ATTRS)).toBeNull();
  });

  it('reads a saved filter back into builder rows', () => {
    const node = toFilterNode(
      [cond('tier', 'eq', 'optA'), cond('score', 'lt', '3')],
      'or',
      ATTRS
    );
    const back = fromFilterNode(node);
    expect(back.match).toBe('or');
    expect(
      back.conditions.map(({ field, operator, value }) => [
        field,
        operator,
        value,
      ])
    ).toEqual([
      ['tier', 'eq', 'optA'],
      ['score', 'lt', '3'],
    ]);
    expect(fromFilterNode(null)).toEqual({ match: 'and', conditions: [] });
    expect(
      fromFilterNode({
        field: { kind: 'builtin', name: 'name' },
        operator: 'eq',
        value: 'Bob',
      }).conditions[0]
    ).toMatchObject({ field: NAME_FIELD, operator: 'eq', value: 'Bob' });
  });
});
