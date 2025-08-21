import { app } from 'electron';
import { logger } from '../utils/logger';
import { ServiceResult } from '../types/services';
import { ServiceResultBuilder } from '../utils/ServiceResultBuilder';
import SettingsService from './SettingsService';

export interface SystemMetrics {
  timestamp: number;
  cpu: {
    usage: number;
    processes: number;
  };
  memory: {
    used: number;
    free: number;
    total: number;
    usage: number;
  };
  gpu?: {
    usage: number;
    memory: number;
  };
  uptime: number;
}

export interface ServiceHealth {
  serviceName: string;
  status: 'healthy' | 'degraded' | 'unhealthy';
  lastCheck: number;
  responseTime?: number;
  errors: number;
  metadata?: Record<string, any>;
}

export interface PerformanceAlert {
  type: 'cpu' | 'memory' | 'service' | 'error';
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  timestamp: number;
  value?: number;
  threshold?: number;
}

export class PerformanceMonitoringService {
  private settingsService: SettingsService | null = null;
  private isRunning = false;
  private metricsInterval: NodeJS.Timeout | null = null;
  private healthCheckInterval: NodeJS.Timeout | null = null;
  private metrics: SystemMetrics[] = [];
  private serviceHealthMap = new Map<string, ServiceHealth>();
  private alerts: PerformanceAlert[] = [];
  private readonly maxMetricsHistory = 1000;
  private readonly maxAlertsHistory = 100;

  // Configurable thresholds
  private thresholds = {
    cpu: { warning: 80, critical: 95 },
    memory: { warning: 80, critical: 95 },
    responseTime: { warning: 1000, critical: 5000 },
    errorRate: { warning: 5, critical: 10 }
  };

  constructor(settingsService?: SettingsService) {
    this.settingsService = settingsService || null;
  }

  async initialize(): Promise<ServiceResult<void>> {
    try {
      logger.info('Initializing Performance Monitoring Service');
      
      // Load thresholds from settings if available
      if (this.settingsService) {
        const savedThresholds = await this.settingsService.get('performanceThresholds');
        if (savedThresholds) {
          this.thresholds = { ...this.thresholds, ...savedThresholds };
        }
      }

      const startResult = this.startMonitoring();
      if (!startResult.success) {
        return startResult;
      }
      
      logger.info('Performance Monitoring Service initialized successfully');
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to initialize Performance Monitoring Service:', { error: errorMessage });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  startMonitoring(): ServiceResult<void> {
    if (this.isRunning) {
      return ServiceResultBuilder.success(undefined);
    }

    try {
      this.isRunning = true;
      
      // Collect system metrics every 30 seconds
      this.metricsInterval = setInterval(() => {
        this.collectSystemMetrics();
      }, 30000);

      // Health checks every 2 minutes
      this.healthCheckInterval = setInterval(() => {
        this.performHealthChecks();
      }, 120000);

      logger.info('Performance monitoring started');
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to start performance monitoring:', { error: errorMessage });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  stopMonitoring(): ServiceResult<void> {
    if (!this.isRunning) {
      return ServiceResultBuilder.success(undefined);
    }

    try {
      this.isRunning = false;
      
      if (this.metricsInterval) {
        clearInterval(this.metricsInterval);
        this.metricsInterval = null;
      }

      if (this.healthCheckInterval) {
        clearInterval(this.healthCheckInterval);
        this.healthCheckInterval = null;
      }

      logger.info('Performance monitoring stopped');
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to stop performance monitoring:', { error: errorMessage });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  private async collectSystemMetrics(): Promise<void> {
    try {
      const metrics = await this.getSystemMetrics();
      this.metrics.push(metrics);

      // Maintain history limit
      if (this.metrics.length > this.maxMetricsHistory) {
        this.metrics = this.metrics.slice(-this.maxMetricsHistory);
      }

      // Check for performance alerts
      this.checkPerformanceThresholds(metrics);

      logger.debug('System metrics collected', { 
        cpuUsage: metrics.cpu.usage,
        memoryUsage: metrics.memory.usage,
        uptime: metrics.uptime
      });
    } catch (error) {
      logger.error('Failed to collect system metrics', error as Error);
    }
  }

  private async getSystemMetrics(): Promise<SystemMetrics> {
    const appMetrics = app.getAppMetrics();
    const systemMemory = process.getSystemMemoryInfo ? process.getSystemMemoryInfo() : null;
    
    // Calculate CPU usage from app metrics
    const totalCPU = appMetrics.reduce((sum, metric) => sum + (metric.cpu?.percentCPUUsage || 0), 0);
    
    // Get memory info
    const processMemory = process.memoryUsage();
    const systemMem = systemMemory || {
      total: processMemory.rss * 4, // Rough estimate
      free: processMemory.rss * 2,
      swapTotal: 0,
      swapFree: 0
    };

    const memoryUsed = processMemory.rss;
    const memoryTotal = systemMem.total * 1024; // Convert KB to bytes
    const memoryFree = systemMem.free * 1024;
    
    return {
      timestamp: Date.now(),
      cpu: {
        usage: Math.min(totalCPU, 100),
        processes: appMetrics.length
      },
      memory: {
        used: memoryUsed,
        free: memoryFree,
        total: memoryTotal,
        usage: (memoryUsed / memoryTotal) * 100
      },
      uptime: process.uptime()
    };
  }

  private checkPerformanceThresholds(metrics: SystemMetrics): void {
    // CPU threshold check
    if (metrics.cpu.usage > this.thresholds.cpu.critical) {
      this.createAlert('cpu', 'critical', `CPU usage critical: ${metrics.cpu.usage.toFixed(1)}%`, metrics.cpu.usage, this.thresholds.cpu.critical);
    } else if (metrics.cpu.usage > this.thresholds.cpu.warning) {
      this.createAlert('cpu', 'medium', `CPU usage high: ${metrics.cpu.usage.toFixed(1)}%`, metrics.cpu.usage, this.thresholds.cpu.warning);
    }

    // Memory threshold check
    if (metrics.memory.usage > this.thresholds.memory.critical) {
      this.createAlert('memory', 'critical', `Memory usage critical: ${metrics.memory.usage.toFixed(1)}%`, metrics.memory.usage, this.thresholds.memory.critical);
    } else if (metrics.memory.usage > this.thresholds.memory.warning) {
      this.createAlert('memory', 'medium', `Memory usage high: ${metrics.memory.usage.toFixed(1)}%`, metrics.memory.usage, this.thresholds.memory.warning);
    }
  }

  private createAlert(type: PerformanceAlert['type'], severity: PerformanceAlert['severity'], message: string, value?: number, threshold?: number): void {
    const alert: PerformanceAlert = {
      type,
      severity,
      message,
      timestamp: Date.now(),
      value,
      threshold
    };

    this.alerts.push(alert);
    
    // Maintain alerts history limit
    if (this.alerts.length > this.maxAlertsHistory) {
      this.alerts = this.alerts.slice(-this.maxAlertsHistory);
    }

    // Log alert based on severity
    if (severity === 'critical') {
      logger.error('Performance Alert (Critical)', { alert });
    } else if (severity === 'high') {
      logger.warn('Performance Alert (High)', { alert });
    } else {
      logger.info('Performance Alert', { alert });
    }
  }

  private async performHealthChecks(): Promise<void> {
    // This would be implemented to check specific service health
    // For now, we'll just update the last check time for known services
    const serviceNames = [
      'database', 'settings', 'contact', 'ai', 'gmail', 'linkedin', 'analytics'
    ];

    for (const serviceName of serviceNames) {
      const health: ServiceHealth = {
        serviceName,
        status: 'healthy', // Would be determined by actual health check
        lastCheck: Date.now(),
        errors: 0
      };
      
      this.serviceHealthMap.set(serviceName, health);
    }
  }

  // Public API methods
  getRecentMetrics(count = 50): ServiceResult<SystemMetrics[]> {
    try {
      const metrics = this.metrics.slice(-count);
      return ServiceResultBuilder.success(metrics);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to get recent metrics:', { error: errorMessage });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  getServiceHealth(): ServiceResult<ServiceHealth[]> {
    try {
      const health = Array.from(this.serviceHealthMap.values());
      return ServiceResultBuilder.success(health);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to get service health:', { error: errorMessage });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  getRecentAlerts(count = 20): ServiceResult<PerformanceAlert[]> {
    try {
      const alerts = this.alerts.slice(-count);
      return ServiceResultBuilder.success(alerts);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to get recent alerts:', { error: errorMessage });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  getCurrentMetrics(): ServiceResult<SystemMetrics | null> {
    try {
      const current = this.metrics.length > 0 ? this.metrics[this.metrics.length - 1] : null;
      return ServiceResultBuilder.success(current);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to get current metrics:', { error: errorMessage });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  updateThresholds(newThresholds: Partial<typeof this.thresholds>): ServiceResult<void> {
    try {
      this.thresholds = { ...this.thresholds, ...newThresholds };
      
      // Save to settings if available
      if (this.settingsService) {
        this.settingsService.set('performanceThresholds', this.thresholds);
      }
      
      logger.info('Performance thresholds updated', { thresholds: this.thresholds });
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to update performance thresholds:', { error: errorMessage });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  getThresholds(): ServiceResult<typeof this.thresholds> {
    try {
      return ServiceResultBuilder.success({ ...this.thresholds });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to get performance thresholds:', { error: errorMessage });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  async shutdown(): Promise<ServiceResult<void>> {
    try {
      const stopResult = this.stopMonitoring();
      if (!stopResult.success) {
        return stopResult;
      }
      
      this.metrics = [];
      this.alerts = [];
      this.serviceHealthMap.clear();
      logger.info('Performance Monitoring Service shut down');
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to shutdown Performance Monitoring Service:', { error: errorMessage });
      return ServiceResultBuilder.error(errorMessage);
    }
  }
}