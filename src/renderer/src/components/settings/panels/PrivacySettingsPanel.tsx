/* eslint-disable max-lines-per-function, complexity, react/jsx-max-depth, max-lines */
import React, { FC, useState, useEffect } from 'react';
import { Shield, Info, Trash2, Activity, AlertTriangle } from 'lucide-react';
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

export interface PrivacySettingsPanelProps {
  settings: PrivacySettings;
  onSettingsChange: (settings: Partial<PrivacySettings>) => void;
  onDeleteAllData: () => Promise<void>;
}

const PrivacySettingsPanel: FC<PrivacySettingsPanelProps> = ({
  settings,
  onSettingsChange,
  onDeleteAllData,
}) => {
  const [analyticsStatus, setAnalyticsStatus] =
    useState<AnalyticsPrivacyStatus | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteResult, setDeleteResult] = useState<any>(null);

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
        message: 'All application data deleted successfully.',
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
    <>
      <Card data-testid="privacy-panel">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Data Privacy
          </CardTitle>
          <CardDescription>
            Manage your data privacy settings and security preferences
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Debug Traces Toggle */}
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <Label className="text-sm font-medium">
                Send Debug Traces & Analytics
              </Label>
              <p className="text-sm text-muted-foreground">
                Allow sending anonymous debug traces, usage analytics, and AI
                model performance data to help improve the application
              </p>
            </div>
            <Switch
              checked={settings.debugTraces}
              onCheckedChange={handleDebugTracesChange}
            />
          </div>

          {/* Opik Telemetry Toggle */}
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <Label className="text-sm font-medium">
                Enable LLM Observability (Opik)
              </Label>
              <p className="text-sm text-muted-foreground">
                Send local LLM performance metrics to Opik for debugging and
                monitoring. Requires OPIK_API_KEY environment variable.
              </p>
            </div>
            <Switch
              checked={settings.opikEnabled || false}
              onCheckedChange={(checked) =>
                onSettingsChange({ opikEnabled: checked })
              }
            />
          </div>

          {settings.debugTraces && (
            <Alert>
              <Info className="h-4 w-4" />
              <AlertDescription>
                <strong>Data being collected:</strong>
                <ul className="mt-2 ml-4 list-disc text-sm space-y-1">
                  <li>Anonymous usage patterns (PostHog Analytics)</li>
                  <li>LLM performance metrics (Opik tracing)</li>
                  <li>Contact creation operation statistics</li>
                  <li>Error reports and performance data</li>
                </ul>
                <p className="mt-2 font-medium">
                  No personal contact data is ever sent externally.
                </p>

                {/* Analytics Privacy Status - Only show when consent is given */}
                {analyticsStatus && analyticsStatus.consentGiven && (
                  <div className="mt-4 pt-3 border-t border-muted">
                    <div className="flex items-center gap-2 mb-3">
                      <Activity className="h-4 w-4" />
                      <span className="text-sm font-medium">
                        Privacy-Compliant Analytics Status
                      </span>
                    </div>

                    <div className="space-y-2 text-sm">
                      <div className="flex items-center justify-between">
                        <span>Events (24h):</span>
                        <span>{analyticsStatus.localEventsCount} pending</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Data Retention:</span>
                        <span>{analyticsStatus.dataRetentionDays} days</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Consent Given:</span>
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
          <div className="space-y-4 pt-4 border-t">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <Label className="flex items-center gap-2 text-destructive">
                  <Trash2 className="h-4 w-4" />
                  Delete All Application Data
                </Label>
                <p className="text-sm text-muted-foreground">
                  Permanently delete all your local data, contacts, settings,
                  and monitoring data. This action cannot be undone.
                </p>
              </div>
              <Button
                onClick={handleDeleteAllData}
                variant="destructive"
                size="sm"
                data-testid="delete-all-data-button"
              >
                Delete All Data
              </Button>
            </div>
          </div>

          {/* Privacy Notice */}
          <Alert>
            <Info className="h-4 w-4" />
            <AlertDescription>
              PersonalFlow respects your privacy. All your contacts and personal
              data remain encrypted on your device. Optional analytics contain
              only anonymous usage patterns and AI performance metrics to help
              us improve the app.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <Dialog open={showDeleteDialog} onOpenChange={closeDeleteDialog}>
        <DialogContent data-testid="confirm-dialog">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Confirm Data Deletion
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to delete all application data? This will
              permanently remove:
              <ul className="mt-2 ml-4 list-disc text-sm">
                <li>All contacts and personal information</li>
                <li>Application settings and preferences</li>
                <li>AI monitoring and analytics data</li>
                <li>Cache and temporary files</li>
              </ul>
              <strong className="block mt-2">
                This action cannot be undone.
              </strong>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={closeDeleteDialog}
              disabled={isDeleting}
              data-testid="cancel-delete-button"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={isDeleting}
              data-testid="confirm-delete-button"
            >
              {isDeleting ? 'Deleting...' : 'Delete All Data'}
            </Button>
          </DialogFooter>
          {deleteResult && (
            <div className="mt-4">
              {deleteResult.success ? (
                <Alert data-testid="success-message">
                  <Info className="h-4 w-4" />
                  <AlertDescription>
                    {deleteResult.message || 'Data deleted successfully.'}
                  </AlertDescription>
                </Alert>
              ) : (
                <Alert data-testid="error-message">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription>
                    Error: {deleteResult.error}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default PrivacySettingsPanel;
