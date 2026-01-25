import React from 'react';
import { Loader2, Mail } from 'lucide-react';

interface LoadingStateProps {
  message: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({ message }) => (
  <div
    className="flex items-center justify-center py-8"
    data-testid="gmail-suggestions-panel-loading"
  >
    <Loader2 className="h-6 w-6 animate-spin mr-2" />
    <span className="text-muted-foreground">{message}</span>
  </div>
);

interface EmptyStateProps {
  userEmail?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ userEmail }) => (
  <div className="text-center py-8" data-testid="gmail-suggestions-panel-empty">
    <Mail className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
    <p className="text-sm text-muted-foreground">No Gmail suggestions found</p>
    {userEmail && (
      <p
        className="text-xs text-muted-foreground mt-1"
        data-testid="gmail-suggestions-panel-user-email"
      >
        Connected as: {userEmail}
      </p>
    )}
  </div>
);
