// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Building2, X } from 'lucide-react';
import { Button } from '../../ui';
import { AnalysisProgress } from './components/AnalysisProgress';

interface CompanyIntelligencePanelHeaderProps {
  onClose?: () => void;
  isAnalyzing: boolean;
  analysisProgress: number;
  'data-testid'?: string;
}

const CompanyIntelligencePanelHeader: React.FC<
  CompanyIntelligencePanelHeaderProps
> = ({ onClose, isAnalyzing, analysisProgress, 'data-testid': dataTestId }) => {
  return (
    <div
      data-testid={dataTestId || 'company-intelligence-panel-header'}
      className="flex-shrink-0 p-4 border-b border-border"
    >
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Building2 className="w-5 h-5" />
            Company Intelligence
          </h2>
          <p className="text-sm text-muted-foreground">
            AI-powered company analysis and insights
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onClose && (
            <Button
              data-testid="company-intelligence-panel-header-close"
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="h-8 w-8 p-0"
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {isAnalyzing && <AnalysisProgress analysisProgress={analysisProgress} />}
    </div>
  );
};

export default CompanyIntelligencePanelHeader;
