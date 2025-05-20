import { useState, useEffect } from 'react';
import { themeManager, Theme } from '../utils/themeManager';

interface UseThemeReturn {
  isDarkMode: boolean;
  themeMode: Theme;
  setThemeMode: (theme: Theme) => void;
}

export const useTheme = (): UseThemeReturn => {
  const [themeMode, setThemeMode] = useState<Theme>(themeManager.getTheme());
  const [isDarkMode, setIsDarkMode] = useState(
    themeManager.getEffectiveTheme() === 'dark'
  );

  useEffect(() => {
    const handleThemeUpdate = (theme: 'light' | 'dark') => {
      setIsDarkMode(theme === 'dark');
      setThemeMode(themeManager.getTheme());
    };

    themeManager.addEventListener(handleThemeUpdate);

    return () => {
      themeManager.removeEventListener(handleThemeUpdate);
    };
  }, []);

  const handleThemeChange = (newTheme: Theme) => {
    themeManager.setTheme(newTheme);
  };

  return {
    isDarkMode,
    themeMode,
    setThemeMode: handleThemeChange,
  };
}; 