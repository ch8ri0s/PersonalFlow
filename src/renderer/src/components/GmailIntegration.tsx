import React, { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Loader2, Mail, Calendar, CheckCircle, XCircle, AlertCircle } from 'lucide-react';
import { logger } from '../utils/logger';

// Mock toast function since we're not importing it properly
const toast = ({ title, description, variant = 'default' }: any) => {
  logger.info(`${variant === 'destructive' ? 'Error' : 'Info'}: ${title} - ${description}`);
};

interface GmailConnectionStatus {
  connected: boolean;
  email?: string;
  lastSync?: Date;
  error?: string;
}

interface GmailMessage {
  id: string;
  from: string;
  subject: string;
  date: Date;
  snippet: string;
}

interface GmailEvent {
  id: string;
  summary: string;
  start: Date;
  end: Date;
  attendees: string[];
}

export const GmailIntegration: React.FC = () => {
  const [connectionStatus, setConnectionStatus] = useState<GmailConnectionStatus>({ connected: false });
  const [isConnecting, setIsConnecting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [recentMessages, setRecentMessages] = useState<GmailMessage[]>([]);
  const [recentEvents, setRecentEvents] = useState<GmailEvent[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    checkConnectionStatus();
  }, []);

  const checkConnectionStatus = async (retryCount = 0) => {
    try {
      setIsLoading(true);
      const api = window.api as any;
      const response = await api.invoke('gmail:getConnectionStatus');
      
      // Handle the wrapped response format
      if (response.success && response.data) {
        setConnectionStatus(response.data);
        
        if (response.data.connected) {
          // Load recent data
          await loadRecentData();
        } else if (retryCount < 2) {
          // If not connected and we haven't retried too many times, 
          // wait a bit and try again (credentials might still be saving)
          setTimeout(() => {
            checkConnectionStatus(retryCount + 1);
          }, 1000);
          return;
        }
      } else {
        // Handle error response
        setConnectionStatus({ 
          connected: false, 
          error: response.error || 'Failed to get connection status' 
        });
      }
    } catch (error) {
      console.error('Error checking Gmail connection status:', error);
      if (retryCount < 2) {
        // Retry on error too
        setTimeout(() => {
          checkConnectionStatus(retryCount + 1);
        }, 1000);
        return;
      }
      toast({
        title: 'Error',
        description: 'Failed to check Gmail connection status',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const loadRecentData = async () => {
    try {
      const api = window.api as any;
      const [messagesResult, eventsResult] = await Promise.all([
        api.invoke('gmail:getRecentMessages', 10),
        api.invoke('gmail:getRecentCalendarEvents', 10),
      ]);

      if (messagesResult.success) {
        setRecentMessages(messagesResult.messages || []);
      }
      
      if (eventsResult.success) {
        setRecentEvents(eventsResult.events || []);
      }
    } catch (error) {
      console.error('Error loading recent Gmail data:', error);
    }
  };

  const handleConnect = async () => {
    try {
      setIsConnecting(true);
      const api = window.api as any;
      
      // Start OAuth flow
      const result = await api.invoke('gmail:startOAuth');
      
      if (result.success) {
        toast({
          title: 'Success',
          description: 'Gmail connected successfully!',
        });
        
        // Wait a moment for credentials to be fully saved before checking status
        setTimeout(async () => {
          await checkConnectionStatus();
        }, 500);
      } else {
        // Enhanced error handling with detailed information
        logger.error('Gmail OAuth failed:', {
          message: result.message,
          debugInfo: result.debugInfo,
          errorDetails: result.errorDetails
        });
        
        if (result.errorDetails) {
          logger.info('Error Type:', result.errorDetails.type);
          logger.info('Timestamp:', result.errorDetails.timestamp);
          logger.info('Message:', result.errorDetails.message);
          if (result.errorDetails.stack) {
            logger.info('Stack Trace:', result.errorDetails.stack);
          }
        }
        
        // Show user-friendly error message
        const errorMessage = result.message || 'Failed to connect to Gmail';
        let additionalInfo = '';
        
        // Add specific guidance based on error type
        if (result.debugInfo) {
          switch (result.debugInfo) {
            case 'Keychain/keytar secure storage error':
              additionalInfo = ' Please ensure keychain access is enabled for PersonalFlow.';
              break;
            case 'Missing or invalid Google OAuth configuration':
              additionalInfo = ' Please check your Google OAuth configuration in the app settings.';
              break;
            case 'Network connectivity issue':
              additionalInfo = ' Please check your internet connection and try again.';
              break;
            case 'Authentication timeout':
              additionalInfo = ' The authentication process timed out. Please try again.';
              break;
            case 'Permission/access denied error':
              additionalInfo = ' Please check your Google account permissions and try again.';
              break;
          }
        }
        
        toast({
          title: 'Connection Failed',
          description: errorMessage + additionalInfo,
          variant: 'destructive',
        });
        
        // Update connection status with error
        setConnectionStatus({ 
          connected: false, 
          error: errorMessage + additionalInfo 
        });
      }
    } catch (error) {
      console.error('Error connecting Gmail:', error);
      
      // Fallback error handling for unexpected errors
      let errorMessage = 'Failed to connect to Gmail';
      if (error instanceof Error) {
        errorMessage = error.message;
        
        // Check for specific error patterns
        if (error.message.includes('keytar') || error.message.includes('keychain')) {
          errorMessage = 'Unable to access secure storage. Please check your system keychain permissions.';
        } else if (error.message.includes('network') || error.message.includes('ECONNREFUSED')) {
          errorMessage = 'Network connection failed. Please check your internet connection.';
        }
      }
      
      toast({
        title: 'Connection Failed',
        description: errorMessage,
        variant: 'destructive',
      });
      
      setConnectionStatus({ 
        connected: false, 
        error: errorMessage 
      });
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      const api = window.api as any;
      const result = await api.invoke('gmail:disconnect');
      
      if (result.success) {
        setConnectionStatus({ connected: false });
        setRecentMessages([]);
        setRecentEvents([]);
        toast({
          title: 'Disconnected',
          description: 'Gmail has been disconnected successfully',
        });
      } else {
        throw new Error(result.message || 'Failed to disconnect');
      }
    } catch (error) {
      console.error('Error disconnecting Gmail:', error);
      toast({
        title: 'Error',
        description: 'Failed to disconnect Gmail',
        variant: 'destructive',
      });
    }
  };

  const handleSync = async () => {
    try {
      setIsSyncing(true);
      await loadRecentData();
      toast({
        title: 'Sync Complete',
        description: 'Gmail data has been synced successfully',
      });
    } catch (error) {
      console.error('Error syncing Gmail data:', error);
      toast({
        title: 'Sync Failed',
        description: 'Failed to sync Gmail data',
        variant: 'destructive',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const formatDate = (date: Date | string) => {
    const d = new Date(date);
    return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center p-6">
          <Loader2 className="h-6 w-6 animate-spin mr-2" />
          <span>Loading Gmail integration...</span>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Connection Status Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="h-5 w-5" />
            Gmail Integration
            {connectionStatus.connected ? (
              <Badge variant="default" className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">
                <CheckCircle className="h-3 w-3 mr-1" />
                Connected
              </Badge>
            ) : (
              <Badge variant="outline" className="bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200">
                <XCircle className="h-3 w-3 mr-1" />
                Disconnected
              </Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {connectionStatus.connected ? (
            <div className="space-y-4">
              <div>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  Connected as: <span className="font-medium">{connectionStatus.email}</span>
                </p>
                {connectionStatus.lastSync && (
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    Last sync: {formatDate(connectionStatus.lastSync)}
                  </p>
                )}
              </div>
              
              <div className="flex gap-2">
                <Button 
                  onClick={handleSync} 
                  disabled={isSyncing}
                  size="sm"
                >
                  {isSyncing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      Syncing...
                    </>
                  ) : (
                    'Sync Now'
                  )}
                </Button>
                <Button 
                  onClick={handleDisconnect} 
                  variant="outline"
                  size="sm"
                >
                  Disconnect
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Connect your Gmail account to automatically track email interactions and calendar events with your contacts.
              </p>
              
              <div className="bg-blue-50 dark:bg-blue-950 p-4 rounded-lg">
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5" />
                  <div className="text-sm">
                    <p className="font-medium text-blue-800 dark:text-blue-200">Privacy Notice</p>
                    <p className="text-blue-700 dark:text-blue-300 mt-1">
                      We only access email metadata (sender, recipient, subject, date) and calendar event titles/times. 
                      Email content and detailed calendar information are never stored or accessed.
                    </p>
                  </div>
                </div>
              </div>
              
              {connectionStatus.error && (
                <div className="bg-red-50 dark:bg-red-950 p-3 rounded-lg">
                  <p className="text-sm text-red-700 dark:text-red-300">
                    {connectionStatus.error}
                  </p>
                </div>
              )}
              
              <Button 
                onClick={handleConnect} 
                disabled={isConnecting}
                className="w-full sm:w-auto"
              >
                {isConnecting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Connecting...
                  </>
                ) : (
                  <>
                    <Mail className="h-4 w-4 mr-2" />
                    Connect Gmail
                  </>
                )}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Recent Activity Cards */}
      {connectionStatus.connected && (
        <div className="grid md:grid-cols-2 gap-6">
          {/* Recent Messages */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Mail className="h-4 w-4" />
                Recent Messages
              </CardTitle>
            </CardHeader>
            <CardContent>
              {recentMessages.length > 0 ? (
                <div className="space-y-3">
                  {recentMessages.slice(0, 5).map((message) => (
                    <div key={message.id} className="border-b border-gray-200 dark:border-gray-700 pb-2 last:border-b-0">
                      <div className="flex justify-between items-start">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                            {message.from}
                          </p>
                          <p className="text-sm text-gray-600 dark:text-gray-400 truncate">
                            {message.subject}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">
                            {formatDate(message.date)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  No recent messages found
                </p>
              )}
            </CardContent>
          </Card>

          {/* Recent Calendar Events */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Calendar className="h-4 w-4" />
                Recent Events
              </CardTitle>
            </CardHeader>
            <CardContent>
              {recentEvents.length > 0 ? (
                <div className="space-y-3">
                  {recentEvents.slice(0, 5).map((event) => (
                    <div key={event.id} className="border-b border-gray-200 dark:border-gray-700 pb-2 last:border-b-0">
                      <div className="flex justify-between items-start">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                            {event.summary}
                          </p>
                          <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">
                            {formatDate(event.start)}
                          </p>
                          {event.attendees.length > 0 && (
                            <p className="text-xs text-gray-500 dark:text-gray-500">
                              {event.attendees.length} attendee{event.attendees.length !== 1 ? 's' : ''}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  No recent events found
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}; 