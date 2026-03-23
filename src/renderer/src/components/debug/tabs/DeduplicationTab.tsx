// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { AlertTriangle, CheckCircle, XCircle } from 'lucide-react';

const getDeduplicationStatusIcon = (deduplicationStatus: any) => {
  if (!deduplicationStatus) {
    return <AlertTriangle className="h-4 w-4 text-gray-400" />;
  }
  if (deduplicationStatus.isChecking) {
    return (
      <div className="h-4 w-4 border-2 border-action-500 border-t-transparent rounded-full animate-spin" />
    );
  }
  if (deduplicationStatus.error) {
    return <XCircle className="h-4 w-4 text-red-500" />;
  }
  if (deduplicationStatus.result?.hasDuplicates) {
    return <AlertTriangle className="h-4 w-4 text-yellow-500" />;
  }
  return <CheckCircle className="h-4 w-4 text-green-500" />;
};

export const DeduplicationTab: React.FC<{ deduplicationStatus: any }> = ({
  deduplicationStatus,
}) => (
  <div className="space-y-3">
    <div className="flex items-center space-x-2">
      {getDeduplicationStatusIcon(deduplicationStatus)}
      <span className="text-sm font-medium">
        {deduplicationStatus?.isChecking
          ? 'Checking for duplicates...'
          : deduplicationStatus?.result?.hasDuplicates
            ? 'Potential duplicates found'
            : 'No duplicates detected'}
      </span>
    </div>

    {deduplicationStatus?.error && (
      <div className="p-2 bg-red-900/50 border border-red-700 rounded text-xs">
        <span className="text-red-300">Error:</span> {deduplicationStatus.error}
      </div>
    )}

    {deduplicationStatus?.result && (
      <div className="space-y-2">
        <div className="text-xs space-y-1">
          <div>
            <span className="text-gray-400">Has Duplicates:</span>{' '}
            {deduplicationStatus.result.hasDuplicates ? 'Yes' : 'No'}
          </div>
          <div>
            <span className="text-gray-400">Confidence:</span>{' '}
            {deduplicationStatus.result.confidence}%
          </div>
          <div>
            <span className="text-gray-400">Duplicates Found:</span>{' '}
            {deduplicationStatus.result.possibleDuplicates?.length || 0}
          </div>
        </div>

        {deduplicationStatus.result.reasoning && (
          <div>
            <h4 className="text-sm font-medium text-action-400 mb-1">
              Reasoning
            </h4>
            <div className="text-xs text-gray-300">
              {deduplicationStatus.result.reasoning}
            </div>
          </div>
        )}

        {deduplicationStatus.result.possibleDuplicates?.length > 0 && (
          <div>
            <h4 className="text-sm font-medium text-yellow-400 mb-2">
              Potential Duplicates
            </h4>
            <div className="space-y-2">
              {deduplicationStatus.result.possibleDuplicates.map(
                (duplicate: any, index: number) => (
                  <div
                    key={index}
                    className="p-2 bg-yellow-900/30 border border-yellow-700 rounded text-xs"
                  >
                    <div>
                      <span className="text-gray-400">Name:</span>{' '}
                      {duplicate.name}
                    </div>
                    <div>
                      <span className="text-gray-400">Email:</span>{' '}
                      {duplicate.email}
                    </div>
                    <div>
                      <span className="text-gray-400">Confidence:</span>{' '}
                      {duplicate.confidence}%
                    </div>
                    {duplicate.matchingFields && (
                      <div>
                        <span className="text-gray-400">Matching:</span>{' '}
                        {duplicate.matchingFields.join(', ')}
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          </div>
        )}
      </div>
    )}

    {!deduplicationStatus && (
      <div className="text-xs text-gray-400">
        Deduplication not started or service unavailable
      </div>
    )}
  </div>
);
