#!/usr/bin/env tsx

/**
 * Startup Performance Testing Script
 *
 * Measures and reports on application startup performance metrics
 * Run with: npm run test:startup-performance
 */

import { app, BrowserWindow } from 'electron';
import * as path from 'path';
import * as fs from 'fs';

interface PerformanceMetrics {
  appReady: number;
  windowCreated: number;
  servicesInitialized: number;
  firstContentfulPaint: number;
  dashboardDataLoaded: number;
  totalStartupTime: number;
}

class StartupPerformanceTester {
  private metrics: Partial<PerformanceMetrics> = {};
  private startTime: number;
  private mainWindow: BrowserWindow | null = null;

  constructor() {
    this.startTime = Date.now();
  }

  private mark(event: keyof PerformanceMetrics): void {
    const elapsed = Date.now() - this.startTime;
    this.metrics[event] = elapsed;
    console.log(`[PERF] ${event}: ${elapsed}ms`);
  }

  private async createWindow(): Promise<BrowserWindow> {
    const isDev = process.env.NODE_ENV === 'development';

    const window = new BrowserWindow({
      width: 1400,
      height: 800,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, '../src/main/preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    // Track when window is created
    this.mark('windowCreated');

    // Track when content starts loading
    window.webContents.on('did-start-loading', () => {
      console.log('[PERF] Window started loading');
    });

    // Track first contentful paint
    window.webContents.on('dom-ready', () => {
      this.mark('firstContentfulPaint');
    });

    // Inject performance monitoring script
    window.webContents.on('did-finish-load', async () => {
      await this.injectPerformanceMonitoring(window);
    });

    // Load the app
    if (isDev) {
      await window.loadURL('http://localhost:5123');
    } else {
      await window.loadFile(path.join(__dirname, '../dist/index.html'));
    }

    window.show();
    return window;
  }

  private async injectPerformanceMonitoring(window: BrowserWindow): Promise<void> {
    const script = `
      (function() {
        console.log('[RENDERER-PERF] Injecting performance monitoring');

        // Track when Dashboard data is loaded
        const checkDataLoaded = setInterval(() => {
          const hasContacts = document.querySelector('[data-testid="stat-contacts"]');
          const hasCompanies = document.querySelector('[data-testid="stat-companies"]');

          if (hasContacts && hasCompanies) {
            clearInterval(checkDataLoaded);
            const metrics = {
              dashboardDataLoaded: performance.now(),
              navigationTiming: performance.getEntriesByType('navigation')[0],
              resourceTimings: performance.getEntriesByType('resource').length,
            };

            // Send metrics back to main process
            window.electronAPI?.sendPerformanceMetrics?.(metrics) ||
            console.log('[RENDERER-PERF] Dashboard data loaded:', metrics);
          }
        }, 100);

        // Stop checking after 10 seconds
        setTimeout(() => clearInterval(checkDataLoaded), 10000);

        // Log performance marks
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            console.log('[RENDERER-PERF]', entry.name, entry.startTime, entry.duration);
          }
        });
        observer.observe({ entryTypes: ['mark', 'measure'] });
      })();
    `;

    await window.webContents.executeJavaScript(script);
  }

  private async simulateServiceInitialization(): Promise<void> {
    // Simulate service initialization delay
    console.log('[PERF] Initializing services...');

    // Simulate varying initialization times
    const delays = {
      database: 500,
      aiProvider: 1000,
      embeddings: 800,
      searchIndex: 300,
    };

    for (const [service, delay] of Object.entries(delays)) {
      console.log(`[PERF] Initializing ${service}...`);
      await new Promise(resolve => setTimeout(resolve, delay));
      console.log(`[PERF] ${service} initialized in ${delay}ms`);
    }

    this.mark('servicesInitialized');
  }

  private generateReport(): string {
    const report = {
      timestamp: new Date().toISOString(),
      metrics: this.metrics,
      analysis: {
        windowCreationTime: this.metrics.windowCreated || 0,
        servicesInitTime: (this.metrics.servicesInitialized || 0) - (this.metrics.windowCreated || 0),
        renderTime: (this.metrics.firstContentfulPaint || 0) - (this.metrics.windowCreated || 0),
        totalTime: this.metrics.firstContentfulPaint || 0,
      },
      recommendations: [],
    };

    // Add recommendations based on metrics
    if (report.analysis.windowCreationTime > 1000) {
      report.recommendations.push('Window creation is slow (>1s). Consider deferring heavy initialization.');
    }

    if (report.analysis.servicesInitTime > 2000) {
      report.recommendations.push('Services initialization is slow (>2s). Consider lazy loading or parallel initialization.');
    }

    if (report.analysis.renderTime > 1000) {
      report.recommendations.push('Initial render is slow (>1s). Consider code splitting or lazy loading.');
    }

    return JSON.stringify(report, null, 2);
  }

  public async run(): Promise<void> {
    app.whenReady().then(async () => {
      this.mark('appReady');

      // Create window immediately for fast startup
      this.mainWindow = await this.createWindow();

      // Initialize services in background
      await this.simulateServiceInitialization();

      // Wait for metrics collection
      setTimeout(() => {
        this.mark('totalStartupTime');

        // Generate and save report
        const report = this.generateReport();
        console.log('\n=== PERFORMANCE REPORT ===');
        console.log(report);

        // Save report to file
        const reportPath = path.join(__dirname, '../performance-report.json');
        fs.writeFileSync(reportPath, report);
        console.log(`\nReport saved to: ${reportPath}`);

        // Exit
        app.quit();
      }, 5000);
    });

    app.on('window-all-closed', () => {
      if (process.platform !== 'darwin') {
        app.quit();
      }
    });
  }
}

// Run the performance test
if (require.main === module) {
  const tester = new StartupPerformanceTester();
  tester.run().catch(console.error);
}

export { StartupPerformanceTester };