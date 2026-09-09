// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useMemo } from 'react';
import {
  useCompanyIntelligence,
  useDuplicateScanProgress,
} from '../../../hooks';
import CompanyIntelligencePanelHeader from '../../Company/CompanyIntelligencePanelHeader';
import CompanyActionButtons from '../../Company/CompanyActionButtons';
import CompanyFilters from '../../Company/CompanyFilters';
import CompanyStatsCard from '../../Company/CompanyStatsCard';
import CompanyList from '../../Company/CompanyList';
import BulkEnrichmentDialog from '../../Company/BulkEnrichmentDialog';
import SmartMergeDialog from '../../Company/SmartMergeDialog';
import CompanyExtractionDialog from '../../Company/CompanyExtractionDialog';
import CompanyDuplicatePanel from '../../Company/CompanyDuplicatePanel';
import { logger } from '../../../utils/logger';

interface CompanyIntelligencePanelProps {
  isOpen?: boolean;
  onClose?: () => void;
  onWidthChange?: (width: number) => void;
}

interface DialogsProps {
  showBulkEnrichment: boolean;
  showSmartMerge: boolean;
  showExtractionDialog: boolean;
  selectedCompanyIds: string[];
  selectedDuplicate: any;
  onCloseBulkEnrichment: () => void;
  onCloseSmartMerge: () => void;
  onCloseExtraction: () => void;
  onEnrichmentComplete: () => Promise<void>;
  onMergeComplete: () => Promise<void>;
  onExtractionComplete: () => Promise<void>;
}

const CompanyDialogs: React.FC<DialogsProps> = ({
  showBulkEnrichment,
  showSmartMerge,
  showExtractionDialog,
  selectedCompanyIds,
  selectedDuplicate,
  onCloseBulkEnrichment,
  onCloseSmartMerge,
  onCloseExtraction,
  onEnrichmentComplete,
  onMergeComplete,
  onExtractionComplete,
}) => (
  <>
    <BulkEnrichmentDialog
      isOpen={showBulkEnrichment}
      onClose={onCloseBulkEnrichment}
      selectedCompanyIds={selectedCompanyIds}
      onEnrichmentComplete={onEnrichmentComplete}
    />
    <SmartMergeDialog
      isOpen={showSmartMerge}
      onClose={onCloseSmartMerge}
      duplicateData={selectedDuplicate}
      onMergeComplete={onMergeComplete}
    />
    <CompanyExtractionDialog
      isOpen={showExtractionDialog}
      onClose={onCloseExtraction}
      onExtractionComplete={onExtractionComplete}
    />
  </>
);

const CompanyIntelligencePanel: React.FC<CompanyIntelligencePanelProps> = ({
  isOpen = true,
  onClose,
  onWidthChange: _onWidthChange,
}) => {
  const {
    companies,
    analyses,
    duplicates,
    isLoading,
    isAnalyzing,
    analysisProgress,
    isDuplicateLoading,
    duplicateError,
    updateCompanies,
    analyzeSpecificCompany,
    triggerDeduplicationScan,
    extractCompaniesFromContacts,
    loadCompanies,
    loadDuplicates,
    scanForCompanyDuplicates,
    cancelDuplicateScan,
    markDuplicateReviewed,
    dismissDuplicate,
  } = useCompanyIntelligence();
  // PERF-02: the find-all scan is one main-process job, so the shared feed
  // reports on it regardless of which surface started it.
  const duplicateScanProgress = useDuplicateScanProgress();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIndustry, setSelectedIndustry] = useState<string>('all');
  const [showBulkEnrichment, setShowBulkEnrichment] = useState(false);
  const [showSmartMerge, setShowSmartMerge] = useState(false);
  const [selectedDuplicate, setSelectedDuplicate] = useState<any>(null);
  const [selectedCompanyIds] = useState<string[]>([]);
  const [panelWidth] = useState(384);
  const [showExtractionDialog, setShowExtractionDialog] = useState(false);

  const filteredCompanies = useMemo(() => {
    if (!Array.isArray(companies)) {
      logger.warn('Companies is not an array:', companies);
      return [];
    }

    return companies.filter((company) => {
      if (!company || typeof company !== 'object') return false;

      const matchesSearch =
        !searchTerm ||
        (company.name &&
          company.name.toLowerCase().includes(searchTerm.toLowerCase())) ||
        company.domain?.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesIndustry =
        selectedIndustry === 'all' || company.industry === selectedIndustry;

      return matchesSearch && matchesIndustry;
    });
  }, [companies, searchTerm, selectedIndustry]);

  const industries = useMemo(() => {
    if (!Array.isArray(companies)) return [];
    return [
      ...new Set(companies.map((c) => c?.industry).filter(Boolean) as string[]),
    ];
  }, [companies]);

  const handleMergeDuplicates = (duplicate: any) => {
    setSelectedDuplicate(duplicate);
    setShowSmartMerge(true);
  };

  const handleEnrichmentComplete = async () => {
    await loadCompanies();
    await loadDuplicates();
  };

  const handleMergeComplete = async () => {
    await loadCompanies();
    await loadDuplicates();
    setSelectedDuplicate(null);
  };

  const handleExtractionComplete = async () => {
    setShowExtractionDialog(false);
    await loadCompanies();
    await loadDuplicates();
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed top-0 right-0 h-full bg-background border-l border-border shadow-xl z-50 flex flex-col"
      style={{ width: `${panelWidth}px` }}
    >
      <CompanyIntelligencePanelHeader
        onClose={onClose}
        isAnalyzing={isAnalyzing}
        analysisProgress={analysisProgress}
      />

      <div className="flex-shrink-0 p-4 border-b border-border">
        <CompanyActionButtons
          isAnalyzing={isAnalyzing}
          duplicatesCount={duplicates.length}
          companiesCount={companies.length}
          onUpdateCompanies={updateCompanies}
          onBulkEnrichment={() => setShowBulkEnrichment(true)}
          onMergeDuplicates={() => handleMergeDuplicates(duplicates[0])}
          onScanDuplicates={triggerDeduplicationScan}
          onExtractFromContacts={extractCompaniesFromContacts}
          onAutoExtract={() => setShowExtractionDialog(true)}
        />
        <CompanyFilters
          searchTerm={searchTerm}
          selectedIndustry={selectedIndustry}
          industries={industries}
          onSearchChange={setSearchTerm}
          onIndustryChange={setSelectedIndustry}
        />
      </div>

      <CompanyStatsCard
        totalCompanies={companies.length}
        analyzedCount={analyses.length}
        analyses={analyses}
        industriesCount={industries.length}
      />

      <div className="flex-shrink-0 p-4 border-b border-border">
        <CompanyDuplicatePanel
          duplicates={duplicates}
          isLoading={isDuplicateLoading}
          isScanning={isAnalyzing}
          error={duplicateError}
          scanProgress={duplicateScanProgress}
          onScan={scanForCompanyDuplicates}
          onCancelScan={cancelDuplicateScan}
          onMarkReviewed={markDuplicateReviewed}
          onDismiss={dismissDuplicate}
        />
      </div>

      <div className="flex-1 overflow-auto p-4">
        <CompanyList
          companies={filteredCompanies}
          analyses={analyses}
          isLoading={isLoading}
          onAnalyzeCompany={analyzeSpecificCompany}
        />
      </div>

      <CompanyDialogs
        showBulkEnrichment={showBulkEnrichment}
        showSmartMerge={showSmartMerge}
        showExtractionDialog={showExtractionDialog}
        selectedCompanyIds={selectedCompanyIds}
        selectedDuplicate={selectedDuplicate}
        onCloseBulkEnrichment={() => setShowBulkEnrichment(false)}
        onCloseSmartMerge={() => setShowSmartMerge(false)}
        onCloseExtraction={() => setShowExtractionDialog(false)}
        onEnrichmentComplete={handleEnrichmentComplete}
        onMergeComplete={handleMergeComplete}
        onExtractionComplete={handleExtractionComplete}
      />
    </div>
  );
};

export default CompanyIntelligencePanel;
