// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../ui';
import { NoteEditorDialog } from './AddNoteDialog';
import type { NoteData } from './AddNoteDialog';
import type { Company } from '../../types/domain/company';

interface CompanyDetailDialogsProps {
  company: Company;
  isNoteDialogOpen: boolean;
  setIsNoteDialogOpen: (open: boolean) => void;
  editingNote: NoteData | null;
  onNoteRefresh: () => void;
  deleteDialogOpen: boolean;
  setDeleteDialogOpen: (open: boolean) => void;
  onDeleteConfirm: () => void;
}

export const CompanyDetailDialogs: React.FC<CompanyDetailDialogsProps> = ({
  company,
  isNoteDialogOpen,
  setIsNoteDialogOpen,
  editingNote,
  onNoteRefresh,
  deleteDialogOpen,
  setDeleteDialogOpen,
  onDeleteConfirm,
}) => {
  const { t } = useTranslation();

  return (
    <>
      <NoteEditorDialog
        open={isNoteDialogOpen}
        onOpenChange={setIsNoteDialogOpen}
        entityId={company.id}
        entityType="Company"
        entityName={company.name}
        editNote={editingNote}
        onNoteAdded={onNoteRefresh}
        onNoteUpdated={onNoteRefresh}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent data-testid="company-delete-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('companies.deleteCompany')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('companies.deleteConfirmation', { name: company.name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="company-delete-cancel">
              {t('common.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={onDeleteConfirm}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="company-delete-confirm"
            >
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
