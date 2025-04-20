// Re-export the Vite configurations for easier importing
import electronViteConfig from './electron.vite.config.js';

// Extract the main, preload, and renderer configurations
export const mainConfig = electronViteConfig.main;
export const preloadConfig = electronViteConfig.preload;
export const rendererConfig = electronViteConfig.renderer;

// Export the default config (needed for Vite CLI)
export default electronViteConfig.renderer; 