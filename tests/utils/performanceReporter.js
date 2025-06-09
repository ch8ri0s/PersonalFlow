/**
 * Jest Performance Reporter
 * Reports slow tests and provides performance insights
 */
class PerformanceReporter {
  constructor(globalConfig, options) {
    this.globalConfig = globalConfig;
    this.options = options;
    this.slowTests = [];
    this.suitePerformance = new Map();
  }

  onTestResult(test, testResult) {
    const { testFilePath, perfStats, testResults } = testResult;
    
    // Track suite performance
    this.suitePerformance.set(testFilePath, {
      duration: perfStats.end - perfStats.start,
      numTests: testResults.length,
      slowTests: testResults.filter(t => t.duration > 5000)
    });

    // Collect slow individual tests
    testResults.forEach(result => {
      if (result.duration > 5000) { // 5 second threshold
        this.slowTests.push({
          testPath: testFilePath,
          testName: result.fullName,
          duration: result.duration,
          status: result.status
        });
      }
    });
  }

  onRunComplete() {
    if (this.slowTests.length > 0) {
      console.log('\n🐌 Slow Tests Report (>5s):');
      console.log('━'.repeat(60));
      
      this.slowTests
        .sort((a, b) => b.duration - a.duration)
        .slice(0, 10) // Show top 10 slowest
        .forEach(test => {
          const duration = (test.duration / 1000).toFixed(2);
          const status = test.status === 'passed' ? '✅' : '❌';
          console.log(`${status} ${duration}s - ${test.testName}`);
          console.log(`   📁 ${test.testPath.replace(process.cwd(), '.')}`);
        });
      
      console.log('\n💡 Consider optimizing these tests for better performance');
    }

    // Report suite-level performance
    const slowSuites = Array.from(this.suitePerformance.entries())
      .filter(([_, stats]) => stats.duration > 10000) // 10 second threshold for suites
      .sort((a, b) => b[1].duration - a[1].duration);

    if (slowSuites.length > 0) {
      console.log('\n🏗️  Slow Test Suites (>10s):');
      console.log('━'.repeat(60));
      
      slowSuites.slice(0, 5).forEach(([suitePath, stats]) => {
        const duration = (stats.duration / 1000).toFixed(2);
        const avgPerTest = (stats.duration / stats.numTests / 1000).toFixed(2);
        console.log(`⏱️  ${duration}s total (${avgPerTest}s avg) - ${suitePath.replace(process.cwd(), '.')}`);
        console.log(`   📊 ${stats.numTests} tests, ${stats.slowTests.length} slow`);
      });
    }

    // Performance summary
    const totalSuites = this.suitePerformance.size;
    const totalSlowTests = this.slowTests.length;
    const totalSlowSuites = slowSuites.length;

    if (totalSlowTests > 0 || totalSlowSuites > 0) {
      console.log('\n📈 Performance Summary:');
      console.log(`   Total suites: ${totalSuites}`);
      console.log(`   Slow suites: ${totalSlowSuites} (${((totalSlowSuites/totalSuites)*100).toFixed(1)}%)`);
      console.log(`   Slow tests: ${totalSlowTests}`);
    }
  }
}

// Export using both CommonJS and ES module syntax for compatibility
if (typeof module !== 'undefined' && module.exports) {
  module.exports = PerformanceReporter;
} else if (typeof exports !== 'undefined') {
  exports.default = PerformanceReporter;
}

export default PerformanceReporter;
