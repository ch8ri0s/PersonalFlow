// SPDX-License-Identifier: EUPL-1.2
/**
 * Data Connector Architecture
 * Pluggable connector system for external data sources
 * Inspired by AnythingLLM's connector pattern
 */

export * from './types';
export * from './BaseDataConnector';
export * from './ConnectorRegistry';
// GmailConnector moved to src/plugins/gmail/GmailConnector.ts (Story 34.2)
export { GmailConnector } from '../../../../plugins/gmail/GmailConnector';
// LinkedInConnector moved to src/plugins/linkedin/LinkedInConnector.ts (Story 35.1)
export { LinkedInConnector } from '../../../../plugins/linkedin/LinkedInConnector';
// AppleContactsConnector moved to src/plugins/apple-contacts/connector/AppleContactsConnector.ts (Story 36.1)
export { AppleContactsConnector } from '../../../../plugins/apple-contacts/connector/AppleContactsConnector';
export * from './ConnectorAnalyticsService';

// Re-export singleton instance
export { connectorRegistry } from './ConnectorRegistry';
