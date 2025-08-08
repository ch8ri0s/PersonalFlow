import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Switch } from './ui/switch';
import { Badge } from './ui/badge';
import { AlertCircle, CheckCircle, ExternalLink, Eye, EyeOff } from 'lucide-react';
import { Alert, AlertDescription } from './ui/alert';
import { Separator } from './ui/separator';
import { logger } from '../utils/logger';

interface OpikConfiguration {
  enabled: boolean;
  apiKey?: string;
  endpoint?: string;
  projectName?: string;
  workspace?: string;
}

interface ConnectionStatus {
  connected: boolean;
  configuration: {
    enabled: boolean;
    hasApiKey: boolean;
    endpoint: string;
    projectName: string;
  };
}

export const OpikSettings: React.FC = () => {
  const [config, setConfig] = useState<OpikConfiguration>({
    enabled: false,
    apiKey: '',
    endpoint: 'https://www.comet.com/opik/api',
    projectName: 'PersonalFlow-CRM',
    workspace: 'default'
  });
  
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Load configuration on mount
  useEffect(() => {
    loadConfiguration();
  }, []);

  const loadConfiguration = async () => {
    setLoading(true);
    setError(null);
    
    try {
      const result = await window.api.opikGetConfiguration();
      if (result.success) {
        setConfig(result.data);
      } else {
        setError(result.error || 'Failed to load configuration');
      }
    } catch (err) {
      setError('Failed to communicate with backend');
      logger.error('Error loading Opik configuration:', { error: err });
    } finally {
      setLoading(false);
    }
  };

  const saveConfiguration = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    
    try {
      const result = await window.api.opikUpdateConfiguration(config);
      if (result.success) {
        setConfig(result.data);
        setSuccess('Configuration saved successfully');
        // Test connection after saving if enabled
        if (config.enabled) {
          await testConnection();
        }
      } else {
        setError(result.error || 'Failed to save configuration');
      }
    } catch (err) {
      setError('Failed to save configuration');
      logger.error('Error saving Opik configuration:', { error: err });
    } finally {
      setSaving(false);
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setError(null);
    
    try {
      const result = await window.api.opikTestConnection();
      if (result.success) {
        setConnectionStatus(result.data);
        if (result.data.connected) {
          setSuccess('Successfully connected to Opik!');
        } else {
          setError('Opik is not properly configured or connection failed');
        }
      } else {
        setError(result.error || 'Connection test failed');
        setConnectionStatus(null);
      }
    } catch (err) {
      setError('Failed to test connection');
      setConnectionStatus(null);
      logger.error('Error testing Opik connection:', { error: err });
    } finally {
      setTesting(false);
    }
  };

  const toggleEnabled = async (enabled: boolean) => {
    setConfig(prev => ({ ...prev, enabled }));
    
    if (!enabled) {
      // Clear connection status when disabling
      setConnectionStatus(null);
    }
  };

  const handleInputChange = (field: keyof OpikConfiguration, value: string) => {
    setConfig(prev => ({ ...prev, [field]: value }));
    setSuccess(null); // Clear success message when editing
  };

  // Clear messages after 5 seconds
  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => setSuccess(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [success]);

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Opik LLM Observability</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center p-6">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900"></div>
            <span className="ml-2">Loading configuration...</span>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Opik LLM Observability
          {connectionStatus?.connected && (
            <Badge variant="outline" className="text-green-600 border-green-600">
              <CheckCircle className="w-3 h-3 mr-1" />
              Connected
            </Badge>
          )}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          Configure Opik to monitor and evaluate your LLM interactions. Track performance, costs, and quality metrics.
        </p>
      </CardHeader>
      
      <CardContent className="space-y-6">
        {/* Enable/Disable Toggle */}
        <div className="flex items-center justify-between">
          <div>
            <Label htmlFor="opik-enabled" className="text-base font-medium">
              Enable Opik Observability
            </Label>
            <p className="text-sm text-muted-foreground">
              Monitor all LLM calls and interactions
            </p>
          </div>
          <Switch
            checked={config.enabled}
            onCheckedChange={toggleEnabled}
          />
        </div>

        {config.enabled && (
          <>
            <Separator />
            
            {/* API Key */}
            <div className="space-y-2">
              <Label htmlFor="opik-api-key">
                API Key *
              </Label>
              <div className="relative">
                <Input
                  id="opik-api-key"
                  type={showApiKey ? 'text' : 'password'}
                  value={config.apiKey || ''}
                  onChange={(e) => handleInputChange('apiKey', e.target.value)}
                  placeholder="Your Opik API key"
                  className="pr-10"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                  onClick={() => setShowApiKey(!showApiKey)}
                >
                  {showApiKey ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Get your API key from{' '}
                <a 
                  href="https://www.comet.com/opik" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline inline-flex items-center gap-1"
                >
                  Comet Opik
                  <ExternalLink className="w-3 h-3" />
                </a>
              </p>
            </div>

            {/* Endpoint */}
            <div className="space-y-2">
              <Label htmlFor="opik-endpoint">
                Endpoint URL
              </Label>
              <Input
                id="opik-endpoint"
                value={config.endpoint || ''}
                onChange={(e) => handleInputChange('endpoint', e.target.value)}
                placeholder="https://www.comet.com/opik/api"
              />
              <p className="text-xs text-muted-foreground">
                Use default for Comet Cloud, or your self-hosted instance URL
              </p>
            </div>

            {/* Project Name */}
            <div className="space-y-2">
              <Label htmlFor="opik-project">
                Project Name
              </Label>
              <Input
                id="opik-project"
                value={config.projectName || ''}
                onChange={(e) => handleInputChange('projectName', e.target.value)}
                placeholder="PersonalFlow-CRM"
              />
              <p className="text-xs text-muted-foreground">
                All traces will be logged to this project
              </p>
            </div>

            {/* Workspace */}
            <div className="space-y-2">
              <Label htmlFor="opik-workspace">
                Workspace
              </Label>
              <Input
                id="opik-workspace"
                value={config.workspace || ''}
                onChange={(e) => handleInputChange('workspace', e.target.value)}
                placeholder="default"
              />
            </div>

            <Separator />

            {/* Action Buttons */}
            <div className="flex gap-3">
              <Button 
                onClick={saveConfiguration}
                disabled={saving || !config.apiKey}
                className="flex-1"
              >
                {saving ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                    Saving...
                  </>
                ) : (
                  'Save Configuration'
                )}
              </Button>
              
              <Button 
                variant="outline"
                onClick={testConnection}
                disabled={testing || !config.apiKey}
              >
                {testing ? (
                  <>
                    <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-gray-900 mr-2"></div>
                    Testing...
                  </>
                ) : (
                  'Test Connection'
                )}
              </Button>
            </div>

            {/* Connection Status */}
            {connectionStatus && (
              <div className="p-3 bg-gray-50 rounded-lg">
                <h4 className="font-medium text-sm mb-2">Connection Status</h4>
                <div className="space-y-1 text-xs">
                  <div>Status: {connectionStatus.connected ? 'Connected' : 'Disconnected'}</div>
                  <div>Project: {connectionStatus.configuration.projectName}</div>
                  <div>Endpoint: {connectionStatus.configuration.endpoint}</div>
                </div>
              </div>
            )}
          </>
        )}

        {/* Error Alert */}
        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Success Alert */}
        {success && (
          <Alert className="border-green-200 bg-green-50">
            <CheckCircle className="h-4 w-4 text-green-600" />
            <AlertDescription className="text-green-800">{success}</AlertDescription>
          </Alert>
        )}

        {/* Information */}
        {!config.enabled && (
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              Enable Opik to start monitoring your LLM interactions. You'll get insights into:
              <ul className="list-disc list-inside mt-2 space-y-1">
                <li>Token usage and costs across all AI features</li>
                <li>Response latency and performance metrics</li>
                <li>Quality evaluation with LLM-as-a-judge</li>
                <li>Conversation tracing and debugging</li>
              </ul>
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}; 