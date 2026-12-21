// SPDX-License-Identifier: EUPL-1.2
import React, { FC, useState, useCallback, useEffect, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw, CheckCircle, AlertCircle } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Separator,
  Switch,
} from '../../../ui';
import SettingsRow from '../components/SettingsRow';
import SettingsSelect from '../components/SettingsSelect';
import OpenAtLoginRow from './OpenAtLoginRow';
import type { ColorPalette } from '../components/PalettePicker';
import type { DisplayDensity } from '../../../hooks/app/useDisplayDensity';
import { logger } from '../../../utils/logger';
import { versionDirectClient } from '../../../ipc/clients';
import { selectExpandOnHover, useUIStore } from '../../../stores/uiStore';

export type ThemeMode = 'light' | 'dark' | 'system';
export type { DisplayDensity };

export interface GeneralSettings {
  language: 'en' | 'fr';
  theme: ThemeMode;
  palette: ColorPalette;
  displayDensity: DisplayDensity;
  contactsPerPage: 10 | 20 | 50 | 100;
  companiesPerPage: 10 | 20 | 50 | 100;
  autoUpdate?: boolean;
}

export interface GeneralSettingsPanelProps {
  settings: GeneralSettings;
  onSettingsChange: (newSettings: Partial<GeneralSettings>) => void;
  onLanguageChange?: (language: 'en' | 'fr') => Promise<void>;
  onThemeChange?: (theme: ThemeMode) => void;
  'data-testid'?: string;
}

/**
 * "Expand sidebar on hover" (Story 87.11): bound straight to the nav rail
 * slice — it reads `selectExpandOnHover` and writes `setExpandOnHover`,
 * holding no local copy.
 */
const ExpandOnHoverRow: FC<{ testId: (suffix: string) => string }> = ({
  testId,
}) => {
  const { t } = useTranslation();
  const expandOnHover = useUIStore(selectExpandOnHover);
  const setExpandOnHover = useUIStore((state) => state.setExpandOnHover);
  const descriptionId = useId();
  return (
    <SettingsRow
      label={t('sidebar.expandOnHover')}
      description={t('sidebar.expandOnHoverDescription')}
      descriptionId={descriptionId}
      data-testid={testId('expand-on-hover-row')}
    >
      <Switch
        checked={expandOnHover}
        onCheckedChange={setExpandOnHover}
        aria-label={t('sidebar.expandOnHover')}
        aria-describedby={descriptionId}
        data-testid={testId('expand-on-hover-switch')}
      />
    </SettingsRow>
  );
};

const GeneralSettingsPanel: FC<GeneralSettingsPanelProps> = ({
  settings,
  onSettingsChange,
  onLanguageChange,
  onThemeChange,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const [appVersion, setAppVersion] = useState<string>('');
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateCheckResult, setUpdateCheckResult] = useState<
    'none' | 'available' | 'latest' | 'error'
  >('none');

  const testId = (suffix: string) =>
    dataTestId ? `${dataTestId}-${suffix}` : `general-settings-panel-${suffix}`;

  // Load app version on mount
  useEffect(() => {
    versionDirectClient
      .getInfo()
      .then((response: any) => {
        const info = response?.data ?? response;
        setAppVersion(info?.version ?? info?.current ?? '');
      })
      .catch(() => {
        // Non-critical - version display is informational
      });
  }, []);

  const handleCheckForUpdates = useCallback(async () => {
    setIsCheckingUpdate(true);
    setUpdateCheckResult('none');
    try {
      const result = (await versionDirectClient.check()) as any;
      const data = result?.data ?? result;
      if (data?.updateAvailable) {
        setUpdateCheckResult('available');
      } else {
        setUpdateCheckResult('latest');
      }
    } catch (error) {
      logger.error('Manual update check failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      setUpdateCheckResult('error');
    } finally {
      setIsCheckingUpdate(false);
    }
  }, []);

  const handleThemeChange = (value: string) => {
    const theme = value as ThemeMode;
    if (onThemeChange) {
      onThemeChange(theme);
    }
    onSettingsChange({ theme });
  };

  const handleLanguageChange = async (value: string) => {
    const language = value as 'en' | 'fr';
    if (onLanguageChange) {
      await onLanguageChange(language);
    }
    onSettingsChange({ language });
  };

  const handleDensityChange = (value: string) => {
    const displayDensity = value as DisplayDensity;
    onSettingsChange({ displayDensity });
  };

  const handleItemsPerPageChange = (value: string) => {
    const itemsPerPage = parseInt(value) as 10 | 20 | 50 | 100;
    onSettingsChange({
      contactsPerPage: itemsPerPage,
      companiesPerPage: itemsPerPage,
    });
    // The tables page on the server from the pagination store, which would
    // otherwise keep its own size and make this setting look ignored.
    const { paginationState, setPaginationFor } = useUIStore.getState();
    (['contacts', 'companies'] as const).forEach((table) =>
      setPaginationFor(table, {
        ...paginationState[table],
        pageIndex: 0,
        pageSize: itemsPerPage,
      })
    );
  };

  const handleAutoUpdateChange = (checked: boolean) => {
    onSettingsChange({ autoUpdate: checked });
  };

  return (
    <div className="space-y-4">
      <Card data-testid={dataTestId || 'general-settings-panel'}>
        <CardHeader data-testid={testId('header')}>
          <CardTitle className="text-sm font-medium text-foreground">
            {t('settings.applicationSettings')}
          </CardTitle>
          <CardDescription className="text-xs">
            {t('settings.customizePreferences')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4" data-testid={testId('content')}>
          {/* Theme Section */}
          <SettingsRow
            label={t('settings.theme')}
            description={t('settings.themeDescription')}
            data-testid={testId('theme-row')}
          >
            <SettingsSelect
              value={settings.theme}
              onValueChange={handleThemeChange}
              options={[
                { value: 'light', label: t('settings.lightMode') },
                { value: 'dark', label: t('settings.darkMode') },
                { value: 'system', label: t('settings.systemMode') },
              ]}
              aria-label={t('settings.theme')}
              data-testid={testId('theme-select')}
            />
          </SettingsRow>

          <Separator />

          {/* Language Section */}
          <SettingsRow
            label={t('settings.language')}
            description={t('settings.languageDescription')}
            data-testid={testId('language-row')}
          >
            <SettingsSelect
              value={settings.language}
              onValueChange={handleLanguageChange}
              options={[
                { value: 'en', label: 'English' },
                { value: 'fr', label: 'Français' },
              ]}
              aria-label={t('settings.language')}
              data-testid={testId('language-select')}
            />
          </SettingsRow>

          <Separator />

          {/* Display Density Section */}
          <SettingsRow
            label={t('settings.displayDensity')}
            description={t('settings.displayDensityDescription')}
            data-testid={testId('density-row')}
          >
            <SettingsSelect
              value={settings.displayDensity}
              onValueChange={handleDensityChange}
              options={[
                { value: 'comfortable', label: t('settings.comfortable') },
                { value: 'compact', label: t('settings.compact') },
              ]}
              aria-label={t('settings.displayDensity')}
              data-testid={testId('density-select')}
            />
          </SettingsRow>

          <Separator />

          {/* Pagination Section */}
          <SettingsRow
            label={t('settings.tablePagination')}
            description={t('settings.tablePaginationDescription')}
            data-testid={testId('pagination-row')}
          >
            <SettingsSelect
              value={settings.contactsPerPage.toString()}
              onValueChange={handleItemsPerPageChange}
              options={[
                { value: '10', label: '10' },
                { value: '20', label: '20' },
                { value: '50', label: '50' },
                { value: '100', label: '100' },
              ]}
              className="w-20"
              aria-label={t('settings.tablePagination')}
              data-testid={testId('pagination-select')}
            />
          </SettingsRow>

          <Separator />

          <ExpandOnHoverRow testId={testId} />

          <OpenAtLoginRow testId={testId} />
        </CardContent>
      </Card>

      {/* Updates Section */}
      <Card data-testid={testId('updates-card')}>
        <CardHeader>
          <CardTitle className="text-sm font-medium text-foreground">
            {t('settings.updates.title')}
          </CardTitle>
          <CardDescription className="text-xs">
            {t('settings.updates.description')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Auto-update Toggle */}
          <SettingsRow
            label={t('settings.updates.autoUpdate')}
            description={t('settings.updates.autoUpdateDescription')}
            data-testid={testId('auto-update-row')}
          >
            <Switch
              checked={settings.autoUpdate ?? true}
              onCheckedChange={handleAutoUpdateChange}
              aria-label={t('settings.updates.autoUpdate')}
              data-testid={testId('auto-update-switch')}
            />
          </SettingsRow>

          <Separator />

          {/* About / Version & Check for Updates */}
          <div
            className="flex items-center justify-between"
            data-testid={testId('about-row')}
          >
            <div className="space-y-0.5">
              <p className="text-sm font-medium text-foreground">
                {t('settings.updates.currentVersion')}
              </p>
              <p
                className="text-sm text-muted-foreground"
                data-testid={testId('version-display')}
              >
                {appVersion ? `v${appVersion}` : t('common.loading')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {updateCheckResult === 'latest' && (
                <span className="flex items-center gap-1 text-xs text-success-600 dark:text-success-400">
                  <CheckCircle className="h-3 w-3" aria-hidden="true" />
                  {t('settings.updates.upToDate')}
                </span>
              )}
              {updateCheckResult === 'available' && (
                <span className="flex items-center gap-1 text-xs text-info-600 dark:text-info-400">
                  <AlertCircle className="h-3 w-3" aria-hidden="true" />
                  {t('settings.updates.updateAvailable')}
                </span>
              )}
              {updateCheckResult === 'error' && (
                <span className="flex items-center gap-1 text-xs text-error-600 dark:text-error-300">
                  <AlertCircle className="h-3 w-3" aria-hidden="true" />
                  {t('settings.updates.checkFailed')}
                </span>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={handleCheckForUpdates}
                disabled={isCheckingUpdate}
                data-testid={testId('check-updates-btn')}
              >
                <RefreshCw
                  className={`h-4 w-4 mr-2 ${isCheckingUpdate ? 'animate-spin' : ''}`}
                />
                {t('settings.updates.checkForUpdates')}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default GeneralSettingsPanel;
