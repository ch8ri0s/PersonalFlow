import React, { useState, useEffect } from 'react';
import { OrganizationList, OrganizationForm } from '../components';
import '../styles/Organizations.css';

export default function Organizations() {
  const [organizations, setOrganizations] = useState([]);
  const [selectedOrg, setSelectedOrg] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  useEffect(() => {
    loadOrganizations();
  }, []);

  const loadOrganizations = async () => {
    setIsLoading(true);
    setError(null);
    
    try {
      const response = await window.api.getOrganizations();
      if (!response.success) {
        throw new Error(response.message);
      }
      setOrganizations(response.data);
    } catch (error) {
      console.error('Error loading organizations:', error);
      setError(error.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateOrg = async (orgData) => {
    try {
      const response = await window.api.createOrganization(orgData);
      if (!response.success) {
        throw new Error(response.message);
      }
      
      setOrganizations(prev => [...prev, response.data]);
      setIsFormOpen(false);
    } catch (error) {
      console.error('Error creating organization:', error);
      setError(error.message);
    }
  };

  const handleUpdateOrg = async (orgData) => {
    try {
      const response = await window.api.updateOrganization(orgData);
      if (!response.success) {
        throw new Error(response.message);
      }
      
      setOrganizations(prev => 
        prev.map(org => org.id === response.data.id ? response.data : org)
      );
      setSelectedOrg(null);
      setIsFormOpen(false);
    } catch (error) {
      console.error('Error updating organization:', error);
      setError(error.message);
    }
  };

  const handleDeleteOrg = async (orgId) => {
    try {
      const response = await window.api.deleteOrganization(orgId);
      if (!response.success) {
        throw new Error(response.message);
      }
      
      setOrganizations(prev => prev.filter(org => org.id !== orgId));
      setSelectedOrg(null);
    } catch (error) {
      console.error('Error deleting organization:', error);
      setError(error.message);
    }
  };

  if (isLoading) {
    return (
      <div className="organizations loading">
        <div className="loading-spinner">Loading organizations...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="organizations error">
        <div className="error-message">
          <h2>Error</h2>
          <p>{error}</p>
          <button onClick={loadOrganizations}>Retry</button>
        </div>
      </div>
    );
  }

  return (
    <div className="organizations">
      <div className="header">
        <h1>Organizations</h1>
        <button onClick={() => setIsFormOpen(true)} className="create-button">
          Create Organization
        </button>
      </div>

      {isFormOpen && (
        <OrganizationForm
          initialData={selectedOrg}
          onSubmit={selectedOrg ? handleUpdateOrg : handleCreateOrg}
          onCancel={() => {
            setIsFormOpen(false);
            setSelectedOrg(null);
          }}
        />
      )}

      <OrganizationList
        organizations={organizations}
        onEdit={(org) => {
          setSelectedOrg(org);
          setIsFormOpen(true);
        }}
        onDelete={handleDeleteOrg}
      />
    </div>
  );
} 