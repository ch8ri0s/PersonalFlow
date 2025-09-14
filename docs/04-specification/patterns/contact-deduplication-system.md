# Contact Deduplication System

## Overview

PersonalFlow employs a sophisticated multi-layered deduplication system to prevent duplicate contacts while maintaining high accuracy and performance. The system uses vector embeddings as its primary detection method, with optional LLM verification for borderline cases and fuzzy string matching as a fallback.

## Architecture

### System Components

```
┌─────────────────────────────────────────────────────────┐
│                   Contact Entry                          │
└────────────────────────┬─────────────────────────────────┘
                         ↓
┌─────────────────────────────────────────────────────────┐
│            ContactDeduplicationService                   │
│                 (Orchestrator)                           │
└────────────────────────┬─────────────────────────────────┘
                         ↓
         ┌───────────────┼───────────────┐
         ↓               ↓               ↓
┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│    Vector    │ │     LLM      │ │    Fuzzy     │
│   Service    │ │ Verification │ │   Matching   │
│  (Primary)   │ │  (Optional)  │ │  (Fallback)  │
└──────────────┘ └──────────────┘ └──────────────┘
```

## Detection Methods

### 1. Vector-Based Deduplication (Primary Method)

The `ContactVectorDeduplicationService` converts contacts into high-dimensional vectors that capture semantic meaning.

#### How It Works

1. **Embedding Generation**
   - Each contact is converted to a numerical vector representation
   - Embeddings capture semantic meaning of all contact fields:
     - Name (first and last)
     - Email addresses
     - Phone numbers
     - Company
     - Job title
     - Notes
   - Uses transformer-based models for embedding generation

2. **Vector Database Storage**
   - All contacts are indexed in LanceDB (vector database)
   - Existing contacts indexed on service startup (batches of 50)
   - New contacts automatically indexed upon creation
   - Supports fast similarity search (milliseconds)

3. **Similarity Search Process**
<<<<<<< HEAD
   ```
   New Contact → Generate Embedding → Search Vector DB → Return Top K Matches
   ```
=======

   ```
   New Contact → Generate Embedding → Search Vector DB → Return Top K Matches
   ```

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
   - Uses cosine similarity for comparison
   - Returns top 10 most similar contacts by default
   - Filters results by confidence thresholds

4. **Confidence Thresholds**
   - **≥85% similarity**: Definite duplicate (triggers merge screen)
   - **70-85% similarity**: Borderline case (LLM verification if enabled)
   - **<70% similarity**: Not considered a duplicate

#### Advantages
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Fast**: Millisecond search times
- **Semantic Understanding**: Catches variations like "Bob" vs "Robert"
- **Typo Resilient**: Handles misspellings (e.g., "Fedrer" vs "Federer")
- **Offline Capable**: Works without internet once embeddings are generated
- **Scalable**: Efficient even with thousands of contacts

### 2. LLM Verification (Optional Enhancement)

For borderline cases (70-85% vector similarity), an LLM provides deeper analysis.

#### When Used
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Vector similarity falls in the 70-85% range
- `useLLMVerification` is enabled (default: true)
- LLM service is available and configured

#### How It Works
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
1. Vector search identifies borderline matches
2. Borderline cases sent to LLM with full context
3. LLM performs nuanced analysis:
   - Understands abbreviations ("CEO" vs "Chief Executive Officer")
   - Recognizes nicknames and variations
   - Considers all fields holistically
   - Makes context-aware decisions

#### Benefits
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Higher accuracy for edge cases
- Reduces false positives
- Handles complex name variations
- Understands domain-specific context

### 3. Fuzzy String Matching (Fallback Method)

The `FuzzyMatchingStrategy` provides algorithmic string comparison when vector services are unavailable.

#### When Used
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Vector database not initialized
- Embeddings service unavailable
- As emergency fallback
- For systems without ML capabilities

#### How It Works
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Character-by-character string comparison
- Uses Levenshtein distance and similar algorithms
- Compares names, emails, and phone numbers
- Returns confidence based on string similarity

#### Limitations
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Less sophisticated than vector approach
- May miss semantic similarities
- Higher false positive rate
- Slower for large contact databases

## Decision Flow

```mermaid
flowchart TD
    A[New Contact Entry] --> B[Generate Vector Embedding]
    B --> C{Vector DB Ready?}
    C -->|Yes| D[Search Vector Database]
    C -->|No| E[Fuzzy String Matching]
<<<<<<< HEAD
    
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
    D --> F{Similarity Score}
    F -->|≥85%| G[Show Merge Screen]
    F -->|70-85%| H{LLM Verification Enabled?}
    F -->|<70%| I[Create New Contact]
<<<<<<< HEAD
    
    H -->|Yes| J[LLM Analysis]
    H -->|No| I
    
    J --> K{LLM Decision}
    K -->|Duplicate| G
    K -->|Not Duplicate| I
    
=======

    H -->|Yes| J[LLM Analysis]
    H -->|No| I

    J --> K{LLM Decision}
    K -->|Duplicate| G
    K -->|Not Duplicate| I

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
    E --> L{Fuzzy Match Score}
    L -->|≥80%| G
    L -->|<80%| I
```

## Configuration

### Default Thresholds

```typescript
{
  // Core thresholds
  duplicateThreshold: 85,        // Show merge screen
  autoMergeThreshold: 98,        // Auto-merge (very high confidence)
<<<<<<< HEAD
  
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
  // Vector-based detection
  vector: {
    enabled: true,
    similarityThreshold: 0.85,      // 85% = definite duplicate
    llmVerificationThreshold: 0.70, // 70% = check with LLM
    topK: 10,                       // Examine top 10 matches
    useLLMVerification: true,       // Use LLM for borderline
    indexAllContacts: true          // Index on startup
  },
<<<<<<< HEAD
  
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
  // Fuzzy matching fallback
  fuzzy: {
    enabled: true,
    confidenceThreshold: 80         // 80% = potential duplicate
  },
<<<<<<< HEAD
  
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
  // Strategy preferences
  strategy: {
    preferVector: true,             // Use vector first
    allowFallback: true            // Fall back if needed
  }
}
```

### Tuning Guidelines

#### For Stricter Deduplication
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Decrease `vector.llmVerificationThreshold` to 0.65
- Decrease `duplicateThreshold` to 80
- Increase `vector.topK` to 15

#### For Looser Deduplication
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Increase `vector.similarityThreshold` to 0.90
- Increase `duplicateThreshold` to 90
- Decrease `vector.topK` to 5

#### For Performance Optimization
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Disable `vector.useLLMVerification`
- Reduce `vector.topK` to 5
- Set `vector.indexAllContacts` to false

## Example Scenarios

### Scenario 1: Typo Detection
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
**Input**: "Roger Fedrer" (missing 'e')  
**Existing**: "Roger Federer"

1. Vector embedding captures semantic similarity
2. Similarity score: ~92%
3. Result: Triggers merge screen (>85% threshold)

### Scenario 2: Nickname Variation
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
**Input**: "Bob Smith, CEO at TechCorp"  
**Existing**: "Robert Smith, Chief Executive at TechCorp"

1. Vector similarity: ~78%
2. Falls in LLM verification range (70-85%)
3. LLM recognizes "Bob" = "Robert", "CEO" = "Chief Executive"
4. Result: Identified as duplicate

### Scenario 3: Different Persons, Similar Names
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
**Input**: "John Smith, Developer at Google"  
**Existing**: "John Smith, Teacher at Local School"

1. Vector similarity: ~65% (different companies/roles)
2. Below duplicate threshold
3. Result: Created as new contact

## Performance Characteristics

### Vector Search
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Index Time**: ~50ms per contact
- **Search Time**: 10-50ms for 10,000 contacts
- **Memory**: ~1KB per contact embedding
- **Accuracy**: 95%+ duplicate detection rate

### LLM Verification
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Processing Time**: 200-500ms per verification
- **Accuracy**: 98%+ for borderline cases
- **Cost**: API calls for borderline cases only

### Fuzzy Matching
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Search Time**: 100-500ms for 1,000 contacts
- **Accuracy**: 80-85% duplicate detection rate
- **Memory**: Minimal

## Implementation Details

### Service Priority Order
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
1. `ContactVectorDeduplicationService` (if ready)
2. Strategy-based approaches (sorted by priority):
   - LLM-based strategies (priority: 90)
   - Fuzzy matching (priority: 50)
3. Basic exact match (last resort)

### Caching Strategy
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Vector embeddings cached in LanceDB
- LLM decisions can be cached for 24 hours
- Fuzzy match results not cached (fast enough)

### Error Handling
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Vector service failure → Falls back to fuzzy matching
- LLM service failure → Uses vector score only
- All services fail → Conservative approach (no duplicate detected)

## Best Practices

### For Developers
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
1. Always generate embeddings for new contacts
2. Handle service initialization asynchronously
3. Log deduplication decisions for debugging
4. Monitor vector index size and performance

### For Users
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
1. Review merge suggestions carefully
2. Adjust thresholds based on use case
3. Keep contact information complete for better matching
4. Report false positives/negatives for system improvement

## Future Enhancements

### Planned Improvements
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Active learning from user merge decisions
- Multi-language name support
- Company name normalization
- Phone number international format handling
- Email domain similarity detection

### Experimental Features
<<<<<<< HEAD
- Graph-based relationship analysis
- Historical merge pattern learning
- Bulk deduplication operations
- Cross-platform contact sync deduplication
=======

- Graph-based relationship analysis
- Historical merge pattern learning
- Bulk deduplication operations
- Cross-platform contact sync deduplication
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
