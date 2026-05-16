// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

export interface DrawerEntityAIProps {
  entity: any;
  entityType: string;
  'data-testid'?: string;
}

/**
 * AI tab content for the ContextualDrawer.
 * Renders quick AI actions and a tips card.
 */
export const DrawerEntityAI: React.FC<DrawerEntityAIProps> = ({
  entity,
  entityType,
  'data-testid': dataTestId,
}) => {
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
            ? `${entity.firstName} hasn't been contacted in 14 days. Consider sending a follow-up email.`
            : `No recent activity with ${entity.name}. Consider scheduling a check-in.`}
        </p>
      </div>
    </div>
  );
};
