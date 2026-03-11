// SPDX-License-Identifier: EUPL-1.2
import React, { FC, useState, useCallback } from 'react';
import { Loader2, FolderOpen, CheckCircle, ChevronRight } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Badge,
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
} from '../../../ui';
import { IntegrationsPanelProps, IntegrationService } from '../types';
import { useTranslation } from '../../../hooks';
import IntegrationDetailDialog from './IntegrationDetailDialog';
import { useLinkedInExtensionStatus } from '../../../hooks/app/useLinkedInExtensionStatus';

/** LinkedIn extension card — sideloading UI instead of OAuth */
const LinkedInExtensionCard: FC<{
  service: IntegrationService;
}> = ({ service }) => {
  const { tSettings } = useTranslation();
  const { icon: Icon, name } = service;
  const { isServerReady, startPolling, isPolling } =
    useLinkedInExtensionStatus();

  const handleOpenExtensionFolder = useCallback(async () => {
    try {
      await window.kg.invoke('linkedin:openExtensionFolder', {});
    } catch {
      // Best-effort — user can navigate manually
    }
  }, []);

  const handleCheckConnection = useCallback(() => {
    startPolling();
  }, [startPolling]);

  return (
    <div
      className="flex items-center justify-between p-3 border rounded-lg"
      data-testid="linkedin-integration-card"
    >
      <div className="flex items-center gap-3">
        <Icon className="h-8 w-8 text-foreground shrink-0" aria-hidden="true" />
        <div className="text-left">
          <h4 className="text-foreground font-medium">{name}</h4>
          <p className="text-sm text-muted-foreground">
            {tSettings('linkedinExtension.extensionDescription')}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {tSettings('linkedinExtension.sideloadInstructions')}
          </p>
          <p className="text-xs text-muted-foreground">
            {tSettings('linkedinExtension.browserCompat')}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {isServerReady ? (
          <Badge
            className="btn-action"
            data-testid="linkedin-extension-connected-badge"
          >
            <CheckCircle className="h-3 w-3 mr-1" aria-hidden="true" />
            {tSettings('linkedinExtension.extensionConnected')}
          </Badge>
        ) : (
          <>
            <Button
              onClick={handleOpenExtensionFolder}
              variant="outline"
              size="sm"
              className="border-action text-action hover:bg-action-accent"
              aria-label={tSettings('linkedinExtension.openExtensionFolder')}
              data-testid="linkedin-open-extension-folder"
            >
              <FolderOpen className="h-4 w-4 mr-2" aria-hidden="true" />
              {tSettings('linkedinExtension.openExtensionFolder')}
            </Button>
            <Button
              onClick={handleCheckConnection}
              variant="ghost"
              size="sm"
              disabled={isPolling}
              aria-label={tSettings('linkedinExtension.checkConnection')}
              data-testid="linkedin-check-connection"
            >
              {isPolling ? (
                <Loader2
                  className="h-4 w-4 animate-spin mr-2"
                  aria-hidden="true"
                />
              ) : null}
              {tSettings('linkedinExtension.checkConnection')}
            </Button>
          </>
        )}
      </div>
    </div>
  );
};

const IntegrationCard: FC<{
  service: IntegrationService;
  onConnect: (serviceId: string) => void;
  onViewDetails: (service: IntegrationService) => void;
}> = ({ service, onConnect, onViewDetails }) => {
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

  // LinkedIn uses the extension card instead of standard OAuth flow
  if (id === 'linkedin') {
    return <LinkedInExtensionCard service={service} />;
  }

  if (comingSoon) {
    return (
      <Card className="opacity-60">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm font-medium text-foreground">
            <Icon className="h-5 w-5" aria-hidden="true" />
            {name}
            <Badge variant="outline" className="ml-auto">
              {tCommon('comingSoon')}
            </Badge>
          </CardTitle>
          <CardDescription className="text-xs">{description}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <Icon
              className="h-16 w-16 mx-auto text-muted-foreground mb-4"
              aria-hidden="true"
            />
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
    ? status.email
      ? tCompanies('connectedAs', { email: status.email })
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

  if (status.connected) {
    return (
      <button
        type="button"
        className="flex items-center justify-between w-full p-3 border rounded-lg cursor-pointer bg-transparent text-left transition-colors hover:bg-accent/50 hover:border-accent-foreground/20 group"
        onClick={() => onViewDetails(service)}
        aria-label={tCompanies('viewDetails') + ': ' + name}
        data-testid={`${id}-view-details-trigger`}
      >
        <div className="flex items-center gap-3">
          <Icon
            className="h-8 w-8 text-foreground shrink-0"
            aria-hidden="true"
          />
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-foreground font-medium">{name}</h4>
              <Badge className="btn-action" data-testid={`${id}-status-badge`}>
                {tSettings('connected')}
              </Badge>
            </div>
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
        <ChevronRight
          className="h-5 w-5 text-muted-foreground shrink-0 transition-transform group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </button>
    );
  }

  return (
    <div
      className="flex items-center justify-between p-3 border rounded-lg"
      data-testid={`${id}-integration-card`}
    >
      <div className="flex items-center gap-3">
        <Icon className="h-8 w-8 text-foreground shrink-0" aria-hidden="true" />
        <div className="text-left">
          <h4 className="text-foreground font-medium">{name}</h4>
          <p className="text-sm text-muted-foreground">{description}</p>
          <p className="text-xs text-muted-foreground mt-1">{statusLine}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button
          onClick={() => onConnect(id)}
          variant="outline"
          size="sm"
          disabled={isLoading}
          className="border-action text-action hover:bg-action-accent"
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
      </div>
    </div>
  );
};

const IntegrationsPanel: FC<IntegrationsPanelProps> = ({
  services,
  actions,
  onShowMessage,
}) => {
  const { tCompanies, tCommon } = useTranslation();

  // Detail dialog state
  const [detailService, setDetailService] = useState<IntegrationService | null>(
    null
  );
  const [detailOpen, setDetailOpen] = useState(false);

  // Disconnect confirmation state
  const [disconnectService, setDisconnectService] =
    useState<IntegrationService | null>(null);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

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

  const handleDisconnectRequest = (serviceId: string) => {
    const service = services.find((s) => s.id === serviceId);
    if (service) {
      setDisconnectService(service);
      setDisconnectOpen(true);
    }
  };

  const handleDisconnectConfirm = async () => {
    if (!disconnectService) return;
    setDisconnecting(true);
    try {
      await actions.onDisconnect(disconnectService.id);
    } catch {
      onShowMessage(
        'error',
        tCompanies('failedToDisconnect', {
          service: disconnectService.name || 'service',
        })
      );
    } finally {
      setDisconnecting(false);
      setDisconnectOpen(false);
      setDisconnectService(null);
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

  const handleViewDetails = (service: IntegrationService) => {
    setDetailService(service);
    setDetailOpen(true);
  };

  return (
    <>
      <Card data-testid="integrations-panel">
        <CardHeader>
          <CardTitle className="text-sm font-medium text-foreground">
            {tCompanies('connectedServices')}
          </CardTitle>
          <CardDescription className="text-xs">
            {tCompanies('manageIntegrations')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {services.map((service) => (
            <IntegrationCard
              key={service.id}
              service={service}
              onConnect={handleConnect}
              onViewDetails={handleViewDetails}
            />
          ))}
        </CardContent>
      </Card>

      {/* Integration Detail Dialog (AC4) */}
      <IntegrationDetailDialog
        open={detailOpen}
        onOpenChange={setDetailOpen}
        service={detailService}
        onRefresh={handleRefresh}
        onDisconnect={handleDisconnectRequest}
      />

      {/* Disconnect Confirmation Dialog (Task 4.4) */}
      <AlertDialog open={disconnectOpen} onOpenChange={setDisconnectOpen}>
        <AlertDialogContent data-testid="disconnect-confirmation-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {tCompanies('disconnectTitle', {
                name: disconnectService?.name || '',
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {tCompanies('disconnectDescription', {
                name: disconnectService?.name || '',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={disconnecting}
              data-testid="disconnect-cancel-button"
            >
              {tCommon('cancel')}
            </AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={handleDisconnectConfirm}
              disabled={disconnecting}
              data-testid="disconnect-confirm-button"
            >
              {disconnecting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  {tCompanies('disconnecting')}
                </>
              ) : (
                tCompanies('disconnect')
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default IntegrationsPanel;
