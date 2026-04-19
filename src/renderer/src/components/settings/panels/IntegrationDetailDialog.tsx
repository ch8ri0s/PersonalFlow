// SPDX-License-Identifier: EUPL-1.2
/**
 * IntegrationDetailDialog - Story 7.2 AC4: Integration Detail View
 *
 * Modal dialog that shows detailed information about a connected integration:
 * - Connection status and account info
 * - Sync history (last 10 sync operations)
 * - Permissions/scopes granted (from integration manifest)
 * - Configuration options
 * - Apple Contacts import & sync panel (Story 9-1)
 */

import React, { FC, useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  XCircle,
  ArrowRight,
  RefreshCw,
  Clock,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  Badge,
  Button,
  Separator,
} from '../../../ui';
import type { IntegrationService } from '../types';
import { useTranslation } from '../../../hooks';
import { useIntegrationManifest } from '../../../hooks/privacy/useIntegrationManifest';
import { useConsent } from '../../../hooks/useConsent';
import { AppleContactsSyncPanel } from './AppleContactsSyncPanel';
import { connectorClient } from '../../../ipc/clients';

/** Sync event from connector analytics */
interface SyncHistoryEvent {
  syncType: string;
  startTime: string;
  endTime: string;
  success: boolean;
  itemCount: number;
  error?: string;
}

export interface IntegrationDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  service: IntegrationService | null;
  onRefresh: (serviceId: string) => void;
  onDisconnect: (serviceId: string) => void;
  onTriggerImport?: () => Promise<void>;
  onResetImports?: () => void;
}

/** Map service IDs to integration_type values used by consent/manifest */
const serviceIdToIntegrationType: Record<string, string> = {
  gmail: 'gmail',
  linkedin: 'linkedin',
  macContacts: 'mac_contacts',
};

const IntegrationDetailDialog: FC<IntegrationDetailDialogProps> = ({
  open,
  onOpenChange,
  service,
  onRefresh,
  onDisconnect,
}) => {
  const { tCompanies, tSettings, tCommon } = useTranslation();
  const [syncHistory, setSyncHistory] = useState<SyncHistoryEvent[]>([]);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const integrationType = service
    ? serviceIdToIntegrationType[service.id] || service.id
    : '';
  const { manifest } = useIntegrationManifest(integrationType);
  const { consents } = useConsent();

  const fetchSyncHistory = useCallback(async () => {
    if (!service?.id || !open) return;
    try {
      const result = await connectorClient['get-recent-syncs']({
        name: service.id,
        limit: 10,
      });
      if (result?.success && result.data) {
        setSyncHistory(result.data as SyncHistoryEvent[]);
      }
    } catch {
      // Sync history is supplemental; silently ignore errors
    }
  }, [service?.id, open]);

  useEffect(() => {
    fetchSyncHistory();
  }, [fetchSyncHistory]);

  const handleDeleteImported = useCallback(async () => {
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    setDeleting(true);
    try {
      const result = await window.kg.invoke('macContacts:resetAllImports', {});
      if (result?.success) {
        setConfirmingDelete(false);
        if (service) onRefresh(service.id);
      }
    } finally {
      setDeleting(false);
    }
  }, [confirmingDelete, onRefresh, service]);

  // Reset confirmation state when dialog closes
  useEffect(() => {
    if (!open) setConfirmingDelete(false);
  }, [open]);

  if (!service) return null;

  const consent = consents.find((c) => c.integrationType === integrationType);

  const syncDirectionIcon =
    manifest?.syncDirection === 'read_write' ? (
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
    ) : (
      <ArrowRight className="h-4 w-4" aria-hidden="true" />
    );

  const isMacContacts = service.id === 'macContacts';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={
          isMacContacts ? 'max-w-2xl max-h-[85vh] overflow-y-auto' : 'max-w-md'
        }
        data-testid="integration-detail-dialog"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <service.icon className="h-5 w-5" />
            {tCompanies('integrationDetails')}
          </DialogTitle>
          <DialogDescription>
            {tCompanies('integrationDetailsDescription', {
              name: service.name,
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Connection Information */}
          <div data-testid="integration-detail-connection-info">
            <h4 className="text-sm font-medium text-foreground mb-2">
              {tCompanies('connectionInfo')}
            </h4>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">
                  {tCompanies('status')}
                </dt>
                <dd>
                  <Badge
                    className={
                      service.status.connected ? 'btn-action' : undefined
                    }
                    variant={service.status.connected ? undefined : 'secondary'}
                    data-testid="integration-detail-status-badge"
                  >
                    {service.status.connected
                      ? tSettings('connected')
                      : tCompanies('notConnectedTo', {
                          name: service.name,
                        })}
                  </Badge>
                </dd>
              </div>

              {service.status.email && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">
                    {tCompanies('account')}
                  </dt>
                  <dd
                    className="text-foreground"
                    data-testid="integration-detail-email"
                  >
                    {service.status.email}
                  </dd>
                </div>
              )}

              <div className="flex justify-between">
                <dt className="text-muted-foreground">
                  {tCompanies('lastSynced')}
                </dt>
                <dd
                  className="text-foreground"
                  data-testid="integration-detail-last-sync"
                >
                  {service.status.lastSync
                    ? service.status.lastSync.toLocaleString()
                    : syncHistory.length > 0
                      ? new Date(syncHistory[0].endTime).toLocaleString()
                      : tCompanies('never')}
                </dd>
              </div>

              {consent?.grantedAt &&
                !isNaN(new Date(consent.grantedAt).getTime()) && (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">
                      {tCompanies('consentGranted')}
                    </dt>
                    <dd
                      className="text-foreground"
                      data-testid="integration-detail-consent-date"
                    >
                      {new Date(consent.grantedAt).toLocaleDateString()}
                    </dd>
                  </div>
                )}
            </dl>
          </div>

          {/* Sync History (AC4: sync history) */}
          {service.status.connected && syncHistory.length > 0 && (
            <>
              <Separator />
              <div data-testid="integration-detail-sync-history">
                <h4 className="text-sm font-medium text-foreground mb-2">
                  {tCompanies('syncHistory')}
                </h4>
                <ul className="space-y-2 text-sm max-h-48 overflow-y-auto">
                  {syncHistory.map((event) => {
                    const endDate = new Date(event.endTime);
                    return (
                      <li
                        key={`${event.endTime}-${event.syncType}-${event.success}`}
                        className="flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2">
                          {event.success ? (
                            <CheckCircle2
                              className="h-3.5 w-3.5 text-success-600 shrink-0"
                              aria-hidden="true"
                            />
                          ) : (
                            <AlertTriangle
                              className="h-3.5 w-3.5 text-destructive shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <span className="text-muted-foreground">
                            {endDate.toLocaleDateString()}{' '}
                            {endDate.toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge
                            variant={event.success ? 'outline' : 'destructive'}
                            className="text-[10px] px-1.5 py-0"
                          >
                            {event.syncType}
                          </Badge>
                          {event.success && (
                            <span className="text-muted-foreground">
                              {tCompanies('itemsSynced', {
                                count: event.itemCount,
                              })}
                            </span>
                          )}
                          {event.error && (
                            <span
                              className="text-destructive truncate max-w-[120px]"
                              title={event.error}
                            >
                              {event.error}
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </>
          )}

          {/* Configuration Options (AC4: configuration options) — non-macContacts only */}
          {service.status.connected && !isMacContacts && (
            <>
              <Separator />
              <div data-testid="integration-detail-configuration">
                <h4 className="text-sm font-medium text-foreground mb-2">
                  {tCompanies('configurationOptions')}
                </h4>
                <div className="space-y-2 text-sm">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Clock className="h-4 w-4" aria-hidden="true" />
                    <span>{tCompanies('autoSyncEnabled')}</span>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Apple Contacts Import & Sync (Story 9-1) */}
          {isMacContacts && (
            <>
              <Separator />
              <AppleContactsSyncPanel />
            </>
          )}

          {/* Privacy & Data Policy (collapsed) */}
          {manifest && (
            <>
              <Separator />
              <details data-testid="integration-detail-permissions">
                <summary className="cursor-pointer select-none text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">
                  {tCompanies('permissionsAndScopes')}
                </summary>
                <div className="mt-3 space-y-3 text-sm">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    {syncDirectionIcon}
                    <span>
                      {tCompanies('syncDirection')}:{' '}
                      {tSettings(manifest.syncDirectionKey)}
                    </span>
                  </div>

                  {manifest.accessedData.length > 0 && (
                    <div>
                      <p className="text-muted-foreground mb-1">
                        {tCompanies('dataAccessed')}
                      </p>
                      <ul className="space-y-1 ml-2">
                        {manifest.accessedData.map((field) => (
                          <li
                            key={field.labelKey}
                            className="flex items-center gap-2 text-xs text-muted-foreground"
                          >
                            <CheckCircle2
                              className="h-3.5 w-3.5 text-success-600 shrink-0"
                              aria-hidden="true"
                            />
                            {tSettings(field.labelKey)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {manifest.notAccessedData.length > 0 && (
                    <div>
                      <p className="text-muted-foreground mb-1">
                        {tCompanies('dataNotAccessed')}
                      </p>
                      <ul className="space-y-1 ml-2">
                        {manifest.notAccessedData.map((field) => (
                          <li
                            key={field.labelKey}
                            className="flex items-center gap-2 text-xs text-muted-foreground"
                          >
                            <XCircle
                              className="h-3.5 w-3.5 text-error-300 shrink-0"
                              aria-hidden="true"
                            />
                            {tSettings(field.labelKey)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </details>
            </>
          )}

          <Separator />

          {/* Actions */}
          <div
            className="flex justify-end gap-2"
            data-testid="integration-detail-actions"
          >
            {service.status.connected && (
              <>
                {isMacContacts && (
                  <Button
                    variant={confirmingDelete ? 'destructive' : 'outline'}
                    size="sm"
                    onClick={handleDeleteImported}
                    disabled={deleting}
                    data-testid="integration-detail-delete-imported-button"
                  >
                    <Trash2 className="h-4 w-4 mr-1" aria-hidden="true" />
                    {deleting
                      ? tSettings('integrations.macContacts.resetting')
                      : confirmingDelete
                        ? tSettings(
                            'integrations.macContacts.resetConfirm.confirm'
                          )
                        : tSettings(
                            'integrations.macContacts.deleteImportedContacts'
                          )}
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onRefresh(service.id);
                    onOpenChange(false);
                  }}
                  data-testid="integration-detail-refresh-button"
                >
                  {tCommon('refresh')}
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    onDisconnect(service.id);
                    onOpenChange(false);
                  }}
                  data-testid="integration-detail-disconnect-button"
                >
                  {tCompanies('disconnect')}
                </Button>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default IntegrationDetailDialog;
