import React, { useState, useEffect, useMemo } from 'react';
import { 
  MoreHorizontal, 
  Building2, 
  Loader2, 
  AlertCircle, 
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Globe,
  Users,
  ExternalLink,
  Eye
} from 'lucide-react';
import { cn } from '../utils/cn';

import { Avatar, AvatarFallback } from './ui/avatar';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Alert, AlertDescription } from './ui/alert';
import { Badge } from './ui/badge';
import { SimpleTooltip } from './ui/tooltip';
import ContactsModal from './ContactsModal';
import CompanyDetailView from './EnhancedCompanyDetailView';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel
} from './ui/dropdown-menu';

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
  companies: Company[];
  isLoading: boolean;
  error?: string | null;
  onRetry?: () => void;
}

const CompaniesTable: React.FC<CompaniesTableProps> = ({
  companies,
  isLoading,
  error,
  onRetry,
}): JSX.Element => {
  const [searchValue, setSearchValue] = useState('');
  const [sortField, setSortField] = useState<string>('contact_count');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 20;
  const [contactTooltips, setContactTooltips] = useState<{ [companyId: string]: string[] }>({});
  const [selectedCompany, setSelectedCompany] = useState<{ id: string; name: string } | null>(null);
  const [isContactsModalOpen, setIsContactsModalOpen] = useState(false);
  
  // New state for detailed company view
  const [selectedCompanyForDetail, setSelectedCompanyForDetail] = useState<Company | null>(null);

  // Filter and sort companies
  const filteredAndSortedCompanies = useMemo(() => {
    let filtered = companies;

    // Search filter
    if (searchValue.trim()) {
      const searchLower = searchValue.toLowerCase();
      filtered = companies.filter(company =>
        company.name.toLowerCase().includes(searchLower) ||
        company.industry?.toLowerCase().includes(searchLower) ||
        company.sector?.toLowerCase().includes(searchLower) ||
        company.domain?.toLowerCase().includes(searchLower)
      );
    }

    // Sort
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

    return filtered;
  }, [companies, searchValue, sortField, sortDirection]);

  // Pagination
  const totalPages = Math.ceil(filteredAndSortedCompanies.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentCompanies = filteredAndSortedCompanies.slice(startIndex, endIndex);

  // If a company is selected for detailed view, show the detailed view
  if (selectedCompanyForDetail) {
    return (
      <CompanyDetailView
        company={selectedCompanyForDetail}
        onBack={() => setSelectedCompanyForDetail(null)}
      />
    );
  }

  const toggleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const getSortIcon = (field: string) => {
    if (sortField !== field) {
      return <ArrowUpDown className="ml-2 h-4 w-4" />;
    }
    return sortDirection === 'asc' 
      ? <ArrowUp className="ml-2 h-4 w-4" />
      : <ArrowDown className="ml-2 h-4 w-4" />;
  };

  const handlePageChange = (page: number) => {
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
      if (window.api && window.api.invoke) {
        const contacts = await window.api.invoke('company:getContactsByCompanyId', companyId);
        const contactNames = contacts.map((contact: any) => 
          `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || 'Unknown Contact'
        );
        setContactTooltips(prev => ({ ...prev, [companyId]: contactNames }));
      }
    } catch (error) {
      console.error('Failed to load contact names:', error);
    }
  };

  const handleContactCountClick = (company: Company) => {
    setSelectedCompany({ id: company.id, name: company.name });
    setIsContactsModalOpen(true);
  };

  const handleCloseContactsModal = () => {
    setIsContactsModalOpen(false);
    setSelectedCompany(null);
  };

  // New handler for company name click
  const handleCompanyNameClick = (company: Company) => {
    setSelectedCompanyForDetail(company);
  };

  const renderTableContent = () => {
    if (isLoading) {
      return (
        <div className="flex justify-center items-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          <span className="ml-2 text-muted-foreground">Loading companies...</span>
        </div>
      );
    }

    if (error) {
      return (
        <Alert variant="destructive" className="mb-4">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            {error}
            {onRetry && (
              <Button variant="outline" size="sm" onClick={onRetry} className="ml-2">
                Retry
              </Button>
            )}
          </AlertDescription>
        </Alert>
      );
    }

    if (filteredAndSortedCompanies.length === 0) {
      return (
        <div className="text-center py-8">
          <Building2 className="mx-auto h-12 w-12 text-muted-foreground/50" />
          <h3 className="mt-2 text-sm font-semibold text-muted-foreground">No companies found</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {searchValue ? 'Try adjusting your search terms.' : 'No companies have been tracked yet.'}
          </p>
        </div>
      );
    }

    return (
      <div className="bg-white dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 dark:bg-gray-800">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleSort('name')}
                    className="h-auto p-0 hover:bg-transparent font-medium text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                  >
                    Company
                    {getSortIcon('name')}
                  </Button>
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleSort('industry')}
                    className="h-auto p-0 hover:bg-transparent font-medium text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                  >
                    Industry/Sector
                    {getSortIcon('industry')}
                  </Button>
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleSort('contact_count')}
                    className="h-auto p-0 hover:bg-transparent font-medium text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                  >
                    Contacts
                    {getSortIcon('contact_count')}
                  </Button>
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  Website
                </th>
                <th className="relative px-6 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-700">
              {currentCompanies.map((company) => (
                <tr 
                  key={company.id} 
                  className="hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                >
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center">
                      <Avatar className="h-10 w-10">
                        <AvatarFallback className="bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300">
                          <Building2 className="h-5 w-5" />
                        </AvatarFallback>
                      </Avatar>
                      <div className="ml-4">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleCompanyNameClick(company)}
                            className="text-sm font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 transition-colors cursor-pointer text-left"
                          >
                            {company.name}
                          </button>
                          <SimpleTooltip content="View detailed company information">
                            <Eye className="h-3 w-3 text-muted-foreground" />
                          </SimpleTooltip>
                        </div>
                        {company.domain && (
                          <div className="text-sm text-gray-500 dark:text-gray-400">
                            {company.domain}
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex flex-col gap-1">
                      {company.industry && (
                        <Badge variant="outline" className="text-xs w-fit">
                          {company.industry}
                        </Badge>
                      )}
                      {company.sector && (
                        <span className="text-xs text-gray-500 dark:text-gray-400">
                          {company.sector}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <SimpleTooltip
                      content={
                        contactTooltips[company.id] ? (
                          <div className="space-y-1">
                            <div className="font-medium">Contacts:</div>
                            {contactTooltips[company.id].slice(0, 5).map((name, idx) => (
                              <div key={idx} className="text-sm">{name}</div>
                            ))}
                            {contactTooltips[company.id].length > 5 && (
                              <div className="text-xs text-gray-400 dark:text-gray-300">
                                +{contactTooltips[company.id].length - 5} more...
                              </div>
                            )}
                          </div>
                        ) : 'Loading contact names...'
                      }
                      disabled={company.contact_count === 0}
                    >
                      <div 
                        className={cn(
                          "flex items-center text-sm text-gray-900 dark:text-gray-100",
                          company.contact_count > 0 && "cursor-pointer hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
                        )}
                        onClick={() => company.contact_count > 0 && handleContactCountClick(company)}
                        onMouseEnter={() => company.contact_count > 0 && loadContactNamesForTooltip(company.id)}
                      >
                        <Users className="h-4 w-4 mr-1 text-gray-400" />
                        {company.contact_count}
                      </div>
                    </SimpleTooltip>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    {company.website ? (
                      <a
                        href={formatUrl(company.website)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center text-sm text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                      >
                        <Globe className="h-4 w-4 mr-1" />
                        {company.website}
                        <ExternalLink className="h-3 w-3 ml-1" />
                      </a>
                    ) : (
                      <span className="text-sm text-gray-400">-</span>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Open menu</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuLabel>Actions</DropdownMenuLabel>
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
                            Visit website
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem 
                          className="text-red-600"
                          onClick={() => {
                            // TODO: Implement delete company
                            console.log('Delete company:', company.id);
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
          </table>
        </div>
      </div>
    );
  };

  const renderPagination = () => {
    if (totalPages <= 1) return null;

    return (
      <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-700 sm:px-6">
        <div className="flex justify-between flex-1 sm:hidden">
          <Button
            onClick={() => handlePageChange(currentPage - 1)}
            disabled={currentPage === 1}
            variant="outline"
            size="sm"
          >
            Previous
          </Button>
          <Button
            onClick={() => handlePageChange(currentPage + 1)}
            disabled={currentPage === totalPages}
            variant="outline"
            size="sm"
          >
            Next
          </Button>
        </div>
        <div className="hidden sm:flex sm:flex-1 sm:items-center sm:justify-between">
          <div>
            <p className="text-sm text-gray-700 dark:text-gray-300">
              Showing{' '}
              <span className="font-medium">{startIndex + 1}</span> to{' '}
              <span className="font-medium">{Math.min(endIndex, filteredAndSortedCompanies.length)}</span> of{' '}
              <span className="font-medium">{filteredAndSortedCompanies.length}</span> companies
            </p>
          </div>
          <div>
            <nav className="isolate inline-flex -space-x-px rounded-md shadow-sm" aria-label="Pagination">
              <Button
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1}
                variant="outline"
                size="sm"
                className="relative inline-flex items-center rounded-l-md"
              >
                Previous
              </Button>
              
              {/* Page numbers */}
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum;
                if (totalPages <= 5) {
                  pageNum = i + 1;
                } else if (currentPage <= 3) {
                  pageNum = i + 1;
                } else if (currentPage >= totalPages - 2) {
                  pageNum = totalPages - 4 + i;
                } else {
                  pageNum = currentPage - 2 + i;
                }

                return (
                  <Button
                    key={pageNum}
                    onClick={() => handlePageChange(pageNum)}
                    variant={currentPage === pageNum ? "default" : "outline"}
                    size="sm"
                    className="relative inline-flex items-center"
                  >
                    {pageNum}
                  </Button>
                );
              })}

              <Button
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === totalPages}
                variant="outline"
                size="sm"
                className="relative inline-flex items-center rounded-r-md"
              >
                Next
              </Button>
            </nav>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Search and filters */}
      <div className="flex items-center space-x-4">
        <div className="flex-1 max-w-md">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
            <Input
              placeholder="Search companies..."
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>
        <div className="flex items-center space-x-2 text-sm text-muted-foreground">
          <span>{filteredAndSortedCompanies.length} companies</span>
        </div>
      </div>

      {/* Table */}
      {renderTableContent()}

      {/* Pagination */}
      {renderPagination()}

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
};

export default CompaniesTable;