// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { AlertCircle } from 'lucide-react';

interface MappingAlertsProps {
  autoDetectError: string | null;
  validationWarnings: string[];
  isValid: boolean;
}

export const MappingAlerts: React.FC<MappingAlertsProps> = ({
  autoDetectError,
  validationWarnings,
  isValid,
}) => {
  return (
    <>
      {autoDetectError && (
        <div
          data-testid="column-mapping-interface-error"
          className="flex items-start space-x-2 p-4 bg-warning-600/10 border border-warning-600/30 rounded-lg"
        >
          <AlertCircle className="w-5 h-5 text-warning-600 dark:text-warning-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">
              Auto-detection Warning
            </p>
            <p className="text-sm text-muted-foreground mt-1">
              {autoDetectError}
            </p>
          </div>
        </div>
      )}

      {!isValid && validationWarnings.length > 0 && (
        <div
          data-testid="column-mapping-interface-warnings"
          className="flex items-start space-x-2 p-4 bg-error-500/10 border border-error-500/30 rounded-lg"
        >
          <AlertCircle className="w-5 h-5 text-error-600 dark:text-error-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">
              Mapping Issues
            </p>
            <ul className="text-sm text-muted-foreground mt-1 list-disc list-inside">
              {validationWarnings.map((warning) => (
                // Warning strings are unique in practice — each
                // describes a distinct mapping issue. Avoids the
                // project-wide ban on index-based React keys
                // (CLAUDE.md).
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
};
