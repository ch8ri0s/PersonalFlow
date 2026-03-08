// SPDX-License-Identifier: EUPL-1.2
/**
 * Email/Phone Multi-Selector for N-way merge
 *
 * Displays checkbox-based multi-selection for relation fields (emails, phones)
 * allowing users to select multiple values to keep on the merged contact.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../lib/utils';
import { Checkbox } from '../../../ui/shadcn/checkbox';
import { Label } from '../../../ui/shadcn/label';
import { Badge } from '../../../ui/shadcn/badge';
import { Button } from '../../../ui/shadcn/button';
import { Mail, Phone, Star, CheckSquare, Square } from 'lucide-react';
import type { RelationOption } from '../../../../../../specs/004-merge-field-selection/contracts/merge-field-selection.contract';

interface EmailPhoneSelectorProps {
  type: 'email' | 'phone';
  options: RelationOption[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onSelectNone: () => void;
  disabled?: boolean;
}

export const EmailPhoneSelector: React.FC<EmailPhoneSelectorProps> = ({
  type,
  options,
  selectedIds,
  onToggle,
  onSelectAll,
  onSelectNone,
  disabled = false,
}) => {
  const { t } = useTranslation();
  const isEmail = type === 'email';
  const Icon = isEmail ? Mail : Phone;
  const label = isEmail
    ? t('duplicates.fieldSelection.emails', 'Email Addresses')
    : t('duplicates.fieldSelection.phones', 'Phone Numbers');

  const selectedCount = selectedIds.length;
  const totalCount = options.length;
  const allSelected = selectedCount === totalCount && totalCount > 0;
  const noneSelected = selectedCount === 0;

  return (
    <div className="space-y-3" data-testid={`${type}-selector-panel`}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-muted-foreground" />
          <Label className="text-sm font-medium">{label}</Label>
          <Badge
            variant={selectedCount > 0 ? 'default' : 'secondary'}
            className="text-xs"
          >
            {selectedCount}/{totalCount}{' '}
            {t('duplicates.fieldSelection.selected', 'selected')}
          </Badge>
        </div>

        {/* Bulk actions */}
        {totalCount > 1 && (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={onSelectAll}
              disabled={disabled || allSelected}
              className="h-7 px-2 text-xs"
              data-testid={`${type}-select-all`}
            >
              <CheckSquare className="h-3 w-3 mr-1" />
              {t('duplicates.fieldSelection.selectAll', 'All')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={onSelectNone}
              disabled={disabled || noneSelected}
              className="h-7 px-2 text-xs"
              data-testid={`${type}-select-none`}
            >
              <Square className="h-3 w-3 mr-1" />
              {t('duplicates.fieldSelection.selectNone', 'None')}
            </Button>
          </div>
        )}
      </div>

      {/* Options */}
      {totalCount > 0 ? (
        <div className="space-y-2">
          {options.map((option) => (
            <RelationOptionItem
              key={option.entity_id}
              option={option}
              type={type}
              isSelected={selectedIds.includes(option.entity_id)}
              onToggle={() => onToggle(option.entity_id)}
              disabled={disabled}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          {isEmail
            ? t(
                'duplicates.fieldSelection.noEmails',
                'No email addresses found'
              )
            : t('duplicates.fieldSelection.noPhones', 'No phone numbers found')}
        </div>
      )}

      {/* Help text */}
      {totalCount > 0 && (
        <p className="text-xs text-muted-foreground">
          {isEmail
            ? t(
                'duplicates.fieldSelection.emailHelp',
                'Selected emails will be kept on the merged contact. Unselected emails will be deleted.'
              )
            : t(
                'duplicates.fieldSelection.phoneHelp',
                'Selected phones will be kept on the merged contact. Unselected phones will be deleted.'
              )}
        </p>
      )}
    </div>
  );
};

interface RelationOptionItemProps {
  option: RelationOption;
  type: 'email' | 'phone';
  isSelected: boolean;
  onToggle: () => void;
  disabled: boolean;
}

const RelationOptionItem: React.FC<RelationOptionItemProps> = ({
  option,
  type,
  isSelected,
  onToggle,
  disabled,
}) => {
  const { t } = useTranslation();
  const checkboxId = `${type}-${option.entity_id}`;

  return (
    <div
      className={cn(
        'flex items-center space-x-3 rounded-lg border p-3 transition-colors',
        isSelected
          ? 'border-primary bg-primary/5'
          : 'border-muted hover:border-primary/50 hover:bg-muted/50',
        disabled && 'opacity-50 cursor-not-allowed'
      )}
      data-testid={`${type}-option-${option.entity_id}`}
    >
      <Checkbox
        id={checkboxId}
        checked={isSelected}
        onCheckedChange={onToggle}
        disabled={disabled}
        aria-describedby={`${checkboxId}-desc`}
      />
      <Label
        htmlFor={checkboxId}
        className={cn('flex-1', !disabled && 'cursor-pointer')}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-medium">{option.value}</span>
            {option.is_primary && (
              <Star
                className="h-3 w-3 text-warning-600 fill-warning-600"
                aria-label={t('duplicates.fieldSelection.primary', 'Primary')}
              />
            )}
          </div>
          <div className="flex items-center gap-2">
            {option.type && (
              <Badge variant="outline" className="text-xs capitalize">
                {option.type}
              </Badge>
            )}
          </div>
        </div>
      </Label>
    </div>
  );
};

export default EmailPhoneSelector;
