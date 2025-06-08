import React from 'react';
import { Filter, Search, Download, RefreshCw, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Badge } from './ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { DateRangePicker } from './ui/DateRangePicker';
import { cn } from "../utils/Cn";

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
  duration?: number;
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

interface CommunicationFiltersProps {
  events: CommunicationEvent[];
  contacts: any[];
  filters: FilterState;
  onFiltersChange: (filters: FilterState) => void;
  onExport?: () => void;
  onRefresh?: () => void;
  loading?: boolean;
}

export const applyFilters = (
  events: CommunicationEvent[], 
  filters: FilterState
): CommunicationEvent[] => {
  return events.filter(event => {
    // Search term filter
    if (filters.searchTerm) {
      const searchLower = filters.searchTerm.toLowerCase();
      const searchFields = [
        event.contactName,
        event.subject,
        event.content,
        event.contactEmail,
        ...event.tags
      ].filter(Boolean);
      
      const matchesSearch = searchFields.some(field => 
        field?.toLowerCase().includes(searchLower)
      );
      
      if (!matchesSearch) return false;
    }

    // Type filter
    if (filters.selectedTypes.length > 0 && !filters.selectedTypes.includes(event.type)) {
      return false;
    }

    // Direction filter
    if (filters.selectedDirection !== 'all' && event.direction !== filters.selectedDirection) {
      return false;
    }

    // Contact filter
    if (filters.selectedContact !== 'all' && event.contactId !== filters.selectedContact) {
      return false;
    }

    // Status filter
    if (filters.selectedStatus !== 'all' && event.status !== filters.selectedStatus) {
      return false;
    }

    // Priority filter
    if (filters.selectedPriority !== 'all' && event.priority !== filters.selectedPriority) {
      return false;
    }

    // Sentiment filter
    if (filters.selectedSentiment !== 'all' && event.sentiment !== filters.selectedSentiment) {
      return false;
    }

    // Date range filter
    if (filters.dateRange) {
      const eventDate = new Date(event.timestamp);
      if (eventDate < filters.dateRange.from || eventDate > filters.dateRange.to) {
        return false;
      }
    }

    // Response required filter
    if (filters.showResponseRequired && !event.response_required) {
      return false;
    }

    // Attachments filter
    if (filters.showWithAttachments && (!event.attachments || event.attachments.length === 0)) {
      return false;
    }

    return true;
  });
};

export const getActiveFilterCount = (filters: FilterState): number => {
  let count = 0;
  
  if (filters.searchTerm) count++;
  if (filters.selectedTypes.length > 0) count++;
  if (filters.selectedDirection !== 'all') count++;
  if (filters.selectedContact !== 'all') count++;
  if (filters.selectedStatus !== 'all') count++;
  if (filters.selectedPriority !== 'all') count++;
  if (filters.selectedSentiment !== 'all') count++;
  if (filters.dateRange) count++;
  if (filters.showResponseRequired) count++;
  if (filters.showWithAttachments) count++;
  
  return count;
};

const CommunicationFilters: React.FC<CommunicationFiltersProps> = ({
  events,
  contacts,
  filters,
  onFiltersChange,
  onExport,
  onRefresh,
  loading = false
}) => {
  const activeFilterCount = getActiveFilterCount(filters);
  const filteredEvents = applyFilters(events, filters);

  const handleSearchChange = (value: string) => {
    onFiltersChange({ ...filters, searchTerm: value });
  };

  const handleTypeToggle = (type: string) => {
    const newTypes = filters.selectedTypes.includes(type)
      ? filters.selectedTypes.filter(t => t !== type)
      : [...filters.selectedTypes, type];
    onFiltersChange({ ...filters, selectedTypes: newTypes });
  };

  const handleDirectionChange = (direction: string) => {
    onFiltersChange({ ...filters, selectedDirection: direction });
  };

  const handleContactChange = (contactId: string) => {
    onFiltersChange({ ...filters, selectedContact: contactId });
  };

  const handleStatusChange = (status: string) => {
    onFiltersChange({ ...filters, selectedStatus: status });
  };

  const handlePriorityChange = (priority: string) => {
    onFiltersChange({ ...filters, selectedPriority: priority });
  };

  const handleSentimentChange = (sentiment: string) => {
    onFiltersChange({ ...filters, selectedSentiment: sentiment });
  };

  const handleDateRangeChange = (range: { from: Date; to: Date } | undefined) => {
    onFiltersChange({ ...filters, dateRange: range });
  };

  const handleBooleanFilterChange = (filterKey: keyof FilterState, value: boolean) => {
    onFiltersChange({ ...filters, [filterKey]: value });
  };

  const clearAllFilters = () => {
    onFiltersChange({
      searchTerm: '',
      selectedTypes: [],
      selectedDirection: 'all',
      selectedContact: 'all',
      selectedStatus: 'all',
      selectedPriority: 'all',
      selectedSentiment: 'all',
      dateRange: undefined,
      showResponseRequired: false,
      showWithAttachments: false
    });
  };

  const eventTypes = ['email', 'call', 'meeting', 'message', 'video_call', 'note'];
  const directions = [
    { value: 'all', label: 'All Directions' },
    { value: 'inbound', label: 'Inbound' },
    { value: 'outbound', label: 'Outbound' }
  ];
  const statuses = [
    { value: 'all', label: 'All Statuses' },
    { value: 'sent', label: 'Sent' },
    { value: 'received', label: 'Received' },
    { value: 'scheduled', label: 'Scheduled' },
    { value: 'completed', label: 'Completed' },
    { value: 'missed', label: 'Missed' },
    { value: 'cancelled', label: 'Cancelled' }
  ];
  const priorities = [
    { value: 'all', label: 'All Priorities' },
    { value: 'high', label: 'High Priority' },
    { value: 'medium', label: 'Medium Priority' },
    { value: 'low', label: 'Low Priority' }
  ];
  const sentiments = [
    { value: 'all', label: 'All Sentiments' },
    { value: 'positive', label: 'Positive' },
    { value: 'neutral', label: 'Neutral' },
    { value: 'negative', label: 'Negative' }
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Filter className="h-5 w-5" />
            Filters
            {activeFilterCount > 0 && (
              <Badge variant="outline" className="ml-2">
                {activeFilterCount} active
              </Badge>
            )}
          </CardTitle>
          <div className="flex items-center gap-2">
            {activeFilterCount > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={clearAllFilters}
                className="text-xs"
              >
                <X className="h-3 w-3 mr-1" />
                Clear All
              </Button>
            )}
            {onRefresh && (
              <Button
                variant="outline"
                size="sm"
                onClick={onRefresh}
                disabled={loading}
              >
                <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
              </Button>
            )}
            {onExport && (
              <Button
                variant="outline"
                size="sm"
                onClick={onExport}
                disabled={filteredEvents.length === 0}
              >
                <Download className="h-4 w-4 mr-1" />
                Export ({filteredEvents.length})
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search communications..."
            value={filters.searchTerm}
            onChange={(e) => handleSearchChange(e.target.value)}
            className="pl-10"
          />
        </div>

        {/* Date Range */}
        <div>
          <label className="text-sm font-medium mb-2 block">Date Range</label>
          <DateRangePicker
            value={filters.dateRange}
            onChange={handleDateRangeChange}
          />
        </div>

        {/* Type Filters */}
        <div>
          <label className="text-sm font-medium mb-2 block">Communication Types</label>
          <div className="flex flex-wrap gap-2">
            {eventTypes.map(type => (
              <Button
                key={type}
                variant={filters.selectedTypes.includes(type) ? "default" : "outline"}
                size="sm"
                onClick={() => handleTypeToggle(type)}
                className="capitalize"
              >
                {type.replace('_', ' ')}
              </Button>
            ))}
          </div>
        </div>

        {/* Select Filters */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="text-sm font-medium mb-2 block">Direction</label>
            <Select value={filters.selectedDirection} onValueChange={handleDirectionChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {directions.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-sm font-medium mb-2 block">Contact</label>
            <Select value={filters.selectedContact} onValueChange={handleContactChange}>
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
            <label className="text-sm font-medium mb-2 block">Status</label>
            <Select value={filters.selectedStatus} onValueChange={handleStatusChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statuses.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-sm font-medium mb-2 block">Priority</label>
            <Select value={filters.selectedPriority} onValueChange={handlePriorityChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {priorities.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-sm font-medium mb-2 block">Sentiment</label>
            <Select value={filters.selectedSentiment} onValueChange={handleSentimentChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sentiments.map(option => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Boolean Filters */}
        <div className="flex flex-wrap gap-4">
          <Button
            variant={filters.showResponseRequired ? "default" : "outline"}
            size="sm"
            onClick={() => handleBooleanFilterChange('showResponseRequired', !filters.showResponseRequired)}
          >
            Response Required
          </Button>
          <Button
            variant={filters.showWithAttachments ? "default" : "outline"}
            size="sm"
            onClick={() => handleBooleanFilterChange('showWithAttachments', !filters.showWithAttachments)}
          >
            Has Attachments
          </Button>
        </div>

        {/* Results Summary */}
        <div className="text-sm text-muted-foreground border-t pt-4">
          Showing {filteredEvents.length} of {events.length} communications
          {activeFilterCount > 0 && ` (${activeFilterCount} filters applied)`}
        </div>
      </CardContent>
    </Card>
  );
};

export default CommunicationFilters; 