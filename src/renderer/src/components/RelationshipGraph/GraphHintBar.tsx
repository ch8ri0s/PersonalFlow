// SPDX-License-Identifier: EUPL-1.2
/**
 * First-time hint bar shown at the bottom of the graph canvas.
 *
 * Lives outside `SigmaGraphCanvas.tsx` (mirrors the `sigmaFocusControls.ts`
 * extraction) purely to reclaim ESLint `max-lines` budget in that file —
 * pure presentational component, no behavior change from the inline version.
 */

import React from 'react';
import { useTranslation } from '../../hooks';

export const GraphHintBar: React.FC<{
  onDismiss: () => void;
}> = ({ onDismiss }) => {
  const { tGraphMode } = useTranslation();

  return (
    <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 bg-background/95 backdrop-blur-sm border rounded-lg shadow-lg px-4 py-2 flex items-center gap-3 text-sm">
      <span className="text-muted-foreground">
        {tGraphMode('hint.clickInstruction')}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        className="text-xs text-primary hover:underline font-medium"
        aria-label={tGraphMode('hint.dismiss')}
      >
        &times;
      </button>
    </div>
  );
};
