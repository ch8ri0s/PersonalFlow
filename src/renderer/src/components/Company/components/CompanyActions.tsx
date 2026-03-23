// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Search, ExternalLink } from 'lucide-react';
import { Button } from '../../../ui';
import { useTranslation } from '../../../hooks';

interface Company {
  id: string;
  name: string;
  domain?: string;
}

interface CompanyActionsProps {
  company: Company;
  onAnalyze: (company: Company) => void;
}

export const CompanyActions: React.FC<CompanyActionsProps> = ({
  company,
  onAnalyze,
}) => {
  const { tCompanies } = useTranslation();

  return (
    <div className="flex items-center gap-2 ml-4">
      <Button
        data-testid={`company-card-analyze-${company.id}`}
        variant="outline"
        size="sm"
        onClick={() => onAnalyze(company)}
        className="flex items-center gap-1"
      >
        <Search className="w-3 h-3" />
        {tCompanies('analyze')}
      </Button>

      {company.domain && (
        <Button
          data-testid={`company-card-website-${company.id}`}
          variant="ghost"
          size="sm"
          onClick={() => window.open(`https://${company.domain}`, '_blank')}
          className="flex items-center gap-1"
        >
          <ExternalLink className="w-3 h-3" />
        </Button>
      )}
    </div>
  );
};
