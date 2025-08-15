import React, {
  useMemo,
  useState,
  useEffect,
  forwardRef,
  useImperativeHandle,
  useRef,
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
import { cn } from '../utils/cn';

import { Avatar, AvatarFallback } from '../ui';
import { Button } from '../ui';
import { Badge } from '../ui';
import { SimpleTooltip } from '../ui';
import { VirtualizedDataTable } from '../ui';
import ContactsModal from './ContactsModal';
import CompanyDetailView from './EnhancedCompanyDetailView';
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
    // State for data fetching
    const [companies, setCompanies] = useState<Company[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Modal state
    const [selectedCompany, setSelectedCompany] = useState<{
      id: string;
      name: string;
    } | null>(null);
    const [isContactsModalOpen, setIsContactsModalOpen] = useState(false);
    const [selectedCompanyForDetail, setSelectedCompanyForDetail] =
      useState<Company | null>(null);

    // Search and pagination state
    const [searchValue, setSearchValue] = useState('');
    const [debouncedSearchValue, setDebouncedSearchValue] = useState('');
    const [pageSize, setPageSize] = useState(20);
    const debounceRef = useRef<number | undefined>(undefined);

    // Debounce search input
    useEffect(() => {
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
      }

      debounceRef.current = window.setTimeout(() => {
        setDebouncedSearchValue(searchValue);
      }, 250);

      return () => {
        if (debounceRef.current) {
          window.clearTimeout(debounceRef.current);
        }
      };
    }, [searchValue]);

    // Fetch companies data
    const fetchCompanies = async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await window.api.invoke('company:getAll');
        logger.info('Companies response:', response);
        
        if (response.success) {
          // Handle both direct array and wrapped array responses
          const companiesData = Array.isArray(response.data) 
            ? response.data 
            : (response.data?.data && Array.isArray(response.data.data))
              ? response.data.data
              : [];
              
          setCompanies(companiesData);
          logger.info('Companies data fetched successfully', {
            count: companiesData.length,
          });
        } else {
          logger.error('API returned error:', {
            success: response.success,
            dataType: typeof response.data,
            isArray: Array.isArray(response.data),
            data: response.data,
            error: response.error,
            fullResponse: response
          });
          throw new Error(response.error || 'Failed to fetch companies');
        }
      } catch (err: any) {
        const errorMsg = err.message || 'Failed to load companies';
        setError(errorMsg);
        logger.error('Failed to fetch companies:', { error: errorMsg });
      } finally {
        setLoading(false);
      }
    };

    // Expose refresh function via ref
    useImperativeHandle(ref, () => ({
      refreshData: fetchCompanies,
    }));

    // Load initial settings
    useEffect(() => {
      const loadSettings = async () => {
        try {
          const response = await window.api.invoke('settings:get');
          if (response?.success && response.data?.companiesPerPage) {
            setPageSize(response.data.companiesPerPage);
          }
        } catch (error) {
          logger.error('Failed to load settings:', error as any);
        }
      };

      loadSettings();
    }, []);

    // Initial data fetch or use prop data
    useEffect(() => {
      if (propCompanies) {
        setCompanies(propCompanies);
        setLoading(propLoading || false);
        setError(propError || null);
      } else {
        fetchCompanies();
      }
    }, [propCompanies, propLoading, propError]);

    // Analytics tracking
    const analytics = useCompaniesTableAnalytics({
      companies,
      currentPage: 1,
      itemsPerPage: pageSize,
      searchQuery: debouncedSearchValue,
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
              <div className="flex items-center space-x-3 py-2">
                <Avatar className="h-8 w-8">
                  <AvatarFallback className="text-xs bg-[var(--color-brand-100)] text-[var(--color-brand-700)] dark:bg-[var(--color-brand-900)] dark:text-[var(--color-brand-300)]">
                    {company.name
                      ? company.name.substring(0, 2).toUpperCase()
                      : '??'}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] truncate">
                    {company.name || 'Unknown Company'}
                  </p>
                  {company.domain && (
                    <p className="text-xs text-[var(--color-gray-500)] truncate">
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
                  <Badge variant="subtle" className="text-xs">
                    {company.industry}
                  </Badge>
                )}
                {company.sector && company.sector !== company.industry && (
                  <Badge variant="outline" className="text-xs ml-1">
                    {company.sector}
                  </Badge>
                )}
                {!company.industry && !company.sector && (
                  <span className="text-[var(--color-gray-400)] text-sm">
                    -
                  </span>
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
                    className="h-8 px-3 text-[var(--color-brand-600)] hover:text-[var(--color-brand-700)] hover:bg-[var(--color-brand-50)] dark:text-[var(--color-brand-400)] dark:hover:text-[var(--color-brand-300)] dark:hover:bg-[var(--color-brand-900)]/20"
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
                  <span className="text-[var(--color-gray-400)] text-sm">
                    -
                  </span>
                </div>
              );
            }

            return (
              <div className="py-2">
                <SimpleTooltip content={`Visit ${website}`}>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 px-3 text-[var(--color-gray-600)] hover:text-[var(--color-gray-800)] dark:text-[var(--color-gray-400)] dark:hover:text-[var(--color-gray-200)]"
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
                      onClick={() => setSelectedCompanyForDetail(company)}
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

    // Filter data based on search
    const filteredData = useMemo(() => {
      if (!debouncedSearchValue.trim()) return companies;

      const searchLower = debouncedSearchValue.toLowerCase();
      return companies.filter(
        (company) =>
          company?.name?.toLowerCase().includes(searchLower) ||
          company?.industry?.toLowerCase().includes(searchLower) ||
          company?.sector?.toLowerCase().includes(searchLower) ||
          company?.domain?.toLowerCase().includes(searchLower)
      );
    }, [companies, debouncedSearchValue]);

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
          emptyMessage={
            debouncedSearchValue
              ? 'No companies match your search'
              : 'No companies found'
          }
          virtualized={true}
          estimatedRowHeight={60}
          persistentSettings={{
            key: 'company-table',
            onSettingsChange: async (settings: any) => {
              // Save page size changes to settings using IPC
              if (settings.pageSize && settings.pageSize !== pageSize) {
                try {
                  await window.api.invoke('settings:update', {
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

        {/* Company Detail View */}
        {selectedCompanyForDetail && (
          <CompanyDetailView
            company={selectedCompanyForDetail}
            onBack={() => setSelectedCompanyForDetail(null)}
          />
        )}
      </div>
    );
  }
);

VirtualizedCompaniesTable.displayName = 'VirtualizedCompaniesTable';

export default VirtualizedCompaniesTable;
