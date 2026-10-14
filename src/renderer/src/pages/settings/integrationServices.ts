// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings → Integrations card list (extracted from `useSettingsLogic` so the
 * hook file stays under the size gate and the list is render-testable).
 */
import { BookUser, Calendar, Mail, User } from 'lucide-react';
import { LinkedInIcon } from '../../components/icons/LinkedInIcon';
import type {
  IntegrationService,
  IntegrationStatus,
} from '../../components/settings/types';

/** Per-service statuses feeding the integration cards. */
export interface IntegrationStatuses {
  gmailStatus: IntegrationStatus | null;
  linkedinStatus: IntegrationStatus | null;
  macContactsStatus: IntegrationStatus | null;
  calendarStatus: IntegrationStatus | null;
  outlookStatus: IntegrationStatus | null;
}

/**
 * The integration cards for Settings → Integrations, in display order. Mac
 * Contacts only on macOS; Outlook only when its OAuth app is configured or an
 * account is already connected.
 */
export const createIntegrationServices = (
  tSettings: (key: string) => string,
  {
    gmailStatus,
    linkedinStatus,
    macContactsStatus,
    calendarStatus,
    outlookStatus,
  }: IntegrationStatuses
): IntegrationService[] => {
  const services: IntegrationService[] = [
    {
      id: 'gmail',
      name: tSettings('integrationServices.gmail.name'),
      icon: Mail,
      description: tSettings('integrationServices.gmail.description'),
      status: gmailStatus || { connected: false },
    },
    {
      id: 'linkedin',
      name: tSettings('integrationServices.linkedin.name'),
      icon: LinkedInIcon,
      description: tSettings('integrationServices.linkedin.description'),
      status: linkedinStatus || { connected: false },
    },
  ];

  if ((window as any).electron?.platform === 'darwin') {
    services.push({
      id: 'macContacts',
      name: tSettings('integrationServices.appleContacts.name'),
      icon: User,
      description: tSettings('integrationServices.appleContacts.description'),
      status: macContactsStatus || { connected: false },
    });
  }

  services.push({
    id: 'calendar',
    name: tSettings('integrationServices.calendar.name'),
    icon: Calendar,
    description: tSettings('integrationServices.calendar.description'),
    status: calendarStatus || { connected: false },
  });

  // Outlook only when its OAuth app is configured (packaged builds do not
  // inject MICROSOFT_CLIENT_ID today, and a card that cannot connect is worse
  // than none) — or when an account is already connected: an unconfigured
  // build must still let it be disconnected and its consent withdrawn.
  if (outlookStatus?.configured === true || outlookStatus?.connected === true) {
    services.push({
      id: 'outlook',
      name: tSettings('integrationServices.outlook.name'),
      icon: BookUser,
      description: tSettings('integrationServices.outlook.description'),
      status: outlookStatus,
    });
  }

  return services;
};
