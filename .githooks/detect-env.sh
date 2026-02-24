#!/bin/bash
# Environment detection for Git hooks

# Check if running in CI
if [ "$CI" = "true" ] || [ "$GITHUB_ACTIONS" = "true" ]; then
    echo "ci"
    exit 0
fi

# Check if running in development
if [ -f ".env.local" ] || [ -f "node_modules/.bin/electron" ]; then
    echo "development"
    exit 0
fi

echo "unknown"
