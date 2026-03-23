// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Shield, ShieldCheck, ShieldAlert, RefreshCw } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Label,
  Skeleton,
  Alert,
  AlertDescription,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import { useEncryption } from '../../../hooks/useEncryption';

export interface EncryptionStatusPanelProps {
  'data-testid'?: string;
}

const EncryptionStatusPanel: React.FC<EncryptionStatusPanelProps> = ({
  'data-testid': dataTestId,
}) => {
  const { tSettings } = useTranslation();
  const { encryptionInfo, isLoading, error, refresh } = useEncryption();

  const testId = dataTestId || 'encryption-status-panel';

  return (
    <Card data-testid={testId}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Shield className="h-5 w-5" aria-hidden="true" />
          {tSettings('encryption')}
        </CardTitle>
        <CardDescription>{tSettings('encryptionDescription')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4" data-testid={`${testId}-content`}>
        {isLoading && (
          <div className="space-y-3" data-testid={`${testId}-loading`}>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        )}

        {error && (
          <Alert variant="destructive" data-testid={`${testId}-error`}>
            <AlertDescription>
              {tSettings('encryptionInfoError')}
            </AlertDescription>
          </Alert>
        )}

        {!isLoading && !error && encryptionInfo && (
          <>
            {/* Encryption Status Badge */}
            <div
              className="flex items-center gap-3"
              data-testid={`${testId}-status-section`}
            >
              {encryptionInfo.isEncrypted ? (
                <>
                  <ShieldCheck
                    className="h-6 w-6 text-success-600"
                    data-testid={`${testId}-icon-encrypted`}
                  />
                  <span
                    className="inline-flex items-center rounded-full bg-success-100 px-3 py-1 text-sm font-medium text-success-800 dark:bg-success-950 dark:text-success-300"
                    data-testid={`${testId}-badge`}
                  >
                    {tSettings('encrypted')}
                  </span>
                </>
              ) : (
                <>
                  <ShieldAlert
                    className="h-6 w-6 text-warning-600"
                    data-testid={`${testId}-icon-unencrypted`}
                  />
                  <span
                    className="inline-flex items-center rounded-full bg-warning-100 px-3 py-1 text-sm font-medium text-warning-800 dark:bg-warning-800/30 dark:text-warning-400"
                    data-testid={`${testId}-badge`}
                  >
                    {tSettings('notEncrypted')}
                  </span>
                </>
              )}
            </div>

            {/* Encryption Method */}
            {encryptionInfo.isEncrypted && encryptionInfo.encryptionMethod && (
              <div
                className="flex items-center justify-between"
                data-testid={`${testId}-method-section`}
              >
                <Label className="text-sm font-medium">
                  {tSettings('encryptionMethod')}
                </Label>
                <span
                  className="text-sm text-muted-foreground"
                  data-testid={`${testId}-method`}
                >
                  {encryptionInfo.encryptionMethod}
                  {encryptionInfo.cipherVersion && (
                    <span className="ml-2 text-xs">
                      (v{encryptionInfo.cipherVersion})
                    </span>
                  )}
                </span>
              </div>
            )}

            {/* Enabled Date */}
            {encryptionInfo.isEncrypted && encryptionInfo.enabledDate && (
              <div
                className="flex items-center justify-between"
                data-testid={`${testId}-date-section`}
              >
                <Label className="text-sm font-medium">
                  {tSettings('encryptionEnabledOn')}
                </Label>
                <span
                  className="text-sm text-muted-foreground"
                  data-testid={`${testId}-date`}
                >
                  {new Date(encryptionInfo.enabledDate).toLocaleDateString()}
                </span>
              </div>
            )}

            {/* Info message */}
            {encryptionInfo.isEncrypted && (
              <p
                className="text-xs text-muted-foreground"
                data-testid={`${testId}-info`}
              >
                {tSettings('encryptionInfoMessage')}
              </p>
            )}

            {/* Warning for unencrypted */}
            {!encryptionInfo.isEncrypted && (
              <div data-testid={`${testId}-warning`}>
                <p className="text-sm text-muted-foreground mb-3">
                  {tSettings('encryptionWarning')}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  disabled
                  data-testid={`${testId}-enable-button`}
                  title={tSettings('encryptionComingSoon')}
                >
                  {tSettings('enableEncryption')}
                </Button>
              </div>
            )}

            {/* Refresh button */}
            <div className="flex gap-2 pt-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={refresh}
                aria-label={tSettings('refresh')}
                data-testid={`${testId}-refresh-button`}
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default EncryptionStatusPanel;
