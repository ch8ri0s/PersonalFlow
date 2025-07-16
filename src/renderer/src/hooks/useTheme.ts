import { useState, useEffect } from 'react';
import { ThemeManager, Theme } from '../utils/ThemeManager';

interface UseThemeReturn {
  isDarkMode: boolean;
  themeMode: Theme;
  setThemeMode: (theme: Theme) => void;
}

export const useTheme = (): UseThemeReturn => {
  const [themeMode, setThemeMode] = useState<Theme>(ThemeManager.getTheme());
  const [isDarkMode, setIsDarkMode] = useState(
    ThemeManager.getEffectiveTheme() === 'dark'
  );

  useEffect(() => {
    const handleThemeUpdate = (theme: 'light' | 'dark') => {
      setIsDarkMode(theme === 'dark');
      setThemeMode(ThemeManager.getTheme());
    };

    ThemeManager.addEventListener(handleThemeUpdate);

    return () => {
      ThemeManager.removeEventListener(handleThemeUpdate);
    };
  }, []);

  const handleThemeChange = (newTheme: Theme) => {
    ThemeManager.setTheme(newTheme);
  };

  return {
    isDarkMode,
    themeMode,
    setThemeMode: handleThemeChange,
  };
}; 