/**
 * BaseDataConnector Tests
 */

import { describe, it, expect, vi } from 'vitest';
import { BaseDataConnector } from '../../../src/services/kg/integrations/connectors/BaseDataConnector';
import type {
  ConnectorMetadata,
  AuthState,
  SyncOptions,
  SyncResult,
  ContactData,
  InteractionData,
} from '../../../src/services/kg/integrations/connectors/types';
import type { ServiceResult } from '../../../src/types/services';

// Test implementation of BaseDataConnector
class TestConnector extends BaseDataConnector {
  readonly metadata: ConnectorMetadata = {
    name: 'test',
    displayName: 'Test Connector',
    description: 'Test connector for unit tests',
    sourceType: 'email',
    authMethod: 'oauth2',
    requiredCredentials: ['client_id', 'client_secret'],
    optionalCredentials: ['redirect_uri'],
    capabilities: {
      supportsIncrementalSync: true,
      supportsRealTimeSync: false,
      supportsBidirectionalSync: false,
      supportsPagination: true,
      supportsRemoteSearch: false,
      hasRateLimits: true,
    },
    version: '1.0.0',
  };

  async authenticate(
    credentials: Record<string, string>
  ): Promise<ServiceResult<AuthState>> {
    return {
      success: true,
      data: {
        authenticated: true,
        userId: 'test-user',
      },
    };
  }

  async isAuthenticated(integrationId: string): Promise<boolean> {
    return integrationId === 'valid-integration';
  }

  async fetchData(options: SyncOptions): Promise<ServiceResult<SyncResult>> {
    const validation = this.validateSyncOptions(options);
    if (!validation.valid) {
      return {
        success: false,
        error: validation.errors?.join(', '),
      };
    }

    const result = this.createSyncResult(
      [{ id: '1', data: 'test' }],
      false,
      undefined,
      { query: options.query }
    );

    return {
      success: true,
      data: result,
    };
  }

  async extractContacts(data: any[]): Promise<ContactData[]> {
    return data.map((item) => ({
      firstName: item.firstName,
      lastName: item.lastName,
      externalId: item.id,
      source: 'test',
    }));
  }

  async extractInteractions(data: any[]): Promise<InteractionData[]> {
    return data.map((item) => ({
      type: 'email' as const,
      participants: [item.from, item.to],
      timestamp: new Date(item.date),
      externalId: item.id,
      source: 'test',
    }));
  }

  async disconnect(integrationId: string): Promise<ServiceResult<void>> {
    return { success: true };
  }
}

describe('BaseDataConnector', () => {
  let connector: TestConnector;

  beforeEach(() => {
    connector = new TestConnector();
  });

  describe('Validation', () => {
    it('should validate correct configuration', async () => {
      const result = await connector.validate({
        connectorName: 'test',
        credentials: {
          client_id: 'test-id',
          client_secret: 'test-secret',
        },
      });

      expect(result.valid).toBe(true);
      expect(result.errors).toBeUndefined();
    });

    it('should fail validation for missing required credentials', async () => {
      const result = await connector.validate({
        connectorName: 'test',
        credentials: {
          client_id: 'test-id',
          // Missing client_secret
        },
      });

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Missing required credential: client_secret');
    });

    it('should fail validation for empty credentials', async () => {
      const result = await connector.validate({
        connectorName: 'test',
        credentials: {
          client_id: '',
          client_secret: 'test-secret',
        },
      });

      expect(result.valid).toBe(false);
      expect(result.errors).toContain("Credential 'client_id' is empty");
    });

    it('should warn about unexpected credentials', async () => {
      const result = await connector.validate({
        connectorName: 'test',
        credentials: {
          client_id: 'test-id',
          client_secret: 'test-secret',
          unexpected_field: 'value',
        },
      });

      expect(result.valid).toBe(true);
      expect(result.warnings).toContain('Unexpected credential: unexpected_field');
    });

    it('should fail validation for connector name mismatch', async () => {
      const result = await connector.validate({
        connectorName: 'wrong-name',
        credentials: {
          client_id: 'test-id',
          client_secret: 'test-secret',
        },
      });

      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        "Connector name mismatch: expected 'test', got 'wrong-name'"
      );
    });
  });

  describe('Connection Testing', () => {
    it('should test connection successfully', async () => {
      const result = await connector.testConnection('valid-integration');

      expect(result.success).toBe(true);
      expect(result.data?.healthy).toBe(true);
      expect(result.data?.message).toBe('Connection successful');
      expect(result.data?.responseTime).toBeGreaterThanOrEqual(0);
    });

    it('should fail connection test when not authenticated', async () => {
      const result = await connector.testConnection('invalid-integration');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Not authenticated');
      expect(result.data?.healthy).toBe(false);
    });
  });

  describe('Rate Limiting', () => {
    it('should return default rate limit info', async () => {
      const result = await connector.getRateLimitInfo('test-integration');

      expect(result.success).toBe(true);
      expect(result.data?.remaining).toBe(Infinity);
      expect(result.data?.limit).toBe(Infinity);
      expect(result.data?.resetAt).toBeInstanceOf(Date);
    });
  });

  describe('Sync Options Validation', () => {
    it('should validate correct sync options', async () => {
      const result = await connector.fetchData({
        integrationId: 'test-integration',
        limit: 100,
      });

      expect(result.success).toBe(true);
    });

    it('should fail validation for missing integration ID', async () => {
      const result = await connector.fetchData({
        integrationId: '',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Integration ID is required');
    });

    it('should fail validation for invalid limit', async () => {
      const result = await connector.fetchData({
        integrationId: 'test-integration',
        limit: -1,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Limit must be greater than 0');
    });

    it('should fail validation for future since date', async () => {
      const futureDate = new Date(Date.now() + 86400000); // Tomorrow
      const result = await connector.fetchData({
        integrationId: 'test-integration',
        since: futureDate,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Since date cannot be in the future');
    });
  });

  describe('Helper Methods', () => {
    it('should create sync result correctly', async () => {
      const result = await connector.fetchData({
        integrationId: 'test-integration',
      });

      expect(result.success).toBe(true);
      expect(result.data?.items).toHaveLength(1);
      expect(result.data?.itemCount).toBe(1);
      expect(result.data?.hasMore).toBe(false);
      expect(result.data?.syncedAt).toBeInstanceOf(Date);
    });

    it('should extract contacts correctly', async () => {
      const contacts = await connector.extractContacts([
        { id: '1', firstName: 'John', lastName: 'Doe' },
        { id: '2', firstName: 'Jane', lastName: 'Smith' },
      ]);

      expect(contacts).toHaveLength(2);
      expect(contacts[0].firstName).toBe('John');
      expect(contacts[0].lastName).toBe('Doe');
      expect(contacts[0].externalId).toBe('1');
      expect(contacts[0].source).toBe('test');
    });

    it('should extract interactions correctly', async () => {
      const interactions = await connector.extractInteractions([
        {
          id: '1',
          from: 'user1',
          to: 'user2',
          date: '2025-01-01T00:00:00Z',
        },
      ]);

      expect(interactions).toHaveLength(1);
      expect(interactions[0].type).toBe('email');
      expect(interactions[0].participants).toEqual(['user1', 'user2']);
      expect(interactions[0].timestamp).toBeInstanceOf(Date);
      expect(interactions[0].externalId).toBe('1');
    });
  });
});
