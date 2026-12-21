// SPDX-License-Identifier: EUPL-1.2
/**
 * Builds the action buttons for the company detail page header.
 *
 * Extracted from `CompanyDetailViewHeader.tsx` (Story 72.1) so the header
 * component stays within its component-size baseline while gaining the
 * "Keep private from AI assistants" control. A plain builder, like
 * `ContactDetail/contactDetailHeaderActions.tsx`: `DetailPageHeader` takes
 * actions as data.
 */
import type React from 'react';
import { Edit, Trash2, FileText, Tag as TagIcon } from 'lucide-react';
import { Button } from '../../ui';
import type { DetailPageHeaderAction } from '../DetailPage/DetailPageHeader';
import { AddTagDialog } from '../ContactDetail/components/AddTagDialog';
import { buildSensitivityAction } from '../privacy/buildSensitivityAction';
import type { Company } from '../../types/domain/company';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export interface CompanyDetailHeaderActionsOptions {
  t: Translate;
  company: Company;
  setCompany: React.Dispatch<React.SetStateAction<Company | null>>;
  isAddTagDialogOpen: boolean;
  setIsAddTagDialogOpen: (open: boolean) => void;
  onAddNote: () => void;
  /** Omitted until company editing exists: no button is better than a stub. */
  onEdit?: () => void;
  onRequestDelete: () => void;
  onAddTag: () => void;
}

export const buildCompanyDetailHeaderActions = ({
  t,
  company,
  setCompany,
  isAddTagDialogOpen,
  setIsAddTagDialogOpen,
  onAddNote,
  onEdit,
  onRequestDelete,
  onAddTag,
}: CompanyDetailHeaderActionsOptions): DetailPageHeaderAction[] => [
  buildSensitivityAction(t, company.id, 'company'),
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
  ...(onEdit
    ? [
        {
          label: t('companies.editCompany'),
          icon: <Edit className="mr-2 h-4 w-4" />,
          onClick: onEdit,
          'data-testid': 'company-edit-button',
        },
      ]
    : []),
];
