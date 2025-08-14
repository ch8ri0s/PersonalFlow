import React, { useState, useEffect } from 'react';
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
  TrendingUp,
  Plug,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  Avatar,
  AvatarImage,
  AvatarFallback,
  Alert,
  AlertDescription,
} from '../../ui';
import { logger } from '../../utils/logger';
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

const GmailSuggestionsPanel: React.FC<GmailSuggestionsPanelProps> = ({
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
  onResetBlacklist,
}) => {
  const [gmailStatus, setGmailStatus] = useState<{
    isConnected: boolean;
    userEmail?: string;
    loading: boolean;
    error?: string;
  }>({
    isConnected: false,
    loading: true,
  });

  // Check Gmail connection status on component mount and retry if needed
  useEffect(() => {
    checkGmailStatus();

    // Retry after a short delay in case biometric service is still setting up
    const retryTimeout = setTimeout(() => {
      checkGmailStatus();
    }, 2000);

    // Additional retry after 5 seconds for slow initialization
    const longRetryTimeout = setTimeout(() => {
      checkGmailStatus();
    }, 5000);

    return () => {
      clearTimeout(retryTimeout);
      clearTimeout(longRetryTimeout);
    };
  }, []);

  const checkGmailStatus = async () => {
    try {
      setGmailStatus((prev) => ({ ...prev, loading: true, error: undefined }));
      const api = window.api as any;
      logger.debug('Checking Gmail connection status');
      logger.debug('Available API methods', {
        gmailMethods: Object.keys(api).filter((key) => key.includes('gmail')),
      });

      const response = await api['gmail:getConnectionStatus']();
      logger.debug('Gmail status API response', {
        success: response?.success,
        connected: response?.data?.connected,
      });
      logger.debug('Response data keys', {
        keys: response?.data ? Object.keys(response.data) : 'no data',
      });
      logger.debug('Full response data', { data: response?.data });

      if (response && response.success && response.data !== undefined) {
        logger.info('✅ Gmail status check successful:', {
          isConnected: response.data.isConnected,
          userEmail: response.data.userEmail,
          tokenExpiry: response.data.tokenExpiry,
          lastConnected: response.data.lastConnected,
        });

        // Special handling for the case where we have email but undefined connection status
        // This indicates successful authentication but timing issues with biometric service
        const hasEmail =
          response.data.userEmail && response.data.userEmail !== undefined;
        const isConnectedStatus = response.data.isConnected;

        if (hasEmail && isConnectedStatus === undefined) {
          logger.info(
            '⚠️ Detected email with undefined connection status - treating as connected'
          );
          setGmailStatus({
            isConnected: true,
            userEmail: response.data.userEmail,
            loading: false,
          });
        } else {
          setGmailStatus({
            isConnected: response.data.isConnected || false,
            userEmail: response.data.userEmail || undefined,
            loading: false,
          });
        }
      } else {
        logger.info('❌ Gmail status check failed:', response?.error);
        setGmailStatus({
          isConnected: false,
          loading: false,
          error: response?.error || 'Failed to check Gmail status',
        });
      }
    } catch (error) {
      logger.error('💥 Error checking Gmail status:', { error });
      setGmailStatus({
        isConnected: false,
        loading: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  };

  const handleConnectGmail = async () => {
    try {
      setGmailStatus((prev) => ({ ...prev, loading: true, error: undefined }));
      const api = window.api as any;
      const response = await api['gmail:startOAuth']();

      if (response.success) {
        // After OAuth flow completes, check status again
        setTimeout(() => {
          checkGmailStatus();
        }, 2000);
      } else {
        setGmailStatus((prev) => ({
          ...prev,
          loading: false,
          error: response.error || 'Failed to start Gmail OAuth',
        }));
      }
    } catch (error) {
      logger.error('Error connecting to Gmail:', { error });
      setGmailStatus((prev) => ({
        ...prev,
        loading: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }));
    }
  };
  const formatDate = (date: Date) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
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
            <Badge variant="subtle" className="ml-2">
              {suggestions.length} suggestions
            </Badge>
          )}
        </CardTitle>
        {gmailStatus.isConnected && (
          <Button
            onClick={() => onLoadSuggestions(true)}
            disabled={isLoading || gmailStatus.loading}
            size="sm"
            variant="outline"
          >
            {isLoading || gmailStatus.loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Refresh
          </Button>
        )}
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
            <AlertDescription className="text-green-700">
              {successMessage}
            </AlertDescription>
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

        {gmailStatus.loading && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin mr-2" />
            <span className="text-muted-foreground">
              Checking Gmail connection...
            </span>
          </div>
        )}

        {!gmailStatus.loading && !gmailStatus.isConnected && (
          <div className="text-center py-8">
            <Plug className="h-8 w-8 text-gray-400 mx-auto mb-4" />
            <p className="text-sm text-muted-foreground mb-4">
              Gmail is not connected. Connect your Gmail account to see contact
              suggestions.
            </p>
            <Button
              onClick={handleConnectGmail}
              disabled={gmailStatus.loading}
              className="flex items-center gap-2"
            >
              <Mail className="h-4 w-4" />
              Connect Gmail
            </Button>
            {gmailStatus.error && (
              <p className="text-sm text-red-600 mt-2">{gmailStatus.error}</p>
            )}
          </div>
        )}

        {!gmailStatus.loading &&
          gmailStatus.isConnected &&
          isLoading &&
          suggestions.length === 0 && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin mr-2" />
              <span className="text-muted-foreground">
                Loading Gmail suggestions...
              </span>
            </div>
          )}

        {!gmailStatus.loading &&
          gmailStatus.isConnected &&
          !isLoading &&
          suggestions.length === 0 && (
            <div className="text-center py-8">
              <Mail className="h-8 w-8 text-gray-400 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">
                No Gmail suggestions found
              </p>
              {gmailStatus.userEmail && (
                <p className="text-xs text-muted-foreground mt-1">
                  Connected as: {gmailStatus.userEmail}
                </p>
              )}
            </div>
          )}

        {!gmailStatus.loading &&
          gmailStatus.isConnected &&
          suggestions.length > 0 && (
            <div className="space-y-4">
              {suggestions.map((suggestion) => (
                <div
                  key={suggestion.id}
                  className="border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] rounded-[var(--radius-lg)] p-4 hover:bg-[var(--color-brand-50)] dark:hover:bg-[var(--color-brand-900)]/20 transition-colors"
                  data-llm-enhanced={!!suggestion.relevanceScore}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-start space-x-3 flex-1">
                      <Avatar className="h-10 w-10">
                        <AvatarImage src="" />
                        <AvatarFallback>
                          {suggestion.name
                            .split(' ')
                            .map((n) => n[0])
                            .join('')
                            .toUpperCase()}
                        </AvatarFallback>
                      </Avatar>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center space-x-2 mb-1">
                          <button
                            className="text-sm font-medium truncate text-left hover:text-[var(--color-brand-600)]"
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
                            <p className="text-[var(--color-brand-600)]">
                              Relationship: {suggestion.relationshipType}
                            </p>
                          )}
                          <p>
                            {formatFrequency(
                              suggestion.frequency,
                              suggestion.source
                            )}
                          </p>
                          <p>
                            Last contact: {formatDate(suggestion.lastContact)}
                          </p>
                          <p className="flex items-center">
                            From {suggestion.source}
                          </p>
                          {suggestion.analysisMetadata?.keyIndicators &&
                            suggestion.analysisMetadata.keyIndicators.length >
                              0 && (
                              <p className="text-[var(--color-brand-700)]">
                                Key:{' '}
                                {suggestion.analysisMetadata.keyIndicators
                                  .slice(0, 2)
                                  .join(', ')}
                              </p>
                            )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2 ml-4">
                      <button
                        className="text-[var(--color-red-600)] hover:text-[var(--color-red-700)] p-1"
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
                        {suggestion.suggestedAction === 'high_priority_add'
                          ? 'Priority Add'
                          : 'Add'}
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
                <div className="text-center pt-4 border-t border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)]">
                  <Button
                    onClick={onResetBlacklist}
                    variant="outline"
                    size="sm"
                  >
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

export default GmailSuggestionsPanel;
