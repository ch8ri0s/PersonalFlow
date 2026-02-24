// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useCallback, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../../ui';
import { Button, RadioGroupItem, Checkbox } from '../../ui';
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

// Sanitize HTML to prevent XSS attacks
const escapeHtml = (unsafe: string): string => {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
};

const formatFieldValue = (value: any, type: string): string => {
  if (!value || (Array.isArray(value) && value.length === 0)) {
    return '';
  }

  if (type === 'array') {
    if (Array.isArray(value)) {
      return value
        .map((item) => {
          if (typeof item === 'object') {
            // Handle both formats: { value: string } and { email/phone: string }
            const displayValue = item.value || item.email || item.phone || '';
            const sanitizedValue = escapeHtml(displayValue);
            const isPrimary = item.isPrimary || item.is_primary;
            return isPrimary ? `${sanitizedValue} (Primary)` : sanitizedValue;
          }
          return escapeHtml(String(item));
        })
        .filter(Boolean)
        .join(', ');
    }
  }

  return escapeHtml(String(value || ''));
};

const areFieldsIdentical = (
  primaryValue: any,
  secondaryValue: any,
  type: string
): boolean => {
  if (type === 'array') {
    const primaryStr = formatFieldValue(primaryValue, type);
    const secondaryStr = formatFieldValue(secondaryValue, type);
    return primaryStr === secondaryStr;
  }
  return primaryValue === secondaryValue;
};

const formatDisplayName = (firstName: string, lastName: string): string => {
  return `${firstName} ${lastName}`.trim();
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
      const primaryHasValue =
        field.primaryValue &&
        (typeof field.primaryValue === 'string'
          ? field.primaryValue.trim()
          : Array.isArray(field.primaryValue)
            ? field.primaryValue.length > 0
            : true);
      const secondaryHasValue =
        field.secondaryValue &&
        (typeof field.secondaryValue === 'string'
          ? field.secondaryValue.trim()
          : Array.isArray(field.secondaryValue)
            ? field.secondaryValue.length > 0
            : true);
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
            Step 2 of 2- Choose data from the listed fields to combine the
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
              className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
            >
              See fields with different data (Hide Similar Fields)
            </label>
          </div>

          {fieldsToShow.length === 0 ? (
            <div className="text-center p-6 bg-green-50 dark:bg-green-900/20 rounded-lg">
              <p className="text-green-700 dark:text-green-300">
                The contacts appear to be identical. You can merge them safely
                or create a new contact anyway.
              </p>
            </div>
          ) : (
            <div className="bg-gray-50 dark:bg-gray-900/50 rounded-lg overflow-hidden">
              {/* Table Header */}
              <div className="grid grid-cols-12 gap-4 px-6 py-4 bg-gray-100 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
                <div className="col-span-4 text-sm font-semibold text-gray-900 dark:text-gray-100">
                  Field Names
                </div>
                <div className="col-span-4 text-sm font-semibold text-gray-900 dark:text-gray-100">
                  Primary
                </div>
                <div className="col-span-4 text-sm font-semibold text-gray-900 dark:text-gray-100">
                  Secondary
                </div>
              </div>

              {/* Table Rows */}
              {fieldsToShow.map((field, index) => {
                const primaryDisplay =
                  field.type === 'array'
                    ? formatFieldValue(field.primaryValue, field.type)
                    : String(field.primaryValue || '');
                const secondaryDisplay =
                  field.type === 'array'
                    ? formatFieldValue(field.secondaryValue, field.type)
                    : String(field.secondaryValue || '');

                const isEmpty = (value: string) =>
                  !value || value.trim() === '';

                return (
                  <div
                    key={field.fieldName}
                    className={cn(
                      'grid grid-cols-12 gap-4 px-6 py-4 border-b border-gray-200 dark:border-gray-700',
                      index % 2 === 0
                        ? 'bg-white dark:bg-gray-900'
                        : 'bg-gray-50 dark:bg-gray-800/50'
                    )}
                  >
                    {/* Field Name */}
                    <div className="col-span-4 flex items-start">
                      <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                        {field.label}
                      </span>
                    </div>

                    {/* Primary Value */}
                    <div className="col-span-4 flex items-start space-x-3">
                      <RadioGroupItem
                        value="primary"
                        checked={fieldSelections[field.fieldName] === 'primary'}
                        onClick={() =>
                          handleFieldSelection(field.fieldName, 'primary')
                        }
                        className="mt-1"
                      />
                      <div className="flex-1 min-h-[2.5rem] flex items-start">
                        {field.type === 'text' &&
                        field.fieldName === 'experience' ? (
                          <div className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line">
                            {primaryDisplay || (
                              <span className="text-gray-400 italic">
                                No value
                              </span>
                            )}
                          </div>
                        ) : (
                          <div
                            className={cn(
                              'text-sm text-gray-700 dark:text-gray-300',
                              isEmpty(primaryDisplay) && 'text-gray-400 italic'
                            )}
                          >
                            {primaryDisplay || 'No value'}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Secondary Value */}
                    <div className="col-span-4 flex items-start space-x-3">
                      <RadioGroupItem
                        value="secondary"
                        checked={
                          fieldSelections[field.fieldName] === 'secondary'
                        }
                        onClick={() =>
                          handleFieldSelection(field.fieldName, 'secondary')
                        }
                        className="mt-1"
                      />
                      <div className="flex-1 min-h-[2.5rem] flex items-start">
                        {field.type === 'text' &&
                        field.fieldName === 'experience' ? (
                          <div className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line">
                            {secondaryDisplay || (
                              <span className="text-gray-400 italic">
                                No value
                              </span>
                            )}
                          </div>
                        ) : (
                          <div
                            className={cn(
                              'text-sm text-gray-700 dark:text-gray-300',
                              isEmpty(secondaryDisplay) &&
                                'text-gray-400 italic'
                            )}
                          >
                            {secondaryDisplay || 'No value'}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Footer with warning and actions */}
          <div className="space-y-4">
            <p className="text-sm text-gray-500 dark:text-gray-400 italic">
              * This action can't be reverted.
            </p>

            {/* Actions */}
            <div className="flex justify-between items-center">
              <Button
                variant="outline"
                onClick={handleCancel}
                disabled={isExecuting}
                className="px-8"
              >
                BACK
              </Button>

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  onClick={handleCreateAnyway}
                  disabled={isExecuting}
                  className="px-8"
                >
                  CREATE ANYWAY
                </Button>
                <Button
                  onClick={handleMerge}
                  disabled={isExecuting}
                  className="px-8 bg-blue-primary hover:bg-blue-primary/90 text-white"
                >
                  {isExecuting ? 'MERGING...' : 'MERGE'}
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
