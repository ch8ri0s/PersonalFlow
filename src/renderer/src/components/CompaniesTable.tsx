import React, { useEffect, useMemo, useRef, useState, forwardRef, useImperativeHandle } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import { Building2, MoreHorizontal, Pencil, Trash2, Users, Globe, ExternalLink, Eye, Search } from 'lucide-react';
import { logger } from '../utils/logger';
import { Avatar, AvatarFallback, Button, Badge, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuLabel } from '../ui';
import { Tooltip, TooltipProvider, TooltipTrigger, TooltipContent } from '../ui';
import { Link } from 'react-router';
import { TableContainer, Table, TableSearchBar, TablePagination, TableLoadingState, TableErrorState, TableEmptyState, TableColumn, TableFooter } from '../ui';
import { useCompaniesTableAnalytics } from './CompaniesTable.analytics';
import ContactsModal from './ContactsModal';
import EnhancedCompanyDetailView from './EnhancedCompanyDetailView';
import { cn } from '../utils/cn';

// Storage key for persisting column calculations
const CALCULATIONS_STORAGE_KEY = 'personalflow-companies-calculations';

/**
 * Get stored calculation preferences
 */
function getStoredCalculations(): { [key: string]: string } {
  try {
    const calculationsJson = localStorage.getItem(CALCULATIONS_STORAGE_KEY);
    if (!calculationsJson) {
      return {
        name: 'none',
        industry: 'none',
        contact_count: 'none',
        website: 'none',
      };
    }
    
    const calculations = JSON.parse(calculationsJson);
    return calculations || {
      name: 'none',
      industry: 'none',
      contact_count: 'none',
      website: 'none',
    };
  } catch (e) {
    logger.error('Error reading calculation preferences', e as Error);
    return {
      name: 'none',
      industry: 'none',
      contact_count: 'none',
      website: 'none',
    };
  }
}

/**
 * Store calculation preferences
 */
function storeCalculations(calculations: { [key: string]: string }): void {
  try {
    localStorage.setItem(CALCULATIONS_STORAGE_KEY, JSON.stringify(calculations));
  } catch (e) {
    logger.error('Error storing calculation preferences', e as Error);
  }
}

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

interface CompaniesTableProps {
  companies?: Company[];  // Made optional since we'll fetch internally
  isLoading?: boolean;    // Made optional
  error?: string | null;
  onRetry?: () => void;
}

export interface CompaniesTableRef {
  refreshData: () => void;
}

const CompaniesTable = forwardRef<CompaniesTableRef, CompaniesTableProps>(({
  companies: propCompanies,
  isLoading: propIsLoading,
  error: propError,
  onRetry: propOnRetry,
}, ref) => {
  // Internal state for data fetching
  const [companies, setCompanies] = useState<Company[]>(Array.isArray(propCompanies) ? propCompanies : []);
  const [isLoading, setIsLoading] = useState(propIsLoading || false);
  const [error, setError] = useState<string | null>(propError || null);

  // Fetch companies data from the database
  const fetchCompanies = async () => {
    try {
      setIsLoading(true);
      setError(null);
      
      if (window.api && typeof (window.api as any).invoke === 'function') {
        const response = await (window.api as any).invoke('kg:query', { 
          query: { 
            entityType: 'company', 
            operation: 'get' 
          } 
        });
        
        if (response && response.success) {
          const companiesData = Array.isArray(response.data) ? response.data : [];
          setCompanies(companiesData);
        } else {
          throw new Error(response?.error || 'Failed to fetch companies');
        }
      } else {
        throw new Error('Company API not available');
      }
    } catch (fetchError) {
      logger.error('Error fetching companies:', fetchError as Error);
      setError(fetchError instanceof Error ? fetchError.message : 'Unknown error occurred');
      setCompanies([]);
    } finally {
      setIsLoading(false);
    }
  };

  // Load companies on mount (only if not provided via props)
  useEffect(() => {
    if (!propCompanies) {
      fetchCompanies();
    }
  }, [propCompanies]);

  // Update internal state when props change
  useEffect(() => {
    if (propCompanies) {
      setCompanies(Array.isArray(propCompanies) ? propCompanies : []);
    }
  }, [propCompanies]);

  useEffect(() => {
    if (propIsLoading !== undefined) {
      setIsLoading(propIsLoading);
    }
  }, [propIsLoading]);

  useEffect(() => {
    if (propError !== undefined) {
      setError(propError);
    }
  }, [propError]);

  const onRetry = propOnRetry || fetchCompanies;

  // Expose refresh method through ref
  useImperativeHandle(ref, () => ({
    refreshData: fetchCompanies,
  }));
  
  const [searchValue, setSearchValue] = useState('');
  const [debouncedSearchValue, setDebouncedSearchValue] = useState('');
  const debounceRef = useRef<number | undefined>(undefined);
  const [sortField, setSortField] = useState<string>('contact_count');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 20;
  const [contactTooltips, setContactTooltips] = useState<{ [companyId: string]: string[] }>({});
  const [selectedCompany, setSelectedCompany] = useState<{ id: string; name: string } | null>(null);
  const [isContactsModalOpen, setIsContactsModalOpen] = useState(false);
  
  // New state for detailed company view
  const [selectedCompanyForDetail, setSelectedCompanyForDetail] = useState<Company | null>(null);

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
  
  // Column calculations state - load from localStorage on initialization
  const [columnCalculations, setColumnCalculations] = useState<{ [key: string]: string }>(() => 
    getStoredCalculations()
  );

  // Initialize analytics hooks
  const analytics = useCompaniesTableAnalytics({
    companies,
    currentPage,
    itemsPerPage,
    searchQuery: debouncedSearchValue,
    appliedFilters: {}, // Add filters when implemented
    sortField,
    sortDirection
  });

  // Analytics initialization - log once when analytics becomes available
  useEffect(() => {
    if (analytics) {
      logger.debug('[CompaniesTable] Analytics hooks initialized', {
        analyticsKeys: Object.keys(analytics)
      });
    }
  }, [!!analytics]); // Only log when analytics availability changes

  // Define table columns
  const columns: TableColumn[] = [
    { id: 'name', label: 'Company', sortable: true },
    { id: 'industry', label: 'Industry/Sector', sortable: true },
    { id: 'contact_count', label: 'Contacts', sortable: true },
    { id: 'website', label: 'Website', sortable: false },
    { id: 'actions', label: '', sortable: false, width: '16' },
  ];

  // Filter and sort companies
  const filteredAndSortedCompanies = useMemo(() => {
    // Ensure companies is always an array
    if (!Array.isArray(companies)) {
      logger.warn('CompaniesTable: companies is not an array', { type: typeof companies, companies });
    }
    const companiesArray = Array.isArray(companies) ? companies : [];
    let filtered = companiesArray;

    // Search filter using debounced value
    if (debouncedSearchValue.trim()) {
      const searchLower = debouncedSearchValue.toLowerCase();
      filtered = companiesArray.filter(company =>
        company?.name?.toLowerCase().includes(searchLower) ||
        company?.industry?.toLowerCase().includes(searchLower) ||
        company?.sector?.toLowerCase().includes(searchLower) ||
        company?.domain?.toLowerCase().includes(searchLower)
      );
    }

    // Sort - ensure filtered is an array before sorting
    if (Array.isArray(filtered)) {
      filtered.sort((a, b) => {
        let aValue: any = a[sortField as keyof Company];
        let bValue: any = b[sortField as keyof Company];

        // Handle null/undefined values
        if (aValue == null) aValue = '';
        if (bValue == null) bValue = '';

        // Convert to strings for comparison if needed
        if (typeof aValue === 'string') {
          aValue = aValue.toLowerCase();
        }
        if (typeof bValue === 'string') {
          bValue = bValue.toLowerCase();
        }

        let comparison = 0;
        if (aValue < bValue) comparison = -1;
        if (aValue > bValue) comparison = 1;

        return sortDirection === 'asc' ? comparison : -comparison;
      });
    }

    return filtered;
  }, [companies, debouncedSearchValue, sortField, sortDirection]);

  // Pagination
  const totalPages = Math.ceil(filteredAndSortedCompanies.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentCompanies = filteredAndSortedCompanies.slice(startIndex, endIndex);

  // If a company is selected for detailed view, show the detailed view
  if (selectedCompanyForDetail) {
    return (
      <EnhancedCompanyDetailView
        company={selectedCompanyForDetail}
        onBack={() => setSelectedCompanyForDetail(null)}
      />
    );
  }

  const handleSort = (field: string) => {
    const newDirection = sortField === field 
      ? (sortDirection === 'asc' ? 'desc' : 'asc')
      : 'asc';
    
    // Track sorting analytics
    analytics.trackCompanySort(field, newDirection);
    
    if (sortField === field) {
      setSortDirection(newDirection);
    } else {
      setSortField(field);
      setSortDirection(newDirection);
    }
  };

  const handleCalculationChange = (columnId: string, calculationType: string) => {
    const newCalculations = {
      ...columnCalculations,
      [columnId]: calculationType
    };
    
    setColumnCalculations(newCalculations);
    
    // Persist to localStorage
    storeCalculations(newCalculations);
  };

  const handlePageChange = (page: number) => {
    // Track pagination analytics
    analytics.trackCompanyPagination(page, itemsPerPage);
    
    setCurrentPage(page);
  };

  const getInitials = (name: string): string => {
    return name
      .split(' ')
      .map(word => word.charAt(0))
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const formatUrl = (url?: string): string => {
    if (!url) return '';
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      return `https://${url}`;
    }
    return url;
  };

  const loadContactNamesForTooltip = async (companyId: string) => {
    if (contactTooltips[companyId]) return; // Already loaded

    try {
      if (window.api && typeof (window.api as any).invoke === 'function') {
        const response = await (window.api as any).invoke('kg:query', { 
          query: { 
            entityType: 'contact', 
            operation: 'get',
            filters: { company_id: companyId }
          } 
        });
        
        if (response && response.success) {
          const contacts = Array.isArray(response.data) ? response.data : [];
          const contactNames = contacts.map((contact: any) => 
            `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || 'Unknown Contact'
          );
          setContactTooltips(prev => ({ ...prev, [companyId]: contactNames }));
        }
      }
    } catch (error) {
      logger.error('Failed to load contact names:', error as Error);
    }
  };

  const handleContactCountClick = (company: Company) => {
    // Track analytics for viewing company contacts
    analytics.trackCompanyAction('view_contacts', company.id, {
      contactCount: company.contact_count,
      companyName: company.name
    });
    
    setSelectedCompany({ id: company.id, name: company.name });
    setIsContactsModalOpen(true);
  };

  const handleCloseContactsModal = () => {
    setIsContactsModalOpen(false);
    setSelectedCompany(null);
  };

  // New handler for company name click
  const handleCompanyNameClick = (company: Company) => {
    // Track company view analytics
    analytics.trackCompanyView(company.id);
    
    setSelectedCompanyForDetail(company);
  };

  // Search handler with analytics
  const handleSearchChange = (query: string) => {
    setSearchValue(query);
    
    // Track search analytics when query is not empty
    if (query.trim()) {
      const filteredCount = companies.filter(company => {
        const searchLower = query.toLowerCase();
        return (company.name && company.name.toLowerCase().includes(searchLower)) ||
               (company.industry && company.industry.toLowerCase().includes(searchLower)) ||
               (company.domain && company.domain.toLowerCase().includes(searchLower));
      }).length;
      
      analytics.trackCompanySearch(query, filteredCount);
    }
  };

  const renderTableContent = () => {
    if (isLoading) {
      return <TableLoadingState message="Loading companies..." />;
    }

    if (error) {
      return <TableErrorState error={error} onRetry={onRetry} />;
    }

    if (filteredAndSortedCompanies.length === 0) {
      return (
        <TableEmptyState
          icon={debouncedSearchValue ? Search : Building2}
          title={debouncedSearchValue ? "No companies match your search" : "No companies found"}
          description={debouncedSearchValue ? "Try adjusting your search terms." : "No companies have been tracked yet."}
          action={debouncedSearchValue ? {
            label: "Clear search",
            onClick: () => setSearchValue('')
          } : {
            label: "Refresh",
            onClick: () => window.location.reload()
          }}
        />
      );
    }

    return (
      <Table>
        <thead className="bg-muted/50 dark:bg-muted">
          <tr>
            {columns.map((column) => (
              <th 
                key={column.id}
                className={cn(
                  "py-3 px-4 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider border-b border-border",
                  column.sortable && "cursor-pointer hover:bg-muted/80",
                  column.id === 'actions' && "text-right"
                )}
                onClick={() => column.sortable && handleSort(column.id)}
              >
                <div className={cn("flex items-center", column.id === 'actions' && "justify-end")}>
                  <span>{column.label}</span>
                  {column.sortable && sortField === column.id && (
                    <span className="ml-1">
                      {sortDirection === 'asc' ? '↑' : '↓'}
                    </span>
                  )}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="bg-background divide-y divide-border">
          {currentCompanies.map((company) => (
            <tr 
              key={company.id} 
              className="hover:bg-muted/50 transition-colors"
            >
              <td className="py-3 px-4">
                <div className="flex items-center">
                  <Avatar className="h-8 w-8 rounded-full mr-3 bg-blue-accent">
                    <AvatarFallback className="bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-400 font-medium">
                      <Building2 className="h-4 w-4" />
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col">
                    <button
                      onClick={() => handleCompanyNameClick(company)}
                      className="text-sm font-medium text-foreground hover:text-blue-primary text-left"
                    >
                      {company.name}
                    </button>
                    {company.domain && (
                      <span className="text-xs text-muted-foreground mt-1">
                        {company.domain}
                      </span>
                    )}
                  </div>
                </div>
              </td>
              <td className="py-3 px-4">
                <div className="flex flex-col gap-1">
                  {company.industry && (
                    <Badge variant="outline" className="text-xs w-fit">
                      {company.industry}
                    </Badge>
                  )}
                  {company.sector && (
                    <span className="text-xs text-muted-foreground">
                      {company.sector}
                    </span>
                  )}
                </div>
              </td>
              <td className="py-3 px-4">
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div 
                        className={cn(
                          "flex items-center text-sm text-foreground",
                          company.contact_count > 0 && "cursor-pointer hover:text-blue-primary transition-colors"
                        )}
                        onClick={() => company.contact_count > 0 && handleContactCountClick(company)}
                        onMouseEnter={() => company.contact_count > 0 && loadContactNamesForTooltip(company.id)}
                      >
                        <Users className="h-4 w-4 mr-1 text-muted-foreground" />
                        {company.contact_count}
                      </div>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs">
                      {contactTooltips[company.id] ? (
                        <div className="space-y-1">
                          <div className="font-medium">Contacts:</div>
                          {contactTooltips[company.id].slice(0, 5).map((name, idx) => (
                            <div key={idx} className="text-sm">{name}</div>
                          ))}
                          {contactTooltips[company.id].length > 5 && (
                            <div className="text-xs text-muted-foreground">
                              +{contactTooltips[company.id].length - 5} more...
                            </div>
                          )}
                        </div>
                      ) : 'Loading contact names...'}
                    </TooltipContent>
                  </Tooltip>
                  </TooltipProvider>
              </td>
              <td className="py-3 px-4">
                {company.website ? (
                  <a
                    href={formatUrl(company.website)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center text-sm text-blue-primary hover:text-blue-primary/80"
                  >
                    <Globe className="h-4 w-4 mr-1" />
                    {company.website}
                    <ExternalLink className="h-3 w-3 ml-1" />
                  </a>
                ) : (
                  <span className="text-sm text-muted-foreground">-</span>
                )}
              </td>
              <td className="py-3 px-4 text-right">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" className="h-8 w-8 p-0">
                      <span className="sr-only">Open menu</span>
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem 
                      onClick={() => handleCompanyNameClick(company)}
                    >
                      <Eye className="h-4 w-4 mr-2" />
                      View details
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => {
                        navigator.clipboard.writeText(company.name);
                      }}
                    >
                      Copy company name
                    </DropdownMenuItem>
                    {company.website && (
                      <DropdownMenuItem 
                        onClick={() => {
                          window.open(formatUrl(company.website!), '_blank');
                        }}
                      >
                        <ExternalLink className="h-4 w-4 mr-2" />
                        Visit website
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem 
                      className="text-red-600 dark:text-red-400"
                      onClick={() => {
                        // TODO: Implement delete company
                        logger.debug('Delete company action triggered', { companyId: company.id, companyName: company.name });
                      }}
                    >
                      Delete company
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </td>
            </tr>
          ))}
        </tbody>
        <TableFooter
          columns={columns.filter(col => col.id !== 'actions')}
          data={filteredAndSortedCompanies}
          columnCalculations={columnCalculations}
          onCalculationChange={handleCalculationChange}
          totalCount={filteredAndSortedCompanies.length}
        />
      </Table>
    );
  };

  return (
    <div>
      {/* Search Bar */}
      <TableSearchBar
        searchValue={searchValue}
        onSearchChange={handleSearchChange}
        placeholder="Search companies..."
        resultCount={filteredAndSortedCompanies.length}
        resultLabel="companies"
      />

      {/* Table Container */}
      <TableContainer>
        {renderTableContent()}
      </TableContainer>

      {/* Pagination */}
      <TablePagination
        currentPage={currentPage}
        totalPages={totalPages}
        itemsPerPage={itemsPerPage}
        totalItems={filteredAndSortedCompanies.length}
        startIndex={startIndex}
        endIndex={endIndex}
        onPageChange={handlePageChange}
      />

      {/* Contacts Modal */}
      {selectedCompany && (
        <ContactsModal
          companyId={selectedCompany.id}
          companyName={selectedCompany.name}
          isOpen={isContactsModalOpen}
          onClose={handleCloseContactsModal}
        />
      )}
    </div>
  );
});

export default CompaniesTable;