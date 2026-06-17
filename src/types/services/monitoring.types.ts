// SPDX-License-Identifier: EUPL-1.2
/**
 * Performance monitoring service type definitions.
 */
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type { BaseService } from './base.types';

// Performance Monitoring Service interface
export interface PerformanceMonitoringService extends BaseService {
  initialize(): Promise<ServiceResult<void>>;
  startMonitoring(): ServiceResult<void>;
  stopMonitoring(): ServiceResult<void>;
  getRecentMetrics(count?: number): ServiceResult<any[]>;
  getServiceHealth(): ServiceResult<any[]>;
  getRecentAlerts(count?: number): ServiceResult<any[]>;
  getCurrentMetrics(): ServiceResult<any | null>;
  updateThresholds(newThresholds: any): ServiceResult<void>;
  getThresholds(): ServiceResult<Record<string, number>>;
  shutdown(): Promise<ServiceResult<void>>;
}
