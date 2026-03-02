// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useCallback, useMemo } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../ui';
import { Button, Checkbox, RadioGroup, RadioGroupItem } from '../ui';
import { cn } from '../lib/utils';
import { logger } from '../utils/logger';
import { sanitizeFormDataForLog } from '../../../utils/piiSanitizer';
import {
  DuplicateContact,
  UnifiedContactFormData,
} from '../types/UnifiedContactModal';
import { executeContactMerge } from '../utils/contactMerge';
import { validateContactForm } from '../utils/contactValidation';

interface MergeContactDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  duplicate: DuplicateContact;
  currentForm: UnifiedContactFormData;
  onMergeComplete: (data: UnifiedContactFormData) => void;
  'data-testid'?: string;
}

interface FieldSelections {
  [key: string]: 'existing' | 'new';
}

interface MergeField {
  fieldName: string;
  label: string;
  existingValue: any;
  newValue: any;
  type: 'text' | 'array' | 'date';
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
          if (typeof item === 'object' && item.value) {
            const sanitizedValue = escapeHtml(item.value);
            return item.isPrimary
              ? `${sanitizedValue} (Primary)`
              : sanitizedValue;
          }
          return escapeHtml(String(item));
        })
        .join(', ');
    }
  }

  if (type === 'date' && value) {
    return new Date(value).toLocaleDateString();
  }

  return escapeHtml(String(value || ''));
};

const areFieldsIdentical = (
  existingValue: any,
  newValue: any,
  type: string
): boolean => {
  if (type === 'array') {
    const existingStr = formatFieldValue(existingValue, type);
    const newStr = formatFieldValue(newValue, type);
    return existingStr === newStr;
  }
  return existingValue === newValue;
};

export const MergeContactDialog: React.FC<MergeContactDialogProps> = ({
  open,
  onOpenChange,
  duplicate,
  currentForm,
  onMergeComplete,
  'data-testid': dataTestId,
}) => {
  const [showDifferentOnly, setShowDifferentOnly] = useState(false);
  const [isExecuting, setIsExecuting] = useState(false);

  // Define all fields with their mappings
  const allFields: MergeField[] = useMemo(() => {
    const duplicateParts = duplicate.name?.split(' ') || [];
    const duplicateFirstName = duplicateParts[0] || '';
    const duplicateLastName = duplicateParts.slice(1).join(' ') || '';

    return [
      {
        fieldName: 'firstName',
        label: 'First Name',
        existingValue: duplicateFirstName,
        newValue: currentForm.firstName,
        type: 'text',
      },
      {
        fieldName: 'lastName',
        label: 'Last Name',
        existingValue: duplicateLastName,
        newValue: currentForm.lastName,
        type: 'text',
      },
      {
        fieldName: 'emails',
        label: 'Email',
        existingValue: duplicate.email
          ? [{ id: `dup-email`, value: duplicate.email, isPrimary: true }]
          : [],
        newValue: currentForm.emails,
        type: 'array',
      },
      {
        fieldName: 'phones',
        label: 'Phone',
        existingValue: duplicate.phone
          ? [{ id: `dup-phone`, value: duplicate.phone, isPrimary: true }]
          : [],
        newValue: currentForm.phones,
        type: 'array',
      },
      {
        fieldName: 'addresses',
        label: 'Location',
        existingValue: [],
        newValue: currentForm.addresses,
        type: 'array',
      },
      {
        fieldName: 'company',
        label: 'Company',
        existingValue: duplicate.company || '',
        newValue: currentForm.company,
        type: 'text',
      },
      {
        fieldName: 'jobTitle',
        label: 'Job Title',
        existingValue: '',
        newValue: currentForm.jobTitle,
        type: 'text',
      },
      {
        fieldName: 'linkedinUrl',
        label: 'LinkedIn',
        existingValue: '',
        newValue: currentForm.linkedinUrl,
        type: 'text',
      },
      {
        fieldName: 'notes',
        label: 'Notes',
        existingValue: '',
        newValue: currentForm.notes,
        type: 'text',
      },
    ];
  }, [duplicate, currentForm]);

  // Initialize field selections
  const [fieldSelections, setFieldSelections] = useState<FieldSelections>(
    () => {
      const selections: FieldSelections = {};

      allFields.forEach((field) => {
        const isIdentical = areFieldsIdentical(
          field.existingValue,
          field.newValue,
          field.type
        );
        const hasExistingValue =
          field.type === 'array'
            ? field.existingValue.length > 0
            : !!field.existingValue;
        const hasNewValue =
          field.type === 'array' ? field.newValue.length > 0 : !!field.newValue;

        if (isIdentical && hasExistingValue) {
          // If identical and has value, prefer existing
          selections[field.fieldName] = 'existing';
        } else if (!hasExistingValue && hasNewValue) {
          // If only new has value, use new
          selections[field.fieldName] = 'new';
        } else if (hasExistingValue && !hasNewValue) {
          // If only existing has value, use existing
          selections[field.fieldName] = 'existing';
        } else {
          // If different and both have values, prefer new (latest)
          selections[field.fieldName] = 'new';
        }
      });

      return selections;
    }
  );

  // Filter fields based on showDifferentOnly
  const displayFields = useMemo(() => {
    if (!showDifferentOnly) return allFields;

    return allFields.filter((field) => {
      const isIdentical = areFieldsIdentical(
        field.existingValue,
        field.newValue,
        field.type
      );
      return !isIdentical;
    });
  }, [allFields, showDifferentOnly]);

  const handleFieldSelection = useCallback(
    (fieldName: string, value: 'existing' | 'new') => {
      setFieldSelections((prev) => ({
        ...prev,
        [fieldName]: value,
      }));
    },
    []
  );

  const handleMerge = useCallback(async () => {
    setIsExecuting(true);
    try {
      // Build merged data based on selections with type safety
      const mergedData: UnifiedContactFormData = {
        firstName: '',
        lastName: '',
        displayName: currentForm.displayName || '',
        emails: [],
        phones: [],
        addresses: [],
        meetingIds: currentForm.meetingIds || [],
        company: '',
        jobTitle: '',
        linkedinUrl: '',
        notes: '',
      };

      // Type-safe field assignment
      allFields.forEach((field) => {
        const selection = fieldSelections[field.fieldName];
        const value =
          selection === 'existing' ? field.existingValue : field.newValue;

        switch (field.fieldName) {
          case 'firstName':
            mergedData.firstName = value as string;
            break;
          case 'lastName':
            mergedData.lastName = value as string;
            break;
          case 'emails':
            mergedData.emails = value as typeof mergedData.emails;
            break;
          case 'phones':
            mergedData.phones = value as typeof mergedData.phones;
            break;
          case 'addresses':
            mergedData.addresses = value as typeof mergedData.addresses;
            break;
          case 'company':
            mergedData.company = value as string;
            break;
          case 'jobTitle':
            mergedData.jobTitle = value as string;
            break;
          case 'linkedinUrl':
            mergedData.linkedinUrl = value as string;
            break;
          case 'notes':
            mergedData.notes = value as string;
            break;
        }
      });

      // Validate merged data before submission
      const validation = validateContactForm(mergedData);
      if (!validation.isValid) {
        logger.error('Merged data validation failed', {
          errors: validation.errors,
          duplicateId: duplicate.id,
        });
        // TODO: Show validation errors to user
        return;
      }

      const result = await executeContactMerge(duplicate.id, mergedData);

      if (!result.success) {
        logger.error('Contact merge failed', {
          duplicateId: duplicate.id,
          error: result.error,
        });
        // TODO: Show error toast/notification to user
        return;
      }

      logger.info('Contact merge completed successfully', {
        duplicateId: duplicate.id,
        mergedData: sanitizeFormDataForLog(mergedData),
      });
      onMergeComplete(mergedData);
      onOpenChange(false);
    } catch (error) {
      logger.error('Failed to execute contact merge', {
        error: error instanceof Error ? error.message : 'Unknown error',
        duplicateId: duplicate.id,
      });
    } finally {
      setIsExecuting(false);
    }
  }, [
    fieldSelections,
    allFields,
    duplicate.id,
    currentForm,
    onMergeComplete,
    onOpenChange,
  ]);

  const confidenceLevel = Math.round(duplicate.confidence);
  const confidenceColor =
    confidenceLevel >= 80
      ? 'text-[var(--color-error-600)]'
      : confidenceLevel >= 60
        ? 'text-[var(--color-warning-600)]'
        : 'text-[var(--color-brand-600)]';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-5xl max-h-[90vh] overflow-hidden flex flex-col"
        data-testid={dataTestId || 'merge-contact-dialog'}
      >
        <DialogHeader
          data-testid={
            dataTestId ? `${dataTestId}-header` : 'merge-contact-dialog-header'
          }
        >
          <DialogTitle
            className="text-lg font-semibold"
            data-testid={
              dataTestId ? `${dataTestId}-title` : 'merge-contact-dialog-title'
            }
          >
            Merge Contact
          </DialogTitle>
          <DialogDescription
            className={cn('text-sm font-medium', confidenceColor)}
            data-testid={
              dataTestId
                ? `${dataTestId}-confidence`
                : 'merge-contact-dialog-confidence'
            }
          >
            {confidenceLevel}% confidence match detected
          </DialogDescription>
        </DialogHeader>

        <div
          className="flex items-center gap-2 py-3 border-b border-[var(--border-default)]"
          data-testid={
            dataTestId ? `${dataTestId}-filter` : 'merge-contact-dialog-filter'
          }
        >
          <Checkbox
            id="show-different"
            checked={showDifferentOnly}
            onCheckedChange={(checked) =>
              setShowDifferentOnly(checked as boolean)
            }
            data-testid={
              dataTestId
                ? `${dataTestId}-filter-checkbox`
                : 'merge-contact-dialog-filter-checkbox'
            }
          />
          <label
            htmlFor="show-different"
            className="text-sm font-medium cursor-pointer select-none"
            data-testid={
              dataTestId
                ? `${dataTestId}-filter-label`
                : 'merge-contact-dialog-filter-label'
            }
          >
            See fields with different data (Hide Similar Fields)
          </label>
        </div>

        <div
          className="flex-1 overflow-y-auto"
          data-testid={
            dataTestId
              ? `${dataTestId}-table-container`
              : 'merge-contact-dialog-table-container'
          }
        >
          <table
            className="w-full"
            data-testid={
              dataTestId ? `${dataTestId}-table` : 'merge-contact-dialog-table'
            }
          >
            <thead
              className="sticky top-0 bg-[var(--surface-default)] z-10"
              data-testid={
                dataTestId
                  ? `${dataTestId}-table-header`
                  : 'merge-contact-dialog-table-header'
              }
            >
              <tr className="border-b border-[var(--border-default)]">
                <th
                  className="text-left py-3 px-4 text-sm font-medium text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]"
                  data-testid={
                    dataTestId
                      ? `${dataTestId}-table-header-field`
                      : 'merge-contact-dialog-table-header-field'
                  }
                >
                  Field Names
                </th>
                <th
                  className="text-left py-3 px-4 text-sm font-medium text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]"
                  data-testid={
                    dataTestId
                      ? `${dataTestId}-table-header-existing`
                      : 'merge-contact-dialog-table-header-existing'
                  }
                >
                  <div className="flex items-center gap-2">
                    <RadioGroup
                      value={
                        fieldSelections[displayFields[0]?.fieldName] ||
                        'existing'
                      }
                      onValueChange={(value) =>
                        handleFieldSelection(
                          displayFields[0]?.fieldName,
                          value as 'existing' | 'new'
                        )
                      }
                      className="flex items-center"
                    >
                      <RadioGroupItem
                        value="existing"
                        className="sr-only"
                        id="header-existing"
                      />
                    </RadioGroup>
                    <span>Existing Contact</span>
                  </div>
                </th>
                <th
                  className="text-left py-3 px-4 text-sm font-medium text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]"
                  data-testid={
                    dataTestId
                      ? `${dataTestId}-table-header-new`
                      : 'merge-contact-dialog-table-header-new'
                  }
                >
                  <div className="flex items-center gap-2">
                    <RadioGroup
                      value={
                        fieldSelections[displayFields[0]?.fieldName] || 'new'
                      }
                      onValueChange={(value) =>
                        handleFieldSelection(
                          displayFields[0]?.fieldName,
                          value as 'existing' | 'new'
                        )
                      }
                      className="flex items-center"
                    >
                      <RadioGroupItem
                        value="new"
                        className="sr-only"
                        id="header-new"
                      />
                    </RadioGroup>
                    <span>New Contact</span>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody
              data-testid={
                dataTestId
                  ? `${dataTestId}-table-body`
                  : 'merge-contact-dialog-table-body'
              }
            >
              {displayFields.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="text-center py-8 text-[var(--color-gray-500)]"
                    data-testid={
                      dataTestId
                        ? `${dataTestId}-empty-state`
                        : 'merge-contact-dialog-empty-state'
                    }
                  >
                    No fields with different values
                  </td>
                </tr>
              ) : (
                displayFields.map((field, index) => {
                  const existingDisplay = formatFieldValue(
                    field.existingValue,
                    field.type
                  );
                  const newDisplay = formatFieldValue(
                    field.newValue,
                    field.type
                  );
                  const hasValue = existingDisplay || newDisplay;

                  if (!hasValue) return null;

                  return (
                    <tr
                      key={field.fieldName}
                      className={cn(
                        'border-b border-[var(--border-default)]',
                        index % 2 === 0
                          ? 'bg-[var(--surface-default)]'
                          : 'bg-[var(--surface-subtle)]'
                      )}
                      data-testid={
                        dataTestId
                          ? `${dataTestId}-field-row-${field.fieldName}`
                          : `merge-contact-dialog-field-row-${field.fieldName}`
                      }
                    >
                      <td
                        className="py-3 px-4 text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]"
                        data-testid={
                          dataTestId
                            ? `${dataTestId}-field-label-${field.fieldName}`
                            : `merge-contact-dialog-field-label-${field.fieldName}`
                        }
                      >
                        {field.label}
                      </td>
                      <td
                        className="py-3 px-4"
                        data-testid={
                          dataTestId
                            ? `${dataTestId}-field-existing-${field.fieldName}`
                            : `merge-contact-dialog-field-existing-${field.fieldName}`
                        }
                      >
                        <label className="flex items-center gap-3 cursor-pointer">
                          <RadioGroup
                            value={fieldSelections[field.fieldName]}
                            onValueChange={(value) =>
                              handleFieldSelection(
                                field.fieldName,
                                value as 'existing' | 'new'
                              )
                            }
                          >
                            <RadioGroupItem
                              value="existing"
                              disabled={!existingDisplay}
                              className={cn(!existingDisplay && 'opacity-30')}
                              data-testid={
                                dataTestId
                                  ? `${dataTestId}-field-existing-radio-${field.fieldName}`
                                  : `merge-contact-dialog-field-existing-radio-${field.fieldName}`
                              }
                            />
                          </RadioGroup>
                          <span
                            className={cn(
                              'text-sm',
                              !existingDisplay
                                ? 'text-[var(--color-gray-400)] italic'
                                : 'text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]',
                              fieldSelections[field.fieldName] === 'existing' &&
                                existingDisplay &&
                                'font-medium'
                            )}
                            data-testid={
                              dataTestId
                                ? `${dataTestId}-field-existing-value-${field.fieldName}`
                                : `merge-contact-dialog-field-existing-value-${field.fieldName}`
                            }
                          >
                            {existingDisplay || 'Not provided'}
                          </span>
                        </label>
                      </td>
                      <td
                        className="py-3 px-4"
                        data-testid={
                          dataTestId
                            ? `${dataTestId}-field-new-${field.fieldName}`
                            : `merge-contact-dialog-field-new-${field.fieldName}`
                        }
                      >
                        <label className="flex items-center gap-3 cursor-pointer">
                          <RadioGroup
                            value={fieldSelections[field.fieldName]}
                            onValueChange={(value) =>
                              handleFieldSelection(
                                field.fieldName,
                                value as 'existing' | 'new'
                              )
                            }
                          >
                            <RadioGroupItem
                              value="new"
                              disabled={!newDisplay}
                              className={cn(!newDisplay && 'opacity-30')}
                              data-testid={
                                dataTestId
                                  ? `${dataTestId}-field-new-radio-${field.fieldName}`
                                  : `merge-contact-dialog-field-new-radio-${field.fieldName}`
                              }
                            />
                          </RadioGroup>
                          <span
                            className={cn(
                              'text-sm',
                              !newDisplay
                                ? 'text-[var(--color-gray-400)] italic'
                                : 'text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]',
                              fieldSelections[field.fieldName] === 'new' &&
                                newDisplay &&
                                'font-medium'
                            )}
                            data-testid={
                              dataTestId
                                ? `${dataTestId}-field-new-value-${field.fieldName}`
                                : `merge-contact-dialog-field-new-value-${field.fieldName}`
                            }
                          >
                            {newDisplay || 'Not provided'}
                          </span>
                        </label>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div
          className="flex items-center justify-between pt-4 border-t border-[var(--border-default)]"
          data-testid={
            dataTestId ? `${dataTestId}-footer` : 'merge-contact-dialog-footer'
          }
        >
          <div
            className="text-xs text-[var(--color-gray-500)] italic"
            data-testid={
              dataTestId
                ? `${dataTestId}-warning`
                : 'merge-contact-dialog-warning'
            }
          >
            * This action can't be reverted.
          </div>
          <div
            className="flex gap-2"
            data-testid={
              dataTestId
                ? `${dataTestId}-actions`
                : 'merge-contact-dialog-actions'
            }
          >
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isExecuting}
              data-testid={
                dataTestId
                  ? `${dataTestId}-back-button`
                  : 'merge-contact-dialog-back-button'
              }
            >
              BACK
            </Button>
            <Button
              onClick={handleMerge}
              disabled={isExecuting}
              className="min-w-[100px]"
              data-testid={
                dataTestId
                  ? `${dataTestId}-merge-button`
                  : 'merge-contact-dialog-merge-button'
              }
            >
              {isExecuting ? (
                <>
                  <div
                    className="animate-spin rounded-full h-4 w-4 border-2 border-current border-t-transparent mr-2"
                    data-testid={
                      dataTestId
                        ? `${dataTestId}-spinner`
                        : 'merge-contact-dialog-spinner'
                    }
                  />
                  Merging...
                </>
              ) : (
                'MERGE'
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
