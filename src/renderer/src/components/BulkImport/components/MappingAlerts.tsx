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
          className="flex items-start space-x-2 p-4 bg-yellow-500/10 border border-yellow-500/30 rounded-lg"
        >
          <AlertCircle className="w-5 h-5 text-yellow-600 dark:text-yellow-500 flex-shrink-0 mt-0.5" />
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
          className="flex items-start space-x-2 p-4 bg-red-500/10 border border-red-500/30 rounded-lg"
        >
          <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-medium text-foreground">
              Mapping Issues
            </p>
            <ul className="text-sm text-muted-foreground mt-1 list-disc list-inside">
              {validationWarnings.map((warning, i) => (
                <li key={i}>{warning}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
};
