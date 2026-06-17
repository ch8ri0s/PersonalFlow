// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Globe, ExternalLink } from 'lucide-react';

import { Button, SimpleTooltip } from '../../../ui';
import type { DisplayCompany } from '../normalizeCompany';

interface WebsiteCellProps {
  company: DisplayCompany;
}

export const WebsiteCell: React.FC<WebsiteCellProps> = ({ company }) => {
  const website =
    company.website || (company.domain ? `https://${company.domain}` : null);

  if (!website) {
    return (
      <div
        className="py-2"
        data-testid={`virtualized-companies-table-website-${company.id}`}
      >
        <span className="text-muted-foreground text-sm">-</span>
      </div>
    );
  }

  return (
    <div className="py-2">
      <SimpleTooltip content={`Visit ${website}`}>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 px-3 text-muted-foreground hover:text-foreground"
          onClick={() => window.open(website, '_blank')}
          data-testid={`virtualized-companies-table-website-${company.id}`}
          aria-label={`Visit ${company.name} website (opens in new tab)`}
        >
          <Globe className="h-4 w-4 mr-1" aria-hidden="true" />
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
          <span className="sr-only">Visit website</span>
        </Button>
      </SimpleTooltip>
    </div>
  );
};
