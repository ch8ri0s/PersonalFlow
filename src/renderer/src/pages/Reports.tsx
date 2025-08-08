import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { Alert, AlertDescription } from '../components/ui/alert';
import { logger } from '../utils/logger';
import { Loader2, BarChart4, TrendingUp, Users, Calendar, Target, AlertCircle, RefreshCw, Download, FileText } from 'lucide-react';

interface ContactGrowthData {
  timeframe: string;
  startDate: string;
  endDate: string;
  total: number;
  data: Array<{
    period: string;
    count: number;
  }>;
}

interface ActivityData {
  timeframe: string;
  startDate: string;
  endDate: string;
  totals: {
    notes: number;
    reminders: number;
  };
  data: {
    notes: Array<{ period: string; count: number }>;
    reminders: Array<{ period: string; count: number }>;
  };
}

interface SegmentationData {
  companies: Array<{
    company: string;
    count: number;
    percentage: number;
  }>;
  jobTitles: Array<{
    job_title: string;
    count: number;
    percentage: number;
  }>;
  totalContacts: number;
}

interface FollowUpData {
  completion: {
    total: number;
    completed: number;
    pending: number;
    completionRate: number;
  };
  timing: {
    averageDays: number;
  };
  outcomes: {
    responded: number;
    meeting: number;
    conversion: number;
  };
}

interface DashboardData {
  generatedAt: string;
  contactGrowth: ContactGrowthData;
  activity: ActivityData;
  segmentation: SegmentationData;
  followUpEffectiveness: FollowUpData;
}

const Reports: React.FC = () => {
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const loadDashboardData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      if (window.api && window.api.invoke) {
        const response = await window.api.invoke('reporting:getDashboardMetrics');
        if (response.success) {
          setDashboardData(response.data);
          setLastUpdated(new Date().toISOString());
        } else {
          throw new Error(response.message || 'Failed to load dashboard data');
        }
      } else {
        throw new Error('API not available');
      }
    } catch (err) {
      logger.error('Failed to load dashboard data:', { error: err });
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, []);

  const handleRefresh = () => {
    loadDashboardData();
  };

  const handleExportContacts = async () => {
    try {
      if (window.api && window.api.invoke) {
        const response = await window.api.invoke('reporting:exportContacts', { format: 'csv' });
        if (response.success) {
          // Show success message or notification
          logger.info('Contacts exported successfully');
        }
      }
    } catch (err) {
      logger.error('Failed to export contacts:', { error: err });
    }
  };

  const formatNumber = (num: number): string => {
    return new Intl.NumberFormat().format(num);
  };

  const formatPercentage = (num: number): string => {
    return `${num}%`;
  };

  const formatDate = (dateString: string): string => {
    return new Date(dateString).toLocaleDateString();
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-12 space-y-4">
        <Loader2 className="h-10 w-10 animate-spin text-brand-600 dark:text-brand-400" />
        <p className="text-gray-500 dark:text-gray-400 text-sm">Loading reports...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-8">
        <Alert variant="destructive" className="mb-4">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            {error}
          </AlertDescription>
        </Alert>
        <div className="flex justify-center">
          <Button onClick={handleRefresh} variant="outline">
            <RefreshCw className="mr-2 h-4 w-4" />
            Retry
          </Button>
        </div>
      </div>
    );
  }

  if (!dashboardData) {
    return (
      <div className="text-center py-8">
        <BarChart4 className="mx-auto h-12 w-12 text-gray-400 dark:text-gray-600" />
        <h3 className="mt-2 text-sm font-semibold text-gray-900 dark:text-gray-100">No report data available</h3>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          Report data will be generated automatically as you use the application.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Analytics & Reports</h1>
          <p className="text-gray-500 dark:text-gray-400">
            {lastUpdated && `Last updated: ${formatDate(lastUpdated)}`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={handleExportContacts} variant="outline" size="sm">
            <Download className="mr-2 h-4 w-4" />
            Export Data
          </Button>
          <Button onClick={handleRefresh} variant="outline" size="sm">
            <RefreshCw className="mr-2 h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Contact Growth Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Contacts</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatNumber(dashboardData.contactGrowth.total)}</div>
            <p className="text-xs text-muted-foreground">
              All contacts in your database
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Notes</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatNumber(dashboardData.activity.totals.notes)}</div>
            <p className="text-xs text-muted-foreground">
              Notes and observations
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Reminders</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatNumber(dashboardData.activity.totals.reminders)}</div>
            <p className="text-xs text-muted-foreground">
              Scheduled follow-ups
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Follow-up Effectiveness */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Target className="w-5 h-5" />
            Follow-up Effectiveness
          </CardTitle>
          <CardDescription>
            Track how well you&apos;re staying on top of your follow-ups
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="text-center">
              <div className="text-2xl font-bold text-green-600 dark:text-green-400">
                {formatPercentage(dashboardData.followUpEffectiveness.completion.completionRate)}
              </div>
              <div className="text-sm text-muted-foreground">Completion Rate</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-blue-600 dark:text-blue-400">
                {formatNumber(dashboardData.followUpEffectiveness.completion.completed)}
              </div>
              <div className="text-sm text-muted-foreground">Completed</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-orange-600 dark:text-orange-400">
                {formatNumber(dashboardData.followUpEffectiveness.completion.pending)}
              </div>
              <div className="text-sm text-muted-foreground">Pending</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-purple-600 dark:text-purple-400">
                {dashboardData.followUpEffectiveness.timing.averageDays} days
              </div>
              <div className="text-sm text-muted-foreground">Avg. Response Time</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Contact Segmentation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Companies */}
        <Card>
          <CardHeader>
            <CardTitle>Top Companies</CardTitle>
            <CardDescription>
              Companies with the most contacts
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {dashboardData.segmentation.companies.slice(0, 8).map((company, index) => (
                <div key={index} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Badge variant="outline">{company.company}</Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{company.count}</span>
                    <span className="text-xs text-muted-foreground">
                      ({formatPercentage(company.percentage)})
                    </span>
                  </div>
                </div>
              ))}
              {dashboardData.segmentation.companies.length > 8 && (
                <div className="text-sm text-muted-foreground text-center pt-2">
                  ... and {dashboardData.segmentation.companies.length - 8} more companies
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Top Job Titles */}
        <Card>
          <CardHeader>
            <CardTitle>Top Job Titles</CardTitle>
            <CardDescription>
              Most common roles in your network
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {dashboardData.segmentation.jobTitles.slice(0, 8).map((title, index) => (
                <div key={index} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Badge variant="outline">{title.job_title}</Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{title.count}</span>
                    <span className="text-xs text-muted-foreground">
                      ({formatPercentage(title.percentage)})
                    </span>
                  </div>
                </div>
              ))}
              {dashboardData.segmentation.jobTitles.length > 8 && (
                <div className="text-sm text-muted-foreground text-center pt-2">
                  ... and {dashboardData.segmentation.jobTitles.length - 8} more titles
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Contact Growth Chart Placeholder */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5" />
            Contact Growth Trend
          </CardTitle>
          <CardDescription>
            How your network has grown over time ({dashboardData.contactGrowth.timeframe})
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {dashboardData.contactGrowth.data.slice(-6).map((item, index) => (
              <div key={index} className="flex items-center justify-between py-2 border-b border-gray-100 dark:border-gray-800 last:border-b-0">
                <span className="text-sm font-medium">{item.period}</span>
                <div className="flex items-center gap-2">
                  <div className="w-20 bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                    <div
                      className="bg-brand-600 h-2 rounded-full"
                      style={{
                        width: `${Math.min((item.count / Math.max(...dashboardData.contactGrowth.data.map(d => d.count))) * 100, 100)}%`
                      }}
                    />
                  </div>
                  <span className="text-sm text-muted-foreground w-8 text-right">{item.count}</span>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default Reports; 