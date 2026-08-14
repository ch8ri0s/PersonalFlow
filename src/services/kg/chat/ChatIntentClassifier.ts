// SPDX-License-Identifier: EUPL-1.2
/**
 * ChatIntentClassifier - Heuristic intent classification for chat messages
 *
 * Authoritative side of intent classification: the chat handler runs
 * this on every incoming message and returns `redirect_to` when it
 * disagrees with the renderer's initial channel pick.
 *
 * The implementation lives in the dependency-free shared module
 * (`src/shared/chat/intentClassifier.ts`) so this classifier and the
 * renderer's pre-submit hint can never drift (Epic 38 close-out;
 * replaces the previous mirrored copy).
 *
 * Part of Story 38-4: Enhanced LLM Modes + NL Queries
 */

export { classifyIntent } from '../../../shared/chat/intentClassifier';
