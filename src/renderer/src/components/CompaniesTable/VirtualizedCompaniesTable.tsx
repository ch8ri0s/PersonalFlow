// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines, max-lines-per-function */
import React, {
  useMemo,
  useState,
  useEffect,
  useRef,
  forwardRef,
  useImperativeHandle,
} from 'react';
import { ColumnDef } from '@tanstack/react-table';
import {
  MoreHorizontal,
  Building2,
  Globe,
  Users,
  ExternalLink,
  Eye,
} from 'lucide-react';

import { Avatar, AvatarFallback } from '../../ui';
import { Button } from '../../ui';
import { Badge } from '../../ui';
import { SimpleTooltip } from '../../ui';
import { VirtualizedDataTable } from '../../ui';
import ContactsModal from '../ContactsModal';
import { useNavigate } from 'react-router-dom';
import { LoadingSpinner } from '../LoadingSpinner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '../../ui';

import { useCompaniesTableAnalytics } from './hooks/useCompaniesTableAnalytics';
import { useTranslation, useDisplayDensity } from '../../hooks';
import { ManualMergeDialog } from '../DuplicateManagement';
import {
  ROW_HEIGHT_COMFORTABLE,
  ROW_HEIGHT_COMPACT,
} from '../../ui/VirtualizedDataTable/helpers';
import { Company as EntityCompany } from '../../types';

// Internal company type for display - extends Entity type with display fields
interface DisplayCompany {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  website?: string;
  location?: string;
  contactCount?: number; // camelCase from unified data
  contact_count?: number; // snake_case from direct API calls (legacy support)
  createdAt?: string; // camelCase from unified data
  created_at?: string; // snake_case from direct API calls (legacy support)
  updatedAt?: string; // camelCase from unified data
  updated_at?: string; // snake_case from direct API calls (legacy support)
}

interface VirtualizedCompaniesTableProps {
  companies?: EntityCompany[] | DisplayCompany[];
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  /** Total companies from server (enables server-side pagination) */
  totalCompanies?: number;
  /** Server-side pagination state */
  serverPagination?: { pageIndex: number; pageSize: number };
  /** Callback for server-side pagination changes */
  onServerPaginationChange?: (pagination: {
    pageIndex: number;
    pageSize: number;
  }) => void;
  /** Callback when column sort changes (for server-side sorting) */
  onSortChange?: (
    sort: { field: string; direction: 'asc' | 'desc' } | null
  ) => void;
}

interface CompaniesTableRef {
  refreshData: () => void;
}

// Helper to get value with fallback (camelCase or snake_case)
const getWithFallback = <T,>(
  primary: T | undefined,
  fallback: T | undefined,
  defaultVal: T
): T => primary ?? fallback ?? defaultVal;

// Helper to normalize company data from either camelCase or snake_case source
function normalizeCompany(company: any): DisplayCompany {
  const contactCount = getWithFallback(
    company.contactCount,
    company.contact_count,
    0
  );
  const createdAt = company.createdAt ?? company.created_at;
  const updatedAt = company.updatedAt ?? company.updated_at;

  return {
    id: company.id,
    name: company.name,
    domain: company.domain,
    industry: company.industry,
    sector: company.sector,
    website: company.website,
    location: company.location,
    contactCount,
    contact_count: contactCount,
    createdAt,
    created_at: createdAt,
    updatedAt,
    updated_at: updatedAt,
  };
}

export const VirtualizedCompaniesTable = forwardRef<
  CompaniesTableRef,
  VirtualizedCompaniesTableProps
>(
  (
    {
      companies: propCompanies,
      isLoading: propLoading,
      error: propError,
      onRetry,
      totalCompanies,
      serverPagination,
      onServerPaginationChange,
      onSortChange,
    },
    ref
  ) => {
    const navigate = useNavigate();
    const { tCompanies, tContacts } = useTranslation();
    const density = useDisplayDensity();
    const estimatedRowHeight =
      density === 'compact' ? ROW_HEIGHT_COMPACT : ROW_HEIGHT_COMFORTABLE;

    // Normalize prop data via useMemo — no internal state copy
    const companies = useMemo<DisplayCompany[]>(
      () => (propCompanies ? propCompanies.map(normalizeCompany) : []),
      [propCompanies]
    );
    const loading = propLoading ?? false;
    const error = propError ?? null;

    // Modal state
    const [selectedCompany, setSelectedCompany] = useState<{
      id: string;
      name: string;
    } | null>(null);
    const [isContactsModalOpen, setIsContactsModalOpen] = useState(false);

    // Row selection for bulk actions (manual merge of exactly 2 companies)
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [showMergeDialog, setShowMergeDialog] = useState(false);
    const canMergeSelection = selectedIds.length === 2;

    const toggleRowSelection = (companyId: string) => {
      setSelectedIds((prev) =>
        prev.includes(companyId)
          ? prev.filter((id) => id !== companyId)
          : [...prev, companyId]
      );
    };
    const clearSelection = () => setSelectedIds([]);

    // Track mounted state to prevent state updates after unmount
    const mountedRef = useRef(true);

    // Cleanup on unmount
    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
      };
    }, []);

    // Expose refresh function via ref — calls parent's onRetry if available
    useImperativeHandle(ref, () => ({
      refreshData: () => {
        if (onRetry) onRetry();
      },
    }));

    // Analytics tracking
    useCompaniesTableAnalytics({
      companies,
      currentPage: 1,
      itemsPerPage: serverPagination?.pageSize ?? 20,
      searchQuery: '',
      appliedFilters: {},
      sortField: 'contact_count',
      sortDirection: 'desc',
    });

    // Define columns for VirtualizedDataTable
    const columns = useMemo<ColumnDef<DisplayCompany>[]>(
      () => [
        {
          id: 'select',
          header: '',
          cell: ({ row }) => {
            const company = row.original;
            return (
              <div
                className="flex items-center justify-center py-2"
                onClick={(e) => e.stopPropagation()}
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 cursor-pointer accent-action-primary"
                  checked={selectedIds.includes(company.id)}
                  onChange={() => toggleRowSelection(company.id)}
                  aria-label={`Select ${company.name || 'company'}`}
                  data-testid={`virtualized-companies-table-select-${company.id}`}
                />
              </div>
            );
          },
          enableSorting: false,
        },
        {
          id: 'name',
          accessorKey: 'name',
          header: tContacts('company'),
          cell: ({ row }) => {
            const company = row.original;
            return (
              <div
                className="flex items-center space-x-3 py-2 cursor-pointer hover:bg-accent/50 -mx-4 px-4 rounded-md transition-colors"
                onClick={() => navigate(`/companies/${company.id}`)}
                data-testid={`virtualized-companies-table-row-${company.id}`}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate(`/companies/${company.id}`);
                  }
                }}
              >
                <Avatar
                  className="h-8 w-8"
                  data-testid={`virtualized-companies-table-avatar-${company.id}`}
                >
                  <AvatarFallback className="text-xs bg-action-accent text-action-primary dark:bg-action-primary/20 dark:text-action-primary">
                    {company.name
                      ? company.name.substring(0, 2).toUpperCase()
                      : '??'}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p
                    className="text-sm font-medium text-foreground truncate"
                    data-testid={`virtualized-companies-table-name-${company.id}`}
                  >
                    {company.name || 'Unknown Company'}
                  </p>
                  {company.domain && (
                    <p
                      className="text-xs text-muted-foreground truncate"
                      data-testid={`virtualized-companies-table-domain-${company.id}`}
                    >
                      {company.domain}
                    </p>
                  )}
                </div>
              </div>
            );
          },
        },
        {
          id: 'industry',
          accessorKey: 'industry',
          header: tCompanies('industry'),
          cell: ({ row }) => {
            const company = row.original;
            return (
              <div
                className="py-2"
                data-testid={`virtualized-companies-table-industry-${company.id}`}
              >
                {company.industry && (
                  <Badge variant="outline" className="text-xs">
                    {company.industry}
                  </Badge>
                )}
                {company.sector && company.sector !== company.industry && (
                  <Badge variant="outline" className="text-xs ml-1">
                    {company.sector}
                  </Badge>
                )}
                {!company.industry && !company.sector && (
                  <span className="text-muted-foreground text-sm">-</span>
                )}
              </div>
            );
          },
        },
        {
          id: 'contact_count',
          accessorKey: 'contact_count',
          header: tCompanies('contactsTab'),
          cell: ({ row }) => {
            const company = row.original;
            const count = company.contact_count || 0;
            return (
              <div className="py-2">
                <SimpleTooltip
                  content={`${count} contact${count !== 1 ? 's' : ''} from this company`}
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 px-3 text-action-primary hover:text-action-primary/80 hover:bg-action-accent/50 dark:hover:bg-action-primary/20"
                    onClick={() => {
                      setSelectedCompany({
                        id: company.id,
                        name: company.name,
                      });
                      setIsContactsModalOpen(true);
                    }}
                    data-testid={`virtualized-companies-table-contacts-${company.id}`}
                    aria-label={`View ${count} contact${count !== 1 ? 's' : ''} from ${company.name}`}
                  >
                    <Users className="h-4 w-4 mr-1" aria-hidden="true" />
                    <span>{count}</span>
                    <span className="sr-only">
                      {` contact${count !== 1 ? 's' : ''}`}
                    </span>
                  </Button>
                </SimpleTooltip>
              </div>
            );
          },
        },
        {
          id: 'website',
          accessorKey: 'website',
          header: tCompanies('website'),
          cell: ({ row }) => {
            const company = row.original;
            const website =
              company.website ||
              (company.domain ? `https://${company.domain}` : null);

            if (!website) {
              return (
                <div
                  className="py-2"
                  data-testid={`virtualized-companies-table-website-${company.id}`}
                >
                  <span className="text-muted-foreground text-sm">-</span>
                </div>
              );
            }

            return (
              <div className="py-2">
                <SimpleTooltip content={`Visit ${website}`}>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 px-3 text-muted-foreground hover:text-foreground"
                    onClick={() => window.open(website, '_blank')}
                    data-testid={`virtualized-companies-table-website-${company.id}`}
                    aria-label={`Visit ${company.name} website (opens in new tab)`}
                  >
                    <Globe className="h-4 w-4 mr-1" aria-hidden="true" />
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    <span className="sr-only">Visit website</span>
                  </Button>
                </SimpleTooltip>
              </div>
            );
          },
        },
        {
          id: 'actions',
          header: '',
          cell: ({ row }) => {
            const company = row.original;
            return (
              <div className="flex justify-end py-2">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      className="h-8 w-8 p-0"
                      data-testid={`virtualized-companies-table-actions-${company.id}`}
                      aria-label={`Actions for ${company.name}`}
                    >
                      <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                      <span className="sr-only">Open menu</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                    <DropdownMenuItem
                      onClick={() => navigate(`/companies/${company.id}`)}
                      className="cursor-pointer"
                      data-testid={`virtualized-companies-table-view-${company.id}`}
                    >
                      <Eye className="h-4 w-4 mr-2" aria-hidden="true" />
                      View Details
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => {
                        setSelectedCompany({
                          id: company.id,
                          name: company.name,
                        });
                        setIsContactsModalOpen(true);
                      }}
                      className="cursor-pointer"
                      data-testid={`virtualized-companies-table-view-contacts-${company.id}`}
                    >
                      <Users className="h-4 w-4 mr-2" aria-hidden="true" />
                      View Contacts ({company.contact_count})
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            );
          },
          enableSorting: false,
        },
      ],
      [navigate, tCompanies, tContacts, selectedIds]
    );

    if (loading) {
      return (
        <div
          className="flex items-center justify-center h-64"
          data-testid="virtualized-companies-table-loading"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <div className="text-center">
            <LoadingSpinner size="md" centered={false} />
            <p className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mt-4">
              Loading companies...
            </p>
          </div>
        </div>
      );
    }

    if (error) {
      return (
        <div
          className="flex items-center justify-center h-64"
          data-testid="virtualized-companies-table-error"
          role="alert"
          aria-live="assertive"
        >
          <div className="text-center">
            <Building2
              className="h-12 w-12 text-[var(--color-gray-400)] mx-auto mb-4"
              aria-hidden="true"
            />
            <p className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mb-4">
              Failed to load companies
            </p>
            <p
              className="text-sm text-[var(--color-error-600)] dark:text-[var(--color-error-400)] mb-4"
              data-testid="virtualized-companies-table-error-message"
            >
              {error}
            </p>
            {onRetry && (
              <Button
                onClick={onRetry}
                variant="outline"
                data-testid="virtualized-companies-table-retry"
              >
                Try Again
              </Button>
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        className="space-y-4"
        data-testid="virtualized-companies-table-container"
      >
        {/* Selected Items Actions */}
        {selectedIds.length > 0 && (
          <div
            className="flex items-center gap-3 p-2 bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-900)]/20 rounded"
            data-testid="virtualized-companies-table-selected-actions"
          >
            <span
              className="text-sm font-medium"
              data-testid="virtualized-companies-table-selected-count"
            >
              {selectedIds.length} {tCompanies('selected')}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowMergeDialog(true)}
              disabled={!canMergeSelection}
              title={
                canMergeSelection ? undefined : tCompanies('mergeRequiresTwo')
              }
              data-testid="virtualized-companies-table-merge-selected-button"
            >
              {tCompanies('mergeSelected')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={clearSelection}
              data-testid="virtualized-companies-table-clear-selection-button"
            >
              {tCompanies('clearSelection')}
            </Button>
          </div>
        )}

        <VirtualizedDataTable
          columns={columns}
          data={companies}
          searchColumn="name"
          searchPlaceholder={tCompanies('searchCompanies')}
          pagination={true}
          pageSize={serverPagination?.pageSize ?? 20}
          emptyMessage={tCompanies('noCompaniesFound')}
          virtualized={false}
          estimatedRowHeight={estimatedRowHeight}
          serverRowCount={totalCompanies}
          serverPagination={serverPagination}
          onServerPaginationChange={onServerPaginationChange}
          onSortChange={onSortChange}
          persistentSettings={{ key: 'company-table' }}
        />

        {/* Manual Merge Dialog (exactly two selected companies) */}
        <ManualMergeDialog
          open={showMergeDialog && canMergeSelection}
          entityIds={selectedIds}
          entityType="Company"
          onClose={() => setShowMergeDialog(false)}
          onMerged={() => {
            clearSelection();
            if (onRetry) onRetry();
          }}
        />

        {/* Contacts Modal */}
        {selectedCompany && (
          <ContactsModal
            isOpen={isContactsModalOpen}
            onClose={() => {
              setIsContactsModalOpen(false);
              setSelectedCompany(null);
            }}
            companyId={selectedCompany.id}
            companyName={selectedCompany.name}
          />
        )}
      </div>
    );
  }
);

VirtualizedCompaniesTable.displayName = 'VirtualizedCompaniesTable';

export default VirtualizedCompaniesTable;
