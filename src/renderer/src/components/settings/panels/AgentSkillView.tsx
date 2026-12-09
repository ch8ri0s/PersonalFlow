// SPDX-License-Identifier: EUPL-1.2
/**
 * The skills link and the read-only skill view (Story 92.2, closes OQ3: the
 * link opens inside PersonalFLOW).
 *
 * - `AgentSkillLink` is a button styled as an underlined link that opens the
 *   view, and takes focus back when the view closes.
 * - `AgentSkillDialog` fetches the rendered `use-personalflow/SKILL.md` over
 *   `kg:settings:getAgentSkill` each time it opens, and shows it as raw text
 *   (no markdown renderer) in a focusable, scrollable region with a Copy
 *   button.
 *
 * Both are reused by the connect results (92.5) and the copyable setup (92.6).
 */
import { FC, RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import { settingsClient } from '../../../ipc/clients';
import type { AgentSkill } from '../../../ipc/operations/settingsOperations';
import { logger } from '../../../utils/logger';

const COPIED_MS = 2000;

type SkillState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; skill: AgentSkill };

/** Loads the skill while `open`; a result that lands after close is dropped. */
function useAgentSkill(open: boolean): SkillState {
  const [state, setState] = useState<SkillState>({ status: 'loading' });

  useEffect(() => {
    if (!open) return;
    let current = true;
    setState({ status: 'loading' });
    settingsClient
      .getAgentSkill()
      .then((result) => {
        if (!current) return;
        if (result.success && result.data) {
          setState({ status: 'ready', skill: result.data });
        } else {
          logger.warn('Could not load the agent skill', {
            code: result.code,
            error: result.error,
          });
          setState({ status: 'error' });
        }
      })
      .catch((error: unknown) => {
        if (!current) return;
        logger.warn('Could not load the agent skill', { error });
        setState({ status: 'error' });
      });
    return () => {
      current = false;
    };
  }, [open]);

  return state;
}

/** Copies `text`, reporting `copied` for two seconds. */
function useCopy(text: string | null): {
  copied: boolean;
  copy: () => Promise<void>;
} {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

  const copy = useCallback(async () => {
    if (text === null) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), COPIED_MS);
    } catch (error) {
      // The clipboard can be unavailable; the text stays selectable.
      logger.warn('Could not copy the agent skill', { error });
    }
  }, [text]);

  return { copied, copy };
}

export const AgentSkillDialog: FC<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Gets focus back when the view closes (the link that opened it). */
  returnFocusRef?: RefObject<HTMLElement | null>;
}> = ({ open, onOpenChange, returnFocusRef }) => {
  const { tSettings } = useTranslation();
  const state = useAgentSkill(open);
  const skill = state.status === 'ready' ? state.skill : null;
  const { copied, copy } = useCopy(skill?.skill_md ?? null);

  const handleCloseAutoFocus = useCallback(
    (event: Event) => {
      if (!returnFocusRef?.current) return;
      event.preventDefault();
      returnFocusRef.current.focus();
    },
    [returnFocusRef]
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-3xl"
        onCloseAutoFocus={handleCloseAutoFocus}
        data-testid="agent-skill-dialog"
      >
        <DialogHeader>
          <DialogTitle>{tSettings('integrations.mcp.skill.title')}</DialogTitle>
          <DialogDescription>
            {tSettings('integrations.mcp.skill.description')}
          </DialogDescription>
        </DialogHeader>

        {state.status === 'loading' && (
          <output
            className="block text-sm text-muted-foreground"
            data-testid="agent-skill-loading"
          >
            {tSettings('integrations.mcp.skill.loading')}
          </output>
        )}

        {state.status === 'error' && (
          <p
            className="text-sm text-muted-foreground"
            role="alert"
            data-testid="agent-skill-error"
          >
            {tSettings('integrations.mcp.skill.loadFailed')}
          </p>
        )}

        {skill && (
          // tabIndex is deliberate: a scrollable region must take keyboard
          // focus so keyboard users can scroll it (WCAG 2.1.1).
          <pre
            tabIndex={0} // NOSONAR typescript:S6845 — focusable scroll region
            aria-label={tSettings('integrations.mcp.skill.textLabel', {
              name: skill.skill_name,
            })}
            className="max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-3 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            data-testid="agent-skill-text"
          >
            {skill.skill_md}
          </pre>
        )}

        <span className="sr-only" aria-live="polite">
          {copied ? tSettings('integrations.mcp.skill.copied') : ''}
        </span>

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={copy}
            disabled={!skill}
            aria-label={tSettings('integrations.mcp.skill.copyLabel')}
            data-testid="agent-skill-copy"
          >
            {copied ? (
              <>
                <Check className="mr-1 h-4 w-4" aria-hidden="true" />
                {tSettings('integrations.mcp.skill.copied')}
              </>
            ) : (
              <>
                <Copy className="mr-1 h-4 w-4" aria-hidden="true" />
                {tSettings('integrations.mcp.skill.copy')}
              </>
            )}
          </Button>
          <Button onClick={() => onOpenChange(false)}>
            {tSettings('integrations.mcp.skill.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

/** The skills link: opens the read-only skill view, focus returns to it. */
export const AgentSkillLink: FC<{ className?: string }> = ({ className }) => {
  const { tSettings } = useTranslation();
  const [open, setOpen] = useState(false);
  const linkRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={linkRef}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={`inline-flex min-h-[24px] items-center gap-1 rounded-sm text-xs text-foreground underline underline-offset-2 hover:text-foreground/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${className ?? ''}`}
        data-testid="agent-skill-link"
      >
        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        {tSettings('integrations.mcp.skill.link')}
      </button>
      <AgentSkillDialog
        open={open}
        onOpenChange={setOpen}
        returnFocusRef={linkRef}
      />
    </>
  );
};
