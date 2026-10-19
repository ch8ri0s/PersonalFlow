// SPDX-License-Identifier: EUPL-1.2
/**
 * Minimal filter builder (typed records slice 1b; Attio S08-like): rows of
 * field · condition · value joined by AND or OR, over the contact name and
 * the custom Contact fields. Nested groups arrive with the complete builder.
 */
import React from 'react';
import { Plus, X } from 'lucide-react';
import { Button, Input } from '../../ui';
import { useTranslation } from '../../hooks';
import type { AttributeDefinitionRecord } from '../../ipc/operations/recordsOperations';
import {
  NAME_FIELD,
  emptyCondition,
  fieldTypeOf,
  needsValue,
  operatorsFor,
  type FilterCondition,
} from './recordFilterModel';
import { NATIVE_SELECT_CLASS } from './recordStyles';
import type { TypedRecordsState } from './useTypedRecords';

type Translate = (key: string, params?: Record<string, unknown>) => string;

interface RowProps {
  condition: FilterCondition;
  attributes: readonly AttributeDefinitionRecord[];
  onChange: (next: FilterCondition) => void;
  onRemove: () => void;
  t: Translate;
}

const VALUE_INPUT_TYPE = {
  name: 'text',
  text: 'text',
  number: 'number',
  date: 'date',
} as const;

const ValueControl = ({
  condition,
  attributes,
  onChange,
  t,
}: Omit<RowProps, 'onRemove'>) => {
  const type = fieldTypeOf(condition.field, attributes) ?? 'name';
  const label = t('records.filter.value');
  const set = (value: string) => onChange({ ...condition, value });
  if (type === 'select') {
    const options =
      attributes.find((a) => a.id === condition.field)?.options ?? [];
    return (
      <select
        aria-label={label}
        className={NATIVE_SELECT_CLASS}
        value={condition.value}
        onChange={(e) => set(e.target.value)}
      >
        <option value="">{t('records.filter.choose')}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.title}
          </option>
        ))}
      </select>
    );
  }
  return (
    <Input
      aria-label={label}
      type={VALUE_INPUT_TYPE[type]}
      className="h-9 w-40"
      value={condition.value}
      onChange={(e) => set(e.target.value)}
    />
  );
};

const ConditionRow = ({
  condition,
  attributes,
  onChange,
  onRemove,
  t,
}: RowProps) => {
  const type = fieldTypeOf(condition.field, attributes) ?? 'name';
  const operators = operatorsFor(type);
  const changeField = (field: string) => {
    const allowed = operatorsFor(fieldTypeOf(field, attributes) ?? 'name');
    const operator = allowed.includes(condition.operator)
      ? condition.operator
      : allowed[0];
    onChange({ ...condition, field, operator, value: '' });
  };
  return (
    <li className="flex flex-wrap items-center gap-2">
      <select
        aria-label={t('records.filter.field')}
        className={NATIVE_SELECT_CLASS}
        value={condition.field}
        onChange={(e) => changeField(e.target.value)}
      >
        <option value={NAME_FIELD}>{t('records.filter.name')}</option>
        {attributes.map((a) => (
          <option key={a.id} value={a.id}>
            {a.title}
          </option>
        ))}
      </select>
      <select
        aria-label={t('records.filter.operator')}
        className={NATIVE_SELECT_CLASS}
        value={condition.operator}
        onChange={(e) =>
          onChange({
            ...condition,
            operator: e.target.value as FilterCondition['operator'],
          })
        }
      >
        {operators.map((op) => (
          <option key={op} value={op}>
            {t(`records.operators.${op}`)}
          </option>
        ))}
      </select>
      {needsValue(condition.operator) && (
        <ValueControl
          condition={condition}
          attributes={attributes}
          onChange={onChange}
          t={t}
        />
      )}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={t('records.filter.removeCondition')}
        onClick={onRemove}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </Button>
    </li>
  );
};

export const RecordFilterBar: React.FC<{ records: TypedRecordsState }> = ({
  records,
}) => {
  const { t } = useTranslation();
  const { attributes, conditions, setConditions, match, setMatch } = records;
  const update = (id: string, next: FilterCondition) =>
    setConditions(conditions.map((c) => (c.id === id ? next : c)));
  const remove = (id: string) =>
    setConditions(conditions.filter((c) => c.id !== id));

  return (
    <fieldset
      aria-label={t('records.filter.label')}
      className="m-0 min-w-0 space-y-2 border-0 p-0"
    >
      {conditions.length > 1 && (
        <select
          aria-label={t('records.filter.match')}
          className={NATIVE_SELECT_CLASS}
          value={match}
          onChange={(e) => setMatch(e.target.value as 'and' | 'or')}
        >
          <option value="and">{t('records.filter.matchAll')}</option>
          <option value="or">{t('records.filter.matchAny')}</option>
        </select>
      )}
      <ul className="space-y-2">
        {conditions.map((c) => (
          <ConditionRow
            key={c.id}
            condition={c}
            attributes={attributes}
            onChange={(next) => update(c.id, next)}
            onRemove={() => remove(c.id)}
            t={t}
          />
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            setConditions([...conditions, emptyCondition(attributes)])
          }
        >
          <Plus className="mr-1 h-4 w-4" aria-hidden="true" />
          {t('records.filter.addCondition')}
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={records.apply}
          disabled={conditions.length === 0}
        >
          {t('records.filter.apply')}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={records.clear}>
          {t('records.filter.clear')}
        </Button>
        {records.filterActive &&
          !records.filtered.loading &&
          !records.filtered.error && (
            <output className="text-sm text-muted-foreground">
              {t('records.filter.matching', { count: records.filtered.total })}
            </output>
          )}
        {records.filtered.error && (
          <span role="alert" className="text-sm text-destructive">
            {t('records.filter.failed', { error: records.filtered.error })}
          </span>
        )}
      </div>
    </fieldset>
  );
};
