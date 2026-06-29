// SPDX-License-Identifier: EUPL-1.2
/**
 * Third-party / integration and auxiliary service type definitions.
 */
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { BaseService } from './base.types';

// LinkedIn scraper service types
export interface LinkedInScraperService extends Omit<
  BaseService,
  'initialize'
> {
  initialize(): Promise<ServiceResult<boolean>>;
  setCredentials(
    email: string,
    password: string
  ): Promise<ServiceResult<boolean>>;
  login(): Promise<ServiceResult<boolean>>;
  scrapeProfile(
    query: string,
    showBrowser?: boolean,
    debugCallback?: (debugInfo: any) => void
  ): Promise<ServiceResult<Record<string, any>>>;
  scrapeCompany(
    companyUrl: string
  ): Promise<ServiceResult<Record<string, unknown>>>;
  logout(): Promise<ServiceResult<void>>;
  shutdown(): Promise<void>;
  isInitialized: boolean;
  getCredentials(): Promise<ServiceResult<Record<string, unknown>>>;
  testBrowserVisibility(): Promise<ServiceResult<boolean>>;
}

// Payment service types
export interface PaymentService extends BaseService {
  getSubscriptionStatus(): Promise<Record<string, any>>;
  createSubscription(customerId: string, priceId: string): Promise<any>;
  cancelSubscription(subscriptionId: string): Promise<any>;
}

// Reporting service types
export interface ReportingService extends BaseService {
  generateContactReport(): Promise<Record<string, any>>;
  generateActivityReport(): Promise<Record<string, any>>;
  generateFollowUpReport(): Promise<Record<string, any>>;
  initialize(): Promise<void>;
  getContactActivity(startDate?: string, endDate?: string): Promise<any>;
  getNotesActivity(startDate?: string, endDate?: string): Promise<any>;
  getRemindersActivity(startDate?: string, endDate?: string): Promise<any>;
  getDashboardMetrics(): Promise<any>;
}

// Agent manager types
export interface AgentManager extends BaseService {
  getAgents(): Promise<Record<string, any>[]>;
  runAgent(
    agentId: string,
    params: Record<string, any>
  ): Promise<Record<string, any>>;
}

// Gmail service types
export interface GmailService extends BaseService {
  startOAuthFlow(): Promise<{ success: boolean; message: string }>;
  handleOAuthCallback(code: string): Promise<void>;
  getConnectionStatus(): Promise<{ connected: boolean; email?: string }>;
  disconnect(): Promise<void>;
  syncEmails(options?: { maxResults?: number }): Promise<any>;
}
