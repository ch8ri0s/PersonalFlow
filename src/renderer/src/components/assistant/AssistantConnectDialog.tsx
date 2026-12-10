// SPDX-License-Identifier: EUPL-1.2
/**
 * `confirm-dialog`, connect mode (Story 92.5, UX-DR30/41): "Connect {name}?"
 * with the one confirmation that grants a named assistant its default
 * rights and sets it up.
 *
 * Built like `RevokeHostDialog` (Radix AlertDialog), `min(480px,
 * 100vw-48px)`. `AlertDialogDescription asChild` wraps the lede and an
 * ordered list, so the element named by `aria-describedby` holds the whole
 * text. Items, in order: rights (read and propose), configuration change,
 * skills added, the global-switch sentence (switch off only), the Codex
 * sentence (ChatGPT only), "not tested" (untested only). Outline Cancel
 * first; Radix puts initial focus on Cancel. Cancel or `Esc` writes nothing;
 * the caller returns focus to the entry through `onCloseAutoFocus`.
 *
 * Approval mode (Story 92.7, `mode="approve"`): "Approve {name}?" for a
 * hand-set-up assistant waiting at its first connection. The configuration
 * and skills items are dropped (the user placed the entry by hand); the
 * title, lede and primary button use `onboarding.assistant.approve.*`.
 */
import type { ReactNode } from 'react';
import { AlertTriangle, Check, Puzzle, Settings2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../ui';
import { useTranslation } from '../../hooks';

const CONFIRM_KEY = 'onboarding.assistant.confirm';
const APPROVE_KEY = 'onboarding.assistant.approve';

export type AssistantConnectDialogMode = 'connect' | 'approve';

export interface AssistantConnectDialogProps {
  open: boolean;
  /** `connect` (default, Story 92.5) or `approve` (Story 92.7). */
  mode?: AssistantConnectDialogMode;
  /** The assistant's display name. */
  name: string;
  /** Agent access is off (from the renderer's read: wording only). */
  switchOff: boolean;
  /** The ChatGPT desktop app: Codex shares its configuration. */
  sharesWithCodex: boolean;
  untested: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Where focus goes when the dialog closes (the caller's choice). */
  onCloseAutoFocus: (event: Event) => void;
}

interface ConfirmItem {
  id: string;
  icon: ReactNode;
  text: string;
}

const ICON_CLASS = 'mt-[2px] h-4 w-4 shrink-0';

export const AssistantConnectDialog = ({
  open,
  mode = 'connect',
  name,
  switchOff,
  sharesWithCodex,
  untested,
  onConfirm,
  onCancel,
  onCloseAutoFocus,
}: AssistantConnectDialogProps) => {
  const { t } = useTranslation();
  const notice = (
    <AlertTriangle
      aria-hidden="true"
      className={`${ICON_CLASS} text-setup-offline-fg`}
    />
  );
  const approving = mode === 'approve';
  const headKey = approving ? APPROVE_KEY : CONFIRM_KEY;
  const items: ConfirmItem[] = [
    {
      id: 'rights',
      icon: <Check aria-hidden="true" className={ICON_CLASS} />,
      text: t(`${CONFIRM_KEY}.rights`, { name }),
    },
  ];
  if (!approving) {
    items.push(
      {
        id: 'configuration',
        icon: <Settings2 aria-hidden="true" className={ICON_CLASS} />,
        text: t(`${CONFIRM_KEY}.configuration`, { name }),
      },
      {
        id: 'skills',
        icon: <Puzzle aria-hidden="true" className={ICON_CLASS} />,
        text: t(`${CONFIRM_KEY}.skills`, { name }),
      }
    );
  }
  if (switchOff) {
    items.push({
      id: 'globalSwitch',
      icon: notice,
      text: t(`${CONFIRM_KEY}.globalSwitch`, { name }),
    });
  }
  if (sharesWithCodex) {
    items.push({
      id: 'codex',
      icon: notice,
      text: t(`${CONFIRM_KEY}.codex`),
    });
  }
  if (untested) {
    items.push({
      id: 'notTested',
      icon: notice,
      text: t(`${CONFIRM_KEY}.notTested`, { name }),
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !next && onCancel()}>
      <AlertDialogContent
        data-testid="assistant-connect-dialog"
        data-mode={mode}
        className="w-[min(480px,calc(100vw-48px))] max-w-none"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{t(`${headKey}.title`, { name })}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="flex max-h-[50vh] flex-col gap-[12px] overflow-y-auto text-left">
              <p className="m-0">{t(`${headKey}.lede`, { name })}</p>
              <ol
                className="m-0 flex list-none flex-col gap-[8px] p-0"
                data-testid="assistant-connect-items"
              >
                {items.map((item) => (
                  <li
                    key={item.id}
                    data-item={item.id}
                    className="flex items-start gap-[8px]"
                  >
                    {item.icon}
                    <span>{item.text}</span>
                  </li>
                ))}
              </ol>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel data-testid="assistant-connect-cancel">
            {t(`${CONFIRM_KEY}.cancel`)}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            data-testid="assistant-connect-confirm"
          >
            {t(approving ? `${APPROVE_KEY}.confirm` : `${CONFIRM_KEY}.connect`)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
