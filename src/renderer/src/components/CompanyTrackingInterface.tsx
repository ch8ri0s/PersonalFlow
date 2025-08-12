import React, { useState, useEffect } from 'react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Loader2, Building2, Users, TrendingUp, Zap, AlertCircle, CheckCircle, ArrowLeft } from 'lucide-react';
import { VirtualizedCompaniesTable } from './VirtualizedCompaniesTable';
import { useTranslation } from '../hooks/useTranslation';
import { logger } from '../utils/logger';

interface CompanyStats {
  totalCompanies: number;
  totalEmployments: number;
  sectorBreakdown: Array<{
    industry: string;
    sector: string;
    count: number;
  }>;
}

interface ProcessingResults {
  processed: number;
  companiesCreated: number;
  employmentsCreated: number;
  errors: string[];
}

interface Company {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  website?: string;
  location?: string;
  contact_count: number;
  created_at: string;
  updated_at: string;
}

type ViewMode = 'overview' | 'table';

const CompanyTrackingInterface: React.FC = () => {
  const { tCompanies, tCommon } = useTranslation();
  const [viewMode, setViewMode] = useState<ViewMode>('overview');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isClusteringAI, setIsClusteringAI] = useState(false);
  const [results, setResults] = useState<ProcessingResults | null>(null);
  const [stats, setStats] = useState<CompanyStats | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [isLoadingCompanies, setIsLoadingCompanies] = useState(false);
  const [companiesError, setCompaniesError] = useState<string | null>(null);

  const addLog = (message: string) => {
    setLogs(prev => [...prev.slice(-9), `${new Date().toLocaleTimeString()}: ${message}`]);
  };

  // Load initial stats
  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    try {
      if (window.api && window.api.invoke) {
        const statsData = await window.api.invoke('company:getStats');
        setStats(statsData);
      }
    } catch (error) {
      logger.error('Failed to load company stats:', { error });
      addLog(`Failed to load stats: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const loadCompanies = async () => {
    setIsLoadingCompanies(true);
    setCompaniesError(null);
    try {
      if (window.api && window.api.invoke) {
        const companiesData = await window.api.invoke('company:getAllCompanies');
        setCompanies(companiesData);
      }
    } catch (error) {
      logger.error('Failed to load companies:', { error });
      setCompaniesError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsLoadingCompanies(false);
    }
  };

  const handleViewCompaniesTable = () => {
    setViewMode('table');
    loadCompanies();
  };

  const handleBackToOverview = () => {
    setViewMode('overview');
  };

  const handleProcessContacts = async () => {
    setIsProcessing(true);
    addLog('Starting contact processing for company extraction...');
    
    try {
      if (!window.api || !window.api.invoke) {
        throw new Error('Electron API not available');
      }

      const result = await window.api.invoke('company:processAllContacts');
      setResults(result);
      addLog(`Processing completed: ${result.companiesCreated} companies created, ${result.employmentsCreated} employment records`);
      
      // Reload stats after processing
      await loadStats();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      addLog(`Error: ${errorMessage}`);
      logger.error('Company processing error:', { error });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleClusterSectors = async () => {
    setIsClusteringAI(true);
    addLog('Starting AI-powered sector clustering...');
    
    try {
      if (!window.api || !window.api.invoke) {
        throw new Error('Electron API not available');
      }

      const result = await window.api.invoke('company:clusterSectors');
      addLog(`AI clustering completed: ${result.clustered || 0} companies clustered into sectors`);
      
      // Reload stats after clustering
      await loadStats();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      addLog(`Error: ${errorMessage}`);
      logger.error('AI clustering error:', { error });
    } finally {
      setIsClusteringAI(false);
    }
  };

  const handleTrackByDomain = async (email: string) => {
    try {
      if (!window.api || !window.api.invoke) {
        throw new Error('Electron API not available');
      }

      const result = await window.api.invoke('company:trackByDomain', email);
      addLog(`Domain tracking: ${result.success ? 'Success' : 'Failed'} for ${email}`);
      
      if (result.success) {
        await loadStats();
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      addLog(`Domain tracking error: ${errorMessage}`);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="space-y-2">
        {viewMode === 'table' && (
          <Button
            variant="ghost"
            onClick={handleBackToOverview}
            className="mb-4 flex items-center gap-2 text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="w-4 h-4" />
            {tCompanies('backToOverview')}
          </Button>
        )}
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-3">
          <Building2 className="w-8 h-8 text-blue-600 dark:text-blue-400" />
          {viewMode === 'table' ? tCompanies('tableTitle') : tCompanies('title')}
        </h1>
        <p className="text-muted-foreground text-lg">
          {viewMode === 'table' 
            ? tCompanies('tableDescription')
            : tCompanies('description')
          }
        </p>
      </div>

      {viewMode === 'table' ? (
        // Table View
        <VirtualizedCompaniesTable
          companies={companies}
          isLoading={isLoadingCompanies}
          error={companiesError}
          onRetry={loadCompanies}
        />
      ) : (
        // Overview Content
        <>
          {/* Stats Overview */}
          {viewMode === 'overview' && (
            <div className="grid gap-6 md:grid-cols-3 mb-8">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{tCompanies('totalCompanies')}</CardTitle>
                  <Building2 className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{stats?.totalCompanies || 0}</div>
                </CardContent>
              </Card>
              
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{tCompanies('totalEmployments')}</CardTitle>
                  <Users className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">{stats?.totalEmployments || 0}</div>
                </CardContent>
              </Card>
              
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{tCompanies('sectorBreakdown')}</CardTitle>
                  <TrendingUp className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">
                    {stats?.sectorBreakdown?.length || 0} {tCompanies('sectors')}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Quick Actions */}
          {viewMode === 'overview' && (
            <Card className="mb-8">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Zap className="w-5 h-5 text-yellow-600 dark:text-yellow-400" />
                  {tCompanies('quickActions')}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Button
                    onClick={handleProcessContacts}
                    disabled={isProcessing}
                    className="h-auto p-4 flex flex-col items-start space-y-2"
                    variant="outline"
                  >
                    <div className="flex items-center gap-2 w-full">
                      {isProcessing ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Zap className="w-4 h-4" />
                      )}
                      <span className="font-medium">{tCompanies('processContacts')}</span>
                    </div>
                    <p className="text-sm text-muted-foreground text-left">
                      {tCompanies('processContactsDescription')}
                    </p>
                  </Button>
                  
                  <Button
                    onClick={handleViewCompaniesTable}
                    className="h-auto p-4 flex flex-col items-start space-y-2"
                    variant="outline"
                  >
                    <div className="flex items-center gap-2 w-full">
                      <Building2 className="w-4 h-4" />
                      <span className="font-medium">{tCompanies('viewCompaniesTable')}</span>
                    </div>
                    <p className="text-sm text-muted-foreground text-left">
                      {tCompanies('viewCompaniesTableDescription')}
                    </p>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Main Actions */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Zap className="w-5 h-5 text-yellow-600 dark:text-yellow-400" />
                AI-Powered Company Processing
              </CardTitle>
              <CardDescription>
                Extract company information from contact email domains and organize them using artificial intelligence.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Button
                  onClick={handleProcessContacts}
                  disabled={isProcessing}
                  size="lg"
                  className="h-auto p-4 flex flex-col items-start gap-2"
                >
                  {isProcessing ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Building2 className="w-5 h-5" />
                  )}
                  <div className="text-left">
                    <div className="font-semibold">
                      {isProcessing ? 'Processing Contacts...' : 'Process All Contacts'}
                    </div>
                    <div className="text-sm opacity-90 font-normal">
                      Extract companies from email domains
                    </div>
                  </div>
                </Button>

                <Button
                  onClick={handleClusterSectors}
                  disabled={isClusteringAI}
                  variant="outline"
                  size="lg"
                  className="h-auto p-4 flex flex-col items-start gap-2"
                >
                  {isClusteringAI ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <TrendingUp className="w-5 h-5" />
                  )}
                  <div className="text-left">
                    <div className="font-semibold">
                      {isClusteringAI ? 'AI Clustering...' : 'Cluster Sectors with AI'}
                    </div>
                    <div className="text-sm opacity-70 font-normal">
                      Organize companies by industry using AI
                    </div>
                  </div>
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Results */}
          {results && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-400" />
                  Processing Results
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="text-center">
                    <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">{results.processed}</div>
                    <div className="text-sm text-muted-foreground">Contacts Processed</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-green-600 dark:text-green-400">{results.companiesCreated}</div>
                    <div className="text-sm text-muted-foreground">Companies Created</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-purple-600 dark:text-purple-400">{results.employmentsCreated}</div>
                    <div className="text-sm text-muted-foreground">Employment Records</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold text-red-600 dark:text-red-400">{results.errors.length}</div>
                    <div className="text-sm text-muted-foreground">Errors</div>
                  </div>
                </div>
                
                {results.errors.length > 0 && (
                  <div className="mt-4">
                    <h4 className="font-medium text-red-600 dark:text-red-400 mb-2 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4" />
                      Processing Errors:
                    </h4>
                    <div className="space-y-1">
                      {results.errors.slice(0, 5).map((error, index) => (
                        <div key={index} className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 p-2 rounded border border-red-200 dark:border-red-800">
                          {error}
                        </div>
                      ))}
                      {results.errors.length > 5 && (
                        <div className="text-sm text-muted-foreground">
                          ... and {results.errors.length - 5} more errors
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Industry Breakdown */}
          {stats && stats.sectorBreakdown && stats.sectorBreakdown.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Industry Breakdown</CardTitle>
                <CardDescription>
                  Companies organized by industry and sector
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {stats.sectorBreakdown.slice(0, 10).map((item, index) => (
                    <div key={index} className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <Badge variant="outline">{item.industry}</Badge>
                        {item.sector && (
                          <span className="text-sm text-muted-foreground">→ {item.sector}</span>
                        )}
                      </div>
                      <div className="text-sm font-medium">{item.count} companies</div>
                    </div>
                  ))}
                  {stats.sectorBreakdown.length > 10 && (
                    <div className="text-sm text-muted-foreground text-center pt-2">
                      ... and {stats.sectorBreakdown.length - 10} more industries
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Activity Log */}
          {logs.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Activity Log</CardTitle>
                <CardDescription>
                  Real-time processing updates
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="bg-gray-900 dark:bg-gray-950 text-green-400 dark:text-green-300 p-4 rounded-lg font-mono text-sm max-h-48 overflow-y-auto space-y-1 border border-gray-700 dark:border-gray-600">
                  {logs.map((log, index) => (
                    <div key={index} className="flex">
                      <span className="text-gray-500 dark:text-gray-400 mr-2">$</span>
                      <span>{log}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
};

export default CompanyTrackingInterface; 