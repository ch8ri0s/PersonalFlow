// SPDX-License-Identifier: EUPL-1.2
/**
 * Field Selection Panel for N-way merge
 *
 * Displays single-selection options for identity fields (first_name, last_name, company)
 * with radio buttons for selecting one value from multiple candidates.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../lib/utils';
import { RadioGroup, RadioGroupItem } from '../../../ui/shadcn/radio-group';
import { Label } from '../../../ui/shadcn/label';
import { Badge } from '../../../ui/shadcn/badge';
import { Check, AlertCircle } from 'lucide-react';
import type { FieldOption } from '../../../../../../specs/004-merge-field-selection/contracts/merge-field-selection.contract';

interface FieldSelectionPanelProps {
  fieldName: string;
  label: string;
  options: FieldOption[];
  selectedValue: string | null;
  onSelect: (value: string | null) => void;
  required?: boolean;
  error?: string;
  disabled?: boolean;
}

export const FieldSelectionPanel: React.FC<FieldSelectionPanelProps> = ({
  fieldName,
  label,
  options,
  selectedValue,
  onSelect,
  required = false,
  error,
  disabled = false,
}) => {
  const { t } = useTranslation();

  const handleValueChange = (value: string) => {
    onSelect(value === '__NONE__' ? null : value);
  };

  const hasOptions = options.length > 0;
  const isSelected = selectedValue !== null;

  return (
    <div
      className="space-y-3"
      data-testid={`field-selection-panel-${fieldName}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Label className="text-sm font-medium">
            {label}
            {required && <span className="text-destructive ml-1">*</span>}
          </Label>
          {isSelected && (
            <Check className="h-4 w-4 text-success-600" aria-hidden="true" />
          )}
        </div>
        {options.length > 1 && (
          <Badge variant="outline" className="text-xs">
            {options.length} {t('duplicates.fieldSelection.options', 'options')}
          </Badge>
        )}
      </div>

      {/* Error message */}
      {error && (
        <div
          className="flex items-center gap-2 text-sm text-destructive"
          role="alert"
        >
          <AlertCircle className="h-4 w-4" />
          {error}
        </div>
      )}

      {/* Options */}
      {hasOptions ? (
        <RadioGroup
          value={selectedValue ?? '__NONE__'}
          onValueChange={handleValueChange}
          disabled={disabled}
          className="space-y-2"
          aria-label={`${t('duplicates.fieldSelection.selectFor', 'Select value for')} ${label}`}
        >
          {options.map((option, index) => (
            <FieldOptionItem
              key={`${option.value}-${index}`}
              option={option}
              fieldName={fieldName}
              index={index}
              isSelected={selectedValue === option.value}
            />
          ))}

          {/* Allow deselecting if not required */}
          {!required && (
            <div className="flex items-center space-x-3 rounded-lg border border-dashed p-3 opacity-70">
              <RadioGroupItem
                value="__NONE__"
                id={`${fieldName}-none`}
                data-testid={`field-option-${fieldName}-none`}
              />
              <Label
                htmlFor={`${fieldName}-none`}
                className="flex-1 cursor-pointer text-sm text-muted-foreground italic"
              >
                {t(
                  'duplicates.fieldSelection.noValue',
                  'No value (leave empty)'
                )}
              </Label>
            </div>
          )}
        </RadioGroup>
      ) : (
        <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          {t(
            'duplicates.fieldSelection.noOptions',
            'No values available for this field'
          )}
        </div>
      )}
    </div>
  );
};

interface FieldOptionItemProps {
  option: FieldOption;
  fieldName: string;
  index: number;
  isSelected: boolean;
}

const FieldOptionItem: React.FC<FieldOptionItemProps> = ({
  option,
  fieldName,
  index,
  isSelected,
}) => {
  const { t } = useTranslation();
  const optionId = `${fieldName}-option-${index}`;

  return (
    <div
      className={cn(
        'flex items-center space-x-3 rounded-lg border p-3 transition-colors',
        isSelected
          ? 'border-primary bg-primary/5'
          : 'border-muted hover:border-primary/50 hover:bg-muted/50'
      )}
    >
      <RadioGroupItem
        value={option.value}
        id={optionId}
        data-testid={`field-option-${fieldName}-${index}`}
      />
      <Label htmlFor={optionId} className="flex-1 cursor-pointer">
        <div className="flex items-center justify-between">
          <span className="font-medium">
            {option.display_label || option.value}
          </span>
          <div className="flex items-center gap-2">
            {option.is_auto_selected && (
              <Badge variant="secondary" className="text-xs">
                {t('duplicates.fieldSelection.autoSelected', 'Auto')}
              </Badge>
            )}
            {option.source_entity_ids.length > 1 && (
              <Badge variant="outline" className="text-xs">
                {option.source_entity_ids.length}{' '}
                {t('duplicates.fieldSelection.sources', 'sources')}
              </Badge>
            )}
          </div>
        </div>
      </Label>
    </div>
  );
};

export default FieldSelectionPanel;
