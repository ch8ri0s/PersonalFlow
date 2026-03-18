// SPDX-License-Identifier: EUPL-1.2
/**
 * Import Session Card Component
 * Displays single import session with statistics
 */

import React from 'react';
import {
  FileText,
  CheckCircle,
  XCircle,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { SessionDateInfo } from './SessionDateInfo';

interface ImportSession {
  id: string;
  filename: string;
  status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
  total_rows: number;
  processed_rows: number;
  successful_rows: number;
  failed_rows: number;
  created_at: string;
  completed_at?: string;
}

interface ImportSessionCardProps {
  session: ImportSession;
  onClick: () => void;
}

const getStatusBadge = (status: string) => {
  switch (status) {
    case 'completed':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-success-100 text-success-800 dark:bg-success-950 dark:text-success-300">
          <CheckCircle className="w-3 h-3 mr-1" />
          Completed
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-error-100 text-error-700 dark:bg-error-950 dark:text-error-300">
          <XCircle className="w-3 h-3 mr-1" />
          Failed
        </span>
      );
    case 'processing':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-info-100 text-info-700 dark:bg-info-700 dark:text-info-200">
          <Clock className="w-3 h-3 mr-1 animate-spin" />
          Processing
        </span>
      );
    case 'cancelled':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200">
          Cancelled
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-200">
          {status}
        </span>
      );
  }
};

const formatDate = (dateString: string): string => {
  const date = new Date(dateString);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

const getSuccessRate = (session: ImportSession): number => {
  if (session.processed_rows === 0) return 0;
  return Math.round((session.successful_rows / session.processed_rows) * 100);
};

export const ImportSessionCard: React.FC<ImportSessionCardProps> = ({
  session,
  onClick,
}) => {
  const successRate = getSuccessRate(session);

  return (
    <div
      data-testid={`import-history-session-${session.id}`}
      className="bg-white dark:bg-gray-800 rounded-lg border border hover:shadow-md transition-shadow cursor-pointer"
      onClick={onClick}
    >
      <div className="p-6">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <div className="flex items-center space-x-3 mb-2">
              <FileText className="w-5 h-5 text-gray-400" />
              <h3 className="text-base font-semibold text-foreground">
                {session.filename}
              </h3>
              {getStatusBadge(session.status)}
            </div>
            <SessionDateInfo
              createdAt={session.created_at}
              completedAt={session.completed_at}
              formatDate={formatDate}
            />
          </div>
          <ChevronRight className="w-5 h-5 text-gray-400" />
        </div>

        {/* Statistics */}
        <div className="grid grid-cols-4 gap-4 mt-4 pt-4 border-t border">
          <div>
            <p className="text-xs text-muted-foreground">Total</p>
            <p className="text-lg font-semibold text-foreground">
              {session.total_rows}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Processed</p>
            <p className="text-lg font-semibold text-foreground">
              {session.processed_rows}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Successful</p>
            <p className="text-lg font-semibold text-success-600 dark:text-success-400">
              {session.successful_rows}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Failed</p>
            <p className="text-lg font-semibold text-error-600 dark:text-error-300">
              {session.failed_rows}
            </p>
          </div>
        </div>

        {/* Success Rate Bar */}
        {session.status === 'completed' && (
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-muted-foreground">Success Rate</span>
              <span className="font-medium text-foreground">
                {successRate}%
              </span>
            </div>
            <div className="bg-gray-200 dark:bg-gray-700 rounded-full h-2 overflow-hidden">
              <div
                className="bg-success-600 h-full transition-all duration-300"
                style={{ width: `${successRate}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
