import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FaPlus, FaSearch, FaBuilding } from 'react-icons/fa';
import '../styles/Organizations.css';

const Organizations = () => {
  const [organizations, setOrganizations] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  // Mock organizations for development
  const mockOrganizations = [
    {
      id: 1,
      name: 'Acme Corporation',
      industry: 'Technology',
      website: 'https://acme.com',
      contactCount: 5
    },
    {
      id: 2,
      name: 'Globex',
      industry: 'Manufacturing',
      website: 'https://globex.com',
      contactCount: 3
    },
    {
      id: 3,
      name: 'Initech',
      industry: 'Software',
      website: 'https://initech.com',
      contactCount: 2
    }
  ];

  useEffect(() => {
    // In a real implementation, we would fetch organizations from the backend
    // For now, we'll use mock data
    const loadOrganizations = async () => {
      setIsLoading(true);
      try {
        // Simulate API call
        await new Promise(resolve => setTimeout(resolve, 500));
        setOrganizations(mockOrganizations);
      } catch (error) {
        console.error('Error loading organizations:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadOrganizations();
  }, []);

  const filteredOrganizations = organizations.filter(org => {
    if (!searchTerm) return true;
    
    const searchLower = searchTerm.toLowerCase();
    return (
      org.name.toLowerCase().includes(searchLower) ||
      (org.industry && org.industry.toLowerCase().includes(searchLower))
    );
  });

  return (
    <div className="organizations-container">
      <div className="section-header">
        <h2>Organizations</h2>
        <div className="header-actions">
          <div className="search-container">
            <input
              type="text"
              placeholder="Search organizations..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="search-input"
            />
            <FaSearch className="search-icon" />
          </div>
          <Link to="/organizations/new" className="btn btn-primary">
            <FaPlus /> New Organization
          </Link>
        </div>
      </div>

      {isLoading ? (
        <div className="loading-indicator">
          <p>Loading organizations...</p>
        </div>
      ) : (
        <div className="organizations-list-container">
          {filteredOrganizations.length > 0 ? (
            <div className="organizations-grid">
              {filteredOrganizations.map(org => (
                <Link 
                  to={`/organizations/${org.id}`} 
                  className="organization-card" 
                  key={org.id}
                >
                  <div className="organization-icon">
                    <FaBuilding />
                  </div>
                  <div className="organization-info">
                    <h3>{org.name}</h3>
                    {org.industry && <p className="industry">{org.industry}</p>}
                    {org.website && <p className="website">{org.website}</p>}
                    <p className="contact-count">{org.contactCount} contacts</p>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <p>No organizations found. Create your first organization to get started.</p>
              <Link to="/organizations/new" className="btn btn-primary">
                <FaPlus /> New Organization
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Organizations; 