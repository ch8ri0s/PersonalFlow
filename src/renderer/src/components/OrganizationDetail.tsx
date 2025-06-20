import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FaBuilding,
  FaEnvelope,
  FaPhone,
  FaGlobe,
  FaLinkedin,
  FaTwitter,
  FaEdit,
  FaTrashAlt,
  FaPlus,
  FaSync,
} from 'react-icons/fa';
import '../styles/OrganizationDetail.css';
import { Organization, Contact, OrganizationDetailProps } from '../types/index';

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
    if (onEnrichFromLinkedIn) {
      onEnrichFromLinkedIn(organization.id);
    }
  };

  return (
    <div className="organization-detail">
      <div className="detail-header">
        <div className="header-info">
          <FaBuilding className="organization-icon" />
          <h2>{organization.name}</h2>
        </div>
        <div className="header-actions">
          <button
            className="btn btn-secondary enrich-btn"
            onClick={handleEnrichClick}
            disabled={isEnriching}
            title="Enrich with LinkedIn data"
          >
            <FaSync className={isEnriching ? 'animate-spin' : ''} />
            {isEnriching ? 'Enriching...' : 'Enrich'}
          </button>
          <button className="btn btn-icon" onClick={() => onEdit && onEdit(organization.id)} title="Edit organization">
            <FaEdit />
          </button>
          <button className="btn btn-icon btn-danger" onClick={() => onDelete && onDelete(organization.id)} title="Delete organization">
            <FaTrashAlt />
          </button>
        </div>
      </div>

      <div className="detail-tabs">
        <button
          className={`tab-btn ${activeTab === 'details' ? 'active' : ''}`}
          onClick={() => setActiveTab('details')}
        >
          Details
        </button>
        <button
          className={`tab-btn ${activeTab === 'contacts' ? 'active' : ''}`}
          onClick={() => setActiveTab('contacts')}
        >
          Contacts ({contacts.length})
        </button>
      </div>

      <div className="detail-content">
        {activeTab === 'details' && (
          <div className="details-tab">
            <div className="detail-item">
              <strong><FaEnvelope /> Email</strong>
              <p>{organization.email || 'N/A'}</p>
            </div>
            <div className="detail-item">
              <strong><FaPhone /> Phone</strong>
              <p>{organization.phone || 'N/A'}</p>
            </div>
            <div className="detail-item">
              <strong><FaGlobe /> Website</strong>
              <p>
                {organization.website ? (
                  <a href={organization.website} target="_blank" rel="noopener noreferrer">
                    {organization.website}
                  </a>
                ) : 'N/A'}
              </p>
            </div>
            <div className="detail-item">
              <strong><FaLinkedin /> LinkedIn</strong>
              <p>
                {organization.linkedin_url ? (
                  <a href={organization.linkedin_url} target="_blank" rel="noopener noreferrer">
                    {organization.linkedin_url}
                  </a>
                ) : 'N/A'}
              </p>
            </div>
            <div className="detail-item">
              <strong><FaTwitter /> Twitter</strong>
              <p>
                {organization.twitter_url ? (
                  <a href={organization.twitter_url} target="_blank" rel="noopener noreferrer">
                    {organization.twitter_url}
                  </a>
                ) : 'N/A'}
              </p>
            </div>
            <div className="detail-item full-width">
              <strong>Notes</strong>
              <p>{organization.notes || 'No notes for this organization.'}</p>
            </div>
          </div>
        )}

        {activeTab === 'contacts' && (
          <div className="contacts-tab">
            <div className="contacts-header">
              <h3>Associated Contacts</h3>
              <Link to="/contacts/new" className="btn btn-primary btn-sm">
                <FaPlus /> Add Contact
              </Link>
            </div>
            {contacts.length > 0 ? (
              <ul className="contact-list">
                {contacts.map((contact: Contact) => (
                  <li key={contact.id}>
                    <Link to={`/contacts/${contact.id}`}>
                      {contact.first_name} {contact.last_name}
                    </Link>
                    <span>{contact.email}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No contacts associated with this organization.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default OrganizationDetail;
