// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';

export const useTheme = () => {
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');

  // Initialize theme from localStorage or system preference
  useEffect(() => {
    // Read from 'theme' key (used by theme-init.js), fallback to legacy 'themeMode' key
    const savedTheme = (localStorage.getItem('theme') ||
      localStorage.getItem('themeMode')) as ThemeMode;
    if (savedTheme && ['light', 'dark', 'system'].includes(savedTheme)) {
      setThemeMode(savedTheme);
    } else {
      setThemeMode('system');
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

    // Write to 'theme' key (read by theme-init.js for pre-paint)
    localStorage.setItem('theme', themeMode);
    applyTheme();

    // Set up listener for system preference changes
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

  return {
    isDarkMode,
    themeMode,
    setThemeMode,
  };
};
