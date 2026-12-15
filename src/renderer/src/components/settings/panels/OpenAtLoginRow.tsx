// SPDX-License-Identifier: EUPL-1.2
/**
 * "Open at login" (Settings → General, Application Settings card).
 *
 * The operating system holds the state, so the row reads it on mount and,
 * after each change, shows what the OS answered rather than what was asked.
 * It renders nothing where the OS cannot start PersonalFLOW at login (Linux,
 * an unpackaged build) or when the state could not be read.
 */
import { FC, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Separator, Switch } from '../../../ui';
import SettingsRow from '../components/SettingsRow';
import { settingsClient } from '../../../ipc/clients';
import type { OpenAtLoginState } from '../../../ipc/operations/settingsOperations';

export interface OpenAtLoginRowProps {
  testId: (suffix: string) => string;
}

export const OpenAtLoginRow: FC<OpenAtLoginRowProps> = ({ testId }) => {
  const { t } = useTranslation();
  const descriptionId = useId();
  const approvalId = useId();
  const [state, setState] = useState<OpenAtLoginState | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // Synchronous re-entry guard: a double click lands before state updates.
  const inFlightRef = useRef(false);

  useEffect(() => {
    let mounted = true;
    settingsClient
      .getOpenAtLogin()
      .then((result) => {
        if (mounted && result?.success && result.data) setState(result.data);
      })
      .catch(() => {
        // Unreadable: the row stays hidden rather than showing a guess.
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleChange = useCallback(async (enabled: boolean) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setSaving(true);
    setFailed(false);
    try {
      const result = await settingsClient.setOpenAtLogin({ enabled });
      if (result?.success && result.data) {
        setState(result.data);
        // The OS can refuse: the switch shows its answer, and we say so.
        setFailed(result.data.enabled !== enabled);
      } else {
        setFailed(true);
      }
    } catch {
      setFailed(true);
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  }, []);

  if (!state?.supported) return null;

  return (
    <>
      <Separator />
      <SettingsRow
        label={t('settings.openAtLogin.label')}
        description={t('settings.openAtLogin.description')}
        descriptionId={descriptionId}
        data-testid={testId('open-at-login-row')}
      >
        <Switch
          checked={state.enabled}
          onCheckedChange={(checked) => void handleChange(checked)}
          disabled={saving}
          aria-label={t('settings.openAtLogin.label')}
          aria-describedby={
            state.requires_approval
              ? `${descriptionId} ${approvalId}`
              : descriptionId
          }
          data-testid={testId('open-at-login-switch')}
        />
      </SettingsRow>
      {state.requires_approval && (
        <p
          id={approvalId}
          className="text-sm text-muted-foreground"
          data-testid={testId('open-at-login-approval')}
        >
          {t('settings.openAtLogin.requiresApproval')}
        </p>
      )}
      <p
        role="status"
        aria-live="polite"
        className={
          failed ? 'text-sm text-error-600 dark:text-error-300' : 'sr-only'
        }
        data-testid={testId('open-at-login-status')}
      >
        {failed ? t('settings.openAtLogin.updateFailed') : null}
      </p>
    </>
  );
};

export default OpenAtLoginRow;
