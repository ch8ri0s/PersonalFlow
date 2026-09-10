import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import CompanyDuplicatePanel from '../../../../src/renderer/src/components/Company/CompanyDuplicatePanel';
import type { DuplicateGroup } from '../../../../src/contracts/dedup/duplicate-detection.contract';

// Mock useTranslation
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tCompanyDuplicates: (key: string, params?: Record<string, unknown>) => {
      const translations: Record<string, string> = {
        panelTitle: 'Duplicate Companies',
        scanForDuplicates: 'Scan for Duplicates',
        scanning: 'Scanning...',
        loadingDuplicates: 'Loading duplicate companies...',
        scanningDescription: 'Analyzing companies for potential duplicates...',
        noDuplicatesFound: 'No duplicate companies found',
        noDomain: 'No domain',
        error: 'Failed to load duplicate companies',
        'actions.merge': 'Merge',
        'actions.skip': 'Skip',
        'actions.dismiss': 'Dismiss',
        'actions.review': 'Review',
        'aria.duplicatePanel': 'Company duplicate detection panel',
        'aria.scanButton': 'Scan for duplicate companies',
        'aria.mergeButton': 'Merge duplicate companies in this group',
        'aria.skipButton': 'Skip this duplicate group for now',
        'aria.dismissButton': 'Dismiss this group as not duplicates',
      };

      let result = translations[key] || key;
      if (params) {
        Object.entries(params).forEach(([k, v]) => {
          result = result.replace(`{{${k}}}`, String(v));
        });
      }
      return result;
    },
  }),
}));

const createMockGroup = (
  overrides: Partial<DuplicateGroup> = {}
): DuplicateGroup => ({
  id: 'group-1',
  entity_type: 'Company',
  confidence_score: 0.92,
  detection_method: 'fuzzy',
  status: 'pending',
  priority: 1,
  created_at: '2026-02-19T00:00:00Z',
  updated_at: '2026-02-19T00:00:00Z',
  members: [
    {
      id: 'member-1',
      duplicate_group_id: 'group-1',
      entity_id: 'entity-1',
      field_scores: { name: 0.95, domain: 0.88 },
      is_representative: true,
      created_at: '2026-02-19T00:00:00Z',
      entity: {
        id: 'entity-1',
        name: 'Acme Corp',
        properties: { domain: 'acme.com' },
      },
    },
    {
      id: 'member-2',
      duplicate_group_id: 'group-1',
      entity_id: 'entity-2',
      field_scores: { name: 0.95, domain: 0.88 },
      is_representative: false,
      created_at: '2026-02-19T00:00:00Z',
      entity: {
        id: 'entity-2',
        name: 'ACME Corporation',
        properties: { domain: 'acme.com' },
      },
    },
  ],
  ...overrides,
});

describe('CompanyDuplicatePanel', () => {
  const defaultProps = {
    duplicates: [] as DuplicateGroup[],
    isLoading: false,
    isScanning: false,
    error: null as string | null,
    onScan: vi.fn().mockResolvedValue(undefined),
    onMarkReviewed: vi.fn().mockResolvedValue(undefined),
    onDismiss: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns null when no duplicates and not loading', () => {
    const { container } = render(<CompanyDuplicatePanel {...defaultProps} />);
    expect(container.firstChild).toBeNull();
  });

  it('shows loading state', () => {
    render(<CompanyDuplicatePanel {...defaultProps} isLoading={true} />);
    expect(screen.getByTestId('company-duplicate-loading')).toBeInTheDocument();
    expect(
      screen.getByText('Loading duplicate companies...')
    ).toBeInTheDocument();
  });

  it('shows scanning state', () => {
    render(<CompanyDuplicatePanel {...defaultProps} isScanning={true} />);
    expect(
      screen.getByTestId('company-duplicate-scanning')
    ).toBeInTheDocument();
    expect(
      screen.getByText('Analyzing companies for potential duplicates...')
    ).toBeInTheDocument();
  });

  it('shows error state', () => {
    render(
      <CompanyDuplicatePanel {...defaultProps} error="Something went wrong" />
    );
    expect(screen.getByTestId('company-duplicate-error')).toBeInTheDocument();
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
  });

  it('shows duplicate groups with member details', () => {
    const group = createMockGroup();
    render(<CompanyDuplicatePanel {...defaultProps} duplicates={[group]} />);

    expect(screen.getByTestId('company-duplicate-list')).toBeInTheDocument();
    expect(
      screen.getByTestId('company-duplicate-group-group-1')
    ).toBeInTheDocument();
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('ACME Corporation')).toBeInTheDocument();
    expect(screen.getAllByText('acme.com')).toHaveLength(2);
  });

  it('shows confidence score', () => {
    const group = createMockGroup({ confidence_score: 0.92 });
    render(<CompanyDuplicatePanel {...defaultProps} duplicates={[group]} />);

    expect(
      screen.getByTestId('company-duplicate-group-group-1-confidence')
    ).toBeInTheDocument();
  });

  it('shows "No domain" for members without domain', () => {
    const group = createMockGroup({
      members: [
        {
          id: 'member-1',
          duplicate_group_id: 'group-1',
          entity_id: 'entity-1',
          field_scores: { name: 0.9 },
          is_representative: true,
          created_at: '2026-02-19T00:00:00Z',
          entity: { id: 'entity-1', name: 'No Domain Co', properties: {} },
        },
      ],
    });

    render(<CompanyDuplicatePanel {...defaultProps} duplicates={[group]} />);
    expect(screen.getByText('No domain')).toBeInTheDocument();
  });

  it('calls onScan when scan button clicked', () => {
    render(<CompanyDuplicatePanel {...defaultProps} isLoading={true} />);
    const scanButton = screen.getByTestId('company-duplicate-scan-button');
    fireEvent.click(scanButton);
    // Button is disabled while loading
    expect(defaultProps.onScan).not.toHaveBeenCalled();
  });

  it('calls onScan when scan button clicked and not loading', () => {
    const group = createMockGroup();
    render(<CompanyDuplicatePanel {...defaultProps} duplicates={[group]} />);
    const scanButton = screen.getByTestId('company-duplicate-scan-button');
    fireEvent.click(scanButton);
    expect(defaultProps.onScan).toHaveBeenCalledTimes(1);
  });

  it('calls onMarkReviewed with merge decision', () => {
    const group = createMockGroup();
    render(<CompanyDuplicatePanel {...defaultProps} duplicates={[group]} />);

    const mergeButton = screen.getByTestId(
      'company-duplicate-group-group-1-merge'
    );
    fireEvent.click(mergeButton);
    expect(defaultProps.onMarkReviewed).toHaveBeenCalledWith(
      'group-1',
      'merge'
    );
  });

  it('calls onMarkReviewed with skip decision', () => {
    const group = createMockGroup();
    render(<CompanyDuplicatePanel {...defaultProps} duplicates={[group]} />);

    const skipButton = screen.getByTestId(
      'company-duplicate-group-group-1-skip'
    );
    fireEvent.click(skipButton);
    expect(defaultProps.onMarkReviewed).toHaveBeenCalledWith('group-1', 'skip');
  });

  it('calls onDismiss when dismiss button clicked', () => {
    const group = createMockGroup();
    render(<CompanyDuplicatePanel {...defaultProps} duplicates={[group]} />);

    const dismissButton = screen.getByTestId(
      'company-duplicate-group-group-1-dismiss'
    );
    fireEvent.click(dismissButton);
    expect(defaultProps.onDismiss).toHaveBeenCalledWith('group-1');
  });

  it('disables scan button while loading', () => {
    render(<CompanyDuplicatePanel {...defaultProps} isLoading={true} />);
    const scanButton = screen.getByTestId('company-duplicate-scan-button');
    expect(scanButton).toBeDisabled();
  });

  it('disables scan button while scanning', () => {
    render(<CompanyDuplicatePanel {...defaultProps} isScanning={true} />);
    const scanButton = screen.getByTestId('company-duplicate-scan-button');
    expect(scanButton).toBeDisabled();
  });

  it('renders multiple duplicate groups', () => {
    const groups = [
      createMockGroup({ id: 'group-1' }),
      createMockGroup({
        id: 'group-2',
        confidence_score: 0.85,
        members: [
          {
            id: 'member-3',
            duplicate_group_id: 'group-2',
            entity_id: 'entity-3',
            field_scores: { name: 0.85 },
            is_representative: true,
            created_at: '2026-02-19T00:00:00Z',
            entity: {
              id: 'entity-3',
              name: 'Tech Inc',
              properties: { domain: 'tech.io' },
            },
          },
        ],
      }),
    ];

    render(<CompanyDuplicatePanel {...defaultProps} duplicates={groups} />);
    expect(
      screen.getByTestId('company-duplicate-group-group-1')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('company-duplicate-group-group-2')
    ).toBeInTheDocument();
  });

  it('has proper aria-labels for accessibility', () => {
    const group = createMockGroup();
    render(<CompanyDuplicatePanel {...defaultProps} duplicates={[group]} />);

    expect(screen.getByTestId('company-duplicate-panel')).toHaveAttribute(
      'aria-label',
      'Company duplicate detection panel'
    );
    expect(screen.getByTestId('company-duplicate-scan-button')).toHaveAttribute(
      'aria-label',
      'Scan for duplicate companies'
    );
  });

  it('has proper role=list on the duplicate list', () => {
    const group = createMockGroup();
    render(<CompanyDuplicatePanel {...defaultProps} duplicates={[group]} />);

    const list = screen.getByTestId('company-duplicate-list');
    expect(list).toHaveAttribute('role', 'list');
  });

  it('has proper role=listitem on group cards', () => {
    const group = createMockGroup();
    render(<CompanyDuplicatePanel {...defaultProps} duplicates={[group]} />);

    const card = screen.getByTestId('company-duplicate-group-group-1');
    expect(card).toHaveAttribute('role', 'listitem');
  });

  describe('cancel and progress (PERF-02)', () => {
    const CANCEL = 'company-duplicate-cancel-button';
    const PROGRESS = 'company-duplicate-scan-progress';

    it('hides the cancel button while idle', () => {
      const group = createMockGroup();
      render(
        <CompanyDuplicatePanel
          {...defaultProps}
          duplicates={[group]}
          onCancelScan={vi.fn()}
        />
      );
      expect(screen.queryByTestId(CANCEL)).not.toBeInTheDocument();
    });

    it('offers cancel during a duplicate scan and forwards the click', () => {
      const onCancelScan = vi.fn();
      render(
        <CompanyDuplicatePanel
          {...defaultProps}
          isLoading={true}
          onCancelScan={onCancelScan}
        />
      );

      const cancel = screen.getByTestId(CANCEL);
      expect(cancel).toBeEnabled();
      expect(cancel).toHaveAccessibleName();
      fireEvent.click(cancel);
      expect(onCancelScan).toHaveBeenCalledTimes(1);
    });

    it('renders without a cancel handler wired', () => {
      render(<CompanyDuplicatePanel {...defaultProps} isLoading={true} />);
      expect(screen.queryByTestId(CANCEL)).not.toBeInTheDocument();
    });

    it('shows determinate progress once the first tick arrives', () => {
      render(
        <CompanyDuplicatePanel
          {...defaultProps}
          isLoading={true}
          scanProgress={{ percent: 37, stage: 'Compare' }}
        />
      );

      expect(screen.getByTestId(PROGRESS)).toBeInTheDocument();
      expect(screen.getByRole('progressbar')).toHaveAttribute(
        'aria-valuenow',
        '37'
      );
    });

    it('shows no progress bar before the first tick', () => {
      render(
        <CompanyDuplicatePanel
          {...defaultProps}
          isLoading={true}
          scanProgress={null}
        />
      );
      expect(screen.queryByTestId(PROGRESS)).not.toBeInTheDocument();
    });
  });
});
