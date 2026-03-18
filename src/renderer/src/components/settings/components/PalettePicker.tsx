// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../lib/utils';

export type ColorPalette = 'navy' | 'default' | 'ocean' | 'slate';

interface PaletteOption {
  id: ColorPalette;
  primary: string;
  accent: string;
  labelKey: string;
}

const PALETTES: PaletteOption[] = [
  {
    id: 'default',
    primary: '#092C4C',
    accent: '#F2994A',
    labelKey: 'settings.paletteDefault',
  },
  {
    id: 'navy',
    primary: '#1E3D59',
    accent: '#FA9819',
    labelKey: 'settings.paletteNavy',
  },
  {
    id: 'ocean',
    primary: '#0078A8',
    accent: '#3EBDC6',
    labelKey: 'settings.paletteOcean',
  },
  {
    id: 'slate',
    primary: '#334155',
    accent: '#6366F1',
    labelKey: 'settings.paletteSlate',
  },
];

interface PalettePickerProps {
  value: ColorPalette;
  onChange: (palette: ColorPalette) => void;
  'data-testid'?: string;
}

export const PalettePicker: React.FC<PalettePickerProps> = ({
  value,
  onChange,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();

  return (
    <div
      className="flex gap-2"
      role="radiogroup"
      aria-label={t('settings.colorPalette')}
      data-testid={dataTestId}
    >
      {PALETTES.map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={value === p.id}
          aria-label={t(p.labelKey)}
          title={t(p.labelKey)}
          onClick={() => onChange(p.id)}
          className={cn(
            'relative h-8 w-8 rounded-full overflow-hidden border-2 transition-all',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
            value === p.id
              ? 'border-foreground scale-110'
              : 'border-transparent hover:scale-105'
          )}
          data-testid={dataTestId ? `${dataTestId}-${p.id}` : undefined}
        >
          <span
            className="absolute inset-0"
            style={{
              background: `linear-gradient(135deg, ${p.primary} 50%, ${p.accent} 50%)`,
            }}
          />
        </button>
      ))}
    </div>
  );
};

export default PalettePicker;
