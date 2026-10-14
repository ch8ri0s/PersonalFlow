// SPDX-License-Identifier: EUPL-1.2
/**
 * Rail registry (Story 86.3, AD-103) — maps a view mode to the component that
 * fills the shell's rail. Each entry takes no props: it reads what it needs
 * from the router and the stores, so the shell only composes.
 *
 * `classic` is a static import (it is on the startup path). Story 86.7 adds
 * the `graph` entry as a `React.lazy` import, so no graph library reaches the
 * startup bundle through this file.
 */
import type { ComponentType } from 'react';
import { ClassicRail } from './ClassicRail';

export interface RailRegistry {
  readonly classic: ComponentType;
}

export const railRegistry: RailRegistry = {
  classic: ClassicRail,
};
