// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Tag } from 'lucide-react';

interface AutoTagOptionProps {
  autoTag: boolean;
  tagName?: string;
  onAutoTagChange: (value: boolean) => void;
  onTagNameChange: (value: string) => void;
}

export const AutoTagOption: React.FC<AutoTagOptionProps> = ({
  autoTag,
  tagName,
  onAutoTagChange,
  onTagNameChange,
}) => {
  return (
    <div>
      <label className="flex items-start cursor-pointer">
        <input
          data-testid="import-options-panel-auto-tag"
          type="checkbox"
          checked={autoTag}
          onChange={(e) => onAutoTagChange(e.target.checked)}
          className="mt-1 mr-3"
        />
        <div className="flex-1">
          <div className="flex items-center">
            <Tag className="w-4 h-4 mr-2 text-muted-foreground" />
            <span className="font-medium text-sm text-foreground">
              Auto-Tag Imported Contacts
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Tag all imported contacts for easy identification and filtering
          </p>
        </div>
      </label>
      {autoTag && (
        <input
          data-testid="import-options-panel-tag-name"
          type="text"
          value={tagName}
          onChange={(e) => onTagNameChange(e.target.value)}
          placeholder="Tag name"
          className="mt-2 w-full px-3 py-2 border border-transparent rounded-lg text-sm bg-transparent text-foreground focus:bg-[var(--surface-subtle)] focus:outline-none"
        />
      )}
    </div>
  );
};
