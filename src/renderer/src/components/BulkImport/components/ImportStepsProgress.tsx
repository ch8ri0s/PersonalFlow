// SPDX-License-Identifier: EUPL-1.2
/**
 * The CSV import wizard's step indicator (Story 10.1), moved out of
 * `pages/ImportContacts.tsx` (Story 90.2) to keep the page under its size
 * limits.
 */
import React from 'react';
import { CheckCircle, FileText, Settings, Sliders, Upload } from 'lucide-react';
import { useTranslation } from '../../../hooks/app/useTranslation';

/** The CSV wizard's steps; `complete` has no indicator of its own. */
export type ImportStep =
  'upload' | 'mapping' | 'validation' | 'options' | 'execution' | 'complete';

/** Colours of a step's round mark: done, current, or still to come. */
function markClass(isComplete: boolean, isActive: boolean): string {
  if (isComplete) return 'bg-success-600 text-white';
  if (isActive) return 'bg-primary text-primary-foreground';
  return 'bg-muted text-muted-foreground';
}

export interface ImportStepsProgressProps {
  currentStep: ImportStep;
}

export const ImportStepsProgress: React.FC<ImportStepsProgressProps> = ({
  currentStep,
}) => {
  const { t } = useTranslation();
  const steps = [
    { key: 'upload', label: t('bulkImport.stepUpload'), icon: Upload },
    { key: 'mapping', label: t('bulkImport.stepMapping'), icon: Settings },
    {
      key: 'validation',
      label: t('bulkImport.stepValidation'),
      icon: CheckCircle,
    },
    { key: 'options', label: t('bulkImport.stepConfigure'), icon: Sliders },
    { key: 'execution', label: t('bulkImport.stepImport'), icon: FileText },
  ];
  const currentStepIndex = steps.findIndex((s) => s.key === currentStep);

  return (
    // Wraps instead of scrolling sideways in a narrow dialog (200% zoom,
    // WCAG 1.4.10 Reflow; Story 93.10).
    <div className="flex flex-wrap items-center justify-between gap-y-3">
      {steps.map((step, index) => {
        const Icon = step.icon;
        const isActive = index === currentStepIndex;
        const isComplete = index < currentStepIndex;

        return (
          <React.Fragment key={step.key}>
            <div className="flex items-center space-x-3">
              <div
                className={`flex items-center justify-center w-10 h-10 rounded-full ${markClass(isComplete, isActive)}`}
              >
                {isComplete ? (
                  <CheckCircle className="w-6 h-6" />
                ) : (
                  <Icon className="w-6 h-6" />
                )}
              </div>
              <div>
                <p
                  className={`text-sm font-medium ${
                    isActive ? 'text-foreground' : 'text-muted-foreground'
                  }`}
                >
                  {step.label}
                </p>
              </div>
            </div>

            {index < steps.length - 1 && (
              <div
                className={`h-0.5 min-w-4 flex-1 mx-4 ${
                  index < currentStepIndex ? 'bg-success-600' : 'bg-border'
                }`}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
