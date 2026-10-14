// SPDX-License-Identifier: EUPL-1.2
/**
 * Rail registry (Stories 86.3, 86.7; AD-103) — what fills the shell's rail in
 * each view mode. Each rail takes no props: it reads what it needs from the
 * router and the stores, so the shell only composes.
 *
 * `classic` is a static import (it is on the startup path). `graph` is a
 * loader for a dynamic import, so no graph library reaches the startup bundle
 * through this file. The shell's rail boundary wraps it in `React.lazy` —
 * afresh on each Retry, since `React.lazy` keeps a rejected import — and
 * covers its loading and any error.
 */
import type { ComponentType } from 'react';
import { ClassicRail } from './ClassicRail';

/** Loads a rail component on demand (a dynamic import). */
export type RailLoader = () => Promise<{ default: ComponentType }>;

export interface RailRegistry {
  readonly classic: ComponentType;
  readonly graph: RailLoader;
}

export const railRegistry: RailRegistry = {
  classic: ClassicRail,
  graph: () => import('../graph-mode/GraphRail'),
};
