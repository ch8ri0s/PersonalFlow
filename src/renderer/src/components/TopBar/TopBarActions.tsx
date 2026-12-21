// SPDX-License-Identifier: EUPL-1.2
/**
 * TopBarActions — the top bar's right cluster (Stories 87.8, 87.9; DESIGN ›
 * topbar-icon-button): theme, notifications, AI chat toggle, left to right,
 * 4px apart.
 *
 * - Each is a 32px ghost icon button with an `aria-label` and an inverted
 *   shell tooltip below it. Every tooltip repeats the button's name, so its
 *   content is `aria-hidden`; nothing uses `title=`. Focus-visible is the
 *   global 2px outline.
 * - The AI toggle is named `accessibility.aiAssistant` ("AI Assistant") and
 *   is `aria-pressed` while the chat panel is open (the
 *   product's blue pair, unchanged) and its tooltip carries the ⇧⌘A /
 *   Ctrl+Shift+A kbd. The chat panel returns focus to it on close through
 *   `aiToggleRef` (`AiChatSidebar`, Story 38.5).
 */
import React from 'react';
import { Sun, Moon, Monitor, Sparkles, Bell } from 'lucide-react';
import { useTranslation } from '../../hooks';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  Tooltip,
  TooltipContent,
  TooltipKbd,
  TooltipTrigger,
  TOPBAR_TOOLTIP_OFFSET,
} from '../../ui';
import { cn } from '../../utils/cn';
import { ariaShortcut, formatShortcut } from '../../utils/platform';
import { TOPBAR_ICON_BUTTON_CLASS } from './topBarStyles';

export type ThemeMode = 'light' | 'dark' | 'system';

/** The inverted tooltip below a top-bar button; it only repeats the name. */
const TopBarTooltip: React.FC<{
  testId: string;
  children: React.ReactNode;
}> = ({ testId, children }) => (
  <TooltipContent
    variant="inverted"
    side="bottom"
    sideOffset={TOPBAR_TOOLTIP_OFFSET}
    ariaHidden
    data-testid={`${testId}-tooltip`}
  >
    {children}
  </TooltipContent>
);

const THEME_ICON: Record<ThemeMode, typeof Sun> = {
  light: Sun,
  dark: Moon,
  // Not a gear: the rail footer already uses it for the Settings page.
  system: Monitor,
};

const THEME_OPTIONS: readonly {
  value: ThemeMode;
  labelKey: 'lightMode' | 'darkMode' | 'systemMode';
}[] = [
  { value: 'light', labelKey: 'lightMode' },
  { value: 'dark', labelKey: 'darkMode' },
  { value: 'system', labelKey: 'systemMode' },
];

const ThemeDropdown: React.FC<{
  themeMode: ThemeMode;
  setThemeMode: (theme: ThemeMode) => void;
}> = ({ themeMode, setThemeMode }) => {
  const { tSettings, tAccessibility } = useTranslation();
  const Icon = THEME_ICON[themeMode];
  const name = tAccessibility('toggleTheme');

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className={TOPBAR_ICON_BUTTON_CLASS}
              aria-label={name}
              data-testid="topbar-theme-toggle"
            >
              <Icon size={16} aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TopBarTooltip testId="topbar-theme-toggle">{name}</TopBarTooltip>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuRadioGroup
          value={themeMode}
          onValueChange={(value) => setThemeMode(value as ThemeMode)}
        >
          {THEME_OPTIONS.map(({ value, labelKey }) => {
            const OptionIcon = THEME_ICON[value];
            return (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                className="cursor-pointer hover:bg-muted"
                data-testid={`topbar-theme-${value}`}
              >
                <OptionIcon size={16} className="mr-2" aria-hidden="true" />
                <span>{tSettings(labelKey)}</span>
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const NotificationsButton: React.FC = () => {
  const { tAccessibility } = useTranslation();
  const name = tAccessibility('notifications');
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className={TOPBAR_ICON_BUTTON_CLASS}
          aria-label={name}
          data-testid="topbar-notifications"
        >
          <Bell size={16} aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TopBarTooltip testId="topbar-notifications">{name}</TopBarTooltip>
    </Tooltip>
  );
};

const AiToggleButton: React.FC<{
  onToggle: () => void;
  open: boolean;
  toggleRef?: React.Ref<HTMLButtonElement>;
}> = ({ onToggle, open, toggleRef }) => {
  const { tAccessibility } = useTranslation();
  // A toggle button's name never states the action: `aria-pressed` does.
  const name = tAccessibility('aiAssistant');
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          ref={toggleRef}
          type="button"
          onClick={onToggle}
          className={cn(
            TOPBAR_ICON_BUTTON_CLASS,
            open && 'bg-blue-accent text-blue-primary'
          )}
          aria-label={name}
          aria-pressed={open}
          aria-keyshortcuts={ariaShortcut('A', ['shift'])}
          data-testid="topbar-ai-toggle"
        >
          <Sparkles size={16} aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TopBarTooltip testId="topbar-ai-toggle">
        <span>{name}</span>
        <TooltipKbd>{formatShortcut('A', ['shift'])}</TooltipKbd>
      </TopBarTooltip>
    </Tooltip>
  );
};

export interface TopBarActionsProps {
  themeMode: ThemeMode;
  setThemeMode: (theme: ThemeMode) => void;
  onToggleAiAssistant?: () => void;
  aiAssistantOpen: boolean;
  aiToggleRef?: React.Ref<HTMLButtonElement>;
}

export const TopBarActions: React.FC<TopBarActionsProps> = ({
  themeMode,
  setThemeMode,
  onToggleAiAssistant,
  aiAssistantOpen,
  aiToggleRef,
}) => (
  <>
    <ThemeDropdown themeMode={themeMode} setThemeMode={setThemeMode} />
    <NotificationsButton />
    {onToggleAiAssistant && (
      <AiToggleButton
        onToggle={onToggleAiAssistant}
        open={aiAssistantOpen}
        toggleRef={aiToggleRef}
      />
    )}
  </>
);
