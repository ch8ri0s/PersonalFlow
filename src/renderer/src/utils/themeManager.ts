// SPDX-License-Identifier: EUPL-1.2
/**
 * Theme manager for handling light/dark mode
 * This service provides functionality to:
 * - Get the current theme (light/dark)
 * - Set the theme and persist it
 * - Listen to theme changes
 */

export type Theme = 'light' | 'dark' | 'system';
export type ColorPalette = 'navy' | 'default' | 'ocean' | 'slate';
const VALID_PALETTES: ColorPalette[] = ['navy', 'default', 'ocean', 'slate'];
type ThemeCallback = (theme: 'light' | 'dark') => void;

// Simple EventEmitter implementation
class EventEmitter {
  private listeners: { [key: string]: ThemeCallback[] } = {};

  addEventListener(callback: ThemeCallback) {
    if (!this.listeners['theme']) {
      this.listeners['theme'] = [];
    }
    this.listeners['theme'].push(callback);
  }

  removeEventListener(callback: ThemeCallback) {
    if (!this.listeners['theme']) return;
    this.listeners['theme'] = this.listeners['theme'].filter(
      (cb) => cb !== callback
    );
  }

  emit(theme: 'light' | 'dark') {
    if (!this.listeners['theme']) return;
    this.listeners['theme'].forEach((callback) => callback(theme));
  }
}

class ThemeManagerClass extends EventEmitter {
  private theme: Theme = 'system';
  private palette: ColorPalette = 'default';
  private static instance: ThemeManagerClass;
  private systemDarkMode: boolean = window.matchMedia(
    '(prefers-color-scheme: dark)'
  ).matches;

  private constructor() {
    super();
    this.initTheme();
  }

  static getInstance(): ThemeManagerClass {
    if (!ThemeManagerClass.instance) {
      ThemeManagerClass.instance = new ThemeManagerClass();
    }
    return ThemeManagerClass.instance;
  }

  private initTheme() {
    // Try to get theme from localStorage
    const savedTheme = localStorage.getItem('theme') as Theme;
    if (savedTheme && ['light', 'dark', 'system'].includes(savedTheme)) {
      this.theme = savedTheme;
    }

    // Apply theme
    this.applyTheme();

    // Initialize palette
    const savedPalette = localStorage.getItem('palette') as ColorPalette;
    if (savedPalette && VALID_PALETTES.includes(savedPalette)) {
      this.palette = savedPalette;
    }
    this.applyPalette();

    // Listen for system theme changes
    window
      .matchMedia('(prefers-color-scheme: dark)')
      .addEventListener('change', (e) => {
        this.systemDarkMode = e.matches;
        if (this.theme === 'system') {
          this.applyTheme();
        }
      });
  }

  private applyTheme() {
    const effectiveTheme = this.getEffectiveTheme();
    document.documentElement.classList.toggle(
      'dark',
      effectiveTheme === 'dark'
    );
    this.emit(effectiveTheme);
  }

  private applyPalette() {
    if (this.palette === 'default') {
      document.documentElement.removeAttribute('data-palette');
    } else {
      document.documentElement.setAttribute('data-palette', this.palette);
    }
  }

  getPalette(): ColorPalette {
    return this.palette;
  }

  setPalette(palette: ColorPalette) {
    if (!VALID_PALETTES.includes(palette)) {
      throw new Error('Invalid palette');
    }
    this.palette = palette;
    localStorage.setItem('palette', palette);
    this.applyPalette();
  }

  getTheme(): Theme {
    return this.theme;
  }

  getEffectiveTheme(): 'light' | 'dark' {
    if (this.theme === 'system') {
      return this.systemDarkMode ? 'dark' : 'light';
    }
    return this.theme as 'light' | 'dark';
  }

  setTheme(theme: Theme) {
    if (!['light', 'dark', 'system'].includes(theme)) {
      throw new Error('Invalid theme');
    }

    this.theme = theme;
    localStorage.setItem('theme', theme);
    this.applyTheme();
  }

  /**
   * Toggle between light and dark
   */
  public toggleTheme(): void {
    const currentEffective = this.getEffectiveTheme();
    this.setTheme(currentEffective === 'dark' ? 'light' : 'dark');
  }
}

// Export the singleton instance
export const ThemeManager = ThemeManagerClass.getInstance();

// Initialize theme on page load
document.addEventListener('DOMContentLoaded', () => {
  ThemeManager.setTheme(ThemeManager.getTheme());
});

export default ThemeManager;
