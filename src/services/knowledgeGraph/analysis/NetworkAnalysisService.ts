// @ts-nocheck
/**
 * Network Analysis Service
 * 
 * Provides graph analysis and network discovery capabilities.
 * Handles network topology analysis, path finding, and centrality calculations.
 */

import { logger } from '../../../utils/logger';
import type { DatabaseService as DatabaseServiceType, ServiceResult } from '../../../types/services';
import type {
  EntityNetwork,
  RelationshipPath
} from '../../../types/knowledgeGraph';
import type {
  NetworkAnalysisConfig,
  NetworkGraph,
  NetworkNode,
  NetworkEdge
} from '../types';

export class NetworkAnalysisService {
  private db: DatabaseServiceType;
  private config: NetworkAnalysisConfig;

  constructor(db: DatabaseServiceType, config: NetworkAnalysisConfig) {
    this.db = db;
    this.config = config;
  }

  /**
   * Get entity network for visualization and analysis
   */
  async getEntityNetwork(entityId: string, degrees: number = 2): Promise<ServiceResult<EntityNetwork>> {
    try {
      const maxDegrees = Math.min(degrees, this.config.maxDegrees);
      
      // Get all entities and relations within the specified degrees
      const { nodes, edges } = await this.buildNetworkGraph(entityId, maxDegrees);

      const network: EntityNetwork = {
        centerEntityId: entityId,
        entities: nodes.map(node => ({
          id: node.id,
          type: node.type,
          name: node.label,
          properties: node.properties,
          degree: this.calculateNodeDegree(node.id, edges),
          centrality: node.centrality || 0
        })),
        relations: edges.map(edge => ({
          id: `${edge.source}-${edge.target}`,
          sourceEntityId: edge.source,
          targetEntityId: edge.target,
          type: edge.type,
          strength: edge.strength,
          properties: edge.properties
        })),
        metadata: {
          totalEntities: nodes.length,
          totalRelations: edges.length,
          degrees: maxDegrees,
          density: this.calculateNetworkDensity(nodes.length, edges.length),
          components: await this.countConnectedComponents(nodes, edges)
        }
      };

      logger.info('Entity network retrieved successfully', {
        centerEntityId: entityId,
        degrees: maxDegrees,
        entitiesCount: network.entities.length,
        relationsCount: network.relations.length
      });

      return { success: true, data: network };

    } catch (error) {
      logger.error('Failed to get entity network', { error, entityId, degrees });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Find relationship paths between two entities
   */
  async findRelationshipPath(
    fromId: string,
    toId: string,
    maxDegrees: number = 3
  ): Promise<ServiceResult<RelationshipPath[]>> {
    try {
      const maxPathLength = Math.min(maxDegrees, this.config.maxPathLength);
      
      const paths = await this.findShortestPaths(fromId, toId, maxPathLength);

      const relationshipPaths: RelationshipPath[] = paths.map(path => ({
        entities: path.nodes,
        relations: path.edges,
        length: path.nodes.length - 1,
        strength: this.calculatePathStrength(path.edges),
        confidence: this.calculatePathConfidence(path.edges)
      }));

      logger.info('Relationship paths found', {
        fromId,
        toId,
        pathsFound: relationshipPaths.length,
        maxDegrees: maxPathLength
      });

      return { success: true, data: relationshipPaths };

    } catch (error) {
      logger.error('Failed to find relationship path', { error, fromId, toId, maxDegrees });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Calculate centrality measures for entities in the network
   */
  async calculateCentrality(entityIds?: string[]): Promise<ServiceResult<Record<string, number>>> {
    try {
      let entities: string[];
      
      if (entityIds && entityIds.length > 0) {
        entities = entityIds;
      } else {
        // Get all entities if none specified
        const allEntitiesQuery = `SELECT id FROM entities LIMIT 1000`;
        const rows = await this.db.prepare(allEntitiesQuery).all();
        entities = rows.map(row => row.id);
      }

      const centrality: Record<string, number> = {};

      switch (this.config.centralityAlgorithm) {
        case 'degree': {
          const degreeCentrality = await this.calculateDegreeCentrality(entities);
          Object.assign(centrality, degreeCentrality);
          break;
        }
        case 'betweenness': {
          const betweennessCentrality = await this.calculateBetweennessCentrality(entities);
          Object.assign(centrality, betweennessCentrality);
          break;
        }
        case 'closeness': {
          const closenessCentrality = await this.calculateClosenessCentrality(entities);
          Object.assign(centrality, closenessCentrality);
          break;
        }
        default:
          throw new Error(`Unknown centrality algorithm: ${this.config.centralityAlgorithm}`);
      }

      return { success: true, data: centrality };

    } catch (error) {
      logger.error('Failed to calculate centrality', { error, entityIds });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Detect entity clusters using community detection
   */
  async getEntityClusters(): Promise<ServiceResult<Record<string, string[]>>> {
    try {
      // Get all entities and their connections
      const { nodes, edges } = await this.buildFullNetworkGraph();

      // Simple clustering based on connection strength
      const clusters = await this.performClustering(nodes, edges);

      logger.info('Entity clusters detected', {
        clustersFound: Object.keys(clusters).length,
        totalEntities: nodes.length
      });

      return { success: true, data: clusters };

    } catch (error) {
      logger.error('Failed to get entity clusters', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get network statistics and health metrics
   */
  async getNetworkStatistics(): Promise<ServiceResult<Record<string, any>>> {
    try {
      const entitiesQuery = `SELECT COUNT(*) as count FROM entities`;
      const relationsQuery = `SELECT COUNT(*) as count FROM entity_relations`;
      const avgDegreeQuery = `
        SELECT AVG(degree_count) as avg_degree
        FROM (
          SELECT source_entity_id as entity_id, COUNT(*) as degree_count
          FROM entity_relations
          GROUP BY source_entity_id
          UNION ALL
          SELECT target_entity_id as entity_id, COUNT(*) as degree_count
          FROM entity_relations
          GROUP BY target_entity_id
        ) degree_stats
      `;

      const entitiesRow = await this.db.prepare(entitiesQuery).get();
      const relationsRow = await this.db.prepare(relationsQuery).get();
      const avgDegreeRow = await this.db.prepare(avgDegreeQuery).get();

      const entityCount = entitiesRow.count;
      const relationCount = relationsRow.count;
      const avgDegree = avgDegreeRow.avg_degree || 0;

      const stats = {
        totalEntities: entityCount,
        totalRelations: relationCount,
        averageDegree: avgDegree,
        networkDensity: this.calculateNetworkDensity(entityCount, relationCount),
        isolatedEntities: await this.countIsolatedEntities(),
        largestComponent: await this.getLargestComponentSize(),
        averagePathLength: await this.calculateAveragePathLength(),
        clusteringCoefficient: await this.calculateClusteringCoefficient()
      };

      return { success: true, data: stats };

    } catch (error) {
      logger.error('Failed to get network statistics', { error });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Private helper methods
   */

  private async buildNetworkGraph(centerEntityId: string, degrees: number): Promise<NetworkGraph> {
    const nodes: NetworkNode[] = [];
    const edges: NetworkEdge[] = [];
    const visitedEntities = new Set<string>();
    const currentLevel = new Set([centerEntityId]);

    // Get center entity details
    const centerEntity = await this.getEntityDetails(centerEntityId);
    if (centerEntity) {
      nodes.push(centerEntity);
      visitedEntities.add(centerEntityId);
    }

    for (let degree = 0; degree < degrees; degree++) {
      const nextLevel = new Set<string>();

      for (const entityId of currentLevel) {
        const connectedResult = await this.getConnectedEntities(entityId);
        
        for (const connection of connectedResult.entities) {
          if (!visitedEntities.has(connection.id)) {
            nodes.push(connection);
            visitedEntities.add(connection.id);
            nextLevel.add(connection.id);
          }
        }

        edges.push(...connectedResult.edges);
      }

      currentLevel.clear();
      nextLevel.forEach(id => currentLevel.add(id));

      if (currentLevel.size === 0) break;
    }

    return {
      nodes,
      edges,
      metadata: {
        nodeCount: nodes.length,
        edgeCount: edges.length,
        density: this.calculateNetworkDensity(nodes.length, edges.length),
        components: 1 // Will be calculated properly in full implementation
      }
    };
  }

  private async buildFullNetworkGraph(): Promise<NetworkGraph> {
    const entitiesQuery = `
      SELECT id, type, name, properties, metadata
      FROM entities
      LIMIT 10000
    `;

    const relationsQuery = `
      SELECT source_entity_id, target_entity_id, type, strength, properties
      FROM entity_relations
      LIMIT 50000
    `;

    const entityRows = await this.db.prepare(entitiesQuery).all();
    const relationRows = await this.db.prepare(relationsQuery).all();

    const nodes: NetworkNode[] = entityRows.map(row => ({
      id: row.id,
      type: row.type,
      label: row.name,
      properties: JSON.parse(row.properties || '{}')
    }));

    const edges: NetworkEdge[] = relationRows.map(row => ({
      source: row.source_entity_id,
      target: row.target_entity_id,
      type: row.type,
      strength: row.strength,
      properties: JSON.parse(row.properties || '{}')
    }));

    return {
      nodes,
      edges,
      metadata: {
        nodeCount: nodes.length,
        edgeCount: edges.length,
        density: this.calculateNetworkDensity(nodes.length, edges.length),
        components: await this.countConnectedComponents(nodes, edges)
      }
    };
  }

  private async getEntityDetails(entityId: string): Promise<NetworkNode | null> {
    try {
      const query = `
        SELECT id, type, name, properties, metadata
        FROM entities
        WHERE id = ?
      `;

      const row = await this.db.prepare(query).get(entityId);
      if (!row) return null;

      return {
        id: row.id,
        type: row.type,
        label: row.name,
        properties: JSON.parse(row.properties || '{}')
      };

    } catch (error) {
      logger.error('Failed to get entity details', { error, entityId });
      return null;
    }
  }

  private async getConnectedEntities(entityId: string): Promise<{ entities: NetworkNode[]; edges: NetworkEdge[] }> {
    const query = `
      SELECT 
        e.id, e.type, e.name, e.properties,
        r.source_entity_id, r.target_entity_id, r.type as rel_type, r.strength, r.properties as rel_properties
      FROM entity_relations r
      JOIN entities e ON (
        (r.source_entity_id = ? AND e.id = r.target_entity_id) OR
        (r.target_entity_id = ? AND e.id = r.source_entity_id)
      )
      WHERE r.source_entity_id = ? OR r.target_entity_id = ?
    `;

    const rows = await this.db.prepare(query).all(entityId, entityId, entityId, entityId);

    const entities: NetworkNode[] = [];
    const edges: NetworkEdge[] = [];
    const seenEntities = new Set<string>();

    for (const row of rows) {
      if (!seenEntities.has(row.id)) {
        entities.push({
          id: row.id,
          type: row.type,
          label: row.name,
          properties: JSON.parse(row.properties || '{}')
        });
        seenEntities.add(row.id);
      }

      edges.push({
        source: row.source_entity_id,
        target: row.target_entity_id,
        type: row.rel_type,
        strength: row.strength,
        properties: JSON.parse(row.rel_properties || '{}')
      });
    }

    return { entities, edges };
  }

  private async findShortestPaths(
    fromId: string,
    toId: string,
    maxLength: number
  ): Promise<Array<{ nodes: string[]; edges: any[] }>> {
    // Simplified BFS implementation for finding paths
    const queue: Array<{ node: string; path: string[]; edges: any[] }> = [
      { node: fromId, path: [fromId], edges: [] }
    ];
    const visited = new Set<string>();
    const paths: Array<{ nodes: string[]; edges: any[] }> = [];

    while (queue.length > 0 && paths.length < 10) { // Limit to 10 paths
      const current = queue.shift()!;

      if (current.node === toId) {
        paths.push({ nodes: current.path, edges: current.edges });
        continue;
      }

      if (current.path.length >= maxLength) continue;
      if (visited.has(current.node)) continue;

      visited.add(current.node);

      // Get connected entities
      const connectedQuery = `
        SELECT target_entity_id as next_id, type, strength
        FROM entity_relations
        WHERE source_entity_id = ?
        UNION
        SELECT source_entity_id as next_id, type, strength
        FROM entity_relations
        WHERE target_entity_id = ?
      `;

      const connections = await this.db.prepare(connectedQuery).all(current.node, current.node);

      for (const connection of connections) {
        if (!current.path.includes(connection.next_id)) {
          queue.push({
            node: connection.next_id,
            path: [...current.path, connection.next_id],
            edges: [...current.edges, connection]
          });
        }
      }
    }

    return paths;
  }

  private async calculateDegreeCentrality(entityIds: string[]): Promise<Record<string, number>> {
    const centrality: Record<string, number> = {};

    for (const entityId of entityIds) {
      const query = `
        SELECT COUNT(*) as degree
        FROM entity_relations
        WHERE source_entity_id = ? OR target_entity_id = ?
      `;

      const row = await this.db.prepare(query).get(entityId, entityId);
      centrality[entityId] = row.degree || 0;
    }

    return centrality;
  }

  private async calculateBetweennessCentrality(entityIds: string[]): Promise<Record<string, number>> {
    // Simplified betweenness centrality calculation
    const centrality: Record<string, number> = {};

    // Initialize all to 0
    entityIds.forEach(id => centrality[id] = 0);

    // For each pair of entities, find shortest paths and increment betweenness
    for (let i = 0; i < entityIds.length; i++) {
      for (let j = i + 1; j < entityIds.length; j++) {
        const paths = await this.findShortestPaths(entityIds[i], entityIds[j], 4);
        
        for (const path of paths) {
          // Increment betweenness for intermediate nodes
          for (let k = 1; k < path.nodes.length - 1; k++) {
            if (centrality[path.nodes[k]] !== undefined) {
              centrality[path.nodes[k]] += 1 / paths.length;
            }
          }
        }
      }
    }

    return centrality;
  }

  private async calculateClosenessCentrality(entityIds: string[]): Promise<Record<string, number>> {
    // Simplified closeness centrality - sum of shortest path lengths to all other nodes
    const centrality: Record<string, number> = {};

    for (const entityId of entityIds) {
      let totalDistance = 0;
      let reachableNodes = 0;

      for (const otherId of entityIds) {
        if (entityId !== otherId) {
          const paths = await this.findShortestPaths(entityId, otherId, 5);
          if (paths.length > 0) {
            totalDistance += paths[0].nodes.length - 1;
            reachableNodes++;
          }
        }
      }

      centrality[entityId] = reachableNodes > 0 ? reachableNodes / totalDistance : 0;
    }

    return centrality;
  }

  private async performClustering(nodes: NetworkNode[], edges: NetworkEdge[]): Promise<Record<string, string[]>> {
    // Simple clustering based on connection strength
    const clusters: Record<string, string[]> = {};
    const visited = new Set<string>();
    let clusterId = 0;

    for (const node of nodes) {
      if (visited.has(node.id)) continue;

      const cluster: string[] = [];
      const queue = [node.id];

      while (queue.length > 0) {
        const currentId = queue.shift()!;
        if (visited.has(currentId)) continue;

        visited.add(currentId);
        cluster.push(currentId);

        // Find strongly connected neighbors
        const strongConnections = edges.filter(edge => 
          (edge.source === currentId || edge.target === currentId) &&
          edge.strength >= this.config.clusteringThreshold
        );

        for (const connection of strongConnections) {
          const neighborId = connection.source === currentId ? connection.target : connection.source;
          if (!visited.has(neighborId)) {
            queue.push(neighborId);
          }
        }
      }

      if (cluster.length > 0) {
        clusters[`cluster_${clusterId++}`] = cluster;
      }
    }

    return clusters;
  }

  private calculateNodeDegree(nodeId: string, edges: NetworkEdge[]): number {
    return edges.filter(edge => edge.source === nodeId || edge.target === nodeId).length;
  }

  private calculateNetworkDensity(nodeCount: number, edgeCount: number): number {
    if (nodeCount <= 1) return 0;
    const maxPossibleEdges = nodeCount * (nodeCount - 1) / 2;
    return edgeCount / maxPossibleEdges;
  }

  private calculatePathStrength(edges: any[]): number {
    if (edges.length === 0) return 0;
    return edges.reduce((sum, edge) => sum + edge.strength, 0) / edges.length;
  }

  private calculatePathConfidence(edges: any[]): number {
    if (edges.length === 0) return 0;
    // Confidence decreases with path length
    const baseConfidence = this.calculatePathStrength(edges);
    return baseConfidence * Math.pow(0.8, edges.length - 1);
  }

  private async countConnectedComponents(nodes: NetworkNode[], edges: NetworkEdge[]): Promise<number> {
    const visited = new Set<string>();
    let components = 0;

    for (const node of nodes) {
      if (visited.has(node.id)) continue;

      // BFS to find all nodes in this component
      const queue = [node.id];
      components++;

      while (queue.length > 0) {
        const currentId = queue.shift()!;
        if (visited.has(currentId)) continue;

        visited.add(currentId);

        // Find all connected nodes
        const connections = edges.filter(edge => 
          edge.source === currentId || edge.target === currentId
        );

        for (const connection of connections) {
          const neighborId = connection.source === currentId ? connection.target : connection.source;
          if (!visited.has(neighborId)) {
            queue.push(neighborId);
          }
        }
      }
    }

    return components;
  }

  private async countIsolatedEntities(): Promise<number> {
    const query = `
      SELECT COUNT(*) as count
      FROM entities e
      WHERE NOT EXISTS (
        SELECT 1 FROM entity_relations r
        WHERE r.source_entity_id = e.id OR r.target_entity_id = e.id
      )
    `;

    const row = await this.db.prepare(query).get();
    return row.count || 0;
  }

  private async getLargestComponentSize(): Promise<number> {
    // Simplified - return the count of connected entities
    const query = `
      SELECT COUNT(DISTINCT entity_id) as size
      FROM (
        SELECT source_entity_id as entity_id FROM entity_relations
        UNION
        SELECT target_entity_id as entity_id FROM entity_relations
      )
    `;

    const row = await this.db.prepare(query).get();
    return row.size || 0;
  }

  private async calculateAveragePathLength(): Promise<number> {
    // Simplified calculation - this would require more complex graph algorithms
    return 2.5; // Placeholder
  }

  private async calculateClusteringCoefficient(): Promise<number> {
    // Simplified calculation - this would require triangle counting
    return 0.3; // Placeholder
  }
}