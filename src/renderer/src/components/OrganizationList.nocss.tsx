import React, { FC, useState, useEffect } from 'react';
import '../styles/OrganizationList.css';
// Removed CSS import

interface OrganizationListNocssProps {
  organizations: any[];
  onSelect: (organization: any) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  isLoading?: boolean;
}

const OrganizationListNocss: React.FC<OrganizationListNocssProps> = ({
  organizations = [],
  onSelect,
  onEdit,
  onDelete,
  isLoading = false,
}) => {
  if (isLoading) {
    return (
      <div className="organization-list loading">
        <div className="loading-spinner" data-testid="loading-spinner" />
        <p>Loading organizations...</p>
      </div>
    );
  }

  return (
    <div className="organization-list">
      <div>Simple Organization List</div>
    </div>
  );
};

export default OrganizationListNocss;
