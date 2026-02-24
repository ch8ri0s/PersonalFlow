// SPDX-License-Identifier: EUPL-1.2
 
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
import { useTranslation } from '../../hooks';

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
  'data-testid'?: string;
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
  'data-testid': dataTestId,
}) => {
  const { tCompanies } = useTranslation();

  return (
    <div
      data-testid={dataTestId || 'company-action-buttons'}
      className="flex flex-col gap-3 mb-4"
    >
      {/* Primary Actions */}
      <div className="flex items-center gap-2">
        <Button
          data-testid="company-action-buttons-update"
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
          {isAnalyzing
            ? tCompanies('processing')
            : tCompanies('updateCompanies')}
        </Button>

        <Button
          data-testid="company-action-buttons-bulk-enrich"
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
            data-testid="company-action-buttons-auto-extract"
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
            data-testid="company-action-buttons-merge-duplicates"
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
          data-testid="company-action-buttons-scan-duplicates"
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
          data-testid="company-action-buttons-extract"
          variant="ghost"
          size="sm"
          onClick={onExtractFromContacts}
          disabled={isAnalyzing}
          className="flex items-center gap-2 text-sm"
        >
          <Building2 className="w-3 h-3" />
          {tCompanies('extractFromContacts')}
        </Button>

        <div
          data-testid="company-action-buttons-count"
          className="ml-auto text-xs text-muted-foreground"
        >
          {tCompanies('companies', { count: companiesCount })}
        </div>
      </div>
    </div>
  );
};

export default CompanyActionButtons;
