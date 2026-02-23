// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Brain } from 'lucide-react';
import { generateProcessingSteps } from './utils/processingStepsGenerator';
import { ProcessingStepCard } from './ProcessingStepCard';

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

interface AIProcessingDashboardProps {
  currentPage: string;
  selectedData?: any;
}

const AIProcessingDashboard: React.FC<AIProcessingDashboardProps> = ({
  currentPage,
  selectedData,
}) => {
  const [processingSteps, setProcessingSteps] = React.useState<
    ProcessingStep[]
  >([]);

  React.useEffect(() => {
    setProcessingSteps(generateProcessingSteps(currentPage));
  }, [currentPage, selectedData]);

  if (!selectedData) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="text-center">
          <Brain className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
          <h3 className="text-lg font-medium text-foreground mb-2">
            No Selection
          </h3>
          <p className="text-muted-foreground">
            Select a {currentPage === 'contacts' ? 'contact' : 'company'} to see
            AI processing steps
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4">
      <div className="space-y-4">
        <div className="mb-6">
          <h3 className="text-lg font-semibold text-foreground mb-2">
            AI Processing Steps
          </h3>
          <p className="text-sm text-muted-foreground">
            Live view of AI analysis and enhancement processes
          </p>
        </div>

        {processingSteps.map((step) => (
          <ProcessingStepCard key={step.id} step={step} />
        ))}

        {processingSteps.length === 0 && (
          <div className="text-center py-8">
            <Brain className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
            <p className="text-muted-foreground">
              No processing steps available
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default AIProcessingDashboard;
