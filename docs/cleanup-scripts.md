# Cleanup Scripts Documentation

## Overview
PersonalFlow includes several cleanup scripts to maintain code quality and consistency after file updates.

## Available Scripts

### 1. **Comprehensive Cleanup** (`scripts/cleanup.sh`)
Full cleanup process that runs all quality checks.

**When to use:** After major changes, before releases, or weekly maintenance

**What it does:**
- Removes temporary/backup files
- TypeScript compilation checks
- ESLint with auto-fix
- Prettier formatting
- Checks for unused exports
- Circular dependency detection
- Rebuilds native modules if needed
- Validates import paths
- Database migration check
- Test coverage assessment
- Security audit
- Cleans build artifacts

**Run:**
```bash
./scripts/cleanup.sh
```

### 2. **Quick Cleanup** (`scripts/quick-cleanup.sh`)
Fast cleanup for routine development (< 30 seconds).

**When to use:** After any file update during development

**What it does:**
- Removes backup files
- TypeScript check
- Auto-fixes lint issues
- Formats changed files only

**Run:**
```bash
./scripts/quick-cleanup.sh
```

### 3. **Pre-Commit Cleanup** (`scripts/pre-commit-cleanup.sh`)
Ensures code quality before commits.

**When to use:** Automatically runs on git commit (or manually before committing)

**What it does:**
- Removes backup files from staging
- TypeScript compilation check
- Validates import paths
- Formats staged files
- Checks for console statements
- Security check for hardcoded secrets

**Run:**
```bash
./scripts/pre-commit-cleanup.sh
```

### 4. **Watch & Cleanup** (`scripts/watch-cleanup.sh`)
Automatically runs cleanup when files change.

**When to use:** During active development sessions

**What it does:**
- Watches for file changes in src/
- Runs quick cleanup automatically
- Provides real-time feedback

**Run:**
```bash
./scripts/watch-cleanup.sh
```

**Requirements:** `fswatch` must be installed
```bash
# macOS
brew install fswatch

# Ubuntu/Debian
apt-get install fswatch
```

## Integration with package.json

Add these to your package.json scripts:

```json
{
  "scripts": {
    "cleanup": "./scripts/cleanup.sh",
    "cleanup:quick": "./scripts/quick-cleanup.sh",
    "cleanup:watch": "./scripts/watch-cleanup.sh",
    "cleanup:pre-commit": "./scripts/pre-commit-cleanup.sh"
  }
}
```

Then run with npm:
```bash
npm run cleanup
npm run cleanup:quick
npm run cleanup:watch
```

## Git Hook Integration

To use pre-commit cleanup automatically:

```bash
# Create git hook
cat > .git/hooks/pre-commit << 'EOF'
#!/bin/bash
./scripts/pre-commit-cleanup.sh
EOF

# Make it executable
chmod +x .git/hooks/pre-commit
```

## CI/CD Integration

For GitHub Actions:

```yaml
- name: Run cleanup
  run: |
    chmod +x ./scripts/cleanup.sh
    ./scripts/cleanup.sh
```

## Best Practices

1. **During Development:**
   - Run `quick-cleanup.sh` after file updates
   - Use `watch-cleanup.sh` for continuous feedback

2. **Before Committing:**
   - Let pre-commit hook run automatically
   - Or run `pre-commit-cleanup.sh` manually

3. **Weekly Maintenance:**
   - Run full `cleanup.sh` weekly
   - Review warnings and TODO comments

4. **Before Releases:**
   - Run full `cleanup.sh`
   - Fix all failures before releasing
   - Address security audit findings

## Customization

Edit the scripts to add/remove checks based on your needs:

- Add custom linting rules
- Include additional file patterns to clean
- Add project-specific validation
- Integrate with other tools

## Troubleshooting

**Script fails with permission denied:**
```bash
chmod +x scripts/*.sh
```

**TypeScript errors blocking commit:**
```bash
# Fix TypeScript errors first
npm run typecheck

# Or commit with bypass (not recommended)
git commit --no-verify
```

**ESLint taking too long:**
```bash
# Use quick cleanup instead
./scripts/quick-cleanup.sh
```

**Watch script not working:**
```bash
# Ensure fswatch is installed
which fswatch

# Check file permissions
ls -la scripts/watch-cleanup.sh
```