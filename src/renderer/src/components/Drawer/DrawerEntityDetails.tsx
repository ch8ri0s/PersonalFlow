// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

export interface DrawerEntityDetailsProps {
  entity: any;
  entityType: string;
  'data-testid'?: string;
}

/**
 * Details tab content for the ContextualDrawer.
 * Renders contact or organization fields based on entityType.
 */
export const DrawerEntityDetails: React.FC<DrawerEntityDetailsProps> = ({
  entity,
  entityType,
  'data-testid': dataTestId,
}) => {
  if (!entity)
    return (
      <p
        data-testid={
          dataTestId ? `${dataTestId}-empty` : 'entity-details-empty'
        }
      >
        No details available
      </p>
    );

  if (entityType === 'contact') {
    return (
      <div data-testid={dataTestId || 'entity-details'} className="space-y-4">
        {entity.email && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground">Email</h4>
            <p className="mt-1">{entity.email}</p>
          </div>
        )}
        {entity.phone && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground">Phone</h4>
            <p className="mt-1">{entity.phone}</p>
          </div>
        )}
        {entity.company && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground">
              Company
            </h4>
            <p className="mt-1">{entity.company}</p>
          </div>
        )}
        {entity.job_title && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground">
              Job Title
            </h4>
            <p className="mt-1">{entity.job_title}</p>
          </div>
        )}
      </div>
    );
  }

  if (entityType === 'organization') {
    return (
      <div data-testid={dataTestId || 'entity-details'} className="space-y-4">
        {entity.website && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground">
              Website
            </h4>
            <p className="mt-1">{entity.website}</p>
          </div>
        )}
        {entity.industry && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground">
              Industry
            </h4>
            <p className="mt-1">{entity.industry}</p>
          </div>
        )}
        {entity.employees && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground">
              Employees
            </h4>
            <p className="mt-1">{entity.employees}</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <p
      data-testid={
        dataTestId ? `${dataTestId}-unsupported` : 'entity-details-unsupported'
      }
    >
      No details available for this entity type
    </p>
  );
};
