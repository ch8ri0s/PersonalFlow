# Gherkin scenarios — sqlite-vec Native KNN
#
# Facts-First · Beat 2 · PersonalFlow (Personal CRM / Local-first Desktop)
# Slice: 2026-05-27-sqlite-vec-knn
# Pair:  Olivier Schaer + personalflow-backend agent · 2026-05-28
#
# Each scenario traces to a contract fact (S-number from contract-check-report.md).
# Facts covered by unit/property/performance tests are NOT duplicated here.
# Scenarios verified against: contract-sketch.md (all open questions resolved).

Feature: Semantic contact search and duplicate detection via native KNN
  As a PersonalFlow user building a contact knowledge graph,
  I want semantic search and duplicate detection to use native KNN via vec_entities
  So that I find contacts by meaning in milliseconds and duplicates are correctly
  identified, from the very first launch after the database migration.

  Background:
    Given the PersonalFlow database has run migration "20260520000000-create-vec-entities-table"
    And "vec_entities" is populated with embeddings for the following contacts:
      | name           | profile summary                          | is_current |
      | Alice Chen     | ML researcher, met at TechConf 2025      | 1          |
      | Bob Kumar      | seed investor, Series A specialist       | 1          |
      | Alice Zhang    | ML engineer, similar profile to Alice C. | 1          |
      | Charlie Davis  | former colleague, deleted                | 0          |
    And the sqlite-vec extension is loaded and vec_entities is in "ready" status

  # ── S37: service-availability no-go ─────────────────────────────────
  # contract-sketch.md §C3 · gherkin scenario fact
  Scenario: Vector search is available from first launch — no feature flag
    Given a fresh PersonalFlow install with the migration applied
    And no "ai.vector_search.enabled" setting exists in the database
    When the application initialises
    Then RepositoryManager exposes a non-null vectorRepository
    And calling searchSimilar with any 384-dim embedding returns an array without throwing

  # ── S13: soft-delete invariant (happy path + edges) ─────────────────
  # contract-sketch.md §A5 · gherkin scenario fact
  Scenario: Soft-deleted contacts never appear in semantic search results
    Given "Charlie Davis" has is_current = 0 in vec_entities
    When SemanticSearchService.semanticSearch is called with the embedding closest to "Charlie Davis"
    Then "Charlie Davis" does not appear in the returned results

  Scenario: Soft-deleted contacts never appear in duplicate-detection results
    Given "Charlie Davis" has is_current = 0 in vec_entities
    When DuplicateSearchService.findVectorDuplicates is called for "Alice Chen"
    Then "Charlie Davis" does not appear in the duplicate candidates

  Scenario: Restoring a soft-deleted contact makes it visible in KNN again
    Given "Charlie Davis" has is_current = 0 in vec_entities
    When "Charlie Davis" is restored (is_current set to 1)
    And SemanticSearchService.semanticSearch is called with the embedding closest to "Charlie Davis"
    Then "Charlie Davis" appears in the returned results

  # ── S11: FTS fallback on vector error ────────────────────────────────
  # contract-sketch.md §A3 (error path) · gherkin scenario fact
  Scenario: Semantic search falls through to FTS when the vector table is unavailable
    Given the vec-table-validator returns status "extension-unavailable"
    And vectorRepository is null
    When the user searches for "machine learning researcher"
    Then SemanticSearchService returns full-text search results
    And no error is surfaced to the caller
    And the result set is non-empty (FTS index is unaffected)

  Scenario: Semantic search falls through to FTS when searchSimilar throws KNN_QUERY_FAILED
    Given vectorRepository is instantiated but the next searchSimilar call throws KNN_QUERY_FAILED
    When SemanticSearchService.semanticSearch is called
    Then SemanticSearchService returns full-text search results
    And the error is not re-thrown to the caller

  # ── B4: cosine dedupe threshold ──────────────────────────────────────
  # contract-sketch.md §B4 (resolved: 0.954) · gherkin scenario fact
  Scenario: Contacts above the cosine similarity threshold are flagged as duplicates
    Given "Alice Chen" and "Alice Zhang" have cosine similarity 0.97
    When DuplicateSearchService.findVectorDuplicates is called for "Alice Chen"
    Then the pair ("Alice Chen", "Alice Zhang") appears in the duplicate candidates

  Scenario: Contacts below the cosine threshold are not flagged as duplicates
    Given "Alice Chen" and "Bob Kumar" have cosine similarity 0.72
    When DuplicateSearchService.findVectorDuplicates is called for "Alice Chen"
    Then the pair ("Alice Chen", "Bob Kumar") does not appear in the duplicate candidates

  Scenario: Pre-filter uses cosine distance conversion (not L2)
    Given the similarity threshold is 0.954
    When DuplicateSearchService computes the SQL pre-filter distance threshold
    Then the distance threshold is 0.092
    # Derivation: 2 * (1 - 0.954) = 0.092 (cosine formula, not 1/0.954 - 1 = L2 formula)

  # ── No-go: privacy (A8) ──────────────────────────────────────────────
  # contract-sketch.md §A8 · log scanner test
  Scenario: Semantic search emits only metadata to logs — no embedding bytes or entity IDs
    Given a semantic search is performed for the embedding of "Alice Chen"
    When the application log output is captured during the search
    Then the log contains no raw float32 bytes (no sequences matching "\x" or binary data)
    And the log contains no entity ID strings from the result set
    And the log contains exactly: result count, duration ms, path label

  # ── No-go: portability (frame §3) ────────────────────────────────────
  # contract-sketch.md (portability no-go) · encrypted-DB roundtrip
  Scenario: KNN results survive an exportToPlaintext round-trip
    Given the database has vec_entities populated with 4 embeddings
    When exportToPlaintext is called and the output is opened as a fresh database
    Then a KNN query for the "Alice Chen" embedding returns "Alice Chen" as the top result
    And the result set matches the pre-export top-3 baseline

  # ── No-go: accessibility (C4) ────────────────────────────────────────
  # contract-sketch.md §C4 · manual review gate
  Scenario: Dimension-mismatch banner is accessible and keyboard-dismissible
    Given the vec-table-validator returns status "dimension-mismatch"
    When the main application window renders
    Then a banner element with role="alert" is present in the DOM
    And pressing Escape dismisses the banner
    And focus returns to the previously focused element after dismissal
