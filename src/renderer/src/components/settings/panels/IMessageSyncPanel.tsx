// SPDX-License-Identifier: EUPL-1.2
/**
 * iMessage Sync Panel (Mobile sync Phase 1).
 *
 * Self-contained settings panel that surfaces new contacts discovered in the
 * local macOS Messages history. Shows Full Disk Access status, a "Sync now"
 * action, an auto-sync toggle, and a review queue where each discovered handle
 * can be accepted (creates a Contact) or ignored (suppressed on future syncs).
 *
 * macOS-only — the parent only renders this when the iMessage integration is
 * available. All copy is translated; icon-only buttons carry aria-labels.
 */
import React, { useEffect } from 'react';
import {
  MessageCircle,
  RefreshCw,
  Check,
  X,
  ShieldAlert,
  Mail,
  Phone,
} from 'lucide-react';
import { Button, Badge, Switch, Separator } from '../../../ui';
import { useTranslation } from '../../../hooks';
import { useIMessageSync } from '../../../hooks/integrations/useIMessageSync';

export const IMessageSyncPanel: React.FC = () => {
  const { t } = useTranslation();
  const {
    status,
    suggestions,
    loading,
    syncing,
    error,
    refreshStatus,
    refreshSuggestions,
    sync,
    accept,
    ignore,
    setAutoSync,
    openSettings,
  } = useIMessageSync();

  useEffect(() => {
    void refreshStatus();
    void refreshSuggestions();
  }, [refreshStatus, refreshSuggestions]);

  const connected = status?.connected ?? false;

  return (
    <div className="space-y-4" data-testid="imessage-sync-panel">
      <div className="flex items-center gap-2">
        <MessageCircle className="h-5 w-5 text-primary" aria-hidden="true" />
        <h4 className="text-sm font-medium text-foreground">
          {t('settings.integrations.imessage.title')}
        </h4>
        {typeof status?.pendingCount === 'number' && status.pendingCount > 0 && (
          <Badge variant="secondary" data-testid="imessage-pending-badge">
            {t('settings.integrations.imessage.pendingCount', {
              count: status.pendingCount,
            })}
          </Badge>
        )}
      </div>

      <p className="text-sm text-muted-foreground">
        {t('settings.integrations.imessage.description')}
      </p>

      {/* Permission prompt when Full Disk Access is missing */}
      {!connected && (
        <div
          className="flex items-start gap-3 rounded-md border border-warning-300 bg-warning-50 p-3"
          data-testid="imessage-permission-prompt"
        >
          <ShieldAlert
            className="h-4 w-4 text-warning-600 mt-0.5 shrink-0"
            aria-hidden="true"
          />
          <div className="space-y-2">
            <p className="text-sm text-foreground">
              {status?.reason ?? t('settings.integrations.imessage.permissionNeeded')}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void openSettings()}
              data-testid="imessage-open-settings-button"
            >
              {t('settings.integrations.imessage.openFullDiskAccess')}
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between">
        <Button
          variant="default"
          size="sm"
          onClick={() => void sync()}
          disabled={!connected || syncing}
          data-testid="imessage-sync-button"
        >
          <RefreshCw
            className={`h-4 w-4 mr-1.5 ${syncing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {syncing
            ? t('settings.integrations.imessage.syncing')
            : t('settings.integrations.imessage.syncNow')}
        </Button>

        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>{t('settings.integrations.imessage.autoSync')}</span>
          <Switch
            disabled={!connected}
            onCheckedChange={(checked) => void setAutoSync(checked)}
            aria-label={t('settings.integrations.imessage.autoSync')}
          />
        </label>
      </div>

      <Separator />

      {/* Review queue */}
      <div data-testid="imessage-suggestions">
        <h5 className="text-sm font-medium text-foreground mb-2">
          {t('settings.integrations.imessage.newContacts')}
        </h5>

        {loading && (
          <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
        )}

        {!loading && suggestions.length === 0 && (
          <p
            className="text-sm text-muted-foreground"
            data-testid="imessage-empty"
          >
            {t('settings.integrations.imessage.noNewContacts')}
          </p>
        )}

        <ul className="space-y-2">
          {suggestions.map((s) => (
            <li
              key={s.id}
              className="flex items-center justify-between rounded-md border border-border p-2"
              data-testid="imessage-suggestion-row"
            >
              <div className="flex items-center gap-2 min-w-0">
                {s.identifierKind === 'email' ? (
                  <Mail
                    className="h-4 w-4 text-muted-foreground shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <Phone
                    className="h-4 w-4 text-muted-foreground shrink-0"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0">
                  <p className="text-sm text-foreground truncate">
                    {s.displayName || s.normalizedIdentifier}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {s.normalizedIdentifier}
                    {s.messageCount > 0 &&
                      ` · ${t('settings.integrations.imessage.messageCount', {
                        count: s.messageCount,
                      })}`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void accept(s.id)}
                  aria-label={t('settings.integrations.imessage.acceptAria', {
                    name: s.displayName || s.normalizedIdentifier,
                  })}
                  data-testid="imessage-accept-button"
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void ignore(s.id)}
                  aria-label={t('settings.integrations.imessage.ignoreAria', {
                    name: s.displayName || s.normalizedIdentifier,
                  })}
                  data-testid="imessage-ignore-button"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default IMessageSyncPanel;
