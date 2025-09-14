# US-040: Configure LLM deduplication

## Story
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
**As a** Sales Manager  
**I want to** configure llm deduplication  
**So that** efficiently manage contacts

## Context
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
This story is part of [EPIC-001](../../02-epics/epic-001-*.md)

Source specification: [add-contact-modal-bdd-spec.md](../../04-specifications/bdd/add-contact-modal-bdd-spec.md)

## Acceptance Criteria

### AC1: LLM Deduplication Settings Access
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I am an administrator or user with advanced settings access
- **When** I navigate to Settings > Contact Management > Deduplication
- **Then** I should see LLM deduplication configuration options including:
  - Enable/disable LLM-based deduplication
  - Confidence threshold slider (0.1 to 1.0)
  - Processing mode (Real-time, Batch, Manual)
  - Privacy settings for cloud LLM usage
- **And** current configuration status should be clearly displayed
- **And** estimated processing costs/credits should be shown if applicable

### AC2: LLM Provider Configuration
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I want to configure LLM-based deduplication
- **When** I access LLM provider settings
- **Then** I should be able to:
  - Select from supported providers (OpenAI, Anthropic, Local models)
  - Configure API credentials securely (encrypted storage)
  - Set model preferences (GPT-4, Claude, local embedding models)
  - Test connection and model availability
- **And** provider selection should affect available configuration options
- **And** local processing should be clearly distinguished from cloud processing

### AC3: Confidence Threshold Configuration
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I am configuring LLM deduplication sensitivity
- **When** I adjust the confidence threshold
- **Then** I should see:
  - Slider control from 0.1 (very sensitive) to 1.0 (very strict)
  - Real-time preview of what the threshold means:
    - < 0.3: "Detects very loose similarities"
    - 0.3-0.6: "Balanced detection (recommended)"
    - > 0.6: "Only detects strong similarities"
  - Example scenarios showing how different thresholds would handle sample contacts
- **And** changes should be saved immediately with confirmation
- **And** I should be able to reset to recommended defaults

### AC4: Processing Mode Selection
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I need to configure when LLM deduplication runs
- **When** I select processing modes
- **Then** I should have options:
  - **Real-time**: Check during contact creation (impacts performance)
  - **Batch**: Process periodically in background (daily/weekly)
  - **Manual**: Only when explicitly triggered by user
- **And** each mode should show:
  - Performance impact description
  - Privacy implications (when data is processed)
  - Estimated costs if using cloud services
- **And** hybrid modes should be available (real-time for new contacts, batch for cleanup)

### AC5: Privacy and Data Controls
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I am concerned about data privacy with LLM processing
- **When** I configure privacy settings
- **Then** I should be able to:
  - Disable cloud-based LLM processing entirely (local only)
  - Set data anonymization levels before sending to cloud services
  - Configure which contact fields can be processed by LLM
  - Review and approve data sharing agreements with LLM providers
- **And** privacy implications should be clearly explained
- **And** local-only processing options should be prominently featured

### AC6: Custom Prompt Configuration
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I want to customize how the LLM evaluates contact similarity
- **When** I access advanced prompt settings
- **Then** I should be able to:
  - Edit the system prompt used for deduplication analysis
  - Preview sample inputs and outputs with current prompt
  - Test prompt changes with sample contact pairs
  - Reset to default prompt if needed
- **And** prompt editor should have:
  - Syntax highlighting
  - Variable placeholders documentation
  - Save/cancel functionality
  - Version history of prompt changes

### AC7: Performance and Resource Limits
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I need to control LLM processing resource usage
- **When** I configure performance settings
- **Then** I should be able to set:
  - Maximum contacts to process per batch
  - Processing timeout limits
  - Concurrent request limits for cloud APIs
  - Memory usage limits for local processing
- **And** current resource usage should be displayed
- **And** estimated processing times should be shown based on settings
- **And** I should be able to pause/resume processing

### AC8: Testing and Validation
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** I have configured LLM deduplication settings
- **When** I want to test the configuration
- **Then** I should be able to:
  - Run test deduplication on sample contact pairs
  - View detailed similarity analysis from the LLM
  - Compare results with different confidence thresholds
  - See processing time and resource usage for tests
- **And** test results should show:
  - Confidence scores and reasoning
  - Processing time per contact pair
  - Any errors or warnings
  - Suggestions for optimizing settings

### AC9: Monitoring and Analytics
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** LLM deduplication is active
- **When** I monitor its performance
- **Then** I should see analytics including:
  - Number of duplicates detected per day/week
  - Average confidence scores of detections
  - Processing time statistics
  - API costs and usage (if using cloud services)
  - User feedback on duplicate suggestions (accepted/rejected)
- **And** trends should be visualized with charts
- **And** I should be able to export analytics data

### AC10: Error Handling and Fallbacks
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Given** LLM deduplication encounters errors
- **When** processing fails or is unavailable
- **Then** the system should:
  - Fall back to traditional fuzzy matching algorithms
  - Display clear error messages with troubleshooting steps
  - Log errors with context (but not personal data)
  - Continue contact operations without blocking users
- **And** I should be able to:
  - Configure fallback behavior
  - Retry failed operations
  - Temporarily disable LLM processing
  - Queue contacts for later LLM processing when service is restored

<<<<<<< HEAD
<<<<<<< HEAD


=======
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
## Scenarios

- Configure LLM deduplication prompt

## Design Requirements
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Responsive layout (mobile to 4K)
- Dark mode support
- Accessibility (WCAG 2.1 AA)
- Loading states
- Error handling

## Technical Notes
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Real-time validation
- LLM integration for deduplication
- Background processing
- Performance: <200ms response time

## Definition of Done
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- [ ] BDD specification reviewed
- [ ] Design approved
- [ ] Unit tests written (>80% coverage)
- [ ] Integration tests passing
- [ ] Code reviewed
- [ ] Documentation updated
- [ ] Accessibility tested
- [ ] Performance validated

## Links
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- Epic: [EPIC-001](../../02-epics/epic-001-*.md)
- BDD Spec: [Detailed Scenarios](../../04-specifications/bdd/add-contact-modal-bdd-spec.md)
- Design: [Figma](#) (placeholder)
- API Spec: [OpenAPI](#) (placeholder)

## Implementation Status
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
**Status**: In Progress
**Completion**: 70%
**Last Updated**: 2025-09-13

### Implementation Details
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Backend**: SettingsService with comprehensive LLM configuration support implemented
- **Frontend**: Settings UI partially implemented with basic deduplication settings
- **Database**: Settings storage with encryption and validation working
- **Tests**: Settings service tests including configuration validation

### Technical Debt & Issues
<<<<<<< HEAD
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- LLM provider selection UI needs completion
- Advanced threshold configuration with real-time preview not implemented
- Cost estimation features require development
- Settings migration between versions needs testing

---
<<<<<<< HEAD
<<<<<<< HEAD
*Generated: 2025-08-12*
*Priority: SHOULD*
*Size: M*
=======
=======
>>>>>>> 3b22066 (feat: Add documentation structure and stories)

_Generated: 2025-08-12_
_Priority: SHOULD_
_Size: M_
<<<<<<< HEAD
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
=======
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
