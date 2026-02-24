// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Button } from '../../ui';
import { RefreshCw } from 'lucide-react';
import { PageHeader } from '../../components/molecules/PageHeader';

interface NetworkHeaderProps {
  tNetwork: (key: string) => string;
  tCommon: (key: string) => string;
  onRefresh: () => void;
}

export const NetworkHeader: React.FC<NetworkHeaderProps> = ({
  tNetwork,
  tCommon,
  onRefresh,
}) => {
  return (
    <div className="px-1">
      <PageHeader
        title={tNetwork('title')}
        description={tNetwork('description')}
        actions={
          <Button
            onClick={onRefresh}
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-muted-foreground hover:text-foreground focus:ring-ring"
            data-testid="page-network-refresh-button"
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            {tCommon('refresh')}
          </Button>
        }
        data-testid="page-network-header"
      />
    </div>
  );
};
