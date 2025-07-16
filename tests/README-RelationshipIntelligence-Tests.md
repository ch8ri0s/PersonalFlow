# Local LLM Contact Relationship Intelligence - Test Suite

This document outlines the comprehensive test suite for the Local LLM Contact Relationship Intelligence feature based on our implementation plan.

## 🧪 **Test Coverage Overview**

### **1. RelationshipIntelligenceService Tests**
**File:** `src/services/__tests__/RelationshipIntelligenceService.test.ts`

#### **Service Initialization**
- ✗ Should initialize successfully
- ✗ Should set service dependencies correctly

#### **Contact Analysis (Core LLM Integration)**
- ✗ Should analyze a single contact successfully
- ✗ Should extract communication stats correctly from Gmail data
- ✗ Should generate proper LLM prompt using specified template
- ✗ Should store analysis in database with proper schema
- ✗ Should handle contact not found error
- ✗ Should handle AI service errors gracefully
- ✗ Should handle invalid AI response format
- ✗ Should parse JSON responses from LLM correctly
- ✗ Should validate relationship scores are within bounds (0.0-1.0)

#### **Communication Stats Extraction**
- ✗ Should calculate stats from interaction data (emails, meetings)
- ✗ Should handle empty interaction history
- ✗ Should determine communication tone based on patterns
- ✗ Should analyze response patterns correctly
- ✗ Should extract recent email subjects for context

#### **Bulk Analysis**
- ✗ Should analyze all contacts when no specific IDs provided
- ✗ Should analyze specific contacts when IDs provided
- ✗ Should process contacts in batches for performance
- ✗ Should handle partial failures in bulk analysis
- ✗ Should use correct batch sizes and delay between batches

#### **LLM Integration**
- ✗ Should use correct prompt template format with contact history blocks
- ✗ Should use local LLM with temperature 0.3, maxTokens 2000
- ✗ Should parse AI response correctly from JSON format
- ✗ Should handle malformed JSON responses gracefully
- ✗ Should extract relationship scores and classifications properly

#### **Data Retrieval**
- ✗ Should get existing relationship analysis
- ✗ Should return null for non-existent analysis
- ✗ Should get dashboard data with statistics
- ✗ Should calculate relationship distribution correctly

#### **Insights Generation**
- ✗ Should generate meaningful insights based on communication patterns
- ✗ Should identify concerns for inactive relationships
- ✗ Should determine strongest indicators correctly
- ✗ Should suggest appropriate opportunities

#### **Error Handling**
- ✗ Should handle database connection errors
- ✗ Should handle service dependency missing
- ✗ Should validate relationship scores within bounds
- ✗ Should handle AI service timeouts

---

### **2. IPC Handlers Integration Tests**
**File:** `tests/integration/relationshipHandlers.test.ts`

#### **Handler Registration**
- ✗ Should register all relationship intelligence handlers
- ✗ Should return empty array if service not available

#### **relationship:analyzeContact Handler**
- ✗ Should analyze contact successfully
- ✗ Should handle missing contact ID
- ✗ Should handle service errors
- ✗ Should handle service exceptions

#### **relationship:analyzeBulk Handler**
- ✗ Should perform bulk analysis successfully
- ✗ Should handle bulk analysis without specific contacts
- ✗ Should handle bulk analysis errors

#### **relationship:getAnalysis Handler**
- ✗ Should retrieve existing analysis
- ✗ Should handle non-existent analysis
- ✗ Should validate contact ID parameter

#### **relationship:getDashboard Handler**
- ✗ Should retrieve dashboard data
- ✗ Should handle dashboard data errors

#### **relationship:getRecommendations Handler**
- ✗ Should retrieve action recommendations
- ✗ Should use default limit when not specified
- ✗ Should handle dashboard service errors

#### **relationship:getTrends Handler**
- ✗ Should retrieve trend data with default parameters
- ✗ Should retrieve trend data for specific contact
- ✗ Should include trend insights

#### **relationship:getStats Handler**
- ✗ Should retrieve statistics successfully
- ✗ Should handle missing recent analyses
- ✗ Should handle service errors

#### **Error Handling and Edge Cases**
- ✗ Should handle undefined contact IDs gracefully
- ✗ Should handle service method exceptions
- ✗ Should handle network timeout scenarios
- ✗ Should validate parameter types

#### **Performance and Reliability**
- ✗ Should handle large bulk analysis requests (1000+ contacts)
- ✗ Should handle concurrent requests
- ✗ Should process batch sizes efficiently

---

### **3. Frontend Component Tests**
**File:** `src/renderer/src/components/__tests__/RelationshipDashboard.test.tsx`

#### **Component Rendering**
- ✗ Should render loading state initially
- ✗ Should render dashboard title and description
- ✗ Should render analyze all contacts button
- ✗ Should render overview cards with correct data
- ✗ Should render tab navigation

#### **Data Loading**
- ✗ Should load dashboard and stats data on mount
- ✗ Should handle API errors gracefully
- ✗ Should handle successful but failed API responses

#### **Bulk Analysis**
- ✗ Should trigger bulk analysis when button clicked
- ✗ Should show analyzing state during bulk analysis
- ✗ Should show success toast after bulk analysis
- ✗ Should reload data after successful bulk analysis
- ✗ Should handle bulk analysis errors

#### **Tab Navigation**
- ✗ Should switch to Action Items tab
- ✗ Should switch to Recent Analysis tab
- ✗ Should show empty states when no data available

#### **Data Visualization**
- ✗ Should display relationship distribution correctly
- ✗ Should show correct score colors (green, yellow, orange, red)
- ✗ Should display communication stats correctly
- ✗ Should display insights and recommendations

#### **Responsive Design**
- ✗ Should handle different screen sizes
- ✗ Should adapt grid layout for mobile

#### **Accessibility**
- ✗ Should have proper ARIA labels
- ✗ Should be keyboard navigable
- ✗ Should have proper heading hierarchy

#### **Performance**
- ✗ Should not make excessive API calls
- ✗ Should handle rapid button clicks gracefully
- ✗ Should debounce tab switches

---

### **4. Database Migration Tests**
**File:** `tests/integration/relationship-analyses-migration.test.ts`

#### **Migration Up**
- ✗ Should create relationship_analyses table successfully
- ✗ Should create all required columns with proper types
- ✗ Should create all required indexes for performance
- ✗ Should create foreign key constraint to contacts table
- ✗ Should create update trigger for timestamps
- ✗ Should handle table already exists gracefully

#### **Data Insertion and Constraints**
- ✗ Should insert valid relationship analysis
- ✗ Should enforce relationship_score range constraint (0.0-1.0)
- ✗ Should enforce relationship_label constraint (Strong/Moderate/Weak/Inactive)
- ✗ Should enforce foreign key constraint
- ✗ Should cascade delete when contact is deleted
- ✗ Should auto-update updated_at timestamp

#### **Query Performance**
- ✗ Should efficiently query by contact_id using index
- ✗ Should efficiently query by relationship_score using index
- ✗ Should use proper indexes for sorting and filtering

#### **Migration Down**
- ✗ Should drop relationship_analyses table
- ✗ Should drop all indexes
- ✗ Should drop update trigger
- ✗ Should handle table not exists gracefully

#### **Migration Logging**
- ✗ Should log successful migration up
- ✗ Should log successful migration down
- ✗ Should log errors during migration

#### **Data Integrity**
- ✗ Should store and retrieve JSON data correctly
- ✗ Should handle null values appropriately
- ✗ Should maintain referential integrity

---

## 🎯 **Key Test Scenarios Covered**

### **LLM Integration Testing**
1. **Prompt Template Validation**: Tests ensure the exact prompt template is used
2. **Local Mistral Model**: Verifies useLocal=true and correct parameters
3. **JSON Response Parsing**: Tests parsing of LLM output in specified format
4. **Error Handling**: Covers malformed responses, timeouts, service unavailable

### **Gmail Data Analysis**
1. **Communication Stats**: Email threads, reply rates, meeting frequency
2. **Pattern Recognition**: Response patterns, engagement levels
3. **Historical Analysis**: Days since last contact, communication frequency
4. **Context Extraction**: Recent email subjects, meeting titles

### **Relationship Scoring**
1. **Score Validation**: Ensures scores are between 0.0-1.0
2. **Label Classification**: Strong (0.8-1.0), Moderate (0.5-0.7), Weak (0.2-0.4), Inactive (0.0-0.1)
3. **Action Recommendations**: "Follow up", "Reconnect", "No action"
4. **Insights Generation**: Strongest indicators, concerns, opportunities

### **Performance & Scalability**
1. **Bulk Processing**: Tests with 1000+ contacts
2. **Batch Management**: Configurable batch sizes with delays
3. **Concurrent Requests**: Multiple simultaneous analyses
4. **Database Indexing**: Query performance optimization

### **Error Resilience**
1. **Service Dependencies**: Handles missing AI/Contact/Gmail services
2. **Network Issues**: Timeout and connectivity error handling
3. **Data Validation**: Invalid inputs, malformed data
4. **State Management**: Loading states, error recovery

---

## 🚀 **Expected Test Outcomes**

### **All Tests Should Fail Initially** ✗
These are TDD tests designed to fail before implementation. They define the expected behavior and API contracts.

### **Test Success Criteria After Implementation**
- **Unit Tests**: 100% pass rate for service logic
- **Integration Tests**: Full IPC handler coverage
- **Frontend Tests**: Complete UI interaction coverage
- **Database Tests**: Migration and constraint validation

### **Performance Benchmarks**
- Single contact analysis: < 2 seconds
- Bulk analysis (100 contacts): < 30 seconds
- Dashboard load: < 1 second
- Database queries: < 100ms with indexes

### **Coverage Goals**
- **Line Coverage**: > 90%
- **Branch Coverage**: > 85%
- **Function Coverage**: 100%
- **Integration Coverage**: All IPC endpoints

---

## 🔧 **Running the Tests**

```bash
# Run all relationship intelligence tests
npm test -- --testPathPattern="relationship|RelationshipIntelligence"

# Run specific test suites
npm test src/services/__tests__/RelationshipIntelligenceService.test.ts
npm test tests/integration/relationshipHandlers.test.ts
npm test src/renderer/src/components/__tests__/RelationshipDashboard.test.tsx
npm test tests/integration/relationship-analyses-migration.test.ts

# Run with coverage
npm test -- --coverage --testPathPattern="relationship"
```

---

## 📋 **Implementation Checklist**

Based on these failing tests, the implementation should:

1. ✅ **Database Schema**: Create relationship_analyses table with migrations
2. ✅ **Service Layer**: Build RelationshipIntelligenceService with LLM integration
3. ✅ **IPC Handlers**: Implement all relationship intelligence endpoints
4. ✅ **Frontend Dashboard**: Create comprehensive UI for relationship insights
5. ⏳ **Service Integration**: Wire up in serviceManager with dependencies
6. ⏳ **Navigation Integration**: Add to main application routing
7. ⏳ **Testing Integration**: Run migration and verify test results

---

This comprehensive test suite ensures the Local LLM Contact Relationship Intelligence feature meets all requirements from the implementation plan, including privacy-first local processing, accurate relationship scoring, and actionable insights for professional relationship management. 