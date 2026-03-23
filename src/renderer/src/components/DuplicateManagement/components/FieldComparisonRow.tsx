// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FieldValue } from './FieldValue';
import { SimpleTooltip } from '../../../ui/Tooltip';

export interface FieldComparison {
  fieldName: string;
  label: string;
  leftValue: unknown;
  rightValue: unknown;
  isDifferent: boolean;
  similarity?: number;
}

/**
 * Generate a human-readable explanation for why two field values differ
 */
function getDifferenceReason(
  fieldName: string,
  leftValue: unknown,
  rightValue: unknown,
  similarity?: number
): string {
  const leftStr = String(leftValue ?? '').trim();
  const rightStr = String(rightValue ?? '').trim();
  const leftEmpty = !leftValue || leftStr === '';
  const rightEmpty = !rightValue || rightStr === '';

  // One value is empty
  if (leftEmpty && !rightEmpty) {
    return 'Left value is empty';
  }
  if (!leftEmpty && rightEmpty) {
    return 'Right value is empty';
  }

  // Email-specific checks
  if (fieldName.toLowerCase().includes('email')) {
    const leftDomain = leftStr.split('@')[1]?.toLowerCase();
    const rightDomain = rightStr.split('@')[1]?.toLowerCase();
    if (leftDomain && rightDomain && leftDomain !== rightDomain) {
      return `Email domains differ: ${leftDomain} vs ${rightDomain}`;
    }
    if (leftStr.toLowerCase() !== rightStr.toLowerCase()) {
      return 'Email addresses differ';
    }
  }

  // Phone-specific checks
  if (fieldName.toLowerCase().includes('phone')) {
    const leftDigits = leftStr.replace(/\D/g, '');
    const rightDigits = rightStr.replace(/\D/g, '');
    if (leftDigits === rightDigits) {
      return 'Same number, different formatting';
    }
    if (leftDigits.endsWith(rightDigits) || rightDigits.endsWith(leftDigits)) {
      return 'Country code or area code difference';
    }
    return 'Phone numbers differ';
  }

  // Name-specific checks
  if (
    fieldName.toLowerCase().includes('name') ||
    fieldName === 'firstName' ||
    fieldName === 'lastName'
  ) {
    if (leftStr.toLowerCase() === rightStr.toLowerCase()) {
      return 'Case difference only';
    }
    if (
      leftStr.toLowerCase().includes(rightStr.toLowerCase()) ||
      rightStr.toLowerCase().includes(leftStr.toLowerCase())
    ) {
      return 'One name contains the other';
    }
    return 'Names differ';
  }

  // Company-specific checks
  if (fieldName.toLowerCase().includes('company')) {
    if (leftStr.toLowerCase() === rightStr.toLowerCase()) {
      return 'Case difference only';
    }
    // Common company suffixes
    const suffixes = [
      'inc',
      'llc',
      'ltd',
      'corp',
      'co',
      'corporation',
      'limited',
    ];
    const leftNorm = leftStr
      .toLowerCase()
      .replace(new RegExp(`\\b(${suffixes.join('|')})\\.?\\b`, 'g'), '')
      .trim();
    const rightNorm = rightStr
      .toLowerCase()
      .replace(new RegExp(`\\b(${suffixes.join('|')})\\.?\\b`, 'g'), '')
      .trim();
    if (leftNorm === rightNorm) {
      return 'Same company, different legal suffix';
    }
    return 'Company names differ';
  }

  // Show similarity if available
  if (similarity !== undefined && similarity < 1) {
    const percent = Math.round(similarity * 100);
    return `${percent}% similar`;
  }

  // Generic difference
  return 'Values differ';
}

interface FieldComparisonRowProps {
  comparison: FieldComparison;
  leftEntityId: string;
  rightEntityId: string;
  selectedEntityId: string;
  onSelect: (fieldName: string, entityId: string) => void;
}

const getValueCellClass = (
  isSelected: boolean,
  isDifferent: boolean,
  side: 'left' | 'right'
): string => {
  if (isSelected) {
    return side === 'left'
      ? 'bg-info-50 dark:bg-info-700/20 ring-2 ring-inset ring-info-600 dark:ring-info-400'
      : 'bg-warning-50 dark:bg-warning-800/30 ring-2 ring-inset ring-warning-600 dark:ring-warning-400';
  }
  if (isDifferent) return 'hover:bg-muted';
  return 'hover:bg-muted';
};

interface ValueCellProps {
  fieldName: string;
  fieldLabel: string;
  entityId: string;
  value: unknown;
  isSelected: boolean;
  isDifferent: boolean;
  onSelect: (fieldName: string, entityId: string) => void;
  side: 'left' | 'right';
}

/**
 * Format value for screen reader description
 */
const formatValueForAria = (value: unknown): string => {
  if (value === null || value === undefined || value === '') {
    return 'empty';
  }
  const stringValue = String(value).trim();
  return stringValue.length > 50
    ? stringValue.slice(0, 50) + '...'
    : stringValue;
};

const ValueCell: React.FC<ValueCellProps> = ({
  fieldName,
  fieldLabel,
  entityId,
  value,
  isSelected,
  isDifferent,
  onSelect,
  side,
}) => {
  const entityLabel = side === 'left' ? 'Entity A' : 'Entity B';
  const radioId = `field-${fieldName}-${side}`;
  const ariaLabel = `Select ${entityLabel} value for ${fieldLabel}: ${formatValueForAria(value)}`;

  return (
    <div
      onClick={() => onSelect(fieldName, entityId)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(fieldName, entityId);
        }
      }}
      className={`flex items-center border-l p-4 cursor-pointer transition-colors ${getValueCellClass(isSelected, isDifferent, side)}`}
      data-testid={`duplicates-field-select-${fieldName}-${side}`}
      role="radio"
      aria-checked={isSelected}
      aria-label={ariaLabel}
      tabIndex={0}
    >
      <label
        htmlFor={radioId}
        className="flex items-center gap-3 cursor-pointer flex-1"
      >
        <input
          id={radioId}
          type="radio"
          name={`field-${fieldName}`}
          checked={isSelected}
          onChange={() => onSelect(fieldName, entityId)}
          className={`h-4 w-4 focus:ring-offset-2 ${side === 'left' ? 'text-info-600 focus:ring-info-600 accent-info-600' : 'text-warning-600 focus:ring-warning-600 accent-warning-600'}`}
          data-testid={`duplicates-field-radio-${fieldName}-${side}`}
          aria-label={ariaLabel}
        />
        <FieldValue
          value={value}
          isDifferent={isDifferent}
          isSelected={isSelected}
        />
      </label>
    </div>
  );
};

/**
 * Single row in the field comparison table showing left and right values
 * Implements proper ARIA radiogroup pattern for accessible field selection
 */
export const FieldComparisonRow: React.FC<FieldComparisonRowProps> = ({
  comparison,
  leftEntityId,
  rightEntityId,
  selectedEntityId,
  onSelect,
}) => {
  const isLeftSelected = selectedEntityId === leftEntityId;
  const isRightSelected = selectedEntityId === rightEntityId;
  const differenceReason = comparison.isDifferent
    ? getDifferenceReason(
        comparison.fieldName,
        comparison.leftValue,
        comparison.rightValue,
        comparison.similarity
      )
    : undefined;

  return (
    <div
      data-testid={`duplicates-comparison-field-${comparison.fieldName}`}
      className="grid grid-cols-[200px_1fr_1fr] gap-0"
      role="radiogroup"
      aria-labelledby={`field-label-${comparison.fieldName}`}
      aria-describedby={
        comparison.isDifferent
          ? `field-diff-${comparison.fieldName}`
          : undefined
      }
    >
      <div className="flex items-center p-4">
        <div className="flex items-center gap-2">
          <span
            id={`field-label-${comparison.fieldName}`}
            className="text-sm font-medium"
          >
            {comparison.label}
          </span>
          {comparison.isDifferent && (
            <SimpleTooltip content={differenceReason} delay={300}>
              <span
                className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-warning-100 text-warning-800 dark:bg-warning-800/30 dark:text-warning-400 cursor-help"
                data-testid={`duplicates-diff-indicator-${comparison.fieldName}`}
                role="img"
                aria-label={`Values differ: ${differenceReason}`}
              >
                <span className="text-xs font-bold" aria-hidden="true">
                  !
                </span>
              </span>
            </SimpleTooltip>
          )}
          {/* Hidden description for screen readers */}
          {comparison.isDifferent && (
            <span id={`field-diff-${comparison.fieldName}`} className="sr-only">
              {differenceReason}
            </span>
          )}
        </div>
      </div>
      <ValueCell
        fieldName={comparison.fieldName}
        fieldLabel={comparison.label}
        entityId={leftEntityId}
        value={comparison.leftValue}
        isSelected={isLeftSelected}
        isDifferent={comparison.isDifferent}
        onSelect={onSelect}
        side="left"
      />
      <ValueCell
        fieldName={comparison.fieldName}
        fieldLabel={comparison.label}
        entityId={rightEntityId}
        value={comparison.rightValue}
        isSelected={isRightSelected}
        isDifferent={comparison.isDifferent}
        onSelect={onSelect}
        side="right"
      />
    </div>
  );
};
