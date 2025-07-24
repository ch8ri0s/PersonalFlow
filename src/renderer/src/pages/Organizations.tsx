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

const Organizations: React.FC = () => {
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const companiesTableRef = useRef<{ refreshData: () => void }>(null);
  const { tOrganizations } = useTranslation();
  const { trackFeatureUsage } = useAnalytics();

  // Track page view
  useAnalytics();

  const handleAIRefresh = async () => {
    try {
      setIsProcessingAI(true);
      trackFeatureUsage('ai_company_processing');
      
      // Process all contacts to extract companies based on employment history
      const result = await (window.api as any).invoke('company:processAllContacts');
      
      console.log('AI Processing completed:', result);
      
      // Trigger refresh in CompaniesTable component
      companiesTableRef.current?.refreshData();
      
      // Show success message if needed
      if (result.companiesCreated > 0 || result.employmentsCreated > 0) {
        // You could add a toast notification here
        console.log(`AI processed ${result.processed} contacts, created ${result.companiesCreated} companies and ${result.employmentsCreated} employment records`);
      }
      
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('AI company processing error:', error);
    } finally {
      setIsProcessingAI(false);
    }
  };

  return (
    <div className="px-6 py-5 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white tracking-tight">
            {tOrganizations('title') || 'Companies'}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {tOrganizations('description') || 'Track companies and their relationships with your contacts'}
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

export default Organizations;
