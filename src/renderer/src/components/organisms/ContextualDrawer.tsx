import React, { useEffect, useState } from 'react';
import { X, User, MessageSquare, Clock, LifeBuoy } from 'lucide-react';
import { cn } from '../../utils/cn';

// We'll use this later to create the Tabs UI components
const Tabs = ({
  tabs,
  activeTab,
  onTabChange,
}: {
  tabs: { id: string; label: string; icon: React.ReactNode }[];
  activeTab: string;
  onTabChange: (id: string) => void;
}) => {
  return (
    <div className="border-b border-border">
      <div className="flex">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={cn(
              'flex items-center border-b-2 px-4 py-2 text-sm font-medium transition-colors',
              activeTab === tab.id
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
            )}
          >
            {tab.icon && <span className="mr-2">{tab.icon}</span>}
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
};

interface ContextualDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  entity?: any;
  entityType?: 'contact' | 'company' | 'note';
}

export const ContextualDrawer: React.FC<ContextualDrawerProps> = ({
  isOpen,
  onClose,
  entity,
  entityType = 'contact',
}) => {
  const [activeTab, setActiveTab] = useState('details');
  
  const tabs = [
    { id: 'details', label: 'Details', icon: <User size={16} /> },
    { id: 'activity', label: 'Activity', icon: <Clock size={16} /> },
    { id: 'ai', label: 'AI Assistant', icon: <LifeBuoy size={16} /> },
  ];
  
  // Trap focus within the drawer when open
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
    }
    
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);
  
  if (!isOpen) return null;
  
  return (
    <>
      {/* Backdrop overlay */}
      <div 
        className="fixed inset-0 z-40 bg-black/20 lg:bg-transparent"
        onClick={onClose}
      />
      
      {/* Drawer panel */}
      <div
        className={cn(
          'fixed right-0 top-0 z-50 flex h-full w-drawer max-w-[90vw] flex-col border-l border-border bg-card shadow-lg',
          'animate-slide-in transition-all duration-300 ease-in-out'
        )}
      >
        {/* Header */}
        <div className="flex h-toolbar items-center justify-between border-b border-border p-4">
          <h2 className="text-lg font-semibold text-foreground">
            {entityType === 'contact'
              ? `${entity?.first_name || ''} ${entity?.last_name || ''}`
              : entityType === 'company'
              ? entity?.name
              : 'Details'}
          </h2>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent/10 hover:text-foreground"
          >
            <X size={20} />
          </button>
        </div>
        
        {/* Tabs */}
        <Tabs tabs={tabs} activeTab={activeTab} onTabChange={setActiveTab} />
        
        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4">
          {activeTab === 'details' && (
            <div className="space-y-6">
              {/* Entity details would go here */}
              <div className="space-y-1">
                <h3 className="text-sm font-medium text-muted-foreground">Contact Information</h3>
                <div className="rounded-md border border-border bg-background p-3">
                  {entity ? (
                    <div className="space-y-2">
                      {entity.email && (
                        <div>
                          <span className="text-xs text-muted-foreground">Email</span>
                          <p className="text-sm text-foreground">{entity.email}</p>
                        </div>
                      )}
                      {entity.phone && (
                        <div>
                          <span className="text-xs text-muted-foreground">Phone</span>
                          <p className="text-sm text-foreground">{entity.phone}</p>
                        </div>
                      )}
                      {entity.company && (
                        <div>
                          <span className="text-xs text-muted-foreground">Company</span>
                          <p className="text-sm text-foreground">{entity.company}</p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex h-16 items-center justify-center">
                      <p className="text-sm text-muted-foreground">No contact selected</p>
                    </div>
                  )}
                </div>
              </div>
              
              {/* Tags section */}
              <div className="space-y-1">
                <h3 className="text-sm font-medium text-muted-foreground">Tags</h3>
                <div className="rounded-md border border-border bg-background p-3">
                  <div className="flex flex-wrap gap-1">
                    {entity?.tags?.length > 0 ? (
                      entity.tags.map((tag: any) => (
                        <span
                          key={tag.id}
                          className="inline-flex items-center rounded-full bg-primary/10 px-2 py-1 text-xs font-medium text-primary"
                        >
                          {tag.name}
                        </span>
                      ))
                    ) : (
                      <p className="text-sm text-muted-foreground">No tags</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
          
          {activeTab === 'activity' && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-medium text-muted-foreground">Recent Activity</h3>
                
                <div className="space-y-3">
                  {/* Sample activities */}
                  <div className="rounded-md border border-border bg-background p-3">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-xs font-medium text-foreground">Email sent</span>
                      <span className="text-xs text-muted-foreground">2 days ago</span>
                    </div>
                    <p className="text-sm text-muted-foreground">Follow-up regarding project timeline</p>
                  </div>
                  
                  <div className="rounded-md border border-border bg-background p-3">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-xs font-medium text-foreground">Note added</span>
                      <span className="text-xs text-muted-foreground">1 week ago</span>
                    </div>
                    <p className="text-sm text-muted-foreground">Discussed new partnership opportunities</p>
                  </div>
                  
                  <div className="rounded-md border border-border bg-background p-3">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-xs font-medium text-foreground">Task completed</span>
                      <span className="text-xs text-muted-foreground">2 weeks ago</span>
                    </div>
                    <p className="text-sm text-muted-foreground">Sent contract for review</p>
                  </div>
                </div>
              </div>
            </div>
          )}
          
          {activeTab === 'ai' && (
            <div className="flex h-full flex-col">
              {/* Chat messages */}
              <div className="flex-1 space-y-4 overflow-y-auto pb-4">
                {/* AI message */}
                <div className="flex items-start">
                  <div className="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <LifeBuoy size={16} />
                  </div>
                  <div className="rounded-lg rounded-tl-none bg-accent/10 p-3">
                    <p className="text-sm text-foreground">
                      Hi, I&apos;m your PersonalFlow AI assistant. How can I help you with this contact today?
                    </p>
                  </div>
                </div>
                
                {/* User message */}
                <div className="flex items-start justify-end">
                  <div className="rounded-lg rounded-tr-none bg-primary p-3">
                    <p className="text-sm text-primary-foreground">
                      Can you generate a follow-up email template for this contact?
                    </p>
                  </div>
                  <div className="ml-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <User size={16} />
                  </div>
                </div>
                
                {/* AI response */}
                <div className="flex items-start">
                  <div className="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <LifeBuoy size={16} />
                  </div>
                  <div className="rounded-lg rounded-tl-none bg-accent/10 p-3">
                    <p className="text-sm text-foreground">
                      Here&apos;s a follow-up email template you can use:
                    </p>
                    <div className="mt-2 rounded border border-border bg-background p-2">
                      <p className="text-sm text-foreground">
                        Subject: Follow-up: Our Recent Conversation<br /><br />
                        Hi [Name],<br /><br />
                        I hope this email finds you well. I wanted to follow up on our recent conversation about [topic].<br /><br />
                        [Personalized content would go here]<br /><br />
                        Looking forward to your thoughts.<br /><br />
                        Best regards,<br />
                        [Your Name]
                      </p>
                    </div>
                  </div>
                </div>
              </div>
              
              {/* Chat input */}
              <div className="mt-auto border-t border-border pt-4">
                <form className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Ask the AI assistant..."
                    className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                  />
                  <button
                    type="submit"
                    className="flex h-9 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                  >
                    <MessageSquare size={16} className="mr-1" />
                    <span>Send</span>
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}; 