// SPDX-License-Identifier: EUPL-1.2
import React, { FC, useState, useCallback } from 'react';
import {
  Loader2,
  FolderOpen,
  CheckCircle,
  ChevronRight,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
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
  AlertDialogAction,
} from '../../../ui';
import { IntegrationsPanelProps, IntegrationService } from '../types';
import { useTranslation } from '../../../hooks';
import IntegrationDetailDialog from './IntegrationDetailDialog';
import { useLinkedInExtensionStatus } from '../../../hooks/app/useLinkedInExtensionStatus';
import { AppleContactsWelcomeModal } from './AppleContactsWelcomeModal';
import { formatRelativeTime } from '../../../utils/dateFormatters';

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
  onImportClick?: () => void;
  onResetClick?: () => void;
}> = ({ service, onConnect, onViewDetails, onImportClick, onResetClick }) => {
  const { t, tCompanies, tSettings, tCommon } = useTranslation();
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

  // macContacts pre/post-import card
  if (status.connected && id === 'macContacts') {
    const isPreImport = !status.lastImportAt;
    const stats = status.lastImportStats;

    return (
      <div
        className="flex items-center justify-between p-3 border rounded-lg"
        data-testid="macContacts-integration-card"
      >
        <div className="flex items-center gap-3">
          <Icon
            className="h-8 w-8 text-foreground shrink-0"
            aria-hidden="true"
          />
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-foreground font-medium">{name}</h4>
              <Badge
                className="btn-action"
                data-testid="macContacts-status-badge"
              >
                {tSettings('connected')}
              </Badge>
            </div>
            {isPreImport ? (
              <p className="text-sm text-muted-foreground mt-1">
                {t('settings.integrations.macContacts.contactsAvailable', {
                  count: status.contactCount ?? 0,
                })}
              </p>
            ) : (
              <>
                <p className="text-sm text-muted-foreground mt-1">
                  {t('settings.integrations.macContacts.lastImport', {
                    time: formatRelativeTime(status.lastImportAt),
                  })}
                </p>
                {stats && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {stats.created}{' '}
                    {t('settings.integrations.macContacts.created')}
                    {' · '}
                    {stats.updated}{' '}
                    {t('settings.integrations.macContacts.matched')}
                    {stats.conflicts > 0 && (
                      <>
                        {' · '}
                        <span className="text-warning-600">
                          <AlertTriangle
                            className="inline h-3 w-3 mr-0.5"
                            aria-hidden="true"
                          />
                          {stats.conflicts}{' '}
                          {t('settings.integrations.macContacts.toReview')}
                        </span>
                      </>
                    )}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isPreImport && onImportClick && (
            <Button
              variant="outline"
              size="sm"
              onClick={onImportClick}
              className="border-action text-action hover:bg-action-accent"
              data-testid="macContacts-import-button"
            >
              {t('settings.integrations.macContacts.importContacts')}
            </Button>
          )}
          {!isPreImport && onResetClick && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onResetClick}
              className="text-destructive hover:bg-destructive/10"
              aria-label={t('settings.integrations.macContacts.resetImports')}
              data-testid="macContacts-reset-button"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          <button
            type="button"
            onClick={() => onViewDetails(service)}
            className="p-1 rounded-md hover:bg-accent/50 transition-colors"
            aria-label={t('settings.integrations.macContacts.syncSettings')}
            data-testid="macContacts-view-details-trigger"
          >
            <ChevronRight
              className="h-5 w-5 text-muted-foreground"
              aria-hidden="true"
            />
          </button>
        </div>
      </div>
    );
  }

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
  const { t, tCompanies, tCommon } = useTranslation();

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

  // Reset imports confirmation state
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Welcome modal state (Task 4)
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [welcomeModalData, setWelcomeModalData] = useState<{
    sampleNames: string[];
    contactCount: number;
  }>({ sampleNames: [], contactCount: 0 });

  const handleMacContactsImport = useCallback(async () => {
    try {
      const result = await window.kg.invoke('macContacts:getStatus', {});
      if (result.success) {
        setWelcomeModalData({
          sampleNames: result.data.sampleNames || [],
          contactCount: result.data.contactCount || 0,
        });
      } else {
        const fallbackCount =
          services.find((s) => s.id === 'macContacts')?.status.contactCount ??
          0;
        setWelcomeModalData({ sampleNames: [], contactCount: fallbackCount });
      }
    } catch {
      const fallbackCount =
        services.find((s) => s.id === 'macContacts')?.status.contactCount ?? 0;
      setWelcomeModalData({ sampleNames: [], contactCount: fallbackCount });
    }
    setShowWelcomeModal(true);
  }, [services]);

  const handleConnect = async (serviceId: string) => {
    try {
      await actions.onConnect(serviceId);

      // After macContacts connect, check if welcome modal should show
      if (serviceId === 'macContacts') {
        try {
          const [importAtResult, dismissedResult] = await Promise.all([
            window.kg.invoke('kg:settings:get', {
              key: 'macContacts.lastImportAt',
            }),
            window.kg.invoke('kg:settings:get', {
              key: 'macContacts.importDismissed',
            }),
          ]);

          const hasImported =
            importAtResult.success && importAtResult.data?.value;
          const wasDismissed =
            dismissedResult.success && dismissedResult.data?.value === true;

          if (!hasImported && !wasDismissed) {
            // Load status for sample names and count
            const statusResult = await window.kg.invoke(
              'macContacts:getStatus',
              {}
            );
            if (statusResult.success) {
              setWelcomeModalData({
                sampleNames: statusResult.data.sampleNames || [],
                contactCount: statusResult.data.contactCount || 0,
              });
              setShowWelcomeModal(true);
            }
          }
        } catch {
          // Best-effort — modal is supplemental
        }
      }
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

  const handleResetConfirm = async () => {
    setResetting(true);
    try {
      const result = await window.kg.invoke('macContacts:resetAllImports', {});
      if (result.success) {
        onShowMessage(
          'success',
          t('settings.integrations.macContacts.resetComplete', {
            contacts: result.data.deletedContacts,
            syncStates: result.data.deletedSyncStates,
          })
        );
        actions.onRefresh('macContacts').catch(() => {});
      } else {
        onShowMessage(
          'error',
          result.error || t('settings.integrations.macContacts.resetFailed')
        );
      }
    } catch {
      onShowMessage(
        'error',
        t('settings.integrations.macContacts.resetFailed')
      );
    } finally {
      setResetting(false);
      setResetOpen(false);
    }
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
              onImportClick={
                service.id === 'macContacts'
                  ? handleMacContactsImport
                  : undefined
              }
              onResetClick={
                service.id === 'macContacts'
                  ? () => setResetOpen(true)
                  : undefined
              }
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

      {/* Apple Contacts Welcome Modal (Story 9-5) */}
      <AppleContactsWelcomeModal
        open={showWelcomeModal}
        onOpenChange={setShowWelcomeModal}
        sampleNames={welcomeModalData.sampleNames}
        contactCount={welcomeModalData.contactCount}
        onImportComplete={() => {
          setShowWelcomeModal(false);
          // Refresh the macContacts service status to update the card
          actions.onRefresh('macContacts').catch(() => {});
        }}
        onDismiss={() => {
          setShowWelcomeModal(false);
        }}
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

      {/* Reset Apple Contacts Import Confirmation */}
      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent data-testid="reset-imports-confirmation-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.integrations.macContacts.resetConfirm.title')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.integrations.macContacts.resetConfirm.description', {
                count:
                  services.find((s) => s.id === 'macContacts')?.status
                    .lastImportStats?.created ?? 0,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={resetting}
              data-testid="reset-cancel-button"
            >
              {tCommon('cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleResetConfirm}
              disabled={resetting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              data-testid="reset-confirm-button"
            >
              {resetting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  {t('settings.integrations.macContacts.resetting')}
                </>
              ) : (
                t('settings.integrations.macContacts.resetConfirm.confirm')
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default IntegrationsPanel;
