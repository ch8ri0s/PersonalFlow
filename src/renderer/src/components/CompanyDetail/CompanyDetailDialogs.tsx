// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CompanyDeleteDialog } from './CompanyDeleteDialog';
import { useCompanyDeleteImpact } from './useCompanyDeleteImpact';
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
  const impact = useCompanyDeleteImpact([company.id], deleteDialogOpen);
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

      <CompanyDeleteDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        companies={[company]}
        impact={impact}
        onConfirm={onDeleteConfirm}
      />
    </>
  );
};
