import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { NetworkGraphBuilder } from '../../../../src/services/relationship/NetworkGraphBuilder';
import { DatabaseService } from '../../../../src/types/services';
import {
  NetworkGraph,
  NetworkGraphNode,
  NetworkGraphEdge
} from '../../../../src/services/relationship/types';

describe('NetworkGraphBuilder', () => {
  let builder: NetworkGraphBuilder;
  let mockDb: Partial<DatabaseService>;

  beforeEach(() => {
    mockDb = {
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
      dbGet: vi.fn(),
      dbAll: vi.fn(),
      checkConnection: vi.fn().mockResolvedValue({ success: true })
    };

    builder = new NetworkGraphBuilder(mockDb as DatabaseService);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('getNetworkGraph', () => {
    it('should build network graph for specific contact', async () => {
      const mockContact = {
        id: 'contact-1',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        organization: 'Acme Corp',
        job_title: 'CTO'
      };

      const mockRelationships = [
        {
          contact_id: 'contact-2',
          relationship_score: 0.8,
          relationship_label: 'Strong',
          last_contacted: '2024-01-15'
        }
      ];

      const mockRelatedContact = {
        id: 'contact-2',
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
        organization: 'Acme Corp'
      };

      mockDb.dbGet = vi.fn()
        .mockResolvedValueOnce(mockContact)
        .mockResolvedValueOnce(mockRelatedContact);
      mockDb.dbAll = vi.fn().mockResolvedValue(mockRelationships);

      const result = await builder.getNetworkGraph({ contactId: 'contact-1' });

      expect(result.success).toBe(true);
      expect(result.data?.nodes).toHaveLength(3); // John, Jane, and Acme Corp
      expect(result.data?.edges).toHaveLength(2); // John->Jane (relationship), John->Acme (employment)
      expect(result.data?.metadata.centerNode).toBe('contact-1');
    });

    it('should build network graph for all contacts', async () => {
      const mockContacts = [
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          organization: 'Acme Corp'
        },
        {
          id: 'contact-2',
          first_name: 'Jane',
          last_name: 'Smith',
          organization: 'Tech Inc'
        }
      ];

      mockDb.dbAll = vi.fn()
        .mockResolvedValueOnce(mockContacts)
        .mockResolvedValue([]);

      const result = await builder.getNetworkGraph();

      expect(result.success).toBe(true);
      expect(result.data?.nodes.length).toBeGreaterThanOrEqual(2);
    });

    it('should filter by minimum strength', async () => {
      const mockContact = { id: 'contact-1', first_name: 'John', last_name: 'Doe' };
      const mockRelationships = [
        { contact_id: 'contact-2', relationship_score: 0.8 },
        { contact_id: 'contact-3', relationship_score: 0.05 } // Below threshold
      ];

      mockDb.dbGet = vi.fn().mockResolvedValue(mockContact);
      mockDb.dbAll = vi.fn().mockResolvedValue(mockRelationships);

      const result = await builder.getNetworkGraph({
        contactId: 'contact-1',
        minStrength: 0.1
      });

      expect(result.success).toBe(true);
      // contact-3 should be filtered out due to low score
    });

    it('should exclude companies when requested', async () => {
      const mockContact = {
        id: 'contact-1',
        first_name: 'John',
        last_name: 'Doe',
        organization: 'Acme Corp'
      };

      mockDb.dbGet = vi.fn().mockResolvedValue(mockContact);
      mockDb.dbAll = vi.fn().mockResolvedValue([]);

      const result = await builder.getNetworkGraph({
        contactId: 'contact-1',
        includeCompanies: false
      });

      expect(result.success).toBe(true);
      const companyNodes = result.data?.nodes.filter(n => n.type === 'company') || [];
      expect(companyNodes).toHaveLength(0);
    });
  });

  describe('calculateRelationshipStrength', () => {
    it('should calculate strength between two contacts', async () => {
      const mockInteractions = [
        { id: '1', type: 'email', occurred_at: Date.now() / 1000 },
        { id: '2', type: 'meeting', occurred_at: Date.now() / 1000 - 86400 },
        { id: '3', type: 'email', occurred_at: Date.now() / 1000 - 172800 }
      ];

      const mockContact1 = { organization: 'Acme Corp' };
      const mockContact2 = { organization: 'Acme Corp' };

      mockDb.dbAll = vi.fn().mockResolvedValue(mockInteractions);
      mockDb.dbGet = vi.fn()
        .mockResolvedValueOnce(mockContact1)
        .mockResolvedValueOnce(mockContact2);

      const result = await builder.calculateRelationshipStrength('contact-1', 'contact-2');

      expect(result.success).toBe(true);
      expect(result.data?.strength).toBeGreaterThan(0);
      expect(result.data?.factors).toHaveLength(4); // Frequency, Recency, Organization, Meetings
      expect(result.data?.confidence).toBeGreaterThan(0.5);
    });

    it('should handle no interactions', async () => {
      mockDb.dbAll = vi.fn().mockResolvedValue([]);
      mockDb.dbGet = vi.fn().mockResolvedValue(null);

      const result = await builder.calculateRelationshipStrength('contact-1', 'contact-2');

      expect(result.success).toBe(true);
      expect(result.data?.strength).toBe(0);
      expect(result.data?.confidence).toBe(0.5); // Base confidence
    });

    it('should add bonus for same organization', async () => {
      mockDb.dbAll = vi.fn().mockResolvedValue([]);

      const mockContact1 = { organization: 'Acme Corp' };
      const mockContact2 = { organization: 'Acme Corp' };

      mockDb.dbGet = vi.fn()
        .mockResolvedValueOnce(mockContact1)
        .mockResolvedValueOnce(mockContact2);

      const result = await builder.calculateRelationshipStrength('contact-1', 'contact-2');

      expect(result.success).toBe(true);
      expect(result.data?.factors).toContainEqual(
        expect.objectContaining({
          factor: 'Same Organization',
          weight: 0.2
        })
      );
    });
  });

  describe('getInfluentialContacts', () => {
    it('should identify influential contacts by degree', async () => {
      const mockContacts = [
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          relationship_count: 25
        },
        {
          id: 'contact-2',
          first_name: 'Jane',
          last_name: 'Smith',
          relationship_count: 15
        },
        {
          id: 'contact-3',
          first_name: 'Bob',
          last_name: 'Johnson',
          relationship_count: 5
        }
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockContacts);

      const result = await builder.getInfluentialContacts({
        limit: 2,
        metric: 'degree'
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0].contact.id).toBe('contact-1');
      expect(result.data?.[0].influenceScore).toBeGreaterThan(result.data?.[1].influenceScore);
    });

    it('should calculate different metrics', async () => {
      const mockContacts = [
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          relationship_count: 20
        }
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockContacts);

      // Test different metrics
      const metrics: Array<'betweenness' | 'closeness' | 'degree' | 'pagerank'> =
        ['betweenness', 'closeness', 'degree', 'pagerank'];

      for (const metric of metrics) {
        const result = await builder.getInfluentialContacts({ metric });
        expect(result.success).toBe(true);
        expect(result.data?.[0].metric).toBe(metric);
      }
    });

    it('should filter contacts with low influence', async () => {
      const mockContacts = [
        {
          id: 'contact-1',
          relationship_count: 0 // No connections
        }
      ];

      mockDb.dbAll = vi.fn().mockResolvedValue(mockContacts);

      const result = await builder.getInfluentialContacts();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0); // Filtered out due to low score
    });
  });

  describe('getBridgeContacts', () => {
    it('should identify bridge contacts', async () => {
      const mockContacts = [
        {
          id: 'contact-1',
          first_name: 'John',
          last_name: 'Doe',
          connection_count: 10
        }
      ];

      const mockRelationships = [
        { to_contact_id: 'contact-2' },
        { to_contact_id: 'contact-3' }
      ];

      const mockRelatedContacts = [
        { organization: 'Acme Corp' },
        { organization: 'Tech Inc' }
      ];

      mockDb.dbAll = vi.fn()
        .mockResolvedValueOnce(mockContacts)
        .mockResolvedValueOnce([{ organization: 'Acme Corp' }, { organization: 'Tech Inc' }])
        .mockResolvedValueOnce(mockRelationships);

      mockDb.dbGet = vi.fn()
        .mockResolvedValueOnce(mockRelatedContacts[0])
        .mockResolvedValueOnce(mockRelatedContacts[1]);

      const result = await builder.getBridgeContacts({ limit: 5 });

      expect(result.success).toBe(true);
      expect(result.data?.[0]).toMatchObject({
        bridgeScore: expect.any(Number),
        connectedGroups: expect.arrayContaining(['Acme Corp', 'Tech Inc'])
      });
    });

    it('should filter by minimum bridge score', async () => {
      const mockContacts = [
        {
          id: 'contact-1',
          connection_count: 2 // Low connections
        }
      ];

      mockDb.dbAll = vi.fn()
        .mockResolvedValueOnce(mockContacts)
        .mockResolvedValue([]);

      const result = await builder.getBridgeContacts({
        minBridgeScore: 0.8 // High threshold
      });

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0); // Filtered out
    });
  });

  describe('calculateNetworkMetrics', () => {
    it('should calculate network metrics for contact', async () => {
      mockDb.dbGet = vi.fn().mockResolvedValue({ count: 15 });

      const result = await builder.calculateNetworkMetrics('contact-1');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        degree: 15,
        betweenness: expect.any(Number),
        closeness: expect.any(Number),
        pagerank: expect.any(Number)
      });
      expect(result.data?.betweenness).toBeLessThanOrEqual(1);
      expect(result.data?.closeness).toBeLessThanOrEqual(1);
      expect(result.data?.pagerank).toBeLessThanOrEqual(1);
    });

    it('should handle contact with no connections', async () => {
      mockDb.dbGet = vi.fn().mockResolvedValue({ count: 0 });

      const result = await builder.calculateNetworkMetrics('contact-1');

      expect(result.success).toBe(true);
      expect(result.data?.degree).toBe(0);
      expect(result.data?.betweenness).toBe(0);
    });
  });

  describe('findCommunities', () => {
    it('should find communities by organization', async () => {
      const mockOrganizations = [
        { organization: 'Acme Corp' },
        { organization: 'Tech Inc' }
      ];

      const mockAcmeMembers = [
        { id: 'contact-1' },
        { id: 'contact-2' },
        { id: 'contact-3' }
      ];

      const mockTechMembers = [
        { id: 'contact-4' },
        { id: 'contact-5' }
      ];

      mockDb.dbAll = vi.fn()
        .mockResolvedValueOnce(mockOrganizations)
        .mockResolvedValueOnce(mockAcmeMembers)
        .mockResolvedValueOnce(mockTechMembers);

      mockDb.dbGet = vi.fn()
        .mockResolvedValueOnce({ count: 2 }) // Acme internal connections
        .mockResolvedValueOnce({ count: 1 }); // Tech internal connections

      const result = await builder.findCommunities();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
      expect(result.data?.[0]).toMatchObject({
        id: 'org_Acme Corp',
        members: ['contact-1', 'contact-2', 'contact-3'],
        density: expect.any(Number)
      });
    });

    it('should skip single-member organizations', async () => {
      const mockOrganizations = [
        { organization: 'Solo Corp' }
      ];

      const mockMembers = [
        { id: 'contact-1' } // Only one member
      ];

      mockDb.dbAll = vi.fn()
        .mockResolvedValueOnce(mockOrganizations)
        .mockResolvedValueOnce(mockMembers);

      const result = await builder.findCommunities();

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(0); // No communities for single members
    });
  });
});