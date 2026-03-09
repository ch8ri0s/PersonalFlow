// SPDX-License-Identifier: EUPL-1.2
/**
 * Company Detail Header Component
 * Handles navigation, title, and header actions
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';

interface Company {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  location?: string;
  contact_count: number;
}

interface CompanyDetailHeaderProps {
  company: Company;
  currentCompanyIndex: number;
  totalCompanies: number;
  onNavigateCompany: (direction: 'prev' | 'next') => void;
  isNavigationDisabled: boolean;
}

export const CompanyDetailHeader: React.FC<CompanyDetailHeaderProps> = ({
  company,
  currentCompanyIndex,
  totalCompanies,
  onNavigateCompany,
  isNavigationDisabled,
}) => {
  const { t } = useTranslation();

  const handlePrevCompany = () => {
    if (!isNavigationDisabled && currentCompanyIndex > 0) {
      onNavigateCompany('prev');
    }
  };

  const handleNextCompany = () => {
    if (!isNavigationDisabled && currentCompanyIndex < totalCompanies - 1) {
      onNavigateCompany('next');
    }
  };

  return (
    <div className="p-4 bg-background">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Link
            to="/companies"
            className="text-muted-foreground hover:bg-action-accent p-1 rounded-md transition-colors"
            title={t('companies.backToCompanies')}
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h1 className="text-[15px] font-medium text-foreground">
            {company.name || t('companies.unnamed')}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {/* Company Navigation as bare chevrons */}
          <span
            role="button"
            aria-label={t('companies.previousCompany')}
            onClick={handlePrevCompany}
            className={`inline-flex items-center justify-center p-1 text-muted-foreground hover:text-action-primary transition-colors ${
              isNavigationDisabled || currentCompanyIndex <= 0
                ? 'opacity-30 pointer-events-none'
                : 'cursor-pointer'
            }`}
            title={t('companies.previousCompany')}
          >
            <ChevronLeft className="h-5 w-5" />
          </span>

          {currentCompanyIndex >= 0 && totalCompanies > 0 ? (
            <span className="text-xs text-muted-foreground">
              {currentCompanyIndex + 1} / {totalCompanies}
            </span>
          ) : (
            <span className="text-xs text-error-600">Not in list</span>
          )}

          <span
            role="button"
            aria-label={t('companies.nextCompany')}
            onClick={handleNextCompany}
            className={`inline-flex items-center justify-center p-1 text-muted-foreground hover:text-action-primary transition-colors ${
              isNavigationDisabled || currentCompanyIndex >= totalCompanies - 1
                ? 'opacity-30 pointer-events-none'
                : 'cursor-pointer'
            }`}
            title={t('companies.nextCompany')}
          >
            <ChevronRight className="h-5 w-5" />
          </span>
        </div>
      </div>
    </div>
  );
};

export default CompanyDetailHeader;
