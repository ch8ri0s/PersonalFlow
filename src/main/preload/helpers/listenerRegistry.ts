// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared registry tracking renderer-side IPC event subscribers per channel.
 * Lets sub-APIs (events.ts, gmailScan.ts, activity.ts) register/unregister
 * listeners without leaking handles to the renderer.
 */
import type { IpcRendererEvent } from 'electron';

export type ListenerCallback = (arg?: any) => void;
export type WrappedListener = (_: IpcRendererEvent, arg: any) => void;

export const listenerRegistry = new Map<
  string,
  Map<ListenerCallback, WrappedListener>
>();
