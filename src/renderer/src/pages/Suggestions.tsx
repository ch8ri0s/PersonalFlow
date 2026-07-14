// SPDX-License-Identifier: EUPL-1.2
/**
 * Suggestions Page
 *
 * Displays the AI Suggestions Inbox for human review and approval.
 * Part of Story 2-6: Require Human Confirmation for AI Actions
 */

import React from 'react';
import { useTranslation } from '../hooks';
import { PageHeader } from '../components/molecules/PageHeader';
import {
  SuggestionsInbox,
  SyncConflictsSection,
} from '../components/suggestions';

export const Suggestions: React.FC = () => {
  const { tSuggestions } = useTranslation();

  return (
    <div className="container mx-auto px-4 pb-8">
      <PageHeader
        title={tSuggestions('title')}
        description={tSuggestions('description')}
      />

      {/* Story 53.2: sync conflicts land in this same Review Inbox page as
          another typed card section -- not a new bespoke inbox (UX-DR7). */}
      <SyncConflictsSection className="mt-6" />
      <SuggestionsInbox className="mt-6" />
    </div>
  );
};

export default Suggestions;
