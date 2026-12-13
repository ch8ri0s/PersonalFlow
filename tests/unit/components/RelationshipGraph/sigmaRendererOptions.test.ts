// SPDX-License-Identifier: EUPL-1.2
/**
 * The relationship graph's Sigma construction options keep sigma 3's look and
 * behaviour on sigma 4 (sizes in screen pixels, no right-drag rotation, Arial
 * 14px labels, the old fallback colours), layered on sigma's own defaults.
 */
import { describe, it, expect, vi } from 'vitest';

// Loading the real sigma needs WebGL 2; only its default styles are read here.
vi.mock('sigma', () => ({
  DEFAULT_STYLES: {
    nodes: { marker: 'default-node-style' },
    edges: { marker: 'default-edge-style' },
  },
}));

import {
  createSigmaRendererOptions,
  graphLabelColor,
} from '../../../../src/renderer/src/components/RelationshipGraph/sigmaRendererOptions';

const nodeReducer = vi.fn(() => ({}));
const edgeReducer = vi.fn(() => ({}));

function build(isDark = false) {
  return createSigmaRendererOptions({ isDark, nodeReducer, edgeReducer });
}

describe('createSigmaRendererOptions', () => {
  it('keeps sigma 3 sizing and interaction under `settings`', () => {
    expect(build().settings).toEqual({
      minCameraRatio: 0.05,
      maxCameraRatio: 20,
      renderEdgeLabels: false,
      itemSizesReference: 'screen',
      enableCameraMouseRotation: false,
    });
  });

  it('layers the sigma 3 label and colour defaults on DEFAULT_STYLES', () => {
    const { styles } = build();

    expect(styles?.nodes).toEqual([
      { marker: 'default-node-style' },
      {
        color: { attribute: 'color', defaultValue: '#3b82f6' },
        labelColor: '#1e293b',
        labelFont: 'Arial',
        labelSize: 14,
      },
    ]);
    expect(styles?.edges).toEqual([
      { marker: 'default-edge-style' },
      { color: { attribute: 'color', defaultValue: '#94a3b8' } },
    ]);
  });

  it('uses the dark label colour in dark mode', () => {
    const [, overrides] = build(true).styles?.nodes as Array<
      Record<string, unknown>
    >;

    expect(overrides.labelColor).toBe('#e2e8f0');
    expect(graphLabelColor(true)).toBe('#e2e8f0');
    expect(graphLabelColor(false)).toBe('#1e293b');
  });

  it('passes the reducers through', () => {
    const options = build();

    expect(options.nodeReducer).toBe(nodeReducer);
    expect(options.edgeReducer).toBe(edgeReducer);
  });
});
