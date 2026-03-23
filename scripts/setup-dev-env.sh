#!/bin/bash

# PersonalFlow CRM - Development Environment Setup Script
# This script helps developers set up their local development environment

set -e

echo "🚀 PersonalFlow CRM - Development Environment Setup"
echo "================================================="

# Check if .env.development.local exists
if [ ! -f ".env.development.local" ]; then
    echo "📋 Creating development environment file..."
    cp .env.example .env.development.local
    echo "✅ Created .env.development.local from template"
    echo ""
    echo "⚠️  IMPORTANT: Please edit .env.development.local with your development credentials:"
    echo "   - Google OAuth credentials (separate from production)"
    echo "   - PostHog project ID (or use test project)"
    echo "   - Opik workspace and API key"
    echo "   - Sentry DSN (or disable for development)"
    echo ""
else
    echo "✅ .env.development.local already exists"
fi

# Check if .env.production.local exists (for reference only)
if [ ! -f ".env.production.local" ]; then
    echo "📋 Creating production environment template..."
    cp .env.example .env.production.local
    echo "✅ Created .env.production.local template"
    echo ""
    echo "⚠️  CRITICAL: .env.production.local contains PRODUCTION SECRETS"
    echo "   - Never commit this file to the repository"
    echo "   - Use separate credentials from development"
    echo "   - Store securely and share only with authorized team members"
    echo ""
else
    echo "✅ .env.production.local already exists"
fi

# Validate that files are properly ignored
echo "🔍 Validating .gitignore configuration..."
if git check-ignore .env.development.local >/dev/null 2>&1; then
    echo "✅ .env.development.local is properly ignored by git"
else
    echo "⚠️  WARNING: .env.development.local is NOT ignored by git!"
    echo "   Please ensure .env.development.local is in your .gitignore"
fi

if git check-ignore .env.production.local >/dev/null 2>&1; then
    echo "✅ .env.production.local is properly ignored by git"
else
    echo "⚠️  WARNING: .env.production.local is NOT ignored by git!"
    echo "   Please ensure .env.production.local is in your .gitignore"
fi

echo ""
echo "🎯 Next Steps:"
echo "1. Edit .env.development.local with your development credentials"
echo "2. Run 'npm run dev' to start the development server"
echo "3. For production deployment, configure .env.production.local separately"
echo ""
echo "📚 For more information, see the Secret Management section in CLAUDE.md"
echo ""
echo "✨ Development environment setup complete!"