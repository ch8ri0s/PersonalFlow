import React, { useState, useEffect } from 'react';
import { Brain } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';

interface CompanyIntelligence {
  id: string;
  name: string;
  industry?: string;
  overallScore: number;
}

interface CompanyIntelligenceHubProps {
  onCompanySelect: (companyId: string) => void;
  onCompanyEnhance: (companyId: string) => void;
}

const CompanyIntelligenceHub: React.FC<CompanyIntelligenceHubProps> = ({
  onCompanySelect,
  onCompanyEnhance
}) => {
  const [companies, setCompanies] = useState<CompanyIntelligence[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setTimeout(() => {
      setCompanies([
        {
          id: '1',
          name: 'TechCorp Solutions',
          industry: 'Technology',
          overallScore: 87
        }
      ]);
      setLoading(false);
    }, 1000);
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Brain className="h-6 w-6 animate-pulse text-muted-foreground mr-2" />
        <span>Loading intelligence data...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold flex items-center gap-2">
        <Brain className="h-6 w-6" />
        Company Intelligence Hub
