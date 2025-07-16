import React, { useState, useEffect } from 'react';
import { FaSun, FaMoon, FaDesktop } from 'react-icons/fa';
import { ThemeManager, Theme } from '../utils/ThemeManager';

interface ThemeSwitcherProps {
  className?: string;
}

const ThemeSwitcher: React.FC<ThemeSwitcherProps> = ({ className = '' }) => {
  const [theme, setTheme] = useState<Theme>(ThemeManager.getTheme());
  
  // Update state when theme changes
  useEffect(() => {
    const handleThemeChange = () => {
      setTheme(ThemeManager.getTheme());
    };
    
    ThemeManager.addEventListener(handleThemeChange);
    return () => ThemeManager.removeEventListener(handleThemeChange);
  }, []);
  
  // Handle theme change
  const handleThemeChange = (newTheme: Theme) => {
    ThemeManager.setTheme(newTheme);
    setTheme(newTheme);
  };
  
  return (
    <div className={`theme-switcher ${className}`}>
      <button 
        onClick={() => handleThemeChange('light')}
        className={`theme-switcher__button ${theme === 'light' ? 'active' : ''}`}
        title="Light Theme"
        aria-label="Use light theme"
      >
        <FaSun />
      </button>
      
      <button 
        onClick={() => handleThemeChange('dark')}
        className={`theme-switcher__button ${theme === 'dark' ? 'active' : ''}`}
        title="Dark Theme"
        aria-label="Use dark theme"
      >
        <FaMoon />
      </button>
      
      <button 
        onClick={() => handleThemeChange('system')}
        className={`theme-switcher__button ${theme === 'system' ? 'active' : ''}`}
        title="System Theme"
        aria-label="Use system theme"
      >
        <FaDesktop />
      </button>
    </div>
  );
};

export default ThemeSwitcher;
