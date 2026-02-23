// SPDX-License-Identifier: EUPL-1.2
/**
 * Data Connector Architecture
 * Pluggable connector system for external data sources
 * Inspired by AnythingLLM's connector pattern
 */

export * from './types';
export * from './BaseDataConnector';
export * from './ConnectorRegistry';
export * from './GmailConnector';
export * from './LinkedInConnector';
export * from './AppleContactsConnector';
export * from './ConnectorAnalyticsService';

// Re-export singleton instance
export { connectorRegistry } from './ConnectorRegistry';
