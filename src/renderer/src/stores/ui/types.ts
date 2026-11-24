// SPDX-License-Identifier: EUPL-1.2
/**
 * UI Store types — shared type definitions and per-slice interfaces.
 *
 * The store is composed from focused slices (view mode, graph, drawer,
 * sidebars, nav rail, modals, loading, pagination). Each slice creator is
 * typed over the full {@link UIStore} so cross-slice actions can read/write
 * other slices via `get()`.
 */

import type { StateCreator } from 'zustand';

import type { GraphNodeMode } from '../../hooks/domain/useExpandCollapseGraph.positionCache';

// =============================================================================
// Domain types
// =============================================================================

export type ViewMode = 'classic' | 'graph';

export interface GraphStats {
  nodeCount: number;
  edgeCount: number;
  entityTypeCounts: Record<string, number>;
  availableTags: Array<{ id: string; name: string; color?: string }>;
}

export interface GraphModeState {
  centerEntityId: string | null;
  selectedNodeId: string | null;
  selectedNodeLabel: string | null;
  selectedNodeEntityType: string | null;
  zoom: number;
  searchOverlayOpen: boolean;
  nodeDetailOpen: boolean;
  graphViewMode: GraphNodeMode;
  graphStats: GraphStats;
}

export type PaginationSort = {
  field: string;
  direction: 'asc' | 'desc';
} | null;

export interface TablePaginationState {
  pageIndex: number;
  pageSize: number;
  sort: PaginationSort;
}

export interface ConfirmationOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'info';
  onConfirm: () => void | Promise<void>;
  onCancel?: () => void;
}

export type PaginationTable = 'contacts' | 'companies';

/**
 * The user's persisted sidebar preference: icon-only `rail` or expanded
 * `pinned`. Changed only by `togglePinned` (AD-104).
 */
export type SidebarMode = 'rail' | 'pinned';

/**
 * The derived sidebar state returned by `selectNavRailState`, verbatim the
 * sidebar root's `data-state` (AD-104). `hover-expanded` and `pinned` share
 * the 264px expanded layout; only `hover-expanded` is elevated.
 */
export type NavRailState = 'rail' | 'hover-expanded' | 'pinned';

// =============================================================================
// Slice interfaces
// =============================================================================

/**
 * The router `navigateClassic` drives, registered once by `AppRoutes`
 * (Story 86.6, AD-116). Plain functions, so `stores/` needs no router import.
 */
export interface ClassicRouter {
  /**
   * Navigate to an absolute Classic path. `onCommitted`, when given, runs at
   * most once: in the layout phase of the first commit whose location differs
   * from the one this navigation left (Story 86.9: no stale page). It is not
   * guaranteed to run — a later navigation replaces it, and a dropped
   * navigation or a remounted registration never reports — so a caller that
   * waits on it needs its own fallback. `state` (Story 70.6) is handed to
   * the router as the location state of the new entry.
   */
  navigate: (path: string, onCommitted?: () => void, state?: unknown) => void;
  /** The router's current pathname. */
  getPathname: () => string;
}

export interface ViewModeSlice {
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  /** Enter Graph mode, persisted. It never navigates: the URL stays. */
  switchToGraph: () => void;
  /**
   * Register the router `navigateClassic` uses. It is held in the slice's
   * closure, outside the persisted state. Returns the unregister function,
   * a no-op once a newer registration replaced this one.
   */
  registerClassicRouter: (router: ClassicRouter) => () => void;
  /**
   * Report that the shell (`AppShell`) mounted; returns the unmount report.
   * Held in the slice's closure, outside the persisted state, like the
   * router: `navigateClassic` defers leaving Graph mode only while the shell
   * is on screen (Story 86.9).
   */
  registerShellMount: () => () => void;
  /**
   * The one way to a shell route, in both modes (AD-116). Leaves Graph mode
   * (if in it) and closes the graph overlays, and navigates to `path`;
   * without a path the URL stays. From Graph mode with a path while the
   * shell is mounted, the router reaches `path` before the mode switches, so
   * the page at the previous URL never renders; if the router does not
   * report the navigation within `LEAVE_COMMIT_TIMEOUT_MS`, it leaves Graph
   * mode anyway and warns. From a shell-less route it leaves first, then
   * navigates. Resets the destination table's page index only when it
   * actually left Graph mode (AR16). `state`, with a path, becomes the new
   * location's router state (Story 70.6: the tray's Agent Activity).
   */
  navigateClassic: (path?: string, state?: unknown) => void;
}

export interface GraphSlice {
  graphMode: GraphModeState;
  setGraphCenterEntity: (entityId: string | null) => void;
  setGraphSelectedNode: (nodeId: string | null) => void;
  openGraphSearch: () => void;
  closeGraphSearch: () => void;
  openNodeDetail: (
    nodeId: string,
    nodeLabel?: string | null,
    nodeEntityType?: string | null
  ) => void;
  closeNodeDetail: () => void;
  setGraphViewMode: (mode: GraphNodeMode) => void;
  setGraphStats: (stats: GraphStats) => void;
}

export interface SidebarSlice {
  detailsSidebarOpen: boolean;
  /** True only while the LinkedIn column is mounted (Story 87.5). */
  enhancementSidebarOpen: boolean;
  aiSidebarOpen: boolean;
  aiAssistantOpen: boolean;
  setDetailsSidebarOpen: (open: boolean) => void;
  setEnhancementSidebarOpen: (open: boolean) => void;
  setAiSidebarOpen: (open: boolean) => void;
  setAiAssistantOpen: (open: boolean) => void;
  toggleDetailsSidebar: () => void;
  toggleAiSidebar: () => void;
  toggleAiAssistant: () => void;
}

export interface NavRailSlice {
  /** Persisted through `persistedPref` as `personalflow:sidebarMode`. */
  sidebarMode: SidebarMode;
  /**
   * Persisted as `personalflow:sidebarExpandOnHover` (default `true`, never
   * written): pointer, hot-zone and focus expansion are allowed.
   */
  expandOnHover: boolean;
  /**
   * Persisted as `personalflow:railHintSeen` (any stored value reads `true`):
   * the first-run `RailHint` was shown or ruled out (Story 87.11).
   */
  railHintSeen: boolean;

  // Facts, recorded by intents (AD-105) — never read to decide layout.
  /** The pointer is over the sidebar or its left-edge hot-zone. */
  pointerInside: boolean;
  /** Focus is inside the sidebar (or a shell popover it owns). */
  focusInside: boolean;
  /** Open holds (activity popover, Epic 88); never below 0. */
  holdCount: number;
  /** Bumped by every keyboard (`:focus-visible`) entry from outside. */
  keyboardEntrySeq: number;
  /** Bumped by every sidebar `Esc` collapse request. */
  escapeSeq: number;

  // Committed by `useNavRailController` only.
  hoverExpanded: boolean;
  focusLatch: boolean;
  /** The root's own `width` transition is running. */
  transitioning: boolean;

  /** `window.innerWidth < NAV_PIN_MIN_WIDTH`; changed only by `viewportResized`. */
  viewportNarrow: boolean;
  /** `window.innerWidth < NAV_DEFAULT_PINNED_MIN_WIDTH`; changed only by `viewportResized`. */
  viewportCompact: boolean;

  /**
   * Flip `sidebarMode` between `rail` and `pinned`; its only writer. While
   * pinning is blocked (`selectPinBlockReason`) it changes nothing and
   * announces the reason; otherwise it writes the pref and announces
   * `sidebar.pinned` / `sidebar.unpinned` (Story 87.8).
   */
  togglePinned: () => void;
  /** Write `expandOnHover` through (Story 87.11's Settings toggle). */
  setExpandOnHover: (enabled: boolean) => void;
  /** Mark the first-run hint seen; the only writer of `railHintSeen`. */
  dismissHint: () => void;

  // Intents — facts only.
  pointerEntered: () => void;
  pointerLeft: () => void;
  focusEntered: (fromOutside: boolean, focusVisible: boolean) => void;
  focusLeft: () => void;
  escapePressed: () => void;
  holdOpen: () => void;
  /** Release one hold; never goes below 0. */
  releaseHold: () => void;
  /** The controller's `resize` listener: recompute the viewport flags. */
  viewportResized: (width: number) => void;

  // Commits — `useNavRailController` only.
  commitHoverExpanded: (expanded: boolean) => void;
  commitFocusLatch: (latched: boolean) => void;
  commitTransitioning: (transitioning: boolean) => void;
}

export interface TaskComposerSlice {
  /** The quick-create task dialog; `recordIds` are preselected records. */
  taskComposer: { open: boolean; recordIds: string[] };
  openTaskComposer: (recordIds?: string[]) => void;
  closeTaskComposer: () => void;
}

export interface ModalSlice {
  // Global Add Contact modal
  showGlobalAddModal: boolean;
  globalAddModalInitialData: Record<string, any>;
  submittingContact: boolean;
  // Global Add Company modal
  showGlobalAddCompanyModal: boolean;
  globalAddCompanyModalInitialData: Record<string, any>;
  // Confirmation modal
  confirmationModalOpen: boolean;
  confirmationModalLoading: boolean;
  confirmationOptions: ConfirmationOptions | null;
  // Command palette — the one open state every layout reads (Story 86.2)
  commandPaletteOpen: boolean;
  /**
   * Open modals, counted by `useModalPresence` (shadcn `Dialog` /
   * `AlertDialog`, `ConfirmationModal`, …). Read it through `selectModalOpen`.
   */
  modalCount: number;
  /**
   * Open non-modal layers (popovers, menus), counted by `useLayerPresence`.
   * Read it through `selectLayerOpen`; it never makes `selectModalOpen` true.
   */
  layerCount: number;

  setShowGlobalAddModal: (
    show: boolean,
    initialData?: Record<string, any>
  ) => void;
  setSubmittingContact: (submitting: boolean) => void;
  setShowGlobalAddCompanyModal: (
    show: boolean,
    initialData?: Record<string, any>
  ) => void;
  openConfirmation: (options: ConfirmationOptions) => void;
  closeConfirmation: () => void;
  setConfirmationLoading: (loading: boolean) => void;
  handleConfirm: () => Promise<void>;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleCommandPalette: () => void;
  incrementModalCount: () => void;
  /** Release one modal; never goes below 0. */
  decrementModalCount: () => void;
  incrementLayerCount: () => void;
  /** Release one layer; never goes below 0. */
  decrementLayerCount: () => void;
}

/** Why the pin / Menu button cannot pin right now (`selectPinBlockReason`). */
export type PinBlockReason = 'too-narrow' | 'linkedin-column';

/** Interpolation params of an announcement's translation key. */
export type AnnouncementParams = Record<string, string | number>;

/**
 * One status-region announcement (AD-111): a fully qualified translation key
 * (`sidebar.pinned`), its params, and a fresh `id` per call so repeating the
 * same key is still a change.
 */
export interface Announcement {
  id: number;
  key: string;
  params: AnnouncementParams | undefined;
}

/**
 * Status announcements (Story 87.8, AD-111). Stored only: nothing renders
 * `announcement` until Story 88.1 mounts the status region.
 */
export interface StatusSlice {
  announcement: Announcement | null;
  /** Store `{ id, key, params }` with a fresh `id`; `key` is fully qualified. */
  announce: (key: string, params?: AnnouncementParams) => void;
}

export interface LoadingSlice {
  globalLoading: boolean;
  loadingMessage: string | null;
  setGlobalLoading: (loading: boolean, message?: string | null) => void;
}

export interface PaginationSlice {
  paginationState: {
    contacts: TablePaginationState;
    companies: TablePaginationState;
  };
  setPaginationFor: (
    table: PaginationTable,
    state: TablePaginationState
  ) => void;
  resetPaginationFor: (table: PaginationTable) => void;
}

/**
 * The complete UI store — the intersection of every slice. All slice creators
 * are typed over this so cross-slice reads/writes via `get()` type-check.
 */
export type UIStore = ViewModeSlice &
  GraphSlice &
  SidebarSlice &
  NavRailSlice &
  StatusSlice &
  ModalSlice &
  TaskComposerSlice &
  LoadingSlice &
  PaginationSlice;

/**
 * Shared `StateCreator` shape for a slice. The devtools mutator tuple enables
 * the `set(partial, replace, actionName)` signature used throughout.
 */
export type UISliceCreator<TSlice> = StateCreator<
  UIStore,
  [['zustand/devtools', never]],
  [],
  TSlice
>;
