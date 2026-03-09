// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CheckCircle, Clock, AlertCircle } from 'lucide-react';

interface ProcessingStep {
  id: string;
  name: string;
  description: string;
  status: 'pending' | 'running' | 'completed' | 'error';
  progress?: number;
  confidence?: number;
  details?: string[];
  icon: any;
}

interface ProcessingStepCardProps {
  step: ProcessingStep;
}

const getStatusIcon = (status: ProcessingStep['status']) => {
  switch (status) {
    case 'completed':
      return <CheckCircle className="w-5 h-5 text-success-600" />;
    case 'running':
      return <Clock className="w-5 h-5 text-action-primary animate-spin" />;
    case 'error':
      return <AlertCircle className="w-5 h-5 text-error-600" />;
    default:
      return <Clock className="w-5 h-5 text-muted-foreground" />;
  }
};

const getProgressBarColor = (status: ProcessingStep['status']) => {
  switch (status) {
    case 'completed':
      return 'bg-success-600';
    case 'running':
      return 'bg-action-primary';
    case 'error':
      return 'bg-error-600';
    default:
      return 'bg-muted-foreground';
  }
};

export const ProcessingStepCard: React.FC<ProcessingStepCardProps> = ({
  step,
}) => {
  const StepIcon = step.icon;

  return (
    <div className="bg-background rounded-lg border border-border p-4">
      <div className="flex items-start space-x-3">
        <div className="flex-shrink-0 mt-1">{getStatusIcon(step.status)}</div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center space-x-2 mb-2">
            <StepIcon className="w-4 h-4 text-muted-foreground" />
            <h4 className="text-sm font-medium text-foreground">{step.name}</h4>
            {step.confidence && (
              <span className="text-xs bg-action-accent text-action-primary px-2 py-1 rounded-full">
                {step.confidence}% confidence
              </span>
            )}
          </div>

          <p className="text-sm text-muted-foreground mb-3">
            {step.description}
          </p>

          {/* Progress Bar */}
          {step.status !== 'pending' && (
            <div className="mb-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                <span>Progress</span>
                <span>{step.progress || 0}%</span>
              </div>
              <div className="w-full bg-muted rounded-full h-2">
                <div
                  className={`h-2 rounded-full transition-all duration-300 ${getProgressBarColor(step.status)}`}
                  style={{ width: `${step.progress || 0}%` }}
                />
              </div>
            </div>
          )}

          {/* Details */}
          {step.details && step.details.length > 0 && (
            <div className="space-y-1">
              {step.details.map((detail, detailIndex) => (
                <div
                  key={detailIndex}
                  className="flex items-center space-x-2 text-xs text-muted-foreground"
                >
                  <div className="w-1.5 h-1.5 bg-muted-foreground rounded-full flex-shrink-0" />
                  <span>{detail}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
