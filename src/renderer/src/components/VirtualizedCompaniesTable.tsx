/* eslint-disable max-lines, max-lines-per-function, complexity */
import React, {
  useMemo,
  useState,
  useEffect,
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

import { Avatar, AvatarFallback } from '../ui';
import { Button } from '../ui';
import { Badge } from '../ui';
import { SimpleTooltip } from '../ui';
import { VirtualizedDataTable } from '../ui';
import ContactsModal from './ContactsModal';
import { useNavigate } from 'react-router-dom';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '../ui';

import { useCompaniesTableAnalytics } from './CompaniesTable.analytics';
import { logger } from '../utils/logger';

interface Company {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
  website?: string;
  location?: string;
  contact_count: number;
  created_at: string;
  updated_at: string;
}

interface VirtualizedCompaniesTableProps {
  companies?: Company[];
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

interface CompaniesTableRef {
  refreshData: () => void;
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
    },
    ref
  ) => {
    const navigate = useNavigate();

    // Internal state for companies data
    const [companies, setCompanies] = useState<Company[]>(propCompanies || []);
    const [loading, setLoading] = useState(propLoading || false);
    const [error, setError] = useState<string | null>(propError || null);

    // Modal state
    const [selectedCompany, setSelectedCompany] = useState<{
      id: string;
      name: string;
    } | null>(null);
    const [isContactsModalOpen, setIsContactsModalOpen] = useState(false);

    // Pagination state
    const [pageSize, setPageSize] = useState(20);

    // Fetch companies from database using optimized dashboard query with contact counts
    const fetchCompanies = async () => {
      try {
        setLoading(true);
        setError(null);
        // Use the typed API with optimized getCompanyDashboard which includes contact_count in a single query
        const response = await window.kg.search.companyDashboard({
          orderBy: 'contact_count',
          orderDirection: 'DESC'
        });
        if (response.success && response.data) {
          setCompanies(response.data as Company[]);
        } else {
          throw new Error(response.error || 'Failed to fetch companies');
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error';
        setError(errorMsg);
        logger.error('Failed to fetch companies:', err as any);
      } finally {
        setLoading(false);
      }
    };

    // Fetch on mount if no prop companies provided
    useEffect(() => {
      if (!propCompanies) {
        fetchCompanies();
      }
    }, []);

    // Update when prop companies change
    useEffect(() => {
      if (propCompanies) {
        setCompanies(propCompanies);
      }
    }, [propCompanies]);

    // Expose refresh function via ref
    useImperativeHandle(ref, () => ({
      refreshData: fetchCompanies,
    }));

    // Load initial settings
    useEffect(() => {
      const loadSettings = async () => {
        try {
          const response = await window.kg.settings.getAll();
          if (response?.success && response.data?.companiesPerPage) {
            setPageSize(response.data.companiesPerPage);
          }
        } catch (error) {
          logger.error('Failed to load settings:', error as any);
        }
      };

      loadSettings();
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
    const columns = useMemo<ColumnDef<Company>[]>(
      () => [
        {
          id: 'name',
          accessorKey: 'name',
          header: 'Company',
          cell: ({ row }) => {
            const company = row.original;
            return (
              <div
                className="flex items-center space-x-3 py-2 cursor-pointer hover:bg-accent/50 -mx-4 px-4 rounded-md transition-colors"
                onClick={() => navigate(`/companies/${company.id}`)}
              >
                <Avatar className="h-8 w-8">
                  <AvatarFallback className="text-xs bg-blue-accent text-blue-primary dark:bg-blue-primary/20 dark:text-blue-primary">
                    {company.name
                      ? company.name.substring(0, 2).toUpperCase()
                      : '??'}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">
                    {company.name || 'Unknown Company'}
                  </p>
                  {company.domain && (
                    <p className="text-xs text-muted-foreground truncate">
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
          header: 'Industry/Sector',
          cell: ({ row }) => {
            const company = row.original;
            return (
              <div className="py-2">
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
          header: 'Contacts',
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
                    className="h-8 px-3 text-blue-primary hover:text-blue-primary/80 hover:bg-blue-accent/50 dark:hover:bg-blue-primary/20"
                    onClick={() => {
                      setSelectedCompany({
                        id: company.id,
                        name: company.name,
                      });
                      setIsContactsModalOpen(true);
                    }}
                  >
                    <Users className="h-4 w-4 mr-1" />
                    {count}
                  </Button>
                </SimpleTooltip>
              </div>
            );
          },
        },
        {
          id: 'website',
          accessorKey: 'website',
          header: 'Website',
          cell: ({ row }) => {
            const company = row.original;
            const website =
              company.website ||
              (company.domain ? `https://${company.domain}` : null);

            if (!website) {
              return (
                <div className="py-2">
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
                  >
                    <Globe className="h-4 w-4 mr-1" />
                    <ExternalLink className="h-3 w-3" />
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
                    <Button variant="ghost" className="h-8 w-8 p-0">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                    <DropdownMenuItem
                      onClick={() => navigate(`/companies/${company.id}`)}
                      className="cursor-pointer"
                    >
                      <Eye className="h-4 w-4 mr-2" />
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
                    >
                      <Users className="h-4 w-4 mr-2" />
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
      []
    );

    // No client-side filtering - use server-side search via VirtualizedDataTable
    const filteredData = companies;

    if (loading) {
      return (
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <div className="animate-spin h-8 w-8 border-4 border-brand-600 border-t-transparent rounded-full mx-auto mb-4"></div>
            <p className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)]">
              Loading companies...
            </p>
          </div>
        </div>
      );
    }

    if (error) {
      return (
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <Building2 className="h-12 w-12 text-[var(--color-gray-400)] mx-auto mb-4" />
            <p className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mb-4">
              Failed to load companies
            </p>
            <p className="text-sm text-[var(--color-error-600)] dark:text-[var(--color-error-400)] mb-4">
              {error}
            </p>
            {onRetry && (
              <Button onClick={onRetry} variant="outline">
                Try Again
              </Button>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        <VirtualizedDataTable
          columns={columns}
          data={filteredData}
          searchColumn="name"
          searchPlaceholder="Search companies..."
          pagination={true}
          pageSize={pageSize}
          emptyMessage="No companies found"
          virtualized={true}
          estimatedRowHeight={60}
          persistentSettings={{
            key: 'company-table',
            onSettingsChange: async (settings: any) => {
              // Save page size changes to settings using typed API
              if (settings.pageSize && settings.pageSize !== pageSize) {
                try {
                  await window.kg.settings.update({
                    companiesPerPage: settings.pageSize,
                  });
                  setPageSize(settings.pageSize);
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
