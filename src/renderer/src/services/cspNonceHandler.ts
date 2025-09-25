/**
 * Renderer Process CSP Nonce Handler
 *
 * Receives and applies CSP nonces from the main process
 * to ensure secure content loading in the renderer.
 */

import { CSPNonces } from '../../services/security/CSPNonceService';

export class CSPNonceHandler {
  private static instance: CSPNonceHandler | null = null;
  private currentNonces: CSPNonces | null = null;

  private constructor() {
    this.setupNonceListener();
  }

  static getInstance(): CSPNonceHandler {
    if (!CSPNonceHandler.instance) {
      CSPNonceHandler.instance = new CSPNonceHandler();
    }
    return CSPNonceHandler.instance;
  }

  /**
   * Get current nonces
   */
  getCurrentNonces(): CSPNonces | null {
    return this.currentNonces;
  }

  /**
   * Apply nonce to a script element
   */
  applyScriptNonce(script: HTMLScriptElement): void {
    if (this.currentNonces?.script) {
      script.nonce = this.currentNonces.script;
    }
  }

  /**
   * Apply nonce to a style element
   */
  applyStyleNonce(style: HTMLStyleElement | HTMLLinkElement): void {
    if (this.currentNonces?.style) {
      style.nonce = this.currentNonces.style;
    }
  }

  /**
   * Create a script element with nonce
   */
  createScript(src?: string, content?: string): HTMLScriptElement {
    const script = document.createElement('script');

    if (src) {
      script.src = src;
    }

    if (content) {
      script.textContent = content;
    }

    this.applyScriptNonce(script);
    return script;
  }

  /**
   * Create a style element with nonce
   */
  createStyle(content: string): HTMLStyleElement {
    const style = document.createElement('style');
    style.textContent = content;
    this.applyStyleNonce(style);
    return style;
  }

  /**
   * Inject CSS with nonce
   */
  injectCSS(css: string, id?: string): void {
    // Remove existing style with same ID
    if (id) {
      const existing = document.getElementById(id);
      if (existing) {
        existing.remove();
      }
    }

    const style = this.createStyle(css);
    if (id) {
      style.id = id;
    }

    document.head.appendChild(style);
  }

  /**
   * Load external script with nonce
   */
  async loadScript(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const script = this.createScript(src);

      script.onload = () => resolve();
      script.onerror = () => reject(new Error(`Failed to load script: ${src}`));

      document.head.appendChild(script);
    });
  }

  // Private methods

  private setupNonceListener(): void {
    // Listen for nonce updates from main process
    if (typeof window !== 'undefined' && window.electronAPI) {
      window.electronAPI.onCSPNoncesUpdated((nonces: CSPNonces) => {
        this.currentNonces = nonces;
        console.debug('CSP nonces updated in renderer', {
          script: nonces.script.substring(0, 8) + '...',
          style: nonces.style.substring(0, 8) + '...'
        });
      });
    }
  }
}

// Export singleton
export const cspNonceHandler = CSPNonceHandler.getInstance();

// Global utility functions for convenience
export function withScriptNonce(script: HTMLScriptElement): HTMLScriptElement {
  cspNonceHandler.applyScriptNonce(script);
  return script;
}

export function withStyleNonce(element: HTMLStyleElement | HTMLLinkElement): HTMLStyleElement | HTMLLinkElement {
  cspNonceHandler.applyStyleNonce(element);
  return element;
}

export function createSecureScript(src?: string, content?: string): HTMLScriptElement {
  return cspNonceHandler.createScript(src, content);
}

export function createSecureStyle(content: string): HTMLStyleElement {
  return cspNonceHandler.createStyle(content);
}

export function injectSecureCSS(css: string, id?: string): void {
  cspNonceHandler.injectCSS(css, id);
}

export async function loadSecureScript(src: string): Promise<void> {
  return cspNonceHandler.loadScript(src);
}