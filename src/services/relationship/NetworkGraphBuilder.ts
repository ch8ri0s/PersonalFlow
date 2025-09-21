import { BaseService } from '../BaseService';
import { DatabaseService, ServiceResult } from '../../types/services';
import { Contact } from '../../types/database';
import { logger } from '../../utils/logger';
import { INetworkGraphBuilder } from './interfaces/INetworkGraphBuilder';
import {
  NetworkGraphOptions,
  NetworkGraph,
  NetworkGraphNode,
  NetworkGraphEdge,
  RelationshipStrengthData,
  InfluentialContactsOptions,
  InfluentialContact,
  BridgeContactsOptions,
  BridgeContact
} from './types';

export class NetworkGraphBuilder extends BaseService implements INetworkGraphBuilder {
  constructor(db: DatabaseService) {
    super('NetworkGraphBuilder', db);
  }

  protected async initializeService(): Promise<void> {
    logger.info('NetworkGraphBuilder initialized');
  }

  protected async withErrorHandling<T>(
    operation: () => Promise<T>,
    methodName: string
  ): Promise<ServiceResult<T>> {
    try {
      const result = await operation();
      return { success: true, data: result };
    } catch (error) {
      logger.error(`Error in ${methodName}:`, { error: String(error) });
      return { success: false, error: `Failed in ${methodName}` };
    }
  }

  async getNetworkGraph(options?: NetworkGraphOptions): Promise<ServiceResult<NetworkGraph>> {
    return this.withErrorHandling(async () => {
      const { contactId, depth = 2, includeCompanies = true, minStrength = 0.1 } = options || {};

      const nodes: NetworkGraphNode[] = [];
      const edges: NetworkGraphEdge[] = [];
      const processedContacts = new Set<string>();

      // Start with specified contact or get all contacts
      let startingContacts: any[] = [];
      if (contactId) {
        const contact = await this.db!.dbGet('SELECT * FROM contacts WHERE id = ?', [contactId]);
        if (contact) {
          startingContacts = [contact];
        }
      } else {
        startingContacts = await this.db!.dbAll('SELECT * FROM contacts LIMIT 100');
      }

      // Build network graph
      for (const contact of startingContacts) {
        if (!processedContacts.has(contact.id)) {
          nodes.push({
            id: contact.id,
            name: `${contact.first_name} ${contact.last_name}`,
            type: 'contact',
            properties: {
              email: contact.email,
              organization: contact.organization
            }
          });
          processedContacts.add(contact.id);
        }

        // Get relationships for this contact
        const relationships = await this.db!.dbAll(
          'SELECT * FROM relationship_analyses WHERE contact_id = ?',
          [contact.id]
        );

        for (const rel of relationships) {
          if (rel.relationship_score >= minStrength && !processedContacts.has(rel.contact_id)) {
            // Add related contact as node
            const relatedContact = await this.db!.dbGet('SELECT * FROM contacts WHERE id = ?', [rel.contact_id]);
            if (relatedContact) {
              nodes.push({
                id: relatedContact.id,
                name: `${relatedContact.first_name} ${relatedContact.last_name}`,
                type: 'contact',
                properties: {
                  email: relatedContact.email,
                  organization: relatedContact.organization
                }
              });
              processedContacts.add(relatedContact.id);

              // Add edge
              edges.push({
                source: contact.id,
                target: relatedContact.id,
                strength: rel.relationship_score,
                type: 'relationship',
                properties: {
                  label: rel.relationship_label,
                  lastContacted: rel.last_contacted
                }
              });
            }
          }
        }

        // Add company connections if requested
        if (includeCompanies && contact.organization) {
          const companyId = `company_${contact.organization}`;

          // Add company node if not already added
          const existingCompanyNode = nodes.find(n => n.id === companyId);
          if (!existingCompanyNode) {
            nodes.push({
              id: companyId,
              name: contact.organization,
              type: 'company',
              properties: {
                domain: contact.organization
              }
            });
          }

          // Add edge between contact and company
          edges.push({
            source: contact.id,
            target: companyId,
            strength: 0.8,
            type: 'employment',
            properties: {
              role: contact.job_title || 'Unknown'
            }
          });
        }
      }

      const networkGraph: NetworkGraph = {
        nodes,
        edges,
        metadata: {
          totalNodes: nodes.length,
          totalEdges: edges.length,
          centerNode: contactId
        }
      };

      return networkGraph;
    }, 'getNetworkGraph');
  }

  async calculateRelationshipStrength(
    contactId1: string,
    contactId2: string
  ): Promise<ServiceResult<RelationshipStrengthData>> {
    return this.withErrorHandling(async () => {
      // Get interaction data between contacts
      const interactions = await this.db!.dbAll(
        `SELECT * FROM interactions
         WHERE (contact_id = ? OR contact_id = ?)
         AND JSON_EXTRACT(metadata, '$.related_contact') IN (?, ?)
         ORDER BY occurred_at DESC`,
        [contactId1, contactId2, contactId1, contactId2]
      );

      let strength = 0;
      const factors: Array<{ factor: string; weight: number; description: string }> = [];

      // Communication frequency factor (0-0.4)
      const communicationFactor = Math.min(0.4, interactions.length * 0.02);
      strength += communicationFactor;
      factors.push({
        factor: 'Communication Frequency',
        weight: communicationFactor,
        description: `${interactions.length} recorded interactions`
      });

      // Recent interaction factor (0-0.3)
      if (interactions.length > 0) {
        const lastInteraction = interactions[0];
        const daysSince = Math.floor((Date.now() / 1000 - lastInteraction.occurred_at) / (24 * 3600));
        const recencyFactor = Math.max(0, 0.3 - daysSince * 0.01);
        strength += recencyFactor;
        factors.push({
          factor: 'Recent Interaction',
          weight: recencyFactor,
          description: `Last interaction ${daysSince} days ago`
        });
      }

      // Shared organization factor (0-0.2)
      const contact1 = await this.db!.dbGet('SELECT organization FROM contacts WHERE id = ?', [contactId1]) as any;
      const contact2 = await this.db!.dbGet('SELECT organization FROM contacts WHERE id = ?', [contactId2]) as any;

      if (contact1?.organization && contact1.organization === contact2?.organization) {
        strength += 0.2;
        factors.push({
          factor: 'Same Organization',
          weight: 0.2,
          description: `Both work at ${contact1.organization}`
        });
      }

      // Meeting factor (0-0.1)
      const meetings = interactions.filter(i => i.type === 'meeting' || i.type === 'video_call');
      if (meetings.length > 0) {
        const meetingFactor = Math.min(0.1, meetings.length * 0.02);
        strength += meetingFactor;
        factors.push({
          factor: 'Meetings',
          weight: meetingFactor,
          description: `${meetings.length} meetings/calls`
        });
      }

      // Normalize strength to 0-1
      strength = Math.min(1, Math.max(0, strength));

      // Confidence based on data availability
      const confidence = Math.min(1, 0.5 + interactions.length * 0.05);

      return {
        strength,
        factors,
        confidence
      };
    }, 'calculateRelationshipStrength');
  }

  async getInfluentialContacts(
    options?: InfluentialContactsOptions
  ): Promise<ServiceResult<InfluentialContact[]>> {
    return this.withErrorHandling(async () => {
      const { limit = 10, metric = 'degree', includeMetrics = true } = options || {};

      // Get all contacts with relationship data
      const contacts = await this.db!.dbAll(`
        SELECT c.*, COUNT(r.id) as relationship_count
        FROM contacts c
        LEFT JOIN relationships r ON (r.from_contact_id = c.id OR r.to_contact_id = c.id)
        GROUP BY c.id
        ORDER BY relationship_count DESC
        LIMIT ?
      `, [limit * 2]) as any[]; // Get more than needed for filtering

      const influentialContacts: InfluentialContact[] = [];

      for (const contact of contacts) {
        let influenceScore = 0;

        // Calculate influence based on selected metric
        switch (metric) {
          case 'degree':
            // Simple degree centrality
            influenceScore = contact.relationship_count / 100;
            break;
          case 'betweenness':
            // Simplified betweenness (would need graph algorithm for accuracy)
            influenceScore = contact.relationship_count * 0.01;
            break;
          case 'closeness':
            // Simplified closeness (would need graph algorithm for accuracy)
            influenceScore = 1 / (1 + Math.exp(-contact.relationship_count * 0.1));
            break;
          case 'pagerank':
            // Simplified PageRank (would need iterative algorithm for accuracy)
            influenceScore = 0.15 + 0.85 * (contact.relationship_count / 50);
            break;
        }

        if (influenceScore > 0.1) { // Only include contacts with meaningful influence
          influentialContacts.push({
            contact: contact as Contact,
            influenceScore: Math.min(1, influenceScore),
            metric,
            connections: contact.relationship_count,
            properties: includeMetrics ? {
              organization: contact.organization,
              jobTitle: contact.job_title
            } : undefined
          });
        }
      }

      // Sort by influence score and limit
      influentialContacts.sort((a, b) => b.influenceScore - a.influenceScore);
      return influentialContacts.slice(0, limit);
    }, 'getInfluentialContacts');
  }

  async getBridgeContacts(
    options?: BridgeContactsOptions
  ): Promise<ServiceResult<BridgeContact[]>> {
    return this.withErrorHandling(async () => {
      const { limit = 10, minBridgeScore = 0.3 } = options || {};

      // Get contacts with diverse connections
      const contacts = await this.db!.dbAll(`
        SELECT c.*, COUNT(DISTINCT r.to_contact_id) as connection_count
        FROM contacts c
        LEFT JOIN relationships r ON r.from_contact_id = c.id
        GROUP BY c.id
        HAVING connection_count > 0
        ORDER BY connection_count DESC
        LIMIT ?
      `, [limit * 3]) as any[];

      const bridgeContacts: BridgeContact[] = [];

      for (const contact of contacts) {
        // Get the organizations of connected contacts
        const connectedOrgs = await this.db!.dbAll(`
          SELECT DISTINCT c2.organization
          FROM relationships r
          JOIN contacts c2 ON r.to_contact_id = c2.id
          WHERE r.from_contact_id = ?
          AND c2.organization IS NOT NULL
        `, [contact.id]) as any[];

        // Calculate bridge score based on diversity of connections
        const orgGroups = new Set<string>();
        const relationships = await this.db!.dbAll(
          'SELECT * FROM relationships WHERE from_contact_id = ?',
          [contact.id]
        ) as any[];

        for (const rel of relationships) {
          const relContact = await this.db!.dbGet('SELECT organization FROM contacts WHERE id = ?', [rel.to_contact_id]) as any;
          if (relContact?.organization) {
            orgGroups.add(relContact.organization);
          }
        }

        const bridgeScore = orgGroups.size > 1
          ? Math.min(1, orgGroups.size * 0.2 + contact.connection_count * 0.01)
          : 0;

        if (bridgeScore >= minBridgeScore) {
          bridgeContacts.push({
            contact: contact as Contact,
            bridgeScore,
            connectedGroups: Array.from(orgGroups),
            bridgeConnections: contact.connection_count
          });
        }
      }

      // Sort by bridge score and limit
      bridgeContacts.sort((a, b) => b.bridgeScore - a.bridgeScore);
      return bridgeContacts.slice(0, limit);
    }, 'getBridgeContacts');
  }

  async calculateNetworkMetrics(contactId: string): Promise<ServiceResult<{
    degree: number;
    betweenness: number;
    closeness: number;
    pagerank: number;
  }>> {
    return this.withErrorHandling(async () => {
      // Get direct connections (degree)
      const connections = await this.db!.dbGet(`
        SELECT COUNT(*) as count
        FROM relationships
        WHERE from_contact_id = ? OR to_contact_id = ?
      `, [contactId, contactId]) as any;

      const degree = connections?.count || 0;

      // Simplified metrics (would need graph algorithms for accuracy)
      const betweenness = degree * 0.1; // Simplified
      const closeness = 1 / (1 + Math.exp(-degree * 0.1)); // Sigmoid normalization
      const pagerank = 0.15 + 0.85 * (degree / 50); // Simplified PageRank

      return {
        degree,
        betweenness: Math.min(1, betweenness),
        closeness,
        pagerank: Math.min(1, pagerank)
      };
    }, 'calculateNetworkMetrics');
  }

  async findCommunities(): Promise<ServiceResult<Array<{
    id: string;
    members: string[];
    density: number;
  }>>> {
    return this.withErrorHandling(async () => {
      // Simplified community detection - group by organization
      const organizations = await this.db!.dbAll(`
        SELECT DISTINCT organization
        FROM contacts
        WHERE organization IS NOT NULL
      `) as any[];

      const communities: Array<{
        id: string;
        members: string[];
        density: number;
      }> = [];

      for (const org of organizations) {
        const members = await this.db!.dbAll(`
          SELECT id FROM contacts WHERE organization = ?
        `, [org.organization]) as any[];

        if (members.length > 1) {
          const memberIds = members.map((m: any) => m.id);

          // Calculate density (connections within community / possible connections)
          const internalConnections = await this.db!.dbGet(`
            SELECT COUNT(*) as count
            FROM relationships
            WHERE from_contact_id IN (${memberIds.map(() => '?').join(',')})
            AND to_contact_id IN (${memberIds.map(() => '?').join(',')})
          `, [...memberIds, ...memberIds]) as any;

          const possibleConnections = memberIds.length * (memberIds.length - 1) / 2;
          const density = possibleConnections > 0
            ? (internalConnections?.count || 0) / possibleConnections
            : 0;

          communities.push({
            id: `org_${org.organization}`,
            members: memberIds,
            density
          });
        }
      }

      return communities;
    }, 'findCommunities');
  }
}