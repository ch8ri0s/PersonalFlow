// Export types
export interface EnhancementResult {
    field: string;
    oldValue: string | null;
    newValue: string | null;
    confidence: number;
  }
  
  export interface Relationship {
    id: string;
    type: 'colleague' | 'former_colleague' | 'manager' | 'report' | 'partner' | string;
    person: {
      id?: string;
      name: string;
      job_title?: string;
      company?: string;
    };
    confidence: number;
  }
  
  export interface EnhancementProgressStep {
    id: string;
    label: string;
    status: 'waiting' | 'in-progress' | 'completed' | 'error';
  }
  
  // Export components
  export { EnhancementSidebar } from './EnhancementSidebarPortal'; // Use the portal version
  export { ChangeHighlighter } from './ChangeHighlighter';
  export { ConfidenceIndicator } from './ConfidenceIndicator';
  export { EnhancementProgress } from './EnhancementProgress';
  export { RelationshipDiscovery } from './RelationshipDiscovery';
  
  // Import CSS for components that use it
  import './EnhancementSidebar.css';
  import './EnhancementProgress.css';
  import './ConfidenceIndicator.css';
  import './RelationshipDiscovery.css';