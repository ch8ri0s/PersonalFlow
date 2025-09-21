import { BaseService } from './BaseService';
import { DatabaseService, ServiceResult } from '../types/services';
import { Contact } from '../types/database';
import { logger } from '../utils/logger';
import i18n from '../renderer/src/i18n';

// Import modules and interfaces
import {
  IRelationshipAnalyzer,
  ICommunicationStatsCalculator,
  INetworkGraphBuilder,
  IRelationshipInsightsEngine,
  IRelationshipMetricsStore
} from './relationship/interfaces';

import {
  RelationshipAnalyzer,
  CommunicationStatsCalculator,
  NetworkGraphBuilder,
  RelationshipInsightsEngine,
  RelationshipMetricsStore
} from './relationship';

// Re-export types for backward compatibility
export type {
  RelationshipAnalysis,
  CommunicationStats,
  Insights,
  ContactHistoryBlock,
  DashboardData,
  ActionItem,
  NetworkGraphOptions,
  InfluentialContactsOptions,
  BridgeContactsOptions,
  NetworkGraphNode,
  NetworkGraphEdge,
  NetworkGraph
} from './relationship/types';

import type {
  RelationshipAnalysis,
  DashboardData,
  DashboardMetrics,
  NetworkHealthMetrics,
  InteractionData,
  NetworkGraphOptions,
  NetworkGraph,
  RelationshipStrengthData,
  InfluentialContactsOptions,
  InfluentialContact,
  BridgeContactsOptions,
  BridgeContact,
  TimelineOptions,
  TimelineData,
  FrequencyOptions,
  FrequencyData,
  RecommendationOptions,
  Recommendation,
  SuggestionOptions,
  EngagementSuggestion
} from './relationship/types';

interface ServiceDependencies {
  aiService?: any;
  contactService?: any;
  gmailService?: any;
}

/**
 * RelationshipIntelligenceService - Facade for relationship intelligence functionality
 *
 * This service acts as a facade, delegating to specialized modules:
 * - RelationshipAnalyzer: Core analysis logic
 * - CommunicationStatsCalculator: Communication statistics
 * - NetworkGraphBuilder: Network graph construction
 * - RelationshipInsightsEngine: Insights and recommendations
 * - RelationshipMetricsStore: Data storage and metrics
 */
class RelationshipIntelligenceService extends BaseService {
  private analyzer!: IRelationshipAnalyzer;
  private communicationStats!: ICommunicationStatsCalculator;
  private networkGraph!: INetworkGraphBuilder;
  private insights!: IRelationshipInsightsEngine;
  private metricsStore!: IRelationshipMetricsStore;

  private aiService?: any;
  private contactService?: any;
  private gmailService?: any;

  constructor(db: DatabaseService) {
    super('RelationshipIntelligenceService', db);
    this.initializeModules();
  }

  private initializeModules(): void {
    // Initialize modules with dependencies
    this.metricsStore = new RelationshipMetricsStore(this.db!);
    this.communicationStats = new CommunicationStatsCalculator(this.db!);
    this.networkGraph = new NetworkGraphBuilder(this.db!);

    this.analyzer = new RelationshipAnalyzer(this.db!, {
      communicationStats: this.communicationStats,
      metricsStore: this.metricsStore,
      aiService: this.aiService,
      contactService: this.contactService
    });

    this.insights = new RelationshipInsightsEngine(this.db!, {
      metricsStore: this.metricsStore,
      communicationStats: this.communicationStats
    });
  }

  protected async initializeService(): Promise<void> {
    // Initialize all modules
    await (this.metricsStore as any).initializeService();
    await (this.communicationStats as any).initializeService();
    await (this.networkGraph as any).initializeService();
    await (this.analyzer as any).initializeService();
    await (this.insights as any).initializeService();

    logger.info('RelationshipIntelligenceService initialized');
  }

  setServices(services: ServiceDependencies): void {
    this.aiService = services.aiService;
    this.contactService = services.contactService;
    this.gmailService = services.gmailService;

    // Update analyzer with services
    (this.analyzer as RelationshipAnalyzer).setServices({
      aiService: services.aiService,
      contactService: services.contactService
    });
  }

  // =================== Analysis Methods (delegated to RelationshipAnalyzer) ===================

  async analyzeContact(contactId: string): Promise<ServiceResult<RelationshipAnalysis>> {
    return this.analyzer.analyzeContact(contactId);
  }

  async analyzeBulk(contactIds?: string[], batchSize: number = 10): Promise<ServiceResult<RelationshipAnalysis[]>> {
    return this.analyzer.analyzeBulk(contactIds, batchSize);
  }

  // =================== Metrics & Dashboard (delegated to RelationshipMetricsStore) ===================

  async getAnalysis(contactId: string): Promise<ServiceResult<RelationshipAnalysis | null>> {
    return this.metricsStore.getAnalysis(contactId);
  }

  async getDashboard(): Promise<ServiceResult<DashboardData>> {
    return this.metricsStore.getDashboard();
  }

  async getDashboardMetrics(): Promise<ServiceResult<DashboardMetrics>> {
    return this.metricsStore.getDashboardMetrics();
  }

  async getNetworkHealthMetrics(): Promise<ServiceResult<NetworkHealthMetrics>> {
    return this.metricsStore.getNetworkHealthMetrics();
  }

  async updateRelationshipMetadata(relationshipId: string, metadata: any): Promise<ServiceResult<any>> {
    return this.metricsStore.updateRelationshipMetadata(relationshipId, metadata);
  }

  async recordInteraction(data: InteractionData): Promise<ServiceResult<any>> {
    return this.metricsStore.recordInteraction(data);
  }

  // =================== Network Analysis (delegated to NetworkGraphBuilder) ===================

  async getNetworkGraph(options?: NetworkGraphOptions): Promise<ServiceResult<NetworkGraph>> {
    return this.networkGraph.getNetworkGraph(options);
  }

  async calculateRelationshipStrength(
    contactId1: string,
    contactId2: string
  ): Promise<ServiceResult<RelationshipStrengthData>> {
    return this.networkGraph.calculateRelationshipStrength(contactId1, contactId2);
  }

  async getInfluentialContacts(
    options?: InfluentialContactsOptions
  ): Promise<ServiceResult<InfluentialContact[]>> {
    return this.networkGraph.getInfluentialContacts(options);
  }

  async getBridgeContacts(options?: BridgeContactsOptions): Promise<ServiceResult<BridgeContact[]>> {
    return this.networkGraph.getBridgeContacts(options);
  }

  // =================== Communication Stats (delegated to CommunicationStatsCalculator) ===================

  async getInteractionTimeline(
    contactId: string,
    options?: TimelineOptions
  ): Promise<ServiceResult<TimelineData[]>> {
    return this.communicationStats.getInteractionTimeline(contactId, options);
  }

  async getInteractionFrequency(options?: FrequencyOptions): Promise<ServiceResult<FrequencyData>> {
    return this.communicationStats.getInteractionFrequency(options);
  }

  // =================== Insights & Recommendations (delegated to RelationshipInsightsEngine) ===================

  async getConnectionRecommendations(
    contactId: string,
    options?: RecommendationOptions
  ): Promise<ServiceResult<Recommendation[]>> {
    return this.insights.getConnectionRecommendations(contactId, options);
  }

  async getEngagementSuggestions(
    options?: SuggestionOptions
  ): Promise<ServiceResult<EngagementSuggestion[]>> {
    return this.insights.getEngagementSuggestions(options);
  }

  // =================== Private Helper Methods (for backward compatibility) ===================

  private async extractCommunicationStats(contactId: string) {
    return this.communicationStats.extractCommunicationStats(contactId);
  }

  private async getContactHistory(contactId: string) {
    return this.communicationStats.getContactHistory(contactId);
  }

  private async generateLLMAnalysis(contact: Contact, history: any[], stats: any) {
    return this.analyzer.generateLLMAnalysis(contact, history, stats);
  }

  private buildAnalysisPrompt(contact: Contact, history: any[], stats: any) {
    return this.analyzer.buildAnalysisPrompt(contact, history, stats);
  }

  private generateInsights(stats: any, llmData: any) {
    return this.analyzer.generateInsights(stats, llmData);
  }

  private async storeAnalysis(analysis: RelationshipAnalysis) {
    return this.metricsStore.storeAnalysis(analysis);
  }

  private getLocalizedRelationshipLabel(score: number) {
    return this.analyzer.getRelationshipLabel(score);
  }

  // =================== Cleanup ===================

  async shutdown(): Promise<void> {
    // Shutdown all modules
    const shutdownPromises = [
      (this.metricsStore as any).shutdown?.(),
      (this.communicationStats as any).shutdown?.(),
      (this.networkGraph as any).shutdown?.(),
      (this.analyzer as any).shutdown?.(),
      (this.insights as any).shutdown?.()
    ];

    await Promise.all(shutdownPromises.filter(Boolean));
    await super.shutdown();
  }
}

export { RelationshipIntelligenceService };