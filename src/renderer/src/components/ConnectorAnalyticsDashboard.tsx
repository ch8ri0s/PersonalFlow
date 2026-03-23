// SPDX-License-Identifier: EUPL-1.2

/**
 * Connector Analytics Dashboard
 * Displays performance metrics, health status, and usage statistics for all connectors
 */

import React, { FC, useState, useEffect } from 'react';
import {
  Activity,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  RefreshCw,
} from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Badge,
} from '../ui';
import { logger } from '../utils/logger';
import { LoadingSpinner } from './LoadingSpinner';

interface ConnectorAnalytics {
  connectorName: string;
  totalSyncs: number;
  successfulSyncs: number;
  failedSyncs: number;
  lastSync?: Date;
  lastSuccessfulSync?: Date;
  lastError?: string;
  lastErrorAt?: Date;
  errorRate: number;
  avgResponseTime: number;
  totalDataVolume: number;
  totalItemsProcessed: number;
}

interface ConnectorHealth {
  connectorName: string;
  status: 'healthy' | 'degraded' | 'unhealthy';
  uptime: number;
  errorRate: number;
  avgResponseTime: number;
  lastCheck: Date;
}

const HealthBadge: FC<{ status: ConnectorHealth['status'] }> = ({ status }) => {
  const variants = {
    healthy: { color: 'bg-success-600', icon: CheckCircle2, text: 'Healthy' },
    degraded: {
      color: 'bg-warning-600',
      icon: AlertTriangle,
      text: 'Degraded',
    },
    unhealthy: {
      color: 'bg-error-500',
      icon: AlertTriangle,
      text: 'Unhealthy',
    },
  };

  const variant = variants[status];
  const Icon = variant.icon;

  return (
    <Badge className={`${variant.color} text-white`}>
      <Icon className="h-3 w-3 mr-1" />
      {variant.text}
    </Badge>
  );
};

const MetricCard: FC<{
  icon: React.ElementType;
  label: string;
  value: string | number;
  subtitle?: string;
  trend?: 'up' | 'down' | 'neutral';
}> = ({ icon: Icon, label, value, subtitle, trend }) => {
  const trendColors = {
    up: 'text-success-600',
    down: 'text-error-500',
    neutral: 'text-gray-500',
  };

  return (
    <div className="flex items-start gap-3 p-4 border rounded-lg">
      <div className="p-2 bg-primary/10 rounded-lg">
        <Icon className="h-5 w-5 text-primary" />
      </div>
      <div className="flex-1">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-2xl font-bold">{value}</p>
        {subtitle && (
          <p
            className={`text-xs ${trend ? trendColors[trend] : 'text-muted-foreground'}`}
          >
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
};

const ConnectorAnalyticsCard: FC<{
  analytics: ConnectorAnalytics;
  health: ConnectorHealth;
}> = ({ analytics, health }) => {
  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
  };

  const formatTime = (ms: number): string => {
    if (ms < 1000) return `${ms.toFixed(0)}ms`;
    return `${(ms / 1000).toFixed(2)}s`;
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="capitalize">
            {analytics.connectorName}
          </CardTitle>
          <HealthBadge status={health.status} />
        </div>
        <CardDescription>
          Last sync:{' '}
          {analytics.lastSync ? analytics.lastSync.toLocaleString() : 'Never'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <MetricCard
            icon={Activity}
            label="Total Syncs"
            value={analytics.totalSyncs}
            subtitle={`${analytics.successfulSyncs} successful`}
            trend={
              analytics.errorRate === 0
                ? 'up'
                : analytics.errorRate > 0.5
                  ? 'down'
                  : 'neutral'
            }
          />
          <MetricCard
            icon={TrendingUp}
            label="Success Rate"
            value={`${((1 - analytics.errorRate) * 100).toFixed(1)}%`}
            subtitle={`${analytics.failedSyncs} failed`}
            trend={
              analytics.errorRate < 0.1
                ? 'up'
                : analytics.errorRate > 0.5
                  ? 'down'
                  : 'neutral'
            }
          />
          <MetricCard
            icon={Clock}
            label="Avg Response"
            value={formatTime(analytics.avgResponseTime)}
            subtitle={
              analytics.avgResponseTime < 1000
                ? 'Fast'
                : analytics.avgResponseTime < 5000
                  ? 'Normal'
                  : 'Slow'
            }
            trend={
              analytics.avgResponseTime < 1000
                ? 'up'
                : analytics.avgResponseTime > 5000
                  ? 'down'
                  : 'neutral'
            }
          />
          <MetricCard
            icon={Database}
            label="Data Volume"
            value={formatBytes(analytics.totalDataVolume)}
            subtitle={`${analytics.totalItemsProcessed.toLocaleString()} items`}
          />
        </div>

        {analytics.lastError && (
          <div className="mt-4 p-3 bg-error-50 dark:bg-error-950/20 border border-error-300 dark:border-error-700 rounded-lg">
            <div className="flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-error-500 mt-0.5" />
              <div className="flex-1">
                <p className="text-sm font-medium text-error-700 dark:text-error-300">
                  Last Error
                </p>
                <p className="text-sm text-error-600 dark:text-error-300 mt-1">
                  {analytics.lastError}
                </p>
                {analytics.lastErrorAt && (
                  <p className="text-xs text-error-500 dark:text-error-300 mt-1">
                    {analytics.lastErrorAt.toLocaleString()}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export const ConnectorAnalyticsDashboard: FC = () => {
  const [analyticsMap, setAnalyticsMap] = useState<
    Map<string, ConnectorAnalytics>
  >(new Map());
  const [healthMap, setHealthMap] = useState<Map<string, ConnectorHealth>>(
    new Map()
  );
  const [isLoading, setIsLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  const loadAnalytics = async () => {
    try {
      setIsLoading(true);
      logger.info('[Analytics Dashboard] Loading connector analytics...');

      // Check if connector IPC bridge is available
      // Note: Connector analytics is a planned feature - IPC handlers not yet implemented
      const electronAPI = window.kg;
      if (
        !electronAPI ||
        typeof (window as any).electron?.invoke !== 'function'
      ) {
        logger.debug(
          '[Analytics Dashboard] Connector analytics IPC not available - feature pending implementation'
        );
        setIsLoading(false);
        return;
      }

      const analyticsResult = await (window as any).electron.invoke(
        'connector:get-all-analytics',
        {}
      );
      if (analyticsResult.success && analyticsResult.data) {
        const map = new Map(
          Object.entries(analyticsResult.data) as [string, ConnectorAnalytics][]
        );
        setAnalyticsMap(map);
        logger.info(
          '[Analytics Dashboard] Loaded analytics for connectors:',
          Array.from(map.keys())
        );
      }

      const healthResult = await (window as any).electron.invoke(
        'connector:get-all-health',
        {}
      );
      if (healthResult.success && healthResult.data) {
        const map = new Map(
          Object.entries(healthResult.data) as [string, ConnectorHealth][]
        );
        setHealthMap(map);
      }

      setLastRefresh(new Date());
    } catch (error) {
      logger.error(
        '[Analytics Dashboard] Failed to load analytics:',
        error as Error
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();

    // Auto-refresh every 30 seconds
    const interval = setInterval(loadAnalytics, 30000);
    return () => clearInterval(interval);
  }, []);

  const connectorNames = Array.from(analyticsMap.keys()).sort();

  if (isLoading && connectorNames.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Connector Analytics</CardTitle>
          <CardDescription>Loading performance metrics...</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-8">
            <LoadingSpinner size="md" centered={false} />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (connectorNames.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Connector Analytics</CardTitle>
          <CardDescription>No analytics data available yet</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <Activity className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
            <p className="text-lg font-medium text-muted-foreground mb-2">
              No Data Yet
            </p>
            <p className="text-sm text-muted-foreground">
              Analytics will appear after connectors sync data
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold">Connector Analytics</h2>
          <p className="text-sm text-muted-foreground">
            Performance metrics and health status for all connectors
          </p>
        </div>
        <div className="text-right">
          <button
            onClick={loadAnalytics}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border hover:bg-accent"
            disabled={isLoading}
          >
            <RefreshCw
              className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>
          <p className="text-xs text-muted-foreground mt-1">
            Last updated: {lastRefresh.toLocaleTimeString()}
          </p>
        </div>
      </div>

      <div className="grid gap-6">
        {connectorNames.map((connectorName) => {
          const analytics = analyticsMap.get(connectorName);
          const health = healthMap.get(connectorName);

          if (!analytics || !health) return null;

          return (
            <ConnectorAnalyticsCard
              key={connectorName}
              analytics={analytics}
              health={health}
            />
          );
        })}
      </div>
    </div>
  );
};

export default ConnectorAnalyticsDashboard;
