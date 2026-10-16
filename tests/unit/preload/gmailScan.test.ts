// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-202 — the preload `gmailScan` bridge carries the consent refusal code.
 *
 * `window.kg.gmailScan.onProgress / getProgress / getStatus` hand the renderer
 * camelCase progress built by `transformScanProgressFromBackend`. The main
 * process puts `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` on `error_code`;
 * dropping it here left onboarding showing the raw backend English.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Stub `electron` BEFORE importing the SUT — `preload/gmailScan.ts` imports
// from 'electron' at module-init time.
type Listener = (event: unknown, arg: unknown) => void;
const onMock = vi.fn();
const removeListenerMock = vi.fn();
const invokeMock = vi.fn();
vi.mock('electron', () => ({
  ipcRenderer: {
    on: (...args: unknown[]) => onMock(...args),
    removeListener: (...args: unknown[]) => removeListenerMock(...args),
    invoke: (...args: unknown[]) => invokeMock(...args),
  },
}));

import { gmailScanAPI } from '../../../src/main/preload/gmailScan';

const CONSENT_STOPPED = {
  status: 'error',
  total_emails: 120,
  scanned_emails: 40,
  discovered_contacts: 3,
  duplicates_skipped: 0,
  started_at: '2026-10-16T08:00:00.000Z',
  error_message: 'Consent for Gmail is missing or has been withdrawn',
  error_code: 'CONSENT_REQUIRED',
};

/** Subscribe through the bridge and return the listener it registered. */
function subscribe(callback: (progress: any) => void): {
  emit: (raw: unknown) => void;
  unsubscribe: () => void;
} {
  const unsubscribe = gmailScanAPI.onProgress(callback);
  expect(onMock).toHaveBeenCalledTimes(1);
  const [channel, listener] = onMock.mock.calls[0] as [string, Listener];
  expect(channel).toBe('gmail:scan:progress');
  return { emit: (raw) => listener({}, raw), unsubscribe };
}

describe('preload gmailScan progress transform (DW-202)', () => {
  beforeEach(() => {
    onMock.mockReset();
    removeListenerMock.mockReset();
    invokeMock.mockReset();
  });

  it('onProgress carries error_code as errorCode next to errorMessage', () => {
    const callback = vi.fn();
    const { emit, unsubscribe } = subscribe(callback);

    emit(CONSENT_STOPPED);

    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback.mock.calls[0][0]).toMatchObject({
      status: 'error',
      scannedEmails: 40,
      errorMessage: 'Consent for Gmail is missing or has been withdrawn',
      errorCode: 'CONSENT_REQUIRED',
    });
    unsubscribe();
  });

  it('onProgress carries CONSENT_UNAVAILABLE too', () => {
    const callback = vi.fn();
    const { emit, unsubscribe } = subscribe(callback);

    emit({ ...CONSENT_STOPPED, error_code: 'CONSENT_UNAVAILABLE' });

    expect(callback.mock.calls[0][0].errorCode).toBe('CONSENT_UNAVAILABLE');
    unsubscribe();
  });

  it('leaves errorCode undefined when the payload has no error_code', () => {
    const callback = vi.fn();
    const { emit, unsubscribe } = subscribe(callback);

    const { error_code: _omitted, ...withoutCode } = CONSENT_STOPPED;
    emit({ ...withoutCode, error_message: 'Rate limit exceeded' });

    const progress = callback.mock.calls[0][0];
    expect(progress.errorMessage).toBe('Rate limit exceeded');
    expect(progress.errorCode).toBeUndefined();
    unsubscribe();
  });

  it('getProgress / getStatus results carry errorCode', async () => {
    invokeMock.mockResolvedValue({ success: true, data: CONSENT_STOPPED });

    const progress = await gmailScanAPI.getProgress();
    const status = await gmailScanAPI.getStatus();

    expect(invokeMock).toHaveBeenCalledWith('gmail:scan:progress', {});
    expect(invokeMock).toHaveBeenCalledWith('gmail:scan:status', {});
    expect(progress.data.errorCode).toBe('CONSENT_REQUIRED');
    expect(status.data.errorCode).toBe('CONSENT_REQUIRED');
  });

  it('unsubscribe removes the wrapped listener', () => {
    const { unsubscribe } = subscribe(vi.fn());
    const listener = onMock.mock.calls[0][1];

    unsubscribe();

    expect(removeListenerMock).toHaveBeenCalledWith(
      'gmail:scan:progress',
      listener
    );
  });
});
