// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { logger } from '../../utils/logger';
import { entityDirectClient } from '../../ipc/clients';
import { DrawerEntityDetails } from './DrawerEntityDetails';
import { DrawerEntityNotes } from './DrawerEntityNotes';
import { DrawerEntityActivity } from './DrawerEntityActivity';
import { DrawerEntityAI } from './DrawerEntityAI';

export interface ContextualDrawerProps {
  entityId: string | null;
  entityType: 'contact' | 'organization' | 'note';
  onClose: () => void;
  'data-testid'?: string;
}

export const ContextualDrawer: React.FC<ContextualDrawerProps> = ({
  entityId,
  entityType,
  onClose,
  'data-testid': dataTestId,
}) => {
  const [activeTab, setActiveTab] = useState<
    'details' | 'notes' | 'activity' | 'ai'
  >('details');
  const [entity, setEntity] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Fetch the entity data when the drawer opens
  useEffect(() => {
    if (!entityId) return;

    const fetchEntity = async () => {
      setLoading(true);
      try {
        let result;

        // Fetch data based on entity type using current IPC API
        result = await entityDirectClient.get({ id: entityId });

        if (result.success) {
          setEntity(result.data);
        } else {
          logger.error(`Error fetching ${entityType}:`, {
            error: result.error,
          });
        }
      } catch (error) {
        logger.error(`Error fetching ${entityType}:`, { error });
      } finally {
        setLoading(false);
      }
    };

    fetchEntity();
  }, [entityId, entityType]);

  // If no entity is selected or loading, show a placeholder
  if (!entityId || loading) {
    return (
      <div
        data-testid={
          dataTestId ? `${dataTestId}-loading` : 'contextual-drawer-loading'
        }
        data-shell-panel=""
        className="fixed right-0 top-0 z-30 h-full w-80 border-l bg-card shadow-lg"
      >
        <div
          data-testid={
            dataTestId
              ? `${dataTestId}-loading-header`
              : 'contextual-drawer-loading-header'
          }
          className="flex h-14 items-center justify-between border-b px-4"
        >
          <h3 className="text-lg font-medium">Loading...</h3>
          <button
            data-testid={
              dataTestId
                ? `${dataTestId}-loading-close`
                : 'contextual-drawer-loading-close'
            }
            onClick={onClose}
            className="rounded-md p-2 hover:bg-muted"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div
          data-testid={
            dataTestId
              ? `${dataTestId}-loading-content`
              : 'contextual-drawer-loading-content'
          }
          className="p-4"
        >
          <div
            data-testid={
              dataTestId
                ? `${dataTestId}-loading-skeleton`
                : 'contextual-drawer-loading-skeleton'
            }
            className="flex animate-pulse flex-col space-y-4"
          >
            <div className="h-6 w-3/4 rounded-md bg-muted"></div>
            <div className="h-4 w-1/2 rounded-md bg-muted"></div>
            <div className="h-4 w-5/6 rounded-md bg-muted"></div>
            <div className="h-32 w-full rounded-md bg-muted"></div>
          </div>
        </div>
      </div>
    );
  }

  return (
    // `data-shell-panel`: the graph's Escape handler yields to an Escape
    // pressed inside the drawer (Story 86.10).
    <div
      data-testid={dataTestId || 'contextual-drawer'}
      data-shell-panel=""
      className="fixed right-0 top-0 z-30 h-full w-80 border-l bg-card shadow-lg"
    >
      {/* Header */}
      <div
        data-testid={
          dataTestId ? `${dataTestId}-header` : 'contextual-drawer-header'
        }
        className="flex h-14 items-center justify-between border-b px-4"
      >
        <h3
          data-testid={
            dataTestId ? `${dataTestId}-title` : 'contextual-drawer-title'
          }
          className="text-lg font-medium"
        >
          {entityType === 'contact'
            ? `${entity?.firstName || ''} ${entity?.lastName || ''}`
            : entity?.name || 'Details'}
        </h3>
        <button
          data-testid={
            dataTestId ? `${dataTestId}-close` : 'contextual-drawer-close'
          }
          onClick={onClose}
          className="rounded-md p-2 hover:bg-muted"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Tabs */}
      <div
        data-testid={
          dataTestId ? `${dataTestId}-tabs` : 'contextual-drawer-tabs'
        }
        className="flex border-b"
      >
        <button
          data-testid={
            dataTestId
              ? `${dataTestId}-tab-details`
              : 'contextual-drawer-tab-details'
          }
          className={cn(
            'flex-1 py-2 text-center text-sm font-medium',
            activeTab === 'details'
              ? 'border-b-2 border-primary text-primary'
              : 'text-muted-foreground hover:text-foreground'
          )}
          onClick={() => setActiveTab('details')}
        >
          Details
        </button>
        <button
          data-testid={
            dataTestId
              ? `${dataTestId}-tab-notes`
              : 'contextual-drawer-tab-notes'
          }
          className={cn(
            'flex-1 py-2 text-center text-sm font-medium',
            activeTab === 'notes'
              ? 'border-b-2 border-primary text-primary'
              : 'text-muted-foreground hover:text-foreground'
          )}
          onClick={() => setActiveTab('notes')}
        >
          Notes
        </button>
        <button
          data-testid={
            dataTestId
              ? `${dataTestId}-tab-activity`
              : 'contextual-drawer-tab-activity'
          }
          className={cn(
            'flex-1 py-2 text-center text-sm font-medium',
            activeTab === 'activity'
              ? 'border-b-2 border-primary text-primary'
              : 'text-muted-foreground hover:text-foreground'
          )}
          onClick={() => setActiveTab('activity')}
        >
          Activity
        </button>
        <button
          data-testid={
            dataTestId ? `${dataTestId}-tab-ai` : 'contextual-drawer-tab-ai'
          }
          className={cn(
            'flex-1 py-2 text-center text-sm font-medium',
            activeTab === 'ai'
              ? 'border-b-2 border-primary text-primary'
              : 'text-muted-foreground hover:text-foreground'
          )}
          onClick={() => setActiveTab('ai')}
        >
          AI
        </button>
      </div>

      {/* Content */}
      <div
        data-testid={
          dataTestId ? `${dataTestId}-content` : 'contextual-drawer-content'
        }
        className="h-[calc(100%-8rem)] overflow-y-auto p-4"
      >
        {activeTab === 'details' && (
          <DrawerEntityDetails
            entity={entity}
            entityType={entityType}
            data-testid={
              dataTestId ? `${dataTestId}-details` : 'contextual-drawer-details'
            }
          />
        )}
        {activeTab === 'notes' && (
          <DrawerEntityNotes
            entityId={entityId}
            entityType={entityType}
            data-testid={
              dataTestId ? `${dataTestId}-notes` : 'contextual-drawer-notes'
            }
          />
        )}
        {activeTab === 'activity' && (
          <DrawerEntityActivity
            entityId={entityId}
            entityType={entityType}
            data-testid={
              dataTestId
                ? `${dataTestId}-activity`
                : 'contextual-drawer-activity'
            }
          />
        )}
        {activeTab === 'ai' && (
          <DrawerEntityAI
            entity={entity}
            entityType={entityType}
            data-testid={
              dataTestId ? `${dataTestId}-ai` : 'contextual-drawer-ai'
            }
          />
        )}
      </div>
    </div>
  );
};
