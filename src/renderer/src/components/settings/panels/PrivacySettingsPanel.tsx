import React, { FC, useState, useEffect } from 'react';
import {
  Shield,
  Info,
  Trash2,
  Activity,
  Brain,
  AlertTriangle,
} from 'lucide-react';
import {
  Button,
  Switch,
  Badge,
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
}

export interface MonitoringPrivacyStatus {
  config: {
    allowAnalyticsTracking: boolean;
    allowOpikTracing: boolean;
    allowLocalMetrics: boolean;
    dataRetentionDays: number;
  };
  dataStored: {
    localMetrics: number;
    localAlerts: number;
    dailyCostEntries: number;
    oldestMetricDate: string | null;
    newestMetricDate: string | null;
  };
  externalServices: {
    opikEnabled: boolean;
    analyticsEnabled: boolean;
  };
}

export interface PrivacySettingsPanelProps {
  settings: PrivacySettings;
  onSettingsChange: (newSettings: Partial<PrivacySettings>) => void;
  onDeleteAllData: () => Promise<void>;
}

const PrivacySettingsPanel: FC<PrivacySettingsPanelProps> = ({
  settings,
  onSettingsChange,
  onDeleteAllData,
}) => {
  const [monitoringStatus, setMonitoringStatus] =
    useState<MonitoringPrivacyStatus | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showMonitoringDeleteDialog, setShowMonitoringDeleteDialog] =
    useState(false);
  const [deleteType, setDeleteType] = useState<'all' | 'local' | 'external'>(
    'all'
  );
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteResult, setDeleteResult] = useState<any>(null);

  useEffect(() => {
    loadMonitoringStatus();
  }, []);

  // Reload monitoring status when debugTraces changes
  useEffect(() => {
    loadMonitoringStatus();
  }, [settings.debugTraces]);

  const loadMonitoringStatus = async () => {
    try {
      const api = (window as any).api;
      if (!api) return;

      const response = await api.invoke('contact-monitoring:getPrivacyStatus');
      if (response?.success) {
        setMonitoringStatus(response.data);
      }
    } catch (error) {
      // Silently handle error - monitoring service might not be available
    }
  };

  const handleDebugTracesChange = async (checked: boolean) => {
    // Update the UI immediately
    onSettingsChange({ debugTraces: checked });

    // Save settings directly and wait for completion
    try {
      const api = (window as any).api;
      if (api) {
        // Save the setting directly to ensure it's persisted
        await api.saveSettings({ debugTraces: checked });
        
        // Now reload monitoring service settings
        await api.invoke('contact-monitoring:reloadPrivacySettings');
        await loadMonitoringStatus();
      }
    } catch (error) {
      // Silently handle error - monitoring service might not be available
    }
  };

  const handleDeleteAllData = async () => {
    setDeleteType('all');
    setShowDeleteDialog(true);
  };

  const handleDeleteMonitoringData = (type: 'local' | 'external') => {
    setDeleteType(type);
    setShowMonitoringDeleteDialog(true);
  };

  const confirmDelete = async () => {
    setIsDeleting(true);
    setDeleteResult(null);

    try {
      if (deleteType === 'all') {
        await onDeleteAllData();
        setDeleteResult({
          success: true,
          message: 'All application data deleted successfully.',
        });
      } else if (deleteType === 'local') {
        const api = (window as any).api;
        if (api) {
          const response = await api.invoke(
            'contact-monitoring:deleteLocalData'
          );
          setDeleteResult(response);
          await loadMonitoringStatus();
        }
      } else if (deleteType === 'external') {
        const api = (window as any).api;
        if (api) {
          const response = await api.invoke(
            'contact-monitoring:deleteExternalData'
          );
          setDeleteResult(response);
          await loadMonitoringStatus();
        }
      }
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
    setShowMonitoringDeleteDialog(false);
    setDeleteResult(null);
    setIsDeleting(false);
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'None';
    return new Date(dateString).toLocaleDateString();
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Data Privacy & Security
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
              </AlertDescription>
            </Alert>
          )}

          {/* Monitoring Privacy Status */}
          {monitoringStatus && (
            <div className="space-y-4 pt-4 border-t">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4" />
                <Label className="text-sm font-medium">
                  AI Monitoring & Analytics Status
                </Label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span>PostHog Analytics:</span>
                    <Badge
                      data-testid="posthog-status"
                      variant={
                        monitoringStatus.externalServices.analyticsEnabled
                          ? 'default'
                          : 'secondary'
                      }
                    >
                      {monitoringStatus.externalServices.analyticsEnabled
                        ? 'Enabled'
                        : 'Disabled'}
                    </Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Opik AI Tracing:</span>
                    <Badge
                      data-testid="opik-status"
                      variant={
                        monitoringStatus.externalServices.opikEnabled
                          ? 'default'
                          : 'secondary'
                      }
                    >
                      {monitoringStatus.externalServices.opikEnabled
                        ? 'Enabled'
                        : 'Disabled'}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span>Local Metrics:</span>
                    <span>
                      {monitoringStatus.dataStored.localMetrics} operations
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Data Retention:</span>
                    <span>
                      {monitoringStatus.config.dataRetentionDays} days
                    </span>
                  </div>
                </div>
              </div>

              {(monitoringStatus.dataStored.localMetrics > 0 ||
                monitoringStatus.dataStored.localAlerts > 0) && (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">
                    Stored locally: {monitoringStatus.dataStored.localMetrics}{' '}
                    metrics, {monitoringStatus.dataStored.localAlerts} alerts
                    {monitoringStatus.dataStored.oldestMetricDate &&
                      ` (${formatDate(monitoringStatus.dataStored.oldestMetricDate)} - ${formatDate(monitoringStatus.dataStored.newestMetricDate)})`}
                  </p>

                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDeleteMonitoringData('local')}
                    >
                      Delete Local Data
                    </Button>

                    {(monitoringStatus.externalServices.opikEnabled ||
                      monitoringStatus.externalServices.analyticsEnabled) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleDeleteMonitoringData('external')}
                      >
                        Delete External Data
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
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
        <DialogContent>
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
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={isDeleting}
            >
              {isDeleting ? 'Deleting...' : 'Delete All Data'}
            </Button>
          </DialogFooter>
          {deleteResult && (
            <div className="mt-4">
              {deleteResult.success ? (
                <Alert>
                  <Info className="h-4 w-4" />
                  <AlertDescription>
                    {deleteResult.message || 'Data deleted successfully.'}
                  </AlertDescription>
                </Alert>
              ) : (
                <Alert>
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

      {/* Monitoring Data Delete Dialog */}
      <Dialog
        open={showMonitoringDeleteDialog}
        onOpenChange={closeDeleteDialog}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5 text-destructive" />
              Delete {deleteType === 'local' ? 'Local' : 'External'} Monitoring
              Data
            </DialogTitle>
            <DialogDescription>
              {deleteType === 'local' ? (
                <>
                  This will delete all locally stored AI monitoring data
                  including:
                  <ul className="mt-2 ml-4 list-disc text-sm">
                    <li>Operation metrics and performance data</li>
                    <li>Alert history and thresholds</li>
                    <li>Cost tracking information</li>
                  </ul>
                </>
              ) : (
                <>
                  This will attempt to delete external monitoring data:
                  <ul className="mt-2 ml-4 list-disc text-sm">
                    <li>
                      Disable Opik AI tracing (historical traces may remain)
                    </li>
                    <li>
                      Disable PostHog analytics (use PostHog dashboard for
                      complete deletion)
                    </li>
                  </ul>
                  <strong className="block mt-2 text-destructive">
                    External data deletion may be limited by third-party service
                    policies.
                  </strong>
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={closeDeleteDialog}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={isDeleting}
            >
              {isDeleting
                ? 'Deleting...'
                : `Delete ${deleteType === 'local' ? 'Local' : 'External'} Data`}
            </Button>
          </DialogFooter>
          {deleteResult && (
            <div className="mt-4">
              {deleteResult.success ? (
                <Alert>
                  <Info className="h-4 w-4" />
                  <AlertDescription>
                    <div>
                      <p>
                        {deleteType === 'local'
                          ? 'Local monitoring data deleted:'
                          : 'External services updated:'}
                      </p>
                      {deleteType === 'local' && deleteResult.data && (
                        <ul className="mt-1 ml-4 list-disc text-sm">
                          <li>
                            {deleteResult.data.metricsDeleted} metrics deleted
                          </li>
                          <li>
                            {deleteResult.data.alertsDeleted} alerts deleted
                          </li>
                          <li>
                            {deleteResult.data.costsDeleted} cost entries
                            deleted
                          </li>
                        </ul>
                      )}
                      {deleteType === 'external' &&
                        deleteResult.data?.warnings && (
                          <ul className="mt-1 ml-4 list-disc text-sm">
                            {deleteResult.data.warnings.map(
                              (warning: string, index: number) => (
                                <li key={index}>{warning}</li>
                              )
                            )}
                          </ul>
                        )}
                    </div>
                  </AlertDescription>
                </Alert>
              ) : (
                <Alert>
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
