import React from 'react';
import { Building2, X, Loader2 } from 'lucide-react';
import { Button } from '../../ui';

interface CompanyIntelligencePanelHeaderProps {
  onClose?: () => void;
  isAnalyzing: boolean;
  analysisProgress: number;
}

const CompanyIntelligencePanelHeader: React.FC<CompanyIntelligencePanelHeaderProps> = ({
  onClose,
  isAnalyzing,
  analysisProgress,
}) => {
  return (
    <div className="flex-shrink-0 p-4 border-b border-border">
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

      {/* Enhanced Analysis Progress */}
      {isAnalyzing && (
        <div className="mb-4 p-3 bg-muted/30 rounded-lg border">
          <div className="flex items-center justify-between text-sm mb-2">
            <div className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-blue-primary" />
              <span className="text-foreground font-medium">
                Processing Company Intelligence
              </span>
            </div>
            <span className="text-foreground font-mono">
              {analysisProgress}%
            </span>
          </div>

          <div className="w-full bg-muted rounded-full h-2.5 mb-2">
            <div
              className="bg-gradient-to-r from-blue-500 to-blue-600 h-2.5 rounded-full transition-all duration-500 ease-out"
              style={{ width: `${analysisProgress}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {analysisProgress < 20 && 'Initializing...'}
              {analysisProgress >= 20 && analysisProgress < 60 && 'Processing companies...'}
              {analysisProgress >= 60 && analysisProgress < 90 && 'Analyzing relationships...'}
              {analysisProgress >= 90 && 'Finalizing...'}
            </span>
            {analysisProgress > 0 && analysisProgress < 100 && (
              <span>
                This may take a few minutes for large datasets
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default CompanyIntelligencePanelHeader;