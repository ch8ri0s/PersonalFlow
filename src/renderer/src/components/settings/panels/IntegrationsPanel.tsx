import React, { FC } from 'react';
import { Mail, Loader2, Check, AlertCircle } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Badge,
} from '../../../ui';
import { cn } from '../../../utils/cn';
import { IntegrationsPanelProps, IntegrationService } from '../types';

const IntegrationCard: FC<{
  service: IntegrationService;
  onConnect: (serviceId: string) => void;
  onDisconnect: (serviceId: string) => void;
  onRefresh: (serviceId: string) => void;
}> = ({ service, onConnect, onDisconnect, onRefresh }) => {
  const {
    id,
    name,
    description,
    icon: Icon,
    status,
    isLoading,
    comingSoon,
  } = service;

  if (comingSoon) {
    return (
      <Card className="opacity-60">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Icon className="h-5 w-5" />
            {name}
            <Badge variant="subtle" className="ml-auto">
              Coming Soon
            </Badge>
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <Icon className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
            <p className="text-lg font-medium text-muted-foreground mb-2">
              Coming soon
            </p>
            <p className="text-sm text-muted-foreground">
              {name} integration will be available in a future update
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const statusLine = status.connected
    ? (status as any).email
      ? `Connected as ${(status as any).email}`
      : 'Connected'
    : status.error
      ? `Error: ${status.error}`
      : `Not connected to ${name}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon className="h-5 w-5" />
          {name}
          {status.connected && (
            <Badge
              variant="default"
              className="ml-auto bg-green-100 text-green-800"
            >
              <Check className="h-3 w-3 mr-1" />
              Connected
            </Badge>
          )}
          {status.error && (
            <Badge variant="error" className="ml-auto">
              <AlertCircle className="h-3 w-3 mr-1" />
              Error
            </Badge>
          )}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <h4 className="font-medium">{name} Connection</h4>
            <p className="text-sm text-muted-foreground">{statusLine}</p>
            {status.lastSync && (
              <p className="text-xs text-muted-foreground">
                Last sync: {new Date(status.lastSync).toLocaleString()}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {status.connected && (
              <Button
                onClick={() => onRefresh(id)}
                variant="ghost"
                size="sm"
                disabled={isLoading}
                className="text-muted-foreground hover:text-foreground"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  'Refresh'
                )}
              </Button>
            )}

            <Button
              onClick={
                status.connected ? () => onDisconnect(id) : () => onConnect(id)
              }
              variant={status.connected ? 'outline' : 'primary'}
              size="sm"
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  {status.connected ? 'Disconnecting...' : 'Connecting...'}
                </>
              ) : status.connected ? (
                'Disconnect'
              ) : (
                `Connect ${name}`
              )}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

const IntegrationsPanel: FC<IntegrationsPanelProps> = ({
  services,
  actions,
  onShowMessage,
}) => {
  const handleConnect = async (serviceId: string) => {
    try {
      await actions.onConnect(serviceId);
    } catch (error) {
      const service = services.find((s) => s.id === serviceId);
      onShowMessage(
        'error',
        `Failed to connect to ${service?.name || 'service'}`
      );
    }
  };

  const handleDisconnect = async (serviceId: string) => {
    try {
      await actions.onDisconnect(serviceId);
    } catch (error) {
      const service = services.find((s) => s.id === serviceId);
      onShowMessage(
        'error',
        `Failed to disconnect from ${service?.name || 'service'}`
      );
    }
  };

  const handleRefresh = async (serviceId: string) => {
    try {
      await actions.onRefresh(serviceId);
      const service = services.find((s) => s.id === serviceId);
      onShowMessage(
        'success',
        `${service?.name || 'Service'} connection refreshed`
      );
    } catch (error) {
      const service = services.find((s) => s.id === serviceId);
      onShowMessage(
        'error',
        `Failed to refresh ${service?.name || 'service'} connection`
      );
    }
  };

  return (
    <div className="space-y-6">
      {services.map((service) => (
        <IntegrationCard
          key={service.id}
          service={service}
          onConnect={handleConnect}
          onDisconnect={handleDisconnect}
          onRefresh={handleRefresh}
        />
      ))}
    </div>
  );
};

export default IntegrationsPanel;
