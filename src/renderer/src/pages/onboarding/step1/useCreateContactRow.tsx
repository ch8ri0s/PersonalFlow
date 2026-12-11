// SPDX-License-Identifier: EUPL-1.2
/**
 * The "Create a contact" row (Story 93.6, EXPERIENCE › Create a contact):
 * activating it swaps step 1's choice rows for `contact-form` in the same
 * column; "Back to choices" swaps them back and returns focus to the row.
 *
 * The row's state lives in the step-1 session store (`setWayInState`, never
 * persisted): once a save in this session added a contact it reads Done
 * "n contacts added" (a save merged into an existing contact adds none; only
 * merges → "no new contacts"). A failed save leaves the row as it was. The
 * row's words are derived at render from `count`, so they follow a language
 * change.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from 'react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import type {
  ChoiceRowState,
  ChoiceRowStatus,
} from '../../../components/setup/ChoiceRow';
import {
  getWayInState,
  setWayInState,
  useWayInStates,
  type WayInSessionState,
} from './waysInSession';
import { ContactForm } from './ContactForm';
import type { ContactSaveOutcome } from './contactFormModel';

const KEY = 'onboarding.contacts.createContact';

type Translate = (key: string, params?: Record<string, unknown>) => string;

export interface UseCreateContactRowOptions {
  /** The live stored contact count: Save is primary while it is zero. */
  storedCount: number | null;
}

export interface CreateContactRow {
  state: ChoiceRowState;
  status?: ChoiceRowStatus;
  onActivate: () => void;
  primaryRef: RefObject<HTMLButtonElement | null>;
  /** True while the form replaces the choice rows. */
  formOpen: boolean;
  /** Render in place of the choice rows while `formOpen`. */
  contactForm: ReactElement | null;
}

/** The row's status words for a session state. Pure. */
export function createContactRowWords(
  session: WayInSessionState,
  t: Translate
): string | undefined {
  if (session.state !== 'done') return undefined;
  return (session.count ?? 0) > 0
    ? t(`${KEY}.added`, { count: session.count })
    : t(`${KEY}.noneAdded`);
}

/** The session state after one save. Pure. */
export function afterContactSave(
  previous: WayInSessionState,
  outcome: ContactSaveOutcome
): WayInSessionState {
  const before = previous.state === 'done' ? (previous.count ?? 0) : 0;
  return {
    state: 'done',
    count: outcome === 'added' ? before + 1 : before,
  };
}

export function useCreateContactRow({
  storedCount,
}: UseCreateContactRowOptions): CreateContactRow {
  const { t } = useTranslation();
  const session = useWayInStates().createContact;
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  // Back to choices unmounts the form and remounts the rows: focus the row
  // once it is mounted again (its ref is null in the click handler).
  const returnFocus = useRef(false);

  useEffect(() => {
    if (formOpen || !returnFocus.current) return;
    returnFocus.current = false;
    primaryRef.current?.focus();
  }, [formOpen]);

  const onActivate = useCallback(() => {
    setFormKey((key) => key + 1);
    setFormOpen(true);
  }, []);

  const onBack = useCallback(() => {
    returnFocus.current = true;
    setFormOpen(false);
  }, []);

  const onSaved = useCallback(
    (outcome: ContactSaveOutcome) => {
      const next = afterContactSave(getWayInState('createContact'), outcome);
      const words = createContactRowWords(next, t);
      setWayInState('createContact', {
        ...next,
        status: words === undefined ? undefined : { words },
      });
    },
    [t]
  );

  const words = createContactRowWords(session, t);
  return {
    state: session.state,
    status: words === undefined ? undefined : { words },
    onActivate,
    primaryRef,
    formOpen,
    contactForm: formOpen ? (
      <ContactForm
        key={formKey}
        onBack={onBack}
        onSaved={onSaved}
        primarySave={!storedCount}
      />
    ) : null,
  };
}
