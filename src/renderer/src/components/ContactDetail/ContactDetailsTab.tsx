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
import { Button } from '../ui/button';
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
  const formatContactMethods = (
    methods: any[],
    type: string,
    icon: React.ReactNode
  ) => {
    if (!methods || methods.length === 0) return null;

    const relevantMethods = methods.filter((method) => method.type === type);
    if (relevantMethods.length === 0) return null;

    return (
      <div className="mb-4">
        <div className="flex items-center text-gray-700 dark:text-gray-300 mb-2">
          {icon}
          <span className="ml-2 font-medium capitalize">{type}</span>
        </div>
        <div className="ml-6">
          {relevantMethods.map((method, index) => (
            <div key={method.id || index} className="mb-1">
              <span className="text-gray-900 dark:text-white">
                {method.value}
              </span>
              {method.subtype && (
                <span className="text-xs text-gray-500 dark:text-gray-400 ml-2">
                  ({method.subtype})
                </span>
              )}
              {method.is_primary && (
                <span className="text-xs text-blue-600 dark:text-blue-400 ml-2">
                  Primary
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const getContactMethods = () => {
    if (!contact.methods || !Array.isArray(contact.methods)) {
      return [];
    }
    return contact.methods;
  };

  const methods = getContactMethods();
  const emailMethods = methods.filter((m: any) => m.type === 'email');
  const phoneMethods = methods.filter((m: any) => m.type === 'phone');

  return (
    <div className="contact-details-tab">
      {/* Action Buttons */}
      <div className="flex space-x-2 mb-6">
        <Button
          onClick={onEdit}
          className="bg-blue-600 hover:bg-blue-700 text-white"
        >
          <Edit className="h-4 w-4 mr-2" />
          Edit Contact
        </Button>
        <Button
          onClick={onDelete}
          variant="outline"
          className="border-red-500 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
        >
          <Trash className="h-4 w-4 mr-2" />
          Delete
        </Button>
        <Button
          onClick={onEnhance}
          disabled={loadingEnhancement}
          variant="outline"
          className="border-purple-500 text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-900/20"
        >
          <Sparkles className="h-4 w-4 mr-2" />
          {loadingEnhancement ? 'Enhancing...' : 'Enhance'}
        </Button>
      </div>

      {/* Basic Information */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        <div>
          <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-4">
            Basic Information
          </h3>

          {contact.first_name && (
            <div className="mb-3">
              <div className="flex items-center text-gray-700 dark:text-gray-300 mb-1">
                <UserCircle className="h-4 w-4 mr-2" />
                <span className="font-medium">First Name</span>
              </div>
              <div className="ml-6 text-gray-900 dark:text-white">
                {contact.first_name}
              </div>
            </div>
          )}

          {contact.last_name && (
            <div className="mb-3">
              <div className="flex items-center text-gray-700 dark:text-gray-300 mb-1">
                <UserCircle className="h-4 w-4 mr-2" />
                <span className="font-medium">Last Name</span>
              </div>
              <div className="ml-6 text-gray-900 dark:text-white">
                {contact.last_name}
              </div>
            </div>
          )}

          {contact.company && (
            <div className="mb-3">
              <div className="flex items-center text-gray-700 dark:text-gray-300 mb-1">
                <Building className="h-4 w-4 mr-2" />
                <span className="font-medium">Company</span>
              </div>
              <div className="ml-6 text-gray-900 dark:text-white">
                {contact.company}
              </div>
            </div>
          )}

          {contact.title && (
            <div className="mb-3">
              <div className="flex items-center text-gray-700 dark:text-gray-300 mb-1">
                <Tag className="h-4 w-4 mr-2" />
                <span className="font-medium">Title</span>
              </div>
              <div className="ml-6 text-gray-900 dark:text-white">
                {contact.title}
              </div>
            </div>
          )}
        </div>

        <div>
          <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-4">
            Contact Methods
          </h3>

          {/* Emails */}
          <div className="mb-2">
            <div className="flex items-center text-gray-700 dark:text-gray-300 mb-2">
              <Mail className="h-4 w-4" />
              <span className="ml-2 font-medium">Emails</span>
            </div>
            <div className="ml-6">
              {emailMethods.length > 0 ? (
                emailMethods.map((method: any, index: number) => (
                  <div key={method.id || index} className="mb-1">
                    <a href={`mailto:${method.value}`}>{method.value}</a>
                    {method.is_primary && (
                      <span className="text-xs text-blue-600 dark:text-blue-400 ml-2">
                        Primary
                      </span>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-gray-500 dark:text-gray-400 italic">
                  No email
                </p>
              )}
            </div>
          </div>

          {/* Phones */}
          <div className="mb-2">
            <div className="flex items-center text-gray-700 dark:text-gray-300 mb-2">
              <Phone className="h-4 w-4" />
              <span className="ml-2 font-medium">Phones</span>
            </div>
            <div className="ml-6">
              {phoneMethods.length > 0 ? (
                phoneMethods.map((method: any, index: number) => (
                  <div key={method.id || index} className="mb-1">
                    <a href={`tel:${method.value}`}>{method.value}</a>
                    {method.subtype && (
                      <span className="text-xs text-gray-500 dark:text-gray-400 ml-2">
                        ({method.subtype})
                      </span>
                    )}
                    {method.is_primary && (
                      <span className="text-xs text-blue-600 dark:text-blue-400 ml-2">
                        Primary
                      </span>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-gray-500 dark:text-gray-400 italic">
                  No phone
                </p>
              )}
            </div>
          </div>

          {formatContactMethods(
            methods,
            'address',
            <MapPin className="h-4 w-4" />
          )}
          {formatContactMethods(
            methods,
            'social',
            <Video className="h-4 w-4" />
          )}

          {methods.length === 0 && (
            <p className="text-gray-500 dark:text-gray-400 italic">
              No contact methods added yet.
            </p>
          )}
        </div>
      </div>

      {/* Additional Information */}
      {(contact.location || contact.bio || contact.last_contacted) && (
        <div>
          <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-4">
            Additional Information
          </h3>

          {contact.location && (
            <div className="mb-3">
              <div className="flex items-center text-gray-700 dark:text-gray-300 mb-1">
                <MapPin className="h-4 w-4 mr-2" />
                <span className="font-medium">Location</span>
              </div>
              <div className="ml-6 text-gray-900 dark:text-white">
                {contact.location}
              </div>
            </div>
          )}

          {contact.bio && (
            <div className="mb-3">
              <div className="flex items-center text-gray-700 dark:text-gray-300 mb-1">
                <UserCircle className="h-4 w-4 mr-2" />
                <span className="font-medium">Bio</span>
              </div>
              <div className="ml-6 text-gray-900 dark:text-white">
                {contact.bio}
              </div>
            </div>
          )}

          {contact.last_contacted && (
            <div className="mb-3">
              <div className="flex items-center text-gray-700 dark:text-gray-300 mb-1">
                <Calendar className="h-4 w-4 mr-2" />
                <span className="font-medium">Last Contacted</span>
              </div>
              <div className="ml-6 text-gray-900 dark:text-white">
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
            <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-4">
              Meetings
            </h3>
            <div className="ml-1">
              {(contact as any).meeting_ids.map((m: any, idx: number) => (
                <div key={m.id || idx} className="mb-2 flex items-center gap-2">
                  <BadgePlatform platform={m.platform} />
                  <span className="text-gray-900 dark:text-white">
                    {m.meeting_id}
                  </span>
                  {m.is_primary && (
                    <span className="text-xs text-blue-600 dark:text-blue-400 ml-2">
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
    <span className="text-xs px-2 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 capitalize">
      {label}
    </span>
  );
}
