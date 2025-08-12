import React, { useState, useEffect } from 'react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from './ui/card';
import { Alert, AlertDescription } from './ui/alert';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import {
  AlertTriangle,
  Clock,
  TrendingUp,
  CheckCircle,
  XCircle,
  DollarSign,
  Brain,
  Activity,
  Zap,
} from 'lucide-react';
import { logger } from '../utils/logger';

interface MonitoringStats {
  overall: {
    totalOperations: number;
    successRate: number;
    averageLatency: number;
    totalCost: number;
  };
  duplicate_detection?: {
    count: number;
    successRate: number;
    averageLatency: number;
    averageConfidence: number;
    fallbackUsageRate: number;
    cacheHitRate: number;
    totalCost: number;
  };
  company_extraction?: {
    count: number;
    successRate: number;
    averageLatency: number;
    averageConfidence: number;
    fallbackUsageRate: number;
    cacheHitRate: number;
    totalCost: number;
  };
  linkedin_enrichment?: {
    count: number;
    successRate: number;
    averageLatency: number;
    fallbackUsageRate: number;
    cacheHitRate: number;
    totalCost: number;
  };
  contact_creation?: {
    count: number;
    successRate: number;
    averageLatency: number;
    totalCost: number;
  };
}

interface MonitoringAlert {
  type:
    | 'high_latency'
    | 'low_confidence'
    | 'error_rate'
    | 'cost_threshold'
    | 'llm_failure';
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  timestamp: number;
  metadata: Record<string, any>;
}

const ContactCreationMonitoringDashboard: React.FC = () => {
  const [stats, setStats] = useState<MonitoringStats | null>(null);
  const [alerts, setAlerts] = useState<MonitoringAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMonitoringData = async () => {
    try {
      setLoading(true);
      const api = (window as any).api;
      if (!api) {
        throw new Error('API not available');
      }

      // Fetch monitoring statistics
      const statsResponse = await api.invoke('contact-monitoring:getStats');
      if (statsResponse.success) {
        setStats(statsResponse.data);
      }

      // Fetch recent alerts
      const alertsResponse = await api.invoke('contact-monitoring:getAlerts');
      if (alertsResponse.success) {
        setAlerts(alertsResponse.data);
      }

      setError(null);
    } catch (err) {
      logger.error('Failed to fetch monitoring data');
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMonitoringData();

    // Set up periodic refresh
    const interval = setInterval(fetchMonitoringData, 30000); // Every 30 seconds
    return () => clearInterval(interval);
  }, []);

  const getSeverityBadge = (severity: MonitoringAlert['severity']) => {
    const colors = {
      low: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
      medium:
        'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
      high: 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200',
      critical: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    };

    return <Badge className={colors[severity]}>{severity.toUpperCase()}</Badge>;
  };

  const formatLatency = (ms: number) => {
    if (ms < 1000) return `${Math.round(ms)}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  const formatCurrency = (amount: number) => {
    return `$${amount.toFixed(4)}`;
  };

  const formatTimestamp = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString();
  };

  if (loading && !stats) {
    return (
      <div className="p-6">
        <div className="animate-pulse">
          <div className="h-6 bg-gray-200 rounded mb-4"></div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-32 bg-gray-200 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            Failed to load monitoring data: {error}
            <Button onClick={fetchMonitoringData} className="ml-2" size="sm">
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!stats) {
    return (
      <div className="p-6">
        <Alert>
          <AlertDescription>No monitoring data available</AlertDescription>
        </Alert>
      </div>
    );
  }

  const criticalAlerts = alerts.filter((a) => a.severity === 'critical');
  const highAlerts = alerts.filter((a) => a.severity === 'high');

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            Contact Creation Monitoring
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Real-time monitoring of LLM-enhanced contact creation operations
          </p>
        </div>
        <Button onClick={fetchMonitoringData} disabled={loading} size="sm">
          <Activity className="w-4 h-4 mr-2" />
          {loading ? 'Refreshing...' : 'Refresh'}
        </Button>
      </div>

      {/* Alert Summary */}
      {(criticalAlerts.length > 0 || highAlerts.length > 0) && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertDescription>
            {criticalAlerts.length > 0 && (
              <span className="text-red-600 font-medium">
                {criticalAlerts.length} critical alert
                {criticalAlerts.length !== 1 ? 's' : ''}
              </span>
            )}
            {criticalAlerts.length > 0 && highAlerts.length > 0 && ', '}
            {highAlerts.length > 0 && (
              <span className="text-orange-600 font-medium">
                {highAlerts.length} high-priority alert
                {highAlerts.length !== 1 ? 's' : ''}
              </span>
            )}{' '}
            detected in the last 5 minutes.
          </AlertDescription>
        </Alert>
      )}

      {/* Overall Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Total Operations
            </CardTitle>
            <Activity className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {stats.overall.totalOperations}
            </div>
            <p className="text-xs text-muted-foreground">Last 5 minutes</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Success Rate</CardTitle>
            {stats.overall.successRate >= 95 ? (
              <CheckCircle className="h-4 w-4 text-green-600" />
            ) : (
              <XCircle className="h-4 w-4 text-red-600" />
            )}
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {stats.overall.successRate.toFixed(1)}%
            </div>
            <p className="text-xs text-muted-foreground">
              {stats.overall.successRate >= 95 ? 'Healthy' : 'Needs attention'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Avg Latency</CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatLatency(stats.overall.averageLatency)}
            </div>
            <p className="text-xs text-muted-foreground">Response time</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Cost</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatCurrency(stats.overall.totalCost)}
            </div>
            <p className="text-xs text-muted-foreground">LLM API costs</p>
          </CardContent>
        </Card>
      </div>

      {/* Operation-specific Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Duplicate Detection */}
        {stats.duplicate_detection && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Brain className="h-5 w-5" />
                Duplicate Detection
              </CardTitle>
              <CardDescription>
                LLM-powered duplicate contact detection
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between">
                <span>Operations:</span>
                <span className="font-medium">
                  {stats.duplicate_detection.count}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Success Rate:</span>
                <span className="font-medium">
                  {stats.duplicate_detection.successRate.toFixed(1)}%
                </span>
              </div>
              <div className="flex justify-between">
                <span>Avg Confidence:</span>
                <span className="font-medium">
                  {stats.duplicate_detection.averageConfidence?.toFixed(1) ||
                    'N/A'}
                  %
                </span>
              </div>
              <div className="flex justify-between">
                <span>Avg Latency:</span>
                <span className="font-medium">
                  {formatLatency(stats.duplicate_detection.averageLatency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Cache Hit Rate:</span>
                <span className="font-medium">
                  {stats.duplicate_detection.cacheHitRate.toFixed(1)}%
                </span>
              </div>
              <div className="flex justify-between">
                <span>Cost:</span>
                <span className="font-medium">
                  {formatCurrency(stats.duplicate_detection.totalCost)}
                </span>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Company Extraction */}
        {stats.company_extraction && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5" />
                Company Extraction
              </CardTitle>
              <CardDescription>
                LLM-based company matching and creation
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between">
                <span>Operations:</span>
                <span className="font-medium">
                  {stats.company_extraction.count}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Success Rate:</span>
                <span className="font-medium">
                  {stats.company_extraction.successRate.toFixed(1)}%
                </span>
              </div>
              <div className="flex justify-between">
                <span>Avg Confidence:</span>
                <span className="font-medium">
                  {stats.company_extraction.averageConfidence?.toFixed(1) ||
                    'N/A'}
                  %
                </span>
              </div>
              <div className="flex justify-between">
                <span>Avg Latency:</span>
                <span className="font-medium">
                  {formatLatency(stats.company_extraction.averageLatency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Fallback Rate:</span>
                <span className="font-medium">
                  {stats.company_extraction.fallbackUsageRate.toFixed(1)}%
                </span>
              </div>
              <div className="flex justify-between">
                <span>Cost:</span>
                <span className="font-medium">
                  {formatCurrency(stats.company_extraction.totalCost)}
                </span>
              </div>
            </CardContent>
          </Card>
        )}

        {/* LinkedIn Enrichment */}
        {stats.linkedin_enrichment && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Zap className="h-5 w-5" />
                LinkedIn Enrichment
              </CardTitle>
              <CardDescription>
                Post-creation contact enrichment
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between">
                <span>Operations:</span>
                <span className="font-medium">
                  {stats.linkedin_enrichment.count}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Success Rate:</span>
                <span className="font-medium">
                  {stats.linkedin_enrichment.successRate.toFixed(1)}%
                </span>
              </div>
              <div className="flex justify-between">
                <span>Avg Latency:</span>
                <span className="font-medium">
                  {formatLatency(stats.linkedin_enrichment.averageLatency)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Fallback Rate:</span>
                <span className="font-medium">
                  {stats.linkedin_enrichment.fallbackUsageRate.toFixed(1)}%
                </span>
              </div>
              <div className="flex justify-between">
                <span>Cost:</span>
                <span className="font-medium">
                  {formatCurrency(stats.linkedin_enrichment.totalCost)}
                </span>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Recent Alerts */}
      {alerts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              Recent Alerts
            </CardTitle>
            <CardDescription>
              System alerts from the last 5 minutes
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {alerts.slice(0, 10).map((alert, index) => (
                <div
                  key={index}
                  className="flex items-start justify-between p-3 rounded-lg bg-gray-50 dark:bg-gray-800"
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      {getSeverityBadge(alert.severity)}
                      <span className="text-sm font-medium capitalize">
                        {alert.type.replace('_', ' ')}
                      </span>
                      <span className="text-xs text-gray-500">
                        {formatTimestamp(alert.timestamp)}
                      </span>
                    </div>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      {alert.message}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default ContactCreationMonitoringDashboard;
