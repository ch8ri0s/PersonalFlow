// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Briefcase } from 'lucide-react';
import { Avatar, AvatarFallback } from '../../ui';
import { DetailPageHeader, EntityCard } from '../DetailPage/DetailPageHeader';
import { buildCompanyDetailHeaderActions } from './companyDetailHeaderActions';
import type { Company } from '../../types/domain/company';

interface CompanyDetailViewHeaderProps {
  company: Company;
  setCompany: React.Dispatch<React.SetStateAction<Company | null>>;
  isAddTagDialogOpen: boolean;
  setIsAddTagDialogOpen: (open: boolean) => void;
  onBack: () => void;
  onAddNote: () => void;
  onEdit?: () => void;
  onRequestDelete: () => void;
  onAddTag: () => void;
  navigateToPrevious: () => void;
  navigateToNext: () => void;
  hasPrevious: boolean;
  hasNext: boolean;
  currentPosition?: number;
  totalItems?: number;
}

const getInitials = (name: string): string =>
  name
    .split(' ')
    .map((word) => word[0])
    .join('')
    .toUpperCase()
    .substring(0, 2);

export const CompanyDetailViewHeader: React.FC<
  CompanyDetailViewHeaderProps
> = ({
  company,
  setCompany,
  isAddTagDialogOpen,
  setIsAddTagDialogOpen,
  onBack,
  onAddNote,
  onEdit,
  onRequestDelete,
  onAddTag,
  navigateToPrevious,
  navigateToNext,
  hasPrevious,
  hasNext,
  currentPosition,
  totalItems,
}) => {
  const { t } = useTranslation();

  const subtitle = company.industry ? (
    <>
      <Briefcase className="h-4 w-4" />
      {company.industry}
    </>
  ) : undefined;

  const companyTags = [company.type, company.size].filter(Boolean) as string[];

  const actions = buildCompanyDetailHeaderActions({
    t,
    company,
    setCompany,
    isAddTagDialogOpen,
    setIsAddTagDialogOpen,
    onAddNote,
    onEdit,
    onRequestDelete,
    onAddTag,
  });

  return (
    <DetailPageHeader
      backLabel={t('companies.backToCompanies')}
      onBack={onBack}
      actions={actions}
      onPrevious={navigateToPrevious}
      onNext={navigateToNext}
      hasPrevious={hasPrevious}
      hasNext={hasNext}
      currentPosition={currentPosition}
      totalItems={totalItems}
      data-testid="company-detail-header"
    >
      <EntityCard
        avatar={
          <Avatar className="h-16 w-16" data-testid="company-avatar">
            <AvatarFallback
              className="text-lg bg-muted"
              data-testid="company-avatar-fallback"
            >
              {getInitials(company.name)}
            </AvatarFallback>
          </Avatar>
        }
        name={company.name}
        status="active"
        subtitle={subtitle}
        tags={companyTags.length > 0 ? companyTags : undefined}
        data-testid="company-entity-card"
      />
    </DetailPageHeader>
  );
};
