/**
 * CSP Nonce Coordination Service
 *
 * Manages Content Security Policy nonces between main and renderer processes
 * to ensure secure script and style execution while preventing XSS attacks.
 */

import { webContents, BrowserWindow } from 'electron';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import * as crypto from 'crypto';

export interface CSPNonces {
  script: string;
  style: string;
  img?: string;
}

export interface CSPConfig {
  enableNonces: boolean;
  rotateInterval: number; // minutes
  strictMode: boolean;
}

/**
 * CSP Nonce Service for Main Process
 * Generates and manages nonces for secure content loading
 */
export class CSPNonceService {
  private static instance: CSPNonceService | null = null;
  private currentNonces: CSPNonces;
  private rotationTimer: NodeJS.Timeout | null = null;
  private config: CSPConfig = {
    enableNonces: true,
    rotateInterval: 15, // 15 minutes
    strictMode: true
  };

  private constructor() {
    this.currentNonces = this.generateNonces();
  }

  static getInstance(): CSPNonceService {
    if (!CSPNonceService.instance) {
      CSPNonceService.instance = new CSPNonceService();
    }
    return CSPNonceService.instance;
  }

  /**
   * Initialize CSP nonce service
   */
  async initialize(config?: Partial<CSPConfig>): Promise<ServiceResult<void>> {
    try {
      if (config) {
        this.config = { ...this.config, ...config };
      }

      // Start nonce rotation if enabled
      if (this.config.enableNonces && this.config.rotateInterval > 0) {
        this.startNonceRotation();
      }

      logger.info('CSP Nonce Service initialized', { config: this.config });
      return ServiceResultBuilder.success(undefined);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to initialize CSP Nonce Service:', { error: errorMessage });
      return ServiceResultBuilder.error(`Failed to initialize CSP service: ${errorMessage}`);
    }
  }

  /**
   * Get current nonces
   */
  getCurrentNonces(): CSPNonces {
    return { ...this.currentNonces };
  }

  /**
   * Generate new nonces and broadcast to all renderer processes
   */
  async rotateNonces(): Promise<ServiceResult<CSPNonces>> {
    try {
      const oldNonces = { ...this.currentNonces };
      this.currentNonces = this.generateNonces();

      // Broadcast new nonces to all renderer processes
      await this.broadcastNoncesToRenderers();

      logger.info('CSP nonces rotated successfully', {
        oldScript: oldNonces.script.substring(0, 8) + '...',
        newScript: this.currentNonces.script.substring(0, 8) + '...'
      });

      return ServiceResultBuilder.success({ ...this.currentNonces });
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to rotate CSP nonces:', { error: errorMessage });
      return ServiceResultBuilder.error(`Failed to rotate nonces: ${errorMessage}`);
    }
  }

  /**
   * Generate CSP header for a BrowserWindow
   */
  generateCSPHeader(): string {
    if (!this.config.enableNonces) {
      // Basic CSP without nonces
      return this.getBasicCSP();
    }

    const { script, style, img } = this.currentNonces;

    // Build CSP directives
    const directives = [
      "default-src 'self'",
      `script-src 'self' 'nonce-${script}' 'unsafe-eval'`, // unsafe-eval needed for Vite dev
      `style-src 'self' 'nonce-${style}' 'unsafe-inline'`, // unsafe-inline for compatibility
      `img-src 'self' data: https: ${img ? `'nonce-${img}'` : ''}`,
      "font-src 'self' data:",
      "connect-src 'self' ws: wss: http: https:",
      "media-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'"
    ];

    // Add strict directives if enabled
    if (this.config.strictMode) {
      directives.push(
        "upgrade-insecure-requests",
        "block-all-mixed-content"
      );
    }

    return directives.join('; ');
  }

  /**
   * Configure CSP for a BrowserWindow
   */
  async configureWindowCSP(window: BrowserWindow): Promise<ServiceResult<void>> {
    try {
      const cspHeader = this.generateCSPHeader();

      // Set CSP via web security
      window.webContents.session.webRequest.onHeadersReceived((details, callback) => {
        callback({
          responseHeaders: {
            ...details.responseHeaders,
            'Content-Security-Policy': cspHeader
          }
        });
      });

      // Send initial nonces to renderer
      await this.sendNoncesToRenderer(window.webContents);

      logger.info('CSP configured for window', {
        windowId: window.id,
        nonces: this.config.enableNonces
      });

      return ServiceResultBuilder.success(undefined);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to configure window CSP:', { error: errorMessage });
      return ServiceResultBuilder.error(`Failed to configure CSP: ${errorMessage}`);
    }
  }

  /**
   * Clean up resources
   */
  destroy(): void {
    if (this.rotationTimer) {
      clearInterval(this.rotationTimer);
      this.rotationTimer = null;
    }
    logger.info('CSP Nonce Service destroyed');
  }

  // Private methods

  private generateNonces(): CSPNonces {
    return {
      script: this.generateNonce(),
      style: this.generateNonce(),
      img: this.generateNonce()
    };
  }

  private generateNonce(): string {
    return crypto.randomBytes(16).toString('base64');
  }

  private startNonceRotation(): void {
    if (this.rotationTimer) {
      clearInterval(this.rotationTimer);
    }

    const intervalMs = this.config.rotateInterval * 60 * 1000;
    this.rotationTimer = setInterval(async () => {
      await this.rotateNonces();
    }, intervalMs);

    logger.info('Nonce rotation started', {
      intervalMinutes: this.config.rotateInterval
    });
  }

  private async broadcastNoncesToRenderers(): Promise<void> {
    const allWebContents = webContents.getAllWebContents();

    for (const contents of allWebContents) {
      try {
        await this.sendNoncesToRenderer(contents);
      } catch (error) {
        // Continue with other renderers if one fails
        logger.warn('Failed to send nonces to renderer', {
          id: contents.id,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }

  private async sendNoncesToRenderer(contents: Electron.WebContents): Promise<void> {
    if (contents.isDestroyed()) {
      return;
    }

    try {
      // Send nonces to renderer process
      contents.send('csp-nonces-updated', this.currentNonces);
    } catch (error) {
      // Renderer might not be ready or destroyed
      logger.debug('Could not send nonces to renderer', {
        id: contents.id,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  private getBasicCSP(): string {
    const directives = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-eval' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "font-src 'self' data:",
      "connect-src 'self' ws: wss: http: https:",
      "media-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'"
    ];

    return directives.join('; ');
  }
}

// Export singleton
export const cspNonceService = CSPNonceService.getInstance();