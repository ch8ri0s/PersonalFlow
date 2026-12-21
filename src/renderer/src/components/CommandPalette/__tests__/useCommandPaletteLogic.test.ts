// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Tests for useCommandPaletteLogic hook and its exported helpers.
 *
 * - parseSearchQueryToContactData: pure function tests (no hooks)
 * - useFormatLastInteraction: hook returning a date-formatting callback
 * - useCommandPaletteLogic: orchestrator hook (navigation, commands, search)
 *
 * Every navigating result goes through the store's `navigateClassic` — the
 * one way to a shell route, in both modes (Story 86.9, AD-116).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// ---------------------------------------------------------------------------
// Hoisted mocks (must be declared before vi.mock calls)
// ---------------------------------------------------------------------------

const {
  mockNavigateClassic,
  mockSetSearchQuery,
  mockClearSearch,
  mockRefreshRecent,
  mockSetShowGlobalAddModal,
  mockSetShowGlobalAddCompanyModal,
  mockNlQuery,
} = vi.hoisted(() => ({
  mockNlQuery: vi.fn(),
  mockNavigateClassic: vi.fn(),
  mockSetSearchQuery: vi.fn(),
  mockClearSearch: vi.fn(),
  mockRefreshRecent: vi.fn(),
  mockSetShowGlobalAddModal: vi.fn(),
  mockSetShowGlobalAddCompanyModal: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      if (opts && 'count' in opts) return `${key}:${opts.count}`;
      return key;
    },
  }),
}));

vi.mock('../../../ipc/clients', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  intelligenceDirectClient: { nlQuery: mockNlQuery },
}));

vi.mock('../../../hooks/domain/useContactTextSearch', () => ({
  useContactTextSearch: () => ({
    results: [],
    isSearching: false,
    setSearchQuery: mockSetSearchQuery,
    clearSearch: mockClearSearch,
    hasSearched: false,
  }),
}));

vi.mock('../../../hooks/domain/useNavigationHistory', () => ({
  useNavigationHistory: () => ({
    recentEntries: [],
    refresh: mockRefreshRecent,
  }),
}));

vi.mock('../../../stores/uiStore', () => {
  const storeState = () => ({
    navigateClassic: mockNavigateClassic,
    setShowGlobalAddModal: mockSetShowGlobalAddModal,
    setShowGlobalAddCompanyModal: mockSetShowGlobalAddCompanyModal,
  });
  return {
    useUIStore: Object.assign(
      (selector: (state: ReturnType<typeof storeState>) => unknown) =>
        selector(storeState()),
      { getState: storeState }
    ),
  };
});

// ---------------------------------------------------------------------------
// Imports (after mocks are declared)
// ---------------------------------------------------------------------------

import {
  parseSearchQueryToContactData,
  useFormatLastInteraction,
  useCommandPaletteLogic,
  COMMANDS,
} from '../useCommandPaletteLogic';

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();
});

// =============================================================================
// parseSearchQueryToContactData
// =============================================================================

describe('parseSearchQueryToContactData', () => {
  it('should return empty object for empty string', () => {
    expect(parseSearchQueryToContactData('')).toEqual({});
  });

  it('should return empty object for whitespace-only string', () => {
    expect(parseSearchQueryToContactData('   ')).toEqual({});
  });

  it('should return email field when query contains "@"', () => {
    const result = parseSearchQueryToContactData('test@email.com');
    expect(result).toEqual({ emails: [{ value: 'test@email.com' }] });
  });

  it('should return email field for partial email with "@"', () => {
    const result = parseSearchQueryToContactData('user@');
    expect(result).toEqual({ emails: [{ value: 'user@' }] });
  });

  it('should return email field when "@" appears in the middle of text', () => {
    const result = parseSearchQueryToContactData('john@company.org');
    expect(result).toEqual({ emails: [{ value: 'john@company.org' }] });
  });

  it('should parse two-word name into firstName and lastName', () => {
    const result = parseSearchQueryToContactData('John Doe');
    expect(result).toEqual({ firstName: 'John', lastName: 'Doe' });
  });

  it('should parse three-word name keeping everything after first space as lastName', () => {
    const result = parseSearchQueryToContactData('John Van Doe');
    expect(result).toEqual({ firstName: 'John', lastName: 'Van Doe' });
  });

  it('should return only firstName for single word', () => {
    const result = parseSearchQueryToContactData('John');
    expect(result).toEqual({ firstName: 'John' });
  });

  it('should trim leading whitespace', () => {
    const result = parseSearchQueryToContactData('  John');
    expect(result).toEqual({ firstName: 'John' });
  });

  it('should trim trailing whitespace', () => {
    const result = parseSearchQueryToContactData('John  ');
    expect(result).toEqual({ firstName: 'John' });
  });

  it('should trim whitespace around a two-word name', () => {
    const result = parseSearchQueryToContactData('  John   Doe  ');
    expect(result).toEqual({ firstName: 'John', lastName: 'Doe' });
  });

  it('should prioritize email detection over name parsing', () => {
    // "John @Doe" contains "@", so it is treated as an email-like value
    const result = parseSearchQueryToContactData('John @Doe');
    expect(result).toEqual({ emails: [{ value: 'John @Doe' }] });
  });
});

// =============================================================================
// COMMANDS constant
// =============================================================================

describe('COMMANDS', () => {
  it('should contain the expected command ids', () => {
    const ids = COMMANDS.map((cmd) => cmd.id);
    expect(ids).toContain('create-contact');
    expect(ids).toContain('create-company');
    expect(ids).not.toContain('recent');
    expect(ids).not.toContain('activity');
    expect(ids).toEqual(
      expect.arrayContaining([
        'tasks',
        'duplicates',
        'suggestions',
        'recheck-queue',
        'bookmarks',
      ])
    );
    expect(ids).toContain('settings');
    expect(ids).toContain('dashboard');
    expect(ids).toContain('contacts');
    expect(ids).toContain('companies');
  });

  it('should have 11 commands', () => {
    expect(COMMANDS).toHaveLength(11);
  });

  it('advertises no keyboard shortcut that the shell does not implement', () => {
    expect(COMMANDS.filter((cmd) => cmd.shortcut)).toEqual([]);
  });

  it('should have labelKey and action on every command', () => {
    for (const cmd of COMMANDS) {
      expect(cmd.labelKey).toBeTruthy();
      expect(typeof cmd.action).toBe('function');
    }
  });

  it('should use slash-prefixed label keys for new commands', () => {
    const createContact = COMMANDS.find((c) => c.id === 'create-contact');
    expect(createContact?.labelKey).toBe(
      'commandPalette.commands.createContact'
    );

    const createCompany = COMMANDS.find((c) => c.id === 'create-company');
    expect(createCompany?.labelKey).toBe(
      'commandPalette.commands.createCompany'
    );
  });
});

// =============================================================================
// useFormatLastInteraction
// =============================================================================

describe('useFormatLastInteraction', () => {
  it('should return empty string for undefined date', () => {
    const { result } = renderHook(() => useFormatLastInteraction());
    expect(result.current(undefined)).toBe('');
  });

  it('should return empty string for empty date string', () => {
    const { result } = renderHook(() => useFormatLastInteraction());
    expect(result.current('')).toBe('');
  });

  it('should return "today" key for today', () => {
    const { result } = renderHook(() => useFormatLastInteraction());
    const today = new Date().toISOString();
    expect(result.current(today)).toBe('commandPalette.lastInteraction.today');
  });

  it('should return "yesterday" key for yesterday', () => {
    const { result } = renderHook(() => useFormatLastInteraction());
    const yesterday = new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString();
    expect(result.current(yesterday)).toBe(
      'commandPalette.lastInteraction.yesterday'
    );
  });

  it('should return "daysAgo" key with count for 3 days ago', () => {
    const { result } = renderHook(() => useFormatLastInteraction());
    const threeDaysAgo = new Date(
      Date.now() - 1000 * 60 * 60 * 24 * 3
    ).toISOString();
    expect(result.current(threeDaysAgo)).toBe(
      'commandPalette.lastInteraction.daysAgo:3'
    );
  });

  it('should return "weeksAgo" key for 10 days ago', () => {
    const { result } = renderHook(() => useFormatLastInteraction());
    const tenDaysAgo = new Date(
      Date.now() - 1000 * 60 * 60 * 24 * 10
    ).toISOString();
    expect(result.current(tenDaysAgo)).toBe(
      'commandPalette.lastInteraction.weeksAgo:1'
    );
  });

  it('should return "monthsAgo" key for 60 days ago', () => {
    const { result } = renderHook(() => useFormatLastInteraction());
    const sixtyDaysAgo = new Date(
      Date.now() - 1000 * 60 * 60 * 24 * 60
    ).toISOString();
    expect(result.current(sixtyDaysAgo)).toBe(
      'commandPalette.lastInteraction.monthsAgo:2'
    );
  });

  it('should return toLocaleDateString for dates over a year ago', () => {
    const { result } = renderHook(() => useFormatLastInteraction());
    const twoYearsAgo = new Date(
      Date.now() - 1000 * 60 * 60 * 24 * 400
    ).toISOString();
    const formatted = result.current(twoYearsAgo);
    // Should be a locale date string, not an i18n key
    expect(formatted).not.toContain('commandPalette.');
    expect(formatted.length).toBeGreaterThan(0);
  });
});

// =============================================================================
// useCommandPaletteLogic
// =============================================================================

describe('useCommandPaletteLogic', () => {
  const mockOnOpenChange = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ---------------------------------------------------------------------------
  // Initial state
  // ---------------------------------------------------------------------------

  describe('initial state', () => {
    it('should initialize with empty input value', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(false, mockOnOpenChange)
      );
      expect(result.current.inputValue).toBe('');
    });

    it('should not be in command mode initially', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(false, mockOnOpenChange)
      );
      expect(result.current.isCommandMode).toBe(false);
    });

    it('should show recent entries when input is empty and not in command mode', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(false, mockOnOpenChange)
      );
      expect(result.current.showRecent).toBe(true);
    });

    it('should have empty results initially', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(false, mockOnOpenChange)
      );
      expect(result.current.results).toEqual([]);
    });

    it('should have empty semantic results initially', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(false, mockOnOpenChange)
      );
      expect(result.current.semanticResults).toEqual([]);
    });

    it('should have empty filtered commands initially', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(false, mockOnOpenChange)
      );
      expect(result.current.filteredCommands).toEqual([]);
    });

    it('should show default view when input is empty', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(false, mockOnOpenChange)
      );
      expect(result.current.showDefaultView).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // Command mode detection (/ prefix)
  // ---------------------------------------------------------------------------

  describe('command mode', () => {
    it('should enter command mode when input starts with "/"', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.setInputValue('/');
      });

      expect(result.current.isCommandMode).toBe(true);
    });

    it('should return all commands when "/" is typed with no filter', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.setInputValue('/');
      });

      expect(result.current.filteredCommands).toHaveLength(COMMANDS.length);
    });

    it('should not show recent entries in command mode', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.setInputValue('/');
      });

      expect(result.current.showRecent).toBe(false);
    });

    it('should not show recent entries when input has non-empty search text', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.setInputValue('John');
      });

      expect(result.current.showRecent).toBe(false);
    });

    it('should not enter command mode with ">" prefix (legacy)', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.setInputValue('>');
      });

      expect(result.current.isCommandMode).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // handleSelectCommand
  // ---------------------------------------------------------------------------

  describe('handleSelectCommand', () => {
    it('should close the palette when a command is selected', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.handleSelectCommand(
          COMMANDS.find((c) => c.id === 'settings')!
        );
      });

      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
    });

    it('should open global add modal for "create-contact" command', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.handleSelectCommand(
          COMMANDS.find((c) => c.id === 'create-contact')!
        );
      });

      expect(mockSetShowGlobalAddModal).toHaveBeenCalledWith(true);
      expect(mockNavigateClassic).not.toHaveBeenCalled();
    });

    it('should open company modal for "create-company" command', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.handleSelectCommand(
          COMMANDS.find((c) => c.id === 'create-company')!
        );
      });

      expect(mockSetShowGlobalAddCompanyModal).toHaveBeenCalledWith(true);
      expect(mockNavigateClassic).not.toHaveBeenCalled();
    });

    it.each([
      ['tasks', '/tasks'],
      ['duplicates', '/duplicates'],
      ['suggestions', '/suggestions'],
      ['recheck-queue', '/recheck-queue'],
      ['bookmarks', '/bookmarks'],
      ['settings', '/settings'],
      ['dashboard', '/dashboard'],
      ['contacts', '/contacts'],
      ['companies', '/companies'],
    ])('should navigate to %s → %s', (commandId, route) => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.handleSelectCommand(
          COMMANDS.find((c) => c.id === commandId)!
        );
      });

      expect(mockNavigateClassic).toHaveBeenCalledWith(route);
    });

    it('should call command.action() for unknown command ids', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );
      const mockAction = vi.fn();
      const customCommand = {
        id: 'custom-action',
        labelKey: 'commandPalette.commands.custom',
        action: mockAction,
      };

      act(() => {
        result.current.handleSelectCommand(customCommand);
      });

      expect(mockAction).toHaveBeenCalledTimes(1);
      expect(mockNavigateClassic).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // handleSelectEntity
  // ---------------------------------------------------------------------------

  describe('handleSelectEntity', () => {
    it('should navigate to /contacts/:id for Contact type', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.handleSelectEntity('entity-1', 'Contact');
      });

      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
      expect(mockNavigateClassic).toHaveBeenCalledWith('/contacts/entity-1');
    });

    it('should navigate to /companies/:id for Company type', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.handleSelectEntity('entity-2', 'Company');
      });

      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
      expect(mockNavigateClassic).toHaveBeenCalledWith('/companies/entity-2');
    });
  });

  // ---------------------------------------------------------------------------
  // handleSelectRecentEntry
  // ---------------------------------------------------------------------------

  describe('handleSelectRecentEntry', () => {
    it('should navigate to /contacts/:id for Contact type', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.handleSelectRecentEntry('entity-1', 'Contact');
      });

      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
      expect(mockNavigateClassic).toHaveBeenCalledWith('/contacts/entity-1');
    });

    it('should navigate to /companies/:id for Company type', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.handleSelectRecentEntry('entity-2', 'Company');
      });

      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
      expect(mockNavigateClassic).toHaveBeenCalledWith('/companies/entity-2');
    });
  });

  // ---------------------------------------------------------------------------
  // handleCreateFromSearch
  // ---------------------------------------------------------------------------

  describe('handleCreateFromSearch', () => {
    it('should close palette and open global add modal with parsed contact data', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.setInputValue('John Doe');
      });

      act(() => {
        result.current.handleCreateFromSearch();
      });

      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
      expect(mockSetShowGlobalAddModal).toHaveBeenCalledWith(true, {
        firstName: 'John',
        lastName: 'Doe',
      });
    });

    it('should pass email data when search query contains "@"', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.setInputValue('jane@example.com');
      });

      act(() => {
        result.current.handleCreateFromSearch();
      });

      expect(mockSetShowGlobalAddModal).toHaveBeenCalledWith(true, {
        emails: [{ value: 'jane@example.com' }],
      });
    });

    it('should pass empty object when search query is empty', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.handleCreateFromSearch();
      });

      expect(mockSetShowGlobalAddModal).toHaveBeenCalledWith(true, {});
    });
  });

  // ---------------------------------------------------------------------------
  // handleCreateCompanyFromSearch
  // ---------------------------------------------------------------------------

  describe('handleCreateCompanyFromSearch', () => {
    it('should close palette and open company modal with name', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.setInputValue('Acme Corp');
      });

      act(() => {
        result.current.handleCreateCompanyFromSearch();
      });

      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
      expect(mockSetShowGlobalAddCompanyModal).toHaveBeenCalledWith(true, {
        name: 'Acme Corp',
      });
    });

    it('should pass empty object when search query is empty', () => {
      const { result } = renderHook(() =>
        useCommandPaletteLogic(true, mockOnOpenChange)
      );

      act(() => {
        result.current.handleCreateCompanyFromSearch();
      });

      expect(mockSetShowGlobalAddCompanyModal).toHaveBeenCalledWith(true, {});
    });
  });

  // ---------------------------------------------------------------------------
  // Reset on close
  // ---------------------------------------------------------------------------

  describe('reset on close', () => {
    it('should clear input value when palette closes', () => {
      const { result, rerender } = renderHook(
        ({ open }) => useCommandPaletteLogic(open, mockOnOpenChange),
        { initialProps: { open: true } }
      );

      act(() => {
        result.current.setInputValue('test query');
      });

      expect(result.current.inputValue).toBe('test query');

      rerender({ open: false });

      expect(result.current.inputValue).toBe('');
    });

    it('should call clearSearch when palette closes', () => {
      const { rerender } = renderHook(
        ({ open }) => useCommandPaletteLogic(open, mockOnOpenChange),
        { initialProps: { open: true } }
      );

      rerender({ open: false });

      expect(mockClearSearch).toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // Refresh on open
  // ---------------------------------------------------------------------------

  describe('refresh on open', () => {
    it('should refresh recent entries when palette opens', () => {
      renderHook(({ open }) => useCommandPaletteLogic(open, mockOnOpenChange), {
        initialProps: { open: true },
      });

      expect(mockRefreshRecent).toHaveBeenCalled();
    });
  });
});

// =============================================================================
// Story 91.5: plain-language question states
// =============================================================================

describe('useCommandPaletteLogic — NL question (Story 91.5)', () => {
  const onOpenChange = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('an over-cap question shows tooLong and makes no IPC call', async () => {
    const { result } = renderHook(() =>
      useCommandPaletteLogic(true, onOpenChange)
    );

    act(() => {
      result.current.setInputValue(`who ${'a'.repeat(600)}?`);
    });

    expect(result.current.isNlMode).toBe(true);
    expect(result.current.nlError).toBe('tooLong');
    // Past the 500 ms debounce: still no call.
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(mockNlQuery).not.toHaveBeenCalled();
  });

  it('a question at exactly 500 characters is sent', async () => {
    mockNlQuery.mockResolvedValue({ success: true, data: { results: [] } });
    const question = `who ${'a'.repeat(496)}`;
    expect(question).toHaveLength(500);
    const { result } = renderHook(() =>
      useCommandPaletteLogic(true, onOpenChange)
    );

    act(() => {
      result.current.setInputValue(question);
    });

    await waitFor(() => expect(mockNlQuery).toHaveBeenCalledWith(question), {
      timeout: 2000,
    });
    expect(result.current.nlError).toBeNull();
  });

  it.each([
    ['NL_QUERY_TOO_LONG', 'tooLong'],
    ['NL_QUERY_NO_PROVIDER', 'noProvider'],
    ['NL_QUERY_PARSE_ERROR', 'parseError'],
    ['NL_QUERY_PLAN_INVALID', 'parseError'],
  ])('error code %s → %s', async (errorCode, expected) => {
    mockNlQuery.mockResolvedValue({ success: false, errorCode });
    const { result } = renderHook(() =>
      useCommandPaletteLogic(true, onOpenChange)
    );

    act(() => {
      result.current.setInputValue('who works at Acme?');
    });

    await waitFor(() => expect(result.current.nlError).toBe(expected), {
      timeout: 2000,
    });
  });

  it('the local AI setup link closes the palette and opens the local AI guide (Story 91.9)', () => {
    const { result } = renderHook(() =>
      useCommandPaletteLogic(true, onOpenChange)
    );

    act(() => {
      result.current.handleOpenLocalAISetup();
    });

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(mockNavigateClassic).toHaveBeenCalledWith('/settings', {
      openLocalAIGuide: true,
    });
  });
});
