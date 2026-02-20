import React, { FC } from 'react';
import { Loader2 } from 'lucide-react';
import { logger } from '../../../utils/logger';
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
import { useTranslation } from '../../../hooks';

 
const IntegrationCard: FC<{
  service: IntegrationService;
  onConnect: (serviceId: string) => void;
  onDisconnect: (serviceId: string) => void;
  onRefresh: (serviceId: string) => void;
  onViewContacts?: (serviceId: string) => void;
}> = ({ service, onConnect, onDisconnect, onRefresh, onViewContacts }) => {
  const { tCompanies, tSettings, tCommon } = useTranslation();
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
          <CardTitle className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Icon className="h-5 w-5" />
            {name}
            <Badge variant="outline" className="ml-auto">
              {tCommon('comingSoon')}
            </Badge>
          </CardTitle>
          <CardDescription className="text-xs">{description}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <Icon className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
            <p className="text-lg font-medium text-muted-foreground mb-2">
              {tCommon('comingSoon')}
            </p>
            <p className="text-sm text-muted-foreground">
              {tCompanies('integrationComingSoon', { name })}
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const statusLine = status.connected
    ? (status as any).email
      ? tCompanies('connectedAs', { email: (status as any).email })
      : tSettings('connected')
    : status.error
      ? `Error: ${status.error}`
      : tCompanies('notConnectedTo', { name });

  const lastSyncLine =
    status.connected && status.lastSync
      ? tCompanies('lastSyncTime', { date: status.lastSync.toLocaleString() })
      : null;

  const consentLine =
    status.connected && status.lastSync && id === 'macContacts'
      ? tCompanies('accessGranted', { date: status.lastSync.toLocaleString() })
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
            {process.env.NODE_ENV === 'development' &&
              id === 'macContacts' &&
              onViewContacts && (
                <Button
                  onClick={() => onViewContacts(id)}
                  variant="ghost"
                  size="sm"
                  disabled={isLoading}
                  className="text-muted-foreground hover:text-foreground"
                  aria-label={`View ${name} contacts (Debug)`}
                  data-testid={`${id}-view-contacts-button`}
                >
                  {tCompanies('viewContacts')}
                </Button>
              )}
            <Button
              onClick={() => onRefresh(id)}
              variant="ghost"
              size="sm"
              disabled={isLoading}
              className="text-muted-foreground hover:text-foreground"
              aria-label={tCompanies('refreshConnection', { name })}
              data-testid={`${id}-refresh-button`}
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                tCommon('refresh')
              )}
            </Button>
            <Button
              onClick={() => onDisconnect(id)}
              variant="outline"
              size="sm"
              disabled={isLoading}
              className="text-destructive border-destructive hover:bg-destructive/10"
              aria-label={tCompanies('removeConnection', { name })}
              data-testid={`${id}-remove-button`}
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  {tCompanies('removing')}
                </>
              ) : (
                tCompanies('remove')
              )}
            </Button>
            <Badge className="btn-blue" data-testid={`${id}-status-badge`}>
              {tSettings('connected')}
            </Badge>
          </>
        ) : (
          <Button
            onClick={() => onConnect(id)}
            variant="outline"
            size="sm"
            disabled={isLoading}
            className="border-blue text-blue hover:bg-blue-accent"
            aria-label={tCompanies('connectTo', { name })}
            data-testid={`${id}-connect-button`}
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                {tCompanies('connecting')}
              </>
            ) : (
              tSettings('connect')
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
  const { tCompanies } = useTranslation();

  const handleConnect = async (serviceId: string) => {
    try {
      await actions.onConnect(serviceId);
    } catch {
      const service = services.find((s) => s.id === serviceId);
      onShowMessage(
        'error',
        tCompanies('failedToConnect', { service: service?.name || 'service' })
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
        tCompanies('failedToDisconnect', {
          service: service?.name || 'service',
        })
      );
    }
  };

  const handleRefresh = async (serviceId: string) => {
    try {
      await actions.onRefresh(serviceId);
      const service = services.find((s) => s.id === serviceId);
      onShowMessage(
        'success',
        tCompanies('connectionRefreshed', {
          service: service?.name || 'Service',
        })
      );
    } catch {
      const service = services.find((s) => s.id === serviceId);
      onShowMessage(
        'error',
        tCompanies('failedToRefresh', { service: service?.name || 'service' })
      );
    }
  };

  const handleViewContacts = async (serviceId: string) => {
    try {
      const result = await window.kg.invoke('macContacts:viewContacts', {});
      if (result.success) {
        logger.debug('Apple Contacts:', result.data);
        onShowMessage(
          'success',
          tCompanies('foundContacts', { count: result.data.contacts.length })
        );
      } else {
        throw new Error(result.error || 'Failed to view contacts');
      }
    } catch {
      const service = services.find((s) => s.id === serviceId);
      onShowMessage(
        'error',
        tCompanies('failedToView', { service: service?.name || 'service' })
      );
    }
  };

  return (
    <Card data-testid="integrations-panel">
      <CardHeader>
        <CardTitle className="text-sm font-medium text-foreground">
          {tCompanies('connectedServices')}
        </CardTitle>
        <CardDescription className="text-xs">{tCompanies('manageIntegrations')}</CardDescription>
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
