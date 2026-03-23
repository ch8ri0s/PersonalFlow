// SPDX-License-Identifier: EUPL-1.2
/**
 * PrivacyCommitments - Privacy commitment statements and network allowlist
 * Story 6-11: No Third-Party Data Transmission
 *
 * Displays explicit privacy commitments and the network allowlist
 * so users can verify no unauthorized domains are contacted.
 */
import React, { FC } from 'react';
import { ShieldCheck, Globe, Lock, ExternalLink } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Alert,
  AlertDescription,
  Badge,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import { useNetworkAllowlist } from '../../../hooks/privacy/useNetworkAllowlist';
import type { AllowedDomainFrontend } from '../../../hooks/privacy/useNetworkAllowlist';

/** Commitment item display */
const CommitmentItem: FC<{ title: string; description: string }> = ({
  title,
  description,
}) => (
  <div className="flex items-start gap-3 py-2">
    <ShieldCheck
      className="h-5 w-5 text-success-600 mt-0.5 shrink-0"
      aria-hidden="true"
    />
    <div>
      <p className="text-sm font-medium">{title}</p>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
  </div>
);

/** Category badge for allowed domains */
const CategoryBadge: FC<{ category: AllowedDomainFrontend['category'] }> = ({
  category,
}) => {
  const { tSettings } = useTranslation();
  const variants: Record<string, 'default' | 'secondary' | 'outline'> = {
    integration: 'default',
    update: 'secondary',
    local: 'outline',
  };
  const labels: Record<string, string> = {
    integration: tSettings('privacy.commitments.categoryIntegration'),
    update: tSettings('privacy.commitments.categoryUpdate'),
    local: tSettings('privacy.commitments.categoryLocal'),
  };

  return <Badge variant={variants[category]}>{labels[category]}</Badge>;
};

/** Single allowed domain row */
const AllowedDomainRow: FC<{ entry: AllowedDomainFrontend }> = ({ entry }) => {
  const { tSettings } = useTranslation();
  return (
    <div
      className="flex items-center justify-between py-2 border-b last:border-b-0"
      data-testid={`allowlist-domain-${entry.domain}`}
    >
      <div className="flex items-center gap-2">
        <Globe
          className="h-4 w-4 text-muted-foreground shrink-0"
          aria-hidden="true"
        />
        <div>
          <code className="text-sm font-mono">{entry.domain}</code>
          <p className="text-xs text-muted-foreground">
            {tSettings(entry.purposeKey)}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <CategoryBadge category={entry.category} />
        {entry.requiresConsent && (
          <Badge variant="outline" className="text-xs">
            <Lock className="h-3 w-3 mr-1" aria-hidden="true" />
            {tSettings('privacy.commitments.requiresConsent')}
          </Badge>
        )}
      </div>
    </div>
  );
};

const PrivacyCommitments: FC = () => {
  const { tSettings } = useTranslation();
  const { domains, loading } = useNetworkAllowlist();

  return (
    <Card data-testid="privacy-commitments">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          {tSettings('privacy.commitments.title')}
        </CardTitle>
        <CardDescription>
          {tSettings('privacy.commitments.description')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Commitment statements */}
        <div className="space-y-1" data-testid="privacy-commitment-statements">
          <CommitmentItem
            title={tSettings('privacy.commitments.noDataSold')}
            description={tSettings('privacy.commitments.noDataSoldDesc')}
          />
          <CommitmentItem
            title={tSettings('privacy.commitments.noAdNetworks')}
            description={tSettings('privacy.commitments.noAdNetworksDesc')}
          />
          <CommitmentItem
            title={tSettings('privacy.commitments.noProfiling')}
            description={tSettings('privacy.commitments.noProfilingDesc')}
          />
          <CommitmentItem
            title={tSettings('privacy.commitments.noThirdPartySharing')}
            description={tSettings(
              'privacy.commitments.noThirdPartySharingDesc'
            )}
          />
        </div>

        {/* Network allowlist */}
        <div className="border-t pt-4" data-testid="network-allowlist-section">
          <h4 className="text-sm font-medium mb-2 flex items-center gap-2">
            <Globe className="h-4 w-4" aria-hidden="true" />
            {tSettings('privacy.commitments.networkAllowlistTitle')}
          </h4>
          <p className="text-sm text-muted-foreground mb-3">
            {tSettings('privacy.commitments.networkAllowlistDesc')}
          </p>

          {loading ? (
            <p className="text-sm text-muted-foreground">
              {tSettings('privacy.commitments.loading')}
            </p>
          ) : (
            <div
              className="border rounded-md p-3"
              data-testid="network-allowlist"
            >
              {domains.map((entry) => (
                <AllowedDomainRow key={entry.domain} entry={entry} />
              ))}
            </div>
          )}
        </div>

        {/* Privacy policy link */}
        <Alert>
          <ExternalLink className="h-4 w-4" />
          <AlertDescription className="text-sm">
            {tSettings('privacy.commitments.privacyPolicyLink')}
          </AlertDescription>
        </Alert>
      </CardContent>
    </Card>
  );
};

export default PrivacyCommitments;
