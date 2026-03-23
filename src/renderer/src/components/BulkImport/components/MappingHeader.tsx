// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { RefreshCw } from 'lucide-react';

interface MappingHeaderProps {
  isAutoDetecting: boolean;
  onRedetect: () => void;
}

export const MappingHeader: React.FC<MappingHeaderProps> = ({
  isAutoDetecting,
  onRedetect,
}) => {
  return (
    <div className="flex items-center justify-between">
      <div>
        <h3 className="text-lg font-semibold text-foreground">
          Map CSV Columns to Fields
        </h3>
        <p className="text-sm text-muted-foreground mt-1">
          Review auto-detected mappings or manually assign fields
        </p>
      </div>
      <button
        data-testid="column-mapping-interface-redetect"
        onClick={onRedetect}
        disabled={isAutoDetecting}
        className="inline-flex items-center px-3 py-2 border border rounded-lg text-sm font-medium text-foreground bg-background hover:bg-muted/50 disabled:opacity-50"
      >
        <RefreshCw
          className={`w-4 h-4 mr-2 ${isAutoDetecting ? 'animate-spin' : ''}`}
        />
        Re-detect
      </button>
    </div>
  );
};
