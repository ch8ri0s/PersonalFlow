// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

export interface DrawerEntityActivityProps {
  entityId: string;
  entityType: string;
  'data-testid'?: string;
}

/**
 * Activity tab content for the ContextualDrawer.
 * Currently renders placeholder activity items.
 */
export const DrawerEntityActivity: React.FC<DrawerEntityActivityProps> = ({
  entityId: _entityId,
  entityType: _entityType,
  'data-testid': dataTestId,
}) => {
  return (
    <div data-testid={dataTestId || 'entity-activity'} className="space-y-4">
      <p
        data-testid={
          dataTestId ? `${dataTestId}-title` : 'entity-activity-title'
        }
        className="text-sm text-muted-foreground"
      >
        Recent activity
      </p>

      <ul
        data-testid={dataTestId ? `${dataTestId}-list` : 'entity-activity-list'}
        className="space-y-4"
      >
        <li className="flex items-start gap-3">
          <div className="mt-1 h-2 w-2 rounded-full bg-info-600"></div>
          <div>
            <p className="text-sm">Email sent</p>
            <p className="text-xs text-muted-foreground">2 days ago</p>
          </div>
        </li>
        <li className="flex items-start gap-3">
          <div className="mt-1 h-2 w-2 rounded-full bg-success-600"></div>
          <div>
            <p className="text-sm">Added to project</p>
            <p className="text-xs text-muted-foreground">1 week ago</p>
          </div>
        </li>
        <li className="flex items-start gap-3">
          <div className="mt-1 h-2 w-2 rounded-full bg-purple-500"></div>
          <div>
            <p className="text-sm text-muted-foreground">
              Tagged as &quot;Lead&quot;
            </p>
            <p className="text-xs text-muted-foreground">1 week ago</p>
          </div>
        </li>
      </ul>
    </div>
  );
};
