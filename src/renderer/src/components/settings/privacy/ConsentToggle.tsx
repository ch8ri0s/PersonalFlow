/**
 * ConsentToggle - Per-integration consent management component
 * Story 6-4: Manage Consent Per Integration (AC #1, #3, #4)
 * Story 6-5: Displays integration data access descriptions inline
 *
 * Displays a toggle per integration with description.
 * Shows data access details before enabling consent.
 * Confirms before disabling (destructive action).
 */
import React, { FC, useState } from 'react';
import { Mail, BookUser, Linkedin, AlertTriangle } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Switch,
  Label,
  Skeleton,
  Alert,
  AlertDescription,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Button,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import {
  useConsent,
  type IntegrationType,
  type IntegrationConsent,
} from '../../../hooks/useConsent';
import IntegrationDataAccess from './IntegrationDataAccess';

/** Integration metadata for display purposes */
interface IntegrationMeta {
  type: IntegrationType;
  icon: React.ReactNode;
  labelKey: string;
  descriptionKey: string;
}

const INTEGRATION_META: IntegrationMeta[] = [
  {
    type: 'gmail',
    icon: <Mail className="h-4 w-4" />,
    labelKey: 'consentGmailLabel',
    descriptionKey: 'consentGmailDescription',
  },
  {
    type: 'mac_contacts',
    icon: <BookUser className="h-4 w-4" />,
    labelKey: 'consentMacContactsLabel',
    descriptionKey: 'consentMacContactsDescription',
  },
  {
    type: 'linkedin',
    icon: <Linkedin className="h-4 w-4" />,
    labelKey: 'consentLinkedInLabel',
    descriptionKey: 'consentLinkedInDescription',
  },
];

/** Row component for a single integration consent toggle */
const IntegrationRow: FC<{
  meta: IntegrationMeta;
  consent: IntegrationConsent | undefined;
  isProcessing: boolean;
  onToggle: (type: IntegrationType, checked: boolean) => void;
  testId: string;
}> = ({ meta, consent, isProcessing, onToggle, testId }) => {
  const { tSettings } = useTranslation();
  const isGranted = consent?.granted === true;

  const formatDate = (dateString: string | null): string => {
    if (!dateString) return '';
    return new Date(dateString).toLocaleString();
  };

  return (
    <div
      className="space-y-2 py-2"
      data-testid={`${testId}-${meta.type}`}
    >
      <div className="flex items-center justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 text-muted-foreground">{meta.icon}</div>
          <div className="space-y-1">
            <Label className="text-sm font-medium">
              {tSettings(meta.labelKey)}
            </Label>
            <p className="text-sm text-muted-foreground">
              {tSettings(meta.descriptionKey)}
            </p>
            {isGranted && consent?.grantedAt && (
              <p className="text-xs text-muted-foreground">
                {tSettings('consentGrantedAt', {
                  date: formatDate(consent.grantedAt),
                })}
              </p>
            )}
          </div>
        </div>
        <Switch
          checked={isGranted}
          onCheckedChange={(checked) => onToggle(meta.type, checked)}
          disabled={isProcessing}
          data-testid={`${testId}-${meta.type}-switch`}
        />
      </div>
      {/* Story 6-5: Show data access descriptions inline */}
      <div className="ml-7">
        <IntegrationDataAccess
          integrationType={meta.type}
          data-testid={`${testId}-${meta.type}-data-access`}
        />
      </div>
    </div>
  );
};

export interface ConsentToggleProps {
  'data-testid'?: string;
}

const ConsentToggle: FC<ConsentToggleProps> = ({
  'data-testid': dataTestId,
}) => {
  const { tSettings, tCommon } = useTranslation();
  const { consents, isLoading, error, grantConsent, revokeConsent } =
    useConsent();
  const [pendingRevoke, setPendingRevoke] = useState<IntegrationType | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const testId = dataTestId || 'consent-toggle';

  const getConsentForType = (type: IntegrationType): IntegrationConsent | undefined =>
    consents.find((c) => c.integrationType === type);

  const handleToggle = async (type: IntegrationType, checked: boolean): Promise<void> => {
    if (!checked) {
      setPendingRevoke(type);
      return;
    }
    setIsProcessing(true);
    try {
      await grantConsent(type);
    } finally {
      setIsProcessing(false);
    }
  };

  const confirmRevoke = async (): Promise<void> => {
    if (!pendingRevoke) return;
    setIsProcessing(true);
    try {
      await revokeConsent(pendingRevoke);
    } finally {
      setIsProcessing(false);
      setPendingRevoke(null);
    }
  };

  return (
    <>
      <Card data-testid={testId}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {tSettings('consentManagement')}
          </CardTitle>
          <CardDescription>
            {tSettings('consentManagementDescription')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4" data-testid={`${testId}-content`}>
          {isLoading && (
            <div className="space-y-3" data-testid={`${testId}-loading`}>
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          )}
          {error && (
            <Alert variant="destructive" data-testid={`${testId}-error`}>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {!isLoading &&
            !error &&
            INTEGRATION_META.map((meta) => (
              <IntegrationRow
                key={meta.type}
                meta={meta}
                consent={getConsentForType(meta.type)}
                isProcessing={isProcessing}
                onToggle={handleToggle}
                testId={testId}
              />
            ))}
        </CardContent>
      </Card>

      {/* Revoke Confirmation Dialog (AC #4) */}
      <Dialog
        open={pendingRevoke !== null}
        onOpenChange={(open) => !open && setPendingRevoke(null)}
      >
        <DialogContent data-testid={`${testId}-revoke-dialog`}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              {tSettings('consentRevokeTitle')}
            </DialogTitle>
            <DialogDescription>
              {tSettings('consentRevokeDescription', {
                integration: pendingRevoke
                  ? tSettings(
                      INTEGRATION_META.find((m) => m.type === pendingRevoke)
                        ?.labelKey || ''
                    )
                  : '',
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setPendingRevoke(null)}
              disabled={isProcessing}
              data-testid={`${testId}-revoke-cancel`}
            >
              {tCommon('cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={confirmRevoke}
              disabled={isProcessing}
              data-testid={`${testId}-revoke-confirm`}
            >
              {isProcessing ? tCommon('processing') : tSettings('consentRevokeConfirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default ConsentToggle;
