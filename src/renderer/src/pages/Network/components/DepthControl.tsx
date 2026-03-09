// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { SlidersHorizontal } from 'lucide-react';

interface DepthControlProps {
  degrees: number;
  degreeOptions: number[];
  onDegreesChange: (degree: number) => void;
  tNetwork: (key: string) => string;
}

export const DepthControl: React.FC<DepthControlProps> = ({
  degrees,
  degreeOptions,
  onDegreesChange,
  tNetwork,
}) => {
  return (
    <div
      className="flex items-center gap-2 text-muted-foreground"
      data-testid="page-network-depth-control"
    >
      <SlidersHorizontal className="h-4 w-4" />
      <span className="text-sm">{tNetwork('depth')}</span>
      <div className="flex items-center gap-1">
        {degreeOptions.map((d) => {
          const active = degrees === d;
          return (
            <button
              key={d}
              onClick={() => onDegreesChange(d)}
              className={[
                'h-7 px-2 rounded-md text-xs focus:outline-none focus:ring-2 focus:ring-ring transition-colors',
                active
                  ? 'bg-action-accent text-action-primary dark:bg-action-primary/20 dark:text-action-primary'
                  : 'text-muted-foreground hover:bg-action-accent/50 dark:hover:bg-action-primary/10',
              ].join(' ')}
              data-testid={`page-network-depth-button-${d}`}
            >
              {d}
            </button>
          );
        })}
      </div>
    </div>
  );
};
