# Data Connector Architecture

**Pluggable connector system for external data sources**
Inspired by AnythingLLM's connector pattern

## Overview

The Data Connector Architecture provides a standardized, extensible way to integrate external data sources into PersonalFlow. Each connector implements a consistent interface, making it trivial to add new integrations.

### Key Benefits

- **10-minute setup** for new data sources
- **Automatic UI discovery** - Frontend dynamically lists connectors
- **Consistent patterns** - All connectors follow same interface
- **Easy testing** - Connectors are independently testable
- **Marketplace potential** - Community can build custom connectors

## Quick Start

### Using a Connector

```typescript
import { connectorRegistry } from './connectors';

// List available connectors
const connectors = connectorRegistry.listConnectors();
// => [{ name: 'gmail', displayName: 'Gmail', ... }, ...]

// Get specific connector
const gmailConnector = connectorRegistry.getConnector('gmail');

// Authenticate
const authResult = await gmailConnector.authenticate({
  client_id: 'your-client-id',
  client_secret: 'your-client-secret',
});

// Sync data
const syncResult = await gmailConnector.fetchData({
  integrationId: 'integration-123',
  limit: 100,
});

// Extract contacts
const contacts = await gmailConnector.extractContacts(syncResult.data.items);
```

### Creating a New Connector

**Step 1:** Create connector class

```typescript
// SalesforceConnector.ts
import { BaseDataConnector } from './BaseDataConnector';
import type { ConnectorMetadata, SyncOptions, SyncResult } from './types';

export class SalesforceConnector extends BaseDataConnector {
  readonly metadata: ConnectorMetadata = {
    name: 'salesforce',
    displayName: 'Salesforce',
    description: 'Salesforce CRM integration',
    sourceType: 'crm',
    authMethod: 'oauth2',
    requiredCredentials: ['instance_url', 'client_id', 'client_secret'],
    capabilities: {
      supportsIncrementalSync: true,
      supportsRealTimeSync: true,
      supportsBidirectionalSync: true,
      supportsPagination: true,
      supportsRemoteSearch: true,
      hasRateLimits: true,
    },
    version: '1.0.0',
  };

  async authenticate(credentials: Record<string, string>) {
    // Implement OAuth flow
    // Return { success: true, data: { authenticated: true } }
  }

  async isAuthenticated(integrationId: string): Promise<boolean> {
    // Check if tokens are valid
  }

  async fetchData(options: SyncOptions): Promise<ServiceResult<SyncResult>> {
    // Fetch contacts/leads from Salesforce API
    // Use this.createSyncResult() helper
  }

  async extractContacts(data: any[]): Promise<ContactData[]> {
    // Map Salesforce records to ContactData
    return data.map(record => ({
      firstName: record.FirstName,
      lastName: record.LastName,
      email: record.Email,
      externalId: record.Id,
      source: 'salesforce',
    }));
  }

  async extractInteractions(data: any[]): Promise<InteractionData[]> {
    // Map Salesforce activities to InteractionData
  }

  async disconnect(integrationId: string): Promise<ServiceResult<void>> {
    // Clean up tokens and revoke access
  }
}
```

**Step 2:** Register connector

```typescript
// src/electron/main.ts
import { connectorRegistry } from './services/kg/integrations/connectors';
import { SalesforceConnector } from './services/kg/integrations/connectors/SalesforceConnector';

// Initialize
const salesforceConnector = new SalesforceConnector(entityService, settingsService);
connectorRegistry.register(salesforceConnector);
```

**Step 3:** Use from frontend

```typescript
// Frontend automatically discovers new connector
const connectors = await window.electron.invoke('connector:list');
// => Now includes Salesforce!

await window.electron.invoke('connector:authenticate', {
  name: 'salesforce',
  credentials: { ... }
});
```

## Architecture

### Core Components

#### 1. IDataConnector Interface

Defines the contract all connectors must implement:

```typescript
interface IDataConnector {
  readonly metadata: ConnectorMetadata;

  // Authentication
  authenticate(credentials): Promise<ServiceResult<AuthState>>;
  isAuthenticated(integrationId): Promise<boolean>;
  testConnection(integrationId): Promise<ServiceResult<HealthCheckResult>>;

  // Data Operations
  fetchData(options: SyncOptions): Promise<ServiceResult<SyncResult>>;
  extractContacts(data: any[]): Promise<ContactData[]>;
  extractInteractions(data: any[]): Promise<InteractionData[]>;

  // Configuration
  validate(config: ConnectorConfig): Promise<ValidationResult>;
  disconnect(integrationId): Promise<ServiceResult<void>>;
}
```

#### 2. BaseDataConnector

Abstract class providing common functionality:

- **Validation**: Automatic credential validation
- **Connection Testing**: Default health check implementation
- **Helper Methods**: `createSyncResult()`, `validateSyncOptions()`
- **Logging**: Structured logging with connector context
- **Error Handling**: Consistent error patterns

```typescript
export abstract class BaseDataConnector implements IDataConnector {
  // Concrete connectors extend this class
  // Only need to implement abstract methods
  // Get common functionality for free
}
```

#### 3. ConnectorRegistry

Singleton managing all connectors:

```typescript
class ConnectorRegistry {
  // Registration
  register(connector: IDataConnector): void;
  unregister(name: string): boolean;

  // Discovery
  listConnectors(): ConnectorMetadata[];
  listConnectorsByType(type: string): ConnectorMetadata[];
  findConnectorsByCapability(capability: string): ConnectorMetadata[];

  // Access
  getConnector(name: string): IDataConnector | undefined;
  hasConnector(name: string): boolean;

  // Statistics
  getStats(): ConnectorStats;
}
```

### Directory Structure

```
src/services/kg/integrations/connectors/
├── types.ts                    # TypeScript types and interfaces
├── BaseDataConnector.ts        # Abstract base class
├── ConnectorRegistry.ts        # Registry singleton
├── GmailConnector.ts          # Gmail implementation
├── LinkedInConnector.ts       # LinkedIn implementation
├── index.ts                    # Exports
└── README.md                   # This file

src/electron/handlers/
└── connectorHandlers.ts        # IPC handlers for frontend

tests/unit/connectors/
├── ConnectorRegistry.test.ts   # Registry tests (15 tests)
└── BaseDataConnector.test.ts  # Base class tests (12 tests)
```

## Type Reference

### ConnectorMetadata

Describes a connector's capabilities:

```typescript
interface ConnectorMetadata {
  name: string;                      // 'gmail', 'linkedin', 'salesforce'
  displayName: string;               // 'Gmail', 'LinkedIn', 'Salesforce'
  description: string;
  sourceType: 'email' | 'social' | 'crm' | 'file' | 'calendar' | 'messaging';
  authMethod: 'oauth2' | 'api_key' | 'basic_auth' | 'jwt' | 'none';
  requiredCredentials: string[];     // ['client_id', 'client_secret']
  optionalCredentials?: string[];
  capabilities: ConnectorCapabilities;
  version: string;
  icon?: string;
}
```

### ConnectorCapabilities

```typescript
interface ConnectorCapabilities {
  supportsIncrementalSync: boolean;      // Delta sync with timestamps
  supportsRealTimeSync: boolean;         // Webhooks/push notifications
  supportsBidirectionalSync: boolean;    // Read and write
  supportsPagination: boolean;           // Large datasets
  supportsRemoteSearch: boolean;         // Search on remote service
  hasRateLimits: boolean;                // Rate limiting
}
```

### SyncOptions

```typescript
interface SyncOptions {
  integrationId: string;    // Required
  since?: Date;             // Incremental sync from date
  limit?: number;           // Max items to fetch
  cursor?: string;          // Pagination cursor
  query?: Record<string, any>;  // Additional query params
}
```

### SyncResult

```typescript
interface SyncResult<T = any> {
  items: T[];               // Fetched data
  nextCursor?: string;      // Next page cursor
  hasMore: boolean;         // More data available
  syncedAt: Date;           // Sync timestamp
  itemCount: number;        // Number of items
  metadata?: Record<string, any>;  // Service-specific metadata
}
```

### ContactData

```typescript
interface ContactData {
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
  externalId: string;       // Required: External service ID
  source: string;           // Required: Connector name
  metadata?: Record<string, any>;
}
```

### InteractionData

```typescript
interface InteractionData {
  type: 'email' | 'call' | 'meeting' | 'message' | 'note' | 'activity';
  participants: string[];   // External IDs of participants
  timestamp: Date;
  subject?: string;
  snippet?: string;
  externalId: string;       // Required: External service ID
  source: string;           // Required: Connector name
  metadata?: Record<string, any>;
}
```

## IPC API

Frontend can interact with connectors via IPC:

```typescript
// List connectors
const result = await window.electron.invoke('connector:list');
// => { success: true, data: [ConnectorMetadata[], ...] }

// Get metadata
const result = await window.electron.invoke('connector:get-metadata', {
  name: 'gmail'
});

// Authenticate
const result = await window.electron.invoke('connector:authenticate', {
  name: 'gmail',
  credentials: { client_id: '...', client_secret: '...' }
});

// Check authentication
const result = await window.electron.invoke('connector:is-authenticated', {
  name: 'gmail',
  integrationId: 'integration-123'
});

// Test connection
const result = await window.electron.invoke('connector:test-connection', {
  name: 'gmail',
  integrationId: 'integration-123'
});

// Sync data
const result = await window.electron.invoke('connector:sync', {
  name: 'gmail',
  options: {
    integrationId: 'integration-123',
    limit: 100,
    since: new Date('2025-01-01')
  }
});

// Get rate limits
const result = await window.electron.invoke('connector:get-rate-limit', {
  name: 'gmail',
  integrationId: 'integration-123'
});

// Disconnect
const result = await window.electron.invoke('connector:disconnect', {
  name: 'gmail',
  integrationId: 'integration-123'
});

// Get statistics
const result = await window.electron.invoke('connector:stats');
// => { total: 2, bySourceType: { email: 1, social: 1 }, ... }
```

## Testing

### Unit Tests

```typescript
import { ConnectorRegistry } from './ConnectorRegistry';
import { MockConnector } from './test-utils';

describe('ConnectorRegistry', () => {
  let registry: ConnectorRegistry;

  beforeEach(() => {
    ConnectorRegistry.reset();
    registry = ConnectorRegistry.getInstance();
  });

  it('should register connector', () => {
    const connector = new MockConnector();
    registry.register(connector);
    expect(registry.hasConnector('mock')).toBe(true);
  });
});
```

### Integration Tests

```typescript
import { GmailConnector } from './GmailConnector';

describe('GmailConnector Integration', () => {
  it('should authenticate with real credentials', async () => {
    const connector = new GmailConnector(entityService, settingsService);
    const result = await connector.authenticate({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
    });
    expect(result.success).toBe(true);
  });
});
```

## Best Practices

### 1. Always Validate Credentials

```typescript
async authenticate(credentials) {
  // Let BaseDataConnector handle validation
  const validation = await this.validate({
    connectorName: this.metadata.name,
    credentials,
  });

  if (!validation.valid) {
    return { success: false, error: validation.errors.join(', ') };
  }

  // Proceed with authentication
}
```

### 2. Use Helper Methods

```typescript
async fetchData(options: SyncOptions) {
  // Validate sync options
  const validation = this.validateSyncOptions(options);
  if (!validation.valid) {
    return { success: false, error: validation.errors.join(', ') };
  }

  // Fetch data from API
  const data = await this.callExternalAPI(options);

  // Use helper to create result
  return {
    success: true,
    data: this.createSyncResult(data, hasMore, nextCursor),
  };
}
```

### 3. Log Activity

```typescript
async disconnect(integrationId: string) {
  this.logActivity('Disconnecting', { integrationId });

  try {
    // Perform disconnect
    await this.revokeTokens(integrationId);
    this.logActivity('Disconnected successfully');
    return { success: true };
  } catch (error) {
    this.logError(error as Error);
    return { success: false, error: error.message };
  }
}
```

### 4. Handle Rate Limits

```typescript
async getRateLimitInfo(integrationId: string) {
  // Track actual API usage
  const usage = await this.getAPIUsage(integrationId);

  return {
    success: true,
    data: {
      remaining: usage.limit - usage.used,
      limit: usage.limit,
      resetAt: usage.resetAt,
    },
  };
}
```

## Migration from Existing Services

Existing services (GmailService, LinkedInService) are wrapped in connectors:

```typescript
export class GmailConnector extends BaseDataConnector {
  private gmailService: GmailService;

  constructor(entityService, settingsService) {
    super();
    this.gmailService = new GmailService(entityService, settingsService);
  }

  async authenticate(credentials) {
    // Set environment variables for GmailService
    process.env.GOOGLE_CLIENT_ID = credentials.client_id;
    // ... then call GmailService methods
    return await this.gmailService.startOAuthFlow();
  }
}
```

This allows gradual migration without breaking existing functionality.

## Future Enhancements

### 1. Connector Marketplace

```typescript
class ConnectorMarketplace {
  async search(query: string): Promise<ConnectorPackage[]>;
  async install(packageId: string): Promise<void>;
  async uninstall(connectorName: string): Promise<void>;
}
```

### 2. Connector CLI

```bash
# Generate connector boilerplate
npm run create-connector -- --name hubspot --type crm

# Test connector
npm run test-connector -- --name hubspot

# Publish to marketplace
npm run publish-connector -- --name hubspot
```

### 3. Connector Analytics

```typescript
interface ConnectorAnalytics {
  connectorName: string;
  totalSyncs: number;
  lastSync: Date;
  errorRate: number;
  avgResponseTime: number;
  dataVolume: number;
}
```

## References

- **ADR-006**: Data Connector Architecture Decision
- **AnythingLLM**: https://github.com/Mintplex-Labs/anything-llm
- **Airbyte Connectors**: https://docs.airbyte.com/connector-development
- **Zapier Platform**: https://platform.zapier.com/

## Support

For questions or issues:
1. Check ADR-006 for architectural decisions
2. Review test files for usage examples
3. Examine existing connectors (Gmail, LinkedIn)

## License

Part of PersonalFlow CRM - Privacy-focused desktop CRM
