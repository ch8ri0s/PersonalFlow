// src/utils/linkedIn2FAHelper.ts
import { logger } from './logger';

// Import setTimeout for proper global scope usage
const { setTimeout } = global;

export interface TwoFactorChallenge {
  type: '2fa' | 'captcha' | 'security_check' | 'unknown';
  method: 'sms' | 'authenticator' | 'email' | 'pin' | 'unknown';
  instructions: string;
  inputSelector?: string;
  detected: boolean;
  url: string;
}

export interface TwoFactorOptions {
  timeout?: number; // milliseconds
  checkInterval?: number; // milliseconds
  autoDetect?: boolean;
  showBrowser?: boolean;
}

/**
 * LinkedIn 2FA Detection and Handling Utilities
 */
export class LinkedIn2FAHelper {
  private static readonly DEFAULT_TIMEOUT = 300000; // 5 minutes
  private static readonly DEFAULT_CHECK_INTERVAL = 3000; // 3 seconds

  /**
   * Comprehensive 2FA challenge detection
   */
  static async detect2FAChallenge(browser: any): Promise<TwoFactorChallenge> {
    try {
      const challengeInfo = await browser.webContents.executeJavaScript(`
        (() => {
          // Comprehensive selectors for 2FA detection
          const selectors = {
            inputs: [
              'input[name="pin"]',
              'input[name="challengeId"]', 
              'input[name="verification-code"]',
              'input[name="verificationPin"]',
              'input[name="verificationCode"]',
              'input[id*="verification"]',
              'input[id*="challenge"]',
              'input[id*="pin"]',
              'input[data-test-id*="verification"]',
              'input[placeholder*="code"]',
              'input[placeholder*="verification"]',
              'input[type="text"][maxlength="6"]',
              'input[type="tel"][maxlength="6"]'
            ],            
            forms: [
              '.challenge-form',
              '.two-step-verification',
              '.security-challenge-form',
              '[data-testid="two-factor"]',
              '[data-testid="challenge-form"]',
              '.cp-challenge-form',
              '.challenge-step-up-form',
              'form[action*="challenge"]',
              'form[action*="verification"]',
              'form[data-challenge-type]',
              '.security-challenge'
            ],
            
            text: [
              'verification code',
              'security code',
              'authenticator',
              'two-factor',
              'enter the code',
              'text message',
              'SMS code',
              'mobile authentication',
              'please enter the pin',
              'enter your pin',
              'authentication app'
            ]
          };
          
          // Check for form elements
          const hasInputs = selectors.inputs.some(selector => {
            try {
              return document.querySelector(selector) !== null;
            } catch (e) {
              return false;
            }
          });
          
          const hasForms = selectors.forms.some(selector => {
            try {
              return document.querySelector(selector) !== null;
            } catch (e) {
              return false;
            }
          });
          
          // Check page content
          const bodyText = document.body.textContent || '';
          const bodyTextLower = bodyText.toLowerCase();
          
          const hasTextIndicators = selectors.text.some(text => 
            bodyTextLower.includes(text.toLowerCase())
          );
          
          // Determine 2FA method
          let method = 'unknown';
          if (bodyTextLower.includes('authenticator') || bodyTextLower.includes('authentication app')) {
            method = 'authenticator';
          } else if (bodyTextLower.includes('text message') || bodyTextLower.includes('sms')) {
            method = 'sms';
          } else if (bodyTextLower.includes('email')) {
            method = 'email';
          } else if (bodyTextLower.includes('pin')) {
            method = 'pin';
          }
          
          // Find input selector
          let inputSelector = null;
          for (const selector of selectors.inputs) {
            if (document.querySelector(selector)) {
              inputSelector = selector;
              break;
            }
          }
          
          // Check URL for challenge indicators
          const currentUrl = window.location.href;
          const urlChallengeIndicators = [
            'challenge',
            'verification',
            'two-step',
            'security-challenge',
            'pin-challenge',
            'authenticate'
          ];
          
          const hasUrlIndicators = urlChallengeIndicators.some(indicator => 
            currentUrl.toLowerCase().includes(indicator)
          );
          
          const detected = hasInputs || hasForms || hasTextIndicators || hasUrlIndicators;
          
          return {
            type: detected ? '2fa' : 'unknown',
            method,
            detected,
            url: currentUrl,
            inputSelector,
            hasInputs,
            hasForms,
            hasTextIndicators,
            hasUrlIndicators,
            pageTitle: document.title,
            relevantText: bodyText.substring(0, 800)
          };
        })()
      `);

      // Generate user-friendly instructions
      const instructions = this.generateInstructions(challengeInfo.method, challengeInfo);

      return {
        type: challengeInfo.detected ? '2fa' : 'unknown',
        method: challengeInfo.method,
        instructions,
        inputSelector: challengeInfo.inputSelector,
        detected: challengeInfo.detected,
        url: challengeInfo.url
      };
    } catch (error) {
      logger.error('Error detecting 2FA challenge:', { error: error instanceof Error ? error.message : String(error) });
      return {
        type: 'unknown',
        method: 'unknown',
        instructions: 'Please complete authentication in the browser window',
        detected: false,
        url: ''
      };
    }
  }

  /**
   * Generate user-friendly instructions based on 2FA method
   */
  private static generateInstructions(method: string, challengeInfo: any): string {
    const baseInstructions = {
      authenticator: 'Open your authenticator app (Google Authenticator, Authy, etc.) and enter the 6-digit code',
      sms: 'Check your mobile phone for a text message with the verification code',
      email: 'Check your email inbox for a verification code from LinkedIn',
      pin: 'Enter your LinkedIn security PIN',
      unknown: 'Complete the verification process in the browser window'
    };

    let instruction = baseInstructions[method as keyof typeof baseInstructions] || baseInstructions.unknown;

    // Add context-specific hints
    if (challengeInfo.relevantText) {
      const text = challengeInfo.relevantText.toLowerCase();
      
      if (text.includes('6 digit') || text.includes('six digit')) {
        instruction += ' (6 digits)';
      }
      
      if (text.includes('expires') || text.includes('valid for')) {
        instruction += '. Note: The code may expire quickly, so enter it promptly.';
      }
    }

    return instruction;
  }

  /**
   * Wait for 2FA completion with progress callbacks
   */
  static async waitForCompletion(
    browser: any,
    options: TwoFactorOptions = {},
    progressCallback?: (progress: { message: string; timeRemaining: number }) => void
  ): Promise<boolean> {
    const {
      timeout = this.DEFAULT_TIMEOUT,
      checkInterval = this.DEFAULT_CHECK_INTERVAL,
      showBrowser = true
    } = options;

    if (showBrowser && browser) {
      browser.show();
      browser.focus();
    }

    let elapsedTime = 0;
    let lastProgressUpdate = 0;

    while (elapsedTime < timeout) {
      try {
        const currentUrl = browser.webContents.getURL();
        
        // Success indicators
        const successIndicators = [
          'feed',
          'mynetwork',
          'in/',
          'messaging',
          'notifications',
          'jobs'
        ];
        
        const isSuccess = successIndicators.some(indicator => 
          currentUrl.includes(indicator)
        );
        
        if (isSuccess) {
          logger.info('2FA authentication completed successfully');
          return true;
        }

        // Check if still on challenge page
        const challenge = await this.detect2FAChallenge(browser);
        if (!challenge.detected) {
          // Not on challenge page anymore, wait a bit and recheck
          await this.delay(2000);
          const recheckUrl = browser.webContents.getURL();
          if (successIndicators.some(indicator => recheckUrl.includes(indicator))) {
            return true;
          }
        }

        // Progress callback
        const now = Date.now();
        if (progressCallback && (now - lastProgressUpdate > 10000)) { // Every 10 seconds
          const timeRemaining = timeout - elapsedTime;
          progressCallback({
            message: `Waiting for verification... (${Math.floor(timeRemaining / 1000)}s remaining)`,
            timeRemaining
          });
          lastProgressUpdate = now;
        }

        await this.delay(checkInterval);
        elapsedTime += checkInterval;
      } catch (error) {
        logger.error('Error during 2FA wait:', { error: error instanceof Error ? error.message : String(error) });
        break;
      }
    }

    logger.error('2FA authentication timed out');
    return false;
  }

  /**
   * Prepare browser for 2FA interaction
   */
  static prepareBrowserFor2FA(browser: any): void {
    try {
      browser.show();
      browser.focus();
      browser.moveTop();
      
      const bounds = browser.getBounds();
      if (bounds.width < 600 || bounds.height < 700) {
        browser.setBounds({
          ...bounds,
          width: Math.max(bounds.width, 800),
          height: Math.max(bounds.height, 900)
        });
      }
      
      browser.center();
      logger.info('Browser prepared for 2FA interaction');
    } catch (error) {
      logger.error('Error preparing browser for 2FA:', { error: error instanceof Error ? error.message : String(error) });
    }
  }

  private static delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
