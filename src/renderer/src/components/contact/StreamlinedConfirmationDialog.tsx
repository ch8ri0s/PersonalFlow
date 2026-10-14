// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { Button } from '../ui';
import { useModalPresence } from '../../hooks/ui/useModalPresence';

export interface ConfirmationData {
  duplicates?: Array<{
    id: string;
    name: string;
    confidence: number;
  }>;
  companyCreated?: {
    id: string;
    name: string;
  };
  message?: string;
}

interface StreamlinedConfirmationDialogProps {
  open: boolean;
  confirmationData: ConfirmationData | null;
  confirmationTimer: number | null;
  isExecuting: boolean;
  onProceed: () => void;
  onCancel: () => void;
}

// Helper components to reduce complexity
const DuplicatesSection: React.FC<{
  duplicates: Array<{ id: string; name: string; confidence: number }>;
}> = ({ duplicates }) => (
  <div className="mb-4">
    <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
      Similar contacts were found:
    </p>
    <div className="space-y-2">
      {duplicates.map((duplicate) => (
        <div
          key={duplicate.id}
          className="flex justify-between items-center p-2 bg-gray-50 dark:bg-gray-700 rounded"
        >
          <span className="text-sm">{duplicate.name}</span>
          <span className="text-xs text-gray-500">
            {duplicate.confidence}% match
          </span>
        </div>
      ))}
    </div>
    <p className="text-xs text-gray-500 mt-2">
      Do you want to create the contact anyway?
    </p>
  </div>
);

const CompanyCreatedSection: React.FC<{
  company: { id: string; name: string };
}> = ({ company }) => (
  <div className="mb-4 p-3 bg-success-50 dark:bg-success-950/30 border border-success-200 dark:border-success-300 rounded">
    <p className="text-sm text-success-700 dark:text-success-300">
      ✓ Created new company: <strong>{company.name}</strong>
    </p>
  </div>
);

const TimerSection: React.FC<{ timer: number }> = ({ timer }) => (
  <div className="mb-4 p-3 bg-info-50 dark:bg-info-700/30 rounded flex items-center gap-2">
    <Clock className="h-4 w-4 text-info-600" />
    <span className="text-sm text-info-700 dark:text-info-400">
      Auto-proceeding in {timer} seconds...
    </span>
  </div>
);

export const StreamlinedConfirmationDialog: React.FC<
  StreamlinedConfirmationDialogProps
> = ({
  open,
  confirmationData,
  confirmationTimer,
  isExecuting,
  onProceed,
  onCancel,
}) => {
  // One condition for both rendering and modal presence (Story 86.2)
  const visible = open && confirmationData !== null;
  useModalPresence(visible);

  if (!visible) {
    return null;
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-md w-full mx-4">
        <div className="flex items-center gap-3 mb-4">
          <AlertTriangle className="h-6 w-6 text-warning-600" />
          <h3 className="text-lg font-semibold">
            {confirmationData.duplicates
              ? 'Potential Duplicates Found'
              : 'Confirm Action'}
          </h3>
        </div>

        {confirmationData.duplicates &&
          confirmationData.duplicates.length > 0 && (
            <DuplicatesSection duplicates={confirmationData.duplicates} />
          )}

        {confirmationData.companyCreated && (
          <CompanyCreatedSection company={confirmationData.companyCreated} />
        )}

        {confirmationData.message && (
          <div className="mb-4">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {confirmationData.message}
            </p>
          </div>
        )}

        {confirmationTimer !== null && confirmationTimer > 0 && (
          <TimerSection timer={confirmationTimer} />
        )}

        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={onCancel}
            className="flex-1"
            disabled={isExecuting}
          >
            Cancel
          </Button>
          <Button onClick={onProceed} disabled={isExecuting} className="flex-1">
            {isExecuting ? (
              <>
                <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full mr-2" />
                Creating...
              </>
            ) : (
              'Create Anyway'
            )}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default StreamlinedConfirmationDialog;
