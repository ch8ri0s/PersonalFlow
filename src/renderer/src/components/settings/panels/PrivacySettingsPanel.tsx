 
import React, { FC, useState, useEffect } from 'react';
import { Shield, Info, Trash2, Activity, AlertTriangle, UserX } from 'lucide-react';
import {
  Button,
  Switch,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Label,
  Alert,
  AlertDescription,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import DataStoragePanel from './DataStoragePanel';
import EncryptionStatusPanel from './EncryptionStatusPanel';
import ConsentToggle from '../privacy/ConsentToggle';
import AuditLogView from '../privacy/AuditLogView';
import TelemetrySettings from '../privacy/TelemetrySettings';
import PrivacyCommitments from '../privacy/PrivacyCommitments';

export interface PrivacySettings {
  debugTraces: boolean;
  opikEnabled: boolean;
}

export interface AnalyticsPrivacyStatus {
  consentGiven: boolean;
  analyticsEnabled: boolean;
  consentDate: string | null;
  dataRetentionDays: number;
  localEventsCount: number;
  canDeleteData: boolean;
}

interface DeleteResult {
  success: boolean;
  message?: string;
  error?: string;
}

export interface PrivacySettingsPanelProps {
  settings: PrivacySettings;
  onSettingsChange: (settings: Partial<PrivacySettings>) => void;
  onDeleteAllData: () => Promise<void>;
  'data-testid'?: string;
}

const PrivacySettingsPanel: FC<PrivacySettingsPanelProps> = ({
  settings,
  onSettingsChange,
  onDeleteAllData,
  'data-testid': dataTestId,
}) => {
  const { tSettings, tCommon } = useTranslation();
  const [analyticsStatus, setAnalyticsStatus] =
    useState<AnalyticsPrivacyStatus | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteResult, setDeleteResult] = useState<DeleteResult | null>(null);

  useEffect(() => {
    loadAnalyticsStatus();
  }, []);

  // Reload analytics status when debugTraces changes
  useEffect(() => {
    loadAnalyticsStatus();
  }, [settings.debugTraces]);

  const loadAnalyticsStatus = async () => {
    try {
      if (!window.kg) return;

      const response = await window.kg.invoke('analytics:getStatus');
      if (response?.success) {
        setAnalyticsStatus(response.data);
      }
    } catch {
      // Silently handle error - analytics service might not be available
    }
  };

  const handleDebugTracesChange = async (checked: boolean) => {
    // Update the UI immediately
    onSettingsChange({ debugTraces: checked });

    // Save settings and update consent
    try {
      if (window.kg) {
        // Update consent first
        const analyticsConsent = {
          analyticsEnabled: checked, // When debug traces are enabled, we might enable basic analytics
          allowErrorReporting: checked,
          allowUsageMetrics: false, // Keep usage metrics separate from debug traces
        };
        await window.kg.invoke('analytics:requestConsent', analyticsConsent);

        // Save the debugTraces setting separately
        await window.kg.saveSettings({ debugTraces: checked });

        // Wait a moment for the service to process the consent change
        await new Promise((resolve) => window.setTimeout(resolve, 200));
        await loadAnalyticsStatus();
      }
    } catch {
      // Silently handle error - monitoring service might not be available
    }
  };

  const handleDeleteAllData = async () => {
    setShowDeleteDialog(true);
  };

  const confirmDelete = async () => {
    setIsDeleting(true);
    setDeleteResult(null);

    try {
      await onDeleteAllData();
      setDeleteResult({
        success: true,
        message: tSettings('allDataDeletedSuccess'),
      });
    } catch (error) {
      setDeleteResult({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const closeDeleteDialog = () => {
    setShowDeleteDialog(false);
    setDeleteResult(null);
    setIsDeleting(false);
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'None';
    return new Date(dateString).toLocaleString();
  };

  return (
    <div className="space-y-6">
      {/* Data Storage Location Panel (Story 6.1) */}
      <DataStoragePanel />

      {/* Encryption Status Panel (Story 6.2) */}
      <EncryptionStatusPanel />

      {/* Integration Consent Management (Story 6.4) */}
      <ConsentToggle />

      {/* Telemetry Settings (Story 6.10) */}
      <TelemetrySettings />

      {/* Audit Log (Story 6.6) */}
      <AuditLogView />

      {/* Privacy Commitments & Network Allowlist (Story 6.11) */}
      <PrivacyCommitments />

      {/* No Account Required Assurance (Story 6.9) */}
      <Card data-testid="privacy-no-account-assurance">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UserX className="h-5 w-5" />
            {tSettings('noAccountRequired')}
          </CardTitle>
          <CardDescription>
            {tSettings('noAccountRequiredDesc')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Alert>
            <Shield className="h-4 w-4" />
            <AlertDescription>
              {tSettings('privacyAssuranceDesc')}
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      {/* Privacy Settings Card */}
      <Card data-testid={dataTestId || 'privacy-settings-panel'}>
        <CardHeader
          data-testid={
            dataTestId
              ? `${dataTestId}-header`
              : 'privacy-settings-panel-header'
          }
        >
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            {tSettings('dataPrivacy')}
          </CardTitle>
          <CardDescription>
            {tSettings('managePrivacySettings')}
          </CardDescription>
        </CardHeader>
        <CardContent
          className="space-y-6"
          data-testid={
            dataTestId
              ? `${dataTestId}-content`
              : 'privacy-settings-panel-content'
          }
        >
          {/* Debug Traces Toggle */}
          <div
            className="flex items-center justify-between"
            data-testid={
              dataTestId
                ? `${dataTestId}-debug-traces-row`
                : 'privacy-settings-panel-debug-traces-row'
            }
          >
            <div className="space-y-1">
              <Label className="text-sm font-medium">
                {tSettings('sendDebugTraces')}
              </Label>
              <p className="text-sm text-muted-foreground">
                {tSettings('allowDebugTracesDesc')}
              </p>
            </div>
            <Switch
              checked={settings.debugTraces}
              onCheckedChange={handleDebugTracesChange}
              data-testid={
                dataTestId
                  ? `${dataTestId}-debug-traces-switch`
                  : 'privacy-settings-panel-debug-traces-switch'
              }
            />
          </div>

          {/* Opik Telemetry Toggle */}
          <div
            className="flex items-center justify-between"
            data-testid={
              dataTestId
                ? `${dataTestId}-opik-row`
                : 'privacy-settings-panel-opik-row'
            }
          >
            <div className="space-y-1">
              <Label className="text-sm font-medium">
                {tSettings('enableLLMObservability')}
              </Label>
              <p className="text-sm text-muted-foreground">
                {tSettings('opikDescription')}
              </p>
            </div>
            <Switch
              checked={settings.opikEnabled || false}
              onCheckedChange={(checked) =>
                onSettingsChange({ opikEnabled: checked })
              }
              data-testid={
                dataTestId
                  ? `${dataTestId}-opik-switch`
                  : 'privacy-settings-panel-opik-switch'
              }
            />
          </div>

          {settings.debugTraces && (
            <Alert
              data-testid={
                dataTestId
                  ? `${dataTestId}-debug-info-alert`
                  : 'privacy-settings-panel-debug-info-alert'
              }
            >
              <Info className="h-4 w-4" />
              <AlertDescription>
                <strong>{tSettings('dataBeingCollected')}</strong>
                <ul className="mt-2 ml-4 list-disc text-sm space-y-1">
                  <li>{tSettings('anonymousUsagePatterns')}</li>
                  <li>{tSettings('llmPerformanceMetrics')}</li>
                  <li>{tSettings('contactCreationStats')}</li>
                  <li>{tSettings('errorReportsPerformance')}</li>
                </ul>
                <p className="mt-2 font-medium">
                  {tSettings('noPersonalDataSent')}
                </p>

                {/* Analytics Privacy Status - Only show when consent is given */}
                {analyticsStatus && analyticsStatus.consentGiven && (
                  <div
                    className="mt-4 pt-3 border-t border-muted"
                    data-testid={
                      dataTestId
                        ? `${dataTestId}-analytics-status`
                        : 'privacy-settings-panel-analytics-status'
                    }
                  >
                    <div className="flex items-center gap-2 mb-3">
                      <Activity className="h-4 w-4" />
                      <span className="text-sm font-medium">
                        {tSettings('privacyCompliantAnalytics')}
                      </span>
                    </div>

                    <div className="space-y-2 text-sm">
                      <div className="flex items-center justify-between">
                        <span>{tSettings('events24h')}</span>
                        <span>
                          {tSettings('eventsPending', {
                            count: analyticsStatus.localEventsCount,
                          })}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>{tSettings('dataRetentionLabel')}</span>
                        <span>
                          {tSettings('dataRetentionDays', {
                            days: analyticsStatus.dataRetentionDays,
                          })}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>{tSettings('consentGivenLabel')}</span>
                        <span className="text-muted-foreground">
                          {formatDate(analyticsStatus.consentDate)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </AlertDescription>
            </Alert>
          )}

          {/* Clear All Data */}
          <div
            className="space-y-4 pt-4 border-t"
            data-testid={
              dataTestId
                ? `${dataTestId}-delete-section`
                : 'privacy-settings-panel-delete-section'
            }
          >
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label className="flex items-center gap-2 text-destructive">
                  <Trash2 className="h-4 w-4" />
                  {tSettings('deleteAllAppData')}
                </Label>
                <p className="text-sm text-muted-foreground">
                  {tSettings('deleteAllDataDesc')}
                </p>
              </div>
              <Button
                onClick={handleDeleteAllData}
                variant="destructive"
                size="sm"
                data-testid={
                  dataTestId
                    ? `${dataTestId}-delete-button`
                    : 'privacy-settings-panel-delete-button'
                }
              >
                {tSettings('deleteAllData')}
              </Button>
            </div>
          </div>

          {/* Privacy Notice */}
          <Alert
            data-testid={
              dataTestId
                ? `${dataTestId}-privacy-notice`
                : 'privacy-settings-panel-privacy-notice'
            }
          >
            <Info className="h-4 w-4" />
            <AlertDescription>{tSettings('privacyNotice')}</AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={closeDeleteDialog}>
        <DialogContent
          data-testid={
            dataTestId
              ? `${dataTestId}-delete-dialog`
              : 'privacy-settings-panel-delete-dialog'
          }
        >
          <DialogHeader
            data-testid={
              dataTestId
                ? `${dataTestId}-delete-dialog-header`
                : 'privacy-settings-panel-delete-dialog-header'
            }
          >
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              {tSettings('confirmDataDeletion')}
            </DialogTitle>
            <DialogDescription>
              {tSettings('areYouSureDeleteAll')}
              <ul className="mt-2 ml-4 list-disc text-sm">
                <li>{tSettings('allContactsPersonalInfo')}</li>
                <li>{tSettings('appSettingsPreferences')}</li>
                <li>{tSettings('aiMonitoringAnalytics')}</li>
                <li>{tSettings('cacheTemporaryFiles')}</li>
              </ul>
              <strong className="block mt-2">
                {tSettings('actionCannotBeUndone')}
              </strong>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter
            className="gap-2"
            data-testid={
              dataTestId
                ? `${dataTestId}-delete-dialog-footer`
                : 'privacy-settings-panel-delete-dialog-footer'
            }
          >
            <Button
              variant="outline"
              onClick={closeDeleteDialog}
              disabled={isDeleting}
              data-testid={
                dataTestId
                  ? `${dataTestId}-cancel-delete`
                  : 'privacy-settings-panel-cancel-delete'
              }
            >
              {tCommon('cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={isDeleting}
              data-testid={
                dataTestId
                  ? `${dataTestId}-confirm-delete`
                  : 'privacy-settings-panel-confirm-delete'
              }
            >
              {isDeleting ? tSettings('deleting') : tSettings('deleteAllData')}
            </Button>
          </DialogFooter>
          {deleteResult && (
            <div
              className="mt-4"
              data-testid={
                dataTestId
                  ? `${dataTestId}-delete-result`
                  : 'privacy-settings-panel-delete-result'
              }
            >
              {deleteResult.success ? (
                <Alert
                  data-testid={
                    dataTestId
                      ? `${dataTestId}-success-message`
                      : 'privacy-settings-panel-success-message'
                  }
                >
                  <Info className="h-4 w-4" />
                  <AlertDescription>
                    {deleteResult.message || tSettings('dataDeletedSuccess')}
                  </AlertDescription>
                </Alert>
              ) : (
                <Alert
                  data-testid={
                    dataTestId
                      ? `${dataTestId}-error-message`
                      : 'privacy-settings-panel-error-message'
                  }
                >
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription>
                    {tCommon('error')}: {deleteResult.error}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default PrivacySettingsPanel;
