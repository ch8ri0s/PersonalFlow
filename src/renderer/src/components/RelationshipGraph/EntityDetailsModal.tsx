// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity Details Modal
 *
 * Modal dialog displaying detailed information about a graph entity.
 * Shows properties, relationships, employment details, and tags.
 */

import React from 'react';
import { Building2, Users } from 'lucide-react';
import { Badge } from '../../ui';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../../ui/shadcn/dialog';
import type { EntityNodeData } from '../../hooks';
import { ENTITY_COLORS } from './GraphLegend';
import { getEntityIcon } from './entityIcons';

export interface EntityDetailsModalProps {
  entity: EntityNodeData | null;
  isOpen: boolean;
  onClose: () => void;
}

export const EntityDetailsModal: React.FC<EntityDetailsModalProps> = ({
  entity,
  isOpen,
  onClose,
}) => {
  if (!entity) return null;

  const Icon = getEntityIcon(entity.entityType);
  const color =
    ENTITY_COLORS[entity.entityType as keyof typeof ENTITY_COLORS] || '#64748b';

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div
              className="w-2.5 h-2.5 rounded-full"
              style={{
                backgroundColor: color,
                boxShadow: `0 0 8px ${color}88`,
              }}
            />
            <Icon className="h-4 w-4" />
            <span>{entity.label}</span>
          </DialogTitle>
          <DialogDescription>
            {entity.entityType} entity details
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 mt-4">
          {/* Basic Information */}
          <div>
            <h4 className="text-sm font-semibold mb-2 text-foreground">
              Basic Information
            </h4>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Type:</span>
                <Badge variant="outline">{entity.entityType}</Badge>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Name:</span>
                <span className="font-medium text-foreground">
                  {entity.label}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Relationships:</span>
                <span className="font-medium text-foreground">
                  {entity.relationCount}
                </span>
              </div>
            </div>
          </div>

          {/* Employment Information */}
          {entity.worksAt && (
            <div>
              <h4 className="text-sm font-semibold mb-2 text-foreground">
                Employment
              </h4>
              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-muted-foreground" />
                  <span className="text-muted-foreground">
                    {entity.employmentStatus === 'former'
                      ? 'Worked at:'
                      : 'Works at:'}
                  </span>
                  <span className="font-medium text-foreground">
                    {entity.worksAt}
                  </span>
                  {entity.employmentStatus === 'former' && (
                    <Badge variant="outline" className="text-xs">
                      Former
                    </Badge>
                  )}
                </div>
                {entity.jobTitle && (
                  <div className="flex items-center gap-2 ml-6">
                    <span className="text-muted-foreground">Title:</span>
                    <span className="font-medium text-foreground">
                      {entity.jobTitle}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Employees (for companies) */}
          {entity.employeesWithTitles &&
            entity.employeesWithTitles.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold mb-2 text-foreground">
                  Employees ({entity.employeesWithTitles.length})
                </h4>
                <div className="space-y-2 text-sm max-h-60 overflow-y-auto">
                  {entity.employeesWithTitles.map((employee) => (
                    <div
                      key={employee.name}
                      className="flex items-start gap-2 p-2 rounded hover:bg-muted/50"
                    >
                      <Users className="h-4 w-4 text-muted-foreground mt-0.5" />
                      <div className="flex-1">
                        <div className="font-medium text-foreground">
                          {employee.name}
                        </div>
                        {employee.title && (
                          <div className="text-xs text-muted-foreground">
                            {employee.title}
                          </div>
                        )}
                      </div>
                      {employee.isCurrent === false && (
                        <Badge variant="outline" className="text-xs">
                          Former
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

          {/* Tags */}
          {entity.tags && entity.tags.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold mb-2 text-foreground">
                Tags
              </h4>
              <div className="flex flex-wrap gap-2">
                {entity.tags.map((tag) => (
                  <Badge key={tag} variant="secondary">
                    {tag}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {/* Properties */}
          {entity.properties && Object.keys(entity.properties).length > 0 && (
            <div>
              <h4 className="text-sm font-semibold mb-2 text-foreground">
                Properties
              </h4>
              <div className="space-y-2 text-sm">
                {Object.entries(entity.properties).map(([key, value]) => (
                  <div key={key} className="flex justify-between">
                    <span className="text-muted-foreground capitalize">
                      {key.replace(/_/g, ' ')}:
                    </span>
                    <span className="font-medium text-foreground text-right max-w-[60%] break-words">
                      {typeof value === 'object'
                        ? JSON.stringify(value)
                        : String(value)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
