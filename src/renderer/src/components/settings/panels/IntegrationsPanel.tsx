import React, { FC } from 'react';
import { Loader2 } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Badge,
} from '../../../ui';
import { IntegrationsPanelProps, IntegrationService } from '../types';

/* eslint-disable max-lines-per-function, complexity, sonarjs/cognitive-complexity */
const IntegrationCard: FC<{
  service: IntegrationService;
  onConnect: (serviceId: string) => void;
  onDisconnect: (serviceId: string) => void;
  onRefresh: (serviceId: string) => void;
  onViewContacts?: (serviceId: string) => void;
}> = ({ service, onConnect, onDisconnect, onRefresh, onViewContacts }) => {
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
            <Badge variant="outline" className="ml-auto">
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

  const lastSyncLine =
    status.connected && status.lastSync
      ? `Last sync: ${status.lastSync.toLocaleString()}`
      : null;

  const consentLine =
    status.connected && status.lastSync && id === 'macContacts'
      ? `Access granted: ${status.lastSync.toLocaleString()}`
      : null;

  return (
    <div
      className="flex items-center justify-between p-3 border rounded-lg"
      data-testid={`${id}-integration-card`}
    >
      <div className="flex items-center gap-3">
        <Icon className="h-8 w-8 text-foreground" />
        <div>
          <h4 className="text-foreground font-medium">{name}</h4>
          <p className="text-sm text-muted-foreground">{description}</p>
          <p className="text-xs text-muted-foreground mt-1">{statusLine}</p>
          {lastSyncLine && id !== 'macContacts' && (
            <p className="text-xs text-muted-foreground">{lastSyncLine}</p>
          )}
          {consentLine && (
            <p className="text-xs text-muted-foreground">{consentLine}</p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {status.connected ? (
          <>
            {process.env.NODE_ENV === 'development' && id === 'macContacts' && onViewContacts && (
              <Button
                onClick={() => onViewContacts(id)}
                variant="ghost"
                size="sm"
                disabled={isLoading}
                className="text-muted-foreground hover:text-foreground"
                aria-label={`View ${name} contacts (Debug)`}
                data-testid={`${id}-view-contacts-button`}
              >
                View Contacts
              </Button>
            )}
            <Button
              onClick={() => onRefresh(id)}
              variant="ghost"
              size="sm"
              disabled={isLoading}
              className="text-muted-foreground hover:text-foreground"
              aria-label={`Refresh ${name} connection`}
              data-testid={`${id}-refresh-button`}
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                'Refresh'
              )}
            </Button>
            <Button
              onClick={() => onDisconnect(id)}
              variant="outline"
              size="sm"
              disabled={isLoading}
              className="text-destructive border-destructive hover:bg-destructive/10"
              aria-label={`Remove ${name} connection`}
              data-testid={`${id}-remove-button`}
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Removing...
                </>
              ) : (
                'Remove'
              )}
            </Button>
            <Badge className="btn-blue" data-testid={`${id}-status-badge`}>
              Connected
            </Badge>
          </>
        ) : (
          <Button
            onClick={() => onConnect(id)}
            variant="outline"
            size="sm"
            disabled={isLoading}
            className="border-blue text-blue hover:bg-blue-accent"
            aria-label={`Connect to ${name}`}
            data-testid={`${id}-connect-button`}
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Connecting...
              </>
            ) : (
              'Connect'
            )}
          </Button>
        )}
      </div>
    </div>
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
    } catch {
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
    } catch {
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
    } catch {
      const service = services.find((s) => s.id === serviceId);
      onShowMessage(
        'error',
        `Failed to refresh ${service?.name || 'service'} connection`
      );
    }
  };

  const handleViewContacts = async (serviceId: string) => {
    try {
      const result = await window.kg.invoke('macContacts:viewContacts', {});
      if (result.success) {
        // eslint-disable-next-line no-console
        console.log('Apple Contacts:', result.data);
        onShowMessage(
          'success',
          `Found ${result.data.contacts.length} contacts (see console)`
        );
      } else {
        throw new Error(result.error || 'Failed to view contacts');
      }
    } catch (_error) {
      const service = services.find((s) => s.id === serviceId);
      onShowMessage(
        'error',
        `Failed to view ${service?.name || 'service'} contacts`
      );
    }
  };

  return (
    <Card data-testid="integrations-panel">
      <CardHeader>
        <CardTitle className="text-foreground">Connected Services</CardTitle>
        <CardDescription>Manage your third-party integrations</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {services.map((service) => (
          <IntegrationCard
            key={service.id}
            service={service}
            onConnect={handleConnect}
            onDisconnect={handleDisconnect}
            onRefresh={handleRefresh}
            onViewContacts={handleViewContacts}
          />
        ))}
      </CardContent>
    </Card>
  );
};

export default IntegrationsPanel;
