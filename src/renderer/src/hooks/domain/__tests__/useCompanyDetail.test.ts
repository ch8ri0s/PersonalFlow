// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for useCompanyDetail — notes fetch chain.
 *
 * Pins the fix for the "Untitled / Invalid Date / (Edited)" company-note
 * bug: notes must be fetched via the dedicated contact:getNotes handler
 * (which hydrates content from disk) and projected through
 * mapNoteEntityToNote — NOT via the raw kg:relation:traverse endpoint,
 * whose entities keep title/content nested in `properties` and whose
 * Date-typed timestamps get mangled by the IPC camelCase transform.
 */
import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useCompanyDetail } from '../useCompanyDetail';

// Mock toast hook
const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  loading: vi.fn(),
  dismiss: vi.fn(),
};

vi.mock('../../app/useToast', () => ({
  useToast: () => mockToast,
}));

// Mock logger
vi.mock('../../../utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

const mockInvoke = vi.fn();
const mockEntityGet = vi.fn();

const COMPANY_ID = 'company-123';

function mockHappyPath(noteEntities: unknown[]) {
  mockEntityGet.mockResolvedValue({
    success: true,
    data: { id: COMPANY_ID, type: 'Company', name: 'Acme Corp' },
  });
  mockInvoke.mockImplementation((channel: string) => {
    if (channel === 'company:getContacts') {
      return Promise.resolve({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });
    }
    if (channel === 'contact:getNotes') {
      return Promise.resolve({ success: true, data: noteEntities });
    }
    return Promise.resolve({ success: true });
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  // Attach the kg API to happy-dom's window (do NOT replace window itself —
  // testing-library's waitFor needs the real document).
  (window as any).kg = {
    invoke: mockInvoke,
    entity: { get: mockEntityGet },
  };
});

afterEach(() => {
  delete (window as any).kg;
});

describe('useCompanyDetail — notes', () => {
  it('fetches notes via contact:getNotes (not raw relation traversal)', async () => {
    mockHappyPath([]);

    const { result } = renderHook(() => useCompanyDetail(COMPANY_ID));

    await waitFor(() => {
      // contactClient transforms params to snake_case
      expect(mockInvoke).toHaveBeenCalledWith('contact:getNotes', {
        contact_id: COMPANY_ID,
      });
    });
    expect(result.current.notes).toEqual([]);
  });

  it('projects note entities to the flat Note shape (title, content, dates)', async () => {
    // Shape as delivered by contact:getNotes AFTER the IPC client's
    // snake→camel transform: note fields nested in properties, timestamps
    // on the entity row.
    mockHappyPath([
      {
        id: 'note-1',
        type: 'Note',
        properties: {
          title: 'Q1 meeting recap',
          content: 'Discussed roadmap and budget.',
          format: 'markdown',
          entityId: COMPANY_ID,
          entityType: 'Company',
        },
        createdAt: '2026-08-07T10:00:00.000Z',
        updatedAt: '2026-08-07T10:00:00.050Z',
      },
    ]);

    const { result } = renderHook(() => useCompanyDetail(COMPANY_ID));

    await waitFor(() => {
      expect(result.current.notes).toHaveLength(1);
    });

    const note = result.current.notes[0];
    expect(note.title).toBe('Q1 meeting recap');
    expect(note.content).toBe('Discussed roadmap and budget.');
    expect(note.createdAt).toBe('2026-08-07T10:00:00.000Z');
    // Creation-time file_path patch (ms delta) must not read as an edit —
    // NotesList shows "(Edited)" only when updatedAt !== createdAt.
    expect(note.updatedAt).toBe(note.createdAt);
    // Dates must be renderable (the old traverse path produced mangled
    // Date objects that formatted as "Invalid Date").
    expect(
      Number.isNaN(new Date(note.updatedAt || note.createdAt).getTime())
    ).toBe(false);
  });

  it('clears notes when contact:getNotes fails', async () => {
    mockEntityGet.mockResolvedValue({
      success: true,
      data: { id: COMPANY_ID, type: 'Company', name: 'Acme Corp' },
    });
    mockInvoke.mockImplementation((channel: string) => {
      if (channel === 'company:getContacts') {
        return Promise.resolve({
          success: true,
          data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
        });
      }
      if (channel === 'contact:getNotes') {
        return Promise.resolve({ success: false, error: 'boom' });
      }
      return Promise.resolve({ success: true });
    });

    const { result } = renderHook(() => useCompanyDetail(COMPANY_ID));

    await waitFor(() => {
      expect(result.current.isLoadingNotes).toBe(false);
      expect(mockInvoke).toHaveBeenCalledWith('contact:getNotes', {
        contact_id: COMPANY_ID,
      });
    });
    expect(result.current.notes).toEqual([]);
  });

  it('refetchNotes re-runs the notes fetch', async () => {
    mockHappyPath([]);

    const { result } = renderHook(() => useCompanyDetail(COMPANY_ID));

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith('contact:getNotes', {
        contact_id: COMPANY_ID,
      });
    });

    mockHappyPath([
      {
        id: 'note-2',
        type: 'Note',
        properties: { title: 'Second note', content: 'Body' },
        createdAt: '2026-08-08T09:00:00.000Z',
      },
    ]);

    await act(async () => {
      result.current.refetchNotes();
    });

    await waitFor(() => {
      expect(result.current.notes).toHaveLength(1);
    });
    expect(result.current.notes[0].title).toBe('Second note');
  });
});
