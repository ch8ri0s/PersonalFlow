# Performance Testing CI Integration

Guide for integrating performance regression tests into CI/CD pipelines.

## GitHub Actions Integration

### Basic Workflow

Create `.github/workflows/performance.yml`:

```yaml
name: Performance Tests

on:
  pull_request:
    branches: [main, dev]
  push:
    branches: [main, dev]
  schedule:
    # Run nightly performance tests
    - cron: '0 2 * * *'

jobs:
  performance:
    runs-on: ubuntu-latest
    timeout-minutes: 30

    steps:
      - name: Checkout code
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: 'npm'

      - name: Install dependencies
        run: npm ci

      - name: Rebuild native modules
        run: npm run rebuild:node

      - name: Run performance tests
        run: npm run test:perf
        env:
          NODE_ENV: test

      - name: Upload performance report
        uses: actions/upload-artifact@v4
        if: always()
        with:
          name: performance-report-${{ github.sha }}
          path: tests/performance/reports/
          retention-days: 30

      - name: Check for regressions
        run: |
          # Parse JSON report for regressions
          REGRESSIONS=$(node -e "
            const fs = require('fs');
            const files = fs.readdirSync('tests/performance/reports/');
            const latest = files.filter(f => f.endsWith('.json')).sort().pop();
            if (latest) {
              const report = JSON.parse(fs.readFileSync(\`tests/performance/reports/\${latest}\`, 'utf-8'));
              console.log(report.summary.regressions);
            } else {
              console.log(0);
            }
          ")
          echo "Regressions detected: $REGRESSIONS"
          if [ "$REGRESSIONS" -gt "0" ]; then
            echo "::warning::Performance regressions detected!"
            exit 1
          fi

      - name: Comment PR with results
        if: github.event_name == 'pull_request'
        uses: actions/github-script@v7
        with:
          script: |
            const fs = require('fs');
            const files = fs.readdirSync('tests/performance/reports/');
            const latest = files.filter(f => f.endsWith('.json')).sort().pop();

            if (latest) {
              const report = JSON.parse(fs.readFileSync(`tests/performance/reports/${latest}`, 'utf-8'));

              const body = `
              ## Performance Test Results

              - **Total Tests**: ${report.summary.total}
              - **Passed**: ✅ ${report.summary.passed}
              - **Failed**: ❌ ${report.summary.failed}
              - **Regressions**: ⚠️ ${report.summary.regressions}
              - **Total Duration**: ${(report.summary.totalDuration / 1000).toFixed(2)}s

              ${report.summary.regressions > 0 ? '⚠️ **Warning**: Performance regressions detected!' : '✅ All performance tests passed!'}

              [View detailed report](https://github.com/${{ github.repository }}/actions/runs/${{ github.run_id }})
              `;

              github.rest.issues.createComment({
                issue_number: context.issue.number,
                owner: context.repo.owner,
                repo: context.repo.repo,
                body: body
              });
            }
```

### Advanced Workflow with Baseline Comparison

```yaml
name: Performance Regression Detection

on:
  pull_request:
    branches: [main, dev]

jobs:
  performance-comparison:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout PR branch
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Install dependencies
        run: npm ci

      - name: Rebuild native modules
        run: npm run rebuild:node

      - name: Run PR performance tests
        run: npm run test:perf
        env:
          NODE_ENV: test

      - name: Save PR results
        run: |
          mkdir -p pr-results
          cp tests/performance/reports/*.json pr-results/

      - name: Checkout base branch
        uses: actions/checkout@v4
        with:
          ref: ${{ github.base_ref }}

      - name: Install base dependencies
        run: npm ci

      - name: Rebuild native modules (base)
        run: npm run rebuild:node

      - name: Run base performance tests
        run: npm run test:perf
        env:
          NODE_ENV: test

      - name: Compare results
        run: |
          node scripts/compare-performance-reports.js pr-results/ tests/performance/reports/

      - name: Upload comparison report
        uses: actions/upload-artifact@v4
        with:
          name: performance-comparison
          path: performance-comparison.html
```

## Performance Gates

### Strict Mode (Fail on Regression)

```yaml
- name: Performance gate (strict)
  run: |
    npm run test:perf
    FAILED=$(node -e "
      const fs = require('fs');
      const files = fs.readdirSync('tests/performance/reports/');
      const latest = files.filter(f => f.endsWith('.json')).sort().pop();
      const report = JSON.parse(fs.readFileSync(\`tests/performance/reports/\${latest}\`, 'utf-8'));
      console.log(report.summary.failed + report.summary.regressions);
    ")
    if [ "$FAILED" -gt "0" ]; then
      echo "Performance gate failed!"
      exit 1
    fi
```

### Warning Mode (Pass with Warning)

```yaml
- name: Performance gate (warning)
  run: |
    npm run test:perf || true
    REGRESSIONS=$(node -e "
      const fs = require('fs');
      const files = fs.readdirSync('tests/performance/reports/');
      const latest = files.filter(f => f.endsWith('.json')).sort().pop();
      const report = JSON.parse(fs.readFileSync(\`tests/performance/reports/\${latest}\`, 'utf-8'));
      console.log(report.summary.regressions);
    ")
    if [ "$REGRESSIONS" -gt "0" ]; then
      echo "::warning::Performance regressions detected but not blocking"
    fi
```

## Baseline Management in CI

### Automatic Baseline Update (on main)

```yaml
name: Update Performance Baselines

on:
  push:
    branches: [main]

jobs:
  update-baselines:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout code
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '22'

      - name: Install dependencies
        run: npm ci

      - name: Run performance tests
        run: npm run test:perf:baseline

      - name: Commit updated baselines
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "github-actions[bot]@users.noreply.github.com"
          git add tests/performance/baselines/
          git diff --staged --quiet || git commit -m "chore: update performance baselines [skip ci]"
          git push
```

### Manual Baseline Review

```yaml
- name: Create baseline update PR
  if: github.event_name == 'schedule'
  run: |
    git checkout -b perf/baseline-update-${{ github.run_number }}
    npm run test:perf:baseline
    git add tests/performance/baselines/
    git commit -m "chore: update performance baselines (scheduled)"
    git push origin perf/baseline-update-${{ github.run_number }}
    gh pr create --title "Update performance baselines" --body "Automated baseline update"
```

## Performance Monitoring Dashboard

### Store Results in Artifacts

```yaml
- name: Upload historical results
  uses: actions/upload-artifact@v4
  with:
    name: perf-history-${{ github.run_number }}
    path: tests/performance/reports/*.json
```

### Integration with Monitoring Tools

#### DataDog

```yaml
- name: Send metrics to DataDog
  env:
    DD_API_KEY: ${{ secrets.DD_API_KEY }}
  run: |
    node scripts/send-metrics-to-datadog.js tests/performance/reports/
```

#### Grafana

```yaml
- name: Send metrics to Prometheus
  run: |
    node scripts/export-prometheus-metrics.js tests/performance/reports/
```

## Environment-Specific Testing

### Development Environment

```yaml
test:perf:dev:
  runs-on: ubuntu-latest
  environment: development
  steps:
    - run: npm run test:perf
    env:
      TEST_ENV: development
```

### Staging Environment

```yaml
test:perf:staging:
  runs-on: ubuntu-latest
  environment: staging
  steps:
    - run: npm run test:perf
    env:
      TEST_ENV: staging
      DATABASE_URL: ${{ secrets.STAGING_DB_URL }}
```

### Production-like Environment

```yaml
test:perf:prod-like:
  runs-on: ubuntu-latest
  steps:
    - run: |
        # Use production-like configuration
        export NODE_ENV=production
        npm run test:perf
```

## Performance Budgets

Create `performance-budget.json`:

```json
{
  "budgets": {
    "entity-create": { "max": 10, "warn": 8 },
    "entity-batch-100": { "max": 500, "warn": 400 },
    "search-fulltext": { "max": 100, "warn": 80 },
    "cache-hit-rate": { "min": 0.8, "warn": 0.85 }
  }
}
```

Enforce in CI:

```yaml
- name: Check performance budgets
  run: |
    node -e "
      const fs = require('fs');
      const budget = JSON.parse(fs.readFileSync('performance-budget.json', 'utf-8'));
      const files = fs.readdirSync('tests/performance/reports/');
      const latest = files.filter(f => f.endsWith('.json')).sort().pop();
      const report = JSON.parse(fs.readFileSync(\`tests/performance/reports/\${latest}\`, 'utf-8'));

      let violations = 0;
      for (const result of report.results) {
        const benchmarkKey = result.name.toLowerCase().replace(/ /g, '-');
        const budgetItem = budget.budgets[benchmarkKey];

        if (budgetItem && budgetItem.max && result.performance.duration > budgetItem.max) {
          console.error(\`Budget violation: \${result.name} took \${result.performance.duration}ms (max: \${budgetItem.max}ms)\`);
          violations++;
        }
      }

      if (violations > 0) {
        process.exit(1);
      }
    "
```

## Notification Integration

### Slack Notifications

```yaml
- name: Notify Slack on regression
  if: failure()
  uses: 8398a7/action-slack@v3
  with:
    status: custom
    custom_payload: |
      {
        text: "⚠️ Performance regression detected in ${{ github.repository }}",
        attachments: [{
          color: 'danger',
          text: "PR: ${{ github.event.pull_request.html_url }}"
        }]
      }
  env:
    SLACK_WEBHOOK_URL: ${{ secrets.SLACK_WEBHOOK }}
```

### Email Notifications

```yaml
- name: Send email on regression
  if: failure()
  uses: dawidd6/action-send-mail@v3
  with:
    server_address: smtp.gmail.com
    server_port: 465
    username: ${{ secrets.EMAIL_USERNAME }}
    password: ${{ secrets.EMAIL_PASSWORD }}
    subject: Performance Regression Alert
    body: Performance tests failed. Check the workflow run for details.
    to: team@example.com
```

## Best Practices

1. **Consistent Hardware**: Use same runner type for baseline comparisons
2. **Scheduled Tests**: Run nightly to detect gradual regressions
3. **Trend Tracking**: Store historical data for long-term analysis
4. **Gradual Rollout**: Start with warnings, then enforce strict gates
5. **Environment Isolation**: Use dedicated CI runners for performance tests
6. **Baseline Protection**: Require approvals for baseline updates
7. **Documentation**: Document known regressions and workarounds

## Troubleshooting CI Issues

### Tests Flaky on CI

- Use `--pool=forks --poolOptions.forks.singleFork=true` for better-sqlite3
- Increase test timeouts
- Add warmup iterations
- Use multiple samples and average

### Memory Issues

- Increase Node memory: `NODE_OPTIONS='--max-old-space-size=8192'`
- Run performance tests in separate job
- Clean up between test suites

### Slow CI Runs

- Cache node_modules
- Use matrix strategy for parallel execution
- Run performance tests only on relevant changes

### Baseline Drift

- Lock CI runner versions
- Document hardware specifications
- Use relative measurements (% change) instead of absolute values
