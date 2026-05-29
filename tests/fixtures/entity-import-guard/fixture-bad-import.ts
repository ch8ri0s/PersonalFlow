// SPDX-License-Identifier: EUPL-1.2
// FIXTURE: deliberately violates the entity-types import guard.
// Never compiled at runtime; the architecture test invokes ESLint on
// this file directly via spawnSync (args array, no shell) and asserts
// the no-restricted-imports rule fires with the canonical-shape message.
//
// This file is excluded from the main `npm run lint` pass via the
// top-level `ignores` entry in eslint.config.js. The architecture test
// passes `--no-ignore` to override that exclusion for its targeted run.
import type { Entity } from '../../../src/repositories/interfaces/IEntityRepository';
export type _Unused = Entity;
