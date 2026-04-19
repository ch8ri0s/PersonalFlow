// SPDX-License-Identifier: EUPL-1.2
import React, { FC, useState, useCallback } from 'react';
import { Loader2 } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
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
import { AppleContactsWelcomeModal } from './AppleContactsWelcomeModal';
import MCPSettingsSection from './MCPSettingsSection';
import IntegrationCard from './IntegrationCard';
import { settingsClient } from '../../../ipc/clients';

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
