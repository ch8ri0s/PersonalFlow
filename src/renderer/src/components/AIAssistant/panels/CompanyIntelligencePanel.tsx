/* eslint-disable no-unused-vars, max-lines-per-function, complexity */
import React, { useState, useMemo } from 'react';
import { useCompanyIntelligence } from '../../../hooks/useCompanyIntelligence';
import CompanyIntelligencePanelHeader from '../../Company/CompanyIntelligencePanelHeader';
import CompanyActionButtons from '../../Company/CompanyActionButtons';
import CompanyFilters from '../../Company/CompanyFilters';
import CompanyStatsCard from '../../Company/CompanyStatsCard';
import CompanyList from '../../Company/CompanyList';
import BulkEnrichmentDialog from '../../Company/BulkEnrichmentDialog';
import SmartMergeDialog from '../../Company/SmartMergeDialog';
import CompanyExtractionDialog from '../../Company/CompanyExtractionDialog';
import { logger } from '../../../utils/logger';

interface CompanyIntelligencePanelProps {
  isOpen?: boolean;
  onClose?: () => void;
  onWidthChange?: (width: number) => void;
}

const CompanyIntelligencePanel: React.FC<CompanyIntelligencePanelProps> = ({
  isOpen = true,
  onClose,
  onWidthChange,
}) => {
  const {
    companies,
    analyses,
    duplicates,
    isLoading,
    isAnalyzing,
    analysisProgress,
    updateCompanies,
    analyzeSpecificCompany,
    triggerDeduplicationScan,
    extractCompaniesFromContacts,
    loadCompanies,
    loadDuplicates,
  } = useCompanyIntelligence();

  // Local UI state
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIndustry, setSelectedIndustry] = useState<string>('all');
  const [showBulkEnrichment, setShowBulkEnrichment] = useState(false);
  const [showSmartMerge, setShowSmartMerge] = useState(false);
  const [selectedDuplicate, setSelectedDuplicate] = useState<any>(null);
  const [selectedCompanyIds, setSelectedCompanyIds] = useState<string[]>([]);
  const [panelWidth, setPanelWidth] = useState(384);
  const [showExtractionDialog, setShowExtractionDialog] = useState(false);

  // Computed values
  const filteredCompanies = useMemo(() => {
    if (!Array.isArray(companies)) {
      logger.warn('Companies is not an array:', companies);
      return [];
    }

    return companies.filter((company) => {
      if (!company || typeof company !== 'object') {
        return false;
      }

      const matchesSearch =
        !searchTerm ||
        (company.name &&
          company.name.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (company.domain &&
          company.domain.toLowerCase().includes(searchTerm.toLowerCase()));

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

  // Event handlers
  const handleWidthChange = (width: number) => {
    setPanelWidth(width);
    onWidthChange?.(width);
  };

  const handleMergeDuplicates = (duplicate: any) => {
    setSelectedDuplicate(duplicate);
    setShowSmartMerge(true);
  };

  const handleBulkEnrichment = () => {
    setShowBulkEnrichment(true);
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

  const handleAutoExtract = () => {
    setShowExtractionDialog(true);
  };

  const handleExtractionComplete = async () => {
    setShowExtractionDialog(false);
    await loadCompanies();
    await loadDuplicates();
  };

  // Don't render if not open
  if (!isOpen) return null;

  return (
    <div
      className="fixed top-0 right-0 h-full bg-background border-l border-border shadow-xl z-50 flex flex-col"
      style={{ width: `${panelWidth}px` }}
    >
      {/* Header */}
      <CompanyIntelligencePanelHeader
        onClose={onClose}
        isAnalyzing={isAnalyzing}
        analysisProgress={analysisProgress}
      />

      {/* Actions */}
      <div className="flex-shrink-0 p-4 border-b border-border">
        <CompanyActionButtons
          isAnalyzing={isAnalyzing}
          duplicatesCount={duplicates.length}
          companiesCount={companies.length}
          onUpdateCompanies={updateCompanies}
          onBulkEnrichment={handleBulkEnrichment}
          onMergeDuplicates={() => handleMergeDuplicates(duplicates[0])}
          onScanDuplicates={triggerDeduplicationScan}
          onExtractFromContacts={extractCompaniesFromContacts}
          onAutoExtract={handleAutoExtract}
        />

        <CompanyFilters
          searchTerm={searchTerm}
          selectedIndustry={selectedIndustry}
          industries={industries}
          onSearchChange={setSearchTerm}
          onIndustryChange={setSelectedIndustry}
        />
      </div>

      {/* Stats */}
      <CompanyStatsCard
        totalCompanies={companies.length}
        analyzedCount={analyses.length}
        analyses={analyses}
        industriesCount={industries.length}
      />

      {/* Company List */}
      <div className="flex-1 overflow-auto p-4">
        <CompanyList
          companies={filteredCompanies}
          analyses={analyses}
          isLoading={isLoading}
          onAnalyzeCompany={analyzeSpecificCompany}
        />
      </div>

      {/* Dialogs */}
      <BulkEnrichmentDialog
        isOpen={showBulkEnrichment}
        onClose={() => setShowBulkEnrichment(false)}
        selectedCompanyIds={selectedCompanyIds}
        onEnrichmentComplete={handleEnrichmentComplete}
      />

      <SmartMergeDialog
        isOpen={showSmartMerge}
        onClose={() => setShowSmartMerge(false)}
        duplicateData={selectedDuplicate}
        onMergeComplete={handleMergeComplete}
      />

      <CompanyExtractionDialog
        isOpen={showExtractionDialog}
        onClose={() => setShowExtractionDialog(false)}
        onExtractionComplete={handleExtractionComplete}
      />
    </div>
  );
};

export default CompanyIntelligencePanel;
