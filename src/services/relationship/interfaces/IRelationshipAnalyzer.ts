import { ServiceResult } from '../../../types/services';
import { Contact } from '../../../types/database';
import {
  RelationshipAnalysis,
  CommunicationStats,
  ContactHistoryBlock,
  Insights
} from '../types';

export interface IRelationshipAnalyzer {
  analyzeContact(contactId: string): Promise<ServiceResult<RelationshipAnalysis>>;
  analyzeBulk(contactIds?: string[], batchSize?: number): Promise<ServiceResult<RelationshipAnalysis[]>>;
  generateLLMAnalysis(
    contact: Contact,
    history: ContactHistoryBlock[],
    stats: CommunicationStats
  ): Promise<ServiceResult<any>>;
  generateInsights(stats: CommunicationStats, llmData: any): Insights;
  getRelationshipLabel(score: number): 'Strong' | 'Moderate' | 'Weak' | 'Inactive';
  buildAnalysisPrompt(
    contact: Contact,
    history: ContactHistoryBlock[],
    stats: CommunicationStats
  ): string;
}