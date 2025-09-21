import { ServiceResult } from '../../../types/services';
import {
  CommunicationStats,
  FrequencyOptions,
  FrequencyData,
  TimelineOptions,
  TimelineData,
  ContactHistoryBlock
} from '../types';

export interface ICommunicationStatsCalculator {
  extractCommunicationStats(contactId: string): Promise<CommunicationStats>;
  getInteractionFrequency(options?: FrequencyOptions): Promise<ServiceResult<FrequencyData>>;
  getInteractionTimeline(contactId: string, options?: TimelineOptions): Promise<ServiceResult<TimelineData[]>>;
  getContactHistory(contactId: string): Promise<ContactHistoryBlock[]>;
  calculateAverageResponseTime(contactId: string): Promise<number | undefined>;
  calculateCommunicationFrequency(contactId: string, periodDays?: number): Promise<number>;
  getLastContactDaysAgo(contactId: string): Promise<number>;
}