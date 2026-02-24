// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { ContactSuggestion } from '../../../../../types/shared/ContactSuggestion';
import type { ContactFormData } from '../utils/bulkAddHelpers';
import { BulkContactForm } from './BulkContactForm';

interface BulkContactItemProps {
  suggestion: ContactSuggestion;
  contactData: ContactFormData;
  isExcluded: boolean;
  onExcludeToggle: (excluded: boolean) => void;
  onInputChange: (field: keyof ContactFormData, value: string) => void;
}

export const BulkContactItem: React.FC<BulkContactItemProps> = ({
  suggestion,
  contactData,
  isExcluded,
  onExcludeToggle,
  onInputChange,
}) => {
  return (
    <div
      className={`contact-item ${isExcluded ? 'excluded' : ''}`}
      data-testid={`modal-bulk-add-contact-${suggestion.id}`}
    >
      <div
        className="contact-header"
        data-testid={`modal-bulk-add-contact-${suggestion.id}-header`}
      >
        <label className="include-checkbox">
          <input
            type="checkbox"
            checked={!isExcluded}
            onChange={(e) => onExcludeToggle(!e.target.checked)}
            data-testid={`modal-bulk-add-contact-${suggestion.id}-checkbox`}
          />
          <strong>{suggestion.name}</strong>
        </label>
        <span className="contact-email">{suggestion.email}</span>
      </div>

      {!isExcluded && (
        <BulkContactForm
          suggestion={suggestion}
          contactData={contactData}
          onInputChange={onInputChange}
        />
      )}
    </div>
  );
};
