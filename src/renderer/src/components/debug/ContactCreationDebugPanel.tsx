// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Creation Debug Panel
 *
 * Development-only debug panel that shows real-time contact creation workflow data
 * including form validation, deduplication status, and workflow progress.
 *
 * Only visible in development mode.
 */

import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Bug } from 'lucide-react';
import { UnifiedContactFormData } from '../../types/UnifiedContactModal';
import { FormDataTab } from './tabs/FormDataTab';
import { ValidationTab } from './tabs/ValidationTab';
import { DeduplicationTab } from './tabs/DeduplicationTab';
import { WorkflowTab } from './tabs/WorkflowTab';

interface DebugPanelProps {
  formData: UnifiedContactFormData;
  validation: {
    errors: Record<string, any>;
    isValid: boolean;
  };
  isSubmitting: boolean;
  deduplicationStatus?: {
    isChecking: boolean;
    result?: {
      hasDuplicates: boolean;
      confidence: number;
      possibleDuplicates: any[];
      reasoning?: string;
    };
    error?: string;
  };
  workflowStatus?: {
    currentPhase: string;
    completedPhases: string[];
    data: Record<string, any>;
  };
}

const DebugPanelHeader: React.FC<{
  isExpanded: boolean;
  onToggle: () => void;
  isSubmitting: boolean;
}> = ({ isExpanded, onToggle, isSubmitting }) => (
  <div
    className="flex items-center justify-between p-3 cursor-pointer hover:bg-gray-800 transition-colors"
    onClick={onToggle}
  >
    <div className="flex items-center space-x-2">
      <Bug className="h-4 w-4 text-action-400" />
      <span className="text-sm font-medium">Contact Creation Debug</span>
      {isSubmitting && (
        <div className="h-3 w-3 border-2 border-action-400 border-t-transparent rounded-full animate-spin" />
      )}
    </div>
    {isExpanded ? (
      <ChevronDown className="h-4 w-4" />
    ) : (
      <ChevronRight className="h-4 w-4" />
    )}
  </div>
);

export const ContactCreationDebugPanel: React.FC<DebugPanelProps> = ({
  formData,
  validation,
  isSubmitting,
  deduplicationStatus,
  workflowStatus,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<
    'form' | 'validation' | 'deduplication' | 'workflow'
  >('form');

  // Only show in development mode
  if (process.env.NODE_ENV === 'production') {
    return null;
  }

  const tabs = [
    { id: 'form', label: 'Form Data', icon: '📋' },
    {
      id: 'validation',
      label: 'Validation',
      icon: validation.isValid ? '✅' : '❌',
    },
    {
      id: 'deduplication',
      label: 'Deduplication',
      icon: deduplicationStatus?.result?.hasDuplicates ? '⚠️' : '🔍',
    },
    { id: 'workflow', label: 'Workflow', icon: '🔄' },
  ];

  const renderTabContent = () => {
    switch (activeTab) {
      case 'form':
        return <FormDataTab formData={formData} />;
      case 'validation':
        return (
          <ValidationTab validation={validation} isSubmitting={isSubmitting} />
        );
      case 'deduplication':
        return <DeduplicationTab deduplicationStatus={deduplicationStatus} />;
      case 'workflow':
        return (
          <WorkflowTab
            workflowStatus={workflowStatus}
            validation={validation}
            isSubmitting={isSubmitting}
          />
        );
      default:
        return null;
    }
  };

  return (
    <div className="fixed bottom-4 right-4 z-50 bg-gray-900 text-white rounded-lg shadow-lg border border-gray-700 min-w-[300px] max-w-[600px]">
      <DebugPanelHeader
        isExpanded={isExpanded}
        onToggle={() => setIsExpanded(!isExpanded)}
        isSubmitting={isSubmitting}
      />

      {/* Content */}
      {isExpanded && (
        <div className="border-t border-gray-700">
          {/* Tab Navigation */}
          <div className="flex border-b border-gray-700">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex-1 flex items-center justify-center space-x-1 p-2 text-xs transition-colors ${
                  activeTab === tab.id
                    ? 'bg-action-primary text-action-primary-foreground'
                    : 'text-gray-300 hover:bg-gray-800'
                }`}
              >
                <span>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="p-3 max-h-96 overflow-y-auto">
            {renderTabContent()}
          </div>

          {/* Footer */}
          <div className="border-t border-gray-700 p-2">
            <div className="text-xs text-gray-400 text-center">
              Development Mode Only • {new Date().toLocaleTimeString()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
