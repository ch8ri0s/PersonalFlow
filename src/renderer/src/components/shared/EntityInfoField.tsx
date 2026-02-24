// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityInfoField Component
 *
 * Unified icon + label + value pattern for entity detail pages.
 * Supports inline editing when onSave is provided, otherwise read-only.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import type { LucideIcon } from 'lucide-react';
import { InlineEditField } from './InlineEditField';

export interface EntityInfoFieldProps {
  /** Optional icon to display */
  icon?: LucideIcon;
  /** Field label */
  label: string;
  /** Current value */
  value: string;
  /** Save handler — if undefined, field is read-only */
  onSave?: (value: string) => Promise<void>;
  /** Placeholder text when value is empty */
  placeholder?: string;
  /** Input type */
  type?: 'input' | 'textarea';
  /** Whether empty values are allowed */
  allowEmpty?: boolean;
  /** Validation function */
  validate?: (value: string) => string | null;
  /** Whether the field is disabled */
  disabled?: boolean;
  /** Custom value renderer (for links, badges, etc.) */
  renderValue?: (value: string) => React.ReactNode;
  /** Test ID */
  'data-testid'?: string;
}

export const EntityInfoField: React.FC<EntityInfoFieldProps> = ({
  icon: Icon,
  label,
  value,
  onSave,
  placeholder,
  type = 'input',
  allowEmpty = true,
  validate,
  disabled = false,
  renderValue,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();

  return (
    <div className="flex items-start space-x-3" data-testid={dataTestId}>
      {Icon && (
        <Icon
          className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0"
          aria-hidden="true"
        />
      )}
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        {onSave && !disabled ? (
          <InlineEditField
            value={value}
            onSave={onSave}
            placeholder={placeholder}
            type={type}
            allowEmpty={allowEmpty}
            validate={validate}
            aria-label={label}
            data-testid={dataTestId ? `${dataTestId}-field` : undefined}
          />
        ) : renderValue && value ? (
          renderValue(value)
        ) : (
          <p className="text-sm">
            {value || (
              <span className="text-muted-foreground italic">
                {placeholder || t('common.notSet')}
              </span>
            )}
          </p>
        )}
      </div>
    </div>
  );
};
