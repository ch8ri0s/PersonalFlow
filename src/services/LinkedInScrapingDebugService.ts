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
  extractionDetails?: {
    searchResultIndex: number;
    nameMatchType: 'exact' | 'partial' | 'fuzzy';
    companyMatch: boolean;
    locationMatch: boolean;
    headlineKeywords: string[];
  };
}

export interface NavigationStep {
  url: string;
  title: string;
  timestamp: number;
  action: string;
  screenshot?: string;
  timing: {
    loadTime: number;
    domContentLoaded: number;
    networkIdle: number;
  };
}

export interface SearchFindings {
  searchUrl: string;
  totalResults: number;
  candidatesExtracted: number;
  searchFilters: string[];
  searchTiming: {
    searchTime: number;
    extractionTime: number;
    scoringTime: number;
  };
  allCandidates: ProfileCandidate[];
  rejectedCandidates: {
    candidate: ProfileCandidate;
    rejectionReason: string;
  }[];
}

export interface DebugSession {
  sessionId: string;
  query: string;
  browser: BrowserWindow;
  screenshots: string[];
  networkLogs: string[];
  navigationHistory: NavigationStep[];
  searchFindings: SearchFindings[];
  currentStep: string;
  isPaused: boolean;
  manualSelectionActive: boolean;
  profileCandidates: ProfileCandidate[];
  startTime: number;
  stepTimings: Record<string, number>;
}

export interface DebugControls {
  pause: () => void;
  resume: () => void;
  step: () => void;
  screenshot: () => Promise<string>;
  inspectElement: (selector: string) => Promise<any>;
  selectProfile: (candidates: ProfileCandidate[]) => Promise<ProfileCandidate | null>;
  getNavigationHistory: () => NavigationStep[];
  getAllFindings: () => SearchFindings[];
}

export interface ManualSelectionCallback {
  (candidates: ProfileCandidate[]): Promise<ProfileCandidate | null>;
}

/**
 * Advanced debugging service for LinkedIn scraping with comprehensive navigation tracking
 * and detailed search findings analysis
 */
export class LinkedInScrapingDebugService {
  private activeSessions = new Map<string, DebugSession>();
  private manualSelectionCallback?: ManualSelectionCallback;

  /**
   * Start a debug session with enhanced navigation and search tracking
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

    // Add enhanced debug toolbar with navigation tracking
    await this.setupEnhancedDebugToolbar(browser);

    const session: DebugSession = {
      sessionId,
      query,
      browser,
      screenshots: [],
      networkLogs: [],
      navigationHistory: [],
      searchFindings: [],
      currentStep: 'initialized',
      isPaused: false,
      manualSelectionActive: false,
      profileCandidates: [],
      startTime: Date.now(),
      stepTimings: {}
    };

    this.activeSessions.set(sessionId, session);
    this.manualSelectionCallback = options.manualSelectionCallback;

    // Setup comprehensive monitoring
    await this.setupComprehensiveMonitoring(browser, session);

    // Create enhanced debug controls
    const controls: DebugControls = {
      pause: () => this.pauseSession(sessionId),
      resume: () => this.resumeSession(sessionId),
      step: () => this.stepSession(sessionId),
      screenshot: () => this.captureScreenshot(sessionId),
      inspectElement: (selector) => this.inspectElement(sessionId, selector),
      selectProfile: (candidates) => this.manualProfileSelection(sessionId, candidates),
      getNavigationHistory: () => session.navigationHistory,
      getAllFindings: () => session.searchFindings
    };

    await this.logDebugMessage(sessionId, `Debug session started for query: "${query}"`);
    
    return { sessionId, controls };
  }

  /**
   * Setup enhanced debug toolbar with navigation and search tracking
   */
  private async setupEnhancedDebugToolbar(browser: BrowserWindow): Promise<void> {
    // Inject enhanced debug toolbar
    await browser.webContents.executeJavaScript(`
      // Create enhanced debug toolbar
      const debugToolbar = document.createElement('div');
      debugToolbar.id = 'linkedin-debug-toolbar';
      debugToolbar.style.cssText = \`
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        height: 80px;
        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
        color: white;
        z-index: 10000;
        display: flex;
        flex-direction: column;
        padding: 8px 20px;
        font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
        font-size: 12px;
        box-shadow: 0 2px 10px rgba(0,0,0,0.2);
        border-bottom: 3px solid #5a67d8;
      \`;
      
      debugToolbar.innerHTML = \`
        <div style="display: flex; align-items: center; gap: 15px; height: 40px;">
          <div style="font-weight: bold; font-size: 14px;">🔍 LinkedIn Enhanced Debug</div>
          <div id="debug-status" style="padding: 4px 8px; background: rgba(255,255,255,0.2); border-radius: 4px; font-size: 11px;">Ready</div>
          <div style="flex: 1;"></div>
          <button id="debug-pause" style="padding: 4px 8px; background: #f56565; border: none; border-radius: 4px; color: white; cursor: pointer; font-size: 11px;">⏸️ Pause</button>
          <button id="debug-step" style="padding: 4px 8px; background: #48bb78; border: none; border-radius: 4px; color: white; cursor: pointer; font-size: 11px;">⏭️ Step</button>
          <button id="debug-screenshot" style="padding: 4px 8px; background: #4299e1; border: none; border-radius: 4px; color: white; cursor: pointer; font-size: 11px;">📸 Screenshot</button>
          <div id="debug-timer" style="font-family: monospace; font-size: 11px;">00:00</div>
        </div>
        <div style="display: flex; align-items: center; gap: 10px; height: 32px; font-size: 10px;">
          <div>📍 <span id="debug-current-url">Starting...</span></div>
          <div>🔍 <span id="debug-search-findings">0 candidates found</span></div>
          <div>📊 <span id="debug-navigation-count">0 steps</span></div>
          <div>⚡ <span id="debug-load-time">-</span></div>
        </div>
      \`;
      
      // Adjust page content to avoid toolbar overlap
      document.body.style.paddingTop = '80px';
      
      // Insert toolbar
      document.body.insertBefore(debugToolbar, document.body.firstChild);
      
      // Initialize debug object for communication
      window.linkedInDebug = {
        updateStatus: (status) => {
          const statusEl = document.getElementById('debug-status');
          if (statusEl) statusEl.textContent = status;
        },
        updateUrl: (url) => {
          const urlEl = document.getElementById('debug-current-url');
          if (urlEl) {
            const shortUrl = url.length > 60 ? url.substring(0, 60) + '...' : url;
            urlEl.textContent = shortUrl;
          }
        },
        updateFindings: (count) => {
          const findingsEl = document.getElementById('debug-search-findings');
          if (findingsEl) findingsEl.textContent = \`\${count} candidates found\`;
        },
        updateNavigation: (count) => {
          const navEl = document.getElementById('debug-navigation-count');
          if (navEl) navEl.textContent = \`\${count} navigation steps\`;
        },
        updateLoadTime: (time) => {
          const timeEl = document.getElementById('debug-load-time');
          if (timeEl) timeEl.textContent = \`\${time}ms load\`;
        },
        log: (message) => {
          console.log('[LinkedInDebug]', message);
        }
      };
      
      // Start timer
      const startTime = Date.now();
      setInterval(() => {
        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        const minutes = Math.floor(elapsed / 60);
        const seconds = elapsed % 60;
        const timerEl = document.getElementById('debug-timer');
        if (timerEl) {
          timerEl.textContent = \`\${minutes.toString().padStart(2, '0')}:\${seconds.toString().padStart(2, '0')}\`;
        }
      }, 1000);
    `);
  }

  /**
   * Setup comprehensive monitoring for navigation and search tracking
   */
  private async setupComprehensiveMonitoring(browser: BrowserWindow, session: DebugSession): Promise<void> {
    // Track navigation with detailed timing
    browser.webContents.on('did-start-navigation', (event, url, isInPlace, isMainFrame) => {
      if (!isMainFrame) return;
      
      const navigationStep: NavigationStep = {
        url,
        title: 'Loading...',
        timestamp: Date.now(),
        action: 'navigation-start',
        timing: {
          loadTime: 0,
          domContentLoaded: 0,
          networkIdle: 0
        }
      };
      
      session.navigationHistory.push(navigationStep);
      this.updateDebugToolbar(session.sessionId, { url, navigationCount: session.navigationHistory.length });
    });

    browser.webContents.on('did-finish-load', async () => {
      const currentNav = session.navigationHistory[session.navigationHistory.length - 1];
      if (currentNav) {
        const loadTime = Date.now() - currentNav.timestamp;
        currentNav.timing.loadTime = loadTime;
        currentNav.title = await browser.webContents.getTitle();
        
        this.updateDebugToolbar(session.sessionId, { loadTime });
        
        // Auto-capture screenshot for important pages
        if (currentNav.url.includes('search/results/people') || currentNav.url.includes('/in/')) {
          setTimeout(() => this.captureScreenshot(session.sessionId), 1000);
        }
      }
    });

    browser.webContents.on('dom-ready', () => {
      const currentNav = session.navigationHistory[session.navigationHistory.length - 1];
      if (currentNav) {
        currentNav.timing.domContentLoaded = Date.now() - currentNav.timestamp;
      }
    });

    // Monitor network requests with search-specific tracking
    browser.webContents.session.webRequest.onBeforeRequest((details) => {
      session.networkLogs.push(details.url);
      
      // Keep only recent logs to avoid memory issues
      if (session.networkLogs.length > 100) {
        session.networkLogs = session.networkLogs.slice(-50);
      }
    });

    // Monitor console for search-related information
    browser.webContents.on('console-message', (event, level, message) => {
      if (message.includes('[LinkedInDebug]')) {
        const debugMessage = message.replace('[LinkedInDebug]', '').trim();
        this.logDebugMessage(session.sessionId, debugMessage);
      }
    });
  }

  /**
   * Enhanced search with comprehensive candidate extraction and analysis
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
      maxCandidates = 10,
      autoSelect = false
    } = options;

    const searchStartTime = Date.now();
    session.stepTimings['search-start'] = searchStartTime;

    await this.updateDebugStatus(sessionId, `🔍 Searching LinkedIn People for: "${query}"`);
    
    // Navigate to search with detailed logging
    const searchUrl = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(query)}`;
    await this.logDebugMessage(sessionId, `Navigating to search URL: ${searchUrl}`);
    
    await session.browser.loadURL(searchUrl);
    await this.delay(3000);

    await this.captureScreenshot(sessionId);

    // Extract ALL profile candidates with detailed analysis
    const extractionStartTime = Date.now();
    const allCandidates = await this.extractAllProfileCandidates(sessionId, query);
    const extractionTime = Date.now() - extractionStartTime;

    if (allCandidates.length === 0) {
      await this.updateDebugStatus(sessionId, '❌ No profiles found in search results');
      
      const searchFindings: SearchFindings = {
        searchUrl,
        totalResults: 0,
        candidatesExtracted: 0,
        searchFilters: this.extractSearchFilters(searchUrl),
        searchTiming: {
          searchTime: Date.now() - searchStartTime,
          extractionTime,
          scoringTime: 0
        },
        allCandidates: [],
        rejectedCandidates: []
      };
      
      session.searchFindings.push(searchFindings);
      this.updateDebugToolbar(sessionId, { findings: 0 });
      
      return null;
    }

    // Score all candidates with detailed reasoning
    const scoringStartTime = Date.now();
    const { scoredCandidates, rejectedCandidates } = await this.scoreAllProfileCandidates(allCandidates, query);
    const scoringTime = Date.now() - scoringStartTime;
    
    // Sort by confidence score
    scoredCandidates.sort((a, b) => b.confidenceScore - a.confidenceScore);
    
    // Store comprehensive search findings
    const searchFindings: SearchFindings = {
      searchUrl,
      totalResults: await this.getTotalSearchResults(sessionId),
      candidatesExtracted: allCandidates.length,
      searchFilters: this.extractSearchFilters(searchUrl),
      searchTiming: {
        searchTime: Date.now() - searchStartTime,
        extractionTime,
        scoringTime
      },
      allCandidates: scoredCandidates,
      rejectedCandidates
    };
    
    session.searchFindings.push(searchFindings);
    session.profileCandidates = scoredCandidates.slice(0, maxCandidates);
    
    this.updateDebugToolbar(sessionId, { findings: scoredCandidates.length });
    
    // Log detailed findings
    await this.logDetailedSearchFindings(sessionId, searchFindings);
    
    const topCandidate = scoredCandidates[0];
    
    await this.updateDebugStatus(sessionId, 
      `✅ Found ${scoredCandidates.length} candidates. Top: ${topCandidate.name} (${(topCandidate.confidenceScore * 100).toFixed(1)}%)`
    );

    // Auto-select if confidence is high enough
    if (autoSelect && topCandidate.confidenceScore >= confidenceThreshold) {
      await this.logDebugMessage(sessionId, 
        `🎯 Auto-selecting ${topCandidate.name} (confidence: ${(topCandidate.confidenceScore * 100).toFixed(1)}%)`
      );
      return topCandidate;
    }

    // Manual selection required
    await this.logDebugMessage(sessionId, 
      `🤔 Manual selection required. Top confidence: ${(topCandidate.confidenceScore * 100).toFixed(1)}% (threshold: ${(confidenceThreshold * 100).toFixed(1)}%)`
    );

    if (this.manualSelectionCallback) {
      session.manualSelectionActive = true;
      await this.updateDebugStatus(sessionId, '👤 Waiting for manual profile selection...');
      
      try {
        const selectedProfile = await this.manualSelectionCallback(session.profileCandidates);
        session.manualSelectionActive = false;
        
        if (selectedProfile) {
          await this.logDebugMessage(sessionId, `✅ User selected: ${selectedProfile.name}`);
          return selectedProfile;
        } else {
          await this.logDebugMessage(sessionId, '❌ User cancelled selection');
          return null;
        }
      } catch (error) {
        session.manualSelectionActive = false;
        await this.logDebugMessage(sessionId, `⚠️ Manual selection failed: ${error instanceof Error ? error.message : String(error)}`);
        return null;
      }
    }

    // Fallback to top candidate
    return topCandidate;
  }

  /**
   * Extract ALL profile candidates with comprehensive details
   */
  private async extractAllProfileCandidates(sessionId: string, query: string): Promise<ProfileCandidate[]> {
    const session = this.activeSessions.get(sessionId);
    if (!session) return [];

    await this.logDebugMessage(sessionId, '🔍 Extracting ALL profile candidates from search results...');

    // First, scroll through the entire search results to load all profiles
    await session.browser.webContents.executeJavaScript(`
      // Scroll through all search results to ensure they're loaded
      const scrollAndLoad = async () => {
        const initialHeight = document.body.scrollHeight;
        let currentScroll = 0;
        let loadedMore = true;
        let attemptCount = 0;
        
        while (loadedMore && attemptCount < 10) {
          // Scroll down in chunks
          for (let i = 0; i < 5; i++) {
            currentScroll += 500;
            window.scrollTo(0, currentScroll);
            await new Promise(resolve => setTimeout(resolve, 300));
          }
          
          // Wait for new content to load
          await new Promise(resolve => setTimeout(resolve, 2000));
          
          // Check if new content was loaded
          const newHeight = document.body.scrollHeight;
          loadedMore = newHeight > initialHeight + 200;
          attemptCount++;
          
          window.linkedInDebug?.log(\`Scroll attempt \${attemptCount}: \${newHeight > initialHeight ? 'new content loaded' : 'no new content'}\`);
        }
        
        // Scroll back to top
        window.scrollTo({ top: 0, behavior: 'smooth' });
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        window.linkedInDebug?.log('Finished loading all search results');
      };
      
      await scrollAndLoad();
    `);

    // Now extract all candidates with detailed information
    const candidates = await session.browser.webContents.executeJavaScript(`
      (() => {
        const results = [];
        
        // Multiple selectors for different LinkedIn layouts
        const searchResultSelectors = [
          '.search-results-container .entity-result',
          '.search-results-container .search-result',
          '.reusable-search__entity-result-list .entity-result',
          '.search-entity-result-universal-template__primary-content',
          '.reusable-search__result-container'
        ];
        
        let searchResults = [];
        for (const selector of searchResultSelectors) {
          searchResults = document.querySelectorAll(selector);
          if (searchResults.length > 0) {
            window.linkedInDebug?.log(\`Using selector: \${selector}, found \${searchResults.length} results\`);
            break;
          }
        }
        
        window.linkedInDebug?.log(\`Found \${searchResults.length} search result elements\`);
        
        searchResults.forEach((result, index) => {
          try {
            // Extract profile URL with multiple selector attempts
            const linkSelectors = [
              'a[href*="/in/"]',
              '.entity-result__title-text a',
              '.search-result__result-link',
              'a[data-control-name*="search_srp_result"]',
              '.result-card__title a'
            ];
            
            let profileUrl = '';
            let linkElement = null;
            
            for (const selector of linkSelectors) {
              linkElement = result.querySelector(selector);
              if (linkElement && linkElement.href && linkElement.href.includes('/in/')) {
                profileUrl = linkElement.href;
                break;
              }
            }
            
            if (!profileUrl) {
              window.linkedInDebug?.log(\`Skipping result \${index + 1}: No profile URL found\`);
              return;
            }
            
            // Extract name with multiple selector attempts
            const nameSelectors = [
              '.entity-result__title-text a span[aria-hidden="true"]',
              '.entity-result__title-text .entity-result__title-line a',
              '.search-result__result-link span',
              '.result-card__title',
              'h3 span[aria-hidden="true"]',
              '.entity-result__title-line span'
            ];
            
            let name = '';
            for (const selector of nameSelectors) {
              const nameEl = result.querySelector(selector);
              if (nameEl && nameEl.textContent && nameEl.textContent.trim()) {
                name = nameEl.textContent.trim();
                break;
              }
            }
            
            if (!name) {
              window.linkedInDebug?.log(\`Skipping result \${index + 1}: No name found\`);
              return;
            }
            
            // Extract headline/subtitle
            const headlineSelectors = [
              '.entity-result__primary-subtitle',
              '.entity-result__subtitle',
              '.search-result__snippets',
              '.result-card__subtitle'
            ];
            
            let headline = '';
            for (const selector of headlineSelectors) {
              const headlineEl = result.querySelector(selector);
              if (headlineEl && headlineEl.textContent && headlineEl.textContent.trim()) {
                headline = headlineEl.textContent.trim();
                break;
              }
            }
            
            // Extract company (often part of headline or separate element)
            let company = '';
            const companySelectors = [
              '.entity-result__secondary-subtitle',
              '.entity-result__summary',
              '.search-result__snippets .t-black--light'
            ];
            
            for (const selector of companySelectors) {
              const companyEl = result.querySelector(selector);
              if (companyEl && companyEl.textContent && companyEl.textContent.trim() && 
                  !companyEl.textContent.toLowerCase().includes('connection')) {
                company = companyEl.textContent.trim();
                break;
              }
            }
            
            // Also try to extract company from headline
            if (!company && headline) {
              if (headline.includes(' at ')) {
                const parts = headline.split(' at ');
                if (parts.length > 1) company = parts[parts.length - 1].trim();
              } else if (headline.includes(' | ')) {
                const parts = headline.split(' | ');
                if (parts.length > 1) company = parts[parts.length - 1].trim();
              }
            }
            
            // Extract location
            let location = '';
            const locationSelectors = [
              '.entity-result__secondary-subtitle:not(:first-child)',
              '.search-result__snippets .t-black--light:last-child'
            ];
            
            for (const selector of locationSelectors) {
              const locationEl = result.querySelector(selector);
              if (locationEl && locationEl.textContent && locationEl.textContent.trim() && 
                  !locationEl.textContent.toLowerCase().includes('connection') &&
                  !locationEl.textContent.toLowerCase().includes('mutual')) {
                location = locationEl.textContent.trim();
                break;
              }
            }
            
            // Extract profile image
            const imgSelectors = [
              '.entity-result__image img',
              '.search-result__image img',
              '.result-card__image img'
            ];
            
            let profileImageUrl = '';
            for (const selector of imgSelectors) {
              const imgEl = result.querySelector(selector);
              if (imgEl && imgEl.src) {
                profileImageUrl = imgEl.src;
                break;
              }
            }
            
            // Analyze name match quality
            const queryLower = '${query.toLowerCase()}';
            const nameLower = name.toLowerCase();
            const queryWords = queryLower.split(' ').filter(w => w.length > 1);
            const nameWords = nameLower.split(' ');
            
            let nameMatchType = 'fuzzy';
            if (queryWords.every(word => nameWords.some(nw => nw.includes(word)))) {
              nameMatchType = 'exact';
            } else if (queryWords.some(word => nameWords.some(nw => nw.includes(word)))) {
              nameMatchType = 'partial';
            }
            
            // Check for company match
            const companyMatch = company && queryLower.includes(company.toLowerCase());
            
            // Extract headline keywords
            const headlineKeywords = headline ? 
              headline.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2) : [];
            
            const candidate = {
              profileUrl,
              name,
              headline: headline || '',
              company: company || '',
              location: location || '',
              profileImageUrl: profileImageUrl || '',
              confidenceScore: 0, // Will be calculated later
              matchReason: \`Search result #\${index + 1}\`,
              extractionDetails: {
                searchResultIndex: index + 1,
                nameMatchType,
                companyMatch: !!companyMatch,
                locationMatch: location && queryLower.includes(location.toLowerCase()),
                headlineKeywords
              }
            };
            
            results.push(candidate);
            
            window.linkedInDebug?.log(
              \`Extracted candidate \${index + 1}: \${name} (\${nameMatchType} name match, company: \${company || 'none'})\`
            );
            
          } catch (error) {
            window.linkedInDebug?.log(\`Error extracting candidate \${index + 1}: \${error.message}\`);
          }
        });
        
        window.linkedInDebug?.log(\`Successfully extracted \${results.length} candidates\`);
        return results;
      })()
    `);

    await this.logDebugMessage(sessionId, `📊 Extracted ${candidates.length} profile candidates`);
    
    return candidates;
  }

  /**
   * Score all candidates with detailed analysis and rejection tracking
   */
  private async scoreAllProfileCandidates(
    candidates: ProfileCandidate[],
    query: string
  ): Promise<{ scoredCandidates: ProfileCandidate[]; rejectedCandidates: { candidate: ProfileCandidate; rejectionReason: string }[] }> {
    const scoredCandidates: ProfileCandidate[] = [];
    const rejectedCandidates: { candidate: ProfileCandidate; rejectionReason: string }[] = [];
    
    const queryLower = query.toLowerCase();
    const queryWords = queryLower.split(' ').filter(w => w.length > 1);
    
    // Extract potential first name and last name from query
    const potentialFirstName = queryWords[0] || '';
    const potentialLastName = queryWords[queryWords.length - 1] || '';
    
    for (const candidate of candidates) {
      const nameLower = candidate.name.toLowerCase();
      const nameWords = nameLower.split(' ');
      
      let score = 0;
      const reasons: string[] = [];
      let rejectionReason = '';
      
      // Name matching (most important - up to 60 points)
      if (candidate.extractionDetails?.nameMatchType === 'exact') {
        score += 60;
        reasons.push('Exact name match');
      } else if (candidate.extractionDetails?.nameMatchType === 'partial') {
        score += 35;
        reasons.push('Partial name match');
      } else {
        // Check individual name components
        const firstNameMatch = nameWords[0] && potentialFirstName && 
          nameWords[0].includes(potentialFirstName.substring(0, 3));
        const lastNameMatch = nameWords[nameWords.length - 1] && potentialLastName && 
          nameWords[nameWords.length - 1].includes(potentialLastName.substring(0, 3));
        
        if (firstNameMatch && lastNameMatch) {
          score += 45;
          reasons.push('First and last name components match');
        } else if (firstNameMatch || lastNameMatch) {
          score += 25;
          reasons.push(firstNameMatch ? 'First name component match' : 'Last name component match');
        } else {
          score += 10;
          reasons.push('Fuzzy name similarity');
        }
      }
      
      // Company context (up to 25 points)
      if (candidate.extractionDetails?.companyMatch) {
        score += 25;
        reasons.push('Company name match');
      } else if (candidate.company) {
        // Check if company contains any query words
        const companyLower = candidate.company.toLowerCase();
        const companyMatches = queryWords.filter(word => 
          word.length > 2 && companyLower.includes(word)
        );
        if (companyMatches.length > 0) {
          score += 15;
          reasons.push(`Company context match (${companyMatches.join(', ')})`);
        }
      }
      
      // Location context (up to 10 points)
      if (candidate.extractionDetails?.locationMatch) {
        score += 10;
        reasons.push('Location match');
      }
      
      // Headline relevance (up to 5 points)
      if (candidate.extractionDetails?.headlineKeywords) {
        const relevantKeywords = candidate.extractionDetails.headlineKeywords.filter(keyword =>
          queryWords.some(qw => qw.includes(keyword) || keyword.includes(qw))
        );
        if (relevantKeywords.length > 0) {
          score += Math.min(5, relevantKeywords.length * 2);
          reasons.push(`Headline relevance (${relevantKeywords.slice(0, 2).join(', ')})`);
        }
      }
      
      // Convert to 0-1 scale
      const confidenceScore = Math.min(score / 100, 1.0);
      
      // Rejection criteria
      if (confidenceScore < 0.2) {
        rejectionReason = `Very low confidence score: ${(confidenceScore * 100).toFixed(1)}%`;
      } else if (!candidate.name || candidate.name.length < 3) {
        rejectionReason = 'Invalid or too short name';
      } else if (candidate.name.toLowerCase().includes('linkedin member')) {
        rejectionReason = 'Generic LinkedIn member profile';
      }
      
      // Update candidate with scoring details
      candidate.confidenceScore = confidenceScore;
      candidate.matchReason = reasons.join('; ') || 'Basic profile match';
      
      if (rejectionReason) {
        rejectedCandidates.push({ candidate, rejectionReason });
      } else {
        scoredCandidates.push(candidate);
      }
    }
    
    return { scoredCandidates, rejectedCandidates };
  }

  /**
   * Log detailed search findings for comprehensive debugging
   */
  private async logDetailedSearchFindings(sessionId: string, findings: SearchFindings): Promise<void> {
    await this.logDebugMessage(sessionId, '📊 DETAILED SEARCH FINDINGS:');
    await this.logDebugMessage(sessionId, `  🔗 Search URL: ${findings.searchUrl}`);
    await this.logDebugMessage(sessionId, `  📈 Total Results: ${findings.totalResults}`);
    await this.logDebugMessage(sessionId, `  ✅ Candidates Extracted: ${findings.candidatesExtracted}`);
    await this.logDebugMessage(sessionId, `  ⏱️ Timing: Search=${findings.searchTiming.searchTime}ms, Extract=${findings.searchTiming.extractionTime}ms, Score=${findings.searchTiming.scoringTime}ms`);
    
    if (findings.rejectedCandidates.length > 0) {
      await this.logDebugMessage(sessionId, `  ❌ Rejected Candidates (${findings.rejectedCandidates.length}):`);
      for (const { candidate, rejectionReason } of findings.rejectedCandidates.slice(0, 5)) {
        await this.logDebugMessage(sessionId, `    • ${candidate.name} - ${rejectionReason}`);
      }
    }
    
    await this.logDebugMessage(sessionId, `  🎯 Top Candidates:`);
    for (const candidate of findings.allCandidates.slice(0, 5)) {
      const confidencePercent = (candidate.confidenceScore * 100).toFixed(1);
      await this.logDebugMessage(sessionId, 
        `    ${confidencePercent}% - ${candidate.name} (${candidate.company || 'No company'}) - ${candidate.matchReason}`
      );
    }
  }

  /**
   * Get total search results count from page
   */
  private async getTotalSearchResults(sessionId: string): Promise<number> {
    const session = this.activeSessions.get(sessionId);
    if (!session) return 0;

    try {
      const totalResults = await session.browser.webContents.executeJavaScript(`
        (() => {
          // Try multiple selectors for result count
          const countSelectors = [
            '.search-results-container h2',
            '.results-context-header__context',
            '.search-results__total'
          ];
          
          for (const selector of countSelectors) {
            const countEl = document.querySelector(selector);
            if (countEl && countEl.textContent) {
              const text = countEl.textContent;
              const match = text.match(/([0-9,]+)\\s+result/);
              if (match) {
                return parseInt(match[1].replace(',', ''));
              }
            }
          }
          
          // Fallback: count visible results
          const visibleResults = document.querySelectorAll('.entity-result, .search-result').length;
          return visibleResults;
        })()
      `);
      
      return totalResults || 0;
    } catch (error) {
      return 0;
    }
  }

  /**
   * Extract search filters applied
   */
  private extractSearchFilters(searchUrl: string): string[] {
    const filters: string[] = [];
    const url = new URL(searchUrl);
    
    if (url.searchParams.get('keywords')) {
      filters.push(`Keywords: ${url.searchParams.get('keywords')}`);
    }
    if (url.searchParams.get('geoUrn')) {
      filters.push('Location filter applied');
    }
    if (url.searchParams.get('network')) {
      filters.push(`Network: ${url.searchParams.get('network')}`);
    }
    
    return filters;
  }

  /**
   * Update debug toolbar with real-time information
   */
  private async updateDebugToolbar(sessionId: string, updates: {
    url?: string;
    findings?: number;
    navigationCount?: number;
    loadTime?: number;
  }): Promise<void> {
    const session = this.activeSessions.get(sessionId);
    if (!session) return;

    try {
      await session.browser.webContents.executeJavaScript(`
        if (window.linkedInDebug) {
          ${updates.url ? `window.linkedInDebug.updateUrl('${updates.url}');` : ''}
          ${updates.findings !== undefined ? `window.linkedInDebug.updateFindings(${updates.findings});` : ''}
          ${updates.navigationCount !== undefined ? `window.linkedInDebug.updateNavigation(${updates.navigationCount});` : ''}
          ${updates.loadTime !== undefined ? `window.linkedInDebug.updateLoadTime(${updates.loadTime});` : ''}
        }
      `);
    } catch (error) {
      // Ignore errors if debug toolbar not ready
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
    logger.info(`[Debug ${sessionId}] ${message}`);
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
      
      // Keep only last 10 screenshots to avoid memory issues
      if (session.screenshots.length > 10) {
        session.screenshots = session.screenshots.slice(-10);
      }
      
      return dataUrl;
    } catch (error) {
      await this.logDebugMessage(sessionId, `Failed to capture screenshot: ${error instanceof Error ? error.message : String(error)}`);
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
      return await session.browser.webContents.executeJavaScript(`
        document.querySelector('${selector}')?.outerHTML || null
      `);
    } catch (error) {
      return null;
    }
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
    return candidates[0] || null;
  }

  /**
   * Pause debug session
   */
  private async pauseSession(sessionId: string): Promise<void> {
    const session = this.activeSessions.get(sessionId);
    if (session) {
      session.isPaused = true;
      await this.updateDebugStatus(sessionId, '⏸️ Session paused');
    }
  }

  /**
   * Resume debug session
   */
  private async resumeSession(sessionId: string): Promise<void> {
    const session = this.activeSessions.get(sessionId);
    if (session) {
      session.isPaused = false;
      await this.updateDebugStatus(sessionId, '▶️ Session resumed');
    }
  }

  /**
   * Step through debug session
   */
  private async stepSession(sessionId: string): Promise<void> {
    await this.updateDebugStatus(sessionId, '👣 Single step executed');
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
  private async delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
