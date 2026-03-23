// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Calendar, Clock } from 'lucide-react';

interface SessionDateInfoProps {
  createdAt: string;
  completedAt?: string;
  formatDate: (date: string) => string;
}

export const SessionDateInfo: React.FC<SessionDateInfoProps> = ({
  createdAt,
  completedAt,
  formatDate,
}) => {
  return (
    <div className="flex items-center space-x-4 text-sm text-muted-foreground">
      <div className="flex items-center">
        <Calendar className="w-4 h-4 mr-1.5" />
        {formatDate(createdAt)}
      </div>
      {completedAt && (
        <div className="flex items-center">
          <Clock className="w-4 h-4 mr-1.5" />
          Completed {formatDate(completedAt)}
        </div>
      )}
    </div>
  );
};
