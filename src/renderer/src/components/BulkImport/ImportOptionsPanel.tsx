/**
 * Import Options Panel Component
 *
 * Allows users to configure import settings before execution:
 * - Duplicate handling strategy
 * - Company creation
 * - Tag assignment
 * - Batch size
 *
 * Feature: 001-csv-bulk-import (Enhancement)
 */

import React, { useState } from 'react';
import { Settings, Info, Users, Building2, Tag, Layers } from 'lucide-react';

export interface ImportOptions {
  duplicate_handling: 'skip' | 'update' | 'create_anyway';
  create_companies: boolean;
  auto_tag: boolean;
  tag_name?: string;
  batch_size: number;
  user_id?: string;
}

interface ImportOptionsPanelProps {
  onOptionsConfigured: (options: ImportOptions) => void;
  onBack: () => void;
  validRowCount: number;
  duplicateCount: number;
}

export const ImportOptionsPanel: React.FC<ImportOptionsPanelProps> = ({
  onOptionsConfigured,
  onBack,
  validRowCount,
  duplicateCount,
}) => {
  const [options, setOptions] = useState<ImportOptions>({
    duplicate_handling: 'skip',
    create_companies: true,
    auto_tag: true,
    tag_name: `Import ${new Date().toLocaleDateString()}`,
    batch_size: 100,
  });

  const handleSubmit = () => {
    onOptionsConfigured(options);
  };

  const getDuplicateHandlingDescription = (strategy: string): string => {
    switch (strategy) {
      case 'skip':
        return 'Existing contacts will not be modified. Only new contacts will be created.';
      case 'update':
        return 'Existing contacts will be updated with new data from CSV. Missing fields will be preserved.';
      case 'create_anyway':
        return 'All contacts will be created, even if duplicates exist. This may create duplicate entries.';
      default:
        return '';
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 flex items-center">
          <Settings className="w-5 h-5 mr-2" />
          Import Options
        </h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Configure how your contacts should be imported
        </p>
      </div>

      {/* Import Summary */}
      <div className="bg-blue-50 dark:bg-blue-950 rounded-lg p-4">
        <h4 className="text-sm font-medium text-blue-900 dark:text-blue-100 mb-2 flex items-center">
          <Info className="w-4 h-4 mr-2" />
          Import Summary
        </h4>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <span className="text-blue-700 dark:text-blue-300">Valid Rows:</span>
            <span className="ml-2 font-medium text-blue-900 dark:text-blue-100">
              {validRowCount}
            </span>
          </div>
          <div>
            <span className="text-blue-700 dark:text-blue-300">Potential Duplicates:</span>
            <span className="ml-2 font-medium text-blue-900 dark:text-blue-100">
              {duplicateCount}
            </span>
          </div>
        </div>
      </div>

      {/* Duplicate Handling */}
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-5">
        <div className="flex items-start justify-between mb-3">
          <div>
            <h4 className="text-sm font-medium text-gray-900 dark:text-gray-100 flex items-center">
              <Users className="w-4 h-4 mr-2" />
              Duplicate Handling
            </h4>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              Choose how to handle contacts that already exist
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <label className="flex items-start p-3 border-2 rounded-lg cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-750 transition-colors">
            <input
              type="radio"
              name="duplicate_handling"
              value="skip"
              checked={options.duplicate_handling === 'skip'}
              onChange={(e) =>
                setOptions({ ...options, duplicate_handling: e.target.value as any })
              }
              className="mt-1 mr-3"
            />
            <div className="flex-1">
              <div className="font-medium text-sm text-gray-900 dark:text-gray-100">
                Skip Duplicates (Recommended)
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {getDuplicateHandlingDescription('skip')}
              </div>
            </div>
          </label>

          <label className="flex items-start p-3 border-2 rounded-lg cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-750 transition-colors">
            <input
              type="radio"
              name="duplicate_handling"
              value="update"
              checked={options.duplicate_handling === 'update'}
              onChange={(e) =>
                setOptions({ ...options, duplicate_handling: e.target.value as any })
              }
              className="mt-1 mr-3"
            />
            <div className="flex-1">
              <div className="font-medium text-sm text-gray-900 dark:text-gray-100">
                Update Existing Contacts
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {getDuplicateHandlingDescription('update')}
              </div>
            </div>
          </label>

          <label className="flex items-start p-3 border-2 rounded-lg cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-750 transition-colors">
            <input
              type="radio"
              name="duplicate_handling"
              value="create_anyway"
              checked={options.duplicate_handling === 'create_anyway'}
              onChange={(e) =>
                setOptions({ ...options, duplicate_handling: e.target.value as any })
              }
              className="mt-1 mr-3"
            />
            <div className="flex-1">
              <div className="font-medium text-sm text-gray-900 dark:text-gray-100">
                Create Anyway (Not Recommended)
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                {getDuplicateHandlingDescription('create_anyway')}
              </div>
            </div>
          </label>
        </div>
      </div>

      {/* Additional Options */}
      <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-5">
        <h4 className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-4">
          Additional Options
        </h4>

        <div className="space-y-4">
          {/* Create Companies */}
          <label className="flex items-start cursor-pointer">
            <input
              type="checkbox"
              checked={options.create_companies}
              onChange={(e) =>
                setOptions({ ...options, create_companies: e.target.checked })
              }
              className="mt-1 mr-3"
            />
            <div className="flex-1">
              <div className="flex items-center">
                <Building2 className="w-4 h-4 mr-2 text-gray-500" />
                <span className="font-medium text-sm text-gray-900 dark:text-gray-100">
                  Create Company Entities
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                Automatically create or link company entities when company field is present
              </p>
            </div>
          </label>

          {/* Auto Tag */}
          <label className="flex items-start cursor-pointer">
            <input
              type="checkbox"
              checked={options.auto_tag}
              onChange={(e) => setOptions({ ...options, auto_tag: e.target.checked })}
              className="mt-1 mr-3"
            />
            <div className="flex-1">
              <div className="flex items-center">
                <Tag className="w-4 h-4 mr-2 text-gray-500" />
                <span className="font-medium text-sm text-gray-900 dark:text-gray-100">
                  Auto-Tag Imported Contacts
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                Tag all imported contacts for easy identification and filtering
              </p>
              {options.auto_tag && (
                <input
                  type="text"
                  value={options.tag_name}
                  onChange={(e) => setOptions({ ...options, tag_name: e.target.value })}
                  placeholder="Tag name"
                  className="mt-2 w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500"
                />
              )}
            </div>
          </label>

          {/* Batch Size */}
          <div>
            <div className="flex items-center mb-2">
              <Layers className="w-4 h-4 mr-2 text-gray-500" />
              <label className="font-medium text-sm text-gray-900 dark:text-gray-100">
                Batch Size
              </label>
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">
              Number of contacts to process at once. Larger batches are faster but use more
              memory.
            </p>
            <select
              value={options.batch_size}
              onChange={(e) =>
                setOptions({ ...options, batch_size: parseInt(e.target.value) })
              }
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-blue-500"
            >
              <option value={50}>50 (Slower, less memory)</option>
              <option value={100}>100 (Recommended)</option>
              <option value={200}>200 (Faster, more memory)</option>
              <option value={500}>500 (Fastest, high memory)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Warning for create_anyway */}
      {options.duplicate_handling === 'create_anyway' && (
        <div className="flex items-start space-x-2 p-4 bg-yellow-50 dark:bg-yellow-950 border border-yellow-200 dark:border-yellow-800 rounded-lg">
          <Info className="w-5 h-5 text-yellow-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-yellow-900 dark:text-yellow-100">
              Warning: Duplicate Entries
            </p>
            <p className="text-sm text-yellow-700 dark:text-yellow-300 mt-1">
              Creating duplicates may clutter your CRM. Consider using "Skip Duplicates" or
              "Update Existing" instead.
            </p>
          </div>
        </div>
      )}

      {/* Navigation */}
      <div className="flex justify-between pt-4 border-t border-gray-200 dark:border-gray-700">
        <button
          onClick={onBack}
          className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700"
        >
          Back
        </button>
        <button
          onClick={handleSubmit}
          className="px-6 py-2 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700"
        >
          Start Import
        </button>
      </div>
    </div>
  );
};
