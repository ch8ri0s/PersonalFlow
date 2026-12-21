// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared `vi.mock` stubs for the shell's heavy children (Story 86.3).
 *
 * Used by the shell tests (`AppShell*.test.tsx`, and through
 * `modeSwitchHarness` the mode-switch ones), which used to carry their own
 * copies of the same ~11 stubs (Sonar counts test files in its new-code
 * duplication gate). Importing this module registers the mocks, so import it
 * BEFORE the module under test.
 *
 * The stubs keep the real test ids the shell wiring relies on
 * (`sidebar-toggle-btn`, `view-mode-classic`, `view-mode-graph`; the top
 * bar renders the real `topbar-command-pill`), call the
 * props they receive, expose state through `data-*` attributes, and count
 * their mounts in `shellMounts` so a test can prove the chrome mounts once.
 */
import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { vi } from 'vitest';
import {
  useUIStore,
  selectNavRailState,
} from '../../../../../src/renderer/src/stores/uiStore';

/**
 * The real Menu button (`PinControl`, Story 87.8) toggles the pin from the
 * store itself; the stub does the same. Read at click time, after hoisting.
 */
function toggleStorePin(): void {
  useUIStore.getState().togglePinned();
}

const { shellMounts, shellFormCreate, shellRailFailure, shellRegionFailure } =
  vi.hoisted(() => ({
    shellMounts: {} as Record<string, number>,
    // While `graph` is set, the Graph sidebar stub throws on render (Story
    // 86.7), so a test can show the shell's rail boundary catching it.
    shellRailFailure: { graph: false },
    // DW-233: while a flag is set, that region's stub throws on render (the top
    // bar, the AI chat panel, the command palette overlay), so a test can show
    // the region's boundary containing it.
    shellRegionFailure: { topBar: false, aiChat: false, overlay: false },
    // Stands in for FormVariant's own workflow create (Story 86.5): the stub's
    // submit calls it once before the post-create callback, so a test can prove
    // a submit creates exactly once — and never again from a layout.
    shellFormCreate: vi.fn(),
  }));

/** Counts one mount of `name` in `shellMounts`. */
function useMountCount(name: string): void {
  useEffect(() => {
    shellMounts[name] = (shellMounts[name] ?? 0) + 1;
  }, [name]);
}

/** Clears the mount counts and the failures; call in `beforeEach`. */
function resetShellMounts(): void {
  for (const name of Object.keys(shellMounts)) {
    delete shellMounts[name];
  }
  shellRailFailure.graph = false;
  shellRegionFailure.topBar = false;
  shellRegionFailure.aiChat = false;
  shellRegionFailure.overlay = false;
}

/**
 * Every create-shaped call that reached `window.kg` (Story 86.5): a direct
 * method whose path names a create (`entity.create`, `createContact`, …) and
 * every `invoke` channel naming one — the path every `createIPCClient`
 * client (contact workflow, streamlined create) takes. Compare before/after
 * a submit to prove a layout reached no create path of its own.
 */
function kgCreateCalls(): string[] {
  const calls: string[] = [];
  const visit = (node: unknown, path: string, depth: number): void => {
    if (vi.isMockFunction(node)) {
      if (path === 'invoke') {
        for (const [channel] of node.mock.calls) {
          if (/create/i.test(String(channel))) calls.push(`invoke ${channel}`);
        }
      } else if (/create/i.test(path)) {
        node.mock.calls.forEach(() => calls.push(path));
      }
      return;
    }
    if (depth > 3 || node === null || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      visit(value, path ? `${path}.${key}` : key, depth + 1);
    }
  };
  visit(window.kg, '', 0);
  return calls;
}

export {
  shellMounts,
  resetShellMounts,
  shellFormCreate,
  shellRailFailure,
  shellRegionFailure,
  kgCreateCalls,
};

// ── Hooks ───────────────────────────────────────────────────────────────────
vi.mock('../../../../../src/renderer/src/hooks/app/useTheme', () => ({
  useTheme: () => ({ themeMode: 'light', setThemeMode: vi.fn() }),
}));

// ── Any create mutation from a layout would land here ──────────────────────
vi.mock('../../../../../src/renderer/src/services/UnifiedDataService', () => {
  const query = vi.fn();
  return { dataService: { query }, default: { query } };
});

// ── Top bar: real test ids, wired to the props the layout passes ──────────
// The command pill is the real one (Story 87.9): it reads the store itself,
// in Classic and Graph mode alike.
vi.mock('../../../../../src/renderer/src/components/TopBar', async () => {
  const { CommandPill } = await vi.importActual<
    typeof import('../../../../../src/renderer/src/components/TopBar/CommandPill')
  >('../../../../../src/renderer/src/components/TopBar/CommandPill');
  return {
    TopBar: ({
      themeMode,
      setThemeMode,
      onToggleAiAssistant,
      aiToggleRef,
      onViewModeChange,
    }: {
      themeMode: string;
      setThemeMode: (theme: 'light' | 'dark' | 'system') => void;
      onToggleAiAssistant?: () => void;
      aiToggleRef?: React.Ref<HTMLButtonElement>;
      onViewModeChange?: (mode: 'classic' | 'graph') => void;
    }) => {
      useMountCount('topBar');
      if (shellRegionFailure.topBar) throw new Error('top bar exploded');
      return (
        <div data-testid="mock-topbar" data-theme-mode={themeMode}>
          <button
            type="button"
            data-testid="sidebar-toggle-btn"
            onClick={() => toggleStorePin()}
          >
            menu
          </button>
          <CommandPill />
          <button
            type="button"
            data-testid="mock-ai-toggle"
            ref={aiToggleRef}
            onClick={onToggleAiAssistant}
          >
            ai
          </button>
          <button
            type="button"
            data-testid="mock-topbar-theme-light"
            onClick={() => setThemeMode('light')}
          >
            light
          </button>
          <button
            type="button"
            data-testid="view-mode-classic"
            onClick={() => onViewModeChange?.('classic')}
          >
            classic
          </button>
          <button
            type="button"
            data-testid="view-mode-graph"
            onClick={() => onViewModeChange?.('graph')}
          >
            graph
          </button>
        </div>
      );
    },
  };
});

// ── Sidebars: expose the props they receive; the Classic one links pages ──
// The Classic rail content (`railRegistry.classic` → `ClassicRail` → the nav
// groups, Story 87.3). The real sidebar frame renders around it.
vi.mock(
  '../../../../../src/renderer/src/components/sidebar/RailGroups',
  () => ({
    RailGroups: ({
      navRailState,
      activeNavRoute,
    }: {
      navRailState: string;
      activeNavRoute: string | null;
    }) => {
      useMountCount('sidebar');
      return (
        <div
          data-testid="classic-sidebar"
          data-collapsed={String(navRailState === 'rail')}
          data-active-nav-route={String(activeNavRoute)}
        >
          <Link to="/" data-testid="nav-home">
            home
          </Link>
          <Link to="/contacts" data-testid="nav-contacts">
            contacts
          </Link>
          <Link to="/companies" data-testid="nav-companies">
            companies
          </Link>
        </div>
      );
    },
  })
);
// The frame's Classic footer: its activity hook reaches IPC.
vi.mock(
  '../../../../../src/renderer/src/components/sidebar/RailFooter',
  () => ({
    RailFooter: () => <div data-testid="mock-rail-footer" />,
  })
);
// The Graph rail content (`railRegistry.graph`, Story 87.10) is lazy, so
// find it with `findBy`. `data-collapsed` mirrors the frame's rail state.
vi.mock('../../../../../src/renderer/src/graph-mode/GraphRail', () => ({
  default: () => {
    useMountCount('graphSidebar');
    const collapsed = useUIStore(
      (state) => selectNavRailState(state) === 'rail'
    );
    if (shellRailFailure.graph) throw new Error('graph rail exploded');
    return (
      <div data-testid="graph-sidebar" data-collapsed={String(collapsed)} />
    );
  },
}));

// ── Panels and overlays ─────────────────────────────────────────────────────
// The canvas is lazy behind the Graph slot (Story 86.7): `findBy` it too.
vi.mock('../../../../../src/renderer/src/graph-mode/GraphModeCanvas', () => ({
  GraphModeCanvas: () => {
    useMountCount('graphCanvas');
    return <div data-testid="mock-graph-canvas" />;
  },
}));
vi.mock('../../../../../src/renderer/src/components/AiChatSidebar', () => ({
  AiChatSidebar: ({
    onClose,
    currentPage,
    selectedData,
    triggerRef,
  }: {
    onClose: () => void;
    currentPage?: string;
    selectedData?: { entity_id?: string };
    triggerRef?: React.RefObject<HTMLElement | null>;
  }) => {
    useMountCount('aiChat');
    if (shellRegionFailure.aiChat) throw new Error('ai chat exploded');
    // Like the real panel (Story 38.5 AC #6): focus returns to the trigger
    // when the panel unmounts.
    useEffect(() => {
      const trigger = triggerRef?.current;
      return () => trigger?.focus();
    }, [triggerRef]);
    return (
      <div
        data-testid="mock-ai-chat"
        data-current-page={currentPage}
        data-entity-id={selectedData?.entity_id ?? ''}
      >
        {/* Uncontrolled: a typed draft survives only if the panel does. */}
        <textarea data-testid="mock-ai-chat-draft" aria-label="draft" />
        <button
          type="button"
          data-testid="mock-ai-chat-close"
          onClick={onClose}
        >
          close
        </button>
      </div>
    );
  },
}));
vi.mock('../../../../../src/renderer/src/components/CommandPalette', () => ({
  CommandPalette: ({ open }: { open: boolean }) => {
    useMountCount('commandPalette');
    if (shellRegionFailure.overlay) throw new Error('palette exploded');
    return <div data-testid="mock-command-palette" data-open={String(open)} />;
  },
}));
vi.mock('../../../../../src/renderer/src/components/FeedbackWidget', () => ({
  default: () => {
    useMountCount('feedbackWidget');
    return <div data-testid="mock-feedback-widget" />;
  },
}));
vi.mock('../../../../../src/renderer/src/components/CompanyModal', () => ({
  CompanyModal: ({
    open,
    onOpenChange,
    initialData,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    initialData?: { name?: string };
  }) => {
    useMountCount('companyModal');
    return (
      <div data-testid="mock-company-modal" data-open={String(open)}>
        <span data-testid="mock-company-modal-prefill">
          {initialData?.name ?? ''}
        </span>
        <button
          type="button"
          data-testid="mock-company-modal-close"
          onClick={() => onOpenChange(false)}
        >
          close
        </button>
      </div>
    );
  },
}));
vi.mock('../../../../../src/renderer/src/components/UpdateNotification', () => {
  const UpdateNotification = () => {
    useMountCount('updateNotification');
    return <div data-testid="mock-update-notification" />;
  };
  return { UpdateNotification, default: UpdateNotification };
});

// ContactModal stub: exposes `open` and the prefill, closes through
// `onOpenChange(false)`, and — when open — a button runs the form's create
// (`shellFormCreate`) then fires the post-create callback, the way the real
// modal does after FormVariant's workflow create succeeded (legacy 1-arg
// payload shape).
vi.mock('../../../../../src/renderer/src/components/ContactModal', () => ({
  ContactModal: ({
    open,
    onOpenChange,
    onSubmit,
    initialData,
  }: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSubmit: (data: unknown) => void | Promise<void>;
    initialData?: { firstName?: string };
  }) => {
    useMountCount('contactModal');
    return (
      <div data-testid="mock-contact-modal" data-open={String(open)}>
        <span data-testid="mock-contact-modal-prefill">
          {initialData?.firstName ?? ''}
        </span>
        <button
          type="button"
          data-testid="mock-contact-modal-close"
          onClick={() => onOpenChange(false)}
        >
          close
        </button>
        {open && (
          <button
            type="button"
            data-testid="mock-contact-modal-submit"
            onClick={() => {
              shellFormCreate();
              void onSubmit({
                streamlinedData: {
                  first_name: 'Key',
                  last_name: 'Only',
                  emails: [{ address: '', type: 'work', is_primary: false }],
                  phones: [],
                },
                workflowOptions: { backgroundMode: false },
              });
            }}
          >
            submit
          </button>
        )}
      </div>
    );
  },
}));
