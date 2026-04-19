// SPDX-License-Identifier: EUPL-1.2
import React, { FC, useState, useCallback } from 'react';
import {
  Loader2,
  FolderOpen,
  CheckCircle,
  ChevronRight,
  AlertTriangle,
  HelpCircle,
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
import MCPSettingsSection from './MCPSettingsSection';
import { formatRelativeTime } from '../../../utils/dateFormatters';
import { settingsClient } from '../../../ipc/clients';

/** LinkedIn extension card — sideloading UI with help link */
const LinkedInExtensionCard: FC<{
  service: IntegrationService;
}> = ({ service }) => {
  const { tSettings } = useTranslation();
  const { icon: Icon, name } = service;
  const { isServerReady } = useLinkedInExtensionStatus();

  const handleOpenExtensionFolder = useCallback(async () => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      await window.kg.invoke('linkedin:openExtensionFolder', {});
    } catch {
      // Best-effort — user can navigate manually
    }
  }, []);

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
            {tSettings('linkedinExtension.browserCompat')}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {isServerReady && (
          <Badge
            className="btn-action"
            data-testid="linkedin-extension-connected-badge"
          >
            <CheckCircle className="h-3 w-3 mr-1" aria-hidden="true" />
            {tSettings('linkedinExtension.extensionConnected')}
          </Badge>
        )}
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
          onClick={() =>
            window.open(
              'https://www.personalflow.ai/alpha/help/chrome-extension',
              '_blank'
            )
          }
          variant="ghost"
          size="icon"
          aria-label={tSettings('linkedinExtension.sideloadingGuide')}
          data-testid="linkedin-help-link"
        >
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
};

const IntegrationCard: FC<{
  service: IntegrationService;
  onConnect: (serviceId: string) => void;
  onViewDetails: (service: IntegrationService) => void;
}> = ({ service, onConnect, onViewDetails }) => {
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
      ? t('common.errorWithMessage', { message: status.error })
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
    // macContacts-specific status lines
    // Pre-import = no lastImportAt AND no lastSync (sync states exist = imported)
    const macContactsIsPreImport =
      id === 'macContacts' && !status.lastImportAt && !status.lastSync;
    const macContactsStatusLine =
      id === 'macContacts'
        ? macContactsIsPreImport
          ? t('settings.integrations.macContacts.contactsAvailable', {
              count: status.contactCount ?? 0,
            })
          : status.lastImportAt
            ? t('settings.integrations.macContacts.lastImport', {
                time: formatRelativeTime(status.lastImportAt),
              })
            : t('settings.integrations.macContacts.lastSyncOp', {
                time: formatRelativeTime(status.lastSync?.toISOString() ?? ''),
              })
        : null;

    const macContactsStats =
      id === 'macContacts' && !macContactsIsPreImport && status.lastImportStats
        ? status.lastImportStats
        : null;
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
            {macContactsStatusLine ? (
              <>
                <p className="text-sm text-muted-foreground mt-1">
                  {macContactsStatusLine}
                </p>
                {macContactsStats && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {macContactsStats.created}{' '}
                    {t('settings.integrations.macContacts.created')}
                    {' · '}
                    {macContactsStats.updated}{' '}
                    {t('settings.integrations.macContacts.matched')}
                    {macContactsStats.conflicts > 0 && (
                      <>
                        {' · '}
                        <span className="text-warning-600">
                          <AlertTriangle
                            className="inline h-3 w-3 mr-0.5"
                            aria-hidden="true"
                          />
                          {macContactsStats.conflicts}{' '}
                          {t('settings.integrations.macContacts.toReview')}
                        </span>
                      </>
                    )}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">{description}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {statusLine}
                </p>
                {lastSyncLine && (
                  <p className="text-xs text-muted-foreground">
                    {lastSyncLine}
                  </p>
                )}
                {consentLine && (
                  <p className="text-xs text-muted-foreground">{consentLine}</p>
                )}
              </>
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
        {id === 'gmail' && (
          <Button
            onClick={() =>
              window.open(
                'https://www.personalflow.ai/alpha/help/gmail-connection',
                '_blank'
              )
            }
            variant="ghost"
            size="icon"
            aria-label={tSettings('gmailHelp')}
            data-testid="gmail-help-link"
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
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
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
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
            settingsClient.get({
              key: 'macContacts.lastImportAt',
            }),
            settingsClient.get({
              key: 'macContacts.importDismissed',
            }),
          ]);

          const hasImported =
            importAtResult.success && importAtResult.data?.value;
          const wasDismissed =
            dismissedResult.success && dismissedResult.data?.value === true;

          if (!hasImported && !wasDismissed) {
            // Load status for sample names and count
            // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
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
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('macContacts:resetAllImports', {});
      if (result.success) {
        onShowMessage(
          'success',
          t('settings.integrations.macContacts.resetComplete', {
            contacts: result.data.deleted_contacts,
            syncStates: result.data.deleted_sync_states,
            companies: result.data.deleted_orphan_companies ?? 0,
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
    <div className="space-y-4">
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

      {/* MCP Settings Section (Story 32.6) */}
      <MCPSettingsSection />

      {/* Integration Detail Dialog (AC4) */}
      <IntegrationDetailDialog
        open={detailOpen}
        onOpenChange={setDetailOpen}
        service={detailService}
        onRefresh={handleRefresh}
        onDisconnect={handleDisconnectRequest}
        onTriggerImport={
          detailService?.id === 'macContacts'
            ? handleMacContactsImport
            : undefined
        }
        onResetImports={
          detailService?.id === 'macContacts'
            ? () => setResetOpen(true)
            : undefined
        }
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
    </div>
  );
};

export default IntegrationsPanel;
