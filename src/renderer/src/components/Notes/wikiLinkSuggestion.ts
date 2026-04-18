/**
 * WikiLink Suggestion Configuration
 *
 * Configures TipTap's Suggestion utility for [[ autocomplete.
 * Queries the Knowledge Graph via IPC for matching entities.
 *
 * Story 17.1, Task 2.2 / 2.4
 */
import { ReactRenderer } from '@tiptap/react';
import tippy, { type Instance as TippyInstance } from 'tippy.js';
import type { SuggestionOptions, SuggestionProps } from '@tiptap/suggestion';
import {
  WikiLinkSuggestionList,
  type WikiLinkSuggestionItem,
  type WikiLinkSuggestionListRef,
} from './WikiLinkSuggestionList';
import { searchClient } from '../../ipc/clients';

export const wikiLinkSuggestion: Omit<
  SuggestionOptions<WikiLinkSuggestionItem>,
  'editor'
> = {
  char: '[[',
  allowSpaces: true,

  items: async ({ query }): Promise<WikiLinkSuggestionItem[]> => {
    if (!query || query.length < 1) {
      return [];
    }

    try {
      const response = await searchClient.fullText({
        query,
        entityTypes: ['Contact', 'Company', 'Note'],
      });

      if (!response.success || !response.data) {
        return [];
      }

      // Map results to suggestion items, max 8 results
      return response.data.slice(0, 8).map((entity: any) => ({
        entityId: entity.id,
        entityName:
          entity.name || entity.properties?.first_name
            ? `${entity.properties?.first_name || ''} ${entity.properties?.last_name || ''}`.trim()
            : entity.properties?.content?.substring(0, 50) || 'Untitled',
        entityType: entity.type as 'Contact' | 'Company' | 'Note',
      }));
    } catch {
      return [];
    }
  },

  render: () => {
    let component: ReactRenderer<WikiLinkSuggestionListRef> | null = null;
    let popup: TippyInstance[] | null = null;

    return {
      onStart: (props: SuggestionProps<WikiLinkSuggestionItem>) => {
        component = new ReactRenderer(WikiLinkSuggestionList, {
          props: {
            ...props,
            isLoading: false,
          },
          editor: props.editor,
        });

        if (!props.clientRect) return;

        popup = tippy('body', {
          getReferenceClientRect: props.clientRect as () => DOMRect,
          appendTo: () => document.body,
          content: component.element,
          showOnCreate: true,
          interactive: true,
          trigger: 'manual',
          placement: 'bottom-start',
        });
      },

      onUpdate(props: SuggestionProps<WikiLinkSuggestionItem>) {
        component?.updateProps({
          ...props,
          isLoading: false,
        });

        if (!props.clientRect || !popup?.[0]) return;

        popup[0].setProps({
          getReferenceClientRect: props.clientRect as () => DOMRect,
        });
      },

      onKeyDown(props: { event: KeyboardEvent }) {
        if (props.event.key === 'Escape') {
          popup?.[0]?.hide();
          return true;
        }

        return component?.ref?.onKeyDown(props) ?? false;
      },

      onExit() {
        popup?.[0]?.destroy();
        component?.destroy();
        popup = null;
        component = null;
      },
    };
  },
};
