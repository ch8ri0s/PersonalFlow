// @ts-nocheck
import React from 'react';
import {
  Calendar,
  Clock,
  CheckCircle,
  AlertCircle,
  Plus,
  Brain,
  TrendingUp,
  Filter,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
} from '../../../ui';
import { ReminderContextData } from '../../../types/aiContext';
import { logger } from '../../../utils/logger';

interface ReminderIntelligencePanelProps {
  contextData?: ReminderContextData;
  selectedReminderId?: string;
}

interface ReminderSuggestion {
  id: string;
  type: 'schedule' | 'followup' | 'recurring' | 'smart';
  title: string;
  description: string;
  suggestedDate?: Date;
  priority: 'high' | 'medium' | 'low';
  confidence: number;
}

interface ReminderInsight {
  type: 'completion_rate' | 'pattern' | 'optimization' | 'overdue';
  title: string;
  description: string;
  value?: string;
  trend?: 'up' | 'down' | 'stable';
}

const ReminderIntelligencePanel: React.FC<ReminderIntelligencePanelProps> = ({
  contextData,
  selectedReminderId,
}) => {
  const [suggestions, setSuggestions] = React.useState<ReminderSuggestion[]>(
    []
  );
  const [insights, setInsights] = React.useState<ReminderInsight[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);

  React.useEffect(() => {
    generateReminderIntelligence();
  }, [contextData, selectedReminderId]);

  const generateReminderIntelligence = async () => {
    setIsLoading(true);
    try {
      // Simulate AI-powered reminder analysis
      await new Promise((resolve) => setTimeout(resolve, 1000));

      // Generate contextual suggestions
      const mockSuggestions: ReminderSuggestion[] = [
        {
          id: '1',
          type: 'followup',
          title: 'Follow up on meeting notes',
          description:
            'Based on your recent contacts, suggest following up with 3 people you met this week',
          suggestedDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
          priority: 'high',
          confidence: 0.85,
        },
        {
          id: '2',
          type: 'recurring',
          title: 'Weekly CRM review',
          description:
            'Set up recurring reminder to review contact interactions every Friday',
          priority: 'medium',
          confidence: 0.92,
        },
        {
          id: '3',
          type: 'smart',
          title: 'Contact birthday reminders',
          description:
            'Automatically create reminders for upcoming contact birthdays',
          priority: 'low',
          confidence: 0.78,
        },
      ];

      // Generate insights
      const mockInsights: ReminderInsight[] = [
        {
          type: 'completion_rate',
          title: 'Completion Rate',
          description: 'Your reminder completion rate this month',
          value: '87%',
          trend: 'up',
        },
        {
          type: 'pattern',
          title: 'Peak Productivity',
          description: 'You complete most reminders between 9-11 AM',
          trend: 'stable',
        },
        {
          type: 'overdue',
          title: 'Overdue Items',
          description: `${contextData?.metadata?.overdueCount || 2} reminders need attention`,
          value: contextData?.metadata?.overdueCount?.toString() || '2',
          trend: 'down',
        },
      ];

      setSuggestions(mockSuggestions);
      setInsights(mockInsights);
    } catch (error) {
      logger.error('Failed to generate reminder intelligence:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateSuggestion = async (suggestion: ReminderSuggestion) => {
    try {
      // Call API to create reminder based on suggestion
      const api = window.api as any;
      if (api && typeof api.createReminder === 'function') {
        await api.createReminder({
          title: suggestion.title,
          description: suggestion.description,
          dueDate: suggestion.suggestedDate,
          priority: suggestion.priority,
          type: suggestion.type,
        });

        // Refresh suggestions
        generateReminderIntelligence();
      }
    } catch (error) {
      logger.error('Failed to create reminder:', error);
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high':
        return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
      case 'medium':
        return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
      case 'low':
        return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
      default:
        return 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200';
    }
  };

  const getTrendIcon = (trend?: string) => {
    switch (trend) {
      case 'up':
        return <TrendingUp className="h-3 w-3 text-green-500" />;
      case 'down':
        return <TrendingUp className="h-3 w-3 text-red-500 rotate-180" />;
      default:
        return <div className="h-3 w-3" />;
    }
  };

  if (isLoading) {
    return (
      <div className="p-4 space-y-4">
        <div className="flex items-center gap-2 mb-4">
          <Calendar className="h-5 w-5" />
          <span className="font-medium">Reminder Intelligence</span>
        </div>
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="animate-pulse">
              <div className="h-20 bg-gray-200 dark:bg-gray-700 rounded-lg"></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-4 overflow-y-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Calendar className="h-5 w-5" />
          <span className="font-medium">Reminder Intelligence</span>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={generateReminderIntelligence}
        >
          <Brain className="h-4 w-4 mr-1" />
          Refresh
        </Button>
      </div>

      {/* Context Summary */}
      {contextData && (
        <Card>
          <CardContent className="p-3">
            <div className="text-sm text-gray-600 dark:text-gray-400">
              <div className="flex items-center gap-4">
                <span>Total: {contextData.metadata?.totalReminders || 0}</span>
                <span>
                  Upcoming: {contextData.metadata?.upcomingCount || 0}
                </span>
                <span>Overdue: {contextData.metadata?.overdueCount || 0}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Insights */}
      <div className="space-y-3">
        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">
          Insights
        </h3>
        {insights.map((insight, index) => (
          <Card key={index}>
            <CardContent className="p-3">
              <div className="flex items-start justify-between">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{insight.title}</span>
                    {getTrendIcon(insight.trend)}
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                    {insight.description}
                  </p>
                </div>
                {insight.value && (
                  <Badge variant="outline" className="ml-2">
                    {insight.value}
                  </Badge>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* AI Suggestions */}
      <div className="space-y-3">
        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">
          AI Suggestions
        </h3>
        {suggestions.map((suggestion) => (
          <Card
            key={suggestion.id}
            className="hover:shadow-sm transition-shadow"
          >
            <CardContent className="p-3">
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">
                    {suggestion.title}
                  </span>
                  <Badge className={getPriorityColor(suggestion.priority)}>
                    {suggestion.priority}
                  </Badge>
                </div>
                <span className="text-xs text-gray-500">
                  {Math.round(suggestion.confidence * 100)}% confidence
                </span>
              </div>
              <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
                {suggestion.description}
              </p>
              <div className="flex items-center justify-between">
                {suggestion.suggestedDate && (
                  <div className="flex items-center gap-1 text-xs text-gray-500">
                    <Clock className="h-3 w-3" />
                    {suggestion.suggestedDate.toLocaleDateString()}
                  </div>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleCreateSuggestion(suggestion)}
                  className="h-6 px-2 text-xs"
                >
                  <Plus className="h-3 w-3 mr-1" />
                  Create
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Quick Actions */}
      <div className="space-y-2">
        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">
          Quick Actions
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="sm" className="h-8 text-xs">
            <Filter className="h-3 w-3 mr-1" />
            Smart Filter
          </Button>
          <Button variant="outline" size="sm" className="h-8 text-xs">
            <CheckCircle className="h-3 w-3 mr-1" />
            Bulk Complete
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ReminderIntelligencePanel;
