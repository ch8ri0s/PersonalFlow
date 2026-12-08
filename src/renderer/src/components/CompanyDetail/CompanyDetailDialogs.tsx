// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CompanyDeleteDialog } from './CompanyDeleteDialog';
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
  /** Contacts linked to the company (current + former), shown as delete impact. */
  linkedContactCount: number;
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
  linkedContactCount,
}) => {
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
        names={[company.name]}
        linkedContactCount={linkedContactCount}
        onConfirm={onDeleteConfirm}
      />
    </>
  );
};
