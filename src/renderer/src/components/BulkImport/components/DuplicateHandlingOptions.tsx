// SPDX-License-Identifier: EUPL-1.2
/**
 * Duplicate Handling Options Component
 * Radio group for duplicate handling strategies, shared by the CSV options
 * step and the vCard flow (Story 90.1) — so no copy names a file format.
 */

import React, { useId } from 'react';
import { Users } from 'lucide-react';
import { useTranslation } from '../../../hooks';

type DuplicateMode = 'skip' | 'update' | 'create_anyway';

interface DuplicateHandlingOptionsProps {
  value: DuplicateMode;
  onChange: (value: DuplicateMode) => void;
  'data-testid'?: string;
}

interface RadioOptionProps {
  testId: string;
  optionValue: DuplicateMode;
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: DuplicateMode) => void;
}

const RadioOption: React.FC<RadioOptionProps> = ({
  testId,
  optionValue,
  label,
  description,
  checked,
  onChange,
}) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value as DuplicateMode);
  };

  return (
    <label className="flex items-start p-3 border-2 border rounded-lg cursor-pointer hover:bg-muted/50 transition-colors bg-background">
      <input
        data-testid={testId}
        type="radio"
        name="duplicate_handling"
        value={optionValue}
        checked={checked}
        onChange={handleChange}
        className="mt-1 mr-3"
      />
      <div className="flex-1">
        <div className="font-medium text-sm text-foreground">{label}</div>
        <div className="text-xs text-muted-foreground mt-1">{description}</div>
      </div>
    </label>
  );
};

export const DuplicateHandlingOptions: React.FC<
  DuplicateHandlingOptionsProps
> = ({ value, onChange, 'data-testid': dataTestId }) => {
  const { t } = useTranslation();
  const titleId = useId();
  return (
    <fieldset
      data-testid={dataTestId || 'import-options-panel-duplicate-handling'}
      aria-labelledby={titleId}
      className="bg-card border border rounded-lg p-5"
    >
      <div className="flex items-start justify-between mb-3">
        <div>
          <h4
            id={titleId}
            className="text-sm font-medium text-foreground flex items-center"
          >
            <Users aria-hidden="true" className="w-4 h-4 mr-2" />
            {t('bulkImport.duplicates.title')}
          </h4>
          <p className="text-xs text-muted-foreground mt-1">
            {t('bulkImport.duplicates.description')}
          </p>
        </div>
      </div>
      <div className="space-y-3">
        <RadioOption
          testId="import-options-panel-duplicate-skip"
          optionValue="skip"
          label={t('bulkImport.skipDuplicatesRecommended')}
          description={t('bulkImport.duplicates.skipDescription')}
          checked={value === 'skip'}
          onChange={onChange}
        />
        <RadioOption
          testId="import-options-panel-duplicate-update"
          optionValue="update"
          label={t('bulkImport.updateExistingContacts')}
          description={t('bulkImport.duplicates.updateDescription')}
          checked={value === 'update'}
          onChange={onChange}
        />
        <RadioOption
          testId="import-options-panel-duplicate-create-anyway"
          optionValue="create_anyway"
          label={t('bulkImport.createAnyway')}
          description={t('bulkImport.duplicates.createAnywayDescription')}
          checked={value === 'create_anyway'}
          onChange={onChange}
        />
      </div>
    </fieldset>
  );
};
