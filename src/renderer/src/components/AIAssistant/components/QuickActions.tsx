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
          className="flex items-center space-x-2 p-2 text-xs bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/30 rounded-md transition-colors"
        >
          <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <span>Follow-ups</span>
        </button>
        <button
          onClick={() =>
            onActionClick("What's my communication frequency with top clients?")
          }
          className="flex items-center space-x-2 p-2 text-xs bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/30 rounded-md transition-colors"
        >
          <TrendingUp className="w-4 h-4 text-green-600 dark:text-green-400" />
          <span>Analytics</span>
        </button>
      </div>
    </div>
  );
};
