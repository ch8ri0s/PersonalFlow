// SPDX-License-Identifier: EUPL-1.2
/**
 * TelemetrySettings - Telemetry opt-in/out toggle with data description
 * Story 6-10: No Telemetry by Default
 *
 * Shows toggle switch labeled "Share anonymous usage analytics" - OFF by default
 * Shows expandable "What data is collected" section
 * Shows confirmation dialog when enabling telemetry
 */
import React, { FC, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Info } from 'lucide-react';
import {
  Card,
  CardContent,
  Switch,
  Label,
  Button,
  Alert,
  AlertDescription,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Badge,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import { useTelemetry } from '../../../hooks/privacy/useTelemetry';

/** Data categories list used in both the settings card and confirmation dialog */
const TelemetryDataCategories: FC<{
  categories: { name: string; description: string; examples: string[] }[];
  notice: string;
  variant?: 'card' | 'dialog';
}> = ({ categories, notice, variant = 'card' }) => {
  const isDialog = variant === 'dialog';
  return (
    <div
      className={isDialog ? 'space-y-2 py-2' : 'mt-3 space-y-3'}
      data-testid="telemetry-data-description"
    >
      {categories.map((category) => (
        <div key={category.name} className={isDialog ? undefined : 'space-y-1'}>
          <p className="text-sm font-medium">{category.description}</p>
          <ul
            className={`ml-4 list-disc ${isDialog ? 'text-xs' : 'text-sm space-y-0.5'} text-muted-foreground`}
          >
            {category.examples.map((example) => (
              <li key={example}>{example}</li>
            ))}
          </ul>
        </div>
      ))}
      {isDialog ? (
        <p className="text-xs text-muted-foreground mt-2">{notice}</p>
      ) : (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription className="text-sm">{notice}</AlertDescription>
        </Alert>
      )}
    </div>
  );
};

/** Confirmation dialog shown when enabling telemetry */
const TelemetryConfirmDialog: FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  dataDescription: {
    categories: { name: string; description: string; examples: string[] }[];
    notice: string;
  } | null;
}> = ({ open, onOpenChange, onConfirm, dataDescription }) => {
  const { tSettings, tCommon } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="telemetry-confirm-dialog">
        <DialogHeader>
          <DialogTitle>{tSettings('telemetry.enableConfirmTitle')}</DialogTitle>
          <DialogDescription>
            {tSettings('telemetry.enableConfirmDescription')}
          </DialogDescription>
        </DialogHeader>
        {dataDescription && (
          <TelemetryDataCategories
            categories={dataDescription.categories}
            notice={dataDescription.notice}
            variant="dialog"
          />
        )}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {tCommon('cancel')}
          </Button>
          <Button onClick={onConfirm} data-testid="telemetry-confirm-enable">
            {tSettings('telemetry.enableConfirmButton')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const TelemetrySettings: FC = () => {
  const { tSettings } = useTranslation();
  const { status, dataDescription, loading, error, setTelemetryEnabled } =
    useTelemetry();
  const [showDataDescription, setShowDataDescription] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);

  const handleToggle = (checked: boolean) => {
    if (checked) {
      setShowConfirmDialog(true);
    } else {
      setTelemetryEnabled(false);
    }
  };

  const confirmEnable = () => {
    setTelemetryEnabled(true);
    setShowConfirmDialog(false);
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return null;
    return new Date(dateString).toLocaleDateString();
  };

  if (loading) {
    return (
      <Card data-testid="telemetry-settings">
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">
            {tSettings('telemetry.loading')}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card data-testid="telemetry-settings">
        <CardContent className="space-y-4 pt-6">
          <div
            className="flex items-center justify-between"
            data-testid="telemetry-toggle-row"
          >
            <div className="space-y-1">
              <Label className="text-sm font-medium">
                {tSettings('telemetry.toggleLabel')}
              </Label>
              <p className="text-sm text-muted-foreground">
                {tSettings('telemetry.toggleDescription')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge
                variant={status.enabled ? 'default' : 'secondary'}
                data-testid="telemetry-status-badge"
              >
                {status.enabled
                  ? tSettings('telemetry.enabled')
                  : tSettings('telemetry.disabled')}
              </Badge>
              {status.enabled && status.providerConfigured && (
                <>
                  <span
                    className="inline-block w-2 h-2 bg-green-500 rounded-full"
                    data-testid="telemetry-provider-active"
                    role="img"
                    aria-label={tSettings('telemetry.providerActive')}
                    title={tSettings('telemetry.providerActive')}
                  />
                  <span className="sr-only">
                    {tSettings('telemetry.providerActive')}
                  </span>
                </>
              )}
              <Switch
                checked={status.enabled}
                onCheckedChange={handleToggle}
                data-testid="telemetry-toggle"
              />
            </div>
          </div>

          {status.enabled && !status.providerConfigured && (
            <Alert variant="warning" data-testid="telemetry-provider-warning">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription className="text-sm">
                {tSettings('telemetry.providerNotConfigured')}
              </AlertDescription>
            </Alert>
          )}

          {error && (
            <Alert variant="destructive" data-testid="telemetry-error">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription className="text-sm">{error}</AlertDescription>
            </Alert>
          )}

          {status.enabled && status.optedInAt && (
            <p
              className="text-xs text-muted-foreground"
              data-testid="telemetry-opted-in-date"
            >
              {tSettings('telemetry.optedInAt', {
                date: formatDate(status.optedInAt),
              })}
            </p>
          )}

          <p className="text-sm text-muted-foreground italic">
            {tSettings('telemetry.changeAnytime')}
          </p>

          <div className="border-t pt-4">
            <Button
              variant="ghost"
              size="sm"
              className="flex items-center gap-1 p-0 h-auto"
              onClick={() => setShowDataDescription(!showDataDescription)}
              data-testid="telemetry-data-description-toggle"
              aria-expanded={showDataDescription}
            >
              {showDataDescription ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
              {tSettings('telemetry.whatIsCollected')}
            </Button>
            {showDataDescription && dataDescription && (
              <TelemetryDataCategories
                categories={dataDescription.categories}
                notice={dataDescription.notice}
              />
            )}
          </div>
        </CardContent>
      </Card>

      <TelemetryConfirmDialog
        open={showConfirmDialog}
        onOpenChange={setShowConfirmDialog}
        onConfirm={confirmEnable}
        dataDescription={dataDescription}
      />
    </>
  );
};

export default TelemetrySettings;
