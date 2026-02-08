/**
 * CommandPalette Component Tests
 *
 * Story 3.3: Cmd+K Command Palette
 * - AC #1: Cmd+K opens palette with focused search input
 * - AC #2: Search results show avatar, name, company, role, last interaction
 * - AC #3: Arrow key navigation and Enter to select
 * - AC #4: Escape closes palette
 * - AC #5: ">" prefix shows commands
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

vi.mock(
  '../../../../src/renderer/src/hooks/domain/useContactTextSearch',
  () => ({
    useContactTextSearch: () => ({
      results: mockResults,
      isSearching: mockIsSearching,
      setSearchQuery: mockSetSearchQuery,
      clearSearch: mockClearSearch,
    }),
  })
);

// Mock useNavigate
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// Wrapper with router context
const renderWithRouter = (ui: React.ReactElement) => {
  return render(<BrowserRouter>{ui}</BrowserRouter>);
};

describe('CommandPalette', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockResults = [];
    mockIsSearching = false;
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
        screen.getByText(/Search for contacts or type > for commands/i)
      ).toBeInTheDocument();
    });
  });

  describe('search functionality (AC #2)', () => {
    it('should show placeholder text when empty', () => {
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      expect(
        screen.getByPlaceholderText('Search contacts or type > for commands...')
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

      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText(/Engineer at Acme Corp/)).toBeInTheDocument();
    });

    it('should display avatar with initials fallback', () => {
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

      expect(screen.getByText('JD')).toBeInTheDocument();
    });

    it('should show "No contacts found" when no results', async () => {
      const user = userEvent.setup();
      mockResults = [];

      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, 'xyz');

      expect(screen.getByText('No contacts found.')).toBeInTheDocument();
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

      const contactItem = screen.getByTestId('contact-item-contact-123');
      fireEvent.click(contactItem);

      expect(mockNavigate).toHaveBeenCalledWith('/contacts/contact-123');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('command mode (AC #5)', () => {
    it('should switch to command mode when typing ">"', async () => {
      const user = userEvent.setup();
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, '>');

      expect(
        screen.getByPlaceholderText('Type a command...')
      ).toBeInTheDocument();
    });

    it('should display available commands in command mode', async () => {
      const user = userEvent.setup();
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, '>');

      expect(screen.getByText('New Contact')).toBeInTheDocument();
      expect(screen.getByText('Settings')).toBeInTheDocument();
      expect(screen.getByText('Go to Dashboard')).toBeInTheDocument();
    });

    it('should filter commands based on query', async () => {
      const user = userEvent.setup();
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, '>set');

      expect(screen.getByText('Settings')).toBeInTheDocument();
      expect(screen.queryByText('New Contact')).not.toBeInTheDocument();
    });

    it('should navigate to settings when Settings command is selected', async () => {
      const onOpenChange = vi.fn();
      const user = userEvent.setup();

      renderWithRouter(
        <CommandPalette open={true} onOpenChange={onOpenChange} />
      );

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, '>');

      const settingsItem = screen.getByTestId('command-item-settings');
      fireEvent.click(settingsItem);

      expect(mockNavigate).toHaveBeenCalledWith('/settings');
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('should navigate to contacts when Go to Contacts command is selected', async () => {
      const onOpenChange = vi.fn();
      const user = userEvent.setup();

      renderWithRouter(
        <CommandPalette open={true} onOpenChange={onOpenChange} />
      );

      const input = screen.getByTestId('command-palette-input');
      await user.type(input, '>');

      const contactsItem = screen.getByTestId('command-item-contacts');
      fireEvent.click(contactsItem);

      expect(mockNavigate).toHaveBeenCalledWith('/contacts');
      expect(onOpenChange).toHaveBeenCalledWith(false);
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
    it('should display keyboard navigation hints', () => {
      renderWithRouter(<CommandPalette open={true} onOpenChange={vi.fn()} />);

      expect(screen.getByText('to navigate')).toBeInTheDocument();
      expect(screen.getByText('to select')).toBeInTheDocument();
      expect(screen.getByText('to close')).toBeInTheDocument();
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
    it('should display "Today" for recent interactions', () => {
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

      expect(screen.getByText('Today')).toBeInTheDocument();
    });

    it('should display "Yesterday" for day-old interactions', () => {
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

      expect(screen.getByText('Yesterday')).toBeInTheDocument();
    });
  });
});
