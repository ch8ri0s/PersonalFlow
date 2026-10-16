// SPDX-License-Identifier: EUPL-1.2
import React, { FC } from 'react';
import { AlertTriangle, ChevronRight, HelpCircle, Loader2 } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../ui';
import { IntegrationService } from '../types';
import { useTranslation } from '../../../hooks';
import { formatRelativeTime } from '../../../utils/dateFormatters';
import LinkedInExtensionCard from './LinkedInExtensionCard';
import { CONSENT_UNAVAILABLE_CODE } from '../../../../../services/kg/privacy/consentInterlock';

type TFn = (key: string, options?: Record<string, unknown>) => string;

const buildStatusLine = ({
  status,
  name,
  t,
  tCompanies,
  tSettings,
}: {
  status: IntegrationService['status'];
  name: string;
  t: TFn;
  tCompanies: TFn;
  tSettings: TFn;
}): string => {
  if (status.connected) {
    return status.email
      ? tCompanies('connectedAs', { email: status.email })
      : tSettings('connected');
  }
  if (status.error) {
    return t('common.errorWithMessage', { message: status.error });
  }
  return tCompanies('notConnectedTo', { name });
};

const buildMacContactsStatusLine = ({
  status,
  isPreImport,
  t,
}: {
  status: IntegrationService['status'];
  isPreImport: boolean;
  t: TFn;
}): string => {
  if (isPreImport) {
    return t('settings.integrations.macContacts.contactsAvailable', {
      count: status.contactCount ?? 0,
    });
  }
  if (status.lastImportAt) {
    return t('settings.integrations.macContacts.lastImport', {
      time: formatRelativeTime(status.lastImportAt),
    });
  }
  return t('settings.integrations.macContacts.lastSyncOp', {
    time: formatRelativeTime(status.lastSync?.toISOString() ?? ''),
  });
};

const ComingSoonCard: FC<{ service: IntegrationService }> = ({ service }) => {
  const { tCompanies, tCommon } = useTranslation();
  const { name, description, icon: Icon } = service;
  return (
    <Card className="opacity-60">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Icon className="h-5 w-5" aria-hidden="true" />
          {name}
          <Badge variant="outline" className="ml-auto">
            {tCommon('comingSoon')}
          </Badge>
        </CardTitle>
        <CardDescription className="text-xs">{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="text-center py-8">
          <Icon
            className="h-16 w-16 mx-auto text-muted-foreground mb-4"
            aria-hidden="true"
          />
          <p className="text-lg font-medium text-muted-foreground mb-2">
            {tCommon('comingSoon')}
          </p>
          <p className="text-sm text-muted-foreground">
            {tCompanies('integrationComingSoon', { name })}
          </p>
        </div>
      </CardContent>
    </Card>
  );
};

/**
 * The card is the one surface that can prove a withdrawal (the consent record
 * carries a revocation stamp), so only it says "withdrawn"; absent consent
 * gets the neutral "missing or no longer given" copy.
 */
function consentBlockedMessageKey(
  status: IntegrationService['status']
): string {
  if (status.consentBlockReason === CONSENT_UNAVAILABLE_CODE) {
    return 'integrations.consentUnavailableMessage';
  }
  return status.consentWithdrawn
    ? 'integrations.consentWithdrawnMessage'
    : 'integrations.consentRequiredMessage';
}

const ConnectedIntegrationButton: FC<{
  service: IntegrationService;
  statusLine: string;
  lastSyncLine: string | null;
  consentLine: string | null;
  onViewDetails: (
    service: IntegrationService,
    target?: 'details' | 'consent'
  ) => void;
}> = ({ service, statusLine, lastSyncLine, consentLine, onViewDetails }) => {
  const { t, tCompanies, tSettings } = useTranslation();
  const { id, name, description, icon: Icon, status } = service;
  const consentBlocked = status.consentBlocked === true;

  const macContactsIsPreImport =
    id === 'macContacts' && !status.lastImportAt && !status.lastSync;

  const macContactsStatusLine =
    id === 'macContacts'
      ? buildMacContactsStatusLine({
          status,
          isPreImport: macContactsIsPreImport,
          t,
        })
      : null;

  const macContactsStats =
    id === 'macContacts' && !macContactsIsPreImport && status.lastImportStats
      ? status.lastImportStats
      : null;

  return (
    <button
      type="button"
      className="flex items-center justify-between w-full p-3 border rounded-lg cursor-pointer bg-transparent text-left transition-colors hover:bg-accent/50 hover:border-accent-foreground/20 group"
      onClick={() => onViewDetails(service)}
      aria-label={
        consentBlocked
          ? `${tCompanies('viewDetails')}: ${name}. ${tSettings('integrations.consentBlockedLabel')}`
          : tCompanies('viewDetails') + ': ' + name
      }
      data-testid={`${id}-view-details-trigger`}
    >
      <div className="flex items-center gap-3">
        <Icon className="h-8 w-8 text-foreground shrink-0" aria-hidden="true" />
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="text-foreground font-medium">{name}</h4>
            <Badge className="btn-action" data-testid={`${id}-status-badge`}>
              {tSettings('connected')}
            </Badge>
            {consentBlocked && (
              <Badge
                variant="secondary"
                data-testid={`${id}-consent-blocked-badge`}
              >
                {tSettings('integrations.consentBlockedLabel')}
              </Badge>
            )}
          </div>
          {consentBlocked && (
            <p
              className="text-sm text-muted-foreground mt-1"
              data-testid={`${id}-consent-blocked-message`}
            >
              {tSettings(consentBlockedMessageKey(status))}
            </p>
          )}
          {macContactsStatusLine ? (
            <>
              <p className="text-sm text-muted-foreground mt-1">
                {macContactsStatusLine}
              </p>
              {macContactsStats && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  {macContactsStats.created}{' '}
                  {t('settings.integrations.macContacts.created')}
                  {' · '}
                  {macContactsStats.updated}{' '}
                  {t('settings.integrations.macContacts.matched')}
                  {macContactsStats.conflicts > 0 && (
                    <>
                      {' · '}
                      <span className="text-warning-600">
                        <AlertTriangle
                          className="inline h-3 w-3 mr-0.5"
                          aria-hidden="true"
                        />
                        {macContactsStats.conflicts}{' '}
                        {t('settings.integrations.macContacts.toReview')}
                      </span>
                    </>
                  )}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{description}</p>
              <p className="text-xs text-muted-foreground mt-1">{statusLine}</p>
              {lastSyncLine && (
                <p className="text-xs text-muted-foreground">{lastSyncLine}</p>
              )}
              {consentLine && (
                <p className="text-xs text-muted-foreground">{consentLine}</p>
              )}
            </>
          )}
        </div>
      </div>
      <ChevronRight
        className="h-5 w-5 text-muted-foreground shrink-0 transition-transform group-hover:translate-x-0.5"
        aria-hidden="true"
      />
    </button>
  );
};

const IntegrationCard: FC<{
  service: IntegrationService;
  onConnect: (serviceId: string) => void;
  onViewDetails: (
    service: IntegrationService,
    target?: 'details' | 'consent'
  ) => void;
}> = ({ service, onConnect, onViewDetails }) => {
  const { t, tCompanies, tSettings } = useTranslation();
  const {
    id,
    name,
    description,
    icon: Icon,
    status,
    isLoading,
    comingSoon,
  } = service;

  if (id === 'linkedin') {
    return <LinkedInExtensionCard service={service} />;
  }

  if (comingSoon) {
    return <ComingSoonCard service={service} />;
  }

  const statusLine = buildStatusLine({
    status,
    name,
    t,
    tCompanies,
    tSettings,
  });

  const lastSyncLine =
    status.connected && status.lastSync
      ? tCompanies('lastSyncTime', { date: status.lastSync.toLocaleString() })
      : null;

  const consentLine =
    status.connected && status.lastSync && id === 'macContacts'
      ? tCompanies('accessGranted', { date: status.lastSync.toLocaleString() })
      : null;

  if (status.connected) {
    // Story 62.6 AC3/AC9 — affordance is a SIBLING of ConnectedIntegrationButton,
    // never nested inside its root <button>. Distinct test id: e2e treats
    // `${id}-integration-card` as the DISCONNECTED card and asserts it is gone
    // after a connect (SettingsPage.getIntegrationCard).
    return (
      <div className="space-y-2" data-testid={`${id}-connected-card`}>
        <ConnectedIntegrationButton
          service={service}
          statusLine={statusLine}
          lastSyncLine={lastSyncLine}
          consentLine={consentLine}
          onViewDetails={onViewDetails}
        />
        {status.consentBlocked && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="px-3"
            onClick={() => onViewDetails(service, 'consent')}
            aria-label={tSettings('integrations.manageConsentAria', { name })}
            data-testid={`${id}-manage-consent`}
          >
            {tSettings('integrations.manageConsent')}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div
      className="flex items-center justify-between p-3 border rounded-lg"
      data-testid={`${id}-integration-card`}
    >
      <div className="flex items-center gap-3">
        <Icon className="h-8 w-8 text-foreground shrink-0" aria-hidden="true" />
        <div className="text-left">
          <h4 className="text-foreground font-medium">{name}</h4>
          <p className="text-sm text-muted-foreground">{description}</p>
          <p className="text-xs text-muted-foreground mt-1">{statusLine}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button
          onClick={() => onConnect(id)}
          variant="outline"
          size="sm"
          disabled={isLoading}
          className="border-action text-action hover:bg-action-accent"
          aria-label={tCompanies('connectTo', { name })}
          data-testid={`${id}-connect-button`}
        >
          {isLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
              {tCompanies('connecting')}
            </>
          ) : (
            tSettings('connect')
          )}
        </Button>
        {id === 'gmail' && (
          <Button
            onClick={() =>
              globalThis.open(
                'https://www.personalflow.ai/alpha/help/gmail-connection',
                '_blank',
                'noopener,noreferrer'
              )
            }
            variant="ghost"
            size="icon"
            aria-label={tSettings('gmailHelp')}
            data-testid="gmail-help-link"
          >
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
};

export default IntegrationCard;
