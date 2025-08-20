import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { cn } from "../../utils/cn";
import { logger } from '../../utils/logger';

export interface ContextualDrawerProps {
  entityId: string | null;
  entityType: 'contact' | 'organization' | 'note';
  onClose: () => void;
}

export const ContextualDrawer: React.FC<ContextualDrawerProps> = ({
  entityId,
  entityType,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'details' | 'notes' | 'activity' | 'ai'>('details');
  const [entity, setEntity] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Fetch the entity data when the drawer opens
  useEffect(() => {
    if (!entityId) return;
    
    const fetchEntity = async () => {
      setLoading(true);
      try {
        let data;
        
        // Fetch data based on entity type
        if (entityType === 'contact') {
          data = await window.api.getContactById(entityId);
        } else if (entityType === 'organization') {
          data = await window.api.getOrganizationById(entityId);
        } else if (entityType === 'note') {
          data = await window.api.getNoteById(entityId);
        }
        
        setEntity(data);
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
      <div className="fixed right-0 top-0 z-30 h-full w-80 border-l bg-card shadow-lg">
        <div className="flex h-14 items-center justify-between border-b px-4">
          <h3 className="text-lg font-medium">Loading...</h3>
          <button onClick={onClose} className="rounded-md p-2 hover:bg-muted">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-4">
          <div className="flex animate-pulse flex-col space-y-4">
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
    <div className="fixed right-0 top-0 z-30 h-full w-80 border-l bg-card shadow-lg">
      {/* Header */}
      <div className="flex h-14 items-center justify-between border-b px-4">
        <h3 className="text-lg font-medium">
          {entityType === 'contact'
            ? `${entity?.first_name || ''} ${entity?.last_name || ''}`
            : entity?.name || 'Details'}
        </h3>
        <button onClick={onClose} className="rounded-md p-2 hover:bg-muted">
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b">
        <button
          className={cn(
            "flex-1 py-2 text-center text-sm font-medium",
            activeTab === "details"
              ? "border-b-2 border-primary text-primary"
              : "text-muted-foreground hover:text-foreground"
          )}
          onClick={() => setActiveTab("details")}
        >
          Details
        </button>
        <button
          className={cn(
            "flex-1 py-2 text-center text-sm font-medium",
            activeTab === "notes"
              ? "border-b-2 border-primary text-primary"
              : "text-muted-foreground hover:text-foreground"
          )}
          onClick={() => setActiveTab("notes")}
        >
          Notes
        </button>
        <button
          className={cn(
            "flex-1 py-2 text-center text-sm font-medium",
            activeTab === "activity"
              ? "border-b-2 border-primary text-primary"
              : "text-muted-foreground hover:text-foreground"
          )}
          onClick={() => setActiveTab("activity")}
        >
          Activity
        </button>
        <button
          className={cn(
            "flex-1 py-2 text-center text-sm font-medium",
            activeTab === "ai"
              ? "border-b-2 border-primary text-primary"
              : "text-muted-foreground hover:text-foreground"
          )}
          onClick={() => setActiveTab("ai")}
        >
          AI
        </button>
      </div>

      {/* Content */}
      <div className="h-[calc(100%-8rem)] overflow-y-auto p-4">
        {activeTab === "details" && <EntityDetails entity={entity} entityType={entityType} />}
        {activeTab === "notes" && <EntityNotes entityId={entityId} entityType={entityType} />}
        {activeTab === "activity" && <EntityActivity entityId={entityId} entityType={entityType} />}
        {activeTab === "ai" && <EntityAI entity={entity} entityType={entityType} />}
      </div>
    </div>
  );
};

// Details tab content
const EntityDetails: React.FC<{ entity: any; entityType: string }> = ({ entity, entityType }) => {
  if (!entity) return <p>No details available</p>;

  if (entityType === 'contact') {
    return (
      <div className="space-y-4">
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
            <h4 className="text-sm font-medium text-muted-foreground">Company</h4>
            <p className="mt-1">{entity.company}</p>
          </div>
        )}
        {entity.job_title && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground">Job Title</h4>
            <p className="mt-1">{entity.job_title}</p>
          </div>
        )}
      </div>
    );
  }

  if (entityType === 'organization') {
    return (
      <div className="space-y-4">
        {entity.website && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground">Website</h4>
            <p className="mt-1">{entity.website}</p>
          </div>
        )}
        {entity.industry && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground">Industry</h4>
            <p className="mt-1">{entity.industry}</p>
          </div>
        )}
        {entity.employees && (
          <div>
            <h4 className="text-sm font-medium text-muted-foreground">Employees</h4>
            <p className="mt-1">{entity.employees}</p>
          </div>
        )}
      </div>
    );
  }

  return <p>No details available for this entity type</p>;
};

// Notes tab content
const EntityNotes: React.FC<{ entityId: string; entityType: string }> = ({ entityId, entityType }) => {
  const [notes, setNotes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchNotes = async () => {
      setLoading(true);
      try {
        // In a real implementation, this would fetch notes for the entity
        // For now, use placeholder data
        setNotes([
          { id: '1', content: 'Called about the project proposal', date: new Date().toISOString() },
          { id: '2', content: 'Sent follow-up email regarding pricing', date: new Date(Date.now() - 86400000).toISOString() },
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
    return <div className="animate-pulse space-y-4">
      <div className="h-24 rounded-md bg-muted"></div>
      <div className="h-24 rounded-md bg-muted"></div>
    </div>;
  }

  return (
    <div className="space-y-4">
      <button className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
        Add Note
      </button>

      {notes.length === 0 ? (
        <p className="text-center text-muted-foreground">No notes yet</p>
      ) : (
        notes.map(note => (
          <div key={note.id} className="rounded-md border p-3">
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
const EntityActivity: React.FC<{ entityId: string; entityType: string }> = ({ entityId, entityType }) => {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Recent activity</p>
      
      <ul className="space-y-4">
        <li className="flex items-start gap-3">
          <div className="mt-1 h-2 w-2 rounded-full bg-blue-500"></div>
          <div>
            <p className="text-sm">Email sent</p>
            <p className="text-xs text-muted-foreground">2 days ago</p>
          </div>
        </li>
        <li className="flex items-start gap-3">
          <div className="mt-1 h-2 w-2 rounded-full bg-green-500"></div>
          <div>
            <p className="text-sm">Added to project</p>
            <p className="text-xs text-muted-foreground">1 week ago</p>
          </div>
        </li>
        <li className="flex items-start gap-3">
          <div className="mt-1 h-2 w-2 rounded-full bg-purple-500"></div>
          <div>
            <p className="text-sm text-muted-foreground">Tagged as &quot;Lead&quot;</p>
            <p className="text-xs text-muted-foreground">1 week ago</p>
          </div>
        </li>
      </ul>
    </div>
  );
};

// AI tab content
const EntityAI: React.FC<{ entity: any; entityType: string }> = ({ entity, entityType }) => {
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">AI Assistant</p>
      
      <div className="space-y-2">
        <button className="w-full rounded-md border bg-muted p-2 text-left text-sm hover:bg-muted/80">
          Generate email draft
        </button>
        <button className="w-full rounded-md border bg-muted p-2 text-left text-sm hover:bg-muted/80">
          Suggest follow-up reminder
        </button>
        <button className="w-full rounded-md border bg-muted p-2 text-left text-sm hover:bg-muted/80">
          Analyze communication history
        </button>
        <button className="w-full rounded-md border bg-muted p-2 text-left text-sm hover:bg-muted/80">
          Summarize notes
        </button>
      </div>
      
      <div className="rounded-md border p-3">
        <p className="text-sm font-medium">AI Tips</p>
        <p className="mt-2 text-sm">
          {entityType === 'contact' 
            ? `${entity.first_name} hasn't been contacted in 14 days. Consider sending a follow-up email.` 
            : `No recent activity with ${entity.name}. Consider scheduling a check-in.`}
        </p>
      </div>
    </div>
  );
}; 