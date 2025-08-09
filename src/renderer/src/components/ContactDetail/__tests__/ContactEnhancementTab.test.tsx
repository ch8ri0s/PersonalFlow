import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ContactEnhancementTab } from '../ContactEnhancementTab';
import type { Contact } from '../../../types/contacts';

// Mock the API
const mockApi = {
  invoke: jest.fn(),
};

Object.defineProperty(window, 'api', {
  value: mockApi,
  writable: true,
});

// Mock react-hot-toast
jest.mock('react-hot-toast', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
  },
}));

// Mock LinkedInEnhancementService
jest.mock('../../../services/LinkedInEnhancementService', () => ({
  LinkedInEnhancementService: {
    areCredentialsSet: jest.fn(() => Promise.resolve(true)),
    enhanceContact: jest.fn(() => Promise.resolve({ success: true })),
  },
}));

// Mock contactEnhancement utility
jest.mock('../../../utils/contactEnhancement', () => ({
  enhanceContact: jest.fn(() =>
    Promise.resolve({
      success: true,
      data: {
        changes: [
          { field: 'company', oldValue: 'Old Corp', newValue: 'New Corp' },
          { field: 'title', oldValue: 'Junior Dev', newValue: 'Senior Dev' },
        ],
        relationships: [],
      },
    })
  ),
}));

describe('ContactEnhancementTab', () => {
  const mockContact: Contact = {
    id: 'test-id',
    first_name: 'John',
    last_name: 'Doe',
    company: 'Test Company',
    title: 'Software Engineer',
    user_id: 'user-123',
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z',
  } as any;

  const mockEnhancementHistory = [
    {
      id: 'enhancement-1',
      contact_id: 'test-id',
      source: 'linkedin',
      changes_applied: 2,
      created_at: '2024-01-01T10:00:00Z',
      summary: 'Updated job title and company',
    },
    {
      id: 'enhancement-2',
      contact_id: 'test-id',
      source: 'openai',
      changes_applied: 1,
      created_at: '2024-01-02T10:00:00Z',
      summary: 'Enhanced bio information',
    },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    mockApi.invoke.mockImplementation((channel: string, ...args: any[]) => {
      if (channel === 'contact-enhancement:getHistory') {
        return Promise.resolve(mockEnhancementHistory);
      }
      if (channel === 'contact-enhancement:enhance') {
        return Promise.resolve({ success: true });
      }
      return Promise.resolve({ success: true });
    });
  });

  it('should render enhancement options', () => {
    render(<ContactEnhancementTab contact={mockContact} />);

    expect(screen.getByText(/enhance contact/i)).toBeInTheDocument();
    expect(screen.getByText(/linkedin/i)).toBeInTheDocument();
    expect(screen.getByText(/ai enhancement/i)).toBeInTheDocument();
  });

  it('should display enhancement history', async () => {
    render(<ContactEnhancementTab contact={mockContact} />);

    await waitFor(() => {
      expect(
        screen.getByText('Updated job title and company')
      ).toBeInTheDocument();
      expect(screen.getByText('Enhanced bio information')).toBeInTheDocument();
    });
  });

  it('should show LinkedIn enhancement button', () => {
    render(<ContactEnhancementTab contact={mockContact} />);

    const linkedinButton = screen.getByRole('button', {
      name: /enhance with linkedin/i,
    });
    expect(linkedinButton).toBeInTheDocument();
    expect(linkedinButton).not.toBeDisabled();
  });

  it('should show AI enhancement button', () => {
    render(<ContactEnhancementTab contact={mockContact} />);

    const aiButton = screen.getByRole('button', { name: /enhance with ai/i });
    expect(aiButton).toBeInTheDocument();
    expect(aiButton).not.toBeDisabled();
  });

  it('should handle LinkedIn enhancement', async () => {
    const {
      LinkedInEnhancementService,
    } = require('../../../services/LinkedInEnhancementService');

    render(<ContactEnhancementTab contact={mockContact} />);

    const linkedinButton = screen.getByRole('button', {
      name: /enhance with linkedin/i,
    });
    fireEvent.click(linkedinButton);

    await waitFor(() => {
      expect(LinkedInEnhancementService.enhanceContact).toHaveBeenCalledWith(
        mockContact
      );
    });
  });

  it('should handle AI enhancement', async () => {
    const { enhanceContact } = require('../../../utils/contactEnhancement');

    render(<ContactEnhancementTab contact={mockContact} />);

    const aiButton = screen.getByRole('button', { name: /enhance with ai/i });
    fireEvent.click(aiButton);

    await waitFor(() => {
      expect(enhanceContact).toHaveBeenCalledWith(mockContact.id);
    });
  });

  it('should show loading state during enhancement', async () => {
    const { enhanceContact } = require('../../../utils/contactEnhancement');
    let resolveEnhancement: (value: any) => void;

    enhanceContact.mockReturnValue(
      new Promise((resolve) => {
        resolveEnhancement = resolve;
      })
    );

    render(<ContactEnhancementTab contact={mockContact} />);

    const aiButton = screen.getByRole('button', { name: /enhance with ai/i });
    fireEvent.click(aiButton);

    // Should show loading state
    expect(screen.getByText(/enhancing/i)).toBeInTheDocument();
    expect(aiButton).toBeDisabled();

    // Resolve enhancement
    resolveEnhancement!({
      success: true,
      data: { changes: [], relationships: [] },
    });

    await waitFor(() => {
      expect(screen.queryByText(/enhancing/i)).not.toBeInTheDocument();
    });
  });

  it('should display enhancement results', async () => {
    const { enhanceContact } = require('../../../utils/contactEnhancement');

    render(<ContactEnhancementTab contact={mockContact} />);

    const aiButton = screen.getByRole('button', { name: /enhance with ai/i });
    fireEvent.click(aiButton);

    await waitFor(() => {
      expect(
        screen.getByText(/company.*old corp.*new corp/i)
      ).toBeInTheDocument();
      expect(
        screen.getByText(/title.*junior dev.*senior dev/i)
      ).toBeInTheDocument();
    });
  });

  it('should handle enhancement errors gracefully', async () => {
    const { enhanceContact } = require('../../../utils/contactEnhancement');
    enhanceContact.mockResolvedValue({
      success: false,
      error: 'Enhancement failed',
    });

    render(<ContactEnhancementTab contact={mockContact} />);

    const aiButton = screen.getByRole('button', { name: /enhance with ai/i });
    fireEvent.click(aiButton);

    await waitFor(() => {
      expect(screen.getByText(/enhancement failed/i)).toBeInTheDocument();
    });
  });

  it('should handle missing LinkedIn credentials', async () => {
    const {
      LinkedInEnhancementService,
    } = require('../../../services/LinkedInEnhancementService');
    LinkedInEnhancementService.areCredentialsSet.mockResolvedValue(false);

    render(<ContactEnhancementTab contact={mockContact} />);

    await waitFor(() => {
      const linkedinButton = screen.getByRole('button', {
        name: /enhance with linkedin/i,
      });
      expect(linkedinButton).toBeDisabled();
      expect(
        screen.getByText(/linkedin credentials not configured/i)
      ).toBeInTheDocument();
    });
  });

  it('should format enhancement history dates', async () => {
    render(<ContactEnhancementTab contact={mockContact} />);

    await waitFor(() => {
      expect(screen.getByText(/1\/1\/2024/)).toBeInTheDocument(); // First enhancement
      expect(screen.getByText(/1\/2\/2024/)).toBeInTheDocument(); // Second enhancement
    });
  });

  it('should show empty state when no enhancement history exists', async () => {
    mockApi.invoke.mockImplementation((channel: string) => {
      if (channel === 'contact-enhancement:getHistory') {
        return Promise.resolve([]);
      }
      return Promise.resolve({ success: true });
    });

    render(<ContactEnhancementTab contact={mockContact} />);

    await waitFor(() => {
      expect(screen.getByText(/no enhancement history/i)).toBeInTheDocument();
    });
  });

  it('should handle API errors when fetching history', async () => {
    mockApi.invoke.mockImplementation((channel: string) => {
      if (channel === 'contact-enhancement:getHistory') {
        return Promise.reject(new Error('Failed to fetch history'));
      }
      return Promise.resolve({ success: true });
    });

    render(<ContactEnhancementTab contact={mockContact} />);

    await waitFor(() => {
      expect(
        screen.getByText(/failed to load enhancement history/i)
      ).toBeInTheDocument();
    });
  });

  it('should disable enhancement buttons during enhancement', async () => {
    const { enhanceContact } = require('../../../utils/contactEnhancement');
    let resolveEnhancement: (value: any) => void;

    enhanceContact.mockReturnValue(
      new Promise((resolve) => {
        resolveEnhancement = resolve;
      })
    );

    render(<ContactEnhancementTab contact={mockContact} />);

    const aiButton = screen.getByRole('button', { name: /enhance with ai/i });
    const linkedinButton = screen.getByRole('button', {
      name: /enhance with linkedin/i,
    });

    fireEvent.click(aiButton);

    // Both buttons should be disabled during enhancement
    expect(aiButton).toBeDisabled();
    expect(linkedinButton).toBeDisabled();

    // Resolve enhancement
    resolveEnhancement!({
      success: true,
      data: { changes: [], relationships: [] },
    });

    await waitFor(() => {
      expect(aiButton).not.toBeDisabled();
      expect(linkedinButton).not.toBeDisabled();
    });
  });
});
