// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { FileText } from 'lucide-react';
import { Button, Card, CardContent, CardHeader } from '../../../ui';
import { NotesList } from '../NotesList';
import type { NoteData } from '../AddNoteDialog';
import type { Note } from '../../../types/entities';

interface CompanyNotesTabProps {
  notes: Note[];
  isLoadingNotes: boolean;
  onAddNote: () => void;
  onEditNote: (note: NoteData) => void;
  onNoteDeleted: () => void;
}

export const CompanyNotesTab: React.FC<CompanyNotesTabProps> = ({
  notes,
  isLoadingNotes,
  onAddNote,
  onEditNote,
  onNoteDeleted,
}) => {
  const { t } = useTranslation();

  return (
    <Card data-testid="company-notes-card">
      <CardHeader className="flex flex-row items-center justify-between">
        <h2 className="text-lg font-semibold" id="notes-heading">
          {t('companies.notesTab')}
        </h2>
        <Button
          size="sm"
          onClick={onAddNote}
          aria-label={t('accessibility.addNote')}
          data-testid="company-add-note-header-button"
        >
          <FileText className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('companies.addNote')}
        </Button>
      </CardHeader>
      <CardContent>
        <NotesList
          notes={notes}
          isLoading={isLoadingNotes}
          onNoteDeleted={onNoteDeleted}
          onAddNote={onAddNote}
          onEditNote={onEditNote}
        />
      </CardContent>
    </Card>
  );
};
