/**
 * EntityNotesTab Tests
 * Story 1.10: Add Observations to Entities
 *
 * Tests for the notes tab component including:
 * - Loading state display
 * - Empty state display
 * - Note rendering with edit and delete buttons
 * - Edit mode behavior
 * - "Edited" indicator display
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EntityNotesTab } from '../../../../src/renderer/src/components/Notes/EntityNotesTab';

// Mock Radix UI AlertDialog primitives to avoid happy-dom getComputedStyle issues
// The AlertDialog uses react-remove-scroll-bar which requires full CSS support
vi.mock('@radix-ui/react-alert-dialog', () => ({
  Root: ({ children, open }: { children: React.ReactNode; open?: boolean }) =>
    open ? <>{children}</> : null,
  Trigger: ({ children }: { children: React.ReactNode }) => children,
  Portal: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Overlay: React.forwardRef<
    HTMLDivElement,
    { children?: React.ReactNode; className?: string }
  >(({ children, className, ...props }, ref) => (
    <div ref={ref} className={className} {...props}>
      {children}
    </div>
  )),
  Content: React.forwardRef<
    HTMLDivElement,
    { children?: React.ReactNode; className?: string; 'data-testid'?: string }
  >(({ children, className, ...props }, ref) => (
    <div ref={ref} className={className} {...props}>
      {children}
    </div>
  )),
  Title: React.forwardRef<
    HTMLHeadingElement,
    { children?: React.ReactNode; className?: string }
  >(({ children, className, ...props }, ref) => (
    <h2 ref={ref} className={className} {...props}>
      {children}
    </h2>
  )),
  Description: React.forwardRef<
    HTMLParagraphElement,
    { children?: React.ReactNode; className?: string }
  >(({ children, className, ...props }, ref) => (
    <p ref={ref} className={className} {...props}>
      {children}
    </p>
  )),
  Cancel: React.forwardRef<
    HTMLButtonElement,
    {
      children?: React.ReactNode;
      className?: string;
      onClick?: () => void;
      'data-testid'?: string;
    }
  >(({ children, className, onClick, ...props }, ref) => (
    <button
      type="button"
      ref={ref}
      className={className}
      onClick={onClick}
      {...props}
    >
      {children}
    </button>
  )),
  Action: React.forwardRef<
    HTMLButtonElement,
    {
      children?: React.ReactNode;
      className?: string;
      onClick?: () => void;
      'data-testid'?: string;
    }
  >(({ children, className, onClick, ...props }, ref) => (
    <button
      type="button"
      ref={ref}
      className={className}
      onClick={onClick}
      {...props}
    >
      {children}
    </button>
  )),
}));

// Mock window.kg
const mockInvoke = vi.fn();
vi.mock('../../../../src/renderer/src/components/Notes/NoteCard', async () => {
  const actual = await vi.importActual<
    typeof import('../../../../src/renderer/src/components/Notes/NoteCard')
  >('../../../../src/renderer/src/components/Notes/NoteCard');
  return actual;
});

beforeEach(() => {
  // Mock window.kg.invoke
  (global as any).window = {
    kg: {
      invoke: mockInvoke,
    },
  };
});

// Mock translation function
const mockT = vi.fn((key: string) => {
  const translations: Record<string, string> = {
    'contacts.notes': 'Notes',
    'contacts.noNotes': 'No notes yet',
    'contacts.loadingNotes': 'Loading notes...',
    'contacts.addNote': 'Add Note',
    'contacts.deleteNote': 'Delete note',
    'contacts.deleteNoteTitle': 'Delete Note',
    'contacts.deleteNoteConfirmation':
      'Are you sure you want to delete this note?',
    'notes.editNote': 'Edit note',
    'notes.edited': 'Edited',
    'notes.untitled': 'Untitled',
    'common.cancel': 'Cancel',
    'common.delete': 'Delete',
    'common.save': 'Save',
    'common.saving': 'Saving...',
  };
  return translations[key] || key;
});

// Test data factory
interface Note {
  id: string;
  content: string;
  title?: string;
  format?: 'plain' | 'markdown';
  createdAt: string;
  updatedAt?: string;
}

const createNote = (overrides: Partial<Note> = {}): Note => ({
  id: `note-${Math.random().toString(36).substr(2, 9)}`,
  content: 'Test note content',
  title: 'Test Note',
  createdAt: '2026-01-15T10:00:00Z',
  ...overrides,
});

const defaultProps = {
  entityId: 'entity-123',
  entityType: 'Contact',
  entityName: 'John Doe',
  notes: [] as Note[],
  isLoadingNotes: false,
  isAddNoteDialogOpen: false,
  onOpenAddNoteDialog: vi.fn(),
  onCloseAddNoteDialog: vi.fn(),
  onNoteAdded: vi.fn(),
  onNoteDeleted: vi.fn(),
  onNoteUpdated: vi.fn(),
  t: mockT,
};

const renderComponent = (props: Partial<typeof defaultProps> = {}) => {
  return render(<EntityNotesTab {...defaultProps} {...props} />);
};

describe('EntityNotesTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Loading State', () => {
    it('displays loading message when isLoadingNotes is true', () => {
      renderComponent({ isLoadingNotes: true });

      expect(screen.getByText('Loading notes...')).toBeInTheDocument();
    });
  });

  describe('Empty State', () => {
    it('displays empty state when no notes exist', () => {
      renderComponent({ notes: [] });

      expect(screen.getByText('No notes yet')).toBeInTheDocument();
    });

    it('shows Add Note button in empty state', () => {
      renderComponent({ notes: [] });

      expect(screen.getByText('Add Note')).toBeInTheDocument();
    });

    it('calls onOpenAddNoteDialog when Add Note button is clicked in empty state', () => {
      const onOpenAddNoteDialog = vi.fn();
      renderComponent({ notes: [], onOpenAddNoteDialog });

      fireEvent.click(screen.getByText('Add Note'));

      expect(onOpenAddNoteDialog).toHaveBeenCalledTimes(1);
    });
  });

  describe('Notes Display (AC #2)', () => {
    it('displays notes count in header', () => {
      const notes = [createNote(), createNote()];
      renderComponent({ notes });

      expect(screen.getByText('Notes (2)')).toBeInTheDocument();
    });

    it('renders each note as a list item', () => {
      const notes = [
        createNote({ id: 'note-1', title: 'First note' }),
        createNote({ id: 'note-2', title: 'Second note' }),
      ];
      renderComponent({ notes });

      expect(screen.getByTestId('note-item-note-1')).toBeInTheDocument();
      expect(screen.getByTestId('note-item-note-2')).toBeInTheDocument();
    });

    it('displays note title', () => {
      const notes = [createNote({ title: 'My important note' })];
      renderComponent({ notes });

      expect(screen.getByText('My important note')).toBeInTheDocument();
    });

    it('displays note creation date', () => {
      const notes = [createNote({ createdAt: '2026-01-15T10:00:00Z' })];
      renderComponent({ notes });

      // Date should be formatted as "Jan 15, 2026"
      expect(screen.getByText(/Jan 15, 2026/)).toBeInTheDocument();
    });
  });

  describe('Edit Button (AC #3)', () => {
    it('renders edit button for each note', () => {
      const notes = [createNote({ id: 'note-1' })];
      renderComponent({ notes });

      expect(screen.getByTestId('note-edit-button-note-1')).toBeInTheDocument();
    });

    it('edit button has correct aria-label', () => {
      const notes = [createNote({ id: 'note-1' })];
      renderComponent({ notes });

      const editButton = screen.getByTestId('note-edit-button-note-1');
      expect(editButton).toHaveAttribute('aria-label', 'Edit note');
    });
  });

  describe('Delete Button (AC #4)', () => {
    it('renders delete button for each note', () => {
      const notes = [createNote({ id: 'note-1' })];
      renderComponent({ notes });

      expect(
        screen.getByTestId('note-delete-button-note-1')
      ).toBeInTheDocument();
    });

    it('opens delete confirmation dialog when delete button is clicked', () => {
      const notes = [createNote({ id: 'note-1' })];
      renderComponent({ notes });

      fireEvent.click(screen.getByTestId('note-delete-button-note-1'));

      expect(screen.getByTestId('note-delete-dialog')).toBeInTheDocument();
      expect(screen.getByText('Delete Note')).toBeInTheDocument();
    });

    it('calls onNoteDeleted when delete is confirmed', () => {
      const onNoteDeleted = vi.fn();
      const notes = [createNote({ id: 'note-to-delete' })];
      renderComponent({ notes, onNoteDeleted });

      fireEvent.click(screen.getByTestId('note-delete-button-note-to-delete'));
      fireEvent.click(screen.getByTestId('note-delete-confirm'));

      expect(onNoteDeleted).toHaveBeenCalledWith('note-to-delete');
    });

    it('closes dialog when cancel is clicked', () => {
      const notes = [createNote({ id: 'note-1' })];
      renderComponent({ notes });

      fireEvent.click(screen.getByTestId('note-delete-button-note-1'));
      fireEvent.click(screen.getByTestId('note-delete-cancel'));

      expect(
        screen.queryByTestId('note-delete-dialog')
      ).not.toBeInTheDocument();
    });
  });

  describe('Edited Indicator (AC #3)', () => {
    it('shows "Edited" indicator when note has been updated', () => {
      const notes = [
        createNote({
          id: 'note-1',
          createdAt: '2026-01-15T10:00:00Z',
          updatedAt: '2026-01-16T14:00:00Z',
        }),
      ];
      renderComponent({ notes });

      expect(screen.getByText(/Edited/)).toBeInTheDocument();
    });

    it('does not show "Edited" indicator when updatedAt equals createdAt', () => {
      const sameTimestamp = '2026-01-15T10:00:00Z';
      const notes = [
        createNote({
          id: 'note-1',
          createdAt: sameTimestamp,
          updatedAt: sameTimestamp,
        }),
      ];
      renderComponent({ notes });

      expect(screen.queryByText(/Edited/)).not.toBeInTheDocument();
    });

    it('does not show "Edited" indicator when updatedAt is undefined', () => {
      const notes = [
        createNote({
          id: 'note-1',
          createdAt: '2026-01-15T10:00:00Z',
          updatedAt: undefined,
        }),
      ];
      renderComponent({ notes });

      expect(screen.queryByText(/Edited/)).not.toBeInTheDocument();
    });
  });

  describe('Add Note Button in Notes List', () => {
    it('shows Add Note button in header when notes exist', () => {
      const notes = [createNote()];
      renderComponent({ notes });

      const buttons = screen.getAllByText('Add Note');
      expect(buttons.length).toBeGreaterThanOrEqual(1);
    });

    it('calls onOpenAddNoteDialog when header Add Note button is clicked', () => {
      const onOpenAddNoteDialog = vi.fn();
      const notes = [createNote()];
      renderComponent({ notes, onOpenAddNoteDialog });

      // Click the Add Note button in the header (not empty state)
      const buttons = screen.getAllByText('Add Note');
      fireEvent.click(buttons[0]);

      expect(onOpenAddNoteDialog).toHaveBeenCalledTimes(1);
    });
  });
});
