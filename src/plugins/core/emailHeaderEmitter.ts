// SPDX-License-Identifier: EUPL-1.2
/**
 * Runtime helper for the email-header-emitter plugin capability (Epic 46).
 *
 * Lives outside `types.ts` because that file is enforced as a pure-type module.
 */

import type { Plugin, IEmailHeaderEmittingPlugin } from './types';

/**
 * Type guard so a consumer can do
 * `PluginRegistry.getAll().filter(isEmailHeaderEmitter)` and get back
 * correctly-narrowed plugins.
 */
export const isEmailHeaderEmitter = (
  p: Plugin
): p is IEmailHeaderEmittingPlugin =>
  typeof (p as Partial<IEmailHeaderEmittingPlugin>).emitHeaders === 'function';
