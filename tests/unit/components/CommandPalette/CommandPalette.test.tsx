/**
 * CommandPalette Component Tests
 *
 * Story 3.3: Cmd+K Command Palette
 * Story 16.4: Unified search, slash commands & recent activity
 * - AC #1: Cmd+K opens palette with focused search input
 * - AC #2: Search results show contacts and companies
 * - AC #3: Arrow key navigation and Enter to select
 * - AC #4: Escape closes palette
 * - AC #5: "/" prefix shows slash commands
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router-dom';
import { CommandPalette } from '../../../../src/renderer/src/components/CommandPalette/CommandPalette';

// Mock useContactTextSearch
const mockSetSearchQuery = vi.fn();
const mockClearSearch = vi.fn();
let mockResults: any[] = [];
let mockIsSearching = false;
let mockHasSearched = false;
let mockHasMore = false;

vi.mock(
  '../../../../src/renderer/src/hooks/domain/useContactTextSearch',
  () => ({
    useContactTextSearch: () => ({
      results: mockResults,
      isSearching: mockIsSearching,
      setSearchQuery: mockSetSearchQuery,
      clearSearch: mockClearSearch,
      hasSearched: mockHasSearched,
      hasMore: mockHasMore,
    }),
  })
);

// Mock useNavigationHistory (Story 3.8)
let mockRecentEntries: any[] = [];
let mockIsLoadingRecent = false;
const mockFetchRecent = vi.fn();

vi.mock(
  '../../../../src/renderer/src/hooks/domain/useNavigationHistory',
  () => ({
    useNavigationHistory: () => ({
      recentEntries: mockRecentEntries,
      frequentEntries: [],
      isLoading: mockIsLoadingRecent,
      error: null,
      fetchRecent: mockFetchRecent,
      refresh: vi.fn(),
    }),
  })
);

// Mock useUIStore (used by commands and create-from-search, by every
// navigating result through `navigateClassic` — Story 86.9 — and by the
// shadcn Dialog root's modal presence — Story 86.2)
const mockNavigateClassic = vi.fn();
const mockSetShowGlobalAddModal = vi.fn();
const mockSetShowGlobalAddCompanyModal = vi.fn();
vi.mock('../../../../src/renderer/src/stores/uiStore', () => {
  const storeState = () => ({
    navigateClassic: mockNavigateClassic,
    setShowGlobalAddModal: mockSetShowGlobalAddModal,
    setShowGlobalAddCompanyModal: mockSetShowGlobalAddCompanyModal,
    incrementModalCount: vi.fn(),
    decrementModalCount: vi.fn(),
  });
  return {
    useUIStore: Object.assign(
      (selector: (state: ReturnType<typeof storeState>) => unknown) =>
        selector(storeState()),
      { getState: storeState }
    ),
  };
});

// Mock react-i18next
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: any) => {
      const translations: Record<string, string> = {
        'commandPalette.title': 'Command Palette',
        'commandPalette.description':
          'Search contacts, companies or type / for commands. Use arrow keys to navigate and Enter to select.',
        'commandPalette.searchPlaceholder':
          'Search contacts, companies or type / for commands...',
        'commandPalette.commandPlaceholder': 'Type a command...',
        'commandPalette.noCommandsFound': 'No commands found.',
        'commandPalette.noContactsFound': 'No contacts found.',
        'commandPalette.noResultsFor': `No results for "${options?.query || ''}"`,
        'commandPalette.semanticMatches': 'Similar matches',
        'commandPalette.semanticNotReady':
          'Semantic search is not ready yet, so only exact matches are shown.',
        'commandPalette.createNewContact': 'Create new contact',
        'commandPalette.createContactNamed': `Create "${options?.name || ''}"`,
        'commandPalette.createCompanyNamed': `Create company "${options?.name || ''}"`,
        'commandPalette.recentUpdates': 'Recent Updates',
        'commandPalette.startTyping': 'Start typing to search contacts...',
        'commandPalette.jobAtCompany': `${options?.jobTitle || ''} at ${options?.company || ''}`,
        'commandPalette.commandsHeading': 'Commands',
        'commandPalette.commands.createContact': '/create contact',
        'commandPalette.commands.createCompany': '/create company',
        'commandPalette.commands.recent': '/recent',
        'commandPalette.commands.activity': '/activity',
        'commandPalette.commands.settings': 'Settings',
        'commandPalette.commands.goToDashboard': 'Go to Dashboard',
        'commandPalette.commands.goToContacts': 'Go to Contacts',
        'commandPalette.commands.goToCompanies': 'Go to Companies',
        'commandPalette.keyboard.toClose': 'to close',
        'commandPalette.keyboard.toToggle': 'toggle',
        'commandPalette.lastInteraction.today': 'Today',
        'commandPalette.lastInteraction.yesterday': 'Yesterday',
        'commandPalette.lastInteraction.daysAgo': `${options?.count || 0} days ago`,
        'commandPalette.lastInteraction.weeksAgo': `${options?.count || 0} weeks ago`,
        'commandPalette.lastInteraction.monthsAgo': `${options?.count || 0} months ago`,
        'contactSearch.moreResults': `Only the first ${options?.count} results are shown. Type more to narrow the search.`,
        'navigation.commands': 'Commands',
        'navigation.contacts': 'Contacts',
        'navigation.companies': 'Companies',
        'navigation.recent': 'Recent',
      };
      return translations[key] || key;
    },
    i18n: {
      changeLanguage: vi.fn(),
    },
  }),
}));

// Wrapper with router context
const renderWithRouter = (ui: React.ReactElement) => {
  return render(<BrowserRouter>{ui}</BrowserRouter>);
};

describe('CommandPalette', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockResults = [];
    mockIsSearching = false;
    mockHasSearched = false;
    mockHasMore = false;
    mockRecentEntries = [];
    mockIsLoadingRecent = false;

    // Mock window.kg.search.semantic for semantic search fallback
    (window as any).kg = {
      search: {
        semantic: vi.fn().mockResolvedValue({ success: true, data: [] }),
      },
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('basic rendering', () => {
    it('should not render when closed', () => {
      renderWithRouter(<CommandPalette open={false} onOpenChange={vi.fn()} />);

      expect(
        screen.queryByTestId('command-palette-input')
      ).not.toBeInTheDocument();
    });

    it('should render when open', () => {
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      expect(screen.getByTestId('command-palette-input')).toBeInTheDocument();
    });

    it('should have accessible title and description', () => {
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      expect(screen.getByText('Command Palette')).toBeInTheDocument();
      expect(
        screen.getByText(/Search contacts, companies or type \/ for commands/i)
      ).toBeInTheDocument();
    });
  });

  describe('search functionality (AC #2)', () => {
    it('should show placeholder text with slash command hint', () => {
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      expect(
        screen.getByPlaceholderText(
          'Search contacts, companies or type / for commands...'
        )
      ).toBeInTheDocument();
    });

    it('should call setSearchQuery when typing', async () => {
      const user = userEvent.setup();
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, 'John');

      expect(mockSetSearchQuery).toHaveBeenCalled();
    });

    it('should display contact search results', async () => {
      mockResults = [
        {
          entity: {
            id: 'contact-1',
            type: 'Contact',
            name: 'John Doe',
            properties: {
              company: 'Acme Corp',
              job_title: 'Engineer',
              last_interaction: '2026-02-01',
            },
          },
        },
      ];

      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      // Need to type something to exit default view
      const input = screen.getByTestId('command-palette-input');
      await userEvent.setup().type(input, 'J');

      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText(/Engineer at Acme Corp/)).toBeInTheDocument();
    });

    describe('name and email with no model (Story 90.3)', () => {
      const zoe = {
        entity: {
          id: 'contact-zoe',
          type: 'Contact',
          name: 'Zoé Lefèvre',
          properties: {},
        },
      };

      it.each([['zoe'], ['zoe.lefevre@example.org'], ['lefevre@exa']])(
        'lists the deterministic match for %j and makes no AI call',
        async (query) => {
          mockResults = [zoe];
          mockHasSearched = true;
          const invoke = vi.fn().mockResolvedValue({ success: true, data: [] });
          (window as any).kg = { invoke };
          const user = userEvent.setup();

          renderWithRouter(
            <CommandPalette open={true} onOpenChange={vi.fn()} />
          );
          await user.type(screen.getByTestId('command-palette-input'), query);

          expect(screen.getByText('Zoé Lefèvre')).toBeInTheDocument();
          const channels = invoke.mock.calls.map(([channel]) => channel);
          expect(channels).not.toContain('kg:search:semantic');
          expect(channels).not.toContain('kg:intelligence:nlQuery');
        }
      );

      it('says more results exist after the exact matches', async () => {
        mockResults = [zoe];
        mockHasSearched = true;
        mockHasMore = true;
        const user = userEvent.setup();

        renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);
        await user.type(screen.getByTestId('command-palette-input'), '@gmail');

        expect(
          screen.getByTestId('command-palette-more-results')
        ).toHaveTextContent(
          'Only the first 1 results are shown. Type more to narrow the search.'
        );
      });

      it('shows no hint when every match is listed', async () => {
        mockResults = [zoe];
        mockHasSearched = true;
        const user = userEvent.setup();

        renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);
        await user.type(screen.getByTestId('command-palette-input'), 'zoe');

        expect(
          screen.queryByTestId('command-palette-more-results')
        ).not.toBeInTheDocument();
      });
    });

    it('should display avatar with initials fallback', async () => {
      mockResults = [
        {
          entity: {
            id: 'contact-1',
            type: 'Contact',
            name: 'John Doe',
            properties: {},
          },
        },
      ];

      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      const input = screen.getByTestId('command-palette-input');
      await userEvent.setup().type(input, 'J');

      expect(screen.getByText('JD')).toBeInTheDocument();
    });

    it('should display company search results under Companies heading', async () => {
      mockResults = [
        {
          entity: {
            id: 'company-1',
            type: 'Company',
            name: 'TechStart Inc',
            properties: { industry: 'Technology' },
          },
        },
        {
          entity: {
            id: 'contact-1',
            type: 'Contact',
            name: 'John Doe',
            properties: { company: 'Acme Corp' },
          },
        },
      ];

      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      const input = screen.getByTestId('command-palette-input');
      await userEvent.setup().type(input, 'T');

      // Both contact and company results should appear
      expect(screen.getByText('TechStart Inc')).toBeInTheDocument();
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      // Company results under "Companies" heading, Contact results under "Contacts" heading
      expect(screen.getByText('Contacts')).toBeInTheDocument();
      expect(screen.getByText('Companies')).toBeInTheDocument();
    });

    it('should navigate to company detail when company result is selected', async () => {
      const onOpenChange = vi.fn();
      mockResults = [
        {
          entity: {
            id: 'company-123',
            type: 'Company',
            name: 'Acme Corp',
            properties: {},
          },
        },
      ];

      renderWithRouter(
        <CommandPalette open={true} onOpenChange={onOpenChange} />
      );

      const input = screen.getByTestId('command-palette-input');
      await userEvent.setup().type(input, 'A');

      const companyItem = screen.getByTestId('contact-item-company-123');
      fireEvent.click(companyItem);

      expect(mockNavigateClassic).toHaveBeenCalledWith(
        '/companies/company-123'
      );
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('should show "No results" with create options when no results', async () => {
      const user = userEvent.setup();
      mockResults = [];

      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, 'xyz');

      // Shows "No results for ..." + create contact + create company options (Story 16.4)
      expect(
        screen.getByTestId('command-palette-no-results')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('command-palette-create-contact')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('command-palette-create-company')
      ).toBeInTheDocument();
    });

    describe('semantic fallback readiness (Story 91.3)', () => {
      const SENTENCE =
        'Semantic search is not ready yet, so only exact matches are shown.';

      it('says semantic search is not ready, keeping the create rows', async () => {
        mockHasSearched = true;
        const invoke = vi.fn().mockResolvedValue({
          success: false,
          error: 'Semantic search is not ready',
          errorCode: 'SEMANTIC_SEARCH_NOT_READY',
        });
        (window as any).kg = { invoke };
        const user = userEvent.setup();

        renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);
        await user.type(screen.getByTestId('command-palette-input'), 'xyz');

        expect(
          await screen.findByTestId('command-palette-semantic-not-ready')
        ).toHaveTextContent(SENTENCE);
        expect(invoke).toHaveBeenCalledWith(
          'kg:search:semantic',
          expect.objectContaining({ query: 'xyz' })
        );
        expect(
          screen.getByTestId('command-palette-no-results')
        ).toBeInTheDocument();
        expect(
          screen.getByTestId('command-palette-create-contact')
        ).toBeInTheDocument();
        expect(
          screen.getByTestId('command-palette-create-company')
        ).toBeInTheDocument();
      });

      it('shows semantic matches and no sentence when the model is present', async () => {
        mockHasSearched = true;
        (window as any).kg = {
          invoke: vi.fn().mockResolvedValue({
            success: true,
            data: [
              {
                entity: {
                  id: 'contact-9',
                  type: 'Contact',
                  name: 'Xavier Yz',
                  properties: {},
                },
                similarity: 0.9,
              },
            ],
          }),
        };
        const user = userEvent.setup();

        renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);
        await user.type(screen.getByTestId('command-palette-input'), 'xyz');

        expect(await screen.findByText('Xavier Yz')).toBeInTheDocument();
        expect(
          screen.queryByTestId('command-palette-semantic-not-ready')
        ).toBeNull();
      });

      it('treats a thrown semantic call as no match, without the sentence', async () => {
        mockHasSearched = true;
        const invoke = vi.fn().mockRejectedValue(new Error('IPC down'));
        (window as any).kg = { invoke };
        const user = userEvent.setup();

        renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);
        await user.type(screen.getByTestId('command-palette-input'), 'xyz');

        expect(
          await screen.findByTestId('command-palette-no-results')
        ).toBeInTheDocument();
        expect(invoke).toHaveBeenCalledWith(
          'kg:search:semantic',
          expect.objectContaining({ query: 'xyz' })
        );
        expect(
          screen.queryByTestId('command-palette-semantic-not-ready')
        ).toBeNull();
      });
    });
  });

  describe('contact selection and navigation (AC #3)', () => {
    it('should navigate to contact detail on selection', async () => {
      const onOpenChange = vi.fn();
      mockResults = [
        {
          entity: {
            id: 'contact-123',
            type: 'Contact',
            name: 'Jane Smith',
            properties: {},
          },
        },
      ];

      renderWithRouter(
        <CommandPalette open={true} onOpenChange={onOpenChange} />
      );

      const input = screen.getByTestId('command-palette-input');
      await userEvent.setup().type(input, 'J');

      const contactItem = screen.getByTestId('contact-item-contact-123');
      fireEvent.click(contactItem);

      expect(mockNavigateClassic).toHaveBeenCalledWith('/contacts/contact-123');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('slash command mode (AC #5)', () => {
    it('should switch to command mode when typing "/"', async () => {
      const user = userEvent.setup();
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, '/');

      // Should show slash commands
      expect(screen.getByText('/create contact')).toBeInTheDocument();
      expect(screen.getByText('/create company')).toBeInTheDocument();
    });

    it('should display available commands in command mode', async () => {
      const user = userEvent.setup();
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, '/');

      expect(screen.getByText('/create contact')).toBeInTheDocument();
      expect(screen.getByText('/create company')).toBeInTheDocument();
      expect(screen.queryByText('/recent')).not.toBeInTheDocument();
      expect(screen.getByTestId('command-item-tasks')).toBeInTheDocument();
      expect(screen.getByTestId('command-item-bookmarks')).toBeInTheDocument();
      expect(screen.getByText('Settings')).toBeInTheDocument();
    });

    it('should filter commands based on query', async () => {
      const user = userEvent.setup();
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, '/set');

      expect(screen.getByText('Settings')).toBeInTheDocument();
      expect(screen.queryByText('/create contact')).not.toBeInTheDocument();
    });

    it('should navigate to settings when Settings command is selected', async () => {
      const onOpenChange = vi.fn();
      const user = userEvent.setup();

      renderWithRouter(
        <CommandPalette open={true} onOpenChange={onOpenChange} />
      );

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, '/');

      const settingsItem = screen.getByTestId('command-item-settings');
      fireEvent.click(settingsItem);

      expect(mockNavigateClassic).toHaveBeenCalledWith('/settings');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('should open contact modal when /create contact is selected', async () => {
      const onOpenChange = vi.fn();
      const user = userEvent.setup();

      renderWithRouter(
        <CommandPalette open={true} onOpenChange={onOpenChange} />
      );

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, '/');

      const createContactItem = screen.getByTestId(
        'command-item-create-contact'
      );
      fireEvent.click(createContactItem);

      expect(mockSetShowGlobalAddModal).toHaveBeenCalledWith(true);
      expect(mockNavigateClassic).not.toHaveBeenCalled();
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('should open company modal when /create company is selected', async () => {
      const onOpenChange = vi.fn();
      const user = userEvent.setup();

      renderWithRouter(
        <CommandPalette open={true} onOpenChange={onOpenChange} />
      );

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, '/');

      const createCompanyItem = screen.getByTestId(
        'command-item-create-company'
      );
      fireEvent.click(createCompanyItem);

      expect(mockSetShowGlobalAddCompanyModal).toHaveBeenCalledWith(true);
      expect(mockNavigateClassic).not.toHaveBeenCalled();
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('default view (empty input)', () => {
    it('should show command examples when input is empty', () => {
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      // Default view shows command examples (recent/activity hidden)
      expect(screen.getByText('/create contact')).toBeInTheDocument();
      expect(screen.getByText('/create company')).toBeInTheDocument();
    });

    it('should show recent updates in default view', () => {
      mockRecentEntries = [
        {
          entityId: 'contact-recent-1',
          entityType: 'Contact',
          entityName: 'Recent John',
          lastVisited: '2026-02-08T12:00:00Z',
          visitCount: 5,
        },
        {
          entityId: 'contact-recent-2',
          entityType: 'Contact',
          entityName: 'Recent Jane',
          lastVisited: '2026-02-07T12:00:00Z',
          visitCount: 3,
        },
      ];

      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      expect(screen.getByText('Recent John')).toBeInTheDocument();
      expect(screen.getByText('Recent Jane')).toBeInTheDocument();
    });

    it('should limit recent entries to 2 in default view', () => {
      mockRecentEntries = [
        {
          entityId: 'contact-1',
          entityType: 'Contact',
          entityName: 'Contact A',
          lastVisited: '2026-02-08T12:00:00Z',
          visitCount: 5,
        },
        {
          entityId: 'contact-2',
          entityType: 'Contact',
          entityName: 'Contact B',
          lastVisited: '2026-02-07T12:00:00Z',
          visitCount: 3,
        },
        {
          entityId: 'contact-3',
          entityType: 'Contact',
          entityName: 'Contact C',
          lastVisited: '2026-02-06T12:00:00Z',
          visitCount: 1,
        },
      ];

      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      expect(screen.getByText('Contact A')).toBeInTheDocument();
      expect(screen.getByText('Contact B')).toBeInTheDocument();
      expect(screen.queryByText('Contact C')).not.toBeInTheDocument();
    });
  });

  describe('closing behavior (AC #4)', () => {
    it('should call onOpenChange(false) when Escape is pressed', async () => {
      const onOpenChange = vi.fn();
      renderWithRouter(
        <CommandPalette open={true} onOpenChange={onOpenChange} />
      );

      fireEvent.keyDown(document, { key: 'Escape' });

      await waitFor(() => {
        expect(onOpenChange).toHaveBeenCalledWith(false);
      });
    });

    it('should clear search when closed', async () => {
      const { rerender } = renderWithRouter(
        <CommandPalette open={true} onOpenChange={vi.fn()} />
      );

      rerender(
        <BrowserRouter>
          <CommandPalette open={false} onOpenChange={vi.fn()} />
        </BrowserRouter>
      );

      expect(mockClearSearch).toHaveBeenCalled();
    });
  });

  describe('keyboard hints', () => {
    it('should display simplified keyboard hints (Esc and Ctrl+K)', () => {
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      expect(screen.getByText('to close')).toBeInTheDocument();
      expect(screen.getByText('toggle')).toBeInTheDocument();
    });
  });

  describe('loading state', () => {
    it('should show loading spinner when searching', () => {
      mockIsSearching = true;

      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      // Look for the spinner element (has animate-spin class)
      const spinners = document.querySelectorAll('.animate-spin');
      expect(spinners.length).toBeGreaterThan(0);
    });
  });

  describe('last interaction formatting', () => {
    it('should display "Today" for recent interactions', async () => {
      const today = new Date().toISOString();
      mockResults = [
        {
          entity: {
            id: 'contact-1',
            type: 'Contact',
            name: 'Recent Contact',
            properties: {
              last_interaction: today,
            },
          },
        },
      ];

      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      const input = screen.getByTestId('command-palette-input');
      await userEvent.setup().type(input, 'R');

      expect(screen.getByText('Today')).toBeInTheDocument();
    });

    it('should display "Yesterday" for day-old interactions', async () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      mockResults = [
        {
          entity: {
            id: 'contact-1',
            type: 'Contact',
            name: 'Yesterday Contact',
            properties: {
              last_interaction: yesterday.toISOString(),
            },
          },
        },
      ];

      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      const input = screen.getByTestId('command-palette-input');
      await userEvent.setup().type(input, 'Y');

      expect(screen.getByText('Yesterday')).toBeInTheDocument();
    });
  });

  describe('recent navigation (Story 3.8, AC #4)', () => {
    it('should show recent contacts in default view', () => {
      mockRecentEntries = [
        {
          entityId: 'contact-recent-1',
          entityType: 'Contact',
          entityName: 'Recent John',
          lastVisited: '2026-02-08T12:00:00Z',
          visitCount: 5,
        },
      ];

      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      expect(screen.getByText('Recent John')).toBeInTheDocument();
    });

    it('should hide recent contacts when user types a search query', async () => {
      const user = userEvent.setup();
      mockRecentEntries = [
        {
          entityId: 'contact-recent-1',
          entityType: 'Contact',
          entityName: 'Recent John',
          lastVisited: '2026-02-08T12:00:00Z',
          visitCount: 1,
        },
      ];

      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      // Initially visible
      expect(screen.getByText('Recent John')).toBeInTheDocument();

      // Type in search
      const input = screen.getByTestId('command-palette-input');
      await user.type(input, 'xyz');

      // Should no longer show recent section (search results shown instead)
      expect(screen.queryByText('Recent John')).not.toBeInTheDocument();
    });

    it('should navigate to contact when clicking on recent entry', async () => {
      const onOpenChange = vi.fn();
      mockRecentEntries = [
        {
          entityId: 'contact-recent-1',
          entityType: 'Contact',
          entityName: 'Recent John',
          lastVisited: '2026-02-08T12:00:00Z',
          visitCount: 5,
        },
      ];

      renderWithRouter(
        <CommandPalette open={true} onOpenChange={onOpenChange} />
      );

      const recentItem = screen.getByTestId('recent-item-contact-recent-1');
      fireEvent.click(recentItem);

      expect(mockNavigateClassic).toHaveBeenCalledWith(
        '/contacts/contact-recent-1'
      );
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('should show company entries with correct navigation', async () => {
      const onOpenChange = vi.fn();
      mockRecentEntries = [
        {
          entityId: 'company-recent-1',
          entityType: 'Company',
          entityName: 'Acme Corp',
          lastVisited: '2026-02-08T12:00:00Z',
          visitCount: 10,
        },
      ];

      renderWithRouter(
        <CommandPalette open={true} onOpenChange={onOpenChange} />
      );

      expect(screen.getByText('Acme Corp')).toBeInTheDocument();

      const recentItem = screen.getByTestId('recent-item-company-recent-1');
      fireEvent.click(recentItem);

      expect(mockNavigateClassic).toHaveBeenCalledWith(
        '/companies/company-recent-1'
      );
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });
});
