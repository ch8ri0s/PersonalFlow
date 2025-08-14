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
      const result = await window.api.invoke('note:update', noteId, {
        content: editingContent,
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
      const result = await window.api.invoke('note:delete', noteId);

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
      const result = await window.api.invoke('note:create', {
        contact_id: contact.id,
        content: newNoteContent,
        created_at: new Date().toISOString(),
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
          <h3 className="text-lg font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
            Notes ({notes?.length || 0})
          </h3>
          <button
            onClick={() => setIsAddingNote(true)}
            className="text-[var(--color-brand-600)] hover:text-[var(--color-brand-700)] dark:text-[var(--color-brand-400)] dark:hover:text-[var(--color-brand-300)]"
            disabled={isAddingNote}
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="notes-list space-y-3">
        {/* Add new note form */}
        {isAddingNote && (
          <div className="note-item bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-900)]/20 p-3 rounded-lg border border-[var(--color-brand-200)] dark:border-[var(--color-brand-800)]">
            <textarea
              value={newNoteContent}
              onChange={(e) => setNewNoteContent(e.target.value)}
              placeholder="Enter your note..."
              className="w-full p-2 border border-[var(--color-gray-300)] dark:border-[var(--color-gray-600)] rounded bg-[var(--surface-default)] text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] resize-none"
              rows={3}
              autoFocus
            />
            <div className="flex justify-end space-x-2 mt-2">
              <button
                onClick={handleCancelAdd}
                className="text-[var(--color-gray-600)] hover:text-[var(--color-gray-800)] dark:text-[var(--color-gray-400)] dark:hover:text-[var(--color-gray-200)]"
              >
                <X className="h-4 w-4" />
              </button>
              <button
                onClick={handleAddNote}
                className="text-[var(--color-success-600)] hover:text-[var(--color-success-600)]/90 dark:text-[var(--color-success-600)] dark:hover:text-[var(--color-success-600)]/90"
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
            className="note-item bg-[var(--surface-subtle)] dark:bg-[var(--color-gray-800)] p-3 rounded-lg"
          >
            {editingNoteId === note.id ? (
              <>
                <textarea
                  value={editingContent}
                  onChange={(e) => setEditingContent(e.target.value)}
                  className="w-full p-2 border border-[var(--color-gray-300)] dark:border-[var(--color-gray-600)] rounded bg-[var(--surface-default)] text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] resize-none"
                  rows={3}
                  autoFocus
                />
                <div className="flex justify-end space-x-2 mt-2">
                  <button
                    onClick={handleCancelEdit}
                    className="text-[var(--color-gray-600)] hover:text-[var(--color-gray-800)] dark:text-[var(--color-gray-400)] dark:hover:text-[var(--color-gray-200)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleSaveNote(note.id)}
                    className="text-[var(--color-success-600)] hover:text-[var(--color-success-600)]/90 dark:text-[var(--color-success-600)] dark:hover:text-[var(--color-success-600)]/90"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-between items-start">
                  <p className="text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] whitespace-pre-wrap flex-1">
                    {note.content}
                  </p>
                  <div className="flex space-x-1 ml-2">
                    <button
                      onClick={() => handleEditNote(note)}
                      className="text-[var(--color-brand-600)] hover:text-[var(--color-brand-700)] dark:text-[var(--color-brand-400)] dark:hover:text-[var(--color-brand-300)]"
                    >
                      <Edit className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => handleDeleteNote(note.id)}
                      className="text-[var(--color-red-600)] hover:text-[var(--color-red-700)] dark:text-[var(--color-red-400)] dark:hover:text-[var(--color-red-300)]"
                    >
                      <Trash className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {note.created_at && (
                  <div className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)] mt-2">
                    {new Date(note.created_at).toLocaleString()}
                  </div>
                )}
              </>
            )}
          </div>
        ))}

        {(notes?.length || 0) === 0 && !isAddingNote && (
          <div className="text-center py-8">
            <p className="text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)]">
              No notes yet
            </p>
            <button
              onClick={() => setIsAddingNote(true)}
              className="text-[var(--color-brand-600)] hover:text-[var(--color-brand-700)] dark:text-[var(--color-brand-400)] dark:hover:text-[var(--color-brand-300)] mt-2"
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
