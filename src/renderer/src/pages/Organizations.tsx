import React, { FC, useState, useEffect } from 'react';
import OrganizationList from '../components/OrganizationList';
import OrganizationForm from '../components/OrganizationForm';
import { FaPlus, FaSpinner } from 'react-icons/fa';
import '../styles/Organizations.css';
import { Organization } from '../types';

interface OrganizationsState {
  organizations: Organization[];
  selectedOrg: Organization | null;
  showCreateForm: boolean;
  showEditForm: boolean;
  isLoading: boolean;
  error: string | null;
}

const Organizations: React.FC = () => {
  const [state, setState] = useState<OrganizationsState>({
    organizations: [],
    selectedOrg: null,
    showCreateForm: false,
    showEditForm: false,
    isLoading: true,
    error: null,
  });

  useEffect(() => {
    loadOrganizations();
  }, []);

  const loadOrganizations = async (): Promise<void> => {
    try {
      const result = await window.api.getOrganizations();
      setState((prev) => ({
        ...prev,
        organizations: result || [],
        isLoading: false,
      }));
    } catch (error: unknown) {
      setState((prev) => ({
        ...prev,
        isLoading: false,
        error: (error as Error).message,
      }));
    }
  };

  const handleCreateOrg = async (orgData: Organization): Promise<void> => {
    try {
      // Use organization:create API method
      const response = await window.api['organization:create'](orgData);
      setState((prev) => ({
        ...prev,
        organizations: [...prev.organizations, response.data],
        showCreateForm: false,
      }));
    } catch (error: unknown) {
      setState((prev) => ({ ...prev, error: (error as Error).message }));
    }
  };

  const handleUpdateOrg = async (orgData: Organization): Promise<void> => {
    try {
      // Use organization:update API method
      const response = await window.api['organization:update'](
        orgData.id,
        orgData
      );
      setState((prev) => ({
        ...prev,
        organizations: prev.organizations.map((org) =>
          org.id === response.data.id ? response.data : org
        ),
        showEditForm: false,
        selectedOrg: null,
      }));
    } catch (error: unknown) {
      setState((prev) => ({ ...prev, error: (error as Error).message }));
    }
  };

  const handleDeleteOrg = async (orgId: string): Promise<void> => {
    try {
      // Use organization:delete API method
      await window.api['organization:delete'](orgId);
      setState((prev) => ({
        ...prev,
        organizations: prev.organizations.filter((org) => org.id !== orgId),
        selectedOrg: null,
      }));
    } catch (error: unknown) {
      setState((prev) => ({ ...prev, error: (error as Error).message }));
    }
  };

  const handleCreateClick = (): void => {
    setState((prev) => ({
      ...prev,
      showCreateForm: true,
      showEditForm: false,
      selectedOrg: null,
    }));
  };

  const handleEditClick = (orgId: string): void => {
    const org = state.organizations.find((o) => o.id === orgId);
    if (org) {
      setState((prev) => ({
        ...prev,
        showEditForm: true,
        showCreateForm: false,
        selectedOrg: org,
      }));
    }
  };

  const handleCancelForm = (): void => {
    setState((prev) => ({
      ...prev,
      showCreateForm: false,
      showEditForm: false,
    }));
  };

  const handleSelectOrg = (org: Organization): void => {
    setState((prev) => ({
      ...prev,
      selectedOrg: org,
      showEditForm: false,
      showCreateForm: false,
    }));
  };

  const {
    organizations,
    selectedOrg,
    showCreateForm,
    showEditForm,
    isLoading,
    error,
  } = state;

  if (isLoading) {
    return (
      <div className="loading-container">
        <FaSpinner className="spinner" />
        <p>Loading organizations...</p>
      </div>
    );
  }

  return (
    <div className="organizations-container">
      {error && <div className="error-message">{error}</div>}

      <div className="organizations-header">
        <h1>Organizations</h1>
        <button className="create-button" onClick={handleCreateClick}>
          <FaPlus /> New Organization
        </button>
      </div>

      <div className="organizations-content">
        {showCreateForm ? (
          <OrganizationForm
            onSubmit={handleCreateOrg}
            onCancel={handleCancelForm}
            isLoading={false}
          />
        ) : showEditForm && selectedOrg ? (
          <OrganizationForm
            initialData={selectedOrg}
            onSubmit={handleUpdateOrg}
            onCancel={handleCancelForm}
            isLoading={false}
          />
        ) : (
          <OrganizationList
            organizations={organizations}
            onSelect={handleSelectOrg}
            onEdit={handleEditClick}
            onDelete={handleDeleteOrg}
            isLoading={false}
          />
        )}
      </div>
    </div>
  );
};

export default Organizations;
