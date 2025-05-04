import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FaEdit,
  FaTrash,
  FaLinkedin,
  FaGlobe,
  FaEnvelope,
} from 'react-icons/fa';
import '../styles/OrganizationDetail.css';
import { Organization, Contact, OrganizationDetailProps } from '../types';

const OrganizationDetail: React.FC<OrganizationDetailProps> = ({
  organization,
  contacts = [],
  onEdit,
  onDelete,
  onEnrichFromLinkedIn,
  isLoading = false,
  isEnriching = false,
}) => {
  const [activeTab, setActiveTab] = useState<'details' | 'contacts'>('details');

  if (isLoading) {
    return (
      <div className="organization-detail loading">
        <div className="loading-spinner" data-testid="loading-spinner" />
        <p>Loading organization details...</p>
      </div>
    );
  }

  if (!organization) {
    return (
      <div className="organization-detail empty">
        <p>Select an organization to view details</p>
      </div>
    );
  }

  const handleEnrichClick = (): void => {
    if (organization.linkedinUrl && onEnrichFromLinkedIn) {
      onEnrichFromLinkedIn(organization.id);
    }
  };

  const renderDetailsTab = () => (
    <div className="details-tab">
      <div className="detail-section">
        <h3>Basic Information</h3>
        <div className="detail-grid">
          <div className="detail-item">
            <span className="label">Industry</span>
            <span>{organization.industry || 'Not specified'}</span>
          </div>
          <div className="detail-item">
            <span className="label">Size</span>
            <span>{organization.size || 'Not specified'}</span>
          </div>
          <div className="detail-item">
            <span className="label">Location</span>
            <span>{organization.location || 'Not specified'}</span>
          </div>
        </div>
      </div>

      {organization.description && (
        <div className="detail-section">
          <h3>Description</h3>
          <p className="description">{organization.description}</p>
        </div>
      )}

      <div className="detail-section">
        <h3>Online Presence</h3>
        <div className="detail-grid">
          {organization.website && (
            <div className="detail-item">
              <span className="label">Website</span>
              <a
                href={organization.website}
                target="_blank"
                rel="noopener noreferrer"
              >
                {organization.website}
              </a>
            </div>
          )}
          {organization.linkedinUrl && (
            <div className="detail-item">
              <span className="label">LinkedIn</span>
              <a
                href={organization.linkedinUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Company Page
              </a>
            </div>
          )}
        </div>
      </div>

      {organization.tags && organization.tags.length > 0 && (
        <div className="detail-section">
          <h3>Tags</h3>
          <div className="tags-list">
            {organization.tags.map((tag: string) => (
              <span key={tag} className="tag">
                {tag}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  const renderContactsTab = () => (
    <div className="contacts-tab">
      <h3>Associated Contacts</h3>
      {contacts.length === 0 ? (
        <p className="no-contacts">
          No contacts associated with this organization
        </p>
      ) : (
        <div className="contacts-list">
          {contacts.map((contact: Contact) => (
            <div key={contact.id} className="contact-card">
              <div className="contact-info">
                <h4>{`${contact.first_name || ''} ${
                  contact.last_name || ''
                }`}</h4>
                {contact.job_title && (
                  <p className="title">{contact.job_title}</p>
                )}
              </div>
              <div className="contact-details">
                {contact.email && (
                  <a
                    href={`mailto:${contact.email}`}
                    className="contact-link email"
                  >
                    {contact.email}
                  </a>
                )}
                {contact.phone && (
                  <a
                    href={`tel:${contact.phone}`}
                    className="contact-link phone"
                  >
                    {contact.phone}
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="organization-detail">
      <div className="detail-header">
        <h2>{organization.name}</h2>
        <div className="header-actions">
          <button
            className="enrich-button"
            onClick={handleEnrichClick}
            disabled={
              isEnriching || !organization.linkedinUrl || !onEnrichFromLinkedIn
            }
          >
            {isEnriching ? 'Enriching...' : 'Enrich from LinkedIn'}
          </button>
          {onEdit && (
            <button
              className="edit-button"
              onClick={() => onEdit(organization.id)}
            >
              Edit
            </button>
          )}
          {onDelete && (
            <button
              className="delete-button"
              onClick={() => {
                if (
                  window.confirm(
                    'Are you sure you want to delete this organization?'
                  )
                ) {
                  onDelete(organization.id);
                }
              }}
            >
              Delete
            </button>
          )}
        </div>
      </div>

      <div className="detail-tabs">
        <button
          className={`tab-button ${activeTab === 'details' ? 'active' : ''}`}
          onClick={() => setActiveTab('details')}
        >
          Details
        </button>
        <button
          className={`tab-button ${activeTab === 'contacts' ? 'active' : ''}`}
          onClick={() => setActiveTab('contacts')}
        >
          Contacts ({contacts.length})
        </button>
      </div>

      <div className="tab-content">
        {activeTab === 'details' ? renderDetailsTab() : renderContactsTab()}
      </div>
    </div>
  );
};

export default OrganizationDetail;
