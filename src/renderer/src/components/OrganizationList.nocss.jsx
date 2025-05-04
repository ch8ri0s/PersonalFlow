import React, { useState, useEffect } from 'react';
// Removed CSS import

const OrganizationListNoCss = ({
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

export default OrganizationListNoCss;
