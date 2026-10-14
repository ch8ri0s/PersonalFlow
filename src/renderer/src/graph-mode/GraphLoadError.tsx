// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphLoadError — Graph mode's load-error panel (Story 86.7, AD-110, FR54).
 *
 * Shown when the graph cannot be loaded: the canvas chunk failed to load
 * (`GraphModeSlot`'s load boundary) or Sigma failed to initialise
 * (`GraphModeCanvas` hands it to the Sigma error boundary). It covers the
 * graph area only, so the top bar, rail and AI panel stay usable, and it
 * offers the way back: Back to Classic, through `navigateClassic()`, which
 * lands on the Classic route the URL already holds.
 *
 * The Classic `/network` page keeps the Sigma boundary's own message.
 */
import React from 'react';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { useTranslation } from '../hooks/app/useTranslation';
import { useUIStore } from '../stores/uiStore';

export const GraphLoadError: React.FC = () => {
  const { t } = useTranslation();
  const navigateClassic = useUIStore((state) => state.navigateClassic);

  return (
    <div
      role="alert"
      className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-4 p-6 text-center bg-background"
      data-testid="graph-load-error"
    >
      <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden="true" />
      <p className="text-sm text-foreground">{t('graph.loadError')}</p>
      <button
        type="button"
        // No path: stay on the Classic route the URL holds.
        onClick={() => navigateClassic()}
        className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/80 transition-colors font-medium"
        data-testid="graph-back-to-classic"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {t('graph.backToClassic')}
      </button>
    </div>
  );
};

export default GraphLoadError;
