import React from 'react';
import { Mail, Phone, Video, MessageCircle, Star } from 'lucide-react';
import { Badge } from '../../ui';
import type { ContactEmail, ContactPhone, MeetingId } from '../../types/contacts';

interface ContactMethodsListProps {
  emails?: ContactEmail[];
  phones?: ContactPhone[];
  meetingIds?: MeetingId[];
  legacyEmail?: string | null;
  legacyPhone?: string | null;
  t: (key: string) => string;
}

// eslint-disable-next-line complexity, max-lines-per-function
export const ContactMethodsList: React.FC<ContactMethodsListProps> = ({
  emails,
  phones,
  meetingIds,
  legacyEmail,
  legacyPhone,
  t,
}) => {
  // Process emails with proper typing
  const emailList = emails && emails.length > 0
    ? emails
    : legacyEmail
    ? [{ id: 'legacy', contactId: '', email: legacyEmail, type: 'work' as const, isPrimary: true, createdAt: '' }]
    : [];

  // Process phones with proper typing
  const phoneList = phones && phones.length > 0
    ? phones
    : legacyPhone
    ? [{ id: 'legacy', contactId: '', phone: legacyPhone, type: 'work' as const, isPrimary: true, isWhatsapp: false, createdAt: '' }]
    : [];

  const videoList = meetingIds || [];

  const hasAnyContactMethod = emailList.length > 0 || phoneList.length > 0 || videoList.length > 0;

  if (!hasAnyContactMethod) {
    return (
      <div className="text-sm text-muted-foreground italic py-4">
        {t('contacts.noContactMethods')}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Emails */}
      {emailList.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Mail className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">
              {t('contacts.emails')} ({emailList.length})
            </h3>
          </div>
          <div className="space-y-2 ml-6">
            {emailList.map((email, index) => (
              <div key={email.id || index} className="flex items-center gap-2">
                <a
                  href={`mailto:${email.email}`}
                  className="text-sm text-primary hover:underline"
                >
                  {email.email}
                </a>
                {email.isPrimary && (
                  <Badge variant="secondary" className="h-5 px-2 text-xs">
                    <Star className="h-3 w-3 mr-1 fill-current" />
                    Primary
                  </Badge>
                )}
                {email.type && (
                  <Badge variant="outline" className="h-5 px-2 text-xs capitalize">
                    {email.type}
                  </Badge>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Phones */}
      {phoneList.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Phone className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">
              {t('contacts.phones')} ({phoneList.length})
            </h3>
          </div>
          <div className="space-y-2 ml-6">
            {phoneList.map((phone, index) => (
              <div key={phone.id || index} className="flex items-center gap-2 flex-wrap">
                <a
                  href={`tel:${phone.phone}`}
                  className="text-sm text-primary hover:underline"
                >
                  {phone.phone}
                </a>
                {phone.isPrimary && (
                  <Badge variant="secondary" className="h-5 px-2 text-xs">
                    <Star className="h-3 w-3 mr-1 fill-current" />
                    Primary
                  </Badge>
                )}
                {phone.isWhatsapp && (
                  <Badge variant="default" className="h-5 px-2 text-xs bg-green-600 hover:bg-green-700">
                    <MessageCircle className="h-3 w-3 mr-1" />
                    WhatsApp
                  </Badge>
                )}
                {phone.type && (
                  <Badge variant="outline" className="h-5 px-2 text-xs capitalize">
                    {phone.type}
                  </Badge>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Video Platforms */}
      {videoList.length > 0 && (
        <div>
          <div className="flex items-center gap-2 mb-3">
            <Video className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">
              {t('contacts.videoPlatforms')} ({videoList.length})
            </h3>
          </div>
          <div className="space-y-2 ml-6">
            {videoList.map((platform, index) => (
              <div key={platform.id || index} className="flex items-center gap-2 flex-wrap">
                <Badge variant="outline" className="h-6 px-2 text-xs capitalize">
                  <Video className="h-3 w-3 mr-1" />
                  {platform.platform}
                </Badge>
                {platform.personalLink ? (
                  <a
                    href={platform.personalLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-primary hover:underline"
                  >
                    {platform.displayName || platform.meetingId || 'Join meeting'}
                  </a>
                ) : (
                  <span className="text-sm text-foreground">
                    {platform.displayName || platform.meetingId}
                  </span>
                )}
                {platform.isPrimary && (
                  <Badge variant="secondary" className="h-5 px-2 text-xs">
                    <Star className="h-3 w-3 mr-1 fill-current" />
                    Primary
                  </Badge>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
