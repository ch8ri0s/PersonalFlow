/**
 * WikiLink TipTap Extension
 *
 * Custom inline node extension for Obsidian-style [[backlinks]].
 * Based on TipTap's Mention pattern with Suggestion utility.
 *
 * Story 17.1, Task 2
 */
import { Node, mergeAttributes } from '@tiptap/core';
import { type SuggestionOptions } from '@tiptap/suggestion';
import type { PluginKey } from '@tiptap/pm/state';

export interface WikiLinkAttributes {
  entityId: string | null;
  entityName: string | null;
  entityType: string | null;
}

export interface WikiLinkOptions {
  HTMLAttributes: Record<string, unknown>;
  suggestion: Omit<SuggestionOptions, 'editor'>;
  onWikiLinkClick?: (attrs: WikiLinkAttributes) => void;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    wikiLink: {
      insertWikiLink: (attrs: WikiLinkAttributes) => ReturnType;
    };
  }
}

export const WikiLink = Node.create<WikiLinkOptions>({
  name: 'wikiLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return {
      HTMLAttributes: {
        class: 'wiki-link',
      },
      suggestion: {
        char: '[[',
        pluginKey: 'wikiLinkSuggestion' as unknown as PluginKey,
        allowSpaces: true,
        command: ({ editor, range, props }) => {
          editor
            .chain()
            .focus()
            .insertContentAt(range, [
              {
                type: this.name,
                attrs: {
                  entityId: props.entityId,
                  entityName: props.entityName,
                  entityType: props.entityType,
                },
              },
              { type: 'text', text: ' ' },
            ])
            .run();
        },
      },
      onWikiLinkClick: undefined,
    };
  },

  addAttributes() {
    return {
      entityId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-entity-id'),
        renderHTML: (attributes) => ({
          'data-entity-id': attributes.entityId,
        }),
      },
      entityName: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-entity-name'),
        renderHTML: (attributes) => ({
          'data-entity-name': attributes.entityName,
        }),
      },
      entityType: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-entity-type'),
        renderHTML: (attributes) => ({
          'data-entity-type': attributes.entityType,
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'span[data-wiki-link]',
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(
        {
          'data-wiki-link': '',
          class: 'wiki-link',
          'data-testid': `wiki-link-${node.attrs.entityId || 'unknown'}`,
        },
        this.options.HTMLAttributes,
        HTMLAttributes
      ),
      `${node.attrs.entityName || ''}`,
    ];
  },

  renderText({ node }) {
    return `[[${node.attrs.entityName || ''}]]`;
  },

  addCommands() {
    return {
      insertWikiLink:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs,
          });
        },
    };
  },

  addNodeView() {
    return ({ node, HTMLAttributes }) => {
      const dom = document.createElement('span');
      const attrs = mergeAttributes(
        {
          'data-wiki-link': '',
          class:
            'wiki-link inline-flex items-center px-1.5 py-0.5 rounded-md bg-primary/10 text-primary text-sm font-medium cursor-pointer hover:bg-primary/20 transition-colors',
          'data-testid': `wiki-link-${node.attrs.entityId || 'unknown'}`,
        },
        this.options.HTMLAttributes,
        HTMLAttributes
      );

      Object.entries(attrs).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          dom.setAttribute(key, String(value));
        }
      });

      dom.textContent = node.attrs.entityName || '';
      dom.contentEditable = 'false';

      dom.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.options.onWikiLinkClick?.({
          entityId: node.attrs.entityId,
          entityName: node.attrs.entityName,
          entityType: node.attrs.entityType,
        });
      });

      return { dom };
    };
  },

  addKeyboardShortcuts() {
    return {
      Backspace: () =>
        this.editor.commands.command(({ tr, state }) => {
          let isWikiLink = false;
          const { selection } = state;
          const { empty, anchor } = selection;

          if (!empty) return false;

          state.doc.nodesBetween(anchor - 1, anchor, (node, pos) => {
            if (node.type.name === this.name) {
              isWikiLink = true;
              tr.insertText('', pos, pos + node.nodeSize);
              return false;
            }
          });

          return isWikiLink;
        }),
    };
  },
});
