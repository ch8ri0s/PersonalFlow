// SPDX-License-Identifier: EUPL-1.2
/**
 * Conflict Resolution Dialog
 * Displays field-by-field comparison for sync conflicts (Story 9.3, AC4, AC7)
 */

import React, { useState } from 'react';
import { useTranslation } from '../../../hooks';
import { useModalPresence } from '../../../hooks/ui/useModalPresence';

interface FieldConflict {
  fieldName: string;
  localValue: string;
  appleValue: string;
  localModifiedAt: string;
  appleModifiedAt: string;
}

type ResolutionStrategy = 'prefer_local' | 'prefer_apple' | 'manual';

interface FieldResolution {
  fieldName: string;
  strategy: ResolutionStrategy;
  manualValue?: string;
}

interface ConflictResolutionDialogProps {
  syncStateId: string;
  contactName: string;
  conflicts: FieldConflict[];
  onResolve: (resolutions: FieldResolution[]) => void;
  onCancel: () => void;
}

export const ConflictResolutionDialog: React.FC<
  ConflictResolutionDialogProps
> = ({
  syncStateId: _syncStateId,
  contactName,
  conflicts,
  onResolve,
  onCancel,
}) => {
  const { t } = useTranslation();
  // Shown whenever mounted, so it counts as an open modal while mounted
  useModalPresence(true);
  const [resolutions, setResolutions] = useState<
    Record<string, FieldResolution>
  >(() => {
    const initial: Record<string, FieldResolution> = {};
    for (const conflict of conflicts) {
      initial[conflict.fieldName] = {
        fieldName: conflict.fieldName,
        strategy: 'prefer_local',
      };
    }
    return initial;
  });
  const [showConfirmation, setShowConfirmation] = useState(false);

  const handleStrategyChange = (
    fieldName: string,
    strategy: ResolutionStrategy
  ) => {
    setResolutions((prev) => ({
      ...prev,
      [fieldName]: { ...prev[fieldName], strategy, manualValue: undefined },
    }));
  };

  const handleManualValueChange = (fieldName: string, value: string) => {
    setResolutions((prev) => ({
      ...prev,
      [fieldName]: { ...prev[fieldName], manualValue: value },
    }));
  };

  const applyDefaultPolicy = (strategy: ResolutionStrategy) => {
    const updated: Record<string, FieldResolution> = {};
    for (const conflict of conflicts) {
      updated[conflict.fieldName] = {
        fieldName: conflict.fieldName,
        strategy,
      };
    }
    setResolutions(updated);
  };

  const handleApply = () => {
    if (!showConfirmation) {
      setShowConfirmation(true);
      return;
    }
    onResolve(Object.values(resolutions));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"
      role="dialog"
      aria-labelledby="conflict-dialog-title"
      aria-describedby="conflict-dialog-description"
    >
      <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full mx-4 max-h-[80vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-6 border-b border-gray-200">
          <h2
            id="conflict-dialog-title"
            className="text-lg font-semibold text-gray-900"
          >
            {t('settings.integrations.macContacts.conflict.title')}
          </h2>
          <p id="conflict-dialog-description" className="sr-only">
            {t('settings.integrations.macContacts.conflict.description')}
          </p>
          <p className="mt-1 text-sm text-gray-600">
            {t('settings.integrations.macContacts.conflict.subtitle', {
              name: contactName,
              count: conflicts.length,
            })}
          </p>
        </div>

        {/* Apply to All */}
        <div className="px-6 py-3 bg-gray-50 border-b border-gray-200 flex gap-2">
          <button
            onClick={() => applyDefaultPolicy('prefer_local')}
            className="px-3 py-1 text-xs bg-info-100 text-info-700 rounded hover:bg-info-200 transition-colors"
          >
            {t('settings.integrations.macContacts.conflict.applyAllLocal')}
          </button>
          <button
            onClick={() => applyDefaultPolicy('prefer_apple')}
            className="px-3 py-1 text-xs bg-gray-100 text-gray-700 rounded hover:bg-gray-200 transition-colors"
          >
            {t('settings.integrations.macContacts.conflict.applyAllApple')}
          </button>
        </div>

        {/* Field Comparison Table */}
        <div className="flex-1 overflow-y-auto p-6">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="text-left py-2 pr-4 font-medium text-gray-700">
                  {t('settings.integrations.macContacts.conflict.field')}
                </th>
                <th className="text-left py-2 pr-4 font-medium text-info-700">
                  {t('settings.integrations.macContacts.conflict.personalflow')}
                </th>
                <th className="text-left py-2 pr-4 font-medium text-gray-700">
                  {t(
                    'settings.integrations.macContacts.conflict.appleContacts'
                  )}
                </th>
                <th className="text-left py-2 font-medium text-gray-700">
                  {t('settings.integrations.macContacts.conflict.resolution')}
                </th>
              </tr>
            </thead>
            <tbody>
              {conflicts.map((conflict) => {
                const resolution = resolutions[conflict.fieldName];
                return (
                  <tr
                    key={conflict.fieldName}
                    className="border-b border-gray-100"
                  >
                    <td className="py-3 pr-4 font-medium text-gray-900">
                      {t(
                        `settings.integrations.macContacts.conflict.fields.${conflict.fieldName}`,
                        { defaultValue: conflict.fieldName }
                      )}
                    </td>
                    <td className="py-3 pr-4 text-gray-700">
                      <div>{conflict.localValue || '—'}</div>
                      <div className="text-xs text-gray-400">
                        {new Date(
                          conflict.localModifiedAt
                        ).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-gray-700">
                      <div>{conflict.appleValue || '—'}</div>
                      <div className="text-xs text-gray-400">
                        {new Date(
                          conflict.appleModifiedAt
                        ).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="py-3">
                      <div className="space-y-1">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="radio"
                            name={`resolution-${conflict.fieldName}`}
                            checked={resolution?.strategy === 'prefer_local'}
                            onChange={() =>
                              handleStrategyChange(
                                conflict.fieldName,
                                'prefer_local'
                              )
                            }
                            className="text-info-600"
                          />
                          <span className="text-xs">
                            {t(
                              'settings.integrations.macContacts.conflict.keepLocal'
                            )}
                          </span>
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="radio"
                            name={`resolution-${conflict.fieldName}`}
                            checked={resolution?.strategy === 'prefer_apple'}
                            onChange={() =>
                              handleStrategyChange(
                                conflict.fieldName,
                                'prefer_apple'
                              )
                            }
                            className="text-info-600"
                          />
                          <span className="text-xs">
                            {t(
                              'settings.integrations.macContacts.conflict.keepApple'
                            )}
                          </span>
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="radio"
                            name={`resolution-${conflict.fieldName}`}
                            checked={resolution?.strategy === 'manual'}
                            onChange={() =>
                              handleStrategyChange(conflict.fieldName, 'manual')
                            }
                            className="text-info-600"
                          />
                          <span className="text-xs">
                            {t(
                              'settings.integrations.macContacts.conflict.edit'
                            )}
                          </span>
                        </label>
                        {resolution?.strategy === 'manual' && (
                          <input
                            type="text"
                            value={resolution.manualValue || ''}
                            onChange={(e) =>
                              handleManualValueChange(
                                conflict.fieldName,
                                e.target.value
                              )
                            }
                            placeholder={t(
                              'settings.integrations.macContacts.conflict.editPlaceholder'
                            )}
                            className="mt-1 w-full px-2 py-1 text-xs border border-gray-300 rounded"
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Confirmation Summary */}
        {showConfirmation && (
          <div className="px-6 py-3 bg-info-50 border-t border-info-200">
            <p className="text-sm text-info-700">
              {t('settings.integrations.macContacts.conflict.confirmSummary', {
                count: conflicts.length,
              })}
            </p>
          </div>
        )}

        {/* Footer */}
        <div className="p-6 border-t border-gray-200 flex justify-end gap-3">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleApply}
            className="px-4 py-2 text-sm text-white bg-info-600 rounded-lg hover:bg-info-700 transition-colors"
          >
            {showConfirmation
              ? t('settings.integrations.macContacts.conflict.confirmApply')
              : t('settings.integrations.macContacts.conflict.apply')}
          </button>
        </div>
      </div>
    </div>
  );
};
