// SPDX-License-Identifier: EUPL-1.2
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ExternalLink, Loader2, Plus, X } from 'lucide-react';
import {
  Badge,
  Button,
  Input,
  Label,
  Popover,
  PopoverTrigger,
  PopoverContent,
  Switch,
} from '../ui';
import { useContactTags } from '../../hooks';
import type { UseStreamlinedContactFormReturn } from '../../hooks/domain/useStreamlinedContactForm';
import type {
  StreamlinedContactData,
  WorkflowOptions,
} from '../../types/streamlinedContact';
import { linkedinClient } from '../../ipc/clients';
import { useHiddenSources } from '../../hooks/app/useHiddenSources';

interface StreamlinedContactAdvancedProps {
  formHook: UseStreamlinedContactFormReturn;
}

// Helper components to reduce complexity
const ContactInfoSection: React.FC<{
  formData: any;
  updateFormField: (field: keyof StreamlinedContactData, value: any) => void;
  /** Absent while LinkedIn is hidden (Story 89.2): the URL stays editable. */
  onLinkedInSearch?: () => void;
  searchDisabled: boolean;
}> = ({ formData, updateFormField, onLinkedInSearch, searchDisabled }) => (
  <div>
    <Label htmlFor="linkedinUrl">LinkedIn URL</Label>
    <div className="flex gap-2">
      <Input
        id="linkedinUrl"
        data-focus-field="linkedinUrl"
        value={formData.linkedinUrl}
        onChange={(e) => updateFormField('linkedinUrl', e.target.value)}
        placeholder="https://linkedin.com/in/johndoe"
        className="bg-input-background"
      />
      {onLinkedInSearch && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onLinkedInSearch}
          disabled={searchDisabled}
          aria-label="Search LinkedIn in browser"
          data-testid="linkedin-search-button"
        >
          <ExternalLink className="h-4 w-4" />
        </Button>
      )}
    </div>
  </div>
);

const TagsSection: React.FC<{
  tags: string[];
  onTagsChange: (tags: string[]) => void;
}> = ({ tags, onTagsChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  const { availableTags, isLoadingTags } = useContactTags();

  const filteredTags = useMemo(() => {
    const selectedLower = new Set(tags.map((t) => t.toLowerCase()));
    const lowerSearch = searchValue.toLowerCase().trim();
    return availableTags.filter((t) => {
      if (selectedLower.has(t.toLowerCase())) return false;
      if (lowerSearch && !t.toLowerCase().includes(lowerSearch)) return false;
      return true;
    });
  }, [availableTags, tags, searchValue]);

  const canCreateNew = useMemo(() => {
    if (!searchValue.trim()) return false;
    const lower = searchValue.toLowerCase().trim();
    const allLower = new Set([
      ...availableTags.map((t) => t.toLowerCase()),
      ...tags.map((t) => t.toLowerCase()),
    ]);
    return !allLower.has(lower);
  }, [searchValue, availableTags, tags]);

  const addTag = useCallback(
    (value: string) => {
      const trimmed = value.trim();
      if (!trimmed) return;
      if (tags.some((t) => t.toLowerCase() === trimmed.toLowerCase())) return;
      onTagsChange([...tags, trimmed]);
      setSearchValue('');
      setHighlightIndex(-1);
    },
    [tags, onTagsChange]
  );

  const removeTag = useCallback(
    (tag: string) => {
      onTagsChange(tags.filter((t) => t !== tag));
    },
    [tags, onTagsChange]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      const totalItems = filteredTags.length + (canCreateNew ? 1 : 0);
      if (e.key === 'ArrowDown' && totalItems > 0) {
        e.preventDefault();
        setHighlightIndex((prev) => (prev + 1) % totalItems);
      } else if (e.key === 'ArrowUp' && totalItems > 0) {
        e.preventDefault();
        setHighlightIndex((prev) => (prev <= 0 ? totalItems - 1 : prev - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (highlightIndex >= 0 && highlightIndex < filteredTags.length) {
          addTag(filteredTags[highlightIndex]);
        } else if (canCreateNew) {
          addTag(searchValue);
        }
      } else if (e.key === 'Escape') {
        setIsOpen(false);
      }
    },
    [filteredTags, canCreateNew, highlightIndex, searchValue, addTag]
  );

  const handleOpenChange = useCallback((open: boolean) => {
    setIsOpen(open);
    if (open) {
      setSearchValue('');
      setHighlightIndex(-1);
      // Focus input after popover renders
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, []);

  return (
    <div>
      <Label>Tags</Label>
      <div className="flex flex-wrap items-center gap-2 mt-1.5">
        {tags.map((tag) => (
          <Badge
            key={tag}
            variant="outline"
            className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 text-sm rounded-full"
          >
            <span>{tag}</span>
            <button
              type="button"
              onClick={() => removeTag(tag)}
              className="rounded-full p-0.5 hover:bg-muted-foreground/20 transition-colors"
              aria-label={`Remove ${tag} tag`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </Badge>
        ))}

        <Popover open={isOpen} onOpenChange={handleOpenChange}>
          <PopoverTrigger>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <Plus className="h-4 w-4" />
              Add Tag
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 p-3">
            <div className="space-y-2">
              <div className="relative">
                <Input
                  ref={inputRef}
                  placeholder="Search or create tag..."
                  value={searchValue}
                  onChange={(e) => {
                    setSearchValue(e.target.value);
                    setHighlightIndex(-1);
                  }}
                  onKeyDown={handleKeyDown}
                  className="h-8 text-sm pr-8"
                  autoComplete="off"
                />
                {searchValue && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchValue('');
                      setHighlightIndex(-1);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              <div className="max-h-40 overflow-y-auto space-y-0.5">
                {isLoadingTags ? (
                  <div className="flex items-center justify-center py-3 text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    <span className="text-xs">Loading tags...</span>
                  </div>
                ) : filteredTags.length > 0 ? (
                  filteredTags.map((tag, idx) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => addTag(tag)}
                      className={`w-full text-left px-2 py-1.5 text-sm rounded transition-colors ${
                        idx === highlightIndex
                          ? 'bg-accent text-accent-foreground'
                          : 'hover:bg-muted'
                      }`}
                    >
                      {tag}
                    </button>
                  ))
                ) : !canCreateNew && searchValue ? (
                  <p className="text-xs text-muted-foreground text-center py-2">
                    Tag already added
                  </p>
                ) : !searchValue ? (
                  <p className="text-xs text-muted-foreground text-center py-2">
                    Type to search or create
                  </p>
                ) : null}
              </div>

              {canCreateNew && (
                <div className="pt-1.5 border-t">
                  <button
                    type="button"
                    onClick={() => addTag(searchValue)}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 text-sm rounded transition-colors ${
                      highlightIndex === filteredTags.length
                        ? 'bg-accent text-accent-foreground'
                        : 'bg-primary/10 hover:bg-primary/20 text-primary'
                    }`}
                  >
                    <Plus className="h-3 w-3" />
                    <span>
                      Create <strong>"{searchValue.trim()}"</strong>
                    </span>
                  </button>
                </div>
              )}
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
};

const ProcessingOptionsSection: React.FC<{
  workflowOptions: any;
  updateWorkflowOption: <K extends keyof WorkflowOptions>(
    key: K,
    value: WorkflowOptions[K]
  ) => void;
}> = ({ workflowOptions, updateWorkflowOption }) => (
  <div className="space-y-3">
    <Label className="text-sm font-medium">Processing Options</Label>

    {/* Simplified to only show duplicate detection toggle */}
    <div className="flex items-center justify-between">
      <div className="flex flex-col">
        <span className="text-sm">Skip duplicate check</span>
        <span className="text-xs text-gray-500">
          Create contact without checking for duplicates
        </span>
      </div>
      <Switch
        checked={workflowOptions.skipDuplicateCheck || false}
        onCheckedChange={(checked) =>
          updateWorkflowOption('skipDuplicateCheck', checked)
        }
      />
    </div>
  </div>
);

export const StreamlinedContactAdvanced: React.FC<
  StreamlinedContactAdvancedProps
> = ({ formHook }) => {
  const { formData, workflowOptions, updateFormField, updateWorkflowOption } =
    formHook;
  const { isHidden } = useHiddenSources();

  const handleLinkedInSearch = useCallback(async () => {
    const query = [formData.firstName, formData.lastName, formData.companyName]
      .filter(Boolean)
      .join(' ');
    if (!query.trim()) return;

    await linkedinClient.searchWithManualSelection({ query });
  }, [formData.firstName, formData.lastName, formData.companyName]);

  const handleTagsChange = useCallback(
    (newTags: string[]) => updateFormField('tags', newTags),
    [updateFormField]
  );

  return (
    <div className="space-y-4 pt-4 border-t">
      <TagsSection tags={formData.tags || []} onTagsChange={handleTagsChange} />

      <ContactInfoSection
        formData={formData}
        updateFormField={updateFormField}
        onLinkedInSearch={
          isHidden('linkedin') ? undefined : handleLinkedInSearch
        }
        searchDisabled={!formData.firstName && !formData.lastName}
      />

      <ProcessingOptionsSection
        workflowOptions={workflowOptions}
        updateWorkflowOption={updateWorkflowOption}
      />
    </div>
  );
};

export default StreamlinedContactAdvanced;
