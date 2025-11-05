/**
 * Column Mapping Interface Component
 *
 * Allows users to map CSV columns to PersonalFlow fields
 * Features:
 * - Auto-detection with confidence scores
 * - Manual override via dropdowns
 * - Preview of sample data
 * - Validation before proceeding
 *
 * Feature: 001-csv-bulk-import (T049-T055)
 */

import React, { useState, useEffect } from 'react';
import { Check, AlertCircle, Edit2, RefreshCw } from 'lucide-react';

interface ColumnMapping {
  csv_column_name: string;
  mapped_to_field: string | null;
  confidence: number;
  sample_values: string[];
}

interface ColumnMappingInterfaceProps {
  csvColumns: string[];
  previewRows: Array<Record<string, string>>;
  onMappingsConfigured: (mappings: ColumnMapping[]) => void;
  onBack: () => void;
}

type PersonalFlowField =
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'phone'
  | 'company'
  | 'jobTitle'
  | 'notes'
  | 'tags';

const PERSONALFLOW_FIELDS: { value: PersonalFlowField; label: string; required: boolean }[] = [
  { value: 'firstName', label: 'First Name', required: true },
  { value: 'lastName', label: 'Last Name', required: false },
  { value: 'email', label: 'Email', required: false },
  { value: 'phone', label: 'Phone', required: false },
  { value: 'company', label: 'Company', required: false },
  { value: 'jobTitle', label: 'Job Title', required: false },
  { value: 'notes', label: 'Notes', required: false },
  { value: 'tags', label: 'Tags', required: false },
];

export const ColumnMappingInterface: React.FC<ColumnMappingInterfaceProps> = ({
  csvColumns,
  previewRows,
  onMappingsConfigured,
  onBack,
}) => {
  const [mappings, setMappings] = useState<ColumnMapping[]>([]);
  const [isAutoDetecting, setIsAutoDetecting] = useState(false);
  const [autoDetectError, setAutoDetectError] = useState<string | null>(null);
  const [editingColumn, setEditingColumn] = useState<string | null>(null);

  // Auto-detect mappings on mount
  useEffect(() => {
    autoDetectMappings();
  }, [csvColumns]);

  const autoDetectMappings = async () => {
    setIsAutoDetecting(true);
    setAutoDetectError(null);

    try {
      const result = await window.electron.invoke('bulk-import:auto-detect-mappings', {
        csv_columns: csvColumns,
      });

      if (!result.success) {
        throw new Error(result.error || 'Failed to auto-detect mappings');
      }

      // Convert backend mappings (snake_case) to component state
      const detectedMappings: ColumnMapping[] = result.data.mappings.map((m: any) => ({
        csv_column_name: m.csv_column_name,
        mapped_to_field: m.mapped_to_field,
        confidence: m.confidence,
        sample_values: getSampleValues(m.csv_column_name),
      }));

      setMappings(detectedMappings);
    } catch (error) {
      console.error('Auto-detect error:', error);
      setAutoDetectError((error as Error).message);

      // Fallback: Create unmapped entries
      const fallbackMappings: ColumnMapping[] = csvColumns.map((col) => ({
        csv_column_name: col,
        mapped_to_field: null,
        confidence: 0,
        sample_values: getSampleValues(col),
      }));
      setMappings(fallbackMappings);
    } finally {
      setIsAutoDetecting(false);
    }
  };

  const getSampleValues = (csvColumn: string): string[] => {
    return previewRows
      .slice(0, 3)
      .map((row) => row[csvColumn] || '')
      .filter((val) => val.length > 0);
  };

  const handleMappingChange = (csvColumn: string, newField: string | null) => {
    setMappings((prev) =>
      prev.map((m) =>
        m.csv_column_name === csvColumn
          ? { ...m, mapped_to_field: newField, confidence: newField ? 100 : 0 }
          : m
      )
    );
    setEditingColumn(null);
  };

  const validateMappings = (): { valid: boolean; warnings: string[] } => {
    const warnings: string[] = [];

    // Check if at least one required field is mapped
    const hasFirstName = mappings.some(
      (m) => m.mapped_to_field === 'firstName' && m.csv_column_name
    );

    if (!hasFirstName) {
      warnings.push('First Name is required but not mapped');
    }

    // Check for duplicate mappings (same field mapped twice)
    const fieldCounts = new Map<string, number>();
    mappings.forEach((m) => {
      if (m.mapped_to_field) {
        fieldCounts.set(m.mapped_to_field, (fieldCounts.get(m.mapped_to_field) || 0) + 1);
      }
    });

    fieldCounts.forEach((count, field) => {
      if (count > 1) {
        warnings.push(`${field} is mapped to multiple CSV columns`);
      }
    });

    return { valid: warnings.length === 0, warnings };
  };

  const handleNext = () => {
    const validation = validateMappings();

    if (!validation.valid) {
      alert(`Please fix mapping issues:\n${validation.warnings.join('\n')}`);
      return;
    }

    onMappingsConfigured(mappings);
  };

  const getConfidenceBadge = (confidence: number) => {
    if (confidence >= 90) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">
          <Check className="w-3 h-3 mr-1" />
          High
        </span>
      );
    } else if (confidence >= 70) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200">
          Medium
        </span>
      );
    } else if (confidence > 0) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200">
          Low
        </span>
      );
    }
    return null;
  };

  const validation = validateMappings();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            Map CSV Columns to Fields
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Review auto-detected mappings or manually assign fields
          </p>
        </div>
        <button
          onClick={autoDetectMappings}
          disabled={isAutoDetecting}
          className="inline-flex items-center px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${isAutoDetecting ? 'animate-spin' : ''}`} />
          Re-detect
        </button>
      </div>

      {/* Auto-detect error */}
      {autoDetectError && (
        <div className="flex items-start space-x-2 p-4 bg-yellow-50 dark:bg-yellow-950 border border-yellow-200 dark:border-yellow-800 rounded-lg">
          <AlertCircle className="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-yellow-900 dark:text-yellow-100">
              Auto-detection Warning
            </p>
            <p className="text-sm text-yellow-700 dark:text-yellow-300 mt-1">
              {autoDetectError}
            </p>
          </div>
        </div>
      )}

      {/* Validation warnings */}
      {!validation.valid && validation.warnings.length > 0 && (
        <div className="flex items-start space-x-2 p-4 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg">
          <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-red-900 dark:text-red-100">
              Mapping Issues
            </p>
            <ul className="text-sm text-red-700 dark:text-red-300 mt-1 list-disc list-inside">
              {validation.warnings.map((warning, i) => (
                <li key={i}>{warning}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Mapping table */}
      <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
          <thead className="bg-gray-50 dark:bg-gray-800">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                CSV Column
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                Sample Data
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                Maps To
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                Confidence
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-700">
            {isAutoDetecting ? (
              <tr>
                <td colSpan={5} className="px-6 py-8 text-center">
                  <div className="flex items-center justify-center space-x-2">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-500" />
                    <span className="text-sm text-gray-500 dark:text-gray-400">
                      Auto-detecting column mappings...
                    </span>
                  </div>
                </td>
              </tr>
            ) : (
              mappings.map((mapping) => (
                <tr key={mapping.csv_column_name} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 dark:text-gray-100">
                    {mapping.csv_column_name}
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-500 dark:text-gray-400">
                    <div className="max-w-xs truncate">
                      {mapping.sample_values.length > 0
                        ? mapping.sample_values.join(', ')
                        : '-'}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm">
                    {editingColumn === mapping.csv_column_name ? (
                      <select
                        value={mapping.mapped_to_field || ''}
                        onChange={(e) =>
                          handleMappingChange(
                            mapping.csv_column_name,
                            e.target.value || null
                          )
                        }
                        className="block w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500"
                        autoFocus
                      >
                        <option value="">Don't import</option>
                        {PERSONALFLOW_FIELDS.map((field) => (
                          <option key={field.value} value={field.value}>
                            {field.label}
                            {field.required ? ' *' : ''}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-gray-900 dark:text-gray-100">
                        {mapping.mapped_to_field
                          ? PERSONALFLOW_FIELDS.find((f) => f.value === mapping.mapped_to_field)
                              ?.label || mapping.mapped_to_field
                          : "Don't import"}
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm">
                    {getConfidenceBadge(mapping.confidence)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm">
                    <button
                      onClick={() =>
                        setEditingColumn(
                          editingColumn === mapping.csv_column_name
                            ? null
                            : mapping.csv_column_name
                        )
                      }
                      className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mapping summary */}
      <div className="bg-blue-50 dark:bg-blue-950 rounded-lg p-4">
        <h4 className="text-sm font-medium text-blue-900 dark:text-blue-100 mb-2">
          Mapping Summary
        </h4>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <span className="text-blue-700 dark:text-blue-300">Total CSV columns:</span>
            <span className="ml-2 font-medium text-blue-900 dark:text-blue-100">
              {mappings.length}
            </span>
          </div>
          <div>
            <span className="text-blue-700 dark:text-blue-300">Mapped columns:</span>
            <span className="ml-2 font-medium text-blue-900 dark:text-blue-100">
              {mappings.filter((m) => m.mapped_to_field).length}
            </span>
          </div>
          <div>
            <span className="text-blue-700 dark:text-blue-300">High confidence:</span>
            <span className="ml-2 font-medium text-blue-900 dark:text-blue-100">
              {mappings.filter((m) => m.confidence >= 90).length}
            </span>
          </div>
          <div>
            <span className="text-blue-700 dark:text-blue-300">Unmapped:</span>
            <span className="ml-2 font-medium text-blue-900 dark:text-blue-100">
              {mappings.filter((m) => !m.mapped_to_field).length}
            </span>
          </div>
        </div>
      </div>

      {/* Navigation buttons */}
      <div className="flex justify-between pt-4 border-t border-gray-200 dark:border-gray-700">
        <button
          onClick={onBack}
          className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700"
        >
          Back
        </button>
        <button
          onClick={handleNext}
          disabled={!validation.valid}
          className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Next: Validate Data
        </button>
      </div>
    </div>
  );
};
