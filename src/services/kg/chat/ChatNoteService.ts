// SPDX-License-Identifier: EUPL-1.2
/**
 * ChatNoteService - Creates event notes from batch chat extraction
 *
 * Writes Obsidian-compatible markdown notes to {notesPath}/chat-events/{YYYY-MM-DD}-{slug}.md
 * with YAML frontmatter containing id, title, contacts, tags, and type.
 *
 * Part of Story 38-2: Event Notes + Tags + Batch Extraction
 */

import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import { dirname, resolve, sep } from 'path';
import yaml from 'js-yaml';
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { generateSlug } from '../NoteFileService';

/** ISO-8601 calendar date in YYYY-MM-DD form. */
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Ensure `candidate` does not escape the root `notesPath`. Blocks classic
 * path-traversal (`../`, absolute paths, null bytes) by resolving both
 * paths and asserting the candidate stays under the root. Returns the
 * resolved absolute path on success, null on violation.
 *
 * This is the last line of defense before any disk I/O against caller-
 * controlled path fragments (event_date, event_title slug, relativePath).
 */
function resolveWithinNotes(
  notesPath: string,
  candidate: string
): string | null {
  // Null bytes terminate paths on many filesystems — reject early.
  if (candidate.includes('\0')) return null;
  const rootAbs = resolve(notesPath);
  const candidateAbs = resolve(rootAbs, candidate);
  const rootWithSep = rootAbs.endsWith(sep) ? rootAbs : rootAbs + sep;
  if (candidateAbs !== rootAbs && !candidateAbs.startsWith(rootWithSep)) {
    return null;
  }
  return candidateAbs;
}

/** Parameters for creating a chat event note */
export interface EventNoteParams {
  event_title: string;
  event_date: string;
  contacts: Array<{ name: string; entity_id: string }>;
  tags: string[];
}

/** Result of creating an event note */
export interface EventNoteResult {
  relative_path: string;
  note_id: string;
}

/** Frontmatter structure for event notes */
interface EventNoteFrontmatter {
  id: string;
  title: string;
  createdAt: string;
  type: 'chat-event';
  tags: string[];
  contacts: Array<{ name: string; entityId: string }>;
}

export class ChatNoteService {
  private readonly notesPath: string;

  constructor(notesPath: string) {
    this.notesPath = notesPath;
  }

  /**
   * Create an event note from batch extraction data.
   * Writes to {notesPath}/chat-events/{YYYY-MM-DD}-{slug}.md
   */
  async createEventNote(
    params: EventNoteParams
  ): Promise<ServiceResult<EventNoteResult>> {
    try {
      // Validate event_date. The IPC layer also guards this, but validating
      // at the service boundary defends against callers that skip the schema
      // (tests, future service-to-service use, script tooling).
      if (!ISO_DATE_RE.test(params.event_date)) {
        return {
          success: false,
          error: 'event_date must match YYYY-MM-DD',
        };
      }

      const noteId = randomUUID();
      // Generate the slug from the (untrusted) title. generateSlug is
      // implemented to strip path separators and non-path-safe characters,
      // and falls back to 'untitled' for pathological inputs (all-
      // punctuation, empty string). The containment check below is still
      // the load-bearing defence against traversal.
      const slug = generateSlug(params.event_title);
      const filename = `${params.event_date}-${slug}.md`;
      const relativePath = `chat-events/${filename}`;

      // Containment check: resolve both sides and assert the target stays
      // under notesPath. Blocks `event_date = '../../../etc/passwd-x'`,
      // null-byte injection, and any pathological slug the sanitizer may
      // have missed.
      const absolutePath = resolveWithinNotes(this.notesPath, relativePath);
      if (!absolutePath) {
        return {
          success: false,
          error: 'event path escapes notes directory',
        };
      }

      // Ensure directory exists
      await fs.mkdir(dirname(absolutePath), { recursive: true });

      // Build frontmatter
      const frontmatter: EventNoteFrontmatter = {
        id: noteId,
        title: params.event_title,
        createdAt: new Date().toISOString(),
        type: 'chat-event',
        tags: params.tags,
        contacts: params.contacts.map((c) => ({
          name: c.name,
          entityId: c.entity_id,
        })),
      };

      // Build body with Obsidian-compatible wikilinks
      const contactLinks = params.contacts
        .map((c) => `[[${c.name}]]`)
        .join(', ');
      const body = [
        `# ${params.event_title}`,
        '',
        `**Date:** ${params.event_date}`,
        `**Contacts:** ${contactLinks}`,
        '',
        '---',
        '',
      ].join('\n');

      // Serialize
      const frontmatterYaml = yaml.dump(frontmatter, { lineWidth: -1 }).trim();
      const fileContent = `---\n${frontmatterYaml}\n---\n${body}`;

      await fs.writeFile(absolutePath, fileContent, 'utf-8');

      logger.debug('ChatNoteService: event note created', { relativePath });

      return {
        success: true,
        data: {
          relative_path: relativePath,
          note_id: noteId,
        },
      };
    } catch (error) {
      logger.error('ChatNoteService: failed to create event note', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to create event note',
      };
    }
  }

  /**
   * Append a contact reference to an existing event note.
   * Used by Story 38.3 for adding contacts to an existing note.
   */
  async appendContactToNote(
    relativePath: string,
    contact: { name: string; entity_id: string }
  ): Promise<ServiceResult<void>> {
    try {
      // Untrusted relativePath may come from caller state; enforce
      // containment to block path traversal via a forged session.
      const absolutePath = resolveWithinNotes(this.notesPath, relativePath);
      if (!absolutePath) {
        return {
          success: false,
          error: 'note path escapes notes directory',
        };
      }

      const existing = await fs.readFile(absolutePath, 'utf-8');

      // Find the Contacts line and append the new wikilink
      const contactsLinePattern = /(\*\*Contacts:\*\* .+)/;
      const matchedLine = contactsLinePattern.exec(existing);

      if (!matchedLine) {
        // P-12: fail loudly when the target line is missing. Previously
        // the handler silently returned success, leading to lost follow-up
        // contacts when a user edited the note format.
        return {
          success: false,
          error:
            'Contacts line not found in note — note format may have been edited',
        };
      }

      // Epic 38 review finding #28: idempotency — if the wikilink is
      // already on the Contacts line (e.g. a retry after a partial
      // crash), skip the body append so we don't accumulate duplicate
      // `[[Name]]` entries. Frontmatter already had its own de-dupe by
      // entity_id; this brings the body in line.
      const wikilink = `[[${contact.name}]]`;
      const contactsLine = matchedLine[1];
      const alreadyOnLine = contactsLine.includes(wikilink);

      // Finding #27: String.prototype.replace with a string replacement
      // argument interprets `$&`, `$1`, etc. in the replacement. A
      // contact name like `Foo$1Bar` would be silently mangled. Use a
      // function replacer so the replacement string is treated literally.
      const withBody = alreadyOnLine
        ? existing
        : existing.replace(contactsLine, () => `${contactsLine}, ${wikilink}`);
      const updated = syncContactsFrontmatter(withBody, contact);

      // P-11: write via a sibling temp file + atomic rename so a crash
      // or concurrent read never observes a half-written note. The
      // temp file sits on the same filesystem so rename is atomic on
      // POSIX. Clean up the temp on write error.
      //
      // Finding #29: append a uuid fragment so two concurrent appends
      // within the same ms from the same pid don't collide on the
      // temp path (the second write would truncate the first's temp,
      // corrupting the atomic-write invariant).
      const tempPath = `${absolutePath}.${process.pid}.${Date.now()}.${randomUUID().slice(0, 8)}.tmp`;
      try {
        await fs.writeFile(tempPath, updated, 'utf-8');
        await fs.rename(tempPath, absolutePath);
      } catch (writeError) {
        await fs.rm(tempPath, { force: true }).catch(() => {
          /* best-effort cleanup */
        });
        throw writeError;
      }

      logger.debug('ChatNoteService: contact appended to note', {
        relativePath,
        contact: contact.name,
      });

      return { success: true };
    } catch (error) {
      logger.error('ChatNoteService: failed to append contact to note', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to append contact to note',
      };
    }
  }
}

/**
 * P-13: update the YAML frontmatter `contacts:` array to include the
 * newly-appended contact. Keeps frontmatter + body consistent so
 * downstream consumers see the same list the Obsidian body renders.
 * If the frontmatter can't be parsed (user-edited into an unexpected
 * shape) we return the document unchanged — failing safe is preferable
 * to silently mangling a manually-edited note.
 */
function syncContactsFrontmatter(
  doc: string,
  contact: { name: string; entity_id: string }
): string {
  const fmPattern = /^---\n([\s\S]*?)\n---\n/;
  const fmMatch = fmPattern.exec(doc);
  if (!fmMatch) return doc;
  try {
    const parsed = yaml.load(fmMatch[1]) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') return doc;
    const contacts = Array.isArray(parsed.contacts) ? parsed.contacts : [];
    const alreadyPresent = contacts.some(
      (c) =>
        !!c &&
        typeof c === 'object' &&
        (c as { entityId?: string }).entityId === contact.entity_id
    );
    if (alreadyPresent) return doc;
    contacts.push({ name: contact.name, entityId: contact.entity_id });
    (parsed as Record<string, unknown>).contacts = contacts;
    const rebuilt = yaml.dump(parsed, { lineWidth: -1 }).trim();
    return `---\n${rebuilt}\n---\n${doc.slice(fmMatch[0].length)}`;
  } catch {
    return doc;
  }
}
