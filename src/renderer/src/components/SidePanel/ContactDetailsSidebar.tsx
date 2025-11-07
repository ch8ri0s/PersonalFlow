import React, { useEffect } from 'react';
import { SidePanel } from './SidePanel';
import { Contact } from '../../types/contacts';
import {
  Mail,
  MessageSquare,
  Phone,
  Building,
  User,
  MapPin
} from 'lucide-react';

interface ContactDetailsSidebarProps {
  open: boolean;
  onClose: () => void;
  contact: Contact | null;
}

export const ContactDetailsSidebar: React.FC<ContactDetailsSidebarProps> = ({
  open,
  onClose,
  contact
}) => {
  if (!contact) return null;

  const contactFullName = contact.displayName && contact.displayName !== 'Unnamed Contact'
    ? contact.displayName
    : `${contact.firstName || ''} ${contact.lastName || ''}`.trim() || 'Unnamed Contact';
  const address = contact.address ? contact.address.split(',') : [];
  
  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={contactFullName}
      className="contact-details-sidebar"
      defaultWidth={450}
      persistKey="contactDetailsSidebarWidth"
    >
      <div className="contact-info-section">
        <h2 className="contact-info-heading">Contact information</h2>
        
        <div className="contact-info-grid">
          {/* Email Field */}
          <div className="contact-info-field">
            <div className="field-icon">
              <Mail size={20} />
            </div>
            <div className="field-content">
              <div className="field-label">Email</div>
              <div className="field-value email-value">
                {contact.email || 'No email'}
              </div>
            </div>
          </div>
          
          {/* Chat Field */}
          <div className="contact-info-field">
            <div className="field-icon">
              <MessageSquare size={20} />
            </div>
            <div className="field-content">
              <div className="field-label">Chat</div>
              <div className="field-value email-value">
                {contact.email || 'No chat handle'}
              </div>
            </div>
          </div>
          
          {/* Work Phone Field */}
          <div className="contact-info-field">
            <div className="field-icon">
              <Phone size={20} />
            </div>
            <div className="field-content">
              <div className="field-label">Work phone</div>
              <div className="field-value phone-value">
                {contact.phone || 'No phone'}
              </div>
            </div>
          </div>
          
          {/* Company Field */}
          <div className="contact-info-field">
            <div className="field-icon">
              <Building size={20} />
            </div>
            <div className="field-content">
              <div className="field-label">Company</div>
              <div className="field-value">
                {contact.company || 'No company'}
              </div>
            </div>
          </div>
          
          {/* Job Title Field */}
          <div className="contact-info-field">
            <div className="field-icon">
              <User size={20} />
            </div>
            <div className="field-content">
              <div className="field-label">Job title</div>
              <div className="field-value">
                {contact.jobTitle || 'No job title'}
              </div>
            </div>
          </div>
          
          {/* Business Address Field */}
          {(contact.address || address.length > 0) && (
            <div className="contact-info-field address-field">
              <div className="field-icon">
                <MapPin size={20} />
              </div>
              <div className="field-content">
                <div className="field-label">Business address</div>
                <div className="field-value address-value">
                  {address.length > 0 ? (
                    address.map((line: string, index: number) => (
                      <div key={index} className="address-line">
                        {line.trim()}
                      </div>
                    ))
                  ) : contact.address || 'No address'}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      
      {/* Tags Section */}
      {contact.tags && contact.tags.length > 0 && (
        <div className="contact-info-section">
          <h2 className="contact-info-heading">Tags</h2>
          <div className="tags-container">
            {contact.tags.map((tag, index) => (
              <span key={index} className="contact-tag">{tag}</span>
            ))}
          </div>
        </div>
      )}
      
      {/* Notes Section */}
      {contact.notes && (
        <div className="contact-info-section">
          <h2 className="contact-info-heading">Notes</h2>
          <p className="contact-notes">{contact.notes}</p>
        </div>
      )}
    </SidePanel>
  );
};
