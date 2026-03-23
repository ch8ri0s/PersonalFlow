// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { getContextInfo, getStatusColor } from './utils/contextInfo';
import { StatusIndicator } from './components/StatusIndicator';

interface AIContextBarProps {
  currentPage: string;
  selectedData?: any;
  activeMode: string;
}

const AIContextBar: React.FC<AIContextBarProps> = ({
  currentPage,
  selectedData,
  activeMode,
}) => {
  const context = getContextInfo(currentPage, selectedData);
  const Icon = context.icon;
  const statusColor = getStatusColor(context.status);

  return (
    <div className="flex-shrink-0 bg-muted border-b border-border px-4 py-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="flex-shrink-0">
            <Icon className="w-5 h-5 text-muted-foreground" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-foreground truncate">
              {context.title}
            </p>
            <p className="text-xs text-muted-foreground truncate">
              {context.subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <StatusIndicator
            status={context.status}
            statusText={context.statusText}
            statusColor={statusColor}
          />
        </div>
      </div>

      {/* Active Mode Indicator */}
      <div className="mt-2 flex items-center space-x-2">
        <div className="w-2 h-2 bg-action-primary rounded-full"></div>
        <span className="text-xs text-muted-foreground capitalize">
          {activeMode} mode active
        </span>
      </div>
    </div>
  );
};

export default AIContextBar;
