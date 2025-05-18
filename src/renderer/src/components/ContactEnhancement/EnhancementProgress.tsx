import React from 'react';

export interface EnhancementProgressStep {
  id: string;
  label: string;
  status: 'waiting' | 'in-progress' | 'completed' | 'error';
}

interface EnhancementProgressProps {
  steps: EnhancementProgressStep[];
  currentStep: string;
  progress: number; // 0-100
}

export const EnhancementProgress: React.FC<EnhancementProgressProps> = ({
  steps,
  currentStep,
  progress
}) => {
  return (
    <div className="enhancement-progress">
      <div className="progress-bar-container">
        <div className="progress-bar-label">
          <span>{steps.find(step => step.id === currentStep)?.label || 'Processing...'}</span>
          <span className="progress-percentage">{Math.round(progress)}%</span>
        </div>
        <div className="progress-bar-track">
          <div 
            className="progress-bar-indicator" 
            style={{ width: `${progress}%` }}
          ></div>
        </div>
      </div>
      
      <div className="progress-steps">
        {steps.map((step) => (
          <div 
            key={step.id} 
            className={`progress-step ${
              step.status === 'completed' ? 'completed' : 
              step.status === 'in-progress' ? 'in-progress' : 
              step.status === 'error' ? 'error' : ''
            }`}
          >
            <div className="step-indicator">
              {step.status === 'completed' && (
                <svg xmlns="http://www.w3.org/2000/svg" className="step-icon completed" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
              )}
              {step.status === 'in-progress' && (
                <svg xmlns="http://www.w3.org/2000/svg" className="step-icon spinner" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"></circle>
                  <path d="M12 6v6l4 2"></path>
                </svg>
              )}
              {step.status === 'error' && (
                <svg xmlns="http://www.w3.org/2000/svg" className="step-icon error" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"></circle>
                  <line x1="15" y1="9" x2="9" y2="15"></line>
                  <line x1="9" y1="9" x2="15" y2="15"></line>
                </svg>
              )}
              {step.status === 'waiting' && (
                <span className="step-number">{steps.indexOf(step) + 1}</span>
              )}
            </div>
            <div className="step-label">{step.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
};