import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  FaSearch,
  FaSort,
  FaSortUp,
  FaSortDown,
  FaEdit,
  FaTrash,
} from 'react-icons/fa';
import '../styles/OrganizationList.css';
import { Organization, OrganizationListProps } from '../types/index';
import { LoadingSpinner } from './LoadingSpinner';
import { ErrorMessage } from './ErrorMessage';

const OrganizationList: React.FC<OrganizationListProps> = ({
  organizations = [],
  onSelect,
  onEdit,
  onDelete,
  isLoading = false,
}) => {
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [filteredOrgs, setFilteredOrgs] =
    useState<Organization[]>(organizations);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fetchedOrganizations, setFetchedOrganizations] = useState<Organization[]>([]);

  useEffect(() => {
    const fetchOrganizations = async () => {
      try {
        setLoading(true);
        const result = await (window.api as any).invoke('organization:getAll');
        setFetchedOrganizations(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An unknown error occurred');
      } finally {
        setLoading(false);
      }
    };

    fetchOrganizations();
  }, []);

  useEffect(() => {
    const orgList = organizations.length > 0 ? organizations : fetchedOrganizations;
    const filtered = orgList.filter((org: Organization) => {
      const searchLower = searchTerm.toLowerCase();
      return (
        org.name.toLowerCase().includes(searchLower) ||
        (org.industry?.toLowerCase() || '').includes(searchLower) ||
        (org.location?.toLowerCase() || '').includes(searchLower) ||
        org.tags?.some((tag: string) => tag.toLowerCase().includes(searchLower))
      );
    });

    const sorted = [...filtered].sort((a, b) => {
      let aValue: string | number =
        (a[sortBy as keyof Organization] as string) || '';
      let bValue: string | number =
        (b[sortBy as keyof Organization] as string) || '';

      if (sortBy === 'size') {
        // Convert size ranges to numbers for sorting
        const sizeToNumber = (size: string): number => {
          const ranges: Record<string, number> = {
            '1-10': 1,
            '11-50': 2,
            '51-200': 3,
            '201-500': 4,
            '501-1000': 5,
            '1001+': 6,
          };
          return ranges[size] || 0;
        };
        aValue = sizeToNumber(a.size as string);
        bValue = sizeToNumber(b.size as string);
      }

      if (sortOrder === 'asc') {
        return aValue > bValue ? 1 : -1;
      } else {
        return aValue < bValue ? 1 : -1;
      }
    });

    setFilteredOrgs(sorted);
  }, [organizations, fetchedOrganizations, searchTerm, sortBy, sortOrder]);

  const handleSort = (field: string): void => {
    if (sortBy === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  const renderSortIcon = (field: string): string => {
    if (sortBy !== field) return '↕';
    return sortOrder === 'asc' ? '↑' : '↓';
  };

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={error} />;

  return (
    <div className="organization-list">
      <div className="list-header">
        <div className="search-bar">
          <input
            type="text"
            placeholder="Search organizations..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="sort-controls">
          <button
            className={`sort-button ${sortBy === 'name' ? 'active' : ''}`}
            onClick={() => handleSort('name')}
          >
            Name {renderSortIcon('name')}
          </button>
          <button
            className={`sort-button ${sortBy === 'industry' ? 'active' : ''}`}
            onClick={() => handleSort('industry')}
          >
            Industry {renderSortIcon('industry')}
          </button>
          <button
            className={`sort-button ${sortBy === 'size' ? 'active' : ''}`}
            onClick={() => handleSort('size')}
          >
            Size {renderSortIcon('size')}
          </button>
        </div>
      </div>

      {filteredOrgs.length === 0 ? (
        <div className="no-results">
          {searchTerm
            ? 'No organizations match your search'
            : 'No organizations found'}
        </div>
      ) : (
        <div className="organizations-grid">
          {filteredOrgs.map((org) => (
            <div
              key={org.id}
              className="organization-card"
              onClick={() => onSelect(org)}
            >
              <div className="org-header">
                <h3>{org.name}</h3>
                <div className="org-actions">
                  <button
                    className="edit-button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit(org.id);
                    }}
                  >
                    Edit
                  </button>
                  <button
                    className="delete-button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (
                        window.confirm(
                          'Are you sure you want to delete this organization?'
                        )
                      ) {
                        onDelete(org.id);
                      }
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>

              <div className="org-details">
                {org.industry && (
                  <div className="detail-item">
                    <span className="label">Industry:</span>
                    <span>{org.industry}</span>
                  </div>
                )}
                {org.size && (
                  <div className="detail-item">
                    <span className="label">Size:</span>
                    <span>{org.size}</span>
                  </div>
                )}
                {org.location && (
                  <div className="detail-item">
                    <span className="label">Location:</span>
                    <span>{org.location}</span>
                  </div>
                )}
              </div>

              {org.tags && org.tags.length > 0 && (
                <div className="org-tags">
                  {org.tags.map((tag) => (
                    <span key={tag} className="tag">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default OrganizationList;
