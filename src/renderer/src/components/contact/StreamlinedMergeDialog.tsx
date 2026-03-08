// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useCallback, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../../ui';
import { Button, Checkbox } from '../../ui';
import { cn } from '../../lib/utils';
import { logger } from '../../utils/logger';
import type { StreamlinedContactData } from '../../types/streamlinedContact';

// Local database format interface for duplicate contacts with database snake_case fields
interface DatabaseContact {
  id: string;
  name: string;
  confidence: number;
  first_name?: string;
  last_name?: string;
  job_title?: string;
  company?: string;
  notes?: string;
  email?: string;
  phone?: string;
  linkedin?: string;
  emails?: Array<{ email: string; is_primary?: boolean }>;
  phones?: Array<{ phone: string; is_primary?: boolean; type?: string }>;
}

interface StreamlinedMergeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  duplicate: DatabaseContact;
  newContactData: StreamlinedContactData;
  onMergeComplete: (mergedData: StreamlinedContactData) => void;
  onSkip: () => void;
}

interface FieldSelections {
  [key: string]: 'primary' | 'secondary';
}

interface MergeField {
  fieldName: string;
  label: string;
  primaryValue: any;
  secondaryValue: any;
  type: 'text' | 'array';
}

/** Format an array value for display, matching FieldValue patterns */
const formatArrayDisplay = (value: any): string => {
  if (!value || (Array.isArray(value) && value.length === 0)) {
    return '';
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'object') {
          const displayValue = item.value || item.email || item.phone || '';
          const isPrimary = item.isPrimary || item.is_primary;
          return isPrimary ? `${displayValue} (primary)` : displayValue;
        }
        return String(item);
      })
      .filter(Boolean)
      .join(', ');
  }
  return String(value || '');
};

const areFieldsIdentical = (
  primaryValue: any,
  secondaryValue: any,
  type: string
): boolean => {
  if (type === 'array') {
    return (
      formatArrayDisplay(primaryValue) === formatArrayDisplay(secondaryValue)
    );
  }
  return primaryValue === secondaryValue;
};

const formatDisplayName = (firstName: string, lastName: string): string => {
  return `${firstName} ${lastName}`.trim();
};

const isValueEmpty = (value: any): boolean => {
  if (value === null || value === undefined || value === '') return true;
  if (typeof value === 'string' && value.trim() === '') return true;
  if (Array.isArray(value) && value.length === 0) return true;
  return false;
};

const getValueCellClass = (
  isSelected: boolean,
  side: 'left' | 'right'
): string => {
  if (isSelected) {
    return side === 'left'
      ? 'bg-info-50 dark:bg-info-700/20 ring-2 ring-inset ring-info-600 dark:ring-info-400'
      : 'bg-warning-50 dark:bg-warning-800/30 ring-2 ring-inset ring-warning-600 dark:ring-warning-400';
  }
  return 'hover:bg-muted';
};

/** Render a field value inline, matching FieldValue component patterns */
const FieldValueDisplay: React.FC<{
  value: any;
  type: 'text' | 'array';
  fieldName: string;
  isSelected: boolean;
  isDifferent: boolean;
}> = ({ value, type, fieldName, isSelected, isDifferent }) => {
  const displayStr =
    type === 'array' ? formatArrayDisplay(value) : String(value || '');
  const empty = isValueEmpty(value) || displayStr.trim() === '';

  if (empty) {
    return (
      <span
        className={cn(
          'italic text-sm',
          isSelected ? 'text-muted-foreground/70' : 'text-muted-foreground'
        )}
      >
        (empty)
      </span>
    );
  }

  // Experience field can have newlines (job title + company)
  if (type === 'text' && fieldName === 'experience') {
    return (
      <span
        className={cn(
          'text-sm whitespace-pre-line',
          isDifferent && 'font-medium',
          isSelected && 'text-primary font-semibold'
        )}
      >
        {displayStr}
      </span>
    );
  }

  return (
    <span
      className={cn(
        'text-sm',
        isDifferent && 'font-medium',
        isSelected && 'text-primary font-semibold'
      )}
    >
      {displayStr}
    </span>
  );
};

export const StreamlinedMergeDialog: React.FC<StreamlinedMergeDialogProps> = ({
  open,
  onOpenChange,
  duplicate,
  newContactData,
  onMergeComplete,
  onSkip,
}) => {
  const [showDifferentOnly, setShowDifferentOnly] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);
  const [fieldSelections, setFieldSelections] = useState<FieldSelections>({});

  // Convert database contact format to streamlined format for existing contact
  const existingContactData: StreamlinedContactData = useMemo(() => {
    // Convert database emails format
    const emails: Array<{ value: string; isPrimary: boolean; type: string }> =
      [];

    // Handle single email field
    if (duplicate.email) {
      emails.push({ value: duplicate.email, isPrimary: true, type: 'work' });
    }

    // Handle emails array
    if (duplicate.emails?.length) {
      duplicate.emails.forEach((emailObj) => {
        if (emailObj.email && !emails.find((e) => e.value === emailObj.email)) {
          emails.push({
            value: emailObj.email,
            isPrimary: emailObj.is_primary || false,
            type: 'work',
          });
        }
      });
    }

    // Convert database phones format
    const phones: Array<{ value: string; isPrimary: boolean; type: string }> =
      [];

    // Handle single phone field
    if (duplicate.phone) {
      phones.push({ value: duplicate.phone, isPrimary: true, type: 'work' });
    }

    // Handle phones array
    if (duplicate.phones?.length) {
      duplicate.phones.forEach((phoneObj) => {
        if (phoneObj.phone && !phones.find((p) => p.value === phoneObj.phone)) {
          phones.push({
            value: phoneObj.phone,
            isPrimary: phoneObj.is_primary || false,
            type: phoneObj.type || 'work',
          });
        }
      });
    }

    return {
      firstName: duplicate.first_name || '',
      lastName: duplicate.last_name || '',
      jobTitle: duplicate.job_title || '',
      companyName: duplicate.company || '',
      notes: duplicate.notes || '',
      emails,
      phones,
      linkedInUrl: duplicate.linkedin || '',
    };
  }, [duplicate]);

  // Primary contact (existing) and Secondary contact (new)
  const primaryContactName = formatDisplayName(
    existingContactData.firstName,
    existingContactData.lastName
  );
  const secondaryContactName = formatDisplayName(
    newContactData.firstName,
    newContactData.lastName
  );

  // Define all fields for comparison
  const allFields: MergeField[] = useMemo(
    () => [
      {
        fieldName: 'name',
        label: 'Name',
        primaryValue: primaryContactName,
        secondaryValue: secondaryContactName,
        type: 'text',
      },
      {
        fieldName: 'emails',
        label: 'Email ID',
        primaryValue: existingContactData.emails,
        secondaryValue: newContactData.emails,
        type: 'array',
      },
      {
        fieldName: 'phones',
        label: 'Phone',
        primaryValue: existingContactData.phones,
        secondaryValue: newContactData.phones,
        type: 'array',
      },
      {
        fieldName: 'location',
        label: 'Location',
        primaryValue: '', // Not available in current schema
        secondaryValue: '', // Not available in current schema
        type: 'text',
      },
      {
        fieldName: 'experience',
        label: 'Experience',
        primaryValue:
          existingContactData.jobTitle && existingContactData.companyName
            ? `${existingContactData.jobTitle}\n${existingContactData.companyName}`
            : existingContactData.jobTitle ||
              existingContactData.companyName ||
              '',
        secondaryValue:
          newContactData.jobTitle && newContactData.companyName
            ? `${newContactData.jobTitle}\n${newContactData.companyName}`
            : newContactData.jobTitle || newContactData.companyName || '',
        type: 'text',
      },
      {
        fieldName: 'education',
        label: 'Education',
        primaryValue: '', // Not available in current schema
        secondaryValue: '', // Not available in current schema
        type: 'text',
      },
    ],
    [
      existingContactData,
      newContactData,
      primaryContactName,
      secondaryContactName,
    ]
  );

  // Filter fields to show based on toggle
  const fieldsToShow = useMemo(() => {
    if (showDifferentOnly) {
      return allFields.filter(
        (field) =>
          !areFieldsIdentical(
            field.primaryValue,
            field.secondaryValue,
            field.type
          )
      );
    }
    return allFields.filter((field) => {
      // Always show fields that have at least one non-empty value
      const primaryHasValue = !isValueEmpty(field.primaryValue);
      const secondaryHasValue = !isValueEmpty(field.secondaryValue);
      return primaryHasValue || secondaryHasValue;
    });
  }, [allFields, showDifferentOnly]);

  // Initialize field selections (default to 'primary' for existing data)
  React.useEffect(() => {
    const initialSelections: FieldSelections = {};

    fieldsToShow.forEach((field) => {
      // Default to 'primary' (existing contact data)
      initialSelections[field.fieldName] = 'primary';
    });

    setFieldSelections(initialSelections);
  }, [fieldsToShow]);

  const handleFieldSelection = useCallback(
    (fieldName: string, selection: 'primary' | 'secondary') => {
      setFieldSelections((prev) => ({
        ...prev,
        [fieldName]: selection,
      }));
    },
    []
  );

  const handleMerge = useCallback(async () => {
    setIsExecuting(true);

    try {
      // Create merged contact data based on selections
      const mergedData: StreamlinedContactData = { ...newContactData };

      Object.entries(fieldSelections).forEach(([fieldName, selection]) => {
        const field = allFields.find((f) => f.fieldName === fieldName);
        if (field && selection === 'primary') {
          // Use primary (existing) value
          if (fieldName === 'name') {
            // Special handling for name field
            mergedData.firstName = existingContactData.firstName;
            mergedData.lastName = existingContactData.lastName;
          } else if (fieldName === 'experience') {
            // Special handling for experience field
            mergedData.jobTitle = existingContactData.jobTitle;
            mergedData.companyName = existingContactData.companyName;
          } else {
            (mergedData as any)[fieldName] = field.primaryValue;
          }
        }
        // If selection is 'secondary', we already have the new value in mergedData
      });

      logger.info('StreamlinedMergeDialog: Merging contact data', {
        duplicateId: duplicate.id,
        mergedFields: Object.keys(fieldSelections).filter(
          (key) => fieldSelections[key] === 'primary'
        ),
        newFields: Object.keys(fieldSelections).filter(
          (key) => fieldSelections[key] === 'secondary'
        ),
      });

      onMergeComplete(mergedData);
    } catch (error: any) {
      logger.error('StreamlinedMergeDialog: Merge failed', { error });
    } finally {
      setIsExecuting(false);
    }
  }, [
    fieldSelections,
    allFields,
    newContactData,
    existingContactData,
    duplicate.id,
    onMergeComplete,
  ]);

  const handleCancel = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  const handleCreateAnyway = useCallback(() => {
    logger.info('StreamlinedMergeDialog: Creating new contact anyway', {
      duplicateId: duplicate.id,
    });
    onSkip();
  }, [duplicate.id, onSkip]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold">
            Merge Contacts
          </DialogTitle>
          <DialogDescription className="text-base">
            Step 2 of 2 - Choose data from the listed fields to combine the
            records into a single master record.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Toggle for showing different fields only */}
          <div className="flex items-center space-x-3">
            <Checkbox
              id="showDifferentOnly"
              checked={showDifferentOnly}
              onCheckedChange={(checked) =>
                setShowDifferentOnly(checked === true)
              }
            />
            <label
              htmlFor="showDifferentOnly"
              className="text-sm text-muted-foreground leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
            >
              See fields with different data (Hide Similar Fields)
            </label>
          </div>

          {fieldsToShow.length === 0 ? (
            <div className="text-center p-6 bg-success-50 dark:bg-success-950/30 rounded-lg">
              <p className="text-success-700 dark:text-success-300">
                The contacts appear to be identical. You can merge them safely
                or create a new contact anyway.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border bg-card">
              {/* Table Header */}
              <div className="grid grid-cols-[200px_1fr_1fr] gap-0 border-b bg-muted/50">
                <div className="p-4 font-medium text-sm">Field</div>
                <div className="border-l p-4 font-medium text-sm text-info-700 dark:text-info-400">
                  Existing Contact
                </div>
                <div className="border-l p-4 font-medium text-sm text-warning-600 dark:text-warning-400">
                  New Contact
                </div>
              </div>

              {/* Table Body */}
              <div className="divide-y">
                {fieldsToShow.map((field) => {
                  const isDifferent = !areFieldsIdentical(
                    field.primaryValue,
                    field.secondaryValue,
                    field.type
                  );
                  const isPrimarySelected =
                    fieldSelections[field.fieldName] === 'primary';
                  const isSecondarySelected =
                    fieldSelections[field.fieldName] === 'secondary';

                  return (
                    <div
                      key={field.fieldName}
                      className="grid grid-cols-[200px_1fr_1fr] gap-0"
                      role="radiogroup"
                      aria-labelledby={`merge-field-label-${field.fieldName}`}
                    >
                      {/* Field Name */}
                      <div className="flex items-center p-4">
                        <div className="flex items-center gap-2">
                          <span
                            id={`merge-field-label-${field.fieldName}`}
                            className="text-sm font-medium"
                          >
                            {field.label}
                          </span>
                          {isDifferent && (
                            <span
                              className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-warning-100 text-warning-800 dark:bg-warning-800/30 dark:text-warning-400"
                              role="img"
                              aria-label="Values differ"
                            >
                              <span
                                className="text-xs font-bold"
                                aria-hidden="true"
                              >
                                !
                              </span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Primary (Existing) Value */}
                      <div
                        onClick={() =>
                          handleFieldSelection(field.fieldName, 'primary')
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleFieldSelection(field.fieldName, 'primary');
                          }
                        }}
                        className={cn(
                          'flex items-center border-l p-4 cursor-pointer transition-colors',
                          getValueCellClass(isPrimarySelected, 'left')
                        )}
                        role="radio"
                        aria-checked={isPrimarySelected}
                        aria-label={`Select existing contact value for ${field.label}`}
                        tabIndex={0}
                      >
                        <label className="flex items-center gap-3 cursor-pointer flex-1">
                          <input
                            type="radio"
                            name={`merge-field-${field.fieldName}`}
                            checked={isPrimarySelected}
                            onChange={() =>
                              handleFieldSelection(field.fieldName, 'primary')
                            }
                            className="h-4 w-4 text-info-600 focus:ring-info-600 focus:ring-offset-2 accent-info-600"
                            aria-label={`Select existing contact value for ${field.label}`}
                          />
                          <FieldValueDisplay
                            value={field.primaryValue}
                            type={field.type}
                            fieldName={field.fieldName}
                            isSelected={isPrimarySelected}
                            isDifferent={isDifferent}
                          />
                        </label>
                      </div>

                      {/* Secondary (New) Value */}
                      <div
                        onClick={() =>
                          handleFieldSelection(field.fieldName, 'secondary')
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleFieldSelection(field.fieldName, 'secondary');
                          }
                        }}
                        className={cn(
                          'flex items-center border-l p-4 cursor-pointer transition-colors',
                          getValueCellClass(isSecondarySelected, 'right')
                        )}
                        role="radio"
                        aria-checked={isSecondarySelected}
                        aria-label={`Select new contact value for ${field.label}`}
                        tabIndex={0}
                      >
                        <label className="flex items-center gap-3 cursor-pointer flex-1">
                          <input
                            type="radio"
                            name={`merge-field-${field.fieldName}`}
                            checked={isSecondarySelected}
                            onChange={() =>
                              handleFieldSelection(field.fieldName, 'secondary')
                            }
                            className="h-4 w-4 text-warning-600 focus:ring-warning-600 focus:ring-offset-2 accent-warning-600"
                            aria-label={`Select new contact value for ${field.label}`}
                          />
                          <FieldValueDisplay
                            value={field.secondaryValue}
                            type={field.type}
                            fieldName={field.fieldName}
                            isSelected={isSecondarySelected}
                            isDifferent={isDifferent}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Footer with warning and actions */}
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground italic">
              * This action can't be reverted.
            </p>

            {/* Actions */}
            <div className="flex justify-between items-center">
              <Button
                variant="outline"
                onClick={handleCancel}
                disabled={isExecuting}
                className="px-8 focus:ring-2 focus:ring-primary focus:ring-offset-2"
              >
                Back
              </Button>

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  onClick={handleCreateAnyway}
                  disabled={isExecuting}
                  className="px-8 focus:ring-2 focus:ring-primary focus:ring-offset-2"
                >
                  Create Anyway
                </Button>
                <Button
                  onClick={handleMerge}
                  disabled={isExecuting}
                  className="px-8 bg-primary text-primary-foreground hover:bg-primary/90 focus:ring-2 focus:ring-primary focus:ring-offset-2"
                >
                  {isExecuting ? 'Merging...' : 'Merge'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default StreamlinedMergeDialog;
