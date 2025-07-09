import React, { useState, useEffect } from 'react';
import { SidePanel } from './SidePanel';
import { Contact } from '../../types/Contacts';
import {
  Mail,
  Phone,
  Building,
  User,
  MapPin,
  Search,
  ExternalLink,
  Loader,
  AlertCircle,
  CheckCircle,
  Globe
} from 'lucide-react';
import './ContactDetailsSidebar.css';

interface LinkedInProfileData {
  name?: string;
  headline?: string;
  company?: string;
  location?: string;
  profileUrl?: string;
  imageUrl?: string;
  summary?: string;
  experience?: Array<{
    title: string;
    company: string;
    duration?: string;
  }>;
  education?: Array<{
    school: string;
    degree?: string;
    field?: string;
  }>;
}

interface WikipediaData {
  name?: string;
  summary?: string;
  occupation?: string;
  birthDate?: string;
  nationality?: string;
  knownFor?: string[];
  url?: string;
}

interface PublicProfileData {
  linkedin?: LinkedInProfileData;
  wikipedia?: WikipediaData;
  confidence: number;
  sources: string[];
}

interface AIContactDetailsSidebarProps {
  open: boolean;
  onClose: () => void;
  contact: Contact | null;
}

export const AIContactDetailsSidebar: React.FC<AIContactDetailsSidebarProps> = ({
  open,
  onClose,
  contact
}) => {
  const [profileData, setProfileData] = useState<PublicProfileData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const contactFullName = contact ? `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || 'Unnamed Contact' : '';

  useEffect(() => {
    if (contact && open) {
      enhanceContact();
    }
  }, [contact, open]);

  const enhanceContact = async () => {
    if (!contact) return;

    setLoading(true);
    setError(null);

    try {
      const result = await window.electronAPI.publicLinkedIn.enhanceContact(contact);
      
      if (result.success) {
        setProfileData(result.data);
      } else {
        setError(result.message || 'Failed to enhance contact');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to enhance contact');
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = () => {
    enhanceContact();
  };

  if (!contact) return null;

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={`${contactFullName} - AI Enhanced`}
      className="ai-contact-details-sidebar"
      defaultWidth={500}
      persistKey="aiContactDetailsSidebarWidth"
    >
      <div className="ai-contact-content">
        {/* Basic Contact Information */}
        <div className="contact-info-section">
          <h3 className="section-title">Contact Information</h3>
          
          <div className="contact-info-grid">
            {contact.email && (
              <div className="contact-info-field">
                <div className="field-icon">
                  <Mail size={16} />
                </div>
                <div className="field-content">
                  <div className="field-label">Email</div>
                  <div className="field-value">{contact.email}</div>
                </div>
              </div>
            )}

            {contact.phone && (
              <div className="contact-info-field">
                <div className="field-icon">
                  <Phone size={16} />
                </div>
                <div className="field-content">
                  <div className="field-label">Phone</div>
                  <div className="field-value">{contact.phone}</div>
                </div>
              </div>
            )}

            {contact.company && (
              <div className="contact-info-field">
                <div className="field-icon">
                  <Building size={16} />
                </div>
                <div className="field-content">
                  <div className="field-label">Company</div>
                  <div className="field-value">{contact.company}</div>
                </div>
              </div>
            )}

            {contact.job_title && (
              <div className="contact-info-field">
                <div className="field-icon">
                  <User size={16} />
                </div>
                <div className="field-content">
                  <div className="field-label">Job Title</div>
                  <div className="field-value">{contact.job_title}</div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* AI Enhancement Section */}
        <div className="ai-enhancement-section">
          <div className="section-header">
            <h3 className="section-title">Public Profile Data</h3>
            <button 
              onClick={handleRetry}
              disabled={loading}
              className="retry-button"
              title="Refresh public profile data"
            >
              <Search size={16} />
            </button>
          </div>

          {loading && (
            <div className="loading-state">
              <Loader className="loading-icon" size={20} />
              <span>Searching public profiles...</span>
            </div>
          )}

          {error && (
            <div className="error-state">
              <AlertCircle size={20} />
              <span>{error}</span>
              <button onClick={handleRetry} className="retry-link">
                Try again
              </button>
            </div>
          )}

          {profileData && !loading && (
            <div className="profile-data">
              {/* Confidence Score */}
              <div className="confidence-indicator">
                <CheckCircle size={16} className="success-icon" />
                <span>
                  {Math.round(profileData.confidence * 100)}% confidence
                  {profileData.sources.length > 0 && (
                    <span className="sources">
                      ({profileData.sources.join(', ')})
                    </span>
                  )}
                </span>
              </div>

              {/* LinkedIn Profile Data */}
              {profileData.linkedin && (
                <div className="profile-source">
                  <h4 className="source-title">
                    <Building size={16} />
                    LinkedIn Profile
                  </h4>
                  
                  <div className="profile-fields">
                    {profileData.linkedin.headline && (
                      <div className="profile-field">
                        <span className="field-label">Headline:</span>
                        <span className="field-value">{profileData.linkedin.headline}</span>
                      </div>
                    )}

                    {profileData.linkedin.company && (
                      <div className="profile-field">
                        <span className="field-label">Company:</span>
                        <span className="field-value">{profileData.linkedin.company}</span>
                      </div>
                    )}

                    {profileData.linkedin.location && (
                      <div className="profile-field">
                        <span className="field-label">Location:</span>
                        <span className="field-value">{profileData.linkedin.location}</span>
                      </div>
                    )}

                    {profileData.linkedin.summary && (
                      <div className="profile-field">
                        <span className="field-label">Summary:</span>
                        <span className="field-value">{profileData.linkedin.summary}</span>
                      </div>
                    )}

                    {profileData.linkedin.profileUrl && (
                      <div className="profile-field">
                        <a 
                          href={profileData.linkedin.profileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="profile-link"
                        >
                          <ExternalLink size={14} />
                          View LinkedIn Profile
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Wikipedia Data */}
              {profileData.wikipedia && (
                <div className="profile-source">
                  <h4 className="source-title">
                    <Globe size={16} />
                    Wikipedia
                  </h4>
                  
                  <div className="profile-fields">
                    {profileData.wikipedia.occupation && (
                      <div className="profile-field">
                        <span className="field-label">Occupation:</span>
                        <span className="field-value">{profileData.wikipedia.occupation}</span>
                      </div>
                    )}

                    {profileData.wikipedia.nationality && (
                      <div className="profile-field">
                        <span className="field-label">Nationality:</span>
                        <span className="field-value">{profileData.wikipedia.nationality}</span>
                      </div>
                    )}

                    {profileData.wikipedia.knownFor && profileData.wikipedia.knownFor.length > 0 && (
                      <div className="profile-field">
                        <span className="field-label">Known for:</span>
                        <span className="field-value">{profileData.wikipedia.knownFor.join(', ')}</span>
                      </div>
                    )}

                    {profileData.wikipedia.summary && (
                      <div className="profile-field">
                        <span className="field-label">Summary:</span>
                        <span className="field-value">{profileData.wikipedia.summary}</span>
                      </div>
                    )}

                    {profileData.wikipedia.url && (
                      <div className="profile-field">
                        <a 
                          href={profileData.wikipedia.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="profile-link"
                        >
                          <ExternalLink size={14} />
                          View Wikipedia Page
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* No Data Found */}
              {!profileData.linkedin && !profileData.wikipedia && (
                <div className="no-data">
                  <AlertCircle size={20} />
                  <span>No public profile data found</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </SidePanel>
  );
};