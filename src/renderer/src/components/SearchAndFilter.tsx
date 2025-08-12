import React, { useState, useRef, useEffect } from 'react';
import { FaSearch, FaFilter, FaTimes } from 'react-icons/fa';

interface SearchAndFilterProps {
  onSearch: (query: string) => void;
  onFilter: (filters: FilterOptions) => void;
  totalContacts: number;
}

interface FilterOptions {
  tags: string[];
  status: string[];
  company: string[];
}

const SearchAndFilter: React.FC<SearchAndFilterProps> = ({ 
  onSearch, 
  onFilter,
  totalContacts 
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const debounceRef = useRef<number | undefined>(undefined);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [activeFilters, setActiveFilters] = useState<FilterOptions>({
    tags: [],
    status: [],
    company: []
  });
  const [tempFilters, setTempFilters] = useState<FilterOptions>({
    tags: [],
    status: [],
    company: []
  });
  
  // Number of active filters (sum of all arrays lengths)
  const activeFilterCount = activeFilters.tags.length + 
                           activeFilters.status.length + 
                           activeFilters.company.length;
  
  // Debounce search calls
  useEffect(() => {
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
    }

    debounceRef.current = window.setTimeout(() => {
      onSearch(searchQuery);
    }, 250);

    return () => {
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
      }
    };
  }, [searchQuery, onSearch]);

  // Handle search input change
  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchQuery(value);
    // onSearch call is now debounced via useEffect
  };
  
  // Toggle filter menu
  const toggleFilterMenu = () => {
    setIsFilterOpen(!isFilterOpen);
    // Initialize temp filters to current active filters when opening
    if (!isFilterOpen) {
      setTempFilters({...activeFilters});
    }
  };
  
  // Handle checkbox change in the filter menu
  const handleFilterChange = (
    category: keyof FilterOptions, 
    value: string, 
    checked: boolean
  ) => {
    setTempFilters(prev => {
      if (checked) {
        return {
          ...prev,
          [category]: [...prev[category], value]
        };
      } else {
        return {
          ...prev,
          [category]: prev[category].filter(item => item !== value)
        };
      }
    });
  };
  
  // Apply filters
  const applyFilters = () => {
    setActiveFilters(tempFilters);
    setIsFilterOpen(false);
    onFilter(tempFilters);
  };
  
  // Clear all filters
  const clearFilters = () => {
    const emptyFilters = {
      tags: [],
      status: [],
      company: []
    };
    setTempFilters(emptyFilters);
    setActiveFilters(emptyFilters);
    onFilter(emptyFilters);
  };
  
  // Remove a single filter tag
  const removeFilter = (category: keyof FilterOptions, value: string) => {
    const updatedFilters = {
      ...activeFilters,
      [category]: activeFilters[category].filter(item => item !== value)
    };
    setActiveFilters(updatedFilters);
    setTempFilters(updatedFilters);
    onFilter(updatedFilters);
  };
  
  return (
    <div>
      <div className="contact-header-controls">
        <div className="contact-search-bar">
          <FaSearch className="contact-search-icon" size={14} />
          <input
            type="text"
            className="contact-search-input"
            placeholder="Search contacts..."
            value={searchQuery}
            onChange={handleSearchChange}
          />
        </div>
        
        <div className="filter-container">
          <button 
            className="contact-filter-button" 
            onClick={toggleFilterMenu}
            aria-expanded={isFilterOpen}
            aria-haspopup="true"
          >
            <FaFilter className="contact-filter-icon" size={12} />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="filter-badge">{activeFilterCount}</span>
            )}
          </button>
          
          {isFilterOpen && (
            <div className="filter-menu open">
              <div className="filter-menu-header">
                <span className="filter-menu-title">Filter Contacts</span>
                <button 
                  className="filter-menu-clear"
                  onClick={clearFilters}
                >
                  Clear all
                </button>
              </div>
              
              <div className="filter-menu-body">
                {/* Tags filter group */}
                <div className="filter-group">
                  <h3 className="filter-group-title">Tags</h3>
                  
                  {['Important', 'Lead', 'Customer', 'Partner'].map(tag => (
                    <div className="filter-option" key={`tag-${tag}`}>
                      <input
                        type="checkbox"
                        id={`tag-${tag}`}
                        className="filter-checkbox"
                        checked={tempFilters.tags.includes(tag)}
                        onChange={(e) => handleFilterChange('tags', tag, e.target.checked)}
                      />
                      <label htmlFor={`tag-${tag}`} className="filter-label">
                        {tag}
                      </label>
                      <span className="filter-count">24</span>
                    </div>
                  ))}
                </div>
                
                {/* Status filter group */}
                <div className="filter-group">
                  <h3 className="filter-group-title">Status</h3>
                  
                  {['Active', 'Inactive', 'Archived'].map(status => (
                    <div className="filter-option" key={`status-${status}`}>
                      <input
                        type="checkbox"
                        id={`status-${status}`}
                        className="filter-checkbox"
                        checked={tempFilters.status.includes(status)}
                        onChange={(e) => handleFilterChange('status', status, e.target.checked)}
                      />
                      <label htmlFor={`status-${status}`} className="filter-label">
                        {status}
                      </label>
                      <span className="filter-count">
                        {status === 'Active' ? 42 : status === 'Inactive' ? 18 : 5}
                      </span>
                    </div>
                  ))}
                </div>
                
                {/* Company filter group */}
                <div className="filter-group">
                  <h3 className="filter-group-title">Company</h3>
                  
                  {['Acme Inc', 'TechCorp', 'Global Solutions', 'No Company'].map(company => (
                    <div className="filter-option" key={`company-${company}`}>
                      <input
                        type="checkbox"
                        id={`company-${company}`}
                        className="filter-checkbox"
                        checked={tempFilters.company.includes(company)}
                        onChange={(e) => handleFilterChange('company', company, e.target.checked)}
                      />
                      <label htmlFor={`company-${company}`} className="filter-label">
                        {company}
                      </label>
                      <span className="filter-count">
                        {company === 'Acme Inc' ? 12 : 
                         company === 'TechCorp' ? 8 : 
                         company === 'Global Solutions' ? 6 : 15}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
              
              <div className="filter-menu-footer">
                <button 
                  className="filter-apply-button"
                  onClick={applyFilters}
                >
                  Apply Filters
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      
      {/* Show active filters as tags/chips */}
      {activeFilterCount > 0 && (
        <div className="active-filters">
          {Object.entries(activeFilters).map(([category, values]) => 
            values.map((value: string) => (
              <div className="filter-tag" key={`${category}-${value}`}>
                <span className="filter-tag-label">
                  {category}: {value}
                </span>
                <button 
                  className="filter-tag-remove"
                  onClick={() => removeFilter(category as keyof FilterOptions, value)}
                  aria-label={`Remove ${category} filter: ${value}`}
                >
                  <FaTimes size={10} />
                </button>
              </div>
            ))
          )}
        </div>
      )}
      
      {/* Contact count */}
      <div className="contact-count">
        Showing {totalContacts} contact{totalContacts !== 1 ? 's' : ''}
      </div>
    </div>
  );
};

export default SearchAndFilter;
