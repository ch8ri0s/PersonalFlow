// SPDX-License-Identifier: EUPL-1.2
import React, { FC } from 'react';
import { Cloud } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../ui';
import { useTranslation } from '../../../hooks';

export interface SyncSettingsPanelProps {
  'data-testid'?: string;
}

const SyncSettingsPanel: FC<SyncSettingsPanelProps> = ({
  'data-testid': dataTestId,
}) => {
  const { tSettings, tCommon } = useTranslation();

  return (
    <Card data-testid={dataTestId || 'sync-settings-panel'}>
      <CardHeader
        data-testid={
          dataTestId ? `${dataTestId}-header` : 'sync-settings-panel-header'
        }
      >
        <CardTitle className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Cloud className="h-5 w-5" />
          {tSettings('cloudSync')}
        </CardTitle>
        <CardDescription className="text-xs">
          {tSettings('syncDescription')}
        </CardDescription>
      </CardHeader>
      <CardContent
        data-testid={
          dataTestId ? `${dataTestId}-content` : 'sync-settings-panel-content'
        }
      >
        <div
          className="text-center py-8"
          data-testid={
            dataTestId
              ? `${dataTestId}-coming-soon`
              : 'sync-settings-panel-coming-soon'
          }
        >
          <Cloud className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
          <p className="text-lg font-medium text-muted-foreground mb-2">
            {tCommon('comingSoon')}
          </p>
          <p className="text-sm text-muted-foreground">
            {tSettings('cloudSyncComingSoon')}
          </p>
        </div>
      </CardContent>
    </Card>
  );
};

export default SyncSettingsPanel;
