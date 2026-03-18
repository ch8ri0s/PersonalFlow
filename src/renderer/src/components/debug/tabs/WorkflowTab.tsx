// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

const formatJson = (obj: any) => {
  try {
    return JSON.stringify(obj, null, 2);
  } catch {
    return String(obj);
  }
};

export const WorkflowTab: React.FC<{
  workflowStatus: any;
  validation: any;
  isSubmitting: boolean;
}> = ({ workflowStatus, validation, isSubmitting }) => (
  <div className="space-y-3">
    {/* Phase Progress */}
    <div>
      <h4 className="text-sm font-medium text-action-400 mb-2">
        6-Step Contact Workflow
      </h4>
      <div className="text-xs space-y-1">
        {[
          'form',
          'validation',
          'deduplication',
          'company-extraction',
          'confirmation',
          'completed',
        ].map((phase, index) => {
          const isCompleted = workflowStatus?.completedPhases?.includes(phase);
          const isCurrent = workflowStatus?.currentPhase === phase;
          return (
            <div key={phase} className={`flex items-center space-x-2`}>
              <span
                className={`text-xs ${isCompleted ? 'text-green-400' : isCurrent ? 'text-yellow-400' : 'text-gray-500'}`}
              >
                {isCompleted ? '✓' : isCurrent ? '◐' : '○'}
              </span>
              <span
                className={
                  isCompleted
                    ? 'text-green-300'
                    : isCurrent
                      ? 'text-yellow-300'
                      : 'text-gray-400'
                }
              >
                {index + 1}. {phase.replace('-', ' ').toUpperCase()}
              </span>
              {isCurrent && (
                <span className="text-xs text-yellow-200">(current)</span>
              )}
            </div>
          );
        })}
      </div>
    </div>

    {/* Current Status */}
    <div>
      <h4 className="text-sm font-medium text-action-400 mb-2">
        Current Status
      </h4>
      <div className="text-xs space-y-1">
        <div>
          <span className="text-gray-400">Phase:</span>{' '}
          <span className="text-yellow-300">
            {workflowStatus?.currentPhase || 'Not started'}
          </span>
        </div>
        <div>
          <span className="text-gray-400">Auto-merge:</span>{' '}
          <span className="text-red-300">DISABLED</span>
        </div>
        <div>
          <span className="text-gray-400">Background Mode:</span>{' '}
          <span className="text-red-300">DISABLED</span>
        </div>
      </div>
    </div>

    {/* Workflow Data */}
    {workflowStatus?.data && Object.keys(workflowStatus.data).length > 0 && (
      <div>
        <h4 className="text-sm font-medium text-action-400 mb-2">
          Workflow Data
        </h4>
        <pre className="text-xs bg-gray-800 p-2 rounded overflow-x-auto">
          {formatJson(workflowStatus.data)}
        </pre>
      </div>
    )}

    {/* Submission Status */}
    <div>
      <h4 className="text-sm font-medium text-action-400 mb-2">
        Submission Status
      </h4>
      <div className="text-xs space-y-1">
        <div>
          <span className="text-gray-400">Is Submitting:</span>{' '}
          <span className={isSubmitting ? 'text-yellow-300' : 'text-gray-300'}>
            {isSubmitting ? 'YES' : 'NO'}
          </span>
        </div>
        <div>
          <span className="text-gray-400">Form Valid:</span>{' '}
          <span
            className={validation.isValid ? 'text-green-300' : 'text-red-300'}
          >
            {validation.isValid ? 'YES' : 'NO'}
          </span>
        </div>
        <div>
          <span className="text-gray-400">Can Submit:</span>{' '}
          <span
            className={
              validation.isValid && !isSubmitting
                ? 'text-green-300'
                : 'text-red-300'
            }
          >
            {validation.isValid && !isSubmitting ? 'YES' : 'NO'}
          </span>
        </div>
        <div>
          <span className="text-gray-400">Error Count:</span>{' '}
          <span
            className={
              Object.keys(validation.errors || {}).length > 0
                ? 'text-red-300'
                : 'text-green-300'
            }
          >
            {Object.keys(validation.errors || {}).length}
          </span>
        </div>
      </div>
    </div>

    {/* Config Values */}
    <div>
      <h4 className="text-sm font-medium text-purple-400 mb-2">
        Configuration
      </h4>
      <div className="text-xs space-y-1">
        <div>
          <span className="text-gray-400">Environment:</span>{' '}
          <span className="text-action-300">{process.env.NODE_ENV}</span>
        </div>
        <div>
          <span className="text-gray-400">Thresholds:</span>{' '}
          <span className="text-action-300">deduplication.config.ts</span>
        </div>
        <div>
          <span className="text-gray-400">Timestamp:</span>{' '}
          <span className="text-gray-300">
            {new Date().toLocaleTimeString()}
          </span>
        </div>
      </div>
    </div>
  </div>
);
