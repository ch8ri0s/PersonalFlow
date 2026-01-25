import React from 'react';
import { motion } from 'framer-motion';
import { CheckCircle } from 'lucide-react';

export interface Step {
  id: string;
  title: string;
  description: string;
}

export interface StepIndicatorProps {
  steps: Step[];
  currentStep: number;
}

export const StepIndicator: React.FC<StepIndicatorProps> = ({
  steps,
  currentStep,
}) => {
  return (
    <div className="w-full py-4" data-testid="step-indicator-container">
      <div className="flex items-center justify-between">
        {steps.map((step, index) => {
          const isCompleted = index < currentStep;
          const isCurrent = index === currentStep;

          return (
            <React.Fragment key={step.id}>
              {/* Step Item */}
              <div
                className="flex flex-col items-center flex-1"
                data-testid={`step-indicator-step-${index}`}
                data-step-state={
                  isCompleted ? 'completed' : isCurrent ? 'active' : 'upcoming'
                }
              >
                {/* Step Icon */}
                <motion.div
                  initial={false}
                  animate={{
                    scale: isCurrent ? 1.1 : 1,
                  }}
                  className={`
                    relative flex items-center justify-center w-10 h-10 rounded-full
                    ${
                      isCompleted
                        ? 'bg-green-500 text-white'
                        : isCurrent
                          ? 'bg-blue-500 text-white'
                          : 'bg-gray-200 text-gray-500'
                    }
                  `}
                  data-testid={`step-indicator-icon-${index}`}
                >
                  {isCompleted ? (
                    <CheckCircle
                      className="w-6 h-6"
                      data-testid={`step-indicator-step-${index}-completed`}
                    />
                  ) : (
                    <span
                      className="text-sm font-semibold"
                      data-testid={`step-indicator-step-${index}-number`}
                    >
                      {index + 1}
                    </span>
                  )}

                  {/* Current step pulse animation */}
                  {isCurrent && (
                    <motion.div
                      className="absolute inset-0 rounded-full bg-blue-500"
                      animate={{
                        scale: [1, 1.2, 1],
                        opacity: [0.5, 0.2, 0.5],
                      }}
                      transition={{
                        duration: 2,
                        repeat: Infinity,
                      }}
                      data-testid={`step-indicator-step-${index}-active`}
                    />
                  )}
                </motion.div>

                {/* Step Info */}
                <div
                  className="mt-2 text-center"
                  data-testid={`step-indicator-step-${index}-info`}
                >
                  <div
                    className={`
                    text-sm font-medium
                    ${
                      isCurrent
                        ? 'text-blue-600'
                        : isCompleted
                          ? 'text-green-600'
                          : 'text-gray-500'
                    }
                  `}
                    data-testid={`step-indicator-step-${index}-title`}
                  >
                    {step.title}
                  </div>
                  <div
                    className="text-xs text-gray-400 mt-1"
                    data-testid={`step-indicator-step-${index}-description`}
                  >
                    {step.description}
                  </div>
                </div>
              </div>

              {/* Connector Line */}
              {index < steps.length - 1 && (
                <div
                  className="flex-1 h-px mx-4 mt-5"
                  data-testid={`step-indicator-connector-${index}`}
                >
                  <motion.div
                    className={`
                      h-full rounded
                      ${index < currentStep ? 'bg-green-500' : 'bg-gray-200'}
                    `}
                    initial={{ scaleX: 0 }}
                    animate={{
                      scaleX: index < currentStep ? 1 : 0.3,
                    }}
                    transition={{ duration: 0.3 }}
                    style={{ transformOrigin: 'left' }}
                  />
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
