// SPDX-License-Identifier: EUPL-1.2
/**
 * Data Connector Types
 * Defines the pluggable connector architecture for external data sources
 * Inspired by AnythingLLM's connector system
 */

import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';

/**
 * Connector source type categories
 */
export type ConnectorSourceType =
  | 'email'
  | 'social'
  | 'crm'
  | 'file'
  | 'calendar'
  | 'messaging';

/**
 * Authentication method supported by a connector
 */
export type AuthMethod = 'oauth2' | 'api_key' | 'basic_auth' | 'jwt' | 'none';

/**
 * Connector capability flags
 */
export interface ConnectorCapabilities {
  /** Supports incremental/delta synchronization */
  supportsIncrementalSync: boolean;
  /** Supports real-time updates via webhooks/push */
  supportsRealTimeSync: boolean;
  /** Supports bidirectional sync (read and write) */
  supportsBidirectionalSync: boolean;
  /** Supports pagination for large datasets */
  supportsPagination: boolean;
  /** Supports search/filtering on remote source */
  supportsRemoteSearch: boolean;
  /** Rate limited by the service */
  hasRateLimits: boolean;
}

/**
 * Connector metadata describing a data source
 */
export interface ConnectorMetadata {
  /** Unique identifier (e.g., 'gmail', 'linkedin', 'salesforce') */
  name: string;
  /** Human-readable display name */
  displayName: string;
  /** Brief description of the connector */
  description: string;
  /** Connector source type */
  sourceType: ConnectorSourceType;
  /** Authentication method */
  authMethod: AuthMethod;
  /** Required credential field names */
  requiredCredentials: string[];
  /** Optional credential field names */
  optionalCredentials?: string[];
  /** Connector capabilities */
  capabilities: ConnectorCapabilities;
  /** Version of the connector implementation */
  version: string;
  /** Icon or logo identifier */
  icon?: string;
}

/**
 * Configuration for a connector instance
 */
export interface ConnectorConfig {
  /** Connector name (must match a registered connector) */
  connectorName: string;
  /** User-provided credentials */
  credentials: Record<string, string>;
  /** Optional configuration settings */
  settings?: Record<string, any>;
  /** Integration entity ID for tracking */
  integrationId?: string;
}

/**
 * Validation result for connector configuration
 */
export interface ValidationResult {
  valid: boolean;
  errors?: string[];
  warnings?: string[];
}

/**
 * Authentication state for a connector
 */
export interface AuthState {
  /** Whether authentication is valid */
  authenticated: boolean;
  /** Authentication expiration time */
  expiresAt?: Date;
  /** User identifier from the service */
  userId?: string;
  /** User email from the service */
  userEmail?: string;
  /** Additional metadata */
  metadata?: Record<string, any>;
}

/**
 * Sync options for data fetching
 */
export interface SyncOptions {
  /** Integration ID for tracking */
  integrationId: string;
  /** Fetch only data modified since this date */
  since?: Date;
  /** Maximum number of items to fetch */
  limit?: number;
  /** Pagination cursor/token */
  cursor?: string;
  /** Additional query parameters */
  query?: Record<string, any>;
}

/**
 * Sync result with fetched data
 */
export interface SyncResult<T = any> {
  /** Fetched items */
  items: T[];
  /** Next page cursor/token (if more data available) */
  nextCursor?: string;
  /** Whether there are more items to fetch */
  hasMore: boolean;
  /** Timestamp of this sync operation */
  syncedAt: Date;
  /** Number of items fetched */
  itemCount: number;
  /** Sync metadata (history IDs, change tokens, etc.) */
  metadata?: Record<string, any>;
}

/**
 * Contact data extracted from external source
 */
export interface ContactData {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  company?: string;
  title?: string;
  location?: string;
  bio?: string;
  profileUrl?: string;
  avatarUrl?: string;
  /** External service's unique ID */
  externalId: string;
  /** External service name */
  source: string;
  /** Raw metadata from source */
  metadata?: Record<string, any>;
}

/**
 * Interaction/activity data from external source
 */
export interface InteractionData {
  /** Type of interaction */
  type: 'email' | 'call' | 'meeting' | 'message' | 'note' | 'activity';
  /** Contact external IDs involved */
  participants: string[];
  /** Interaction timestamp */
  timestamp: Date;
  /** Subject/title */
  subject?: string;
  /** Snippet/preview */
  snippet?: string;
  /** External service's unique ID */
  externalId: string;
  /** External service name */
  source: string;
  /** Raw metadata from source */
  metadata?: Record<string, any>;
}

/**
 * Health check result for a connector
 */
export interface HealthCheckResult {
  /** Whether the connector is healthy */
  healthy: boolean;
  /** Status message */
  message: string;
  /** Response time in milliseconds */
  responseTime?: number;
  /** Last successful check timestamp */
  lastCheck: Date;
  /** Error details if unhealthy */
  error?: string;
}

/**
 * Rate limit information
 */
export interface RateLimitInfo {
  /** Requests remaining in current window */
  remaining: number;
  /** Total requests allowed per window */
  limit: number;
  /** When the rate limit resets */
  resetAt: Date;
  /** Current window identifier */
  window?: string;
}

/**
 * Base Data Connector Interface
 * All connectors must implement this interface
 */
export interface IDataConnector {
  /** Connector metadata */
  readonly metadata: ConnectorMetadata;

  /**
   * Validate connector configuration
   */
  validate(config: ConnectorConfig): Promise<ValidationResult>;

  /**
   * Authenticate with the external service
   */
  authenticate(
    credentials: Record<string, string>
  ): Promise<ServiceResult<AuthState>>;

  /**
   * Check authentication status
   */
  isAuthenticated(integrationId: string): Promise<boolean>;

  /**
   * Test connection to the service
   */
  testConnection(
    integrationId: string
  ): Promise<ServiceResult<HealthCheckResult>>;

  /**
   * Fetch data from the external source
   */
  fetchData(options: SyncOptions): Promise<ServiceResult<SyncResult>>;

  /**
   * Extract contacts from fetched data
   */
  extractContacts(data: any[]): Promise<ContactData[]>;

  /**
   * Extract interactions from fetched data
   */
  extractInteractions(data: any[]): Promise<InteractionData[]>;

  /**
   * Get current rate limit information
   */
  getRateLimitInfo?(
    integrationId: string
  ): Promise<ServiceResult<RateLimitInfo>>;

  /**
   * Disconnect/revoke authentication
   */
  disconnect(integrationId: string): Promise<ServiceResult<void>>;
}
