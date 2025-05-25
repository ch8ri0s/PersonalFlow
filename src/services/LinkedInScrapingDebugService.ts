// src/services/LinkedInScrapingDebugService.ts
import { BrowserWindow } from 'electron';
import { logger } from '../utils/logger';
import { LinkedIn2FAHelper } from '../utils/linkedIn2FAHelper';

export interface ProfileCandidate {
  profileUrl: string;
  name: string;
  headline?: string;
  company?: string;
  location?: string;
  profileImageUrl?: string;
  confidenceScore: number;
  matchReason: string;
}

export interface DebugSession {
  sessionId: string;
  query: string;
  browser: BrowserWindow;
  screenshots: string[];
  networkLogs: string[];
  currentStep: string;
  isPaused: boolean;
  manualSelectionActive: boolean;
  profileCandidates: ProfileCandidate[];
}

export interface ManualSelectionCallback {
  (candidates: ProfileCandidate[]): Promise<ProfileCandidate | null>;
}

export interface DebugControls {
  pause: () => void;
  resume: () => void;
  step: () => void;
  screenshot: () => Promise<string>;
  inspectElement: (selector: string) => Promise<any>;
  selectProfile: (candidates: ProfileCandidate[]) => Promise<ProfileCandidate | null>;
}

/**
 * Advanced debugging service for LinkedIn scraping with manual intervention capabilities
 */
export class LinkedInScrapingDebugService {
  private activeSessions = new Map<string, DebugSession>();
  private manualSelectionCallback?: ManualSelectionCallback;

  /**
   * Start a debug session with enhanced controls
   */
  async startDebugSession(
    query: string,
    options: {
      visible?: boolean;
      autoSelection?: boolean;
      confidenceThreshold?: number;
      manualSelectionCallback?: ManualSelectionCallback;
    } = {}
  ): Promise<{ sessionId: string; controls: DebugControls }> {
    const sessionId = `debug_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const browser = new BrowserWindow({
      width: 1400,
      height: 1000,
      show: options.visible ?? true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        partition: 'persist:linkedin-debug'
      },
      title: `LinkedIn Debug Session: ${query}`
    });

    // Add debug toolbar
    await this.setupDebugToolbar(browser);

    const session: DebugSession = {
      sessionId,
      query,
      browser,
      screenshots: [],
      networkLogs: [],
      currentStep: 'initialized',
      isPaused: false,
      manualSelectionActive: false,
      profileCandidates: []
    };

    this.activeSessions.set(sessionId, session);
    this.manualSelectionCallback = options.manualSelectionCallback;

    // Setup network monitoring
    this.setupNetworkMonitoring(browser, session);

    // Create debug controls
    const controls: DebugControls = {
      pause: () => this.pauseSession(sessionId),
      resume: () => this.resumeSession(sessionId),
      step: () => this.stepSession(sessionId),
      screenshot: () => this.captureScreenshot(sessionId),
      inspectElement: (selector) => this.inspectElement(sessionId, selector),
      selectProfile: (candidates) => this.manualProfileSelection(sessionId, candidates)
    };

    logger.info(`Debug session started: ${sessionId} for query: ${query}`);
    return { sessionId, controls };
  }

  /**
   * Setup debug toolbar in the browser window
   */
  private async setupDebugToolbar(browser: BrowserWindow): Promise<void> {
    // Inject debug toolbar CSS and HTML
    await browser.webContents.executeJavaScript(`
      // Create debug toolbar
      const debugToolbar = document.createElement('div');
      debugToolbar.id = 'linkedin-debug-toolbar';
      debugToolbar.style.cssText = \`
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        height: 60px;
        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
        color: white;
        z-index: 10000;
        display: flex;
        align-items: center;
        padding: 0 20px;
        font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
        font-size: 14px;
        box-shadow: 0 2px 10px rgba(0,0,0,0.2);
        border-bottom: 3px solid #5a67d8;
      \`;
      
      debugToolbar.innerHTML = \`
        <div style="display: flex; align-items: center; gap: 15px; width: 100%;">
          <div style="font-weight: bold; font-size: 16px;">🔍 LinkedIn Debug Mode</div>
          <div id="debug-status" style="padding: 4px 8px; background: rgba(255,255,255,0.2); border-radius: 4px;">Ready</div>
          <div style="flex: 1;"></div>
          <button id="debug-pause" style="padding: 6px 12px; background: #f56565; border: none; border-radius: 4px; color: white; cursor: pointer;">⏸️ Pause</button>
          <button id="debug-step" style="padding: 6px 12px; background: #48bb78; border: none; border-radius: 4px; color: white; cursor: pointer;">⏭️ Step</button>
          <button id="debug-screenshot" style="padding: 6px 12px; background: #4299e1; border: none; border-radius: 4px; color: white; cursor: pointer;">📸 Screenshot</button>
          <div id="debug-timer" style="font-family: monospace; font-size: 12px;">00:00</div>
        </div>
      \`;
      
      document.body.insertBefore(debugToolbar, document.body.firstChild);
      document.body.style.paddingTop = '60px';
      
      // Start timer
      const startTime = Date.now();
      setInterval(() => {
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        const minutes = Math.floor(elapsed / 60).toString().padStart(2, '0');
        const seconds = (elapsed % 60).toString().padStart(2, '0');
        document.getElementById('debug-timer').textContent = minutes + ':' + seconds;
      }, 1000);
      
      // Add debug info panel
      const debugInfo = document.createElement('div');
      debugInfo.id = 'debug-info-panel';
      debugInfo.style.cssText = \`
        position: fixed;
        top: 60px;
        right: 0;
        width: 300px;
        max-height: 400px;
        background: rgba(0,0,0,0.9);
        color: #00ff00;
        font-family: 'Courier New', monospace;
        font-size: 12px;
        padding: 10px;
        overflow-y: auto;
        z-index: 9999;
        border-left: 2px solid #00ff00;
        display: none;
      \`;
      document.body.appendChild(debugInfo);
      
      // Toggle debug info
      debugToolbar.addEventListener('dblclick', () => {
        debugInfo.style.display = debugInfo.style.display === 'none' ? 'block' : 'none';
      });
      
      window.linkedInDebug = {
        updateStatus: (status) => {
          document.getElementById('debug-status').textContent = status;
        },
        log: (message) => {
          const timestamp = new Date().toLocaleTimeString();
          debugInfo.innerHTML += \`<div>[\${timestamp}] \${message}</div>\`;
          debugInfo.scrollTop = debugInfo.scrollHeight;
        }
      };
    `);
  }

  /**
   * Enhanced search with manual profile selection
   */
  async searchProfilesWithManualSelection(
    sessionId: string,
    query: string,
    options: {
      confidenceThreshold?: number;
      maxCandidates?: number;
      autoSelect?: boolean;
    } = {}
  ): Promise<ProfileCandidate | null> {
    const session = this.activeSessions.get(sessionId);
    if (!session) throw new Error('Debug session not found');

    const {
      confidenceThreshold = 0.8,
      maxCandidates = 5,
      autoSelect = false
    } = options;

    await this.updateDebugStatus(sessionId, `Searching for: ${query}`);
    
    // Navigate to search
    const searchUrl = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(query)}`;
    await session.browser.loadURL(searchUrl);
    await this.delay(3000);

    await this.captureScreenshot(sessionId);

    // Extract profile candidates
    const candidates = await this.extractProfileCandidates(sessionId, query);
    
    if (candidates.length === 0) {
      await this.updateDebugStatus(sessionId, 'No profiles found');
      return null;
    }

    // Calculate confidence scores using AI analysis
    const scoredCandidates = await this.scoreProfileCandidates(candidates, query);
    
    // Sort by confidence score
    scoredCandidates.sort((a, b) => b.confidenceScore - a.confidenceScore);
    
    const topCandidate = scoredCandidates[0];
    
    await this.updateDebugStatus(sessionId, 
      `Found ${candidates.length} candidates. Top match: ${topCandidate.name} (confidence: ${(topCandidate.confidenceScore * 100).toFixed(1)}%)`
    );

    // Auto-select if confidence is high enough
    if (!autoSelect && topCandidate.confidenceScore >= confidenceThreshold) {
      await this.logDebugMessage(sessionId, 
        `Auto-selecting ${topCandidate.name} (confidence: ${(topCandidate.confidenceScore * 100).toFixed(1)}%)`
      );
      return topCandidate;
    }

    // Show manual selection if confidence is low or auto-select disabled
    session.profileCandidates = scoredCandidates.slice(0, maxCandidates);
    session.manualSelectionActive = true;

    await this.updateDebugStatus(sessionId, 'Manual selection required - showing candidates');
    
    // Display candidates for manual selection
    const selectedCandidate = await this.showCandidateSelectionUI(sessionId, session.profileCandidates);
    
    session.manualSelectionActive = false;
    
    if (selectedCandidate) {
      await this.updateDebugStatus(sessionId, `Manually selected: ${selectedCandidate.name}`);
      await this.logDebugMessage(sessionId, `User selected: ${selectedCandidate.name}`);
    } else {
      await this.updateDebugStatus(sessionId, 'No profile selected');
    }

    return selectedCandidate;
  }

  /**
   * Extract profile candidates from search results
   */
  private async extractProfileCandidates(sessionId: string, query: string): Promise<ProfileCandidate[]> {
    const session = this.activeSessions.get(sessionId);
    if (!session) return [];

    await this.logDebugMessage(sessionId, 'Extracting profile candidates from search results...');

    const candidates = await session.browser.webContents.executeJavaScript(`
      (() => {
        const results = [];
        
        // Multiple selectors for different LinkedIn layouts
        const searchResultSelectors = [
          '.search-result__info',
          '.entity-result__content',
          '.search-results-container .result-card',
          '.search-entity-result-universal-template',
          '.reusable-search__result-container'
        ];
        
        let searchResults = [];
        for (const selector of searchResultSelectors) {
          searchResults = document.querySelectorAll(selector);
          if (searchResults.length > 0) break;
        }
        
        window.linkedInDebug?.log(\`Found \${searchResults.length} search result elements\`);
        
        searchResults.forEach((result, index) => {
          try {
            // Extract profile URL
            const linkElement = result.querySelector('a[href*="/in/"], a[data-control-name*="search_srp_result"]');
            const profileUrl = linkElement ? linkElement.href : '';
            
            if (!profileUrl || !profileUrl.includes('/in/')) return;
            
            // Extract name
            const nameSelectors = [
              '.entity-result__title-text a span[aria-hidden="true"]',
              '.search-result__result-link',
              '.result-card__title',
              '.entity-result__title-line a',
              'h3 span[aria-hidden="true"]',
              '.result-lockup__name'
            ];
            
            let name = '';
            for (const selector of nameSelectors) {
              const nameEl = result.querySelector(selector);
              if (nameEl && nameEl.textContent.trim()) {
                name = nameEl.textContent.trim();
                break;
              }
            }
            
            // Extract headline
            const headlineSelectors = [
              '.entity-result__primary-subtitle',
              '.search-result__snippets',
              '.result-card__subtitle',
              '.entity-result__summary'
            ];
            
            let headline = '';
            for (const selector of headlineSelectors) {
              const headlineEl = result.querySelector(selector);
              if (headlineEl && headlineEl.textContent.trim()) {
                headline = headlineEl.textContent.trim();
                break;
              }
            }
            
            // Extract company (often part of headline)
            let company = '';
            if (headline.includes(' at ')) {
              company = headline.split(' at ').pop()?.trim() || '';
            } else if (headline.includes(' | ')) {
              company = headline.split(' | ').pop()?.trim() || '';
            }
            
            // Extract location
            const locationSelectors = [
              '.entity-result__secondary-subtitle',
              '.search-result__snippets .t-black--light',
              '.result-card__misc-item'
            ];
            
            let location = '';
            for (const selector of locationSelectors) {
              const locationEl = result.querySelector(selector);
              if (locationEl && locationEl.textContent.trim() && 
                  !locationEl.textContent.includes('connection')) {
                location = locationEl.textContent.trim();
                break;
              }
            }
            
            // Extract profile image
            const imgElement = result.querySelector('img[alt], .entity-result__image img, .result-card__image img');
            const profileImageUrl = imgElement ? imgElement.src : '';
            
            if (name && profileUrl) {
              results.push({
                profileUrl,
                name,
                headline: headline || '',
                company: company || '',
                location: location || '',
                profileImageUrl: profileImageUrl || '',
                confidenceScore: 0, // Will be calculated later
                matchReason: 'Search result #' + (index + 1)
              });
              
              window.linkedInDebug?.log(\`Extracted: \${name} - \${headline}\`);
            }
          } catch (error) {
            window.linkedInDebug?.log(\`Error extracting result \${index}: \${error.message}\`);
          }
        });
        
        return results;
      })()
    `);

    await this.logDebugMessage(sessionId, `Extracted ${candidates.length} profile candidates`);
    return candidates;
  }
  /**
   * Score profile candidates using AI analysis
   */
  private async scoreProfileCandidates(
    candidates: ProfileCandidate[],
    query: string
  ): Promise<ProfileCandidate[]> {
    const queryWords = query.toLowerCase().split(/\s+/);
    const firstNameQuery = queryWords[0] || '';
    const lastNameQuery = queryWords[queryWords.length - 1] || '';
    
    return candidates.map(candidate => {
      let score = 0;
      let reasons: string[] = [];
      
      const candidateWords = candidate.name.toLowerCase().split(/\s+/);
      const firstNameCandidate = candidateWords[0] || '';
      const lastNameCandidate = candidateWords[candidateWords.length - 1] || '';
      
      // Name matching (most important)
      if (firstNameCandidate === firstNameQuery) {
        score += 0.4;
        reasons.push('First name exact match');
      } else if (firstNameCandidate.includes(firstNameQuery) || firstNameQuery.includes(firstNameCandidate)) {
        score += 0.2;
        reasons.push('First name partial match');
      }
      
      if (lastNameCandidate === lastNameQuery) {
        score += 0.4;
        reasons.push('Last name exact match');
      } else if (lastNameCandidate.includes(lastNameQuery) || lastNameQuery.includes(lastNameCandidate)) {
        score += 0.2;
        reasons.push('Last name partial match');
      }
      
      // Full name similarity
      const fullNameSimilarity = this.calculateStringSimilarity(candidate.name.toLowerCase(), query.toLowerCase());
      score += fullNameSimilarity * 0.3;
      if (fullNameSimilarity > 0.7) reasons.push('High name similarity');
      
      // Bonus for having company info
      if (candidate.company && candidate.company.length > 2) {
        score += 0.05;
        reasons.push('Has company info');
      }
      
      // Bonus for having profile image
      if (candidate.profileImageUrl) {
        score += 0.02;
        reasons.push('Has profile image');
      }
      
      // Penalty for very common/generic names without additional context
      if (['john smith', 'jane doe', 'michael johnson'].includes(candidate.name.toLowerCase()) && 
          !candidate.company) {
        score -= 0.1;
        reasons.push('Common name without context');
      }
      
      return {
        ...candidate,
        confidenceScore: Math.min(score, 1.0),
        matchReason: reasons.join(', ') || 'Basic search match'
      };
    });
  }

  /**
   * Show candidate selection UI in the browser
   */
  private async showCandidateSelectionUI(
    sessionId: string, 
    candidates: ProfileCandidate[]
  ): Promise<ProfileCandidate | null> {
    const session = this.activeSessions.get(sessionId);
    if (!session) return null;

    // Inject candidate selection UI
    await session.browser.webContents.executeJavaScript(`
      // Create modal overlay
      const overlay = document.createElement('div');
      overlay.id = 'candidate-selection-overlay';
      overlay.style.cssText = \`
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: rgba(0,0,0,0.8);
        z-index: 100000;
        display: flex;
        align-items: center;
        justify-content: center;
      \`;
      
      const modal = document.createElement('div');
      modal.style.cssText = \`
        background: white;
        border-radius: 12px;
        padding: 30px;
        max-width: 800px;
        max-height: 80vh;
        overflow-y: auto;
        box-shadow: 0 20px 60px rgba(0,0,0,0.3);
      \`;
      
      modal.innerHTML = \`
        <h2 style="margin: 0 0 20px 0; color: #333; font-size: 24px;">
          🎯 Select the Correct Profile
        </h2>
        <p style="color: #666; margin-bottom: 25px; font-size: 16px;">
          Multiple profiles found. Please select the correct person:
        </p>
        <div id="candidates-list"></div>
        <div style="text-align: center; margin-top: 25px;">
          <button id="cancel-selection" style="
            padding: 12px 24px;
            background: #e2e8f0;
            border: none;
            border-radius: 6px;
            cursor: pointer;
            font-size: 16px;
            margin-right: 10px;
          ">Cancel</button>
        </div>
      \`;
      
      overlay.appendChild(modal);
      document.body.appendChild(overlay);
      
      window.selectedCandidate = null;
      window.selectionComplete = false;
    `);

    // Add candidates to the UI
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      await session.browser.webContents.executeJavaScript(`
        const candidateItem = document.createElement('div');
        candidateItem.style.cssText = \`
          border: 2px solid #e2e8f0;
          border-radius: 8px;
          padding: 20px;
          margin-bottom: 15px;
          cursor: pointer;
          transition: all 0.2s;
          display: flex;
          align-items: center;
          gap: 15px;
        \`;
        
        candidateItem.innerHTML = \`
          <div style="flex-shrink: 0;">
            \${${JSON.stringify(candidate.profileImageUrl)} ? 
              \`<img src="\${${JSON.stringify(candidate.profileImageUrl)}}" style="width: 60px; height: 60px; border-radius: 50%; object-fit: cover;" alt="Profile">\` :
              \`<div style="width: 60px; height: 60px; border-radius: 50%; background: #e2e8f0; display: flex; align-items: center; justify-content: center; font-size: 24px;">👤</div>\`
            }
          </div>
          <div style="flex: 1;">
            <h3 style="margin: 0 0 5px 0; font-size: 18px; color: #333;">
              ${candidate.name}
            </h3>
            <p style="margin: 0 0 5px 0; color: #666; font-size: 14px;">
              ${candidate.headline || 'No headline available'}
            </p>
            \${${JSON.stringify(candidate.company)} ? 
              \`<p style="margin: 0 0 5px 0; color: #4299e1; font-size: 14px;">🏢 \${${JSON.stringify(candidate.company)}}</p>\` : ''
            }
            \${${JSON.stringify(candidate.location)} ? 
              \`<p style="margin: 0 0 10px 0; color: #718096; font-size: 12px;">📍 \${${JSON.stringify(candidate.location)}}</p>\` : ''
            }
            <div style="display: flex; align-items: center; gap: 10px;">
              <span style="
                background: \${${candidate.confidenceScore} > 0.8 ? '#48bb78' : ${candidate.confidenceScore} > 0.6 ? '#ed8936' : '#e53e3e'};
                color: white;
                padding: 4px 8px;
                border-radius: 4px;
                font-size: 12px;
                font-weight: bold;
              ">
                ${Math.round(candidate.confidenceScore * 100)}% Match
              </span>
              <span style="color: #718096; font-size: 12px;">
                ${candidate.matchReason}
              </span>
            </div>
          </div>
        \`;
        
        candidateItem.addEventListener('mouseenter', () => {
          candidateItem.style.borderColor = '#4299e1';
          candidateItem.style.backgroundColor = '#f7fafc';
        });
        
        candidateItem.addEventListener('mouseleave', () => {
          candidateItem.style.borderColor = '#e2e8f0';
          candidateItem.style.backgroundColor = 'white';
        });
        
        candidateItem.addEventListener('click', () => {
          window.selectedCandidate = ${JSON.stringify(candidate)};
          window.selectionComplete = true;
          document.getElementById('candidate-selection-overlay').remove();
        });
        
        document.getElementById('candidates-list').appendChild(candidateItem);
      `);
    }

    // Add cancel functionality
    await session.browser.webContents.executeJavaScript(`
      document.getElementById('cancel-selection').addEventListener('click', () => {
        window.selectedCandidate = null;
        window.selectionComplete = true;
        document.getElementById('candidate-selection-overlay').remove();
      });
    `);

    // Wait for selection
    while (true) {
      await this.delay(500);
      
      const selectionResult = await session.browser.webContents.executeJavaScript(`
        ({ 
          complete: window.selectionComplete || false, 
          selected: window.selectedCandidate 
        })
      `);
      
      if (selectionResult.complete) {
        return selectionResult.selected;
      }
    }
  }

  /**
   * Calculate string similarity using Levenshtein distance
   */
  private calculateStringSimilarity(str1: string, str2: string): number {
    const len1 = str1.length;
    const len2 = str2.length;
    
    if (len1 === 0) return len2 === 0 ? 1 : 0;
    if (len2 === 0) return 0;
    
    const matrix = Array(len2 + 1).fill(null).map(() => Array(len1 + 1).fill(null));
    
    for (let i = 0; i <= len1; i++) matrix[0][i] = i;
    for (let j = 0; j <= len2; j++) matrix[j][0] = j;
    
    for (let j = 1; j <= len2; j++) {
      for (let i = 1; i <= len1; i++) {
        const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
        matrix[j][i] = Math.min(
          matrix[j - 1][i] + 1,     // deletion
          matrix[j][i - 1] + 1,     // insertion
          matrix[j - 1][i - 1] + cost // substitution
        );
      }
    }
    
    const maxLen = Math.max(len1, len2);
    return 1 - (matrix[len2][len1] / maxLen);
  }

  /**
   * Manual profile selection with external callback
   */
  private async manualProfileSelection(
    sessionId: string, 
    candidates: ProfileCandidate[]
  ): Promise<ProfileCandidate | null> {
    if (this.manualSelectionCallback) {
      return await this.manualSelectionCallback(candidates);
    }
    
    return await this.showCandidateSelectionUI(sessionId, candidates);
  }

  /**
   * Capture screenshot for debug session
   */
  private async captureScreenshot(sessionId: string): Promise<string> {
    const session = this.activeSessions.get(sessionId);
    if (!session) return '';

    try {
      const screenshot = await session.browser.webContents.capturePage();
      const dataUrl = screenshot.toDataURL();
      session.screenshots.push(dataUrl);
      
      await this.logDebugMessage(sessionId, `Screenshot captured (#${session.screenshots.length})`);
      return dataUrl;
    } catch (error) {
      logger.error(`Error capturing screenshot for session ${sessionId}:`, error);
      return '';
    }
  }

  /**
   * Inspect element for debugging
   */
  private async inspectElement(sessionId: string, selector: string): Promise<any> {
    const session = this.activeSessions.get(sessionId);
    if (!session) return null;

    try {
      const elementInfo = await session.browser.webContents.executeJavaScript(`
        (() => {
          const element = document.querySelector('${selector}');
          if (!element) return null;
          
          return {
            tagName: element.tagName,
            textContent: element.textContent?.substring(0, 200),
            innerHTML: element.innerHTML?.substring(0, 500),
            attributes: Array.from(element.attributes).map(attr => ({
              name: attr.name,
              value: attr.value
            })),
            boundingRect: element.getBoundingClientRect(),
            visible: element.offsetParent !== null
          };
        })()
      `);

      await this.logDebugMessage(sessionId, `Inspected element: ${selector}`);
      return elementInfo;
    } catch (error) {
      logger.error(`Error inspecting element ${selector} in session ${sessionId}:`, error);
      return null;
    }
  }

  /**
   * Update debug status in browser
   */
  private async updateDebugStatus(sessionId: string, status: string): Promise<void> {
    const session = this.activeSessions.get(sessionId);
    if (!session) return;

    session.currentStep = status;
    
    try {
      await session.browser.webContents.executeJavaScript(`
        if (window.linkedInDebug) {
          window.linkedInDebug.updateStatus('${status}');
        }
      `);
    } catch (error) {
      // Ignore errors if debug toolbar not ready
    }
    
    logger.info(`Debug session ${sessionId}: ${status}`);
  }

  /**
   * Log debug message
   */
  private async logDebugMessage(sessionId: string, message: string): Promise<void> {
    const session = this.activeSessions.get(sessionId);
    if (!session) return;

    try {
      await session.browser.webContents.executeJavaScript(`
        if (window.linkedInDebug) {
          window.linkedInDebug.log('${message.replace(/'/g, "\\'")}');
        }
      `);
    } catch (error) {
      // Ignore errors if debug toolbar not ready
    }
    
    logger.debug(`Debug ${sessionId}: ${message}`);
  }

  /**
   * Setup network monitoring for debug session
   */
  private setupNetworkMonitoring(browser: BrowserWindow, session: DebugSession): void {
    browser.webContents.session.webRequest.onBeforeRequest((details) => {
      if (details.url.includes('linkedin.com')) {
        session.networkLogs.push(`${new Date().toISOString()}: ${details.method} ${details.url}`);
        
        // Keep only last 100 network logs to prevent memory issues
        if (session.networkLogs.length > 100) {
          session.networkLogs = session.networkLogs.slice(-50);
        }
      }
    });
  }

  /**
   * Pause debug session
   */
  private pauseSession(sessionId: string): void {
    const session = this.activeSessions.get(sessionId);
    if (session) {
      session.isPaused = true;
      this.updateDebugStatus(sessionId, 'Paused');
    }
  }

  /**
   * Resume debug session
   */
  private resumeSession(sessionId: string): void {
    const session = this.activeSessions.get(sessionId);
    if (session) {
      session.isPaused = false;
      this.updateDebugStatus(sessionId, 'Resumed');
    }
  }

  /**
   * Step through debug session
   */
  private stepSession(sessionId: string): void {
    const session = this.activeSessions.get(sessionId);
    if (session) {
      // Implementation for step-by-step debugging
      this.updateDebugStatus(sessionId, 'Stepping...');
    }
  }

  /**
   * End debug session and cleanup
   */
  async endDebugSession(sessionId: string): Promise<{
    screenshots: string[];
    networkLogs: string[];
    summary: any;
  }> {
    const session = this.activeSessions.get(sessionId);
    if (!session) throw new Error('Debug session not found');

    const summary = {
      sessionId,
      query: session.query,
      duration: Date.now() - parseInt(sessionId.split('_')[1]),
      screenshotCount: session.screenshots.length,
      networkRequestCount: session.networkLogs.length,
      candidatesFound: session.profileCandidates.length,
      manualSelectionUsed: session.manualSelectionActive
    };

    // Close browser if still open
    if (session.browser && !session.browser.isDestroyed()) {
      session.browser.close();
    }

    const result = {
      screenshots: session.screenshots,
      networkLogs: session.networkLogs,
      summary
    };

    this.activeSessions.delete(sessionId);
    logger.info(`Debug session ${sessionId} ended`);

    return result;
  }

  /**
   * Get active debug sessions
   */
  getActiveSessions(): string[] {
    return Array.from(this.activeSessions.keys());
  }

  /**
   * Get session info
   */
  getSessionInfo(sessionId: string): DebugSession | null {
    return this.activeSessions.get(sessionId) || null;
  }

  /**
   * Utility delay function
   */
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
