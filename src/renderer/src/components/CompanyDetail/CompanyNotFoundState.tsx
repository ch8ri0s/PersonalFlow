// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Building2 } from 'lucide-react';
import { Button } from '../../ui';

interface CompanyNotFoundStateProps {
  onBack: () => void;
}

export const CompanyNotFoundState: React.FC<CompanyNotFoundStateProps> = ({
  onBack,
}) => {
  const { t } = useTranslation();
  return (
    <div
      className="flex flex-col items-center justify-center h-96 space-y-4"
      role="alert"
      data-testid="company-detail-not-found"
    >
      <Building2
        className="h-12 w-12 text-muted-foreground"
        aria-hidden="true"
      />
      <div className="text-muted-foreground">{t('companies.notFound')}</div>
      <Button
        onClick={onBack}
        variant="outline"
        aria-label={t('accessibility.goBackToCompanies')}
        data-testid="company-back-button"
      >
        <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
        {t('companies.backToCompanies')}
      </Button>
    </div>
  );
};
