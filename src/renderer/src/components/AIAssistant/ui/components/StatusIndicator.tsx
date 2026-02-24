// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CheckCircle, Clock, AlertCircle } from 'lucide-react';

type StatusType = 'ready' | 'selected' | 'processing' | 'waiting' | 'error';

interface StatusIndicatorProps {
  status: StatusType;
  statusText: string;
  statusColor: string;
}

export const StatusIndicator: React.FC<StatusIndicatorProps> = ({
  status,
  statusText,
  statusColor,
}) => {
  const getStatusIcon = () => {
    switch (status) {
      case 'ready':
      case 'selected':
        return <CheckCircle className="w-4 h-4" />;
      case 'processing':
        return <Clock className="w-4 h-4 animate-spin" />;
      case 'waiting':
        return <Clock className="w-4 h-4" />;
      case 'error':
        return <AlertCircle className="w-4 h-4" />;
      default:
        return <CheckCircle className="w-4 h-4" />;
    }
  };

  return (
    <div className={`flex items-center space-x-1 ${statusColor}`}>
      {getStatusIcon()}
      <span className="text-xs font-medium">{statusText}</span>
    </div>
  );
};
