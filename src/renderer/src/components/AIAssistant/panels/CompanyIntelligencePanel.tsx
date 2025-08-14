import React, { useState, useEffect } from 'react';
import { logger } from '../../../utils/logger';
import {
  Building2,
  RefreshCw,
  Globe,
  User,
  DollarSign,
  MapPin,
  TrendingUp,
  Search,
  Loader2,
  ExternalLink,
  BarChart3,
  GitMerge,
  Zap,
  X,
} from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  Badge,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../ui';
import BulkEnrichmentDialog from '../../Company/BulkEnrichmentDialog';
import SmartMergeDialog from '../../Company/SmartMergeDialog';

interface Company {
  id: string;
  name: string;
  domain?: string;
  ceo?: string;
  revenue?: string;
  country?: string;
  stockSymbol?: string;
  industry?: string;
  sector?: string;
  employees?: number;
  founded?: number;
  description?: string;
  lastUpdated?: string;
  confidence?: number;
  sources?: string[];
}

interface CompanyAnalysis {
  company: Company;
  category: string;
  description?: string;
  marketCap?: string;
  competitors?: string[];
  recentNews?: string[];
  financialHealth?: 'strong' | 'moderate' | 'weak';
  growthTrend?: 'growing' | 'stable' | 'declining';
}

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
  const [companies, setCompanies] = useState<Company[]>([]);
  const [analyses, _setAnalyses] = useState<CompanyAnalysis[]>([]);
  const [duplicates, setDuplicates] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIndustry, setSelectedIndustry] = useState<string>('all');
  const [_selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const [showBulkEnrichment, setShowBulkEnrichment] = useState(false);
  const [showSmartMerge, setShowSmartMerge] = useState(false);
  const [selectedDuplicate, setSelectedDuplicate] = useState<any>(null);
  const [selectedCompanyIds, _setSelectedCompanyIds] = useState<string[]>([]);

  useEffect(() => {
    // Debug: log available API methods
    if ((window as any).api) {
      const apiMethods = Object.keys((window as any).api).filter((key) =>
        key.startsWith('company:')
      );
      logger.info('Available company API methods:', apiMethods);
    }

    loadCompanies();
    // Only try to load duplicates if the handler is available
    loadDuplicates().catch(() => {
      // Silently fail - duplicates feature may not be available
      logger.info('Duplicates feature not available');
    });
  }, []);

  const loadCompanies = async () => {
    try {
      setIsLoading(true);

      // Check if API is available
      if (!(window as any).api) {
        throw new Error(
          'Window API not available - app may not be running in Electron context'
        );
      }

      // Use preload API to get all companies
      const response = await (window as any).api['company:getAll']();
      logger.info('Companies response:', response);
      if (response && response.success) {
        // Handle different possible data structures
        let companiesData = [];
        if (Array.isArray(response.data)) {
          companiesData = response.data;
        } else if (response.data && Array.isArray(response.data.data)) {
          // Handle nested data structure
          companiesData = response.data.data;
        } else if (response.data) {
          logger.info('Unexpected data structure:', response.data);
          companiesData = [];
        }
        logger.info('Setting companies data:', companiesData);
        logger.info('Company data analysis:', {
          count: companiesData.length,
          firstCompany: companiesData[0],
          companies: companiesData.map((c: any) => ({
            id: c?.id,
            name: c?.name,
            type: typeof c,
            isValidObject: c && typeof c === 'object',
            hasName: !!c?.name,
          })),
        });
        setCompanies(companiesData);
      } else {
        logger.error('Failed to load companies:', { response });
        setCompanies([]);
      }
    } catch (error) {
      logger.error('Error loading companies:', { error });
      setCompanies([]);
    } finally {
      setIsLoading(false);
    }
  };

  const loadDuplicates = async () => {
    try {
      // Check if API is available
      if (!(window as any).api) {
        throw new Error(
          'Window API not available - app may not be running in Electron context'
        );
      }

      // Check if the specific method exists
      if (typeof (window as any).api['company:findDuplicates'] !== 'function') {
        logger.warn('company:findDuplicates method not available in API');
        setDuplicates([]);
        return;
      }

      const response = await (window as any).api['company:findDuplicates']();
      logger.info('Duplicates response:', response);
      if (response && response.success) {
        const duplicatesData = Array.isArray(response.data)
          ? response.data
          : [];
        setDuplicates(duplicatesData);
      } else {
        logger.error('Failed to load duplicates:', { response });
        setDuplicates([]);
      }
    } catch (error) {
      logger.error('Error loading duplicates:', { error });
      // If duplicates can't be loaded, set to empty array so the rest of the component works
      setDuplicates([]);
    }
  };

  const refreshCompanyIntelligence = async () => {
    try {
      setIsAnalyzing(true);
      setAnalysisProgress(10);

      // Step 1: Extract companies from contact email addresses
      logger.info('🏢 Extracting companies from contact emails...');
      const extractionResponse = await (window as any).api[
        'company:processAllContacts'
      ]();

      if (!extractionResponse.success) {
        throw new Error(
          extractionResponse.error ||
            'Failed to extract companies from contacts'
        );
      }

      // Handle nested response structure
      const actualData =
        extractionResponse.data?.data || extractionResponse.data;
      logger.info('✅ Company extraction completed:', actualData);
      logger.info('📊 Extraction details:', {
        processed: actualData?.processed,
        companiesCreated: actualData?.companiesCreated,
        employmentsCreated: actualData?.employmentsCreated,
        errorCount: actualData?.errors?.length,
        errors: actualData?.errors,
      });
      setAnalysisProgress(50);

      // Step 2: Enhance company information with AI
      logger.info('🤖 Enhancing company information...');
      const enhancementResponse = await (window as any).api[
        'company:bulkEnrichment'
      ]();

      if (enhancementResponse.success) {
        logger.info('✅ Bulk enhancement completed:', enhancementResponse.data);
        setAnalysisProgress(90);

        // Step 3: Reload data to reflect changes
        await loadCompanies();
        await loadDuplicates();
        setAnalysisProgress(100);

        logger.info('🎉 Company intelligence refresh completed successfully');
      } else {
        logger.error('⚠️ Enhancement failed with error:', {
          error: enhancementResponse.error,
        });
        logger.error('Full response:', { response: enhancementResponse });
        // Still reload data even if enhancement had issues
        await loadCompanies();
        await loadDuplicates();
      }
    } catch (error) {
      logger.error('💥 Error refreshing company intelligence:', { error });
      // Try to reload data anyway in case extraction worked but enhancement failed
      try {
        await loadCompanies();
        await loadDuplicates();
      } catch (reloadError) {
        logger.error('Failed to reload data after error:', {
          error: reloadError,
        });
      }
    } finally {
      setIsAnalyzing(false);
      setAnalysisProgress(0);
    }
  };

  const analyzeSpecificCompany = async (company: Company) => {
    try {
      setSelectedCompany(company);
      // Use new enhancement service
      const response = await (window as any).api['company:enhanceWithAI'](
        company.id
      );

      if (response.success) {
        logger.info('Company enhanced:', response.data);

        // Reload companies to get updated data
        await loadCompanies();
      }
    } catch (error) {
      logger.error('Error analyzing specific company:', { error });
    }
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

  const filteredCompanies = React.useMemo(() => {
    if (!Array.isArray(companies)) {
      logger.warn('Companies is not an array:', companies);
      return [];
    }

    logger.info('Filtering companies:', {
      companiesCount: companies.length,
      searchTerm,
      selectedIndustry,
      sampleCompany: companies[0],
    });

    return companies.filter((company) => {
      if (!company || typeof company !== 'object') {
        logger.info('Filtering out non-object company:', company);
        return false;
      }

      // Search filter: if searchTerm is empty, always match
      const matchesSearch =
        !searchTerm ||
        (company.name &&
          company.name.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (company.domain &&
          company.domain.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesIndustry =
        selectedIndustry === 'all' || company.industry === selectedIndustry;

      const passes = matchesSearch && matchesIndustry;

      if (!passes) {
        logger.info('Company filtered out:', {
          name: company.name,
          matchesSearch,
          matchesIndustry,
          searchTerm,
          selectedIndustry,
          hasName: !!company.name,
          hasDomain: !!company.domain,
          industry: company.industry,
        });
      }

      return passes;
    });
  }, [companies, searchTerm, selectedIndustry]);

  const industries = React.useMemo(() => {
    if (!Array.isArray(companies)) return [];
    return [
      ...new Set(companies.map((c) => c?.industry).filter(Boolean) as string[]),
    ];
  }, [companies]);

  const getCompanyAnalysis = (companyId: string) => {
    return analyses.find((a) => a.company.id === companyId);
  };

  const getFinancialHealthColor = (health?: string) => {
    switch (health) {
      case 'strong':
        return 'bg-[var(--color-success-50)] text-[var(--color-success-800)]';
      case 'moderate':
        return 'bg-[var(--color-warning-50)] text-[var(--color-warning-800)]';
      case 'weak':
        return 'bg-[var(--color-error-50)] text-[var(--color-error-800)]';
      default:
        return 'bg-[var(--surface-muted)] text-[var(--color-gray-800)]';
    }
  };

  const getTrendColor = (trend?: string) => {
    switch (trend) {
      case 'growing':
        return 'text-[var(--color-success-600)]';
      case 'stable':
        return 'text-[var(--color-brand-600)]';
      case 'declining':
        return 'text-[var(--color-error-600)]';
      default:
        return 'text-[var(--color-gray-600)]';
    }
  };

  // Panel width state
  const [panelWidth, setPanelWidth] = useState(384); // Default width

  // Handle width changes
  const _handleWidthChange = (width: number) => {
    setPanelWidth(width);
    onWidthChange?.(width);
  };

  // Don't render if not open
  if (!isOpen) return null;

  return (
    <div
      className="fixed top-0 right-0 h-full bg-[var(--surface-default)] border-l border-[var(--border-default)] shadow-xl z-50 flex flex-col"
      style={{ width: `${panelWidth}px` }}
    >
      {/* Header */}
      <div className="flex-shrink-0 p-4 border-b border-[var(--border-default)]">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] flex items-center gap-2">
              <Building2 className="w-5 h-5" />
              Company Intelligence
            </h2>
            <p className="text-sm text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)]">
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

        <div className="flex items-center gap-2 mb-4">
          {duplicates.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleMergeDuplicates(duplicates[0])}
              className="flex items-center gap-2"
            >
              <GitMerge className="w-4 h-4" />
              {duplicates.length} Duplicates
            </Button>
          )}
          <Button
            variant="outline"
            onClick={handleBulkEnrichment}
            className="flex items-center gap-2"
          >
            <Zap className="w-4 h-4" />
            Bulk Enhance
          </Button>
          <Button
            onClick={refreshCompanyIntelligence}
            disabled={isAnalyzing}
            className="flex items-center gap-2"
          >
            {isAnalyzing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            {isAnalyzing ? 'Analyzing...' : 'Refresh All'}
          </Button>
        </div>

        {/* Analysis Progress */}
        {isAnalyzing && (
          <div className="mb-4">
            <div className="flex items-center justify-between text-sm mb-1">
              <span className="text-[var(--color-gray-600)]">AI Analysis Progress</span>
              <span className="text-[var(--color-gray-900)]">{analysisProgress}%</span>
            </div>
            <div className="w-full bg-[var(--color-gray-200)] rounded-full h-2">
              <div
                className="bg-[var(--color-brand-600)] h-2 rounded-full transition-all duration-300"
                style={{ width: `${analysisProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="flex gap-3">
          <div className="flex-1">
            <Input
              placeholder="Search companies..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full"
            />
          </div>
          <Select value={selectedIndustry} onValueChange={setSelectedIndustry}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Industry" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Industries</SelectItem>
              {industries.map((industry) => (
                <SelectItem key={industry} value={industry}>
                  {industry}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Stats Summary */}
      <div className="flex-shrink-0 p-4 border-b border-[var(--border-default)]">
        <div className="grid grid-cols-4 gap-4">
          <div className="text-center">
            <div className="text-2xl font-bold text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
              {companies.length}
            </div>
            <div className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)]">
              Total Companies
            </div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-[var(--color-brand-600)]">
              {analyses.length}
            </div>
            <div className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)]">
              Analyzed
            </div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-[var(--color-success-600)]">
              {analyses.filter((a) => a.financialHealth === 'strong').length}
            </div>
            <div className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)]">
              Strong Health
            </div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-[var(--color-brand-600)]">
              {industries.length}
            </div>
            <div className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)]">
              Industries
            </div>
          </div>
        </div>
      </div>

      {/* Company List */}
      <div className="flex-1 overflow-auto p-4">
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin mr-2" />
            Loading companies...
          </div>
        ) : filteredCompanies.length === 0 ? (
          <div className="text-center py-8 text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)]">
            <Building2 className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>No companies found</p>
            <p className="text-xs">
              Companies are automatically extracted from your contacts
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredCompanies.map((company) => {
              const analysis = getCompanyAnalysis(company.id);
              return (
                <Card
                  key={company.id}
                  className="hover:shadow-md transition-shadow cursor-pointer bg-[var(--surface-default)] border border-[var(--border-default)]"
                >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <h3 className="font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                            {company.name}
                          </h3>
                          {analysis && (
                            <Badge
                              className={getFinancialHealthColor(
                                analysis.financialHealth
                              )}
                            >
                              {analysis.financialHealth}
                            </Badge>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-4 text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-300)]">
                          {company.domain && (
                            <div className="flex items-center gap-1">
                              <Globe className="w-3 h-3" />
                              <span className="truncate">{company.domain}</span>
                            </div>
                          )}
                          {company.ceo && (
                            <div className="flex items-center gap-1">
                              <User className="w-3 h-3" />
                              <span className="truncate">{company.ceo}</span>
                            </div>
                          )}
                          {company.revenue && (
                            <div className="flex items-center gap-1">
                              <DollarSign className="w-3 h-3" />
                              <span className="truncate">
                                {company.revenue}
                              </span>
                            </div>
                          )}
                          {company.country && (
                            <div className="flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              <span className="truncate">
                                {company.country}
                              </span>
                            </div>
                          )}
                          {company.stockSymbol && (
                            <div className="flex items-center gap-1">
                              <TrendingUp
                                className={`w-3 h-3 ${getTrendColor(analysis?.growthTrend)}`}
                              />
                              <span className="truncate">
                                {company.stockSymbol}
                              </span>
                            </div>
                          )}
                          {company.industry && (
                            <div className="flex items-center gap-1">
                              <BarChart3 className="w-3 h-3" />
                              <span className="truncate">
                                {company.industry}
                              </span>
                            </div>
                          )}
                        </div>

                        {analysis?.category && (
                          <div className="mt-2">
                            <Badge variant="outline" className="text-xs">
                              {analysis.category}
                            </Badge>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 ml-4">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => analyzeSpecificCompany(company)}
                          className="flex items-center gap-1"
                        >
                          <Search className="w-3 h-3" />
                          Analyze
                        </Button>

                        {company.domain && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              window.open(`https://${company.domain}`, '_blank')
                            }
                            className="flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {analysis?.description && (
                      <div className="mt-3 p-3 bg-[var(--surface-muted)] rounded-lg">
                        <p className="text-sm text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]">
                          {analysis.description}
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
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
    </div>
  );
};

export default CompanyIntelligencePanel;
