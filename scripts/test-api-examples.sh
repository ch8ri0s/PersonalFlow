#!/bin/bash

# PersonalFlow E2E Testing Examples
# Start the test server first: npm run test:server

BASE_URL="http://localhost:3001"

echo "🧪 PersonalFlow E2E Testing Examples"
echo "======================================"

# Function to pretty print JSON
pretty_json() {
    if command -v jq >/dev/null 2>&1; then
        jq '.'
    else
        cat
    fi
}

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo_step() {
    echo -e "${BLUE}▶ $1${NC}"
}

echo_success() {
    echo -e "${GREEN}✓ $1${NC}"
}

echo_error() {
    echo -e "${RED}✗ $1${NC}"
}

echo_warning() {
    echo -e "${YELLOW}⚠ $1${NC}"
}

# Check if server is running
echo_step "Checking if test server is running..."
if curl -s "$BASE_URL/health" >/dev/null; then
    echo_success "Test server is running"
else
    echo_error "Test server is not running. Start it with: npm run test:server"
    exit 1
fi

echo ""

# 1. Health Check
echo_step "1. Health Check"
curl -s "$BASE_URL/health" | pretty_json
echo ""

# 2. List current contacts
echo_step "2. List Current Contacts"
curl -s "$BASE_URL/api/contacts" | pretty_json
echo ""

# 3. Create a test contact
echo_step "3. Create Test Contact"
curl -s -X POST "$BASE_URL/api/contacts" \
  -H "Content-Type: application/json" \
  -d '{
    "first_name": "John",
    "last_name": "Doe",
    "email": "john.doe@example.com",
    "company": "Test Company",
    "job_title": "Software Engineer"
  }' | pretty_json
echo ""

# 4. Create a potential duplicate
echo_step "4. Create Potential Duplicate"
curl -s -X POST "$BASE_URL/api/contacts" \
  -H "Content-Type: application/json" \
  -d '{
    "first_name": "John",
    "last_name": "Doe",
    "email": "johndoe@testcompany.com",
    "company": "Test Company Inc",
    "job_title": "Senior Developer"
  }' | pretty_json
echo ""

# 5. Find duplicates
echo_step "5. Find Duplicates (Vector Method)"
curl -s -X POST "$BASE_URL/api/contacts/find-duplicates" \
  -H "Content-Type: application/json" \
  -d '{
    "contact": {
      "first_name": "John",
      "last_name": "Doe",
      "email": "j.doe@newcompany.com",
      "company": "New Company"
    },
    "method": "vector",
    "threshold": 70
  }' | pretty_json
echo ""

# 6. Generate embedding
echo_step "6. Generate Embedding"
curl -s -X POST "$BASE_URL/api/embeddings/generate" \
  -H "Content-Type: application/json" \
  -d '{
    "text": "John Doe john.doe@example.com Test Company"
  }' | pretty_json
echo ""

# 7. Run full test suite
echo_step "7. Run Full Deduplication Test Suite"
echo_warning "This will populate the database with test data..."
curl -s -X POST "$BASE_URL/api/test/deduplication" \
  -H "Content-Type: application/json" \
  -d '{
    "method": "vector",
    "threshold": 70
  }' | pretty_json
echo ""

# 8. Clear database (optional)
if [ "$1" == "--clear" ]; then
    echo_step "8. Clear Database"
    curl -s -X DELETE "$BASE_URL/api/test/clear-database" | pretty_json
    echo ""
fi

echo_success "E2E testing examples completed!"
echo ""
echo "🔧 Additional Commands:"
echo "  npm run test:server           - Start the test server"
echo "  ./scripts/test-api-examples.sh --clear  - Run tests and clear database"
echo ""
echo "📚 Manual Testing Examples:"
echo ""
echo "# Test single contact for duplicates:"
echo "curl -X POST $BASE_URL/api/contacts/find-duplicates \\"
echo '  -H "Content-Type: application/json" \'
echo '  -d '"'"'{'
echo '    "contact": {'
echo '      "first_name": "Jane",'
echo '      "last_name": "Smith",'
echo '      "email": "jane@example.com"'
echo '    },'
echo '    "method": "vector",'
echo '    "threshold": 75'
echo '  }'"'"
echo ""
echo "# Create new contact:"
echo "curl -X POST $BASE_URL/api/contacts \\"
echo '  -H "Content-Type: application/json" \'
echo '  -d '"'"'{'
echo '    "first_name": "Alice",'
echo '    "last_name": "Johnson",'
echo '    "email": "alice.johnson@company.com",'
echo '    "company": "Tech Corp"'
echo '  }'"'"