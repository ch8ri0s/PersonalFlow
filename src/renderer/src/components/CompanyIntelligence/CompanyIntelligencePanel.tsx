import React, { useState, useEffect } from 'react';
// CompanyAnalysis interface defined below with Company interface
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
  Filter,
  BarChart3,
  Users,
  Calendar
} from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/card';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';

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

const CompanyIntelligencePanel: React.FC = () => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [analyses, setAnalyses] = useState<CompanyAnalysis[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIndustry, setSelectedIndustry] = useState<string>('all');
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [analysisProgress, setAnalysisProgress] = useState(0);

  useEffect(() => {
    loadCompanies();
  }, []);

  const loadCompanies = async () => {
    try {
      setIsLoading(true);
      const api = window.api as any;
      
      // Get companies from contact database
      const response = await api.invoke('company:getAllCompanies');
      if (response.success) {
        setCompanies(response.data || []);
      }
    } catch (error) {
      console.error('Error loading companies:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const refreshCompanyIntelligence = async () => {
    try {
      setIsAnalyzing(true);
      setAnalysisProgress(0);
      
      const api = window.api as any;
      const totalCompanies = companies.length;
      
      // Analyze companies in batches to avoid overwhelming the LLM
      const batchSize = 5;
      const newAnalyses: CompanyAnalysis[] = [];
      
      for (let i = 0; i < companies.length; i += batchSize) {
        const batch = companies.slice(i, i + batchSize);
        
        // Process each company in the batch
        for (const company of batch) {
          try {
            console.log(`🏢 Analyzing company: ${company.name}`);
            
            // Call AI service to analyze company
            const analysisResponse = await api.invoke('ai:analyzeCompany', {
              companyName: company.name,
              domain: company.domain,
              existingData: company
            });
            
            if (analysisResponse.success) {
              newAnalyses.push(analysisResponse.data);
              
              // TODO: Update company data if enhanced
              // Note: company:update handler needs to be implemented
              if (analysisResponse.data.enhancedCompanyData) {
                console.log('Enhanced company data available:', analysisResponse.data.enhancedCompanyData);
                // await api.invoke('company:update', {
                //   id: company.id,
                //   ...analysisResponse.data.enhancedCompanyData
                // });
              }
            }
            
            // Update progress
            setAnalysisProgress(Math.round(((i + newAnalyses.length) / totalCompanies) * 100));
            
          } catch (error) {
            console.error(`Error analyzing company ${company.name}:`, error);
          }
        }
        
        // Small delay between batches to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      
      setAnalyses(newAnalyses);
      setAnalysisProgress(100);
      
      // Reload companies to get updated data
      await loadCompanies();
      
    } catch (error) {
      console.error('Error refreshing company intelligence:', error);
    } finally {
      setIsAnalyzing(false);
      setAnalysisProgress(0);
    }
  };

  const analyzeSpecificCompany = async (company: Company) => {
    try {
      setSelectedCompany(company);
      const api = window.api as any;
      
      const response = await api.invoke('ai:analyzeCompanyDetailed', {
        companyName: company.name,
        domain: company.domain,
        existingData: company
      });
      
      if (response.success) {
        // Update the analyses state with detailed analysis
        setAnalyses(prev => {
          const existing = prev.find(a => a.company.id === company.id);
          if (existing) {
            return prev.map(a => a.company.id === company.id ? response.data : a);
          } else {
            return [...prev, response.data];
          }
        });
      }
    } catch (error) {
      console.error('Error analyzing specific company:', error);
    }
  };

  const filteredCompanies = companies.filter(company => {
    const matchesSearch = company.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         company.domain?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesIndustry = selectedIndustry === 'all' || company.industry === selectedIndustry;
    return matchesSearch && matchesIndustry;
  });

  const industries = [...new Set(companies.map(c => c.industry).filter(Boolean) as string[])];

  const getCompanyAnalysis = (companyId: string) => {
    return analyses.find(a => a.company.id === companyId);
  };

  const getFinancialHealthColor = (health?: string) => {
    switch (health) {
      case 'strong': return 'bg-green-100 text-green-800';
      case 'moderate': return 'bg-yellow-100 text-yellow-800';
      case 'weak': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getTrendColor = (trend?: string) => {
    switch (trend) {
      case 'growing': return 'text-green-600';
      case 'stable': return 'text-blue-600';
      case 'declining': return 'text-red-600';
      default: return 'text-gray-600';
    }
  };

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="flex-shrink-0 p-4 border-b border-gray-200">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
              <Building2 className="w-5 h-5" />
              Company Intelligence
            </h2>
            <p className="text-sm text-gray-500">AI-powered company analysis and insights</p>
          </div>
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
              <span className="text-gray-600">AI Analysis Progress</span>
              <span className="text-gray-900">{analysisProgress}%</span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2">
              <div 
                className="bg-blue-600 h-2 rounded-full transition-all duration-300"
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
              {industries.map(industry => (
                <SelectItem key={industry} value={industry}>{industry}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Stats Summary */}
      <div className="flex-shrink-0 p-4 border-b border-gray-100">
        <div className="grid grid-cols-4 gap-4">
          <div className="text-center">
            <div className="text-2xl font-bold text-gray-900">{companies.length}</div>
            <div className="text-xs text-gray-500">Total Companies</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-blue-600">{analyses.length}</div>
            <div className="text-xs text-gray-500">Analyzed</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-green-600">
              {analyses.filter(a => a.financialHealth === 'strong').length}
            </div>
            <div className="text-xs text-gray-500">Strong Health</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-purple-600">
              {industries.length}
            </div>
            <div className="text-xs text-gray-500">Industries</div>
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
          <div className="text-center py-8 text-gray-500">
            <Building2 className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>No companies found</p>
            <p className="text-xs">Companies are automatically extracted from your contacts</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredCompanies.map((company) => {
              const analysis = getCompanyAnalysis(company.id);
              return (
                <Card key={company.id} className="hover:shadow-md transition-shadow cursor-pointer">
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <h3 className="font-medium text-gray-900">{company.name}</h3>
                          {analysis && (
                            <Badge className={getFinancialHealthColor(analysis.financialHealth)}>
                              {analysis.financialHealth}
                            </Badge>
                          )}
                        </div>
                        
                        <div className="grid grid-cols-2 gap-4 text-sm text-gray-600">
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
                              <span className="truncate">{company.revenue}</span>
                            </div>
                          )}
                          {company.country && (
                            <div className="flex items-center gap-1">
                              <MapPin className="w-3 h-3" />
                              <span className="truncate">{company.country}</span>
                            </div>
                          )}
                          {company.stockSymbol && (
                            <div className="flex items-center gap-1">
                              <TrendingUp className={`w-3 h-3 ${getTrendColor(analysis?.growthTrend)}`} />
                              <span className="truncate">{company.stockSymbol}</span>
                            </div>
                          )}
                          {company.industry && (
                            <div className="flex items-center gap-1">
                              <BarChart3 className="w-3 h-3" />
                              <span className="truncate">{company.industry}</span>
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
                            onClick={() => window.open(`https://${company.domain}`, '_blank')}
                            className="flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {analysis?.description && (
                      <div className="mt-3 p-3 bg-gray-50 rounded-lg">
                        <p className="text-sm text-gray-700">{analysis.description}</p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default CompanyIntelligencePanel;