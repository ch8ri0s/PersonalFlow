// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FileText } from 'lucide-react';
import { ImportSessionCard } from './ImportSessionCard';
import { logger } from '../../../utils/logger';
import type { ImportSession } from '../hooks/useImportHistory';

interface HistorySessionsListProps {
  sessions: ImportSession[];
  filter: 'all' | 'completed' | 'failed';
}

export const HistorySessionsList: React.FC<HistorySessionsListProps> = ({
  sessions,
  filter,
}) => {
  if (sessions.length === 0) {
    return (
      <div
        data-testid="import-history-empty"
        className="bg-white dark:bg-gray-800 rounded-lg border border p-12 text-center"
      >
        <FileText className="w-16 h-16 text-gray-400 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-foreground mb-2">
          No Import History
        </h3>
        <p className="text-sm text-muted-foreground">
          {filter === 'all'
            ? 'Start by importing a CSV file'
            : `No ${filter} imports found`}
        </p>
      </div>
    );
  }

  return (
    <div data-testid="import-history-sessions" className="space-y-4">
      {sessions.map((session) => (
        <ImportSessionCard
          key={session.id}
          session={session}
          onClick={() =>
            logger.debug('Session selected:', { sessionId: session.id })
          }
        />
      ))}
    </div>
  );
};
