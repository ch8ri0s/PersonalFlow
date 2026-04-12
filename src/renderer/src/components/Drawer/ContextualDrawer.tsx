// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../utils/cn';
import { logger } from '../../utils/logger';
import { entityDirectClient } from '../../ipc/clients';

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
    <div
      data-testid={dataTestId || 'contextual-drawer'}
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
            ? `${entity?.first_name || ''} ${entity?.last_name || ''}`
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
          <EntityDetails
            entity={entity}
            entityType={entityType}
            data-testid={
              dataTestId ? `${dataTestId}-details` : 'contextual-drawer-details'
            }
          />
        )}
        {activeTab === 'notes' && (
          <EntityNotes
            entityId={entityId}
            entityType={entityType}
            data-testid={
              dataTestId ? `${dataTestId}-notes` : 'contextual-drawer-notes'
            }
          />
        )}
        {activeTab === 'activity' && (
          <EntityActivity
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
          <EntityAI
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

// Details tab content
const EntityDetails: React.FC<{
  entity: any;
  entityType: string;
  'data-testid'?: string;
}> = ({ entity, entityType, 'data-testid': dataTestId }) => {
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

// Notes tab content
const EntityNotes: React.FC<{
  entityId: string;
  entityType: string;
  'data-testid'?: string;
}> = ({ entityId, entityType, 'data-testid': dataTestId }) => {
  const [notes, setNotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchNotes = async () => {
      setLoading(true);
      try {
        // In a real implementation, this would fetch notes for the entity
        // For now, use placeholder data
        setNotes([
          {
            id: '1',
            content: 'Called about the project proposal',
            date: new Date().toISOString(),
          },
          {
            id: '2',
            content: 'Sent follow-up email regarding pricing',
            date: new Date(Date.now() - 86400000).toISOString(),
          },
        ]);
      } catch (error) {
        logger.error('Error fetching notes:', { error });
      } finally {
        setLoading(false);
      }
    };

    fetchNotes();
  }, [entityId, entityType]);

  if (loading) {
    return (
      <div
        data-testid={
          dataTestId ? `${dataTestId}-loading` : 'entity-notes-loading'
        }
        className="animate-pulse space-y-4"
      >
        <div className="h-24 rounded-md bg-muted"></div>
        <div className="h-24 rounded-md bg-muted"></div>
      </div>
    );
  }

  return (
    <div data-testid={dataTestId || 'entity-notes'} className="space-y-4">
      <button
        data-testid={dataTestId ? `${dataTestId}-add` : 'entity-notes-add'}
        className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        Add Note
      </button>

      {notes.length === 0 ? (
        <p
          data-testid={
            dataTestId ? `${dataTestId}-empty` : 'entity-notes-empty'
          }
          className="text-center text-muted-foreground"
        >
          No notes yet
        </p>
      ) : (
        notes.map((note) => (
          <div
            key={note.id}
            data-testid={
              dataTestId
                ? `${dataTestId}-item-${note.id}`
                : `entity-notes-item-${note.id}`
            }
            className="rounded-md border p-3"
          >
            <p className="text-sm">{note.content}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              {new Date(note.date).toLocaleDateString()}
            </p>
          </div>
        ))
      )}
    </div>
  );
};

// Activity tab content
const EntityActivity: React.FC<{
  entityId: string;
  entityType: string;
  'data-testid'?: string;
}> = ({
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

// AI tab content
const EntityAI: React.FC<{
  entity: any;
  entityType: string;
  'data-testid'?: string;
}> = ({ entity, entityType, 'data-testid': dataTestId }) => {
  return (
    <div data-testid={dataTestId || 'entity-ai'} className="space-y-4">
      <p
        data-testid={dataTestId ? `${dataTestId}-title` : 'entity-ai-title'}
        className="text-sm text-muted-foreground"
      >
        AI Assistant
      </p>

      <div
        data-testid={dataTestId ? `${dataTestId}-actions` : 'entity-ai-actions'}
        className="space-y-2"
      >
        <button
          data-testid={
            dataTestId ? `${dataTestId}-action-email` : 'entity-ai-action-email'
          }
          className="w-full rounded-md border bg-muted p-2 text-left text-sm hover:bg-muted/80"
        >
          Generate email draft
        </button>
        <button
          data-testid={
            dataTestId
              ? `${dataTestId}-action-reminder`
              : 'entity-ai-action-reminder'
          }
          className="w-full rounded-md border bg-muted p-2 text-left text-sm hover:bg-muted/80"
        >
          Suggest follow-up reminder
        </button>
        <button
          data-testid={
            dataTestId
              ? `${dataTestId}-action-analyze`
              : 'entity-ai-action-analyze'
          }
          className="w-full rounded-md border bg-muted p-2 text-left text-sm hover:bg-muted/80"
        >
          Analyze communication history
        </button>
        <button
          data-testid={
            dataTestId
              ? `${dataTestId}-action-summarize`
              : 'entity-ai-action-summarize'
          }
          className="w-full rounded-md border bg-muted p-2 text-left text-sm hover:bg-muted/80"
        >
          Summarize notes
        </button>
      </div>

      <div
        data-testid={dataTestId ? `${dataTestId}-tips` : 'entity-ai-tips'}
        className="rounded-md border p-3"
      >
        <p
          data-testid={
            dataTestId ? `${dataTestId}-tips-title` : 'entity-ai-tips-title'
          }
          className="text-sm font-medium"
        >
          AI Tips
        </p>
        <p
          data-testid={
            dataTestId ? `${dataTestId}-tips-content` : 'entity-ai-tips-content'
          }
          className="mt-2 text-sm"
        >
          {entityType === 'contact'
            ? `${entity.first_name} hasn't been contacted in 14 days. Consider sending a follow-up email.`
            : `No recent activity with ${entity.name}. Consider scheduling a check-in.`}
        </p>
      </div>
    </div>
  );
};
