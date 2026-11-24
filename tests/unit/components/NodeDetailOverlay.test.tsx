// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for NodeDetailOverlay — the graph-mode floating entity card.
 *
 * Focus areas (regressions fixed in the graph-view PR):
 * - Raw entity rows (Tag) carry `type`, not `entityType` — the overlay must
 *   normalize or it renders "Contact · Entity not found" for every tag.
 * - Related contacts (company employees / tagged contacts) arrive from the
 *   invoke client with camelCased keys AND from kg:entity:getBatch as
 *   hydrated flat contacts — both shapes must be tolerated.
 * - "Open in Classic" is hidden for types without a classic detail page.
 * - "Open in Classic" goes through `navigateClassic` (Story 86.9, AD-116):
 *   the entity's page, in Classic mode. A fake registered router stands in
 *   for AppRoutes' and reports each navigation committed at once.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tGraphMode: (key: string) => key,
  }),
}));

const mockEntityGet = vi.fn();
const mockRelationQuery = vi.fn();
const mockEntityGetBatch = vi.fn();
vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  entityDirectClient: { get: (...a: unknown[]) => mockEntityGet(...a) },
  kgRelationClient: { query: (...a: unknown[]) => mockRelationQuery(...a) },
  kgEntityClient: { getBatch: (...a: unknown[]) => mockEntityGetBatch(...a) },
}));

import { NodeDetailOverlay } from '../../../src/renderer/src/graph-mode/overlays/NodeDetailOverlay';
import { useUIStore } from '../../../src/renderer/src/stores/uiStore';
import type { ClassicRouter } from '../../../src/renderer/src/stores/uiStore';

/** Stands in for AppRoutes' router; each navigation commits at once. */
const mockRouterNavigate = vi.fn<ClassicRouter['navigate']>(
  (_path, onCommitted) => onCommitted?.()
);

describe('NodeDetailOverlay', () => {
  let unregisterRouter: () => void;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRelationQuery.mockResolvedValue({ success: true, data: [] });
    mockEntityGetBatch.mockResolvedValue({ success: true, data: [] });
    unregisterRouter = useUIStore.getState().registerClassicRouter({
      navigate: mockRouterNavigate,
      getPathname: () => '/contacts',
    });
  });

  afterEach(() => {
    unregisterRouter();
    localStorage.clear();
  });

  it('renders a Tag from a raw entity row (type, not entityType) with its tagged contacts', async () => {
    mockEntityGet.mockResolvedValue({
      success: true,
      data: {
        id: 'tag-1',
        type: 'Tag',
        name: 'Nexus-VIP',
        properties: { name: 'Nexus-VIP' },
      },
    });
    // One camelCased row (invoke-client deep transform) and one snake_case
    // row — both key shapes must resolve to contact ids.
    mockRelationQuery.mockResolvedValue({
      success: true,
      data: [
        {
          fromEntityId: 'c-1',
          toEntityId: 'tag-1',
          relationType: 'tagged_with',
        },
        {
          from_entity_id: 'c-2',
          to_entity_id: 'tag-1',
          relation_type: 'tagged_with',
        },
      ],
    });
    // kg:entity:getBatch returns hydrated flat contacts (firstName at top
    // level); also tolerate a raw properties bag.
    mockEntityGetBatch.mockResolvedValue({
      success: true,
      data: [
        { id: 'c-1', firstName: 'Nora', lastName: 'Vale' },
        { id: 'c-2', properties: { first_name: 'Milo', last_name: 'Reed' } },
      ],
    });

    const onFocusMember = vi.fn();
    render(
      <NodeDetailOverlay
        entityId="tag-1"
        onFocusMember={onFocusMember}
        isMemberVisible={(id) => id === 'c-1'}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Nexus-VIP')).toBeInTheDocument();
    });
    // Correct badge — not the old "Contact" fallback
    expect(screen.getByText('Tag')).toBeInTheDocument();

    // Story 61.4: each tagged contact is its own control, keyed by its id,
    // with names resolved from both row shapes — not one flattened string.
    const noraButton = await screen.findByTestId('node-detail-member-c-1');
    const miloButton = screen.getByTestId('node-detail-member-c-2');
    expect(noraButton).toHaveTextContent('Nora Vale');
    expect(miloButton).toHaveTextContent('Milo Reed');

    // `c-2` has no node in the graph — flagged, `c-1` is not.
    expect(
      screen.queryByTestId('node-detail-member-not-in-view-c-1')
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId('node-detail-member-not-in-view-c-2')
    ).toBeInTheDocument();

    // Activating one hops focus to that contact.
    await userEvent.click(noraButton);
    expect(onFocusMember).toHaveBeenCalledExactlyOnceWith('c-1');

    // Tagged-with relations were queried for this tag
    expect(mockRelationQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        to_entity_id: 'tag-1',
        relation_type: 'tagged_with',
      })
    );
    // No classic detail page for tags — button hidden
    expect(
      screen.queryByTestId('open-in-classic-button')
    ).not.toBeInTheDocument();
  });

  it('renders a hydrated Contact with info rows and opens it in classic view', async () => {
    useUIStore.getState().switchToGraph();
    mockEntityGet.mockResolvedValue({
      success: true,
      data: {
        id: 'ct-1',
        entityType: 'Contact',
        name: 'Jane Doe',
        jobTitle: 'CTO',
        company: 'Acme AG',
        email: 'jane@acme.test',
      },
    });

    render(<NodeDetailOverlay entityId="ct-1" />);

    await waitFor(() => {
      expect(screen.getByText('Jane Doe')).toBeInTheDocument();
    });
    expect(screen.getByText('CTO')).toBeInTheDocument();
    expect(screen.getByText('Acme AG')).toBeInTheDocument();
    expect(screen.getByText('jane@acme.test')).toBeInTheDocument();

    const openButton = screen.getByTestId('open-in-classic-button');
    await userEvent.click(openButton);
    expect(mockRouterNavigate).toHaveBeenCalledTimes(1);
    expect(mockRouterNavigate.mock.calls[0]![0]).toBe('/contacts/ct-1');
    expect(useUIStore.getState().viewMode).toBe('classic');
  });

  it('opens a Company node in classic view on its company page', async () => {
    useUIStore.getState().switchToGraph();
    useUIStore.getState().openNodeDetail('o1', 'Acme AG', 'Company');
    mockEntityGet.mockResolvedValue({
      success: true,
      data: { id: 'o1', name: 'Acme AG' },
    });

    render(<NodeDetailOverlay entityId="o1" knownEntityType="Company" />);

    await userEvent.click(await screen.findByTestId('open-in-classic-button'));
    expect(mockRouterNavigate).toHaveBeenCalledTimes(1);
    expect(mockRouterNavigate.mock.calls[0]![0]).toBe('/companies/o1');
    expect(useUIStore.getState().viewMode).toBe('classic');
    expect(useUIStore.getState().graphMode.nodeDetailOpen).toBe(false);
  });

  it('renders a Company with its employees row (works_at relations)', async () => {
    mockEntityGet.mockResolvedValue({
      success: true,
      data: {
        id: 'co-1',
        entityType: 'Company',
        name: 'Acme AG',
        industry: 'Software',
      },
    });
    mockRelationQuery.mockResolvedValue({
      success: true,
      data: [
        { fromEntityId: 'c-1', toEntityId: 'co-1', relationType: 'works_at' },
      ],
    });
    mockEntityGetBatch.mockResolvedValue({
      success: true,
      data: [{ id: 'c-1', firstName: 'Nora', lastName: 'Vale' }],
    });

    const onFocusMember = vi.fn();
    render(
      <NodeDetailOverlay
        entityId="co-1"
        onFocusMember={onFocusMember}
        isMemberVisible={() => true}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Acme AG')).toBeInTheDocument();
    });
    expect(screen.getByText('Software')).toBeInTheDocument();

    // Story 61.4: employees are individually focusable controls.
    const employeeButton = await screen.findByTestId('node-detail-member-c-1');
    expect(employeeButton).toHaveTextContent('Nora Vale');
    expect(
      screen.queryByTestId('node-detail-member-not-in-view-c-1')
    ).not.toBeInTheDocument();

    await userEvent.click(employeeButton);
    expect(onFocusMember).toHaveBeenCalledExactlyOnceWith('c-1');

    expect(mockRelationQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        to_entity_id: 'co-1',
        relation_type: 'works_at',
      })
    );
    // Companies have a classic detail page — button shown
    expect(screen.getByTestId('open-in-classic-button')).toBeInTheDocument();
  });

  it('resolves a Company via knownEntityType when the hydrated response has no entityType and a null business `type` (production shape)', async () => {
    // Regression: the real kg:entity:get Company response carries NO
    // `entityType` key, and its `type` field is a BUSINESS field (company
    // category) that is null for most companies. Shape-sniffing resolved
    // every Company to 'Contact', so the member list never rendered
    // (Story 61.4 AC3 broken end-to-end while this suite stayed green).
    mockEntityGet.mockResolvedValue({
      success: true,
      data: {
        id: 'co-2',
        name: 'Nexus Current AG',
        industry: 'Software',
        type: null, // business field, NOT the entity type
      },
    });
    mockRelationQuery.mockResolvedValue({
      success: true,
      data: [
        { fromEntityId: 'c-2', toEntityId: 'co-2', relationType: 'works_at' },
      ],
    });
    mockEntityGetBatch.mockResolvedValue({
      success: true,
      data: [{ id: 'c-2', firstName: 'Nora', lastName: 'Vale' }],
    });

    render(
      <NodeDetailOverlay
        entityId="co-2"
        knownEntityType="Company"
        isMemberVisible={() => true}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Nexus Current AG')).toBeInTheDocument();
    });
    // The clicked node's type wins: the member list renders even though the
    // response itself carries no usable entity type.
    const employeeButton = await screen.findByTestId('node-detail-member-c-2');
    expect(employeeButton).toHaveTextContent('Nora Vale');
  });

  it('shows the empty member state for a company with no employees', async () => {
    mockEntityGet.mockResolvedValue({
      success: true,
      data: { id: 'co-2', entityType: 'Company', name: 'Empty AG' },
    });
    mockRelationQuery.mockResolvedValue({ success: true, data: [] });

    render(<NodeDetailOverlay entityId="co-2" />);

    await waitFor(() => {
      expect(screen.getByText('Empty AG')).toBeInTheDocument();
    });
    // The card is still useful — the member list renders its own empty state
    // rather than falling through to "Entity not found".
    expect(screen.getByTestId('node-detail-member-list')).toBeInTheDocument();
    expect(screen.getByText('nodeDetail.members.empty')).toBeInTheDocument();
    expect(screen.queryByText('nodeDetail.notFound')).not.toBeInTheDocument();
  });

  it('renders no member list for a Contact', async () => {
    mockEntityGet.mockResolvedValue({
      success: true,
      data: {
        id: 'ct-2',
        entityType: 'Contact',
        name: 'Solo Person',
        jobTitle: 'CEO',
      },
    });

    render(<NodeDetailOverlay entityId="ct-2" />);

    await waitFor(() => {
      expect(screen.getByText('Solo Person')).toBeInTheDocument();
    });
    expect(
      screen.queryByTestId('node-detail-member-list')
    ).not.toBeInTheDocument();
  });

  it('shows the not-found state when the entity fetch fails', async () => {
    mockEntityGet.mockResolvedValue({ success: false, error: 'nope' });

    render(<NodeDetailOverlay entityId="missing-1" />);

    await waitFor(() => {
      expect(screen.getByText('nodeDetail.notFound')).toBeInTheDocument();
    });
  });

  it('is a graph overlay whose Escape belongs to the graph handler (Story 86.10)', async () => {
    mockEntityGet.mockResolvedValue({ success: false, error: 'nope' });
    act(() => {
      useUIStore.getState().openNodeDetail('missing-1');
    });

    render(<NodeDetailOverlay entityId="missing-1" />);
    await waitFor(() => {
      expect(screen.getByText('nodeDetail.notFound')).toBeInTheDocument();
    });
    const overlay = screen.getByTestId('node-detail-overlay');

    // Marked, so the graph's Escape does not yield to this dialog…
    expect(overlay).toHaveAttribute('data-graph-overlay');
    // A native non-modal <dialog open>: the dialog role is implicit.
    expect(overlay.tagName).toBe('DIALOG');
    expect(screen.getByRole('dialog')).toBe(overlay);
    // …and it has no Escape of its own: alone, Escape leaves it open.
    fireEvent.keyDown(overlay, { key: 'Escape' });
    expect(useUIStore.getState().graphMode.nodeDetailOpen).toBe(true);

    act(() => {
      useUIStore.getState().closeNodeDetail();
    });
  });

  describe('Email / Phone open their owning contact (DW-244)', () => {
    it.each([
      ['Email', 'has_email', 'em-1'],
      ['Phone', 'has_phone', 'ph-1'],
    ])(
      'opens the owning contact of a %s node, never its own id',
      async (entityType, relationType, entityId) => {
        useUIStore.getState().switchToGraph();
        mockEntityGet.mockResolvedValue({
          success: true,
          data: { id: entityId, name: 'x@example.com' },
        });
        // Deep-camelCased row, like the invoke client returns.
        mockRelationQuery.mockResolvedValue({
          success: true,
          data: [{ fromEntityId: 'c-owner', toEntityId: entityId }],
        });

        render(
          <NodeDetailOverlay entityId={entityId} knownEntityType={entityType} />
        );

        await userEvent.click(
          await screen.findByTestId('open-in-classic-button')
        );
        expect(mockRelationQuery).toHaveBeenCalledWith({
          to_entity_id: entityId,
          relation_type: relationType,
          limit: 1,
        });
        expect(mockRouterNavigate).toHaveBeenCalledTimes(1);
        expect(mockRouterNavigate.mock.calls[0]![0]).toBe('/contacts/c-owner');
      }
    );

    it('resolves the owner for a lower-case type too', async () => {
      useUIStore.getState().switchToGraph();
      mockEntityGet.mockResolvedValue({
        success: true,
        data: { id: 'em-9', name: 'lower@example.com' },
      });
      mockRelationQuery.mockResolvedValue({
        success: true,
        data: [{ from_entity_id: 'c-low', to_entity_id: 'em-9' }],
      });

      render(<NodeDetailOverlay entityId="em-9" knownEntityType="email" />);

      await userEvent.click(
        await screen.findByTestId('open-in-classic-button')
      );
      expect(mockRelationQuery).toHaveBeenCalledWith({
        to_entity_id: 'em-9',
        relation_type: 'has_email',
        limit: 1,
      });
      expect(mockRouterNavigate.mock.calls[0]![0]).toBe('/contacts/c-low');
    });

    it('a late owner for the previous Email never lands on the next one', async () => {
      useUIStore.getState().switchToGraph();
      mockEntityGet.mockImplementation(async ({ id }: { id: string }) => ({
        success: true,
        data: { id, name: `${id}@example.com` },
      }));
      let resolveA: (value: unknown) => void = () => {};
      mockRelationQuery.mockImplementation(
        ({ to_entity_id }: { to_entity_id: string }) =>
          to_entity_id === 'em-a'
            ? new Promise((resolve) => {
                resolveA = resolve;
              })
            : Promise.resolve({
                success: true,
                data: [{ from_entity_id: 'c-b', to_entity_id: 'em-b' }],
              })
      );

      const view = render(
        <NodeDetailOverlay entityId="em-a" knownEntityType="Email" />
      );
      await waitFor(() =>
        expect(mockRelationQuery).toHaveBeenCalledWith(
          expect.objectContaining({ to_entity_id: 'em-a' })
        )
      );
      view.rerender(
        <NodeDetailOverlay entityId="em-b" knownEntityType="Email" />
      );
      const button = await screen.findByTestId('open-in-classic-button');

      // A's lookup lands after B's.
      await act(async () => {
        resolveA({
          success: true,
          data: [{ from_entity_id: 'c-a', to_entity_id: 'em-a' }],
        });
      });

      await userEvent.click(button);
      expect(mockRouterNavigate).toHaveBeenCalledTimes(1);
      expect(mockRouterNavigate.mock.calls[0]![0]).toBe('/contacts/c-b');
    });

    it('hides Open in Classic for an orphan Email (no owner relation)', async () => {
      mockEntityGet.mockResolvedValue({
        success: true,
        data: { id: 'em-2', name: 'orphan@example.com' },
      });
      mockRelationQuery.mockResolvedValue({ success: true, data: [] });

      render(<NodeDetailOverlay entityId="em-2" knownEntityType="Email" />);

      await waitFor(() =>
        expect(screen.getByText('orphan@example.com')).toBeInTheDocument()
      );
      expect(screen.queryByTestId('open-in-classic-button')).toBeNull();
    });

    it('hides Open in Classic when the owner lookup fails', async () => {
      mockEntityGet.mockResolvedValue({
        success: true,
        data: { id: 'ph-2', name: '+41 00 000 00 00' },
      });
      mockRelationQuery.mockRejectedValue(new Error('ipc down'));

      render(<NodeDetailOverlay entityId="ph-2" knownEntityType="Phone" />);

      await waitFor(() =>
        expect(screen.getByText('+41 00 000 00 00')).toBeInTheDocument()
      );
      expect(screen.queryByTestId('open-in-classic-button')).toBeNull();
    });
  });
});
