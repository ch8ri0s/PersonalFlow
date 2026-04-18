// SPDX-License-Identifier: EUPL-1.2
import React, { useRef, useEffect } from 'react';
import { Monitor } from 'lucide-react';
import type { ScrapingProgress } from '../hooks/useLinkedInSearch';

interface ProgressLogProps {
  scrapingProgress: ScrapingProgress[];
  'data-testid'?: string;
}

export const ProgressLog: React.FC<ProgressLogProps> = ({
  scrapingProgress,
  'data-testid': dataTestId,
}) => {
  const progressLogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (progressLogRef.current) {
      progressLogRef.current.scrollTop = progressLogRef.current.scrollHeight;
    }
  }, [scrapingProgress]);

  return (
    <div data-testid={dataTestId} className="progress-section mb-4">
      <h4 className="font-medium mb-2 flex items-center gap-2">
        <Monitor className="w-4 h-4" />
        Live Progress
      </h4>
      <div
        data-testid={dataTestId ? `${dataTestId}-log` : undefined}
        ref={progressLogRef}
        className="progress-log h-32 overflow-y-auto p-3 bg-black text-success-400 font-mono text-xs rounded border"
      >
        {scrapingProgress.length === 0 ? (
          <div className="text-muted-foreground">
            Ready to start LinkedIn search...
          </div>
        ) : (
          scrapingProgress.map((progress) => (
            <div
              key={`${progress.timestamp}-${progress.step}`}
              className="mb-1"
            >
              <span className="text-muted-foreground">
                [{new Date(progress.timestamp).toLocaleTimeString()}]
              </span>
              <span className="text-info-400 ml-2">{progress.step}:</span>
              <span className="ml-2">{progress.message}</span>
              {progress.detail && (
                <span className="text-warning-400 ml-2">
                  ({progress.detail})
                </span>
              )}
              <span className="text-purple-400 ml-2">
                [{progress.progress}%]
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
