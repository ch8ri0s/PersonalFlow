// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ColorPalette = 'navy' | 'default' | 'ocean' | 'slate';

const VALID_PALETTES: ColorPalette[] = ['navy', 'default', 'ocean', 'slate'];

export const useTheme = () => {
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  const [palette, setPaletteState] = useState<ColorPalette>('default');

  // Initialize theme from localStorage or system preference
  useEffect(() => {
    const savedTheme = (localStorage.getItem('theme') ||
      localStorage.getItem('themeMode')) as ThemeMode;
    if (savedTheme && ['light', 'dark', 'system'].includes(savedTheme)) {
      setThemeMode(savedTheme);
    } else {
      setThemeMode('system');
    }

    const savedPalette = localStorage.getItem('palette') as ColorPalette;
    if (savedPalette && VALID_PALETTES.includes(savedPalette)) {
      setPaletteState(savedPalette);
    }
  }, []);

  // Save theme preference and apply changes
  useEffect(() => {
    const applyTheme = () => {
      if (themeMode === 'system') {
        const prefersDark = window.matchMedia(
          '(prefers-color-scheme: dark)'
        ).matches;
        document.documentElement.classList.toggle('dark', prefersDark);
        setIsDarkMode(prefersDark);
      } else {
        const isDark = themeMode === 'dark';
        document.documentElement.classList.toggle('dark', isDark);
        setIsDarkMode(isDark);
      }
    };

    localStorage.setItem('theme', themeMode);
    applyTheme();

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      if (themeMode === 'system') {
        applyTheme();
      }
    };

    mediaQuery.addEventListener('change', handleChange);

    return () => {
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, [themeMode]);

  // Apply palette to DOM
  useEffect(() => {
    if (palette === 'default') {
      document.documentElement.removeAttribute('data-palette');
    } else {
      document.documentElement.setAttribute('data-palette', palette);
    }
    localStorage.setItem('palette', palette);
  }, [palette]);

  const setPalette = (newPalette: ColorPalette) => {
    if (VALID_PALETTES.includes(newPalette)) {
      setPaletteState(newPalette);
    }
  };

  return {
    isDarkMode,
    themeMode,
    setThemeMode,
    palette,
    setPalette,
  };
};
