// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { AlertCircle } from 'lucide-react';

interface UploadErrorProps {
  error: string;
}

export const UploadError: React.FC<UploadErrorProps> = ({ error }) => {
  return (
    <div
      data-testid="csv-upload-zone-error"
      className="flex items-start space-x-2 p-4 bg-error-50 dark:bg-error-950 border border-error-300 dark:border-error-700 rounded-lg"
    >
      <AlertCircle className="w-5 h-5 text-error-500 flex-shrink-0 mt-0.5" />
      <div className="flex-1">
        <p className="text-sm font-medium text-error-950 dark:text-error-100">
          Upload Error
        </p>
        <p className="text-sm text-error-700 dark:text-error-300 mt-1">
          {error}
        </p>
      </div>
    </div>
  );
};
