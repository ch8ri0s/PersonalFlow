// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { RefreshCw, CheckCircle, AlertCircle, BarChart3 } from 'lucide-react';

interface BulkEnrichmentProgress {
  total: number;
  processed: number;
  enriched: number;
  failed: number;
  currentCompany?: string;
  status: 'preparing' | 'processing' | 'completed' | 'failed';
  errors: string[];
}

export const useEnrichmentStatus = (
  progress: BulkEnrichmentProgress | null
) => {
  const getStatusIcon = () => {
    if (!progress) return <BarChart3 className="h-5 w-5" />;

    switch (progress.status) {
      case 'preparing':
        return <RefreshCw className="h-5 w-5 animate-spin" />;
      case 'processing':
        return <RefreshCw className="h-5 w-5 animate-spin" />;
      case 'completed':
        return <CheckCircle className="h-5 w-5 text-success-600" />;
      case 'failed':
        return <AlertCircle className="h-5 w-5 text-error-600" />;
      default:
        return <BarChart3 className="h-5 w-5" />;
    }
  };

  const getStatusText = () => {
    if (!progress) return 'Ready to start';

    switch (progress.status) {
      case 'preparing':
        return 'Preparing enrichment...';
      case 'processing':
        return `Processing ${progress.currentCompany || 'companies'}...`;
      case 'completed':
        return 'Enrichment completed successfully!';
      case 'failed':
        return 'Enrichment failed';
      default:
        return 'Unknown status';
    }
  };

  return {
    statusIcon: getStatusIcon(),
    statusText: getStatusText(),
  };
};
