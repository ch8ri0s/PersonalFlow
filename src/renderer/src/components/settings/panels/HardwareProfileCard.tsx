// SPDX-License-Identifier: EUPL-1.2
/**
 * HardwareProfileCard — AI Hardware section in Settings (Story 23.0)
 *
 * Displays detected hardware profile, verdict badge, and re-run button.
 */

import React, { FC, useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Monitor, Loader2, RefreshCw, Cpu, ExternalLink } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Badge,
} from '../../../ui';
import {
  type HardwareProfileData,
  transformBackendProfile,
} from '../../../hooks/ai/useHardwareRecommendation';
import { aiClient } from '../../../ipc/clients';

interface HardwareProfileCardProps {
  dataTestId?: string;
}

type HardwareVerdict = 'local-capable' | 'ollama-recommended' | 'ai-limited';

const VERDICT_STYLES: Record<
  HardwareVerdict,
  { variant: 'default' | 'secondary' | 'destructive'; label: string }
> = {
  'local-capable': {
    variant: 'default',
    label: 'hardware.verdictLocalCapable',
  },
  'ollama-recommended': {
    variant: 'secondary',
    label: 'hardware.verdictOllamaRecommended',
  },
  'ai-limited': {
    variant: 'destructive',
    label: 'hardware.verdictAiLimited',
  },
};

interface OllamaStatus {
  installed: boolean;
  running: boolean;
}

const HardwareProfileCard: FC<HardwareProfileCardProps> = ({ dataTestId }) => {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<HardwareProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [rerunning, setRerunning] = useState(false);
  const [rerunError, setRerunError] = useState<string | null>(null);
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus | null>(null);

  const fetchProfile = useCallback(async () => {
    try {
      const result = (await aiClient.getHardwareProfile()) as any;
      if (result?.success && result.data) {
        setProfile(transformBackendProfile(result.data));
      } else {
        setProfile(null);
      }
    } catch {
      // No hardware profile available yet
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchOllamaStatus = useCallback(async () => {
    try {
      const result = (await aiClient.getOllamaStatus()) as any;
      if (result?.success && result.data) {
        setOllamaStatus(result.data);
      }
    } catch {
      // Ignore — Ollama status is optional
    }
  }, []);

  useEffect(() => {
    fetchProfile();
    fetchOllamaStatus();
  }, [fetchProfile, fetchOllamaStatus]);

  const handleRerun = async () => {
    setRerunning(true);
    setRerunError(null);
    try {
      await aiClient.resetHardwareProfile();
      const checkResult = (await aiClient.checkHardware()) as any;
      if (!checkResult?.success) {
        const code = checkResult?.code as string | undefined;
        const errorKey =
          code === 'SERVICE_UNAVAILABLE'
            ? 'hardware.errorServiceUnavailable'
            : code === 'DETECTION_FAILED'
              ? 'hardware.errorDetectionFailed'
              : code === 'PERSIST_FAILED'
                ? 'hardware.errorPersistFailed'
                : code === 'RATE_LIMITED'
                  ? 'hardware.errorRateLimited'
                  : 'hardware.rerunError';
        setRerunError(errorKey);
      }
      await fetchProfile();
      await fetchOllamaStatus();
    } catch {
      setRerunError('hardware.rerunError');
      // Re-fetch to show current state (may be null after reset)
      await fetchProfile();
    } finally {
      setRerunning(false);
    }
  };

  const verdictConfig = profile ? VERDICT_STYLES[profile.verdict] : null;
  const testId = dataTestId
    ? `${dataTestId}-hardware-card`
    : 'ai-settings-hardware-card';

  return (
    <Card data-testid={testId}>
      <CardHeader>
        <CardTitle className="text-sm font-medium text-foreground flex items-center gap-2">
          <Monitor className="h-5 w-5" aria-hidden="true" />
          {t('hardware.settingsTitle')}
        </CardTitle>
        <CardDescription className="text-xs">
          {t('hardware.settingsDescription')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {t('hardware.loading')}
          </div>
        ) : profile ? (
          <HardwareDetails
            profile={profile}
            verdictConfig={verdictConfig}
            rerunning={rerunning}
            rerunError={rerunError}
            ollamaStatus={ollamaStatus}
            onRerun={handleRerun}
          />
        ) : (
          <NoProfileView
            rerunning={rerunning}
            rerunError={rerunError}
            onRerun={handleRerun}
          />
        )}
      </CardContent>
    </Card>
  );
};

/* ─── Sub-components ─── */

interface HardwareDetailsProps {
  profile: HardwareProfileData;
  verdictConfig: {
    variant: 'default' | 'secondary' | 'destructive';
    label: string;
  } | null;
  rerunning: boolean;
  rerunError: string | null;
  ollamaStatus: OllamaStatus | null;
  onRerun: () => void;
}

const HardwareDetails: FC<HardwareDetailsProps> = ({
  profile,
  verdictConfig,
  rerunning,
  rerunError,
  ollamaStatus,
  onRerun,
}) => {
  const { t } = useTranslation();

  return (
    <>
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">{t('hardware.verdict')}</span>
        <Badge
          variant={verdictConfig?.variant ?? 'secondary'}
          data-testid="hardware-verdict-badge"
        >
          {verdictConfig ? t(verdictConfig.label) : profile.verdict}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-3 text-sm">
        <HardwareInfoCell
          label={t('hardware.ram')}
          value={`${profile.totalRamGb} GB`}
        />
        <HardwareInfoCell label={t('hardware.cpu')} value={profile.cpuArch} />
        <HardwareInfoCell
          label={t('hardware.gpu')}
          value={
            profile.gpu?.available
              ? (profile.gpu.device ??
                profile.gpu.vendor ??
                t('hardware.detected'))
              : t('hardware.notDetected')
          }
        />
        <HardwareInfoCell
          label={t('hardware.platform')}
          value={profile.platform}
        />
      </div>

      {ollamaStatus && (
        <HardwareInfoCell
          label={t('hardware.ollamaStatus')}
          value={
            ollamaStatus.running
              ? t('hardware.ollamaRunning')
              : t('hardware.ollamaNotDetected')
          }
        />
      )}

      <p className="text-xs text-muted-foreground">{profile.verdictReason}</p>

      {rerunError && (
        <p
          className="text-xs text-destructive"
          data-testid="hardware-rerun-error"
        >
          {t(rerunError)}
        </p>
      )}

      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
            void window.kg
              .invoke('system:openExternal', {
                url: 'https://www.canirun.ai/model/gemma3-1b',
              })
              .catch(() => {});
          }}
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
          title={t('hardware.canirunTooltip')}
          aria-label={t('hardware.canirunTooltip') + ' (opens in browser)'}
          data-testid="hardware-canirun-link"
        >
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
          {t('hardware.canirunLink')}
        </button>
        <Button
          variant="outline"
          size="sm"
          onClick={onRerun}
          disabled={rerunning}
          data-testid="hardware-rerun-button"
        >
          {rerunning ? (
            <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden="true" />
          ) : (
            <RefreshCw className="h-4 w-4 mr-2" aria-hidden="true" />
          )}
          {t('hardware.rerunCheck')}
        </Button>
      </div>
    </>
  );
};

const HardwareInfoCell: FC<{ label: string; value: string }> = ({
  label,
  value,
}) => (
  <div className="flex items-center justify-between p-2 rounded-md bg-muted/50">
    <span className="text-xs text-muted-foreground">{label}</span>
    <span className="text-xs font-medium">{value}</span>
  </div>
);

interface NoProfileViewProps {
  rerunning: boolean;
  rerunError: string | null;
  onRerun: () => void;
}

const NoProfileView: FC<NoProfileViewProps> = ({
  rerunning,
  rerunError,
  onRerun,
}) => {
  const { t } = useTranslation();

  return (
    <div className="text-sm text-muted-foreground">
      <p>{t('hardware.noProfile')}</p>
      {rerunError && (
        <p
          className="text-xs text-destructive mt-1"
          data-testid="hardware-rerun-error"
        >
          {t(rerunError)}
        </p>
      )}
      <div className="flex justify-end mt-2">
        <Button
          variant="outline"
          size="sm"
          onClick={onRerun}
          disabled={rerunning}
          data-testid="hardware-run-button"
        >
          {rerunning ? (
            <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden="true" />
          ) : (
            <Cpu className="h-4 w-4 mr-2" aria-hidden="true" />
          )}
          {t('hardware.runCheck')}
        </Button>
      </div>
    </div>
  );
};

export default HardwareProfileCard;
