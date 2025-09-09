# PersonalFlow Deduplication Testing Guide

This guide explains how to test and debug the deduplication system in PersonalFlow using automated scripts that expose the backend services via HTTP API.

## Overview

The deduplication testing framework provides multiple approaches:

1. **E2E HTTP API Testing** - Test services exactly as the UI does
2. **Simple Fuzzy Matching** - Basic string similarity testing
3. **Comprehensive Test Suites** - JSON-driven test cases
4. **Performance Testing** - Test with large datasets

## Quick Start

### 1. Start the Test Server

```bash
npm run test:server
```

This starts an HTTP API server on `http://localhost:3001` that exposes all PersonalFlow services.

### 2. Run Basic Tests

```bash
# Shell-based testing
npm run test:e2e:basic

# Python-based testing  
npm run test:e2e:python
```

### 3. Run Full Test Suite

```bash
npm run test:e2e:suite
```

## Testing Methods

### HTTP API Testing (Recommended)

The test server exposes these endpoints:

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/health` | GET | Server health check |
| `/api/contacts` | GET | List contacts |
| `/api/contacts` | POST | Create contact |
| `/api/contacts/find-duplicates` | POST | Find duplicates |
| `/api/test/deduplication` | POST | Run test suite |
| `/api/embeddings/generate` | POST | Generate embeddings |
| `/api/test/clear-database` | DELETE | Clear test database |

#### Example: Find Duplicates

```bash
curl -X POST http://localhost:3001/api/contacts/find-duplicates \
  -H "Content-Type: application/json" \
  -d '{
    "contact": {
      "first_name": "John",
      "last_name": "Doe", 
      "email": "john.doe@example.com"
    },
    "method": "vector",
    "threshold": 70
  }'
```

#### Example: Create Contact

```bash
curl -X POST http://localhost:3001/api/contacts \
  -H "Content-Type: application/json" \
  -d '{
    "first_name": "Jane",
    "last_name": "Smith",
    "email": "jane.smith@company.com",
    "company": "Tech Corp",
    "job_title": "Software Engineer"
  }'
```

### Python Testing Framework

The Python framework (`scripts/test-dedup-python.py`) provides advanced testing:

```bash
# Basic functionality test
python3 scripts/test-dedup-python.py --test basic

# Test name/email variations
python3 scripts/test-dedup-python.py --test variations

# Performance test with 500 contacts
python3 scripts/test-dedup-python.py --test performance --performance-count 500

# Run comprehensive test suite
python3 scripts/test-dedup-python.py --test suite --method vector --threshold 75

# Clear database before testing
python3 scripts/test-dedup-python.py --test basic --clear
```

### Simple Fuzzy Testing

For basic string similarity testing without the full service stack:

```bash
npm run test:dedup:simple
```

This uses SQLite in-memory database with basic Levenshtein distance matching.

## Test Cases

The system includes comprehensive test cases in `tests/fixtures/deduplication-test-cases.json`:

1. **Exact name match with different emails**
2. **Similar names with same company** (Jonathan/Jon)
3. **Same email, different name variations** (Bob/Robert)
4. **Typos in names** (Johnson/Johnsone)
5. **Middle name variations**
6. **Phone number matching**
7. **LinkedIn profile matching**
8. **Multiple potential duplicates**
9. **Company name variations** (IBM vs International Business Machines)
10. **Unique contacts** (no duplicates expected)

## Deduplication Methods

### Vector-Based (Recommended)
- Uses local embeddings with `intfloat/e5-small-v2` model
- Stores vectors in LanceDB for fast similarity search
- Best for semantic similarity (e.g., "Bob" vs "Robert")
- Threshold: 70-85% typical range

### LLM-Based
- Uses LLM reasoning for complex cases
- Better for nuanced matching
- Slower but more accurate for edge cases
- Requires LLM service to be available

### Fuzzy Matching (Fallback)
- Simple string distance algorithms
- Fast but limited accuracy (~60%)
- Used as fallback when vector/LLM unavailable

## Performance Tuning

### Similarity Thresholds

Adjust based on your needs:

```bash
# Conservative (fewer false positives)
--threshold 85

# Balanced (recommended)
--threshold 70

# Aggressive (more matches, more false positives)  
--threshold 60
```

### Vector Database

The system uses LanceDB with automatic fallback:
- **LanceDB**: Fast vector similarity search
- **In-Memory Fallback**: When LanceDB unavailable
- **Indexing**: Automatic background indexing

## Debugging

### Check Service Status

```bash
curl http://localhost:3001/health
```

### Monitor Logs

The test server provides detailed logging:
- Service initialization status
- Contact creation/search operations  
- Performance metrics
- Error details

### Database Inspection

```bash
# List all contacts
curl http://localhost:3001/api/contacts

# Clear database for fresh testing
curl -X DELETE http://localhost:3001/api/test/clear-database
```

### Generate Embeddings

Test the embedding generation:

```bash
curl -X POST http://localhost:3001/api/embeddings/generate \
  -H "Content-Type: application/json" \
  -d '{"text": "John Doe john.doe@example.com Tech Corp"}'
```

## Troubleshooting

### Server Won't Start

1. Check if port 3001 is available
2. Ensure dependencies are installed: `npm install`
3. Check Node.js version compatibility

### No Duplicates Found

1. Verify contacts exist in database
2. Check similarity threshold (try lower values)
3. Test with exact name matches first
4. Check embedding service status

### Performance Issues

1. Rebuild native modules: `npm run rebuild-node`
2. Clear vector index and rebuild
3. Reduce batch sizes for large datasets

### Service Errors

1. Check service initialization logs
2. Verify database permissions
3. Ensure LanceDB dependencies available

## NPM Scripts Reference

| Script | Purpose |
|--------|---------|
| `npm run test:server` | Start HTTP test server |
| `npm run test:e2e:basic` | Basic shell-based tests |
| `npm run test:e2e:python` | Python test framework |
| `npm run test:e2e:variations` | Test name/email variations |
| `npm run test:e2e:performance` | Performance testing |
| `npm run test:e2e:suite` | Full test suite |
| `npm run test:dedup:simple` | Simple fuzzy matching |

## Next Steps

1. **Fine-tune thresholds** based on your data
2. **Add custom test cases** to `deduplication-test-cases.json`
3. **Monitor performance** with your actual contact database size
4. **Integrate with CI/CD** using the automated test scripts

The E2E testing framework allows you to validate deduplication behavior without manually creating contacts in the UI, making it perfect for development, debugging, and automated testing.