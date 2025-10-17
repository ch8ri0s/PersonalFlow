import { useState, useEffect } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';

export const useTheme = () => {
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');

  // Apply theme changes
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

  // Initialize theme from localStorage or system preference
  useEffect(() => {
    const savedTheme = localStorage.getItem('themeMode') as ThemeMode;
    if (savedTheme) {
      setThemeMode(savedTheme);
    } else {
      setThemeMode('system');
    }
  }, []);

  // Save theme preference and apply changes
  useEffect(() => {
    localStorage.setItem('themeMode', themeMode);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- applyTheme accesses themeMode from closure
  }, [themeMode]);

  return {
    isDarkMode,
    themeMode,
    setThemeMode,
  };
};
