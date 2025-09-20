/* eslint-disable max-lines-per-function */
import React from 'react';
import {
  RefreshCw,
  Zap,
  GitMerge,
  Search,
  Building2,
  Loader2,
  Plus,
} from 'lucide-react';
import { Button } from '../../ui';

interface CompanyActionButtonsProps {
  isAnalyzing: boolean;
  duplicatesCount: number;
  companiesCount: number;
  onUpdateCompanies: () => void;
  onBulkEnrichment: () => void;
  onMergeDuplicates: () => void;
  onScanDuplicates: () => void;
  onExtractFromContacts: () => void;
  onAutoExtract?: () => void;
}

const CompanyActionButtons: React.FC<CompanyActionButtonsProps> = ({
  isAnalyzing,
  duplicatesCount,
  companiesCount,
  onUpdateCompanies,
  onBulkEnrichment,
  onMergeDuplicates,
  onScanDuplicates,
  onExtractFromContacts,
  onAutoExtract,
}) => {
  return (
    <div className="flex flex-col gap-3 mb-4">
      {/* Primary Actions */}
      <div className="flex items-center gap-2">
        <Button
          onClick={onUpdateCompanies}
          disabled={isAnalyzing}
          className="flex items-center gap-2"
          size="sm"
        >
          {isAnalyzing ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <RefreshCw className="w-4 h-4" />
          )}
          {isAnalyzing ? 'Processing...' : 'Update Companies'}
        </Button>

        <Button
          variant="outline"
          onClick={onBulkEnrichment}
          disabled={isAnalyzing}
          className="flex items-center gap-2"
          size="sm"
        >
          <Zap className="w-4 h-4" />
          Bulk Enhance
        </Button>

        {onAutoExtract && (
          <Button
            variant="outline"
            onClick={onAutoExtract}
            disabled={isAnalyzing}
            className="flex items-center gap-2"
            size="sm"
          >
            <Plus className="w-4 h-4" />
            Auto-Extract
          </Button>
        )}

        {duplicatesCount > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={onMergeDuplicates}
            className="flex items-center gap-2"
            disabled={isAnalyzing}
          >
            <GitMerge className="w-4 h-4" />
            {duplicatesCount} Duplicates
          </Button>
        )}
      </div>

      {/* Secondary Actions */}
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={onScanDuplicates}
          disabled={isAnalyzing}
          className="flex items-center gap-2 text-sm"
        >
          <Search className="w-3 h-3" />
          Scan Duplicates
        </Button>

        <Button
          variant="ghost"
          size="sm"
          onClick={onExtractFromContacts}
          disabled={isAnalyzing}
          className="flex items-center gap-2 text-sm"
        >
          <Building2 className="w-3 h-3" />
          Extract from Contacts
        </Button>

        <div className="ml-auto text-xs text-muted-foreground">
          {companiesCount} companies
        </div>
      </div>
    </div>
  );
};

export default CompanyActionButtons;
