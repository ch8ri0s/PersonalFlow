// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines, max-lines-per-function */
import React, {
  useMemo,
  useState,
  useEffect,
  useRef,
  useCallback,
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
import { useTranslation } from '../../hooks';
import { logger } from '../../utils/logger';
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
    },
    ref
  ) => {
    const navigate = useNavigate();
    const { tCompanies, tContacts } = useTranslation();

    // Internal state for companies data - normalize prop data
    const [companies, setCompanies] = useState<DisplayCompany[]>(
      propCompanies ? propCompanies.map(normalizeCompany) : []
    );
    const [loading, setLoading] = useState(propLoading ?? false);
    const [error, setError] = useState<string | null>(propError ?? null);

    // Modal state
    const [selectedCompany, setSelectedCompany] = useState<{
      id: string;
      name: string;
    } | null>(null);
    const [isContactsModalOpen, setIsContactsModalOpen] = useState(false);

    // Pagination state
    const [pageSize, setPageSize] = useState(20);

    // Sync internal pageSize with server pagination (Zustand store is source of truth)
    const effectivePageSize = serverPagination?.pageSize ?? pageSize;

    useEffect(() => {
      if (
        serverPagination?.pageSize &&
        serverPagination.pageSize !== pageSize
      ) {
        setPageSize(serverPagination.pageSize);
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [serverPagination?.pageSize]);

    // Track mounted state to prevent state updates after unmount
    const mountedRef = useRef(true);
    const abortControllerRef = useRef<AbortController | null>(null);

    // Cleanup on unmount
    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
        // Cancel any in-flight requests
        if (abortControllerRef.current) {
          abortControllerRef.current.abort();
        }
      };
    }, []);

    // Helper to cancel previous request and create new AbortController
    const prepareRequest = useCallback(() => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();
    }, []);

    // Helper to handle successful fetch response
    const handleFetchSuccess = useCallback((response: any) => {
      if (!mountedRef.current) return;
      if (response.success && response.data) {
        setCompanies((response.data as any[]).map(normalizeCompany));
      } else {
        throw new Error(response.error || 'Failed to fetch companies');
      }
    }, []);

    // Helper to handle fetch errors
    const handleFetchError = useCallback((err: unknown) => {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (!mountedRef.current) return;
      const errorMsg = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMsg);
      logger.error('Failed to fetch companies:', err as any);
    }, []);

    // Fetch companies from database using optimized dashboard query with contact counts
    // Only used as fallback when props are not provided
    const fetchCompanies = useCallback(async () => {
      prepareRequest();

      try {
        if (mountedRef.current) {
          setLoading(true);
          setError(null);
        }
        const response = await window.kg.search.companyDashboard({
          orderBy: 'contact_count',
          orderDirection: 'DESC',
        });
        handleFetchSuccess(response);
      } catch (err) {
        handleFetchError(err);
      } finally {
        if (mountedRef.current) {
          setLoading(false);
        }
      }
    }, [prepareRequest, handleFetchSuccess, handleFetchError]);

    // Fetch on mount if no prop companies provided (backward compatibility)
    // Note: propCompanies intentionally excluded - we only check on initial mount
    useEffect(
      () => {
        if (!propCompanies) {
          fetchCompanies();
        }
      },
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [fetchCompanies]
    );

    // Sync with prop changes - normalize incoming data
    useEffect(() => {
      if (propCompanies) {
        setCompanies(propCompanies.map(normalizeCompany));
      }
    }, [propCompanies]);

    // Sync loading state from props
    useEffect(() => {
      if (propLoading !== undefined) {
        setLoading(propLoading);
      }
    }, [propLoading]);

    // Sync error state from props
    useEffect(() => {
      if (propError !== undefined) {
        setError(propError);
      }
    }, [propError]);

    // Expose refresh function via ref
    useImperativeHandle(ref, () => ({
      refreshData: fetchCompanies,
    }));

    // Load initial settings
    useEffect(() => {
      const loadSettings = async () => {
        try {
          const response = await window.kg.settings.getAll();
          // Only update if still mounted
          if (
            mountedRef.current &&
            response?.success &&
            response.data?.companiesPerPage
          ) {
            setPageSize(response.data.companiesPerPage);
          }
        } catch (error) {
          if (mountedRef.current) {
            logger.error('Failed to load settings:', error as any);
          }
        }
      };

      loadSettings();
    }, []);

    // Listen for page size changes from Settings page or other tables
    useEffect(() => {
      const handler = (e: Event) => {
        const { key, value } = (e as CustomEvent).detail;
        if (key === 'companiesPerPage' && mountedRef.current) {
          setPageSize(value);
        }
      };
      window.addEventListener('personalflow:page-size-changed', handler);
      return () =>
        window.removeEventListener('personalflow:page-size-changed', handler);
    }, []);

    // Analytics tracking
    useCompaniesTableAnalytics({
      companies,
      currentPage: 1,
      itemsPerPage: pageSize,
      searchQuery: '',
      appliedFilters: {},
      sortField: 'contact_count',
      sortDirection: 'desc',
    });

    // Define columns for VirtualizedDataTable
    const columns = useMemo<ColumnDef<DisplayCompany>[]>(
      () => [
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
      [navigate, tCompanies, tContacts]
    );

    // No client-side filtering - use server-side search via VirtualizedDataTable
    const filteredData = companies;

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
        <VirtualizedDataTable
          columns={columns}
          data={filteredData}
          searchColumn="name"
          searchPlaceholder={tCompanies('searchCompanies')}
          pagination={true}
          pageSize={effectivePageSize}
          emptyMessage={tCompanies('noCompaniesFound')}
          virtualized={totalCompanies === undefined}
          estimatedRowHeight={60}
          serverRowCount={totalCompanies}
          serverPagination={serverPagination}
          onServerPaginationChange={onServerPaginationChange}
          persistentSettings={{
            key: 'company-table',
            onSettingsChange: async (settings: any) => {
              // Save page size changes to settings using typed API
              if (settings.pageSize && settings.pageSize !== pageSize) {
                try {
                  await window.kg.settings.update({
                    companiesPerPage: settings.pageSize,
                    contactsPerPage: settings.pageSize,
                  });
                  setPageSize(settings.pageSize);
                  window.dispatchEvent(
                    new CustomEvent('personalflow:page-size-changed', {
                      detail: {
                        key: 'contactsPerPage',
                        value: settings.pageSize,
                      },
                    })
                  );
                } catch (error: any) {
                  logger.error(
                    'Failed to save company page size setting:',
                    error
                  );
                }
              }
            },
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
