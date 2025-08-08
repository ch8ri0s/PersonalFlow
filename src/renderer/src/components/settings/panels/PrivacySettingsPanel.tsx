import React, { FC } from 'react';
import { Shield, Info, Trash2 } from 'lucide-react';
import { Button } from '../../ui/button';
import { Switch } from '../../ui/switch';
import { Label } from '../../ui/label';
import { Alert, AlertDescription } from '../../ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../ui/card';

export interface PrivacySettings {
  debugTraces: boolean;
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
  const handleDebugTracesChange = (checked: boolean) => {
    onSettingsChange({ debugTraces: checked });
  };

  const handleDeleteAllData = async () => {
    if (window.confirm('Are you sure you want to delete all data? This action cannot be undone.')) {
      await onDeleteAllData();
    }
  };

  return (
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
            <Label className="text-sm font-medium">Send Debug Traces</Label>
            <p className="text-sm text-muted-foreground">
              Allow sending anonymous debug traces to help improve the application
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
              Anonymous usage and error data will be sent to PostHog to help improve the application. 
              No personal contact data is included.
            </AlertDescription>
          </Alert>
        )}

        {/* Clear Data */}
        <div className="space-y-4 pt-4 border-t">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <Label className="flex items-center gap-2 text-destructive">
                <Trash2 className="h-4 w-4" />
                Delete All Data
              </Label>
              <p className="text-sm text-muted-foreground">
                Permanently delete all your local data. This action cannot be undone.
              </p>
            </div>
            <Button onClick={handleDeleteAllData} variant="destructive" size="sm">
              Delete All Data
            </Button>
          </div>
        </div>

        {/* Privacy Notice */}
        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription>
            PersonalFlow respects your privacy. All your contacts and personal data remain encrypted on your device. 
            Debug traces contain only anonymous usage patterns to help us improve the app.
          </AlertDescription>
        </Alert>
      </CardContent>
    </Card>
  );
};

export default PrivacySettingsPanel;