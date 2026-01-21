/**
 * MergeFieldSelector Component
 * Allows user to select which field values to keep during merge
 */
import React from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Button, Label } from '../../../../ui';
import { ContactData, DuplicateContact, MergeSelections } from '../types';

interface MergeFieldSelectorProps {
  contactData: ContactData;
  existingContact: DuplicateContact;
  mergeSelections: MergeSelections;
  onSelectionChange: (
    field: keyof MergeSelections,
    value: 'existing' | 'new'
  ) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

interface FieldOptionProps {
  fieldKey: keyof MergeSelections;
  label: string;
  existingValue: string | undefined;
  newValue: string | undefined;
  isExistingSelected: boolean;
  onSelect: (field: keyof MergeSelections, value: 'existing' | 'new') => void;
}

const CheckIcon: React.FC = () => (
  <div className="ml-3 flex-shrink-0">
    <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center">
      <svg
        className="w-3 h-3 text-primary-foreground"
        fill="currentColor"
        viewBox="0 0 20 20"
      >
        <path
          fillRule="evenodd"
          d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
          clipRule="evenodd"
        />
      </svg>
    </div>
  </div>
);

const FieldOption: React.FC<FieldOptionProps> = ({
  fieldKey,
  label,
  existingValue,
  newValue,
  isExistingSelected,
  onSelect,
}) => {
  const { t } = useTranslation();

  const getButtonClassName = (isSelected: boolean) =>
    `group relative p-4 rounded-lg border text-left transition-all ${
      isSelected
        ? 'border-primary bg-primary/5'
        : 'border-border hover:border-border/80 hover:bg-muted/50'
    }`;

  return (
    <div className="space-y-3">
      <div className="flex items-center space-x-2">
        <div className="w-2 h-2 rounded-full bg-primary"></div>
        <Label
          id={`${fieldKey}-merge-label`}
          className="text-sm font-medium text-foreground"
        >
          {label}
        </Label>
      </div>
      <div
        role="radiogroup"
        aria-labelledby={`${fieldKey}-merge-label`}
        className="grid grid-cols-2 gap-3"
      >
        {/* Existing value option */}
        <button
          type="button"
          role="radio"
          aria-checked={isExistingSelected}
          aria-label={`Keep existing ${label.toLowerCase()}: ${existingValue || 'None'}`}
          onClick={() => onSelect(fieldKey, 'existing')}
          className={getButtonClassName(isExistingSelected)}
        >
          <div className="flex items-center justify-between">
            <div className="flex-1 min-w-0">
              <div className="text-base font-medium text-foreground truncate">
                {existingValue || '\u2014'}
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                {t('contacts.currentContact')}
              </div>
            </div>
            {isExistingSelected && <CheckIcon />}
          </div>
        </button>

        {/* New value option */}
        <button
          type="button"
          role="radio"
          aria-checked={!isExistingSelected}
          aria-label={`Keep new ${label.toLowerCase()}: ${newValue || 'None'}`}
          onClick={() => onSelect(fieldKey, 'new')}
          className={getButtonClassName(!isExistingSelected)}
        >
          <div className="flex items-center justify-between">
            <div className="flex-1 min-w-0">
              <div className="text-base font-medium text-foreground truncate">
                {newValue || '\u2014'}
              </div>
              <div className="text-xs text-muted-foreground mt-1">
                {t('contacts.newData')}
              </div>
            </div>
            {!isExistingSelected && <CheckIcon />}
          </div>
        </button>
      </div>
    </div>
  );
};

/**
 * Extract company name from the company field which can be either a string or an object
 */
const getCompanyName = (
  company: string | { name: string } | undefined
): string | undefined => {
  if (!company) return undefined;
  if (typeof company === 'string') return company;
  if (typeof company === 'object' && 'name' in company) return company.name;
  return undefined;
};

export const MergeFieldSelector: React.FC<MergeFieldSelectorProps> = ({
  contactData,
  existingContact,
  mergeSelections,
  onSelectionChange,
  onConfirm,
  onCancel,
}) => {
  const { t } = useTranslation();

  // Extract company name properly (handles both string and object formats)
  const newCompanyName =
    getCompanyName(contactData.company) || contactData.companyName;

  // Determine which fields to show
  const showCompany = !!(existingContact.company || newCompanyName);
  const showJobTitle = !!(existingContact.jobTitle || contactData.jobTitle);
  const showPhone = !!(existingContact.phone || contactData.phones?.[0]?.value);

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      data-testid="merge-details-view"
      className="pt-6"
    >
      <div className="space-y-8">
        <div className="text-center">
          <h3 className="text-lg font-semibold text-foreground mb-2">
            {t('contacts.chooseDataToKeep')}
          </h3>
          <p className="text-sm text-muted-foreground">
            {t('contacts.selectFieldValues')}
          </p>
        </div>

        <div className="space-y-6">
          {/* Name Field - Always shown */}
          <FieldOption
            fieldKey="firstName"
            label="Name"
            existingValue={`${existingContact.firstName || 'Unknown'} ${existingContact.lastName || 'Contact'}`}
            newValue={`${contactData.firstName} ${contactData.lastName}`}
            isExistingSelected={
              mergeSelections.firstName === 'existing' &&
              mergeSelections.lastName === 'existing'
            }
            onSelect={(_, value) => {
              onSelectionChange('firstName', value);
              onSelectionChange('lastName', value);
            }}
          />

          {/* Company Field */}
          {showCompany && (
            <FieldOption
              fieldKey="company"
              label="Company"
              existingValue={existingContact.company}
              newValue={newCompanyName}
              isExistingSelected={mergeSelections.company === 'existing'}
              onSelect={onSelectionChange}
            />
          )}

          {/* Job Title Field */}
          {showJobTitle && (
            <FieldOption
              fieldKey="jobTitle"
              label="Job Title"
              existingValue={existingContact.jobTitle}
              newValue={contactData.jobTitle}
              isExistingSelected={mergeSelections.jobTitle === 'existing'}
              onSelect={onSelectionChange}
            />
          )}

          {/* Phone Field */}
          {showPhone && (
            <FieldOption
              fieldKey="phone"
              label="Phone"
              existingValue={existingContact.phone}
              newValue={contactData.phones?.[0]?.value}
              isExistingSelected={mergeSelections.phone === 'existing'}
              onSelect={onSelectionChange}
            />
          )}
        </div>

        {/* Confirm Merge Button */}
        <div className="flex justify-end space-x-3 pt-6 border-t border-border mt-8">
          <Button
            variant="outline"
            onClick={onCancel}
            data-testid="cancel-merge-button"
          >
            {t('common.cancel')}
          </Button>
          <Button
            onClick={onConfirm}
            data-testid="confirm-merge-button"
            className="min-w-[150px]"
          >
            {t('contacts.confirmMerge')}
          </Button>
        </div>
      </div>
    </motion.div>
  );
};
