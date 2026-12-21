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
import { isIntegrationServiceHidden } from '../../hooks/app/integrationServiceSources';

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
 * Contacts only on macOS; a card whose source is hidden is left out.
 */
export const createIntegrationServices = (
  tSettings: (key: string) => string,
  {
    gmailStatus,
    linkedinStatus,
    macContactsStatus,
    calendarStatus,
    outlookStatus,
  }: IntegrationStatuses,
  isHidden: (source: string) => boolean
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

  // Outlook is always listed: the Microsoft application (client) id is no
  // longer fixed at build time, the approval dialog asks for it on Connect.
  services.push({
    id: 'outlook',
    name: tSettings('integrationServices.outlook.name'),
    icon: BookUser,
    description: tSettings('integrationServices.outlook.description'),
    status: outlookStatus || { connected: false },
  });

  return services.filter(
    (service) => !isIntegrationServiceHidden(service.id, isHidden)
  );
};
