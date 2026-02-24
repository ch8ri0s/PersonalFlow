// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FileText } from 'lucide-react';

interface HistoryHeaderProps {
  onClose: () => void;
}

export const HistoryHeader: React.FC<HistoryHeaderProps> = ({ onClose }) => {
  return (
    <div className="bg-white dark:bg-gray-800 border-b border">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground flex items-center">
              <FileText className="w-6 h-6 mr-3" />
              Import History
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              View past CSV imports and their results
            </p>
          </div>
          <button
            data-testid="import-history-close"
            onClick={onClose}
            className="px-4 py-2 border border rounded-lg text-sm font-medium text-foreground bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
