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

export const ContactDetailsTab: React.FC<ContactDetailsTabProps> = ({
  contact,
  onEdit,
  onDelete,
  onEnhance,
  loadingEnhancement,
}) => {
  // Use the new unified methods array exclusively
  const methodsRaw: Array<{
    id?: string;
    method_type: 'email' | 'phone' | 'meeting' | 'address' | 'social';
    subtype?: string | null;
    value: string;
    is_primary?: boolean;
    metadata?: any;
  }> = Array.isArray((contact as any).methods) ? (contact as any).methods : [];

  const formatContactMethods = (
    methods: typeof methodsRaw,
    methodType: 'email' | 'phone' | 'meeting' | 'address' | 'social',
    icon: React.ReactNode
  ) => {
    const relevantMethods = methods.filter((m) => m.method_type === methodType);
    if (relevantMethods.length === 0) return null;

    return (
      <div className="mb-3">
        <div className="flex items-center text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] mb-2">
          {icon}
          <span className="ml-2 font-medium capitalize">{methodType}</span>
        </div>
        <div className="ml-6">
          {relevantMethods.map((m, index) => (
            <div key={m.id || index} className="mb-1">
              <span className="text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                {m.value}
              </span>
              {m.subtype && (
                <span className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)] ml-2">
                  ({m.subtype})
                </span>
              )}
              {m.is_primary && (
                <span className="text-xs text-[var(--color-gray-600)] dark:text-[var(--color-gray-300)] ml-2">
                  Primary
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Derive email and phone entries from methods
  const emailEntries = methodsRaw.filter((m) => m.method_type === 'email');
  const phoneEntries = methodsRaw.filter((m) => m.method_type === 'phone');

  return (
    <div>
      {/* Actions: minimal, monochrome */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <Button onClick={onEdit} variant="ghost" size="sm" className="h-8 px-2">
          <Edit className="h-4 w-4 mr-2" /> Edit
        </Button>
        <Button
          onClick={onDelete}
          variant="ghost"
          size="sm"
          className="h-8 px-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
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
          <h3 className="text-[13px] font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] mb-3">
            Basic
          </h3>

          {contact.first_name && (
            <div className="mb-2">
              <div className="flex items-center text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] mb-1">
                <UserCircle className="h-4 w-4 mr-2" />
                <span className="font-medium">First Name</span>
              </div>
              <div className="ml-6 text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                {contact.first_name}
              </div>
            </div>
          )}

          {contact.last_name && (
            <div className="mb-2">
              <div className="flex items-center text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] mb-1">
                <UserCircle className="h-4 w-4 mr-2" />
                <span className="font-medium">Last Name</span>
              </div>
              <div className="ml-6 text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                {contact.last_name}
              </div>
            </div>
          )}

          {contact.company && (
            <div className="mb-2">
              <div className="flex items-center text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] mb-1">
                <Building className="h-4 w-4 mr-2" />
                <span className="font-medium">Company</span>
              </div>
              <div className="ml-6 text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                {contact.company}
              </div>
            </div>
          )}

          {contact.title && (
            <div className="mb-2">
              <div className="flex items-center text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] mb-1">
                <Tag className="h-4 w-4 mr-2" />
                <span className="font-medium">Title</span>
              </div>
              <div className="ml-6 text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                {contact.title}
              </div>
            </div>
          )}
        </div>

        <div>
          <h3 className="text-[13px] font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] mb-3">
            Contact Methods
          </h3>

          {/* Emails from methods */}
          <div className="mb-2">
            <div className="flex items-center text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] mb-2">
              <Mail className="h-4 w-4" />
              <span className="ml-2 font-medium">Emails</span>
            </div>
            <div className="ml-6">
              {emailEntries.length > 0 ? (
                emailEntries.map((m, index) => (
                  <div key={m.id || index} className="mb-1">
                    <a
                      className="text-[var(--color-brand-600)] dark:text-[var(--color-brand-400)] hover:text-[var(--color-brand-700)] dark:hover:text-[var(--color-brand-300)]"
                      href={`mailto:${m.value}`}
                    >
                      {m.value}
                    </a>
                    {m.is_primary && (
                      <span className="text-xs text-[var(--color-gray-600)] dark:text-[var(--color-gray-300)] ml-2">
                        Primary
                      </span>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)] italic">
                  No email
                </p>
              )}
            </div>
          </div>

          {/* Phones from methods */}
          <div className="mb-2">
            <div className="flex items-center text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] mb-2">
              <Phone className="h-4 w-4" />
              <span className="ml-2 font-medium">Phones</span>
            </div>
            <div className="ml-6">
              {phoneEntries.length > 0 ? (
                phoneEntries.map((m, index) => (
                  <div key={m.id || index} className="mb-1">
                    <a
                      className="text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] hover:text-[var(--color-brand-600)] dark:hover:text-[var(--color-brand-400)]"
                      href={`tel:${m.value}`}
                    >
                      {m.value}
                    </a>
                    {m.subtype && (
                      <span className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)] ml-2">
                        ({m.subtype})
                      </span>
                    )}
                    {m.is_primary && (
                      <span className="text-xs text-[var(--color-gray-600)] dark:text-[var(--color-gray-300)] ml-2">
                        Primary
                      </span>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)] italic">
                  No phone
                </p>
              )}
            </div>
          </div>

          {/* Optional: other method groups */}
          {formatContactMethods(
            methodsRaw,
            'address',
            <MapPin className="h-4 w-4" />
          )}
          {formatContactMethods(
            methodsRaw,
            'social',
            <Video className="h-4 w-4" />
          )}

          {methodsRaw.length === 0 && (
            <p className="text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)] italic">
              No contact methods added yet.
            </p>
          )}
        </div>
      </div>

      {/* Additional Information */}
      {(contact.location || contact.bio || contact.last_contacted) && (
        <div>
          <h3 className="text-[13px] font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] mb-3">
            Additional
          </h3>

          {contact.location && (
            <div className="mb-2">
              <div className="flex items-center text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] mb-1">
                <MapPin className="h-4 w-4 mr-2" />
                <span className="font-medium">Location</span>
              </div>
              <div className="ml-6 text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                {contact.location}
              </div>
            </div>
          )}

          {contact.bio && (
            <div className="mb-2">
              <div className="flex items-center text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] mb-1">
                <UserCircle className="h-4 w-4 mr-2" />
                <span className="font-medium">Bio</span>
              </div>
              <div className="ml-6 text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                {contact.bio}
              </div>
            </div>
          )}

          {contact.last_contacted && (
            <div className="mb-2">
              <div className="flex items-center text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] mb-1">
                <Calendar className="h-4 w-4 mr-2" />
                <span className="font-medium">Last Contacted</span>
              </div>
              <div className="ml-6 text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                {new Date(contact.last_contacted).toLocaleDateString()}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Meetings Section */}
      {Array.isArray((contact as any).meeting_ids) &&
        (contact as any).meeting_ids.length > 0 && (
          <div className="mt-6">
            <h3 className="text-[13px] font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] mb-3">
              Meetings
            </h3>
            <div className="ml-1">
              {(contact as any).meeting_ids.map((m: any, idx: number) => (
                <div key={m.id || idx} className="mb-2 flex items-center gap-2">
                  <BadgePlatform platform={m.platform} />
                  <span className="text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                    {m.meeting_id}
                  </span>
                  {m.is_primary && (
                    <span className="text-xs text-[var(--color-gray-600)] dark:text-[var(--color-gray-300)] ml-2">
                      Primary
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
    </div>
  );
};

export default ContactDetailsTab;

// Small inline badge for meeting platform
function BadgePlatform({ platform }: { platform?: string }) {
  const label = (platform || 'other').toString().replace(/_/g, ' ');
  return (
    <span className="text-xs px-2 py-0.5 rounded bg-[var(--surface-muted)] dark:bg-[var(--color-gray-700)] text-[var(--color-gray-700)] dark:text-[var(--color-gray-200)] capitalize">
      {label}
    </span>
  );
}
