// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Users, TrendingUp } from 'lucide-react';

interface QuickActionsProps {
  currentPage: string;
  onActionClick: (query: string) => void;
}

export const QuickActions: React.FC<QuickActionsProps> = ({
  currentPage,
  onActionClick,
}) => {
  if (currentPage !== 'dashboard' && currentPage !== 'home') {
    return null;
  }

  return (
    <div className="flex-shrink-0 p-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() =>
            onActionClick("Show me contacts I haven't talked to in 30 days")
          }
          className="flex items-center space-x-2 p-2 text-xs bg-info-50 dark:bg-info-700/20 hover:bg-info-100 dark:hover:bg-info-700/30 rounded-md transition-colors"
        >
          <Users className="w-4 h-4 text-info-600 dark:text-info-400" />
          <span>Follow-ups</span>
        </button>
        <button
          onClick={() =>
            onActionClick("What's my communication frequency with top clients?")
          }
          className="flex items-center space-x-2 p-2 text-xs bg-info-50 dark:bg-info-700/20 hover:bg-info-100 dark:hover:bg-info-700/30 rounded-md transition-colors"
        >
          <TrendingUp className="w-4 h-4 text-success-600 dark:text-success-400" />
          <span>Analytics</span>
        </button>
      </div>
    </div>
  );
};
