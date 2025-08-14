import React from 'react';
import {
  CheckCircle,
  Clock,
  AlertCircle,
  Brain,
  Search,
  Mail,
  Calendar,
  TrendingUp,
  Users,
  Globe,
} from 'lucide-react';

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

  // Mock processing steps based on context
  React.useEffect(() => {
    const generateSteps = () => {
      switch (currentPage) {
        case 'contacts':
          return [
            {
              id: 'profile-analysis',
              name: 'Profile Analysis',
              description: 'Analyzing contact information and social profiles',
              status: 'completed' as const,
              progress: 100,
              confidence: 92,
              details: [
                'LinkedIn profile found',
                'Email verified',
                'Phone number validated',
              ],
              icon: Search,
            },
            {
              id: 'communication-history',
              name: 'Communication History',
              description: 'Reviewing email and meeting interactions',
              status: 'running' as const,
              progress: 65,
              confidence: 88,
              details: [
                '12 emails analyzed',
                '3 meetings found',
                'Sentiment analysis in progress',
              ],
              icon: Mail,
            },
            {
              id: 'relationship-mapping',
              name: 'Relationship Mapping',
              description: 'Identifying connections and network relationships',
              status: 'pending' as const,
              progress: 0,
              details: ['Waiting for communication analysis'],
              icon: Users,
            },
            {
              id: 'engagement-scoring',
              name: 'Engagement Scoring',
              description:
                'Calculating relationship strength and next best actions',
              status: 'pending' as const,
              progress: 0,
              details: ['Requires relationship data'],
              icon: TrendingUp,
            },
          ];
        case 'companies':
          return [
            {
              id: 'company-research',
              name: 'Company Research',
              description: 'Gathering public company information',
              status: 'completed' as const,
              progress: 100,
              confidence: 95,
              details: [
                'Website analyzed',
                'Financial data retrieved',
                'News articles processed',
              ],
              icon: Globe,
            },
            {
              id: 'contact-aggregation',
              name: 'Contact Aggregation',
              description: 'Identifying all related contacts',
              status: 'completed' as const,
              progress: 100,
              confidence: 87,
              details: [
                '5 contacts found',
                'Org chart analyzed',
                'Decision makers identified',
              ],
              icon: Users,
            },
            {
              id: 'opportunity-analysis',
              name: 'Opportunity Analysis',
              description:
                'Assessing business potential and engagement opportunities',
              status: 'running' as const,
              progress: 45,
              confidence: 76,
              details: [
                'Market analysis 45% complete',
                'Competitive landscape review',
              ],
              icon: TrendingUp,
            },
          ];
        default:
          return [];
      }
    };

    setProcessingSteps(generateSteps());
  }, [currentPage, selectedData]);

  const getStatusIcon = (status: ProcessingStep['status']) => {
    switch (status) {
      case 'completed':
        return (
          <CheckCircle className="w-5 h-5 text-[var(--color-success-600)]" />
        );
      case 'running':
        return (
          <Clock className="w-5 h-5 text-[var(--color-brand-600)] animate-spin" />
        );
      case 'error':
        return (
          <AlertCircle className="w-5 h-5 text-[var(--color-error-600)]" />
        );
      default:
        return <Clock className="w-5 h-5 text-[var(--color-gray-400)]" />;
    }
  };

  const getProgressBarColor = (status: ProcessingStep['status']) => {
    switch (status) {
      case 'completed':
        return 'bg-[var(--color-success-600)]';
      case 'running':
        return 'bg-[var(--color-brand-600)]';
      case 'error':
        return 'bg-[var(--color-error-600)]';
      default:
        return 'bg-[var(--color-gray-300)]';
    }
  };

  if (!selectedData) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="text-center">
          <Brain className="w-12 h-12 mx-auto mb-4 text-[var(--color-gray-400)]" />
          <h3 className="text-lg font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] mb-2">
            No Selection
          </h3>
          <p className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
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
          <h3 className="text-lg font-semibold text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] mb-2">
            AI Processing Steps
          </h3>
          <p className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
            Live view of AI analysis and enhancement processes
          </p>
        </div>

        {processingSteps.map((step, index) => {
          const StepIcon = step.icon;

          return (
            <div
              key={step.id}
              className="bg-[var(--surface-default)] rounded-lg border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] p-4"
            >
              <div className="flex items-start space-x-3">
                <div className="flex-shrink-0 mt-1">
                  {getStatusIcon(step.status)}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center space-x-2 mb-2">
                    <StepIcon className="w-4 h-4 text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]" />
                    <h4 className="text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                      {step.name}
                    </h4>
                    {step.confidence && (
                      <span className="text-xs bg-[var(--color-brand-100)] dark:bg-[var(--color-brand-900)] text-[var(--color-brand-800)] dark:text-[var(--color-brand-200)] px-2 py-1 rounded-full">
                        {step.confidence}% confidence
                      </span>
                    )}
                  </div>

                  <p className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mb-3">
                    {step.description}
                  </p>

                  {/* Progress Bar */}
                  {step.status !== 'pending' && (
                    <div className="mb-3">
                      <div className="flex items-center justify-between text-xs text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mb-1">
                        <span>Progress</span>
                        <span>{step.progress || 0}%</span>
                      </div>
                      <div className="w-full bg-[var(--color-gray-200)] dark:bg-[var(--color-gray-700)] rounded-full h-2">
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
                          className="flex items-center space-x-2 text-xs text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]"
                        >
                          <div className="w-1.5 h-1.5 bg-[var(--color-gray-400)] rounded-full flex-shrink-0" />
                          <span>{detail}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {processingSteps.length === 0 && (
          <div className="text-center py-8">
            <Brain className="w-8 h-8 mx-auto mb-2 text-[var(--color-gray-400)]" />
            <p className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
              No processing steps available
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default AIProcessingDashboard;
