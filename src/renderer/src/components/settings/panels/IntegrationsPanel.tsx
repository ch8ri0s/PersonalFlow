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
import LinkedInDmaCard from './LinkedInDmaCard';
import { appleSyncClient, settingsClient } from '../../../ipc/clients';
import { useConsentGatedConnect } from '../../../hooks/privacy/useConsentGatedConnect';
import { logger } from '../../../utils/logger';
import type { AppleSyncStatus } from '../../../ipc/operations/appleSyncOperations';
import { useAssistantGuideView } from './useAssistantGuideView';
import { useHiddenSources } from '../../../hooks/app/useHiddenSources';

interface WelcomeModalData {
  sampleNames: string[];
  contactCount: number;
  permissionBlocked?: boolean;
}

// An unauthorized status carries no count; flag it so the modal shows a
// permission hint rather than "No contacts found". An absent permission
// (older status shape) is not treated as blocked.
const toWelcomeModalData = (status: AppleSyncStatus): WelcomeModalData => ({
  sampleNames: status.sampleNames || [],
  contactCount: status.contactCount || 0,
  permissionBlocked:
    status.permission !== undefined && status.permission !== 'authorized',
});

/**
 * The "Connected services" card: the source cards plus the LinkedIn DMA card.
 * Story 89.2 (AD-31): the DMA card is not mounted while LinkedIn is hidden,
 * and the card itself is not rendered when it would have nothing to offer.
 */
const ConnectedServicesCard: FC<{
  services: IntegrationService[];
  onConnect: (serviceId: string) => unknown;
  onViewDetails: (
    service: IntegrationService,
    target?: 'details' | 'consent'
  ) => void;
}> = ({ services, onConnect, onViewDetails }) => {
  const { tCompanies } = useTranslation();
  const { isHidden } = useHiddenSources();
  const showDma = !isHidden('linkedin');
  if (services.length === 0 && !showDma) return null;
  return (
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
            onConnect={onConnect}
            onViewDetails={onViewDetails}
          />
        ))}
        {/* LinkedIn Data Portability (DMA) — a second, independent LinkedIn
          connection alongside the Chrome extension capture flow above. Lives
          in the linkedin plugin. */}
        {showDma && <LinkedInDmaCard />}
      </CardContent>
    </Card>
  );
};

const IntegrationsPanel: FC<IntegrationsPanelProps> = ({
  services,
  actions,
  onShowMessage,
}) => {
  const { t, tCompanies, tCommon } = useTranslation();

  // Consent disclosure gate (Story 62.2 AC1) — owns its own dialog state
  const { requestConnect, consentDialog } = useConsentGatedConnect({
    onConsentGranted: actions.onConsentGranted,
  });

  // Detail dialog state
  const [detailService, setDetailService] = useState<IntegrationService | null>(
    null
  );
  const currentDetailService =
    services.find((service) => service.id === detailService?.id) ?? null;
  const [detailOpen, setDetailOpen] = useState(false);
  const [focusConsent, setFocusConsent] = useState(false);

  // Disconnect confirmation state
  const [disconnectService, setDisconnectService] =
    useState<IntegrationService | null>(null);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  // Reset imports confirmation state
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Story 92.4: the assistant guide swaps in for the panel (UX-DR11).
  const assistantGuide = useAssistantGuideView();

  // Welcome modal state (Task 4)
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [welcomeModalData, setWelcomeModalData] = useState<WelcomeModalData>({
    sampleNames: [],
    contactCount: 0,
  });

  const handleMacContactsImport = useCallback(async () => {
    try {
      const result = await appleSyncClient.getStatus();
      if (result.success && result.data) {
        setWelcomeModalData(toWelcomeModalData(result.data));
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

  // Story 62.2: the actual connect path. Gmail and Mac Contacts only reach it
  // once the disclosure dialog has recorded a grant (AC1); a failed grant
  // never gets here, so the banner below stays reserved for real connect
  // failures (AC6).
  const performConnect = async (serviceId: string) => {
    try {
      const outcome = await actions.onConnect(serviceId);
      try {
        await actions.onConsentChange?.();
      } catch (error) {
        logger.error('Failed to refresh consent after connection', { error });
      }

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

          const hasImported = importAtResult.success && !!importAtResult.data;
          const wasDismissed =
            dismissedResult.success && dismissedResult.data === true;

          if (!hasImported && !wasDismissed) {
            // Load status for sample names and count
            const statusResult = await appleSyncClient.getStatus();
            if (statusResult.success && statusResult.data) {
              setWelcomeModalData(toWelcomeModalData(statusResult.data));
              setShowWelcomeModal(true);
            }
          }
        } catch {
          // Best-effort — modal is supplemental
        }
      }
      return outcome;
    } catch (error) {
      const service = services.find((s) => s.id === serviceId);
      onShowMessage(
        'error',
        tCompanies('failedToConnect', { service: service?.name || 'service' })
      );
      throw error;
    }
  };

  const handleConnect = (serviceId: string) =>
    requestConnect(serviceId, performConnect);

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

  const handleViewDetails = (
    service: IntegrationService,
    target: 'details' | 'consent' = 'details'
  ) => {
    setDetailService(service);
    setFocusConsent(target === 'consent');
    setDetailOpen(true);
  };

  const handleResetConfirm = async () => {
    setResetting(true);
    try {
      const result = await appleSyncClient.resetAllImports();
      if (result.success && result.data) {
        onShowMessage(
          'success',
          t('settings.integrations.macContacts.resetComplete', {
            contacts: result.data.deleted_contacts ?? 0,
            syncStates: result.data.deleted_sync_states ?? 0,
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
    <>
      {assistantGuide.guide}
      <div className="space-y-4" hidden={assistantGuide.isOpen}>
        <ConnectedServicesCard
          services={services}
          onConnect={handleConnect}
          onViewDetails={handleViewDetails}
        />

        {/* Consent disclosure before connecting Gmail / Mac Contacts (Story 62.2) */}
        {consentDialog}

        {/* AI Agent Access panel (Story 69.9) */}
        <MCPSettingsSection {...assistantGuide.mcpSectionProps} />

        {/* Integration Detail Dialog (AC4) */}
        <IntegrationDetailDialog
          open={detailOpen}
          onOpenChange={(open) => {
            setDetailOpen(open);
            if (!open) setFocusConsent(false);
          }}
          service={currentDetailService}
          focusConsent={focusConsent}
          onRefresh={handleRefresh}
          onDisconnect={handleDisconnectRequest}
          onConsentChange={() => {
            void actions.onConsentChange?.();
          }}
          onConsentGranted={actions.onConsentGranted}
          onTriggerImport={
            currentDetailService?.id === 'macContacts'
              ? handleMacContactsImport
              : undefined
          }
          onResetImports={
            currentDetailService?.id === 'macContacts'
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
          permissionBlocked={welcomeModalData.permissionBlocked}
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
                {t(
                  'settings.integrations.macContacts.resetConfirm.description',
                  {
                    count:
                      services.find((s) => s.id === 'macContacts')?.status
                        .lastImportStats?.created ?? 0,
                  }
                )}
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
    </>
  );
};

export default IntegrationsPanel;
