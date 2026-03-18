// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ChangeReviewQueue } from '../../../../src/renderer/src/components/MacContacts/ChangeReviewQueue';

const mockDetectChanges = vi.fn();
const mockRefreshChanges = vi.fn();
const mockAcceptChange = vi.fn();
const mockIgnoreChange = vi.fn();
const mockAcceptAll = vi.fn();

vi.mock(
  '../../../../src/renderer/src/hooks/integrations/useMacContactsChanges',
  () => ({
    useMacContactsChanges: vi.fn(() => ({
      changes: [],
      loading: false,
      detecting: false,
      error: null,
      detectChanges: mockDetectChanges,
      refreshChanges: mockRefreshChanges,
      acceptChange: mockAcceptChange,
      ignoreChange: mockIgnoreChange,
      acceptAll: mockAcceptAll,
    })),
  })
);

// Import the mocked module so we can override return values per test
import { useMacContactsChanges } from '../../../../src/renderer/src/hooks/integrations/useMacContactsChanges';

const mockUseMacContactsChanges = vi.mocked(useMacContactsChanges);

const makeChange = (
  id: string,
  contactId: string,
  contactName: string,
  overrides?: Record<string, unknown>
) => ({
  id,
  contactId,
  contactName,
  changeType: 'field_update' as const,
  fieldDiffs: [
    {
      fieldName: 'family_name',
      oldValue: 'Old',
      newValue: 'New',
      isCompanyChange: false,
    },
  ],
  ...overrides,
});

describe('ChangeReviewQueue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseMacContactsChanges.mockReturnValue({
      changes: [],
      stats: null,
      loading: false,
      detecting: false,
      error: null,
      detectChanges: mockDetectChanges,
      refreshChanges: mockRefreshChanges,
      acceptChange: mockAcceptChange,
      ignoreChange: mockIgnoreChange,
      acceptAll: mockAcceptAll,
      refreshStats: vi.fn(),
    });
  });

  it('should render the review title heading', () => {
    render(<ChangeReviewQueue />);

    expect(screen.getByText('Mac Contacts Changes')).toBeTruthy();
  });

  it('should call refreshChanges on mount', () => {
    render(<ChangeReviewQueue />);

    expect(mockRefreshChanges).toHaveBeenCalled();
  });

  it('should show loading spinner when loading', () => {
    mockUseMacContactsChanges.mockReturnValue({
      changes: [],
      stats: null,
      loading: true,
      detecting: false,
      error: null,
      detectChanges: mockDetectChanges,
      refreshChanges: mockRefreshChanges,
      acceptChange: mockAcceptChange,
      ignoreChange: mockIgnoreChange,
      acceptAll: mockAcceptAll,
      refreshStats: vi.fn(),
    });

    render(<ChangeReviewQueue />);

    expect(screen.getByText('Loading changes…')).toBeTruthy();
  });

  it('should show empty state when changes array is empty', () => {
    render(<ChangeReviewQueue />);

    expect(screen.getByText('No pending changes detected')).toBeTruthy();
  });

  it('should not show empty state when loading', () => {
    mockUseMacContactsChanges.mockReturnValue({
      changes: [],
      stats: null,
      loading: true,
      detecting: false,
      error: null,
      detectChanges: mockDetectChanges,
      refreshChanges: mockRefreshChanges,
      acceptChange: mockAcceptChange,
      ignoreChange: mockIgnoreChange,
      acceptAll: mockAcceptAll,
      refreshStats: vi.fn(),
    });

    render(<ChangeReviewQueue />);

    expect(screen.queryByText('No pending changes detected')).toBeNull();
  });

  it('should render ChangeReviewCard for each change grouped by contactId', () => {
    const changes = [
      makeChange('c1', 'contact-1', 'Alice'),
      makeChange('c2', 'contact-2', 'Bob'),
    ];

    mockUseMacContactsChanges.mockReturnValue({
      changes,
      stats: null,
      loading: false,
      detecting: false,
      error: null,
      detectChanges: mockDetectChanges,
      refreshChanges: mockRefreshChanges,
      acceptChange: mockAcceptChange,
      ignoreChange: mockIgnoreChange,
      acceptAll: mockAcceptAll,
      refreshStats: vi.fn(),
    });

    render(<ChangeReviewQueue />);

    expect(screen.getByText('Alice')).toBeTruthy();
    expect(screen.getByText('Bob')).toBeTruthy();
  });

  it('should show Accept All button only when a contact has more than 1 change', () => {
    const changes = [
      makeChange('c1', 'contact-1', 'Alice'),
      makeChange('c2', 'contact-1', 'Alice'),
      makeChange('c3', 'contact-2', 'Bob'),
    ];

    mockUseMacContactsChanges.mockReturnValue({
      changes,
      stats: null,
      loading: false,
      detecting: false,
      error: null,
      detectChanges: mockDetectChanges,
      refreshChanges: mockRefreshChanges,
      acceptChange: mockAcceptChange,
      ignoreChange: mockIgnoreChange,
      acceptAll: mockAcceptAll,
      refreshStats: vi.fn(),
    });

    render(<ChangeReviewQueue />);

    // Only one Accept All button (for contact-1 which has 2 changes)
    const acceptAllButtons = screen.getAllByRole('button', {
      name: 'Accept All',
    });
    expect(acceptAllButtons).toHaveLength(1);
  });

  it('should call acceptAll with contactId when Accept All is clicked', () => {
    const changes = [
      makeChange('c1', 'contact-1', 'Alice'),
      makeChange('c2', 'contact-1', 'Alice'),
    ];

    mockUseMacContactsChanges.mockReturnValue({
      changes,
      stats: null,
      loading: false,
      detecting: false,
      error: null,
      detectChanges: mockDetectChanges,
      refreshChanges: mockRefreshChanges,
      acceptChange: mockAcceptChange,
      ignoreChange: mockIgnoreChange,
      acceptAll: mockAcceptAll,
      refreshStats: vi.fn(),
    });

    render(<ChangeReviewQueue />);

    const acceptAllBtn = screen.getByRole('button', {
      name: 'Accept All',
    });
    fireEvent.click(acceptAllBtn);

    expect(mockAcceptAll).toHaveBeenCalledWith('contact-1');
  });

  it('should call detectChanges when detect button is clicked', () => {
    render(<ChangeReviewQueue />);

    const detectBtn = screen.getByRole('button', {
      name: 'Check for Changes',
    });
    fireEvent.click(detectBtn);

    expect(mockDetectChanges).toHaveBeenCalled();
  });

  it('should disable detect button when detecting', () => {
    mockUseMacContactsChanges.mockReturnValue({
      changes: [],
      stats: null,
      loading: false,
      detecting: true,
      error: null,
      detectChanges: mockDetectChanges,
      refreshChanges: mockRefreshChanges,
      acceptChange: mockAcceptChange,
      ignoreChange: mockIgnoreChange,
      acceptAll: mockAcceptAll,
      refreshStats: vi.fn(),
    });

    render(<ChangeReviewQueue />);

    const detectBtn = screen.getByRole('button', {
      name: 'Check for Changes',
    });
    expect(detectBtn.hasAttribute('disabled')).toBe(true);
  });

  it('should show detecting text when detecting', () => {
    mockUseMacContactsChanges.mockReturnValue({
      changes: [],
      stats: null,
      loading: false,
      detecting: true,
      error: null,
      detectChanges: mockDetectChanges,
      refreshChanges: mockRefreshChanges,
      acceptChange: mockAcceptChange,
      ignoreChange: mockIgnoreChange,
      acceptAll: mockAcceptAll,
      refreshStats: vi.fn(),
    });

    render(<ChangeReviewQueue />);

    expect(screen.getByText('Checking…')).toBeTruthy();
  });

  it('should show error message when error is set', () => {
    mockUseMacContactsChanges.mockReturnValue({
      changes: [],
      stats: null,
      loading: false,
      detecting: false,
      error: 'Something went wrong',
      detectChanges: mockDetectChanges,
      refreshChanges: mockRefreshChanges,
      acceptChange: mockAcceptChange,
      ignoreChange: mockIgnoreChange,
      acceptAll: mockAcceptAll,
      refreshStats: vi.fn(),
    });

    render(<ChangeReviewQueue />);

    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByText('Something went wrong')).toBeTruthy();
  });
});
