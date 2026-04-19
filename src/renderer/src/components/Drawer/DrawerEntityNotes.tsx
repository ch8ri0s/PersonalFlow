// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useEffect } from 'react';
import { logger } from '../../utils/logger';

export interface DrawerEntityNotesProps {
  entityId: string;
  entityType: string;
  'data-testid'?: string;
}

/**
 * Notes tab content for the ContextualDrawer.
 * Currently uses placeholder data; intended to fetch real notes per entity.
 */
export const DrawerEntityNotes: React.FC<DrawerEntityNotesProps> = ({
  entityId,
  entityType,
  'data-testid': dataTestId,
}) => {
  const [notes, setNotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchNotes = async () => {
      setLoading(true);
      try {
        // In a real implementation, this would fetch notes for the entity
        // For now, use placeholder data
        setNotes([
          {
            id: '1',
            content: 'Called about the project proposal',
            date: new Date().toISOString(),
          },
          {
            id: '2',
            content: 'Sent follow-up email regarding pricing',
            date: new Date(Date.now() - 86400000).toISOString(),
          },
        ]);
      } catch (error) {
        logger.error('Error fetching notes:', { error });
      } finally {
        setLoading(false);
      }
    };

    fetchNotes();
  }, [entityId, entityType]);

  if (loading) {
    return (
      <div
        data-testid={
          dataTestId ? `${dataTestId}-loading` : 'entity-notes-loading'
        }
        className="animate-pulse space-y-4"
      >
        <div className="h-24 rounded-md bg-muted"></div>
        <div className="h-24 rounded-md bg-muted"></div>
      </div>
    );
  }

  return (
    <div data-testid={dataTestId || 'entity-notes'} className="space-y-4">
      <button
        data-testid={dataTestId ? `${dataTestId}-add` : 'entity-notes-add'}
        className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        Add Note
      </button>

      {notes.length === 0 ? (
        <p
          data-testid={
            dataTestId ? `${dataTestId}-empty` : 'entity-notes-empty'
          }
          className="text-center text-muted-foreground"
        >
          No notes yet
        </p>
      ) : (
        notes.map((note) => (
          <div
            key={note.id}
            data-testid={
              dataTestId
                ? `${dataTestId}-item-${note.id}`
                : `entity-notes-item-${note.id}`
            }
            className="rounded-md border p-3"
          >
            <p className="text-sm">{note.content}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              {new Date(note.date).toLocaleDateString()}
            </p>
          </div>
        ))
      )}
    </div>
  );
};
