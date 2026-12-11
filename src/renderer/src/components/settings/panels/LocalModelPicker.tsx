// SPDX-License-Identifier: EUPL-1.2
/**
 * LocalModelPicker — the Settings → Local AI model choice (Story 91.10).
 *
 * A native radio group (`fieldset` + `legend`). A pick saves at once; while
 * it is pending every radio is `aria-disabled` (still focusable, so focus
 * never jumps) and further changes are ignored. Model tags are interpolated,
 * never stored in i18n values (UX-DR49).
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { LocalModelOption } from '../../../hooks/ai/useLocalModelChoices';

const LABEL_KEYS: Record<LocalModelOption['kind'], string> = {
  default: 'settings.aiProviders.localAi.picker.default',
  alternative: 'settings.aiProviders.localAi.picker.alternative',
  installed: 'settings.aiProviders.localAi.picker.installed',
  current: 'settings.aiProviders.localAi.picker.current',
};

export interface LocalModelPickerProps {
  options: LocalModelOption[];
  selected: string | null;
  pending: boolean;
  onSelect: (model: string) => void;
  testIdBase: string;
}

export const LocalModelPicker: React.FC<LocalModelPickerProps> = ({
  options,
  selected,
  pending,
  onSelect,
  testIdBase,
}) => {
  const { t } = useTranslation();
  if (options.length === 0) return null;

  return (
    <fieldset
      className="space-y-2"
      aria-busy={pending}
      data-testid={`${testIdBase}-model-picker`}
    >
      <legend className="mb-2 text-sm font-medium">
        {t('settings.aiProviders.localAi.picker.legend')}
      </legend>
      {options.map((option) => (
        <label
          key={option.model}
          className="flex items-center gap-2 text-sm"
          data-kind={option.kind}
        >
          <input
            type="radio"
            name={`${testIdBase}-model`}
            value={option.model}
            checked={selected === option.model}
            aria-disabled={pending}
            onChange={() => {
              if (!pending) onSelect(option.model);
            }}
            className="h-4 w-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <span>{t(LABEL_KEYS[option.kind], { model: option.model })}</span>
        </label>
      ))}
    </fieldset>
  );
};

export default LocalModelPicker;
