import React, { useState, useEffect, useMemo } from 'react';
import { logger } from '../utils/logger';
import { 
  Mail, 
  Phone, 
  MessageSquare, 
  Video,
  Calendar,
  Send,
  Inbox,
  Clock,
  TrendingUp,
  TrendingDown,
  User,
  Users,
  Filter,
  Search,
  Download,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  Timer,
  BarChart3,
  PieChart,
  Activity,
  Target,
  Zap,
  Eye,
  Archive,
  Flag
} from 'lucide-react';
import { cn } from "../utils/cn";

import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Progress } from './ui/progress';
import { DateRangePicker } from './ui/DateRangePicker';

// Import the separated components
import CommunicationStatsComponent, { calculateCommunicationStats } from './CommunicationStats';
import CommunicationInsights, { generateCommunicationInsights } from './CommunicationInsights';
import CommunicationFilters, { applyFilters } from './CommunicationFilters';

interface CommunicationEvent {
  id: string;
  type: 'email' | 'call' | 'meeting' | 'message' | 'video_call' | 'note';
  direction: 'inbound' | 'outbound';
  contactId?: string;
  contactName: string;
  contactEmail?: string;
  subject?: string;
  content?: string;
  timestamp: string;
  duration?: number; // in minutes
  status: 'sent' | 'received' | 'scheduled' | 'completed' | 'missed' | 'cancelled';
  priority: 'high' | 'medium' | 'low';
  tags: string[];
  sentiment?: 'positive' | 'neutral' | 'negative';
  response_required: boolean;
  response_deadline?: string;
  follow_up_scheduled?: boolean;
  attachments?: string[];
  meeting_outcome?: string;
  next_action?: string;
  metadata: Record<string, any>;
}

interface CommunicationStats {
  totalEvents: number;
  byType: Record<string, number>;
  byDirection: Record<string, number>;
  responseRate: number;
  averageResponseTime: number; // in hours
  sentimentDistribution: Record<string, number>;
  recentTrends: {
    period: string;
    change: number;
    direction: 'up' | 'down' | 'stable';
  };
}

interface CommunicationInsight {
  type: 'opportunity' | 'warning' | 'trend' | 'recommendation';
  title: string;
  description: string;
  confidence: number;
  impact: 'high' | 'medium' | 'low';
  actionable: boolean;
  suggestedActions: string[];
  relatedEvents: string[];
}

interface ContactCommunicationSummary {
  contactId: string;
  contactName: string;
  totalEvents: number;
  lastContact: string;
  averageResponseTime: number;
  preferredChannel: string;
  sentiment: 'positive' | 'neutral' | 'negative';
  engagement: number; // 0-100 score
  pendingResponses: number;
  nextScheduled?: string;
}

interface CommunicationTrackerProps {
  companyId: string;
  companyName: string;
  contacts: any[];
  dateRange?: { from: Date; to: Date };
}

interface FilterState {
  searchTerm: string;
  selectedTypes: string[];
  selectedDirection: string;
  selectedContact: string;
  selectedStatus: string;
  selectedPriority: string;
  selectedSentiment: string;
  dateRange?: { from: Date; to: Date };
  showResponseRequired: boolean;
  showWithAttachments: boolean;
}

const CommunicationTracker: React.FC<CommunicationTrackerProps> = ({
  companyId,
  companyName,
  contacts,
  dateRange
}) => {
  const [events, setEvents] = useState<CommunicationEvent[]>([]);
  const [contactSummaries, setContactSummaries] = useState<ContactCommunicationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<'timestamp' | 'priority' | 'contact'>('timestamp');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  
  // Filter state
  const [filters, setFilters] = useState<FilterState>({
    searchTerm: '',
    selectedTypes: ['email', 'call', 'meeting'] as string[],
    selectedDirection: 'all',
    selectedContact: 'all',
    selectedStatus: 'all',
    selectedPriority: 'all',
    selectedSentiment: 'all',
    dateRange: dateRange,
    showResponseRequired: false,
    showWithAttachments: false
  });

  useEffect(() => {
    loadCommunicationData();
  }, [companyId, dateRange]);

  // Update filters when dateRange prop changes
  useEffect(() => {
    setFilters(prev => ({ ...prev, dateRange }));
  }, [dateRange]);

  // Calculate stats and insights from filtered events
  const filteredEvents = useMemo(() => applyFilters(events, filters), [events, filters]);
  const stats = useMemo(() => calculateCommunicationStats(filteredEvents), [filteredEvents]);
  const insights = useMemo(() => generateCommunicationInsights(filteredEvents, stats), [filteredEvents, stats]);

  const loadCommunicationData = async () => {
    setLoading(true);
    
    try {
      const eventsData = await loadCommunicationEvents();
      setEvents(eventsData);

      const summariesData = createContactSummaries(eventsData);
      setContactSummaries(summariesData);

    } catch (error) {
      logger.error('Error loading communication data:', { error });
    } finally {
      setLoading(false);
    }
  };

  const loadCommunicationEvents = async (): Promise<CommunicationEvent[]> => {
    // Generate sample data for demo
    const sampleEvents: CommunicationEvent[] = [];
    const eventTypes: CommunicationEvent['type'][] = ['email', 'call', 'meeting', 'message'];
    const directions: CommunicationEvent['direction'][] = ['inbound', 'outbound'];
    const statuses: CommunicationEvent['status'][] = ['sent', 'received', 'completed'];
    const priorities: CommunicationEvent['priority'][] = ['high', 'medium', 'low'];
    const sentiments: CommunicationEvent['sentiment'][] = ['positive', 'neutral', 'negative'];

    contacts.forEach(contact => {
      const eventCount = Math.floor(Math.random() * 15) + 5;
      
      for (let i = 0; i < eventCount; i++) {
        const type = eventTypes[Math.floor(Math.random() * eventTypes.length)];
        const direction = directions[Math.floor(Math.random() * directions.length)];
        const timestamp = new Date(Date.now() - Math.random() * 90 * 24 * 60 * 60 * 1000);
        
        sampleEvents.push({
          id: `event-${contact.id}-${i}`,
          type,
          direction,
          contactId: contact.id,
          contactName: `${contact.first_name} ${contact.last_name}`,
          contactEmail: contact.email,
          subject: generateSubject(type, direction),
          content: generateContent(type),
          timestamp: timestamp.toISOString(),
          duration: type === 'call' || type === 'meeting' ? Math.floor(Math.random() * 60) + 15 : undefined,
          status: statuses[Math.floor(Math.random() * statuses.length)],
          priority: priorities[Math.floor(Math.random() * priorities.length)],
          tags: generateTags(),
          sentiment: sentiments[Math.floor(Math.random() * sentiments.length)],
          response_required: Math.random() > 0.7,
          response_deadline: Math.random() > 0.8 ? 
            new Date(Date.now() + Math.random() * 7 * 24 * 60 * 60 * 1000).toISOString() : 
            undefined,
          follow_up_scheduled: Math.random() > 0.6,
          attachments: Math.random() > 0.8 ? ['document.pdf'] : [],
          meeting_outcome: type === 'meeting' ? generateMeetingOutcome() : undefined,
          next_action: Math.random() > 0.7 ? generateNextAction() : undefined,
          metadata: {}
        });
      }
    });

    return sampleEvents.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  };

  const createContactSummaries = (events: CommunicationEvent[]): ContactCommunicationSummary[] => {
    const summaries = new Map<string, ContactCommunicationSummary>();

    events.forEach(event => {
      if (!event.contactId) return;

      const existing = summaries.get(event.contactId);
      if (existing) {
        existing.totalEvents++;
        if (new Date(event.timestamp) > new Date(existing.lastContact)) {
          existing.lastContact = event.timestamp;
        }
      } else {
        summaries.set(event.contactId, {
          contactId: event.contactId,
          contactName: event.contactName,
          totalEvents: 1,
          lastContact: event.timestamp,
          averageResponseTime: Math.random() * 48,
          preferredChannel: event.type,
          sentiment: event.sentiment || 'neutral',
          engagement: Math.floor(Math.random() * 100),
          pendingResponses: Math.floor(Math.random() * 3),
          nextScheduled: Math.random() > 0.7 ? 
            new Date(Date.now() + Math.random() * 14 * 24 * 60 * 60 * 1000).toISOString() : 
            undefined
        });
      }
    });

    return Array.from(summaries.values()).sort((a, b) => b.totalEvents - a.totalEvents);
  };

  const handleExport = () => {
    const csvContent = [
      ['Date', 'Type', 'Direction', 'Contact', 'Subject', 'Status', 'Priority'].join(','),
      ...filteredEvents.map(event => [
        new Date(event.timestamp).toLocaleDateString(),
        event.type,
        event.direction,
        event.contactName,
        event.subject || '',
        event.status,
        event.priority
      ].join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `communication-data-${companyName}-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Helper functions for generating sample data
  const generateSubject = (type: string, direction: string): string => {
    const subjects = {
      email: direction === 'outbound' ? 'Follow-up on our conversation' : 'Re: Your inquiry',
      call: direction === 'outbound' ? 'Outbound call' : 'Incoming call',
      meeting: 'Project discussion',
      message: direction === 'outbound' ? 'Quick update' : 'Message received'
    };
    return subjects[type as keyof typeof subjects] || 'Communication';
  };

  const generateContent = (type: string): string => {
    const content = {
      email: 'Email communication content...',
      call: 'Phone conversation notes...',
      meeting: 'Meeting discussion summary...',
      message: 'Message content...'
    };
    return content[type as keyof typeof content] || 'Communication content...';
  };

  const generateTags = (): string[] => {
    const allTags = ['urgent', 'follow-up', 'proposal', 'meeting', 'contract', 'support'];
    return allTags.filter(() => Math.random() > 0.7).slice(0, 2);
  };

  const generateMeetingOutcome = (): string => {
    const outcomes = ['Productive discussion', 'Follow-up required', 'Deal progressing', 'Concerns raised'];
    return outcomes[Math.floor(Math.random() * outcomes.length)];
  };

  const generateNextAction = (): string => {
    const actions = ['Send proposal', 'Schedule follow-up', 'Review contract', 'Provide demo'];
    return actions[Math.floor(Math.random() * actions.length)];
  };

  const getEventIcon = (type: CommunicationEvent['type']) => {
    const icons = {
      email: Mail,
      call: Phone,
      meeting: Users,
      message: MessageSquare,
      video_call: Video,
      note: Archive
    };
    const Icon = icons[type];
    return <Icon className="h-4 w-4" />;
  };

  const getSentimentColor = (sentiment?: string) => {
    switch (sentiment) {
      case 'positive': return 'text-green-600';
      case 'negative': return 'text-red-600';
      default: return 'text-gray-600';
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high': return 'text-red-600 bg-red-100';
      case 'medium': return 'text-yellow-600 bg-yellow-100';
      case 'low': return 'text-green-600 bg-green-100';
      default: return 'text-gray-600 bg-gray-100';
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Card>
          <CardContent className="p-6">
            <div className="flex items-center justify-center">
              <Activity className="h-6 w-6 animate-pulse text-muted-foreground mr-2" />
              <span className="text-muted-foreground">Loading communication data...</span>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span className="flex items-center gap-2">
              <Activity className="h-5 w-5" />
              Communication Intelligence
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => loadCommunicationData()}>
                <RefreshCw className="h-4 w-4 mr-1" />
                Refresh
              </Button>
              <Button variant="outline" size="sm" onClick={handleExport}>
                <Download className="h-4 w-4 mr-1" />
                Export
              </Button>
            </div>
          </CardTitle>
        </CardHeader>
      </Card>

      {/* Filters */}
      <CommunicationFilters
        events={events}
        contacts={contacts}
        filters={filters}
        onFiltersChange={setFilters}
        onExport={handleExport}
        onRefresh={loadCommunicationData}
        loading={loading}
      />

      {/* Stats Overview */}
      <CommunicationStatsComponent events={filteredEvents} loading={loading} />

      {/* Insights */}
      <CommunicationInsights events={filteredEvents} stats={stats} loading={loading} />

      {/* Main Content */}
      <Tabs defaultValue="timeline" className="space-y-4">
        <TabsList>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="contacts">By Contact</TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
        </TabsList>

        <TabsContent value="timeline" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>Communication Timeline</span>
                <div className="flex items-center gap-2">
                  <Select value={sortBy} onValueChange={(value: any) => setSortBy(value)}>
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="timestamp">Date</SelectItem>
                      <SelectItem value="priority">Priority</SelectItem>
                      <SelectItem value="contact">Contact</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
                  >
                    {sortOrder === 'asc' ? '↑' : '↓'}
                  </Button>
                </div>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {filteredEvents.slice(0, 20).map(event => (
                  <div key={event.id} className="flex items-start gap-4 p-4 border rounded-lg">
                    <div className="flex-shrink-0">
                      {getEventIcon(event.type)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between">
                        <div>
                          <h4 className="font-medium">{event.subject}</h4>
                          <p className="text-sm text-muted-foreground">
                            {event.direction === 'outbound' ? 'To' : 'From'} {event.contactName}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {new Date(event.timestamp).toLocaleString()}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className={cn("text-xs", getPriorityColor(event.priority))}>
                            {event.priority}
                          </Badge>
                          {event.sentiment && (
                            <Badge variant="outline" className={cn("text-xs", getSentimentColor(event.sentiment))}>
                              {event.sentiment}
                            </Badge>
                          )}
                          {event.response_required && (
                            <Badge variant="outline" className="text-xs">
                              <AlertCircle className="h-3 w-3 mr-1" />
                              Response Required
                            </Badge>
                          )}
                        </div>
                      </div>
                      {event.tags.length > 0 && (
                        <div className="flex gap-1 mt-2">
                          {event.tags.map(tag => (
                            <Badge key={tag} variant="outline" className="text-xs">
                              {tag}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="contacts" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Communication by Contact</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {contactSummaries.slice(0, 10).map(summary => (
                  <div key={summary.contactId} className="flex items-center justify-between p-4 border rounded-lg">
                    <div className="flex items-center gap-4">
                      <div className="h-10 w-10 rounded-full bg-gray-200 flex items-center justify-center">
                        <User className="h-5 w-5 text-gray-600" />
                      </div>
                      <div>
                        <h4 className="font-medium">{summary.contactName}</h4>
                        <p className="text-sm text-muted-foreground">
                          {summary.totalEvents} communications
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-medium">
                        Last contact: {new Date(summary.lastContact).toLocaleDateString()}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <Badge variant="outline" className="text-xs">
                          {summary.preferredChannel}
                        </Badge>
                        <Badge variant="outline" className={cn("text-xs", getSentimentColor(summary.sentiment))}>
                          {summary.sentiment}
                        </Badge>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="analytics" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Communication Distribution</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {Object.entries(stats.byType).map(([type, count]) => (
                    <div key={type} className="flex items-center justify-between">
                      <span className="capitalize flex items-center gap-2">
                        {getEventIcon(type as CommunicationEvent['type'])}
                        {type.replace('_', ' ')}
                      </span>
                      <span className="font-medium">{count}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Response Metrics</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span>Total Communications</span>
                    <span className="font-medium">{stats.totalEvents}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Response Rate</span>
                    <span className="font-medium">{stats.responseRate}%</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Avg Response Time</span>
                    <span className="font-medium">{stats.averageResponseTime}h</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Outbound Messages</span>
                    <span className="font-medium">{stats.byDirection.outbound || 0}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Inbound Messages</span>
                    <span className="font-medium">{stats.byDirection.inbound || 0}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default CommunicationTracker;