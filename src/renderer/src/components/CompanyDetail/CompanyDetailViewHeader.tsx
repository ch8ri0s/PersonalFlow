// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Edit,
  Trash2,
  FileText,
  Tag as TagIcon,
  Briefcase,
} from 'lucide-react';
import { Avatar, AvatarFallback, Button } from '../../ui';
import { DetailPageHeader, EntityCard } from '../DetailPage/DetailPageHeader';
import { AddTagDialog } from '../ContactDetail/components/AddTagDialog';
import type { Company } from '../../types/domain/company';

interface CompanyDetailViewHeaderProps {
  company: Company;
  setCompany: React.Dispatch<React.SetStateAction<Company | null>>;
  isAddTagDialogOpen: boolean;
  setIsAddTagDialogOpen: (open: boolean) => void;
  onBack: () => void;
  onAddNote: () => void;
  onEdit: () => void;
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

  const actions = [
    {
      label: t('companies.addNote'),
      icon: <FileText className="mr-2 h-4 w-4" />,
      onClick: onAddNote,
      'data-testid': 'company-add-note-button',
    },
    {
      label: t('contacts.addTag'),
      icon: <TagIcon className="mr-2 h-4 w-4" />,
      onClick: onAddTag,
      'data-testid': 'company-add-tag-button',
      render: () => (
        <AddTagDialog
          open={isAddTagDialogOpen}
          onOpenChange={setIsAddTagDialogOpen}
          entityId={company.id}
          currentTags={company.tags || []}
          onTagsUpdated={(newTags) => {
            setCompany((prev) => (prev ? { ...prev, tags: newTags } : prev));
          }}
          t={t}
          trigger={
            <Button
              variant="outline"
              size="sm"
              data-testid="company-add-tag-button"
            >
              <TagIcon className="mr-2 h-4 w-4" />
              {t('contacts.addTag')}
            </Button>
          }
        />
      ),
    },
    {
      label: t('common.delete'),
      icon: <Trash2 className="mr-2 h-4 w-4" />,
      onClick: onRequestDelete,
      variant: 'outline' as const,
      className: 'text-destructive hover:text-destructive',
      'data-testid': 'company-delete-button',
    },
    {
      label: t('companies.editCompany'),
      icon: <Edit className="mr-2 h-4 w-4" />,
      onClick: onEdit,
      'data-testid': 'company-edit-button',
    },
  ];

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
