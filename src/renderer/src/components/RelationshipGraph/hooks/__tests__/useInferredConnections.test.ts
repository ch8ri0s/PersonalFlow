// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for useInferredConnections + its pure mappers.
 *
 * Covers the flag gate (off → no fetch), the happy path (on → fetch + store),
 * the no-contact short-circuit, and the edge/endpoint mappers.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  useInferredConnections,
  inferredConnectionsToEdges,
  inferredEndpointIds,
  mergeInferredConnections,
  INFERRED_EDGE_TYPE,
} from '../useInferredConnections';
import type { InferredConnection } from '../../../../ipc/operations/relationOperations';
import type { GraphData } from '../../types';

vi.mock('../../../../ipc/clients', () => ({
  kgRelationClient: { inferConnections: vi.fn() },
  settingsDirectClient: { get: vi.fn() },
}));

vi.mock('../../../../utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { kgRelationClient, settingsDirectClient } from '../../../../ipc/clients';

const flagOn = () =>
  (settingsDirectClient.get as any).mockResolvedValue({
    success: true,
    data: { value: true },
  });
const flagOff = () =>
  (settingsDirectClient.get as any).mockResolvedValue({
    success: true,
    data: { value: false },
  });

function conn(over: Partial<InferredConnection> = {}): InferredConnection {
  return {
    fromEntityId: 'c-mara',
    toEntityId: 'c-tomas',
    signalType: 'co_attendance',
    confidence: 0.6,
    evidence: "Co-attended 2 meetings, most recently 'Roadmap Sync' (May 2026)",
    breakdown: {
      coAttendance: {
        sharedMeetingCount: 2,
        mostRecentMeeting: { title: 'Roadmap Sync', at: '2026-05-20' },
        organizerLink: true,
        recurringLink: false,
      },
    },
    ...over,
  };
}

describe('useInferredConnections', () => {
  beforeEach(() => vi.clearAllMocks());

  it('does not fetch when the flag is off', async () => {
    flagOff();
    const { result } = renderHook(() => useInferredConnections('c-mara'));
    await waitFor(() =>
      expect(settingsDirectClient.get).toHaveBeenCalled()
    );
    expect(kgRelationClient.inferConnections).not.toHaveBeenCalled();
    expect(result.current.connections).toBeUndefined();
  });

  it('fetches and stores connections when the flag is on', async () => {
    flagOn();
    (kgRelationClient.inferConnections as any).mockResolvedValue({
      success: true,
      data: [conn()],
    });
    const { result } = renderHook(() => useInferredConnections('c-mara'));
    await waitFor(() =>
      expect(result.current.connections).toHaveLength(1)
    );
    expect(kgRelationClient.inferConnections).toHaveBeenCalledWith({
      contactId: 'c-mara',
    });
  });

  it('does nothing without a contactId', async () => {
    flagOn();
    const { result } = renderHook(() => useInferredConnections(undefined));
    await Promise.resolve();
    expect(settingsDirectClient.get).not.toHaveBeenCalled();
    expect(result.current.connections).toBeUndefined();
  });

  it('stores an empty array when the service reports failure', async () => {
    flagOn();
    (kgRelationClient.inferConnections as any).mockResolvedValue({
      success: false,
      error: 'NOT_FOUND',
    });
    const { result } = renderHook(() => useInferredConnections('c-mara'));
    await waitFor(() => expect(result.current.connections).toEqual([]));
  });
});

describe('inferredConnectionsToEdges', () => {
  it('maps a connection to a dashed inferred edge', () => {
    const [edge] = inferredConnectionsToEdges([conn()]);
    expect(edge.id).toBe('inferred-c-mara-c-tomas');
    expect(edge.source).toBe('c-mara');
    expect(edge.target).toBe('c-tomas');
    expect(edge.type).toBe(INFERRED_EDGE_TYPE);
    expect(edge.strength).toBe(0.6);
    expect(edge.data?.inferred).toMatchObject({
      signalType: 'co_attendance',
      confidence: 0.6,
      sharedMeetingCount: 2,
      organizerLink: true,
      recurringLink: false,
    });
  });
});

describe('inferredEndpointIds', () => {
  it('returns the non-focal endpoints, deduped', () => {
    const ids = inferredEndpointIds(
      [conn(), conn({ toEntityId: 'c-tomas' }), conn({ toEntityId: 'c-lena' })],
      'c-mara'
    );
    expect(ids.sort()).toEqual(['c-lena', 'c-tomas']);
  });
});

describe('mergeInferredConnections', () => {
  const base: GraphData = {
    nodes: [{ id: 'c-mara', label: 'Mara Keller', type: 'contact' }],
    edges: [],
  };

  it('returns the base graph unchanged when there are no connections', () => {
    expect(mergeInferredConnections(base, [], 'c-mara', () => undefined)).toBe(
      base
    );
  });

  it('adds a dashed edge and a stub node for a new endpoint', () => {
    const merged = mergeInferredConnections(
      base,
      [conn()],
      'c-mara',
      (id) => (id === 'c-tomas' ? 'Tomas Frei' : undefined)
    );
    expect(merged.edges).toHaveLength(1);
    expect(merged.edges[0].type).toBe(INFERRED_EDGE_TYPE);
    const stub = merged.nodes.find((n) => n.id === 'c-tomas');
    expect(stub?.label).toBe('Tomas Frei');
    expect(stub?.data?.metadata?.isInferred).toBe(true);
  });

  it('falls back to a short id when the name is unknown', () => {
    const merged = mergeInferredConnections(
      base,
      [conn({ toEntityId: 'abcdef0123456789' })],
      'c-mara',
      () => undefined
    );
    expect(merged.nodes.find((n) => n.id === 'abcdef0123456789')?.label).toBe(
      'abcdef01'
    );
  });

  it('skips an inferred edge whose endpoints already share a base edge', () => {
    const withEdge: GraphData = {
      nodes: [
        { id: 'c-mara', label: 'Mara', type: 'contact' },
        { id: 'c-tomas', label: 'Tomas', type: 'contact' },
      ],
      edges: [
        { id: 'e1', source: 'c-tomas', target: 'c-mara', type: 'met_at' },
      ],
    };
    const merged = mergeInferredConnections(
      withEdge,
      [conn()],
      'c-mara',
      () => undefined
    );
    expect(merged.edges).toHaveLength(1); // no inferred edge added
    expect(merged.nodes).toHaveLength(2); // no duplicate node
  });
});
