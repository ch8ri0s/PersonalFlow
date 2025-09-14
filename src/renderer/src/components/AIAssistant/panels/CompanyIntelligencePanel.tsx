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

      // Use preload API to get all companies via unified KG interface
      const response = await (window as any).api.invoke('kg:query', { 
        query: { entityType: 'company', operation: 'get' } 
      });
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

      // TODO: Implement company duplicate detection via unified KG interface
      // The unified KG interface doesn't yet support 'findDuplicates' operation
      // For now, set to empty array until the feature is implemented
      logger.info('Company duplicate detection not yet available via unified KG interface');
      setDuplicates([]);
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

      // Step 1: Get all companies for bulk processing
      logger.info('🏢 Starting comprehensive company intelligence refresh...');
      const companiesResponse = await (window as any).api.invoke('kg:query', { 
        query: { entityType: 'company', operation: 'get' } 
      });

      if (!companiesResponse.success || !companiesResponse.data) {
        throw new Error('Failed to load companies for processing');
      }

      const companyIds = Array.isArray(companiesResponse.data) 
        ? companiesResponse.data.map((c: any) => c.id).filter(Boolean)
        : [];

      if (companyIds.length === 0) {
        logger.info('No companies found for enrichment');
        setAnalysisProgress(100);
        return;
      }

      // Step 2: Enqueue bulk enrichment job
      logger.info('🚀 Enqueuing bulk enrichment job...', { companyCount: companyIds.length });
      const jobResponse = await (window as any).api.invoke('company:enqueueBulkEnrichment', {
        companyIds,
        options: {
          priority: 3,
          batchSize: 5,
          includeDeduplication: true,
          callbackChannel: 'company-intelligence-progress'
        }
      });

      if (!jobResponse.success) {
        throw new Error(jobResponse.error || 'Failed to enqueue enrichment job');
      }

      const jobId = jobResponse.data;
      logger.info('✅ Enrichment job enqueued:', { jobId });

      // Step 3: Monitor job progress
      await monitorJobProgress(jobId);

      logger.info('🎉 Company intelligence refresh completed successfully');
    } catch (error) {
      logger.error('💥 Error refreshing company intelligence:', { error });
      // Try to reload data anyway
      try {
        await loadCompanies();
        await loadDuplicates();
      } catch (reloadError) {
        logger.error('Failed to reload data after error:', { error: reloadError });
      }
    } finally {
      setIsAnalyzing(false);
      setAnalysisProgress(0);
    }
  };

  const monitorJobProgress = async (jobId: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      const progressHandler = async (progress: any) => {
        logger.info('Job progress update:', progress);
        
        if (progress.jobId === jobId) {
          setAnalysisProgress(Math.min(95, progress.percentage || 0));
          
          if (progress.status === 'completed') {
            setAnalysisProgress(95);
            // Reload data to show results
            await loadCompanies();
            await loadDuplicates();
            setAnalysisProgress(100);
            resolve();
          } else if (progress.status === 'failed') {
            logger.error('Enrichment job failed:', progress.errors);
            reject(new Error(`Job failed: ${progress.errors?.join(', ') || 'Unknown error'}`));
          }
        }
      };

      // Listen for progress updates
      if ((window as any).api.onCompanyIntelligenceProgress) {
        (window as any).api.onCompanyIntelligenceProgress(progressHandler);
      }

      // Poll for status updates as backup
      const pollInterval = setInterval(async () => {
        try {
          const statusResponse = await (window as any).api.invoke('company:getJobStatus', { jobId });
          if (statusResponse.success) {
            await progressHandler(statusResponse.data);
            
            if (statusResponse.data.status === 'completed' || statusResponse.data.status === 'failed') {
              clearInterval(pollInterval);
            }
          }
        } catch (error) {
          logger.warn('Failed to poll job status:', { error: String(error) });
        }
      }, 2000);

      // Timeout after 5 minutes
      setTimeout(() => {
        clearInterval(pollInterval);
        reject(new Error('Job monitoring timeout'));
      }, 300000);
    });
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

  const triggerDeduplicationScan = async () => {
    try {
      setIsAnalyzing(true);
      setAnalysisProgress(5);

      logger.info('🔍 Starting deduplication scan...');
      const jobResponse = await (window as any).api.invoke('company:enqueueDeduplicationScan', {
        options: {
          priority: 4,
          confidenceThreshold: 0.8,
          callbackChannel: 'company-intelligence-progress'
        }
      });

      if (!jobResponse.success) {
        throw new Error(jobResponse.error || 'Failed to enqueue deduplication scan');
      }

      const jobId = jobResponse.data;
      logger.info('✅ Deduplication scan enqueued:', { jobId });

      await monitorJobProgress(jobId);
      logger.info('🎉 Deduplication scan completed');
    } catch (error) {
      logger.error('💥 Error running deduplication scan:', { error });
    } finally {
      setIsAnalyzing(false);
      setAnalysisProgress(0);
    }
  };

  const triggerCompanyExtraction = async () => {
    try {
      setIsAnalyzing(true);
      setAnalysisProgress(5);

      // Get all contact IDs
      logger.info('📧 Starting company extraction from contacts...');
      const contactsResponse = await (window as any).api.invoke('kg:query', {
        query: { entityType: 'contact', operation: 'get' }
      });

      if (!contactsResponse.success || !contactsResponse.data) {
        throw new Error('Failed to load contacts for extraction');
      }

      const contactIds = Array.isArray(contactsResponse.data)
        ? contactsResponse.data.map((c: any) => c.id).filter(Boolean)
        : [];

      if (contactIds.length === 0) {
        logger.info('No contacts found for company extraction');
        setAnalysisProgress(100);
        return;
      }

      const jobResponse = await (window as any).api.invoke('company:enqueueCompanyExtraction', {
        contactIds,
        options: {
          priority: 2,
          batchSize: 10,
          callbackChannel: 'company-intelligence-progress'
        }
      });

      if (!jobResponse.success) {
        throw new Error(jobResponse.error || 'Failed to enqueue company extraction');
      }

      const jobId = jobResponse.data;
      logger.info('✅ Company extraction enqueued:', { jobId });

      await monitorJobProgress(jobId);
      logger.info('🎉 Company extraction completed');
    } catch (error) {
      logger.error('💥 Error running company extraction:', { error });
    } finally {
      setIsAnalyzing(false);
      setAnalysisProgress(0);
    }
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
        return 'bg-green-50 text-green-800';
      case 'moderate':
        return 'bg-yellow-50 text-yellow-800';
      case 'weak':
        return 'bg-red-50 text-red-800';
      default:
        return 'bg-muted text-muted-foreground';
    }
  };

  const getTrendColor = (trend?: string) => {
    switch (trend) {
      case 'growing':
        return 'text-green-600';
      case 'stable':
        return 'text-blue-primary';
      case 'declining':
        return 'text-red-600';
      default:
        return 'text-muted-foreground';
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
      className="fixed top-0 right-0 h-full bg-background border-l border-border shadow-xl z-50 flex flex-col"
      style={{ width: `${panelWidth}px` }}
    >
      {/* Header */}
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

        <div className="flex flex-col gap-3 mb-4">
          {/* Primary Actions */}
          <div className="flex items-center gap-2">
            <Button
              onClick={refreshCompanyIntelligence}
              disabled={isAnalyzing}
              className="flex items-center gap-2"
              size="sm"
            >
              {isAnalyzing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              {isAnalyzing ? 'Processing...' : 'Refresh All'}
            </Button>
            
            <Button
              variant="outline"
              onClick={handleBulkEnrichment}
              disabled={isAnalyzing}
              className="flex items-center gap-2"
              size="sm"
            >
              <Zap className="w-4 h-4" />
              Bulk Enhance
            </Button>

            {duplicates.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleMergeDuplicates(duplicates[0])}
                className="flex items-center gap-2"
                disabled={isAnalyzing}
              >
                <GitMerge className="w-4 h-4" />
                {duplicates.length} Duplicates
              </Button>
            )}
          </div>

          {/* Secondary Actions */}
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => triggerDeduplicationScan()}
              disabled={isAnalyzing}
              className="flex items-center gap-2 text-sm"
            >
              <Search className="w-3 h-3" />
              Scan Duplicates
            </Button>
            
            <Button
              variant="ghost"
              size="sm"
              onClick={() => triggerCompanyExtraction()}
              disabled={isAnalyzing}
              className="flex items-center gap-2 text-sm"
            >
              <Building2 className="w-3 h-3" />
              Extract from Contacts
            </Button>

            <div className="ml-auto text-xs text-muted-foreground">
              {companies.length} companies
            </div>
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
      <div className="flex-shrink-0 p-4 border-b border-border">
        <div className="grid grid-cols-4 gap-4">
          <div className="text-center">
            <div className="text-2xl font-bold text-foreground">
              {companies.length}
            </div>
            <div className="text-xs text-muted-foreground">
              Total Companies
            </div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-blue-primary">
              {analyses.length}
            </div>
            <div className="text-xs text-muted-foreground">
              Analyzed
            </div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-green-600">
              {analyses.filter((a) => a.financialHealth === 'strong').length}
            </div>
            <div className="text-xs text-muted-foreground">
              Strong Health
            </div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-blue-primary">
              {industries.length}
            </div>
            <div className="text-xs text-muted-foreground">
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
          <div className="text-center py-8 text-muted-foreground">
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
                  className="hover:shadow-md transition-shadow cursor-pointer bg-background border border-border"
                >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <h3 className="font-medium text-foreground">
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

                        <div className="grid grid-cols-2 gap-4 text-sm text-muted-foreground">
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
                      <div className="mt-3 p-3 bg-muted rounded-lg">
                        <p className="text-sm text-foreground">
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
