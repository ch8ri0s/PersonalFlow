// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../../../ui';

interface EnrichmentOverviewProps {
  selectedCompanyIds?: string[];
}

export const EnrichmentOverview: React.FC<EnrichmentOverviewProps> = ({
  selectedCompanyIds,
}) => {
  const targetText =
    selectedCompanyIds && selectedCompanyIds.length > 0
      ? `${selectedCompanyIds.length} selected companies`
      : 'All companies with incomplete profiles';

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Enrichment Overview</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <span className="text-muted-foreground">Target:</span>
            <div className="font-medium">{targetText}</div>
          </div>
          <div>
            <span className="text-muted-foreground">Process:</span>
            <div className="font-medium">AI-powered data enhancement</div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
