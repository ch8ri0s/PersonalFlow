// SPDX-License-Identifier: EUPL-1.2
/**
 * Presentational subcomponents for AIProvidersPanel.
 * Each `*Content` renders the body of a mode section in either editable
 * (active mode) or read-only (inactive, expanded by user click) form.
 */

import React from 'react';
import {
  Loader2,
  Download,
  CheckCircle2,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import type { TFunction } from 'i18next';
import {
  Badge,
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../ui';
import DeleteLocalModelDialog from './DeleteLocalModelDialog';
import type { ProviderName, ProviderState } from './AIProvidersPanel.types';
import {
  PROVIDER_LABELS,
  ALL_PROVIDERS,
  formatBytes,
} from './AIProvidersPanel.types';
import { ProviderCard } from './ProviderCard';

export interface DownloadProgressState {
  /** Currently downloading (either auto on first mount or user-initiated re-download). */
  active: boolean;
  /** 0–100 aggregated across files, or null before the first progress event arrives. */
  percent: number | null;
  /** Bytes received so far across files (when available). */
  loaded?: number;
  /** Total bytes expected across files (when available). */
  total?: number;
  /** Most recently downloaded file name, for status messaging. */
  currentFile?: string;
  /** Error message if the download failed. */
  error?: string;
}

export interface LocalContentProps {
  readOnly: boolean;
  testIdBase: string;
  t: TFunction;
  localModelInstalled: boolean;
  localModelSize: number;
  /** True when the user explicitly deleted the model (distinguishes from "never installed"). */
  localModelDeletedByUser: boolean;
  deleteDialogOpen: boolean;
  setDeleteDialogOpen: (open: boolean) => void;
  onDeleteLocalModel: () => void;
  canDeleteLocalModel: boolean;
  deleting: boolean;
  fallbackProvider: string;
  onRedownload: () => void;
  download: DownloadProgressState;
}

export const LocalContent: React.FC<LocalContentProps> = ({
  readOnly,
  testIdBase,
  t,
  localModelInstalled,
  localModelSize,
  localModelDeletedByUser,
  deleteDialogOpen,
  setDeleteDialogOpen,
  onDeleteLocalModel,
  canDeleteLocalModel,
  deleting,
  fallbackProvider,
  onRedownload,
  download,
}) => (
  <div className="space-y-4">
    {!localModelInstalled && !readOnly && localModelDeletedByUser && (
      <div
        className="flex items-start gap-2 rounded-md border border-yellow-500/40 bg-yellow-500/10 p-3 text-sm"
        data-testid={`${testIdBase}-slm-missing-warning`}
      >
        <AlertTriangle
          className="h-4 w-4 mt-0.5 shrink-0 text-yellow-600"
          aria-hidden="true"
        />
        <span>{t('settings.aiProviders.mode.local.slmMissingWarning')}</span>
      </div>
    )}
    <div className="flex items-center justify-between">
      <div className="space-y-1 text-sm">
        <div>
          <span className="text-muted-foreground">
            {t('settings.aiProviders.localModel.modelId')}:
          </span>{' '}
          <span className="font-medium">onnx-community/gemma-3-1b-it-ONNX</span>
        </div>
        {localModelSize > 0 && (
          <div>
            <span className="text-muted-foreground">
              {t('settings.aiProviders.localModel.diskSize')}:
            </span>{' '}
            <span className="font-medium">{formatBytes(localModelSize)}</span>
          </div>
        )}
      </div>
      <Badge variant={localModelInstalled ? 'default' : 'secondary'}>
        {localModelInstalled
          ? t('settings.aiProviders.localModel.installed')
          : localModelDeletedByUser
            ? t('settings.aiProviders.localModel.notInstalled')
            : t('settings.aiProviders.localModel.downloading')}
      </Badge>
    </div>
    {!readOnly && download.active && (
      <div
        className="space-y-1"
        data-testid={`${testIdBase}-download-progress`}
      >
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {download.currentFile
              ? `${download.currentFile}`
              : t('settings.aiProviders.localModel.downloading')}
          </span>
          {download.percent !== null && (
            <span className="font-medium">{Math.round(download.percent)}%</span>
          )}
        </div>
        <div className="h-2 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full bg-primary transition-all"
            style={{
              width:
                download.percent !== null
                  ? `${Math.max(0, Math.min(100, download.percent))}%`
                  : '10%',
            }}
            data-testid={`${testIdBase}-download-progress-bar`}
          />
        </div>
      </div>
    )}
    {!readOnly && download.error && (
      <div
        className="text-xs text-red-600"
        data-testid={`${testIdBase}-download-error`}
      >
        {download.error}
      </div>
    )}
    {!readOnly && (
      <div className="flex gap-2">
        {localModelInstalled ? (
          <DeleteLocalModelDialog
            open={deleteDialogOpen}
            onOpenChange={setDeleteDialogOpen}
            onConfirm={onDeleteLocalModel}
            canDelete={canDeleteLocalModel}
            deleting={deleting}
            sizeBytes={localModelSize}
            fallbackProvider={fallbackProvider}
            testIdBase={testIdBase}
          />
        ) : localModelDeletedByUser ? (
          <Button
            variant="outline"
            size="sm"
            disabled={download.active}
            onClick={onRedownload}
            data-testid={`${testIdBase}-redownload-btn`}
          >
            {download.active ? (
              <>
                <Loader2
                  className="h-4 w-4 animate-spin mr-1"
                  aria-hidden="true"
                />
                {t('settings.aiProviders.localModel.downloading')}
              </>
            ) : (
              <>
                <Download className="h-4 w-4 mr-1" aria-hidden="true" />
                {t('settings.aiProviders.localModel.redownloadButton')}
              </>
            )}
          </Button>
        ) : null}
      </div>
    )}
  </div>
);

export interface CloudContentProps {
  readOnly: boolean;
  testIdBase: string;
  t: TFunction;
  cloudProvider: ProviderName;
  providers: Record<ProviderName, ProviderState>;
  onCloudProviderChange: (value: string) => void;
  onKeyChange: (provider: ProviderName, key: string) => void;
  onToggleShow: (provider: ProviderName) => void;
  onTestConnection: (provider: ProviderName) => void;
  onSaveKey: (provider: ProviderName) => void;
  onDeleteKey: (provider: ProviderName) => void;
}

export const CloudContent: React.FC<CloudContentProps> = ({
  readOnly,
  testIdBase,
  t,
  cloudProvider,
  providers,
  onCloudProviderChange,
  onKeyChange,
  onToggleShow,
  onTestConnection,
  onSaveKey,
  onDeleteKey,
}) => (
  <div className="space-y-4">
    <p
      className="text-xs text-muted-foreground"
      data-testid={`${testIdBase}-cloud-scope-notice`}
    >
      {t('settings.aiProviders.mode.cloud.scopeNotice')}
    </p>
    <div className="space-y-2">
      <Label htmlFor={`${testIdBase}-cloud-provider`}>
        {t('settings.aiProviders.mode.cloud.providerLabel')}
      </Label>
      <Select
        value={cloudProvider}
        onValueChange={onCloudProviderChange}
        disabled={readOnly}
      >
        <SelectTrigger
          id={`${testIdBase}-cloud-provider`}
          data-testid={`${testIdBase}-cloud-provider-select`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ALL_PROVIDERS.map((p) => (
            <SelectItem key={p} value={p}>
              {t(PROVIDER_LABELS[p])}
              {providers[p].hasKey ? ' ✓' : ''}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
    {!readOnly ? (
      <ProviderCard
        provider={cloudProvider}
        state={providers[cloudProvider]}
        onKeyChange={onKeyChange}
        onToggleShow={onToggleShow}
        onTestConnection={onTestConnection}
        onSaveKey={onSaveKey}
        onDeleteKey={onDeleteKey}
      />
    ) : (
      <div className="text-sm text-muted-foreground">
        {providers[cloudProvider].hasKey
          ? t('settings.aiProviders.cloud.keyConfigured')
          : t('settings.aiProviders.cloud.keyNotConfigured')}
      </div>
    )}
  </div>
);

export interface OllamaContentProps {
  readOnly: boolean;
  testIdBase: string;
  t: TFunction;
  ollamaRunning: boolean;
  ollamaChecking: boolean;
  onRefresh: () => void;
}

export const OllamaContent: React.FC<OllamaContentProps> = ({
  readOnly,
  testIdBase,
  t,
  ollamaRunning,
  ollamaChecking,
  onRefresh,
}) => (
  <div className="space-y-3">
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        {ollamaRunning ? (
          <CheckCircle2 className="h-5 w-5 text-green-600" aria-hidden="true" />
        ) : (
          <XCircle
            className="h-5 w-5 text-muted-foreground"
            aria-hidden="true"
          />
        )}
        <span className="text-sm">
          {ollamaRunning
            ? t('settings.aiProviders.ollama.running')
            : t('settings.aiProviders.ollama.notRunning')}
        </span>
      </div>
      {!readOnly && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onRefresh}
          disabled={ollamaChecking}
          data-testid={`${testIdBase}-ollama-refresh`}
        >
          {ollamaChecking ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            t('common.refresh')
          )}
        </Button>
      )}
    </div>
    {!ollamaRunning && (
      <p className="text-xs text-muted-foreground">
        <a
          href="https://ollama.com"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
          data-testid={`${testIdBase}-ollama-help-link`}
        >
          {t('settings.aiProviders.ollama.helpLink')}
        </a>
      </p>
    )}
  </div>
);
