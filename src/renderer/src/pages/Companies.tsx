import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router';
import CompaniesTable from '../components/CompaniesTable';
import { Button } from '../components/ui/button';
import { 
  Brain, 
  Loader2
} from 'lucide-react';
import { useTranslation } from '../hooks/useTranslation';
import { useAnalytics } from '../hooks/useAnalytics';
import { usePostHogAnalytics } from '../hooks/usePostHogAnalytics';
import { logger } from '../utils/logger';

const Companies: React.FC = () => {
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const companiesTableRef = useRef<{ refreshData: () => void }>(null);
  const { tCompanies } = useTranslation();
  const { trackFeatureUsage } = useAnalytics();
  const { trackEvent, trackPageView } = usePostHogAnalytics();

  // Track page view on mount
  React.useEffect(() => {
    trackPageView('/companies', {
      source: 'companies_overview'
    });
    logger.debug('Companies page viewed');
  }, [trackPageView]);

  const handleAIRefresh = async () => {
    try {
      setIsProcessingAI(true);
      
      // Track analytics for AI processing
      trackFeatureUsage('ai_company_processing');
      trackEvent('company_ai_processing_started', {
        source: 'companies_overview',
        processingType: 'extract_from_contacts'
      });
      
      logger.debug('Starting AI company processing from contacts');
      
      // Process all contacts to extract companies based on employment history
      const result = await (window.api as any).invoke('company:processAllContacts');
      
      logger.debug('AI Processing completed', {
        processed: result.processed,
        companiesCreated: result.companiesCreated,
        employmentsCreated: result.employmentsCreated
      });
      
      // Track completion analytics
      trackEvent('company_ai_processing_completed', {
        source: 'companies_overview',
        processed: result.processed,
        companiesCreated: result.companiesCreated,
        employmentsCreated: result.employmentsCreated,
        success: true
      });
      
      // Trigger refresh in CompaniesTable component
      companiesTableRef.current?.refreshData();
      
      // Show success message if needed
      if (result.companiesCreated > 0 || result.employmentsCreated > 0) {
        logger.debug('AI processing results', {
          message: `AI processed ${result.processed} contacts, created ${result.companiesCreated} companies and ${result.employmentsCreated} employment records`
        });
      }
      
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('AI company processing error:', error as Error);
      
      // Track error analytics
      trackEvent('company_ai_processing_failed', {
        source: 'companies_overview',
        error: errorMessage,
        success: false
      });
    } finally {
      setIsProcessingAI(false);
    }
  };

  return (
    <div className="px-6 py-5 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white tracking-tight">
            Companies
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Track companies and their relationships with your contacts
          </p>
        </div>
        <div className="flex items-center space-x-3">
          <Button
            onClick={handleAIRefresh}
            disabled={isProcessingAI}
            className="h-9 px-4 bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 dark:from-purple-700 dark:to-blue-700 dark:hover:from-purple-600 dark:hover:to-blue-600 text-white border-0 shadow-md"
          >
            {isProcessingAI ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Brain className="h-4 w-4 mr-2" />
            )}
            {isProcessingAI ? 'Processing...' : 'AI Refresh'}
          </Button>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg shadow-sm dark:shadow-gray-900/20 overflow-hidden">
        <CompaniesTable ref={companiesTableRef} />
      </div>
    </div>
  );
};

export default Companies;
