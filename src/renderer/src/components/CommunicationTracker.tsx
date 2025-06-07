import React, { useState, useEffect, useMemo } from 'react';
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
import { cn } from '../utils/cn';

import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Progress } from './ui/progress';
import { DateRangePicker } from './ui/date-range-picker';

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

const CommunicationTracker: React.FC<CommunicationTrackerProps> = ({
  companyId,
  companyName,
  contacts,
  dateRange
}) => {
  const [events, setEvents] = useState<CommunicationEvent[]>([]);
  const [stats, setStats] = useState<CommunicationStats | null>(null);
  const [insights, setInsights] = useState<CommunicationInsight[]>([]);
  const [contactSummaries, setContactSummaries] = useState<ContactCommunicationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<string[]>(['email', 'call', 'meeting']);
  const [selectedDirection, setSelectedDirection] = useState<string>('all');
  const [selectedContact, setSelectedContact] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'timestamp' | 'priority' | 'contact'>('timestamp');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  useEffect(() => {
    loadCommunicationData();
  }, [companyId, dateRange]);

  const loadCommunicationData = async () => {
    setLoading(true);
    
    try {
      // Load communication events
      const eventsData = await loadCommunicationEvents();
      setEvents(eventsData);

      // Calculate statistics
      const statsData = calculateCommunicationStats(eventsData);
      setStats(statsData);

      // Generate insights
      const insightsData = generateCommunicationInsights(eventsData, statsData);
      setInsights(insightsData);

      // Create contact summaries
      const summariesData = createContactSummaries(eventsData);
      setContactSummaries(summariesData);

    } catch (error) {
      console.error('Error loading communication data:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadCommunicationEvents = async (): Promise<CommunicationEvent[]> => {
    // In a real implementation, this would load from email APIs, CRM, etc.
    // For now, we'll generate sample data
    
    const sampleEvents: CommunicationEvent[] = [];
    const eventTypes: CommunicationEvent['type'][] = ['email', 'call', 'meeting', 'message'];
    const directions: CommunicationEvent['direction'][] = ['inbound', 'outbound'];
    const statuses: CommunicationEvent['status'][] = ['sent', 'received', 'completed'];
    const priorities: CommunicationEvent['priority'][] = ['high', 'medium', 'low'];
    const sentiments: CommunicationEvent['sentiment'][] = ['positive', 'neutral', 'negative'];

    // Generate events for each contact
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
          next_action: Math.random() > 0.5 ? generateNextAction() : undefined,
          metadata: {}
        });
      }
    });

    return sampleEvents.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  };

  const calculateCommunicationStats = (events: CommunicationEvent[]): CommunicationStats => {
    const byType = events.reduce((acc, event) => {
      acc[event.type] = (acc[event.type] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const byDirection = events.reduce((acc, event) => {
      acc[event.direction] = (acc[event.direction] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    const sentimentDistribution = events.reduce((acc, event) => {
      if (event.sentiment) {
        acc[event.sentiment] = (acc[event.sentiment] || 0) + 1;
      }
      return acc;
    }, {} as Record<string, number>);

    // Calculate response rate
    const outboundEvents = events.filter(e => e.direction === 'outbound');
    const responded = outboundEvents.filter(e => 
      events.some(response => 
        response.contactId === e.contactId && 
        response.direction === 'inbound' && 
        new Date(response.timestamp) > new Date(e.timestamp)
      )
    );
    const responseRate = outboundEvents.length > 0 ? (responded.length / outboundEvents.length) * 100 : 0;

    // Calculate average response time (simplified)
    const averageResponseTime = 24 + Math.random() * 48; // 24-72 hours

    return {
      totalEvents: events.length,
      byType,
      byDirection,
      responseRate,
      averageResponseTime,
      sentimentDistribution,
      recentTrends: {
        period: '30 days',
        change: Math.floor(Math.random() * 40) - 20,
        direction: Math.random() > 0.5 ? 'up' : 'down'
      }
    };
  };

  const generateCommunicationInsights = (
    events: CommunicationEvent[], 
    stats: CommunicationStats
  ): CommunicationInsight[] => {
    const insights: CommunicationInsight[] = [];

    // Response rate analysis
    if (stats.responseRate < 50) {
      insights.push({
        type: 'warning',
        title: 'Low Response Rate',
        description: `Response rate is ${Math.round(stats.responseRate)}%, below the recommended 60%`,
        confidence: 0.9,
        impact: 'high',
        actionable: true,
        suggestedActions: [
          'Review email subject lines',
          'Personalize outreach messages',
          'Follow up with phone calls',
          'Optimize send times'
        ],
        relatedEvents: events.filter(e => e.direction === 'outbound').slice(0, 5).map(e => e.id)
      });
    }

    // Communication frequency analysis
    const recentEvents = events.filter(e => 
      new Date(e.timestamp) > new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    );
    
    if (recentEvents.length < 10) {
      insights.push({
        type: 'recommendation',
        title: 'Increase Communication Frequency',
        description: 'Recent communication volume is low. Consider more regular touchpoints.',
        confidence: 0.7,
        impact: 'medium',
        actionable: true,
        suggestedActions: [
          'Schedule weekly check-ins',
          'Send monthly newsletters',
          'Share relevant industry updates'
        ],
        relatedEvents: recentEvents.map(e => e.id)
      });
    }

    // Sentiment analysis
    const negativeEvents = events.filter(e => e.sentiment === 'negative');
    if (negativeEvents.length > events.length * 0.2) {
      insights.push({
        type: 'warning',
        title: 'Negative Sentiment Detected',
        description: 'High proportion of communications have negative sentiment',
        confidence: 0.8,
        impact: 'high',
        actionable: true,
        suggestedActions: [
          'Address customer concerns',
          'Improve service quality',
          'Schedule face-to-face meetings'
        ],
        relatedEvents: negativeEvents.slice(0, 3).map(e => e.id)
      });
    }

    // Pending responses
    const pendingResponses = events.filter(e => e.response_required && !e.follow_up_scheduled);
    if (pendingResponses.length > 5) {
      insights.push({
        type: 'warning',
        title: 'Pending Responses',
        description: `${pendingResponses.length} communications require responses`,
        confidence: 1.0,
        impact: 'medium',
        actionable: true,
        suggestedActions: [
          'Review pending items',
          'Set response deadlines',
          'Delegate follow-ups'
        ],
        relatedEvents: pendingResponses.map(e => e.id)
      });
    }

    return insights;
  };

  const createContactSummaries = (events: CommunicationEvent[]): ContactCommunicationSummary[] => {
    const summaries: Record<string, ContactCommunicationSummary> = {};

    events.forEach(event => {
      if (!event.contactId) return;

      if (!summaries[event.contactId]) {
        summaries[event.contactId] = {
          contactId: event.contactId,
          contactName: event.contactName,
          totalEvents: 0,
          lastContact: event.timestamp,
          averageResponseTime: 0,
          preferredChannel: 'email',
          sentiment: 'neutral',
          engagement: 50,
          pendingResponses: 0,
        };
      }

      const summary = summaries[event.contactId];
      summary.totalEvents++;
      
      if (new Date(event.timestamp) > new Date(summary.lastContact)) {
        summary.lastContact = event.timestamp;
      }

      if (event.response_required && !event.follow_up_scheduled) {
        summary.pendingResponses++;
      }
    });

    // Calculate additional metrics
    Object.values(summaries).forEach(summary => {
      const contactEvents = events.filter(e => e.contactId === summary.contactId);
      
      // Preferred channel
      const channelCounts = contactEvents.reduce((acc, event) => {
        acc[event.type] = (acc[event.type] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);
      
      summary.preferredChannel = Object.entries(channelCounts)
        .sort(([,a], [,b]) => b - a)[0]?.[0] || 'email';

      // Overall sentiment
      const sentiments = contactEvents.filter(e => e.sentiment).map(e => e.sentiment!);
      const positiveCount = sentiments.filter(s => s === 'positive').length;
      const negativeCount = sentiments.filter(s => s === 'negative').length;
      
      if (positiveCount > negativeCount) {
        summary.sentiment = 'positive';
      } else if (negativeCount > positiveCount) {
        summary.sentiment = 'negative';
      } else {
        summary.sentiment = 'neutral';
      }

      // Engagement score
      summary.engagement = Math.min(100, (summary.totalEvents * 5) + (positiveCount * 10) - (negativeCount * 15));
    });

    return Object.values(summaries).sort((a, b) => b.totalEvents - a.totalEvents);
  };

  // Filtering and sorting
  const filteredEvents = useMemo(() => {
    return events.filter(event => {
      // Type filter
      if (!selectedTypes.includes(event.type)) return false;
      
      // Direction filter
      if (selectedDirection !== 'all' && event.direction !== selectedDirection) return false;
      
      // Contact filter
      if (selectedContact !== 'all' && event.contactId !== selectedContact) return false;
      
      // Status filter
      if (selectedStatus !== 'all' && event.status !== selectedStatus) return false;
      
      // Search filter
      if (searchTerm) {
        const searchLower = searchTerm.toLowerCase();
        return (
          event.contactName.toLowerCase().includes(searchLower) ||
          event.subject?.toLowerCase().includes(searchLower) ||
          event.content?.toLowerCase().includes(searchLower)
        );
      }
      
      return true;
    });
  }, [events, selectedTypes, selectedDirection, selectedContact, selectedStatus, searchTerm]);

  const sortedEvents = useMemo(() => {
    return [...filteredEvents].sort((a, b) => {
      let aValue: any;
      let bValue: any;
      
      switch (sortBy) {
        case 'timestamp':
          aValue = new Date(a.timestamp);
          bValue = new Date(b.timestamp);
          break;
        case 'priority':
          const priorityOrder = { high: 3, medium: 2, low: 1 };
          aValue = priorityOrder[a.priority];
          bValue = priorityOrder[b.priority];
          break;
        case 'contact':
          aValue = a.contactName;
          bValue = b.contactName;
          break;
        default:
          return 0;
      }
      
      if (sortOrder === 'asc') {
        return aValue < bValue ? -1 : aValue > bValue ? 1 : 0;
      } else {
        return aValue > bValue ? -1 : aValue < bValue ? 1 : 0;
      }
    });
  }, [filteredEvents, sortBy, sortOrder]);

  // Event handlers
  const handleExport = () => {
    const exportData = {
      company: companyName,
      events: sortedEvents,
      stats,
      insights,
      contactSummaries,
      exportDate: new Date().toISOString()
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { 
      type: 'application/json' 
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${companyName.replace(/\s+/g, '_')}_communications.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Helper functions
  const generateSubject = (type: string, direction: string): string => {
    const subjects = {
      email: direction === 'outbound' ? [
        'Follow-up on our conversation',
        'Proposal for partnership',
        'Quarterly review meeting',
        'Product demo request'
      ] : [
        'Re: Partnership opportunity',
        'Question about services',
        'Meeting confirmation',
        'Feedback on proposal'
      ],
      call: ['Phone call'],
      meeting: ['Team meeting', 'Strategy session', 'Product demo'],
      message: ['Quick question', 'Update on project']
    };
    
    const options = subjects[type as keyof typeof subjects] || ['Communication'];
    return options[Math.floor(Math.random() * options.length)];
  };

  const generateContent = (type: string): string => {
    const contents = {
      email: 'Detailed email content discussing business opportunities...',
      call: 'Phone conversation summary and key points discussed...',
      meeting: 'Meeting notes and action items from our discussion...',
      message: 'Brief message exchange on specific topic...'
    };
    
    return contents[type as keyof typeof contents] || 'Communication content...';
  };

  const generateTags = (): string[] => {
    const allTags = ['urgent', 'follow-up', 'proposal', 'meeting', 'demo', 'contract', 'support'];
    const count = Math.floor(Math.random() * 3);
    return allTags.slice(0, count);
  };

  const generateMeetingOutcome = (): string => {
    const outcomes = [
      'Positive - moving forward',
      'Need more information',
      'Proposal requested',
      'Follow-up scheduled',
      'Decision pending'
    ];
    return outcomes[Math.floor(Math.random() * outcomes.length)];
  };

  const generateNextAction = (): string => {
    const actions = [
      'Send proposal',
      'Schedule follow-up',
      'Provide additional information',
      'Internal discussion',
      'Contract review'
    ];
    return actions[Math.floor(Math.random() * actions.length)];
  };

  const getEventIcon = (type: CommunicationEvent['type']) => {
    switch (type) {
      case 'email': return <Mail className="h-4 w-4" />;
      case 'call': return <Phone className="h-4 w-4" />;
      case 'meeting': return <Users className="h-4 w-4" />;
      case 'video_call': return <Video className="h-4 w-4" />;
      case 'message': return <MessageSquare className="h-4 w-4" />;
      default: return <Mail className="h-4 w-4" />;
    }
  };

  const getSentimentColor = (sentiment?: string) => {
    switch (sentiment) {
      case 'positive': return 'text-green-600 bg-green-100';
      case 'negative': return 'text-red-600 bg-red-100';
      case 'neutral': return 'text-gray-600 bg-gray-100';
      default: return 'text-gray-600 bg-gray-100';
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
      {/* Header Controls */}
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
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Search</label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
                <Input
                  placeholder="Search communications..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10"
                />
              </div>
            </div>
            
            <div>
              <label className="text-sm font-medium mb-2 block">Type</label>
              <Select value={selectedTypes.join(',')} onValueChange={(v) => setSelectedTypes(v.split(','))}>
                <SelectTrigger>
                  <SelectValue placeholder="Select types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="email,call,meeting">All Types</SelectItem>
                  <SelectItem value="email">Email Only</SelectItem>
                  <SelectItem value="call">Calls Only</SelectItem>
                  <SelectItem value="meeting">Meetings Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            <div>
              <label className="text-sm font-medium mb-2 block">Direction</label>
              <Select value={selectedDirection} onValueChange={setSelectedDirection}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="inbound">Inbound</SelectItem>
                  <SelectItem value="outbound">Outbound</SelectItem>
                </SelectContent>
              </Select>
            </div>
            
            <div>
              <label className="text-sm font-medium mb-2 block">Contact</label>
              <Select value={selectedContact} onValueChange={setSelectedContact}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Contacts</SelectItem>
                  {contacts.map(contact => (
                    <SelectItem key={contact.id} value={contact.id}>
                      {contact.first_name} {contact.last_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            <div>
              <label className="text-sm font-medium mb-2 block">Date Range</label>
              <DateRangePicker />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Stats Overview */}
      {stats && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Total Communications</p>
                  <p className="text-2xl font-bold">{stats.totalEvents}</p>
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    {stats.recentTrends.direction === 'up' ? 
                      <TrendingUp className="h-3 w-3 text-green-500" /> : 
                      <TrendingDown className="h-3 w-3 text-red-500" />
                    }
                    {Math.abs(stats.recentTrends.change)}% {stats.recentTrends.period}
                  </div>
                </div>
                <Activity className="h-8 w-8 text-blue-500" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Response Rate</p>
                  <p className="text-2xl font-bold">{Math.round(stats.responseRate)}%</p>
                  <p className="text-xs text-muted-foreground">
                    {stats.byDirection.outbound || 0} sent, {stats.byDirection.inbound || 0} received
                  </p>
                </div>
                <Target className="h-8 w-8 text-green-500" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Avg Response Time</p>
                  <p className="text-2xl font-bold">{Math.round(stats.averageResponseTime)}h</p>
                  <p className="text-xs text-muted-foreground">
                    Industry avg: 48h
                  </p>
                </div>
                <Timer className="h-8 w-8 text-orange-500" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-muted-foreground">Sentiment</p>
                  <div className="flex items-center gap-2 mt-1">
                    <div className="text-green-600 text-sm">
                      {Math.round((stats.sentimentDistribution.positive || 0) / stats.totalEvents * 100)}%
                    </div>
                    <div className="text-red-600 text-sm">
                      {Math.round((stats.sentimentDistribution.negative || 0) / stats.totalEvents * 100)}%
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">Positive / Negative</p>
                </div>
                <BarChart3 className="h-8 w-8 text-purple-500" />
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Main Content */}
      <Tabs defaultValue="timeline" className="space-y-4">
        <TabsList>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
          <TabsTrigger value="contacts">By Contact</TabsTrigger>
          <TabsTrigger value="insights">Insights</TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
        </TabsList>

        <TabsContent value="timeline" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>Communication Timeline</span>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{sortedEvents.length} events</Badge>
                  <Select value={sortBy} onValueChange={(v: any) => setSortBy(v)}>
                    <SelectTrigger className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="timestamp">Time</SelectItem>
                      <SelectItem value="priority">Priority</SelectItem>
                      <SelectItem value="contact">Contact</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {sortedEvents.slice(0, 20).map(event => (
                  <div key={event.id} className="flex items-start gap-4 p-4 border rounded-lg">
                    <div className="mt-1">
                      {getEventIcon(event.type)}
                    </div>
                    
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <span className="font-medium">{event.contactName}</span>
                        <Badge variant="outline" className={getSentimentColor(event.sentiment)}>
                          {event.sentiment}
                        </Badge>
                        <Badge variant="outline" className={getPriorityColor(event.priority)}>
                          {event.priority}
                        </Badge>
                        {event.direction === 'outbound' && (
                          <Badge variant="outline" className="text-blue-600 bg-blue-100">
                            <Send className="h-3 w-3 mr-1" />
                            Sent
                          </Badge>
                        )}
                        {event.response_required && (
                          <Badge variant="outline" className="text-orange-600 bg-orange-100">
                            <Flag className="h-3 w-3 mr-1" />
                            Response Needed
                          </Badge>
                        )}
                      </div>
                      
                      {event.subject && (
                        <h4 className="font-medium mb-1">{event.subject}</h4>
                      )}
                      
                      <p className="text-sm text-muted-foreground mb-2">
                        {event.content?.substring(0, 100)}...
                      </p>
                      
                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <span>{new Date(event.timestamp).toLocaleString()}</span>
                        {event.duration && (
                          <span>{event.duration} minutes</span>
                        )}
                        {event.next_action && (
                          <span className="text-blue-600">Next: {event.next_action}</span>
                        )}
                      </div>
                      
                      {event.tags.length > 0 && (
                        <div className="flex gap-1 mt-2">
                          {event.tags.map(tag => (
                            <Badge key={tag} variant="secondary" className="text-xs">
                              {tag}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                    
                    <div className="flex items-center gap-2">
                      <Button variant="ghost" size="sm">
                        <Eye className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="contacts" className="space-y-4">
          <div className="grid gap-4">
            {contactSummaries.map(summary => (
              <Card key={summary.contactId}>
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <h4 className="font-medium">{summary.contactName}</h4>
                        <Badge variant="outline" className={getSentimentColor(summary.sentiment)}>
                          {summary.sentiment}
                        </Badge>
                        <Badge variant="outline">
                          {summary.preferredChannel}
                        </Badge>
                      </div>
                      
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div>
                          <span className="text-sm text-muted-foreground">Total Events</span>
                          <p className="font-semibold">{summary.totalEvents}</p>
                        </div>
                        
                        <div>
                          <span className="text-sm text-muted-foreground">Last Contact</span>
                          <p className="font-semibold">
                            {new Date(summary.lastContact).toLocaleDateString()}
                          </p>
                        </div>
                        
                        <div>
                          <span className="text-sm text-muted-foreground">Engagement</span>
                          <div className="flex items-center gap-2">
                            <Progress value={summary.engagement} className="h-2 flex-1" />
                            <span className="text-sm font-semibold">{summary.engagement}%</span>
                          </div>
                        </div>
                        
                        <div>
                          <span className="text-sm text-muted-foreground">Pending</span>
                          <p className="font-semibold">
                            {summary.pendingResponses} responses
                          </p>
                        </div>
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm">
                        <Mail className="h-4 w-4 mr-1" />
                        Email
                      </Button>
                      <Button variant="outline" size="sm">
                        <Phone className="h-4 w-4 mr-1" />
                        Call
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="insights" className="space-y-4">
          <div className="grid gap-4">
            {insights.map((insight, index) => (
              <Card key={index}>
                <CardContent className="p-6">
                  <div className="flex items-start gap-3">
                    {insight.type === 'opportunity' && <Target className="h-5 w-5 text-green-500 mt-0.5" />}
                    {insight.type === 'warning' && <AlertTriangle className="h-5 w-5 text-red-500 mt-0.5" />}
                    {insight.type === 'trend' && <TrendingUp className="h-5 w-5 text-blue-500 mt-0.5" />}
                    {insight.type === 'recommendation' && <Zap className="h-5 w-5 text-purple-500 mt-0.5" />}
                    
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-2">
                        <h4 className="font-medium">{insight.title}</h4>
                        <Badge variant="outline">
                          {Math.round(insight.confidence * 100)}% confidence
                        </Badge>
                        <Badge variant="outline" className={
                          insight.impact === 'high' ? 'text-red-600' :
                          insight.impact === 'medium' ? 'text-yellow-600' : 'text-green-600'
                        }>
                          {insight.impact} impact
                        </Badge>
                      </div>
                      
                      <p className="text-muted-foreground mb-4">{insight.description}</p>
                      
                      {insight.actionable && insight.suggestedActions.length > 0 && (
                        <div>
                          <h5 className="font-medium text-sm mb-2">Suggested Actions:</h5>
                          <ul className="list-disc list-inside space-y-1">
                            {insight.suggestedActions.map((action, i) => (
                              <li key={i} className="text-sm text-muted-foreground">{action}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="analytics" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Communication Types</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {stats && Object.entries(stats.byType).map(([type, count]) => (
                    <div key={type} className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {getEventIcon(type as any)}
                        <span className="capitalize">{type}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Progress value={(count / stats.totalEvents) * 100} className="w-20 h-2" />
                        <span className="text-sm font-semibold">{count}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Response Analytics</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-sm">Response Rate</span>
                      <span className="text-sm font-semibold">{Math.round(stats?.responseRate || 0)}%</span>
                    </div>
                    <Progress value={stats?.responseRate || 0} className="h-2" />
                  </div>
                  
                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-sm">Avg Response Time</span>
                      <span className="text-sm font-semibold">{Math.round(stats?.averageResponseTime || 0)}h</span>
                    </div>
                    <Progress value={Math.min((stats?.averageResponseTime || 0) / 72 * 100, 100)} className="h-2" />
                  </div>
                  
                  {stats && (
                    <div className="pt-2 border-t">
                      <h5 className="font-medium text-sm mb-2">Sentiment Distribution</h5>
                      <div className="space-y-2">
                        <div className="flex justify-between text-sm">
                          <span className="text-green-600">Positive</span>
                          <span>{Math.round((stats.sentimentDistribution.positive || 0) / stats.totalEvents * 100)}%</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-gray-600">Neutral</span>
                          <span>{Math.round((stats.sentimentDistribution.neutral || 0) / stats.totalEvents * 100)}%</span>
                        </div>
                        <div className="flex justify-between text-sm">
                          <span className="text-red-600">Negative</span>
                          <span>{Math.round((stats.sentimentDistribution.negative || 0) / stats.totalEvents * 100)}%</span>
                        </div>
                      </div>
                    </div>
                  )}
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