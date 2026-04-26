// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { systemClient } from '../../ipc/clients';
import { Mail, Phone, Video, MessageCircle, Star } from 'lucide-react';
import { Badge } from '../../ui';
import type {
  ContactEmail,
  ContactPhone,
  MeetingId,
} from '../../types/contacts';
import {
  formatPhoneForDisplay,
  countryFlag,
  countryName,
} from '../../utils/phoneFormatter';

interface ContactMethodsListProps {
  emails?: ContactEmail[];
  phones?: ContactPhone[];
  meetingIds?: MeetingId[];
  legacyEmail?: string | null;
  legacyPhone?: string | null;
  t: (key: string) => string;
  'data-testid'?: string;
}

const processEmails = (
  emails?: ContactEmail[],
  legacyEmail?: string | null
): ContactEmail[] => {
  if (emails && emails.length > 0) return emails;
  if (legacyEmail) {
    return [
      {
        id: 'legacy',
        contactId: '',
        email: legacyEmail,
        type: 'work',
        isPrimary: true,
        createdAt: '',
      },
    ];
  }
  return [];
};

const processPhones = (
  phones?: ContactPhone[],
  legacyPhone?: string | null
): ContactPhone[] => {
  if (phones && phones.length > 0) return phones;
  if (legacyPhone) {
    return [
      {
        id: 'legacy',
        contactId: '',
        phone: legacyPhone,
        type: 'work',
        isPrimary: true,
        isWhatsapp: false,
        createdAt: '',
      },
    ];
  }
  return [];
};

export const ContactMethodsList: React.FC<ContactMethodsListProps> = ({
  emails,
  phones,
  meetingIds,
  legacyEmail,
  legacyPhone,
  t,
  'data-testid': dataTestId,
}) => {
  const emailList = processEmails(emails, legacyEmail);
  const phoneList = processPhones(phones, legacyPhone);
  const videoList = meetingIds || [];

  const hasAnyContactMethod =
    emailList.length > 0 || phoneList.length > 0 || videoList.length > 0;

  if (!hasAnyContactMethod) {
    return (
      <div
        className="text-sm text-muted-foreground italic py-4"
        data-testid={
          dataTestId
            ? `${dataTestId}-no-methods`
            : 'contact-methods-list-no-methods'
        }
      >
        {t('contacts.noContactMethods')}
      </div>
    );
  }

  return (
    <div
      className="space-y-6"
      data-testid={dataTestId || 'contact-methods-list'}
    >
      {/* Emails */}
      {emailList.length > 0 && (
        <div
          data-testid={
            dataTestId
              ? `${dataTestId}-emails-section`
              : 'contact-methods-list-emails-section'
          }
        >
          <div className="flex items-center gap-2 mb-3">
            <Mail className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">
              {t('contacts.emails')} ({emailList.length})
            </h3>
          </div>
          <div className="space-y-2 ml-6">
            {emailList.map((email, index) => (
              <div
                key={email.id || index}
                className="flex items-center gap-2"
                data-testid={
                  dataTestId
                    ? `${dataTestId}-email-${index}`
                    : `contact-methods-list-email-${index}`
                }
              >
                <button
                  type="button"
                  onClick={() =>
                    systemClient.openExternal({
                      url: `mailto:${email.email}`,
                    })
                  }
                  className="text-sm text-primary hover:underline text-left"
                >
                  {email.email}
                </button>
                {email.isPrimary && (
                  <Badge variant="secondary" className="h-5 px-2 text-xs">
                    <Star className="h-3 w-3 mr-1 fill-current" />
                    Primary
                  </Badge>
                )}
                {email.type && (
                  <Badge
                    variant="outline"
                    className="h-5 px-2 text-xs capitalize"
                  >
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
        <div
          data-testid={
            dataTestId
              ? `${dataTestId}-phones-section`
              : 'contact-methods-list-phones-section'
          }
        >
          <div className="flex items-center gap-2 mb-3">
            <Phone className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">
              {t('contacts.phones')} ({phoneList.length})
            </h3>
          </div>
          <div className="space-y-2 ml-6">
            {phoneList.map((phone, index) => {
              const displayPhone = formatPhoneForDisplay(
                phone.phone,
                'international'
              );
              const telUri =
                formatPhoneForDisplay(phone.phone, 'uri') ||
                `tel:${phone.phone}`;
              const flag = countryFlag(phone.country);
              const country = countryName(phone.country);
              return (
                <div
                  key={phone.id || index}
                  className="flex items-center gap-2 flex-wrap"
                  data-testid={
                    dataTestId
                      ? `${dataTestId}-phone-${index}`
                      : `contact-methods-list-phone-${index}`
                  }
                >
                  {flag && (
                    <span
                      aria-label={country}
                      title={country}
                      className="text-base leading-none"
                    >
                      {flag}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      systemClient.openExternal({
                        url: telUri,
                      })
                    }
                    className="text-sm text-primary hover:underline text-left"
                  >
                    {displayPhone}
                  </button>
                  {phone.isPrimary && (
                    <Badge variant="secondary" className="h-5 px-2 text-xs">
                      <Star className="h-3 w-3 mr-1 fill-current" />
                      Primary
                    </Badge>
                  )}
                  {phone.isWhatsapp && (
                    <Badge
                      variant="default"
                      className="h-5 px-2 text-xs bg-success-600 hover:bg-success-700"
                    >
                      <MessageCircle className="h-3 w-3 mr-1" />
                      WhatsApp
                    </Badge>
                  )}
                  {phone.type && (
                    <Badge
                      variant="outline"
                      className="h-5 px-2 text-xs capitalize"
                    >
                      {phone.type}
                    </Badge>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Video Platforms */}
      {videoList.length > 0 && (
        <div
          data-testid={
            dataTestId
              ? `${dataTestId}-video-section`
              : 'contact-methods-list-video-section'
          }
        >
          <div className="flex items-center gap-2 mb-3">
            <Video className="h-4 w-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">
              {t('contacts.videoPlatforms')} ({videoList.length})
            </h3>
          </div>
          <div className="space-y-2 ml-6">
            {videoList.map((platform, index) => (
              <div
                key={platform.id || index}
                className="flex items-center gap-2 flex-wrap"
                data-testid={
                  dataTestId
                    ? `${dataTestId}-video-${index}`
                    : `contact-methods-list-video-${index}`
                }
              >
                <Badge
                  variant="outline"
                  className="h-6 px-2 text-xs capitalize"
                >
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
                    {platform.displayName ||
                      platform.meetingId ||
                      'Join meeting'}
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
