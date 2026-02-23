// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CompanyInfoTab } from '../CompanyInfoTab';
import type { Company } from '../../../../types/domain/company';
import React from 'react';

// Mock toast hook
const mockToast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  loading: vi.fn(),
  dismiss: vi.fn(),
};

vi.mock('../../../../hooks/app/useToast', () => ({
  useToast: () => mockToast,
}));

// Mock logger (must include debug — analytics.ts uses it)
vi.mock('../../../../utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock InlineEditField to simplify testing
vi.mock('../../../shared/InlineEditField', () => ({
  InlineEditField: (props: {
    value: string;
    placeholder?: string;
    'data-testid'?: string;
    'aria-label'?: string;
  }) => (
    <input
      data-testid={props['data-testid']}
      defaultValue={props.value}
      placeholder={props.placeholder}
      aria-label={props['aria-label']}
    />
  ),
}));

// Mock useContactTags hook (used by TagsDisplay)
vi.mock('../../../../hooks/domain/useContactTags', () => ({
  useContactTags: () => ({
    availableTags: [],
    totalTags: 0,
    isLoadingTags: false,
    error: null,
    refetchTags: vi.fn(),
    searchTags: vi.fn().mockResolvedValue([]),
    addTags: vi.fn(),
    removeTags: vi.fn(),
    setTags: vi.fn(),
    isUpdating: false,
  }),
  contactTagsKeys: {
    all: ['contact-tags'],
    available: () => ['contact-tags', 'available'],
  },
}));

// Mock window.kg.entity.update
const mockEntityUpdate = vi.fn();
const originalWindow = global.window;

beforeEach(() => {
  vi.clearAllMocks();
  Object.defineProperty(global, 'window', {
    value: {
      ...originalWindow,
      kg: {
        entity: {
          update: mockEntityUpdate,
        },
        contact: {
          getAvailableTags: vi.fn().mockResolvedValue({ success: true, data: { tags: [], total: 0 } }),
          updateTags: vi.fn().mockResolvedValue({ success: true, data: { tags: [] } }),
        },
      },
    },
    writable: true,
  });
  mockEntityUpdate.mockResolvedValue({ success: true, data: {} });
});

afterEach(() => {
  Object.defineProperty(global, 'window', {
    value: originalWindow,
    writable: true,
  });
});

describe('CompanyInfoTab', () => {
  const createMockCompany = (overrides?: Partial<Company>): Company =>
    ({
      id: 'company-123',
      name: 'Acme Corp',
      industry: 'Technology',
      website: 'https://acme.com',
      location: 'San Francisco',
      size: '100-500',
      founded: '2020',
      description: 'A great company',
      revenue: '$10M',
      ceo: 'Jane Doe',
      branches: 'New York, London',
      specialties: ['AI', 'Cloud'],
      tags: ['enterprise', 'saas'],
      createdAt: '2024-01-01T00:00:00Z',
      updatedAt: '2024-06-01T00:00:00Z',
      source: 'LinkedIn',
      ...overrides,
    }) as Company;

  it('should render all sections', () => {
    const company = createMockCompany();
    render(
      <CompanyInfoTab company={company} setCompany={vi.fn()} />
    );

    // Check sections exist
    expect(screen.getByTestId('company-overview-card')).toBeInTheDocument();
    expect(screen.getByTestId('company-key-people-card')).toBeInTheDocument();
    expect(screen.getByTestId('company-business-details-card')).toBeInTheDocument();
    expect(screen.getByTestId('company-financial-card')).toBeInTheDocument();
    expect(screen.getByTestId('company-locations-card')).toBeInTheDocument();
    expect(screen.getByTestId('company-tags-card')).toBeInTheDocument();
    expect(screen.getByTestId('company-metadata-card')).toBeInTheDocument();
  });

  it('should render company description field', () => {
    const company = createMockCompany();
    render(
      <CompanyInfoTab company={company} setCompany={vi.fn()} />
    );

    expect(screen.getByTestId('company-description')).toBeInTheDocument();
  });

  it('should render CEO field', () => {
    const company = createMockCompany();
    render(
      <CompanyInfoTab company={company} setCompany={vi.fn()} />
    );

    expect(screen.getByTestId('company-ceo')).toBeInTheDocument();
  });

  it('should render business details fields', () => {
    const company = createMockCompany();
    render(
      <CompanyInfoTab company={company} setCompany={vi.fn()} />
    );

    expect(screen.getByTestId('company-website')).toBeInTheDocument();
    expect(screen.getByTestId('company-industry')).toBeInTheDocument();
    expect(screen.getByTestId('company-founded')).toBeInTheDocument();
    expect(screen.getByTestId('company-size')).toBeInTheDocument();
  });

  it('should render specialties with stable keys', () => {
    const company = createMockCompany({ specialties: ['AI', 'Cloud'] });
    render(
      <CompanyInfoTab company={company} setCompany={vi.fn()} />
    );

    expect(screen.getByTestId('company-specialties')).toBeInTheDocument();
    expect(screen.getByTestId('company-specialty-AI')).toBeInTheDocument();
    expect(screen.getByTestId('company-specialty-Cloud')).toBeInTheDocument();
  });

  it('should render tags with stable keys', () => {
    const company = createMockCompany({ tags: ['enterprise', 'saas'] });
    render(
      <CompanyInfoTab company={company} setCompany={vi.fn()} />
    );

    expect(screen.getByTestId('contact-tag-enterprise')).toBeInTheDocument();
    expect(screen.getByTestId('contact-tag-saas')).toBeInTheDocument();
  });

  it('should render tags section with add button when no tags', () => {
    const company = createMockCompany({ tags: [] });
    render(
      <CompanyInfoTab company={company} setCompany={vi.fn()} />
    );

    // Tags section is always visible (editable) with add tag button
    expect(screen.getByTestId('company-tags-card')).toBeInTheDocument();
    expect(screen.getByTestId('add-tag-trigger')).toBeInTheDocument();
  });

  it('should not render specialties when empty', () => {
    const company = createMockCompany({ specialties: [] });
    render(
      <CompanyInfoTab company={company} setCompany={vi.fn()} />
    );

    expect(
      screen.queryByTestId('company-specialties')
    ).not.toBeInTheDocument();
  });

  it('should render metadata card', () => {
    const company = createMockCompany();
    render(
      <CompanyInfoTab company={company} setCompany={vi.fn()} />
    );

    expect(screen.getByTestId('company-metadata-card')).toBeInTheDocument();
  });

  it('should render revenue field', () => {
    const company = createMockCompany();
    render(
      <CompanyInfoTab company={company} setCompany={vi.fn()} />
    );

    expect(screen.getByTestId('company-revenue')).toBeInTheDocument();
  });

  it('should render branches field', () => {
    const company = createMockCompany();
    render(
      <CompanyInfoTab company={company} setCompany={vi.fn()} />
    );

    expect(screen.getByTestId('company-branches')).toBeInTheDocument();
  });
});
