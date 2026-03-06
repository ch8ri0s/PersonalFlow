// SPDX-License-Identifier: EUPL-1.2
import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { FieldSelections } from '../../../../contracts/dedup/merge-operations.contract';
import type { Entity } from '../../../../types/kg/entity.types';
import {
  FaCheck,
  FaTimes,
  FaExclamationTriangle,
  FaInfoCircle,
} from 'react-icons/fa';

interface MergePreviewPanelProps {
  primaryEntity: Entity;
  duplicateEntity: Entity;
  fieldSelections: FieldSelections;
  isLoading?: boolean;
  validationErrors?: string[];
  validationWarnings?: string[];
  onConfirm: () => void;
  onCancel: () => void;
}

interface MergedFieldPreview {
  fieldName: string;
  label: string;
  value: any;
  sourceEntityId: string;
  sourceLabel: string;
}

export const MergePreviewPanel: React.FC<MergePreviewPanelProps> = ({
  primaryEntity,
  duplicateEntity,
  fieldSelections,
  isLoading = false,
  validationErrors = [],
  validationWarnings = [],
  onConfirm,
  onCancel,
}) => {
  const { t } = useTranslation();
  // Build the merged entity preview
  const mergedFields = useMemo<MergedFieldPreview[]>(() => {
    const primaryData = primaryEntity.properties || {};
    const duplicateData = duplicateEntity.properties || {};
    const allFields = new Set([
      ...Object.keys(primaryData),
      ...Object.keys(duplicateData),
    ]);

    const fields: MergedFieldPreview[] = [];

    allFields.forEach((fieldName) => {
      const sourceEntityId = fieldSelections[fieldName];
      let value: any;
      let sourceLabel: string;

      // Default to primary entity if not in selections
      const useDuplicate = sourceEntityId === duplicateEntity.id;
      value = useDuplicate ? duplicateData[fieldName] : primaryData[fieldName];
      sourceLabel = useDuplicate ? 'Entity B' : 'Entity A (Primary)';

      fields.push({
        fieldName,
        label: fieldNameToLabel(fieldName),
        value,
        sourceEntityId: sourceEntityId || primaryEntity.id,
        sourceLabel,
      });
    });

    // Sort fields by importance
    const fieldOrder = [
      'first_name',
      'last_name',
      'email',
      'phone',
      'company',
      'job_title',
      'linkedin_url',
      'bio',
      'location',
      'website',
    ];

    return fields.sort((a, b) => {
      const aIndex = fieldOrder.indexOf(a.fieldName);
      const bIndex = fieldOrder.indexOf(b.fieldName);
      if (aIndex === -1 && bIndex === -1)
        return a.fieldName.localeCompare(b.fieldName);
      if (aIndex === -1) return 1;
      if (bIndex === -1) return -1;
      return aIndex - bIndex;
    });
  }, [primaryEntity, duplicateEntity, fieldSelections]);

  // Count fields from each entity
  const fieldSourceCounts = useMemo(() => {
    const counts = { primary: 0, duplicate: 0 };
    mergedFields.forEach((field) => {
      if (field.sourceEntityId === primaryEntity.id) {
        counts.primary++;
      } else {
        counts.duplicate++;
      }
    });
    return counts;
  }, [mergedFields, primaryEntity.id]);

  const hasErrors = validationErrors.length > 0;

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
      data-testid="merge-preview-overlay"
    >
      <div
        className="bg-background rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col"
        data-testid="merge-preview-panel"
      >
        {/* Header */}
        <div className="p-6 border-b">
          <h2
            className="text-xl font-semibold"
            data-testid="merge-preview-title"
          >
            {t('duplicates.preview.title')}
          </h2>
          <p className="text-sm text-muted-foreground mt-1">
            {t('duplicates.preview.description')}
          </p>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Validation Errors */}
          {hasErrors && (
            <div
              className="rounded-lg border border-red-300 bg-red-50 dark:border-red-700 dark:bg-red-950/30 p-4"
              data-testid="merge-preview-errors"
            >
              <div className="flex items-start gap-3">
                <FaTimes className="h-5 w-5 text-red-600 dark:text-red-400 mt-0.5 flex-shrink-0" />
                <div>
                  <h3 className="font-medium text-red-900 dark:text-red-200">
                    {t('duplicates.preview.cannotMerge')}
                  </h3>
                  <ul className="mt-2 text-sm text-red-800 dark:text-red-300 list-disc list-inside space-y-1">
                    {validationErrors.map((error) => (
                      <li key={error}>{error}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* Validation Warnings */}
          {validationWarnings.length > 0 && (
            <div
              className="rounded-lg border border-yellow-300 bg-yellow-50 dark:border-yellow-700 dark:bg-yellow-950/30 p-4"
              data-testid="merge-preview-warnings"
            >
              <div className="flex items-start gap-3">
                <FaExclamationTriangle className="h-5 w-5 text-yellow-600 dark:text-yellow-400 mt-0.5 flex-shrink-0" />
                <div>
                  <h3 className="font-medium text-yellow-900 dark:text-yellow-200">
                    {t('duplicates.preview.warnings')}
                  </h3>
                  <ul className="mt-2 text-sm text-yellow-800 dark:text-yellow-300 list-disc list-inside space-y-1">
                    {validationWarnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* Summary */}
          <div
            className="rounded-lg border bg-muted/30 p-4"
            data-testid="merge-preview-summary"
          >
            <div className="flex items-start gap-3">
              <FaInfoCircle className="h-5 w-5 text-primary mt-0.5 flex-shrink-0" />
              <div className="text-sm">
                <p>
                  <strong>
                    {t('duplicates.preview.mergedContactIncludes')}
                  </strong>
                </p>
                <ul className="mt-1 text-muted-foreground">
                  <li>
                    {t('duplicates.preview.fieldsFromPrimary', {
                      count: fieldSourceCounts.primary,
                    })}
                  </li>
                  <li>
                    {t('duplicates.preview.fieldsFromSecondary', {
                      count: fieldSourceCounts.duplicate,
                    })}
                  </li>
                </ul>
                <p className="mt-2 text-muted-foreground">
                  {t('duplicates.preview.snapshotNote')}
                </p>
              </div>
            </div>
          </div>

          {/* Merged Fields Preview */}
          <div data-testid="merge-preview-fields">
            <h3 className="font-medium mb-3">
              {t('duplicates.preview.mergedPreview')}
            </h3>
            <div className="rounded-lg border divide-y">
              {mergedFields.map((field) => (
                <div
                  key={field.fieldName}
                  className="flex items-center justify-between p-3"
                  data-testid={`merge-preview-field-${field.fieldName}`}
                >
                  <div className="flex-1">
                    <span className="text-sm font-medium">{field.label}</span>
                    <div className="text-sm mt-0.5">
                      {(() => {
                        const formatted = formatFieldValue(field.value);
                        return formatted === null ? (
                          <span className="italic text-muted-foreground">
                            {t('duplicates.preview.empty')}
                          </span>
                        ) : (
                          formatted
                        );
                      })()}
                    </div>
                  </div>
                  <div className="flex-shrink-0 ml-4">
                    <span
                      className={`text-xs px-2 py-1 rounded font-medium ${
                        field.sourceEntityId === primaryEntity.id
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                      }`}
                    >
                      {field.sourceLabel}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-6 border-t flex items-center justify-end gap-3">
          <button
            onClick={onCancel}
            className="inline-flex items-center gap-2 rounded-md border bg-background px-4 py-2 text-sm font-medium hover:bg-muted"
            data-testid="merge-preview-cancel-button"
            disabled={isLoading}
          >
            <FaTimes className="h-4 w-4" />
            {t('duplicates.preview.cancel')}
          </button>
          <button
            onClick={onConfirm}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-6 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
            data-testid="merge-preview-confirm-button"
            disabled={isLoading || hasErrors}
          >
            {isLoading ? (
              <>
                <span className="animate-spin h-4 w-4 border-2 border-current border-t-transparent rounded-full" />
                {t('duplicates.actions.merging')}
              </>
            ) : (
              <>
                <FaCheck className="h-4 w-4" />
                {t('duplicates.preview.confirmMerge')}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Format a field value for human-readable display in merge preview
 */
function formatFieldValue(value: any): string | null {
  if (value === null || value === undefined || value === '') return null;

  if (Array.isArray(value)) {
    if (value.length === 0) return null;

    // Array of objects (emails, phones)
    if (typeof value[0] === 'object' && value[0] !== null) {
      return value
        .map((item: Record<string, unknown>) => {
          // Email objects
          if ('address' in item) {
            const tags: string[] = [];
            if (item.type) tags.push(String(item.type));
            if (item.is_primary) tags.push('primary');
            const addr = String(item.address);
            return tags.length > 0 ? `${addr} (${tags.join(', ')})` : addr;
          }
          // Phone objects
          if ('number' in item) {
            const tags: string[] = [];
            if (item.type) tags.push(String(item.type));
            if (item.is_primary) tags.push('primary');
            const num = String(item.number);
            return tags.length > 0 ? `${num} (${tags.join(', ')})` : num;
          }
          // Generic with value
          if ('value' in item) return String(item.value);
          return JSON.stringify(item);
        })
        .join(', ');
    }

    // Array of primitives
    return value.map(String).join(', ');
  }

  if (typeof value === 'object') {
    return JSON.stringify(value);
  }

  return String(value);
}

// Helper function to convert field names to labels
function fieldNameToLabel(fieldName: string): string {
  const labels: Record<string, string> = {
    first_name: 'First Name',
    last_name: 'Last Name',
    email: 'Email',
    phone: 'Phone',
    company: 'Company',
    job_title: 'Job Title',
    linkedin_url: 'LinkedIn',
    bio: 'Bio',
    location: 'Location',
    website: 'Website',
  };

  return (
    labels[fieldName] ||
    fieldName
      .split('_')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ')
  );
}
