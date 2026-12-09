// SPDX-License-Identifier: EUPL-1.2
/**
 * App-level listeners of sources AD-31 can hide (Story 89.2).
 *
 * Each listener is its own component so the hook inside it is never called
 * conditionally: a hidden source's listener is simply not mounted.
 */
import React from 'react';
import { useGmailOAuthCompleted } from '../hooks/app/useGmailOAuthCompleted';
import { useOutlookOAuthCompleted } from '../hooks/app/useOutlookOAuthCompleted';
import { useOutlookSyncProgress } from '../hooks/app/useOutlookSyncProgress';
import { useHiddenSources } from '../hooks/app/useHiddenSources';

const GmailListeners: React.FC = () => {
  useGmailOAuthCompleted();
  return null;
};

const OutlookListeners: React.FC = () => {
  useOutlookOAuthCompleted();
  useOutlookSyncProgress();
  return null;
};

/** Mounts the Gmail and Outlook listeners only while their source is visible. */
export const HiddenSourceListeners: React.FC = () => {
  const { isHidden } = useHiddenSources();
  return (
    <>
      {!isHidden('gmail') && <GmailListeners />}
      {!isHidden('outlook') && <OutlookListeners />}
    </>
  );
};
