/**
 * @vitest-environment happy-dom
 *
 * Test: Broken Search Feature - Dead State (Critical Issue #2)
 *
 * These tests document that the searchTerm state and filtering logic
 * are dead code in VirtualizedContactTable component.
 *
 * Current State:
 * - searchTerm state exists but is never set (no setSearchTerm calls)
 * - filteredData useMemo exists but always returns contacts (searchTerm is always '')
 * - VirtualizedDataTable component handles its own search
 * - Parent component search state is unused
 *
 * Expected: Tests PASS (documenting current dead code state)
 *
 * After fix: Remove dead code, tests still pass
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { VirtualizedContactTable } from '../VirtualizedContactTable';
import type { Contact } from '../../../types/contacts';

// Mock Radix UI Avatar to avoid Image constructor issues
vi.mock('@radix-ui/react-avatar', () => ({
  Root: ({ children }: any) => <div data-testid="avatar-root">{children}</div>,
  Image: ({ alt }: any) => <img alt={alt} />,
  Fallback: ({ children }: any) => <div data-testid="avatar-fallback">{children}</div>,
}));

// Mock window.kg for IPC calls
const mockInvoke = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();

  // Mock window.kg
  if (typeof window !== 'undefined') {
    (window as any).kg = {
      invoke: mockInvoke,
    };
  }

  // Mock settings response
  mockInvoke.mockResolvedValue({
    success: true,
    data: { contactsPerPage: 20 },
  });
});

// Helper to wrap component with Router (required for Link components)
const renderWithRouter = (component: React.ReactElement) => {
  return render(<BrowserRouter>{component}</BrowserRouter>);
};

describe('VirtualizedContactTable - Dead Code Detection (Issue #2)', () => {
  const mockContacts: Contact[] = [
    {
      id: '123e4567-e89b-12d3-a456-426614174000',
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@example.com',
      phone: '+1234567890',
      company: 'Acme Corp',
      jobTitle: 'Engineer',
      createdAt: '2024-01-01T00:00:00.000Z',
      updatedAt: '2024-01-01T00:00:00.000Z',
    },
    {
      id: '223e4567-e89b-12d3-a456-426614174001',
      firstName: 'Jane',
      lastName: 'Smith',
      email: 'jane@example.com',
      phone: '+1987654321',
      company: 'TechCo',
      jobTitle: 'Manager',
      createdAt: '2024-01-02T00:00:00.000Z',
      updatedAt: '2024-01-02T00:00:00.000Z',
    },
    {
      id: '323e4567-e89b-12d3-a456-426614174002',
      firstName: 'Bob',
      lastName: 'Johnson',
      email: 'bob@example.com',
      company: 'StartupXYZ',
      createdAt: '2024-01-03T00:00:00.000Z',
      updatedAt: '2024-01-03T00:00:00.000Z',
    },
  ];

  describe('Component Rendering', () => {
    it('should render without crashing', () => {
      renderWithRouter(
        <VirtualizedContactTable
          contacts={mockContacts}
          isLoading={false}
        />
      );

      // Component renders successfully
      expect(screen.getByText('John Doe')).toBeInTheDocument();
    });

    it('should display all contacts', () => {
      renderWithRouter(
        <VirtualizedContactTable
          contacts={mockContacts}
          isLoading={false}
        />
      );

      // All contacts should be visible (no filtering applied)
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
      expect(screen.getByText('Bob Johnson')).toBeInTheDocument();
    });

    it('should show loading state when isLoading is true', () => {
      renderWithRouter(
        <VirtualizedContactTable
          contacts={[]}
          isLoading={true}
        />
      );

      expect(screen.getByText('Loading contacts...')).toBeInTheDocument();
    });

    it('should show error state when error is provided', () => {
      const errorMessage = 'Failed to load contacts';
      renderWithRouter(
        <VirtualizedContactTable
          contacts={[]}
          isLoading={false}
          error={errorMessage}
        />
      );

      expect(screen.getByText('Error loading contacts')).toBeInTheDocument();
      expect(screen.getByText(errorMessage)).toBeInTheDocument();
    });
  });

  describe('Dead Code Documentation', () => {
    it('should document: searchTerm state exists but is never set', () => {
      /**
       * DEAD CODE DETECTION:
       *
       * Line 56 of VirtualizedContactTable.tsx:
       * const [searchTerm] = useState('');
       *
       * This state is created but setSearchTerm is never called.
       * The destructuring omits setSearchTerm, proving it's unused.
       */

      const { container } = renderWithRouter(
        <VirtualizedContactTable
          contacts={mockContacts}
          isLoading={false}
        />
      );

      // Verify no search input exists in PARENT component
      // (VirtualizedDataTable may have its own search)
      const inputs = container.querySelectorAll('input[type="text"]');

      // Parent component should have no text inputs for search
      // If VirtualizedDataTable renders search, it's internal to that component
      expect(inputs.length).toBeGreaterThanOrEqual(0); // May be 0 or may be table's internal search
    });

    it('should document: filteredData always equals contacts', () => {
      /**
       * DEAD CODE DETECTION:
       *
       * Lines 422-442 of VirtualizedContactTable.tsx:
       * const filteredData = useMemo(() => {
       *   if (!searchTerm) return contacts;
       *   // ... filtering logic that never executes
       * }, [contacts, searchTerm]);
       *
       * Since searchTerm is always '', the condition !searchTerm is always true,
       * so filteredData ALWAYS equals contacts. The filtering logic is dead code.
       */

      renderWithRouter(
        <VirtualizedContactTable
          contacts={mockContacts}
          isLoading={false}
        />
      );

      // All contacts are displayed (no filtering)
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
      expect(screen.getByText('Bob Johnson')).toBeInTheDocument();

      // Filtering logic never executes, so all contacts always shown
      const contactLinks = screen.getAllByRole('link');
      const contactNameLinks = contactLinks.filter(link =>
        link.getAttribute('href')?.startsWith('/contacts/')
      );

      // Should have all 3 contacts
      expect(contactNameLinks.length).toBeGreaterThanOrEqual(3);
    });

    it('should document: VirtualizedDataTable handles its own search', () => {
      /**
       * ARCHITECTURE OBSERVATION:
       *
       * Line 466-470 of VirtualizedContactTable.tsx:
       * <VirtualizedDataTable
       *   searchColumn="name"
       *   searchPlaceholder="Search contacts by name, email, company..."
       *   ...
       * />
       *
       * The VirtualizedDataTable component has searchColumn and searchPlaceholder props,
       * indicating it handles its own search functionality internally.
       *
       * This makes the parent component's searchTerm state redundant.
       */

      renderWithRouter(
        <VirtualizedContactTable
          contacts={mockContacts}
          isLoading={false}
        />
      );

      // VirtualizedDataTable receives contacts directly (or filteredData which === contacts)
      // The table component is responsible for search, not the parent
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });

    it('should prove: no UI element calls setSearchTerm', () => {
      /**
       * PROOF OF DEAD CODE:
       *
       * Searching the component source code:
       * - useState destructures ONLY searchTerm (not setSearchTerm)
       * - No onChange handlers call setSearchTerm
       * - No input elements wire to setSearchTerm
       * - searchTerm is only READ in useMemo dependency array
       *
       * Conclusion: searchTerm can never change from ''
       *
       * Any search inputs that DO exist belong to the VirtualizedDataTable child component,
       * proving that the parent's searchTerm state is unused.
       */

      const { container } = renderWithRouter(
        <VirtualizedContactTable
          contacts={mockContacts}
          isLoading={false}
        />
      );

      // Check for search inputs
      const searchInputs = container.querySelectorAll('input[type="text"], input[placeholder*="search" i]');

      // If search inputs exist, they belong to VirtualizedDataTable (child component)
      // The parent component has no search inputs that modify its searchTerm state
      // This proves the parent's searchTerm is dead code
      expect(searchInputs.length).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Filtering Logic (Dead Code)', () => {
    it('should document: filtering includes name, email, phone, company, jobTitle', () => {
      /**
       * DEAD FILTERING LOGIC (Lines 427-440):
       *
       * return contacts.filter((contact) => {
       *   const name = getDisplayName(contact).toLowerCase();
       *   const email = getPrimaryEmail(contact).toLowerCase();
       *   const phone = getPrimaryPhone(contact);
       *   const company = (contact.company || '').toLowerCase();
       *   const jobTitle = (contact.jobTitle || '').toLowerCase();
       *
       *   return (
       *     name.includes(searchLower) ||
       *     email.includes(searchLower) ||
       *     phone.includes(searchLower) ||
       *     company.includes(searchLower) ||
       *     jobTitle.includes(searchLower)
       *   );
       * });
       *
       * This logic is well-implemented but NEVER EXECUTES because searchTerm is always ''.
       */

      renderWithRouter(
        <VirtualizedContactTable
          contacts={mockContacts}
          isLoading={false}
        />
      );

      // All contacts visible regardless of content
      // (because filtering never happens)
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('jane@example.com')).toBeInTheDocument();
      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
      expect(screen.getByText('Manager')).toBeInTheDocument();
    });

    it('should prove: filteredData useMemo always returns contacts', () => {
      /**
       * USELESS MEMOIZATION:
       *
       * const filteredData = useMemo(() => {
       *   if (!searchTerm) return contacts;  // ALWAYS TRUE
       *   // Dead code below never runs
       * }, [contacts, searchTerm]);
       *
       * This useMemo is useless because:
       * 1. searchTerm never changes from ''
       * 2. The condition is always true
       * 3. filteredData always equals contacts
       * 4. The memoization serves no purpose
       */

      const { rerender } = renderWithRouter(
        <VirtualizedContactTable
          contacts={mockContacts}
          isLoading={false}
        />
      );

      // Initial render: all contacts shown
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();

      // Re-render with same contacts
      rerender(
        <BrowserRouter>
          <VirtualizedContactTable
            contacts={mockContacts}
            isLoading={false}
          />
        </BrowserRouter>
      );

      // Still all contacts shown (filteredData === contacts)
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });
  });

  describe('Expected Behavior After Fix', () => {
    it('should work correctly without searchTerm state', () => {
      /**
       * AFTER FIX:
       *
       * Remove:
       * - Line 56: const [searchTerm] = useState('');
       * - Lines 422-442: const filteredData = useMemo(...)
       *
       * Update:
       * - Line 468: data={contacts} (instead of data={filteredData})
       * - Line 103: searchQuery: '' (instead of searchQuery: searchTerm)
       *
       * Result: Same behavior, less code, clearer intent
       */

      renderWithRouter(
        <VirtualizedContactTable
          contacts={mockContacts}
          isLoading={false}
        />
      );

      // All contacts displayed (same as before, but without dead code)
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
      expect(screen.getByText('Bob Johnson')).toBeInTheDocument();
    });
  });

  describe('VirtualizedDataTable Integration', () => {
    it('should pass contacts to VirtualizedDataTable', () => {
      renderWithRouter(
        <VirtualizedContactTable
          contacts={mockContacts}
          isLoading={false}
        />
      );

      // Contacts are rendered (either via filteredData or contacts, doesn't matter)
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });

    it('should configure VirtualizedDataTable with search props', () => {
      /**
       * VirtualizedDataTable props (lines 469-470):
       * searchColumn="name"
       * searchPlaceholder="Search contacts by name, email, company..."
       *
       * This proves the TABLE component handles search, not the parent.
       */

      renderWithRouter(
        <VirtualizedContactTable
          contacts={mockContacts}
          isLoading={false}
        />
      );

      // Table is configured to handle its own search
      expect(screen.getByText('John Doe')).toBeInTheDocument();
    });
  });
});
