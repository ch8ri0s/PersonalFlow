#!/bin/bash

# Ensure correct Node.js version is used for PersonalFlow
# This script checks and switches to the project's required Node.js version

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REQUIRED_VERSION=$(cat "$PROJECT_DIR/.nvmrc")
CURRENT_VERSION=$(node --version | sed 's/v//')

echo "PersonalFlow Node.js Version Check"
echo "=================================="
echo "Required version: $REQUIRED_VERSION"
echo "Current version:  $CURRENT_VERSION"

# Check if nvm is available
if command -v nvm &> /dev/null; then
    echo "nvm found, switching to required version..."
    nvm use
elif [ -f "$HOME/.nvm/nvm.sh" ]; then
    echo "Loading nvm..."
    source "$HOME/.nvm/nvm.sh"
    nvm use
else
    echo "WARNING: nvm not found. Please install nvm or ensure Node.js $REQUIRED_VERSION is installed."

    # Check if versions match (major.minor)
    REQUIRED_MAJOR_MINOR=$(echo $REQUIRED_VERSION | cut -d. -f1,2)
    CURRENT_MAJOR_MINOR=$(echo $CURRENT_VERSION | cut -d. -f1,2)

    if [ "$REQUIRED_MAJOR_MINOR" != "$CURRENT_MAJOR_MINOR" ]; then
        echo "ERROR: Node.js version mismatch! This may cause native module errors."
        echo "Please install Node.js $REQUIRED_VERSION or use nvm."
        exit 1
    fi
fi

# Verify final version
FINAL_VERSION=$(node --version | sed 's/v//')
echo ""
echo "Using Node.js: $FINAL_VERSION"

# Rebuild native modules if version changed
if [ "$CURRENT_VERSION" != "$FINAL_VERSION" ]; then
    echo ""
    echo "Node.js version changed, rebuilding native modules..."
    npm run rebuild-electron
fi