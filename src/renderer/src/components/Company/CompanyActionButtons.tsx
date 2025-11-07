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
import { useTranslation } from '../../hooks/useTranslation';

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
  const { tCompanies, tCommon } = useTranslation();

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
          {isAnalyzing ? tCompanies('processing') : tCompanies('updateCompanies')}
        </Button>

        <Button
          variant="outline"
          onClick={onBulkEnrichment}
          disabled={isAnalyzing}
          className="flex items-center gap-2"
          size="sm"
        >
          <Zap className="w-4 h-4" />
          {tCompanies('bulkEnhance')}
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
            {tCompanies('autoExtract')}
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
            {tCompanies('duplicates', { count: duplicatesCount })}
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
          {tCompanies('scanDuplicates')}
        </Button>

        <Button
          variant="ghost"
          size="sm"
          onClick={onExtractFromContacts}
          disabled={isAnalyzing}
          className="flex items-center gap-2 text-sm"
        >
          <Building2 className="w-3 h-3" />
          {tCompanies('extractFromContacts')}
        </Button>

        <div className="ml-auto text-xs text-muted-foreground">
          {tCompanies('companies', { count: companiesCount })}
        </div>
      </div>
    </div>
  );
};

export default CompanyActionButtons;
