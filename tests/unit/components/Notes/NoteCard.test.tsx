/**
 * NoteCard Tests
 * Story 1.10: Add Observations to Entities
 *
 * Tests for the individual note card component including:
 * - View mode rendering
 * - Edit mode behavior
 * - Save and cancel actions
 * - Escape key handling
 * - Focus management
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NoteCard } from '../../../../src/renderer/src/components/Notes/NoteCard';

// Mock translation function
const mockT = vi.fn((key: string) => {
  const translations: Record<string, string> = {
    'notes.editNote': 'Edit note',
    'notes.edited': 'Edited',
    'contacts.deleteNote': 'Delete note',
    'common.cancel': 'Cancel',
    'common.save': 'Save',
    'common.saving': 'Saving...',
  };
  return translations[key] || key;
});

interface Note {
  id: string;
  content: string;
  createdAt: string;
  updatedAt?: string;
}

const createNote = (overrides: Partial<Note> = {}): Note => ({
  id: 'note-123',
  content: 'Test note content',
  createdAt: '2026-01-15T10:00:00Z',
  ...overrides,
});

const defaultProps = {
  note: createNote(),
  isEditing: false,
  onEditStart: vi.fn(),
  onEditCancel: vi.fn(),
  onEditSave: vi.fn().mockResolvedValue(undefined),
  onDeleteClick: vi.fn(),
  editDisabled: false,
  t: mockT,
};

const renderComponent = (props: Partial<typeof defaultProps> = {}) => {
  return render(<NoteCard {...defaultProps} {...props} />);
};

describe('NoteCard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('View Mode', () => {
    it('renders note content', () => {
      renderComponent({
        note: createNote({ content: 'My important note' }),
      });

      expect(screen.getByText('My important note')).toBeInTheDocument();
    });

    it('renders note creation date', () => {
      renderComponent({
        note: createNote({ createdAt: '2026-01-15T10:00:00Z' }),
      });

      expect(screen.getByText(/1\/15\/2026/)).toBeInTheDocument();
    });

    it('renders edit button', () => {
      renderComponent();

      expect(
        screen.getByTestId('note-edit-button-note-123')
      ).toBeInTheDocument();
    });

    it('renders delete button', () => {
      renderComponent();

      expect(
        screen.getByTestId('note-delete-button-note-123')
      ).toBeInTheDocument();
    });

    it('calls onEditStart when edit button is clicked', () => {
      const onEditStart = vi.fn();
      renderComponent({ onEditStart });

      fireEvent.click(screen.getByTestId('note-edit-button-note-123'));

      expect(onEditStart).toHaveBeenCalledTimes(1);
    });

    it('calls onDeleteClick when delete button is clicked', () => {
      const onDeleteClick = vi.fn();
      renderComponent({ onDeleteClick });

      fireEvent.click(screen.getByTestId('note-delete-button-note-123'));

      expect(onDeleteClick).toHaveBeenCalledTimes(1);
    });

    it('disables edit button when editDisabled is true', () => {
      renderComponent({ editDisabled: true });

      const editButton = screen.getByTestId('note-edit-button-note-123');
      expect(editButton).toBeDisabled();
    });
  });

  describe('Edited Indicator', () => {
    it('shows "Edited" indicator when updatedAt differs from createdAt', () => {
      renderComponent({
        note: createNote({
          createdAt: '2026-01-15T10:00:00Z',
          updatedAt: '2026-01-16T14:00:00Z',
        }),
      });

      expect(screen.getByText(/Edited/)).toBeInTheDocument();
    });

    it('does not show "Edited" when updatedAt equals createdAt', () => {
      renderComponent({
        note: createNote({
          createdAt: '2026-01-15T10:00:00Z',
          updatedAt: '2026-01-15T10:00:00Z',
        }),
      });

      expect(screen.queryByText(/Edited/)).not.toBeInTheDocument();
    });
  });

  describe('Edit Mode', () => {
    it('shows textarea when in edit mode', () => {
      renderComponent({ isEditing: true });

      expect(
        screen.getByTestId('note-edit-textarea-note-123')
      ).toBeInTheDocument();
    });

    it('shows save and cancel buttons when in edit mode', () => {
      renderComponent({ isEditing: true });

      expect(screen.getByTestId('note-edit-save-note-123')).toBeInTheDocument();
      expect(
        screen.getByTestId('note-edit-cancel-note-123')
      ).toBeInTheDocument();
    });

    it('textarea contains current note content', () => {
      renderComponent({
        note: createNote({ content: 'Original content' }),
        isEditing: true,
      });

      const textarea = screen.getByTestId('note-edit-textarea-note-123');
      expect(textarea).toHaveValue('Original content');
    });

    it('hides edit and delete buttons when in edit mode', () => {
      renderComponent({ isEditing: true });

      expect(
        screen.queryByTestId('note-edit-button-note-123')
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('note-delete-button-note-123')
      ).not.toBeInTheDocument();
    });
  });

  describe('Edit Actions', () => {
    it('calls onEditCancel when cancel button is clicked', () => {
      const onEditCancel = vi.fn();
      renderComponent({ isEditing: true, onEditCancel });

      fireEvent.click(screen.getByTestId('note-edit-cancel-note-123'));

      expect(onEditCancel).toHaveBeenCalledTimes(1);
    });

    it('calls onEditSave with trimmed content when save button is clicked', async () => {
      const onEditSave = vi.fn().mockResolvedValue(undefined);
      renderComponent({
        note: createNote({ content: 'Original content' }),
        isEditing: true,
        onEditSave,
      });

      const textarea = screen.getByTestId('note-edit-textarea-note-123');
      fireEvent.change(textarea, { target: { value: '  Updated content  ' } });

      fireEvent.click(screen.getByTestId('note-edit-save-note-123'));

      await waitFor(() => {
        expect(onEditSave).toHaveBeenCalledWith('Updated content');
      });
    });

    it('disables save button when content is empty', () => {
      renderComponent({ isEditing: true });

      const textarea = screen.getByTestId('note-edit-textarea-note-123');
      fireEvent.change(textarea, { target: { value: '   ' } });

      expect(screen.getByTestId('note-edit-save-note-123')).toBeDisabled();
    });

    it('disables save button when content is only whitespace', () => {
      renderComponent({ isEditing: true });

      const textarea = screen.getByTestId('note-edit-textarea-note-123');
      fireEvent.change(textarea, { target: { value: '\n\t  ' } });

      expect(screen.getByTestId('note-edit-save-note-123')).toBeDisabled();
    });
  });

  describe('Escape Key Handling', () => {
    it('calls onEditCancel when Escape key is pressed in edit mode', async () => {
      const onEditCancel = vi.fn();
      const user = userEvent.setup();
      renderComponent({ isEditing: true, onEditCancel });

      const textarea = screen.getByTestId('note-edit-textarea-note-123');
      await user.click(textarea);
      await user.keyboard('{Escape}');

      expect(onEditCancel).toHaveBeenCalledTimes(1);
    });
  });

  describe('Saving State', () => {
    it('shows "Saving..." text on save button while saving', async () => {
      // Create a promise that we control
      let resolvePromise: () => void;
      const savePromise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });
      const onEditSave = vi.fn().mockReturnValue(savePromise);

      renderComponent({
        isEditing: true,
        onEditSave,
      });

      const saveButton = screen.getByTestId('note-edit-save-note-123');
      fireEvent.click(saveButton);

      // Check that button shows "Saving..."
      await waitFor(() => {
        expect(screen.getByText('Saving...')).toBeInTheDocument();
      });

      // Resolve the promise to clean up
      resolvePromise!();
    });

    it('disables textarea and buttons while saving', async () => {
      let resolvePromise: () => void;
      const savePromise = new Promise<void>((resolve) => {
        resolvePromise = resolve;
      });
      const onEditSave = vi.fn().mockReturnValue(savePromise);

      renderComponent({
        isEditing: true,
        onEditSave,
      });

      fireEvent.click(screen.getByTestId('note-edit-save-note-123'));

      await waitFor(() => {
        expect(
          screen.getByTestId('note-edit-textarea-note-123')
        ).toBeDisabled();
        expect(screen.getByTestId('note-edit-cancel-note-123')).toBeDisabled();
      });

      resolvePromise!();
    });
  });

  describe('Accessibility', () => {
    it('edit button has aria-label', () => {
      renderComponent();

      const editButton = screen.getByTestId('note-edit-button-note-123');
      expect(editButton).toHaveAttribute('aria-label', 'Edit note');
    });

    it('delete button has aria-label', () => {
      renderComponent();

      const deleteButton = screen.getByTestId('note-delete-button-note-123');
      expect(deleteButton).toHaveAttribute('aria-label', 'Delete note');
    });

    it('cancel button has aria-label in edit mode', () => {
      renderComponent({ isEditing: true });

      const cancelButton = screen.getByTestId('note-edit-cancel-note-123');
      expect(cancelButton).toHaveAttribute('aria-label', 'Cancel');
    });

    it('save button has aria-label in edit mode', () => {
      renderComponent({ isEditing: true });

      const saveButton = screen.getByTestId('note-edit-save-note-123');
      expect(saveButton).toHaveAttribute('aria-label', 'Save');
    });
  });
});
