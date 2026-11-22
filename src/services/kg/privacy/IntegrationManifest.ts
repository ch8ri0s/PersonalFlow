// SPDX-License-Identifier: EUPL-1.2
/**
 * IntegrationManifest - Static typed manifest of integration data access
 * Story 6-5: View Integration Data Access Descriptions
 *
 * Defines what each integration accesses and does NOT access,
 * providing plain-language descriptions for informed consent decisions.
 * All user-facing text uses i18n keys for localization.
 */

/** Sync direction for an integration */
export type SyncDirection = 'read_only' | 'read_write' | 'write_only';

/** A single data access field descriptor */
export interface DataAccessField {
  /** i18n key for the field label */
  label_key: string;
  /** i18n key for the field description */
  description_key: string;
}

/** Complete manifest for a single integration */
export interface IntegrationManifestEntry {
  /** Integration identifier (matches IntegrationType from ConsentService) */
  integration_type: string;
  /** i18n key for the integration display name */
  display_name_key: string;
  /** i18n key for one-line summary */
  summary_key: string;
  /** Direction of data flow */
  sync_direction: SyncDirection;
  /** i18n key for sync direction label */
  sync_direction_key: string;
  /** Fields/data the integration accesses */
  accessed_data: DataAccessField[];
  /** Fields/data the integration does NOT access */
  not_accessed_data: DataAccessField[];
  /** i18n key for data flow description */
  data_flow_description_key: string;
  /** i18n key for expanded learn-more content */
  learn_more_content_key: string;
}

/** Gmail integration manifest */
const GMAIL_MANIFEST: IntegrationManifestEntry = {
  integration_type: 'gmail',
  display_name_key: 'manifest.gmail.displayName',
  summary_key: 'manifest.gmail.summary',
  sync_direction: 'read_only',
  sync_direction_key: 'manifest.syncDirection.readOnly',
  accessed_data: [
    {
      label_key: 'manifest.gmail.accessed.emailHeaders',
      description_key: 'manifest.gmail.accessed.emailHeadersDesc',
    },
    {
      label_key: 'manifest.gmail.accessed.contactNames',
      description_key: 'manifest.gmail.accessed.contactNamesDesc',
    },
    {
      label_key: 'manifest.gmail.accessed.calendarEvents',
      description_key: 'manifest.gmail.accessed.calendarEventsDesc',
    },
  ],
  not_accessed_data: [
    {
      label_key: 'manifest.gmail.notAccessed.emailBody',
      description_key: 'manifest.gmail.notAccessed.emailBodyDesc',
    },
    {
      label_key: 'manifest.gmail.notAccessed.attachments',
      description_key: 'manifest.gmail.notAccessed.attachmentsDesc',
    },
    {
      label_key: 'manifest.gmail.notAccessed.drafts',
      description_key: 'manifest.gmail.notAccessed.draftsDesc',
    },
  ],
  data_flow_description_key: 'manifest.gmail.dataFlow',
  learn_more_content_key: 'manifest.gmail.learnMore',
};

/** Mac Contacts integration manifest */
const MAC_CONTACTS_MANIFEST: IntegrationManifestEntry = {
  integration_type: 'mac_contacts',
  display_name_key: 'manifest.macContacts.displayName',
  summary_key: 'manifest.macContacts.summary',
  sync_direction: 'read_write',
  sync_direction_key: 'manifest.syncDirection.readWrite',
  accessed_data: [
    {
      label_key: 'manifest.macContacts.accessed.contactNames',
      description_key: 'manifest.macContacts.accessed.contactNamesDesc',
    },
    {
      label_key: 'manifest.macContacts.accessed.emailAddresses',
      description_key: 'manifest.macContacts.accessed.emailAddressesDesc',
    },
    {
      label_key: 'manifest.macContacts.accessed.phoneNumbers',
      description_key: 'manifest.macContacts.accessed.phoneNumbersDesc',
    },
    {
      label_key: 'manifest.macContacts.accessed.companyInfo',
      description_key: 'manifest.macContacts.accessed.companyInfoDesc',
    },
  ],
  not_accessed_data: [
    {
      label_key: 'manifest.macContacts.notAccessed.photos',
      description_key: 'manifest.macContacts.notAccessed.photosDesc',
    },
    {
      label_key: 'manifest.macContacts.notAccessed.notes',
      description_key: 'manifest.macContacts.notAccessed.notesDesc',
    },
  ],
  data_flow_description_key: 'manifest.macContacts.dataFlow',
  learn_more_content_key: 'manifest.macContacts.learnMore',
};

/** LinkedIn integration manifest (placeholder for future) */
const LINKEDIN_MANIFEST: IntegrationManifestEntry = {
  integration_type: 'linkedin',
  display_name_key: 'manifest.linkedin.displayName',
  summary_key: 'manifest.linkedin.summary',
  sync_direction: 'read_only',
  sync_direction_key: 'manifest.syncDirection.readOnly',
  accessed_data: [
    {
      label_key: 'manifest.linkedin.accessed.publicProfile',
      description_key: 'manifest.linkedin.accessed.publicProfileDesc',
    },
    {
      label_key: 'manifest.linkedin.accessed.connections',
      description_key: 'manifest.linkedin.accessed.connectionsDesc',
    },
  ],
  not_accessed_data: [
    {
      label_key: 'manifest.linkedin.notAccessed.messages',
      description_key: 'manifest.linkedin.notAccessed.messagesDesc',
    },
    {
      label_key: 'manifest.linkedin.notAccessed.activityFeed',
      description_key: 'manifest.linkedin.notAccessed.activityFeedDesc',
    },
  ],
  data_flow_description_key: 'manifest.linkedin.dataFlow',
  learn_more_content_key: 'manifest.linkedin.learnMore',
};

/**
 * Outlook (Microsoft 365) integration manifest — Story 54.1.
 *
 * Read-only `Contacts.Read` (+ `User.Read` for the account lookup), contact
 * photos included since Story 54.3 (same scope). v1 never
 * requests write access, mail or calendar scopes.
 */
const OUTLOOK_MANIFEST: IntegrationManifestEntry = {
  integration_type: 'outlook',
  display_name_key: 'manifest.outlook.displayName',
  summary_key: 'manifest.outlook.summary',
  sync_direction: 'read_only',
  sync_direction_key: 'manifest.syncDirection.readOnly',
  accessed_data: [
    {
      label_key: 'manifest.outlook.accessed.contactNames',
      description_key: 'manifest.outlook.accessed.contactNamesDesc',
    },
    {
      label_key: 'manifest.outlook.accessed.emailAddresses',
      description_key: 'manifest.outlook.accessed.emailAddressesDesc',
    },
    {
      label_key: 'manifest.outlook.accessed.phoneNumbers',
      description_key: 'manifest.outlook.accessed.phoneNumbersDesc',
    },
    {
      label_key: 'manifest.outlook.accessed.companyInfo',
      description_key: 'manifest.outlook.accessed.companyInfoDesc',
    },
    {
      // Story 54.3 — each contact's photo (`/photo/$value`), downscaled and
      // shown only when no other source supplies one.
      label_key: 'manifest.outlook.accessed.contactPhotos',
      description_key: 'manifest.outlook.accessed.contactPhotosDesc',
    },
    {
      label_key: 'manifest.outlook.accessed.accountEmail',
      description_key: 'manifest.outlook.accessed.accountEmailDesc',
    },
  ],
  not_accessed_data: [
    {
      label_key: 'manifest.outlook.notAccessed.emailMessages',
      description_key: 'manifest.outlook.notAccessed.emailMessagesDesc',
    },
    {
      label_key: 'manifest.outlook.notAccessed.calendar',
      description_key: 'manifest.outlook.notAccessed.calendarDesc',
    },
    {
      label_key: 'manifest.outlook.notAccessed.files',
      description_key: 'manifest.outlook.notAccessed.filesDesc',
    },
    {
      label_key: 'manifest.outlook.notAccessed.contactWrites',
      description_key: 'manifest.outlook.notAccessed.contactWritesDesc',
    },
  ],
  data_flow_description_key: 'manifest.outlook.dataFlow',
  learn_more_content_key: 'manifest.outlook.learnMore',
};

/** MCP (AI Agent Access) integration manifest */
const MCP_MANIFEST: IntegrationManifestEntry = {
  integration_type: 'mcp',
  display_name_key: 'manifest.mcp.displayName',
  summary_key: 'manifest.mcp.summary',
  sync_direction: 'read_write',
  sync_direction_key: 'manifest.syncDirection.readWrite',
  accessed_data: [
    {
      label_key: 'manifest.mcp.accessed.contacts',
      description_key: 'manifest.mcp.accessed.contactsDesc',
    },
    {
      label_key: 'manifest.mcp.accessed.companies',
      description_key: 'manifest.mcp.accessed.companiesDesc',
    },
    {
      label_key: 'manifest.mcp.accessed.relationships',
      description_key: 'manifest.mcp.accessed.relationshipsDesc',
    },
    {
      label_key: 'manifest.mcp.accessed.observations',
      description_key: 'manifest.mcp.accessed.observationsDesc',
    },
  ],
  not_accessed_data: [
    {
      label_key: 'manifest.mcp.notAccessed.credentials',
      description_key: 'manifest.mcp.notAccessed.credentialsDesc',
    },
    {
      label_key: 'manifest.mcp.notAccessed.settings',
      description_key: 'manifest.mcp.notAccessed.settingsDesc',
    },
  ],
  data_flow_description_key: 'manifest.mcp.dataFlow',
  learn_more_content_key: 'manifest.mcp.learnMore',
};

/**
 * Story 71.3: an Assistant Host (`IntegrationType` `agent_host`). Every host
 * reads and writes through the same agent surface, so it reuses the `mcp`
 * keys instead of a second copy of the same disclosure.
 */
const AGENT_HOST_MANIFEST: IntegrationManifestEntry = {
  ...MCP_MANIFEST,
  integration_type: 'agent_host',
};

/** Registry of all integration manifests indexed by integration type */
export const INTEGRATION_MANIFESTS: Record<string, IntegrationManifestEntry> = {
  gmail: GMAIL_MANIFEST,
  mac_contacts: MAC_CONTACTS_MANIFEST,
  linkedin: LINKEDIN_MANIFEST,
  outlook: OUTLOOK_MANIFEST,
  mcp: MCP_MANIFEST,
  agent_host: AGENT_HOST_MANIFEST,
};

/**
 * Get manifest for a specific integration
 * Returns null if integration type is unknown
 */
export function getIntegrationManifest(
  integrationType: string
): IntegrationManifestEntry | null {
  return INTEGRATION_MANIFESTS[integrationType] || null;
}

/**
 * Get all integration manifests
 */
export function getAllIntegrationManifests(): IntegrationManifestEntry[] {
  return Object.values(INTEGRATION_MANIFESTS);
}
