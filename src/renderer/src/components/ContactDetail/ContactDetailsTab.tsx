/**
 * Contact Details Tab Component
 * Displays contact information and handles editing
 */

import React from 'react';
import {
  Edit,
  Trash,
  Sparkles,
  Mail,
  Phone,
  Building,
  UserCircle,
  MapPin,
  Tag,
  Video,
  Calendar,
} from 'lucide-react';
import { Button } from '../../ui';
import type { Contact } from '../../types/contacts';

interface ContactDetailsTabProps {
  contact: Contact;
  onEdit: () => void;
  onDelete: () => void;
  onEnhance: () => void;
  loadingEnhancement: boolean;
}

/* eslint-disable max-lines-per-function, complexity -- UI component with many conditional sections naturally has high complexity */
/* eslint-disable max-lines-per-function, complexity */
export const ContactDetailsTab: React.FC<ContactDetailsTabProps> = ({
  contact,
  onEdit,
  onDelete,
  onEnhance,
  loadingEnhancement,
}) => {
  // Get emails, phones, and video platforms from contact data
  const emailEntries = Array.isArray((contact as any).emails) ? (contact as any).emails : [];
  const phoneEntries = Array.isArray((contact as any).phones) ? (contact as any).phones : [];
  const videoPlatforms = Array.isArray((contact as any).meeting_ids) ? (contact as any).meeting_ids : [];

  return (
    <div>
      {/* Actions: minimal, monochrome */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Button onClick={onEdit} variant="ghost" size="sm"
className="h-8 px-2">
          <Edit className="h-4 w-4 mr-2" /> Edit
        </Button>
        <Button
          onClick={onDelete}
          variant="ghost"
          size="sm"
          className="h-8 px-2 text-destructive hover:bg-destructive/10"
        >
          <Trash className="h-4 w-4 mr-2" /> Delete
        </Button>
        <Button
          onClick={onEnhance}
          disabled={loadingEnhancement}
          variant="ghost"
          size="sm"
          className="h-8 px-2"
        >
          <Sparkles className="h-4 w-4 mr-2" />
          {loadingEnhancement ? 'Enhancing…' : 'Enhance'}
        </Button>
      </div>

      {/* Basic Information */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <div>
          <h3 className="text-[13px] font-medium text-foreground mb-3">
            Basic
          </h3>

          {contact.first_name && (
            <div className="mb-2">
              <div className="flex items-center text-foreground mb-1">
                <UserCircle className="h-4 w-4 mr-2" />
                <span className="font-medium">First Name</span>
              </div>
              <div className="ml-6 text-foreground">
                {contact.first_name}
              </div>
            </div>
          )}

          {contact.last_name && (
            <div className="mb-2">
              <div className="flex items-center text-foreground mb-1">
                <UserCircle className="h-4 w-4 mr-2" />
                <span className="font-medium">Last Name</span>
              </div>
              <div className="ml-6 text-foreground">
                {contact.last_name}
              </div>
            </div>
          )}

          {contact.company && (
            <div className="mb-2">
              <div className="flex items-center text-foreground mb-1">
                <Building className="h-4 w-4 mr-2" />
                <span className="font-medium">Company</span>
              </div>
              <div className="ml-6 text-foreground">
                {contact.company}
              </div>
            </div>
          )}

          {contact.title && (
            <div className="mb-2">
              <div className="flex items-center text-foreground mb-1">
                <Tag className="h-4 w-4 mr-2" />
                <span className="font-medium">Title</span>
              </div>
              <div className="ml-6 text-foreground">
                {contact.title}
              </div>
            </div>
          )}
        </div>

        <div>
          <h3 className="text-[13px] font-medium text-foreground mb-3">
            Contact Methods
          </h3>

          {/* Emails */}
          <div className="mb-2">
            <div className="flex items-center text-foreground mb-2">
              <Mail className="h-4 w-4" />
              <span className="ml-2 font-medium">Emails</span>
            </div>
            <div className="ml-6">
              {emailEntries.length > 0 ? (
                emailEntries.map((email: any, index: number) => (
                  <div key={email.id || index} className="mb-1">
                    <a
                      className="text-primary hover:text-primary/80"
                      href={`mailto:${email.email}`}
                    >
                      {email.email}
                    </a>
                    {email.type && (
                      <span className="text-xs text-muted-foreground ml-2">
                        ({email.type})
                      </span>
                    )}
                    {email.is_primary && (
                      <span className="text-xs text-muted-foreground ml-2">
                        Primary
                      </span>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-muted-foreground italic">
                  No email
                </p>
              )}
            </div>
          </div>

          {/* Phones */}
          <div className="mb-2">
            <div className="flex items-center text-foreground mb-2">
              <Phone className="h-4 w-4" />
              <span className="ml-2 font-medium">Phones</span>
            </div>
            <div className="ml-6">
              {phoneEntries.length > 0 ? (
                phoneEntries.map((phone: any, index: number) => (
                  <div key={phone.id || index} className="mb-1">
                    <a
                      className="text-foreground hover:text-primary"
                      href={`tel:${phone.phone}`}
                    >
                      {phone.phone}
                    </a>
                    {phone.type && (
                      <span className="text-xs text-muted-foreground ml-2">
                        ({phone.type})
                      </span>
                    )}
                    {phone.is_primary && (
                      <span className="text-xs text-muted-foreground ml-2">
                        Primary
                      </span>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-muted-foreground italic">
                  No phone
                </p>
              )}
            </div>
          </div>

          {/* Video Platforms */}
          {videoPlatforms.length > 0 && (
            <div className="mb-2">
              <div className="flex items-center text-foreground mb-2">
                <Video className="h-4 w-4" />
                <span className="ml-2 font-medium">Video Platforms</span>
              </div>
              <div className="ml-6">
                {videoPlatforms.map((platform: any, index: number) => (
                  <div key={platform.id || index} className="mb-1">
                    <div className="flex items-center gap-2">
                      <BadgePlatform platform={platform.platform} />
                      {platform.personal_link && (
                        <a
                          className="text-primary hover:text-primary/80 text-sm"
                          href={platform.personal_link}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {platform.display_name || platform.account_id || 'Join meeting'}
                        </a>
                      )}
                      {!platform.personal_link && platform.account_id && (
                        <span className="text-foreground text-sm">{platform.account_id}</span>
                      )}
                      {platform.is_primary && (
                        <span className="text-xs text-muted-foreground">
                          Primary
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {emailEntries.length === 0 && phoneEntries.length === 0 && videoPlatforms.length === 0 && (
            <p className="text-muted-foreground italic">
              No contact methods added yet.
            </p>
          )}
        </div>
      </div>

      {/* Additional Information */}
      {(contact.location || contact.bio || contact.last_contacted) && (
        <div>
          <h3 className="text-[13px] font-medium text-foreground mb-3">
            Additional
          </h3>

          {contact.location && (
            <div className="mb-2">
              <div className="flex items-center text-foreground mb-1">
                <MapPin className="h-4 w-4 mr-2" />
                <span className="font-medium">Location</span>
              </div>
              <div className="ml-6 text-foreground">
                {contact.location}
              </div>
            </div>
          )}

          {contact.bio && (
            <div className="mb-2">
              <div className="flex items-center text-foreground mb-1">
                <UserCircle className="h-4 w-4 mr-2" />
                <span className="font-medium">Bio</span>
              </div>
              <div className="ml-6 text-foreground">
                {contact.bio}
              </div>
            </div>
          )}

          {contact.last_contacted && (
            <div className="mb-2">
              <div className="flex items-center text-foreground mb-1">
                <Calendar className="h-4 w-4 mr-2" />
                <span className="font-medium">Last Contacted</span>
              </div>
              <div className="ml-6 text-foreground">
                {new Date(contact.last_contacted).toLocaleDateString()}
              </div>
            </div>
          )}
        </div>
      )}

    </div>
  );
};

export default ContactDetailsTab;

// Small inline badge for meeting platform
const BadgePlatform = ({ platform }: { platform?: string }) => {
  const label = (platform || 'other').toString().replace(/_/g, ' ');
  return (
    <span className="text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground capitalize">
      {label}
    </span>
  );
}
