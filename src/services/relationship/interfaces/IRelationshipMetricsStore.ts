import { ServiceResult } from '../../../types/services';
import {
  RelationshipAnalysis,
  DashboardData,
  DashboardMetrics,
  NetworkHealthMetrics,
  InteractionData
} from '../types';

export interface IRelationshipMetricsStore {
  storeAnalysis(analysis: RelationshipAnalysis): Promise<ServiceResult<void>>;
  getAnalysis(contactId: string): Promise<ServiceResult<RelationshipAnalysis | null>>;
  getAllAnalyses(limit?: number): Promise<ServiceResult<RelationshipAnalysis[]>>;
  updateRelationshipMetadata(relationshipId: string, metadata: any): Promise<ServiceResult<any>>;
  getDashboard(): Promise<ServiceResult<DashboardData>>;
  getDashboardMetrics(): Promise<ServiceResult<DashboardMetrics>>;
  getNetworkHealthMetrics(): Promise<ServiceResult<NetworkHealthMetrics>>;
  recordInteraction(data: InteractionData): Promise<ServiceResult<any>>;
  getInteractionsByContact(contactId: string, limit?: number): Promise<ServiceResult<any[]>>;
  deleteAnalysis(analysisId: string): Promise<ServiceResult<void>>;
}