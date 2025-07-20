import React from 'react';
import { 
  Mail, 
  UserPlus, 
  XCircle, 
  Loader2,
  RefreshCw,
  Globe,
  Building,
  ExternalLink,
  User,
  TrendingUp
} from 'lucide-react';
import { Button } from '../ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '../ui/card';
import { Badge } from '../ui/badge';
import { Avatar, AvatarImage, AvatarFallback } from '../ui/avatar';
import { Alert, AlertDescription } from '../ui/alert';
import type { ContactSuggestion } from '../../../../types/shared/ContactSuggestion';

interface GmailSuggestionsPanelProps {
  suggestions: ContactSuggestion[];
  isLoading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  offset: number;
  blacklistedIds: Set<string>;
  recentlyRejected: any | null;
  successMessage: string | null;
  error: string | null;
  onLoadSuggestions: (isRefresh?: boolean) => Promise<void>;
  onLoadMore: () => Promise<void>;
  onContactClick: (suggestion: ContactSuggestion) => void;
  onAddContact: (suggestion: ContactSuggestion) => void;
  onRejectSuggestion: (suggestion: ContactSuggestion) => Promise<void>;
  onUndoRejection: () => void;
  onResetBlacklist: () => void;
}

export const GmailSuggestionsPanel: React.FC<GmailSuggestionsPanelProps> = ({
  suggestions,
  isLoading,
  loadingMore,
  hasMore,
  offset,
  blacklistedIds,
  recentlyRejected,
  successMessage,
  error,
  onLoadSuggestions,
  onLoadMore,
  onContactClick,
  onAddContact,
  onRejectSuggestion,
  onUndoRejection,
  onResetBlacklist
}) => {
  const formatDate = (date: Date) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const formatFrequency = (frequency: number, source: string) => {
    if (source === 'gmail') {
      return `${frequency} email${frequency !== 1 ? 's' : ''}`;
    } else {
      return `${frequency} interaction${frequency !== 1 ? 's' : ''}`;
    }
  };

  const getRelevanceScoreClass = (score?: number) => {
    if (!score) return '';
    if (score >= 0.7) return 'high';
    if (score >= 0.4) return 'medium';
    return 'low';
  };

  const formatRelevanceScore = (score?: number) => {
    if (!score) return null;
    return `${Math.round(score * 100)}% relevant`;
  };

  const getSourceIcon = (source: string) => {
    switch (source) {
      case 'gmail':
        return <Mail className="h-4 w-4" />;
      case 'calendar':
        return <Building className="h-4 w-4" />;
      case 'linkedin':
        return <ExternalLink className="h-4 w-4" />;
      default:
        return <User className="h-4 w-4" />;
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium flex items-center">
          <Mail className="h-4 w-4 mr-2" />
          Gmail Contact Suggestions (LLM-Enhanced v2.0 🎯)
          {suggestions.length > 0 && (
            <Badge variant="secondary" className="ml-2">
              {suggestions.length} suggestions
            </Badge>
          )}
        </CardTitle>
        <Button 
          onClick={() => onLoadSuggestions(true)} 
          disabled={isLoading}
          size="sm"
          variant="outline"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          Refresh
        </Button>
      </CardHeader>

      <CardContent>
        {error && (
          <Alert className="mb-4">
            <XCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {successMessage && (
          <Alert className="mb-4">
            <TrendingUp className="h-4 w-4" />
            <AlertDescription className="text-green-700">{successMessage}</AlertDescription>
          </Alert>
        )}

        {recentlyRejected && (
          <Alert className="mb-4">
            <AlertDescription className="flex items-center justify-between">
              <span>Suggestion dismissed</span>
              <Button size="sm" variant="outline" onClick={onUndoRejection}>
                Undo
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {isLoading && suggestions.length === 0 && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin mr-2" />
            <span className="text-muted-foreground">Loading Gmail suggestions...</span>
          </div>
        )}

        {!isLoading && suggestions.length === 0 && (
          <div className="text-center py-8">
            <Mail className="h-8 w-8 text-gray-400 mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">
              No Gmail suggestions found
            </p>
          </div>
        )}

        {suggestions.length > 0 && (
          <div className="space-y-4">
            {suggestions.map((suggestion) => (
              <div 
                key={suggestion.id} 
                className="border rounded-lg p-4 hover:bg-gray-50 transition-colors"
                data-llm-enhanced={!!suggestion.relevanceScore}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-start space-x-3 flex-1">
                    <Avatar className="h-10 w-10">
                      <AvatarImage src="" />
                      <AvatarFallback>
                        {suggestion.name.split(' ').map(n => n[0]).join('').toUpperCase()}
                      </AvatarFallback>
                    </Avatar>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center space-x-2 mb-1">
                        <button
                          className="text-sm font-medium truncate hover:text-blue-600 text-left"
                          onClick={() => onContactClick(suggestion)}
                        >
                          {suggestion.name}
                        </button>
                        {suggestion.relevanceScore && (
                          <Badge 
                            className={`text-xs relevance-score ${getRelevanceScoreClass(suggestion.relevanceScore)}`}
                          >
                            {formatRelevanceScore(suggestion.relevanceScore)}
                          </Badge>
                        )}
                        <div className="flex items-center text-muted-foreground">
                          {getSourceIcon(suggestion.source)}
                        </div>
                      </div>

                      <div className="text-xs text-muted-foreground space-y-1">
                        <p className="truncate">{suggestion.email}</p>
                        {suggestion.additionalData?.company && (
                          <p className="truncate flex items-center">
                            <Building className="h-3 w-3 mr-1" />
                            {suggestion.additionalData.company}
                          </p>
                        )}
                        {suggestion.relationshipType && (
                          <p className="text-blue-600">
                            Relationship: {suggestion.relationshipType}
                          </p>
                        )}
                        <p>{formatFrequency(suggestion.frequency, suggestion.source)}</p>
                        <p>Last contact: {formatDate(suggestion.lastContact)}</p>
                        <p className="flex items-center">
                          From {suggestion.source}
                        </p>
                        {suggestion.analysisMetadata?.keyIndicators && 
                         suggestion.analysisMetadata.keyIndicators.length > 0 && (
                          <p className="text-purple-600">
                            Key: {suggestion.analysisMetadata.keyIndicators.slice(0, 2).join(', ')}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-2 ml-4">
                    <button
                      className="text-red-500 hover:text-red-700 p-1"
                      onClick={() => onRejectSuggestion(suggestion)}
                      aria-label="Reject suggestion"
                    >
                      ❌
                    </button>
                    
                    <Button
                      size="sm"
                      onClick={() => onAddContact(suggestion)}
                    >
                      <UserPlus className="h-3 w-3 mr-1" />
                      {suggestion.suggestedAction === 'high_priority_add' ? 'Priority Add' : 'Add'}
                    </Button>
                  </div>
                </div>
              </div>
            ))}

            {hasMore && (
              <div className="text-center">
                <Button 
                  onClick={onLoadMore} 
                  disabled={loadingMore}
                  variant="outline"
                >
                  {loadingMore ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : null}
                  Load More
                </Button>
              </div>
            )}

            {blacklistedIds.size > 0 && (
              <div className="text-center pt-4 border-t">
                <Button onClick={onResetBlacklist} variant="outline" size="sm">
                  Reset Blacklist ({blacklistedIds.size} dismissed)
                </Button>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};