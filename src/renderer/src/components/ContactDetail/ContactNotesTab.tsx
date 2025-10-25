/**
 * Contact Notes Tab Component
 * Handles notes display and management
 */

import React, { useState } from 'react';
import { Edit, Trash, Check, X, Plus } from 'lucide-react';
import type { Contact, Note } from '../../types/contacts';
import { logger } from '../../utils/logger';

interface ContactNotesTabProps {
  contact: Contact;
  notes: Note[];
  onNotesUpdate: () => Promise<void>;
}

// eslint-disable-next-line complexity, max-lines-per-function
export const ContactNotesTab: React.FC<ContactNotesTabProps> = ({
  contact,
  notes,
  onNotesUpdate,
}) => {
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState<string>('');
  const [isAddingNote, setIsAddingNote] = useState<boolean>(false);
  const [newNoteContent, setNewNoteContent] = useState<string>('');

  const handleEditNote = (note: Note) => {
    setEditingNoteId(note.id);
    setEditingContent(note.content);
  };

  const handleSaveNote = async (noteId: string) => {
    try {
      const result = await window.kg.invoke('note:update', {
        id: noteId,
        updates: { content: editingContent }
      });

      if (result?.success) {
        setEditingNoteId(null);
        setEditingContent('');
        await onNotesUpdate();
      } else {
        throw new Error(result?.error || 'Failed to update note');
      }
    } catch (error) {
      logger.error('Error updating note:', { error });
    }
  };

  const handleCancelEdit = () => {
    setEditingNoteId(null);
    setEditingContent('');
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      const result = await window.kg.invoke('note:delete', noteId);

      if (result?.success) {
        await onNotesUpdate();
      } else {
        throw new Error(result?.error || 'Failed to delete note');
      }
    } catch (error) {
      logger.error('Error deleting note:', { error });
    }
  };

  const handleAddNote = async () => {
    if (!newNoteContent.trim()) return;

    try {
      const result = await window.kg.invoke('note:create', {
        contactId: contact.id,
        content: newNoteContent,
        createdAt: new Date().toISOString(),
      });

      if (result?.success) {
        setIsAddingNote(false);
        setNewNoteContent('');
        await onNotesUpdate();
      } else {
        throw new Error(result?.error || 'Failed to create note');
      }
    } catch (error) {
      logger.error('Error creating note:', { error });
    }
  };

  const handleCancelAdd = () => {
    setIsAddingNote(false);
    setNewNoteContent('');
  };

  return (
    <div className="notes-tab">
      <div className="notes-header mb-4">
        <div className="flex justify-between items-center">
          <h3 className="text-lg font-medium text-foreground">
            Notes ({notes?.length || 0})
          </h3>
          <button
            onClick={() => setIsAddingNote(true)}
            className="text-blue-primary hover:text-blue-primary/80"
            disabled={isAddingNote}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="notes-list space-y-3">
        {/* Add new note form */}
        {isAddingNote && (
          <div className="note-item bg-blue-accent p-3 rounded-lg border border-blue-primary">
            <textarea
              value={newNoteContent}
              onChange={(e) => setNewNoteContent(e.target.value)}
              placeholder="Enter your note..."
              className="w-full p-2 border border-border rounded bg-background text-foreground resize-none"
              rows={3}
              autoFocus
            />
            <div className="flex justify-end space-x-2 mt-2">
              <button
                onClick={handleCancelAdd}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
              <button
                onClick={handleAddNote}
                className="text-green-600 hover:text-green-600/90"
                disabled={!newNoteContent.trim()}
              >
                <Check className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Existing notes */}
        {(notes || []).map((note) => (
          <div
            key={note.id}
            className="note-item bg-muted p-3 rounded-lg"
          >
            {editingNoteId === note.id ? (
              <>
                <textarea
                  value={editingContent}
                  onChange={(e) => setEditingContent(e.target.value)}
                  className="w-full p-2 border border-border rounded bg-background text-foreground resize-none"
                  rows={3}
                  autoFocus
                />
                <div className="flex justify-end space-x-2 mt-2">
                  <button
                    onClick={handleCancelEdit}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleSaveNote(note.id)}
                    className="text-green-600 hover:text-green-600/90"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-between items-start">
                  <p className="text-foreground whitespace-pre-wrap flex-1">
                    {note.content}
                  </p>
                  <div className="flex space-x-1 ml-2">
                    <button
                      onClick={() => handleEditNote(note)}
                      className="text-blue-primary hover:text-blue-primary/80"
                    >
                      <Edit className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDeleteNote(note.id)}
                      className="text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                    >
                      <Trash className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {note.createdAt && (
                  <div className="text-xs text-muted-foreground mt-2">
                    {new Date(note.createdAt).toLocaleString()}
                  </div>
                )}
              </>
            )}
          </div>
        ))}

        {(notes?.length || 0) === 0 && !isAddingNote && (
          <div className="text-center py-8">
            <p className="text-muted-foreground">
              No notes yet
            </p>
            <button
              onClick={() => setIsAddingNote(true)}
              className="text-blue-primary hover:text-blue-primary/80 mt-2"
            >
              Add your first note
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default ContactNotesTab;
