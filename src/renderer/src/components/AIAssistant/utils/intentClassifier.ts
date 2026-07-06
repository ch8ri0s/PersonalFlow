// SPDX-License-Identifier: EUPL-1.2
/**
 * Intent classifier for chat messages (renderer-side UX hint only).
 *
 * IG-1 note: this classifier is **not** authoritative. The backend
 * (`src/services/kg/chat/ChatIntentClassifier.ts`) re-classifies every
 * incoming message and returns `redirect_to: 'query'|'write'` when it
 * disagrees with the renderer's initial channel choice. Consumers MUST
 * handle that redirect rather than treating this file's output as
 * final. Use this only for:
 *   - pre-submit UX (badges, placeholders, input-hint styling)
 *   - initial channel pick to minimise a round-trip on the happy path
 *
 * The implementation lives in the dependency-free shared module so the
 * renderer hint and the authoritative backend classifier can never
 * drift (Epic 38 close-out; replaces the previous mirrored copy).
 *
 * Part of Story 38-4: Enhanced LLM Modes + NL Queries
 */

export { classifyIntent } from '../../../../../shared/chat/intentClassifier';
