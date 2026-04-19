// SPDX-License-Identifier: EUPL-1.2
import { FC } from 'react';
import { useTranslation } from 'react-i18next';
import { GitMerge } from 'lucide-react';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Separator,
} from '../../../ui';
import { DEFAULT_DEDUP_CONFIG } from '../../../../../types/deduplicationConfig';
import { ThresholdBar, WeightRow } from './AISettingsPanel.parts';

export interface DeduplicationStatsPanelProps {
  dataTestId?: string;
}

const DeduplicationStatsPanel: FC<DeduplicationStatsPanelProps> = ({
  dataTestId,
}) => {
  const { t } = useTranslation();

  const config = DEFAULT_DEDUP_CONFIG;
  const { thresholds, contactWeights, companyWeights, similarity, embedding } =
    config;

  return (
    <Card
      data-testid={
        dataTestId
          ? `${dataTestId}-dedup-stats-card`
          : 'ai-settings-panel-dedup-stats-card'
      }
    >
      <CardHeader>
        <CardTitle className="text-sm font-medium text-foreground flex items-center gap-2">
          <GitMerge className="h-5 w-5" aria-hidden="true" />
          {t('aiSettings.deduplicationStats')}
        </CardTitle>
        <CardDescription className="text-xs">
          {t('aiSettings.deduplicationStatsDescription')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Thresholds */}
        <div className="space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('aiSettings.thresholds')}
          </h4>
          <ThresholdBar
            label={t('aiSettings.autoMergeThreshold')}
            description={t('aiSettings.autoMergeDescription')}
            value={thresholds.autoMerge}
            variant="success"
            dataTestId="dedup-threshold-auto-merge"
          />
          <ThresholdBar
            label={t('aiSettings.reviewThreshold')}
            description={t('aiSettings.reviewThresholdDescription')}
            value={thresholds.reviewThreshold}
            variant="warning"
            dataTestId="dedup-threshold-review"
          />
          <ThresholdBar
            label={t('aiSettings.noMatchThreshold')}
            description={t('aiSettings.noMatchDescription')}
            value={thresholds.noMatch}
            variant="muted"
            dataTestId="dedup-threshold-no-match"
          />
        </div>

        <Separator />

        {/* Field Weights */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Contact Weights */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('aiSettings.contactWeights')}
            </h4>
            <WeightRow
              label={t('aiSettings.weightEmail')}
              value={contactWeights.email}
            />
            <WeightRow
              label={t('aiSettings.weightPhone')}
              value={contactWeights.phone}
            />
            <WeightRow
              label={t('aiSettings.weightFullName')}
              value={contactWeights.fullName}
            />
            <WeightRow
              label={t('aiSettings.weightCompany')}
              value={contactWeights.company}
            />
            <WeightRow
              label={t('aiSettings.weightAddress')}
              value={contactWeights.address}
            />
          </div>

          {/* Company Weights */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('aiSettings.companyWeights')}
            </h4>
            <WeightRow
              label={t('aiSettings.weightUid')}
              value={companyWeights.uid}
            />
            <WeightRow
              label={t('aiSettings.weightDomain')}
              value={companyWeights.domain}
            />
            <WeightRow
              label={t('aiSettings.weightName')}
              value={companyWeights.name}
            />
            <WeightRow
              label={t('aiSettings.weightAddress')}
              value={companyWeights.address}
            />
            <WeightRow
              label={t('aiSettings.weightPhone')}
              value={companyWeights.phone}
            />
          </div>
        </div>

        <Separator />

        {/* Pipeline Configuration */}
        <div className="space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('aiSettings.pipelineConfig')}
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between p-2 rounded-md bg-muted/50">
              <span className="text-xs text-muted-foreground">
                {t('aiSettings.nameAlgorithm')}
              </span>
              <Badge variant="secondary" className="text-xs">
                {similarity.nameAlgorithm.replaceAll('_', '-')}
              </Badge>
            </div>
            <div className="flex items-center justify-between p-2 rounded-md bg-muted/50">
              <span className="text-xs text-muted-foreground">
                {t('aiSettings.phoneticMatching')}
              </span>
              <Badge
                variant={similarity.usePhoneticMatching ? 'default' : 'outline'}
                className="text-xs"
              >
                {similarity.usePhoneticMatching
                  ? t('aiSettings.enabled')
                  : t('aiSettings.disabled')}
              </Badge>
            </div>
            <div className="flex items-center justify-between p-2 rounded-md bg-muted/50">
              <span className="text-xs text-muted-foreground">
                {t('aiSettings.embeddingModel')}
              </span>
              <Badge variant="secondary" className="text-xs">
                {embedding.model}
              </Badge>
            </div>
            <div className="flex items-center justify-between p-2 rounded-md bg-muted/50">
              <span className="text-xs text-muted-foreground">
                {t('aiSettings.embeddingSimilarity')}
              </span>
              <Badge variant="outline" className="text-xs">
                {embedding.similarityThreshold}
              </Badge>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default DeduplicationStatsPanel;
