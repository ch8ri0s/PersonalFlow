// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProvidersPanel — single-mode AI configuration.
 *
 * The user picks exactly one mode (Local SLM / Ollama — plus Cloud when the
 * cloud tier is enabled). The inactive sections collapse into a one-line
 * summary; clicking them expands read-only so users can inspect state without
 * switching. Cloud allows exactly one active provider at a time (Anthropic /
 * OpenAI / Mistral).
 *
 * While `CLOUD_AI_PROVIDERS_ENABLED` is false (src/shared/featureFlags.ts)
 * the Cloud mode option, consent dialog, migration banner, and token-usage
 * card are all hidden; `CloudContent`, `ProviderCard`, and `UsageCard` are
 * retained (not dead code) so re-enabling the flag restores the full cloud UI.
 *
 * Embeddings, entity extraction, and duplicate detection always run on the
 * local Transformers.js SLM regardless of mode — this is a hard invariant
 * enforced server-side (AIProviderManager).
 *
 * State + handlers live in `useAIProvidersPanel`; mode selector / per-mode
 * Card / consent dialog are in `AIProvidersPanel.parts`. This file only
 * composes them.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { CLOUD_AI_PROVIDERS_ENABLED } from '../../../../../shared/featureFlags';
import { Button, Card, CardContent } from '../../../ui';
import { useAIProvidersPanel } from './useAIProvidersPanel';
import {
  AIProviderModeSelector,
  AIProviderSection,
  CloudConsentDialog,
  MODE_OPTIONS,
} from './AIProvidersPanel.parts';
import {
  CloudContent,
  LocalContent,
  OllamaContent,
} from './AIProvidersPanel.sections';
import { UsageCard } from './UsageCard';
import type { AIMode, AIProvidersPanelProps } from './AIProvidersPanel.types';

export type { AIProvidersPanelProps } from './AIProvidersPanel.types';
export { formatBytes } from './AIProvidersPanel.types';

const AIProvidersPanel: React.FC<AIProvidersPanelProps> = ({
  showMessage,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const testIdBase = dataTestId || 'ai-providers-panel';

  const {
    mode,
    cloudProvider,
    cloudConfirmOpen,
    setCloudConfirmOpen,
    modeBannerDismissed,
    expandedInactive,
    providers,
    ollamaRunning,
    ollamaChecking,
    localModelInstalled,
    localModelSize,
    localModelDeletedByUser,
    deleteDialogOpen,
    setDeleteDialogOpen,
    deleting,
    usage,
    hasAnyCloudKey,
    canDeleteLocalModel,
    fallbackProvider,
    download,
    handleRedownload,
    handleModeChange,
    handleCloudConfirm,
    handleCloudConfirmCancel,
    handleCloudProviderChange,
    toggleInactive,
    handleDismissBanner,
    handleKeyChange,
    handleToggleShow,
    handleTestConnection,
    handleSaveKey,
    handleDeleteKey,
    handleDeleteLocalModel,
    handleResetUsage,
    loadOllamaStatus,
  } = useAIProvidersPanel({ showMessage, t });

  const renderSectionBody = (value: AIMode, isActive: boolean) => {
    if (value === 'local') {
      return (
        <LocalContent
          readOnly={!isActive}
          testIdBase={testIdBase}
          t={t}
          localModelInstalled={localModelInstalled}
          localModelSize={localModelSize}
          localModelDeletedByUser={localModelDeletedByUser}
          deleteDialogOpen={deleteDialogOpen}
          setDeleteDialogOpen={setDeleteDialogOpen}
          onDeleteLocalModel={handleDeleteLocalModel}
          canDeleteLocalModel={!!canDeleteLocalModel}
          deleting={deleting}
          fallbackProvider={fallbackProvider}
          onRedownload={handleRedownload}
          download={download}
        />
      );
    }
    if (value === 'cloud') {
      return (
        <CloudContent
          readOnly={!isActive}
          testIdBase={testIdBase}
          t={t}
          cloudProvider={cloudProvider}
          providers={providers}
          onCloudProviderChange={handleCloudProviderChange}
          onKeyChange={handleKeyChange}
          onToggleShow={handleToggleShow}
          onTestConnection={handleTestConnection}
          onSaveKey={handleSaveKey}
          onDeleteKey={handleDeleteKey}
        />
      );
    }
    return (
      <OllamaContent
        readOnly={!isActive}
        testIdBase={testIdBase}
        t={t}
        ollamaRunning={ollamaRunning}
        ollamaChecking={ollamaChecking}
        onRefresh={loadOllamaStatus}
      />
    );
  };

  const showMigrationBanner =
    !modeBannerDismissed && mode === 'local' && hasAnyCloudKey;

  return (
    <div className="space-y-6" data-testid={testIdBase}>
      {showMigrationBanner && (
        <Card
          className="border-blue-500/40 bg-blue-500/5"
          data-testid={`${testIdBase}-migration-banner`}
        >
          <CardContent className="pt-4 flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="font-medium text-sm">
                {t('settings.aiProviders.mode.migrationBanner.title')}
              </div>
              <p className="text-xs text-muted-foreground">
                {t('settings.aiProviders.mode.migrationBanner.body')}
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleDismissBanner}
              data-testid={`${testIdBase}-migration-banner-dismiss`}
            >
              {t('settings.aiProviders.mode.migrationBanner.dismiss')}
            </Button>
          </CardContent>
        </Card>
      )}

      <AIProviderModeSelector
        mode={mode}
        onModeChange={handleModeChange}
        testIdBase={testIdBase}
        t={t}
      />

      {MODE_OPTIONS.map((opt) => {
        const isActive = mode === opt.value;
        const isExpanded = isActive || expandedInactive.has(opt.value);
        return (
          <AIProviderSection
            key={opt.value}
            option={opt}
            isActive={isActive}
            isExpanded={isExpanded}
            onToggleInactive={toggleInactive}
            testIdBase={testIdBase}
            t={t}
          >
            {renderSectionBody(opt.value, isActive)}
          </AIProviderSection>
        );
      })}

      {CLOUD_AI_PROVIDERS_ENABLED && (
        <CloudConsentDialog
          open={cloudConfirmOpen}
          onOpenChange={setCloudConfirmOpen}
          onConfirm={handleCloudConfirm}
          onCancel={handleCloudConfirmCancel}
          testIdBase={testIdBase}
          t={t}
        />
      )}

      {CLOUD_AI_PROVIDERS_ENABLED && mode === 'cloud' && (
        <UsageCard
          usage={usage}
          onReset={handleResetUsage}
          testIdBase={testIdBase}
        />
      )}
    </div>
  );
};

export default AIProvidersPanel;
