// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface BusinessMetricsProps {
  'data-testid'?: string;
}

const BusinessMetrics: React.FC<BusinessMetricsProps> = ({
  'data-testid': dataTestId,
}) => {
  return (
    <div data-testid={dataTestId || 'business-metrics'}>
      BusinessMetrics Component
    </div>
  );
};

export default BusinessMetrics;
