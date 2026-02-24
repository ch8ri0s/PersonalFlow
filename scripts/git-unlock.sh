#!/bin/bash
# Git index.lock cleanup script
# Usage: ./scripts/git-unlock.sh

LOCK_FILE=".git/index.lock"

if [ -f "$LOCK_FILE" ]; then
    # Check if any git process is actually using it
    if lsof "$LOCK_FILE" > /dev/null 2>&1; then
        echo "Warning: index.lock is being used by an active process"
        lsof "$LOCK_FILE"
        echo ""
        read -p "Force remove anyway? (y/N) " -n 1 -r
        echo
        if [[ $REPLY =~ ^[Yy]$ ]]; then
            rm -f "$LOCK_FILE"
            echo "Removed $LOCK_FILE"
        fi
    else
        rm -f "$LOCK_FILE"
        echo "Removed stale $LOCK_FILE"
    fi
else
    echo "No index.lock file found"
fi
