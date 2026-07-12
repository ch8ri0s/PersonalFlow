// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { DiffBadge } from '../DiffHighlighter';
import { FieldValue, formatEmail, formatPhone } from './FieldValue';
import { MergeReviewStarButton } from './MergeReviewStarButton';
import { useTranslation } from '../../../hooks';
import type { FieldComparison } from './FieldComparisonRow';

type AgreementStatus = 'agrees' | 'differs' | 'missing';

const isEmptyForDisplay = (value: unknown): boolean =>
  value === null ||
  value === undefined ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

/** DiffBadge type for each agreement status (avoids a nested ternary). */
const BADGE_TYPE_BY_STATUS: Record<
  AgreementStatus,
  'unchanged' | 'modified' | 'removed'
> = {
  agrees: 'unchanged',
  differs: 'modified',
  missing: 'removed',
};

const getAgreementStatus = (comparison: FieldComparison): AgreementStatus => {
  if (
    isEmptyForDisplay(comparison.leftValue) ||
    isEmptyForDisplay(comparison.rightValue)
  ) {
    return 'missing';
  }
  const similarity = comparison.similarity ?? (comparison.isDifferent ? 0 : 1);
  return similarity >= 0.5 ? 'agrees' : 'differs';
};

const matchStrengthPercent = (comparison: FieldComparison): number =>
  Math.round((comparison.similarity ?? (comparison.isDifferent ? 0 : 1)) * 100);

/** Formats a single array item (email/phone object, tag string, ...). */
const formatChipValue = (item: unknown): string => {
  if (item === null || item === undefined || item === '') return '';
  if (typeof item === 'object') {
    const obj = item as Record<string, unknown>;
    if ('address' in obj) return formatEmail(obj);
    if ('number' in obj) return formatPhone(obj);
    if ('value' in obj) return String(obj.value);
    return JSON.stringify(obj);
  }
  // Object items are handled above; the rest are primitives — cast off
  // `unknown` so the String() call can't be flagged for `[object Object]`.
  return String(item as string | number | boolean | bigint | symbol);
};

/** Stable, content-derived key for an array item — never the array index. */
const chipKey = (
  field: string,
  side: 'left' | 'right',
  item: unknown
): string => {
  const withId = item as { id?: unknown } | null;
  // Only use a primitive id; anything else falls back to the formatted value
  // (avoids interpolating an object as `[object Object]`).
  if (
    withId &&
    typeof withId === 'object' &&
    (typeof withId.id === 'string' || typeof withId.id === 'number')
  ) {
    return `${field}-${side}-${withId.id}`;
  }
  return `${field}-${side}-${formatChipValue(item)}`;
};

type Side = 'left' | 'right';

interface ValueChipListProps {
  field: string;
  side: Side;
  values: unknown[];
  isValueStarred: (field: string, side: Side, value: unknown) => boolean;
  onToggleStar: (field: string, side: Side, value: unknown) => void;
}

const ValueChipList: React.FC<ValueChipListProps> = ({
  field,
  side,
  values,
  isValueStarred,
  onToggleStar,
}) => {
  const { tDuplicates } = useTranslation();

  return (
    <ul
      className="space-y-1.5"
      data-testid={`merge-review-chips-${field}-${side}`}
    >
      {values.map((item) => {
        const starred = isValueStarred(field, side, item);
        const label = formatChipValue(item);
        return (
          <li
            key={chipKey(field, side, item)}
            className="flex items-center gap-2"
          >
            <MergeReviewStarButton
              isStarred={starred}
              ariaLabel={tDuplicates('review.mergePanel.setPrimary', {
                value: label,
              })}
              onToggle={() => onToggleStar(field, side, item)}
              testId={`merge-review-star-${chipKey(field, side, item)}`}
            />
            <span className="text-sm">{label}</span>
            {starred && (
              <span className="text-xs text-muted-foreground">
                {tDuplicates('review.mergePanel.primary')}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
};

interface MergeReviewValueCellProps {
  field: string;
  side: Side;
  value: unknown;
  isDifferent: boolean;
  isValueStarred: (field: string, side: Side, value: unknown) => boolean;
  onToggleStar: (field: string, side: Side, value: unknown) => void;
}

const MergeReviewValueCell: React.FC<MergeReviewValueCellProps> = ({
  field,
  side,
  value,
  isDifferent,
  isValueStarred,
  onToggleStar,
}) => {
  if (Array.isArray(value) && value.length > 0) {
    return (
      <ValueChipList
        field={field}
        side={side}
        values={value}
        isValueStarred={isValueStarred}
        onToggleStar={onToggleStar}
      />
    );
  }
  return <FieldValue value={value} isDifferent={isDifferent} />;
};

interface MergeReviewFieldRowProps {
  comparison: FieldComparison;
  isValueStarred: (field: string, side: Side, value: unknown) => boolean;
  onToggleStar: (field: string, side: Side, value: unknown) => void;
}

/**
 * One row of the "why this pair was flagged" breakdown table (Story 52.6
 * AC1/AC2): field label, both records' values, and an icon+text agreement
 * indicator driven by the field's `field_scores` similarity — never color
 * alone. Multi-value fields (arrays) additionally get a star-pick per
 * value (AC3) so the user can mark which one should survive as primary.
 */
export const MergeReviewFieldRow: React.FC<MergeReviewFieldRowProps> = ({
  comparison,
  isValueStarred,
  onToggleStar,
}) => {
  const { tDuplicates } = useTranslation();
  const status = getAgreementStatus(comparison);
  const badgeType = BADGE_TYPE_BY_STATUS[status];

  return (
    <tr data-testid={`merge-review-field-${comparison.fieldName}`}>
      <th scope="row" className="p-3 text-left align-top text-sm font-medium">
        {comparison.label}
      </th>
      <td className="p-3 align-top">
        <MergeReviewValueCell
          field={comparison.fieldName}
          side="left"
          value={comparison.leftValue}
          isDifferent={comparison.isDifferent}
          isValueStarred={isValueStarred}
          onToggleStar={onToggleStar}
        />
      </td>
      <td className="p-3 align-top">
        <MergeReviewValueCell
          field={comparison.fieldName}
          side="right"
          value={comparison.rightValue}
          isDifferent={comparison.isDifferent}
          isValueStarred={isValueStarred}
          onToggleStar={onToggleStar}
        />
      </td>
      <td className="p-3 align-top">
        <div className="flex flex-col gap-1">
          <DiffBadge
            type={badgeType}
            label={tDuplicates(`review.mergePanel.${status}`)}
          />
          <span className="text-xs text-muted-foreground">
            {tDuplicates('review.mergePanel.matchStrength', {
              percent: matchStrengthPercent(comparison),
            })}
          </span>
        </div>
      </td>
    </tr>
  );
};
