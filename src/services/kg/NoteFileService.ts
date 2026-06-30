/**
 * NoteFileService
 *
 * Manages note markdown files on disk. Each note is an individual `.md` file
 * with Obsidian-compatible YAML frontmatter. The KG entity stores only
 * a `file_path` reference; content lives exclusively on disk.
 *
 * File layout: {notesDir}/{EntityType}/{EntityName}/{slug-title}.md
 *
 * Story 17.1
 */
import { promises as fs } from 'node:fs';
import { join, dirname, basename, extname } from 'node:path';
import * as yaml from 'js-yaml';
import { logger } from '../../utils/logger';

export interface NoteFileMetadata {
  id: string;
  entityId: string;
  entityType: string;
  entityName: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  format: 'plain' | 'markdown';
  tags: string[];
}

export interface NoteFile {
  metadata: NoteFileMetadata;
  content: string;
  filePath: string;
  absolutePath: string;
}

/**
 * Sanitize a string for use as a filesystem directory/path segment.
 * Strips characters illegal on Windows/macOS/Linux: / \ : * ? " < > |
 * Preserves spaces and unicode for human-readable folder names.
 * Trims trailing dots/spaces (Windows restriction), max 100 chars.
 */
export function sanitizePathSegment(name: string): string {
  return (
    name
      .replace(/[/\\:*?"<>|]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .substring(0, 100)
      .replace(/[. ]+$/, '') || 'Unknown'
  );
}

/**
 * Convert a title string to a URL/filename-safe slug.
 * Lowercase, hyphens for spaces, strip special chars, max 80 chars.
 */
export function generateSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .substring(0, 80)
      .replace(/^-|-$/g, '') || 'untitled'
  );
}

/**
 * Build frontmatter + content into a complete markdown file string.
 * Uses js-yaml v4 `yaml.dump` directly (gray-matter internally uses
 * the removed `yaml.safeDump` from js-yaml v3, which throws in v4).
 */
function serializeNoteFile(
  metadata: NoteFileMetadata,
  content: string
): string {
  const frontmatter = yaml.dump(metadata, { lineWidth: -1 }).trim();
  return `---\n${frontmatter}\n---\n${content}`;
}

/**
 * Parse a markdown file string into frontmatter metadata + content body.
 * Manually extracts YAML frontmatter block to avoid gray-matter dependency.
 */
function parseNoteFile(
  fileContent: string,
  relativePath: string
): { metadata: Partial<NoteFileMetadata>; content: string } {
  try {
    const match = fileContent.match(
      /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/
    );
    if (!match) {
      return { metadata: {}, content: fileContent };
    }
    const data = yaml.load(match[1]) as Partial<NoteFileMetadata>;
    return {
      metadata: data || {},
      content: match[2],
    };
  } catch {
    logger.warn(
      'Failed to parse frontmatter, treating entire file as content',
      {
        filePath: relativePath,
      }
    );
    return { metadata: {}, content: fileContent };
  }
}

export class NoteFileService {
  private notesDir: string;

  constructor(notesDir: string) {
    this.notesDir = notesDir;
  }

  /** Resolve a relative path to an absolute path under notesDir. */
  getAbsolutePath(relativePath: string): string {
    return join(this.notesDir, relativePath);
  }

  /** Current notes directory. */
  getNotesDir(): string {
    return this.notesDir;
  }

  /** Update the notes directory (e.g., from settings change). */
  updateNotesDir(newDir: string): void {
    this.notesDir = newDir;
  }

  /**
   * Find a unique filename by appending -1, -2, etc. if needed.
   */
  async resolveDedup(dir: string, baseSlug: string): Promise<string> {
    const absDir = join(this.notesDir, dir);
    const target = join(absDir, `${baseSlug}.md`);

    try {
      await fs.access(target);
    } catch {
      // File doesn't exist — slug is available
      return baseSlug;
    }

    // File exists, try suffixes
    for (let i = 1; i <= 99; i++) {
      const suffixed = `${baseSlug}-${i}`;
      const suffixedTarget = join(absDir, `${suffixed}.md`);
      try {
        await fs.access(suffixedTarget);
      } catch {
        return suffixed;
      }
    }

    throw new Error(
      `Cannot find unique filename for slug "${baseSlug}" in ${dir}`
    );
  }

  /**
   * Write a new note file to disk.
   * Creates the entity-type/entity-name subdirectory if needed.
   * Returns the relative file path (e.g., "Contact/John Doe/meeting-notes.md").
   */
  async writeNote(
    metadata: NoteFileMetadata,
    content: string
  ): Promise<string> {
    const entityFolder = sanitizePathSegment(metadata.entityName || 'Unknown');
    const dir = `${metadata.entityType}/${entityFolder}`;
    const slug = generateSlug(metadata.title || 'untitled');
    const uniqueSlug = await this.resolveDedup(dir, slug);
    const relativePath = `${dir}/${uniqueSlug}.md`;
    const absPath = this.getAbsolutePath(relativePath);

    // Ensure directory exists
    await fs.mkdir(dirname(absPath), { recursive: true });

    const fileContent = serializeNoteFile(metadata, content);
    await fs.writeFile(absPath, fileContent, 'utf-8');

    logger.debug('Note file written', { relativePath });
    return relativePath;
  }

  /**
   * Read a note file from disk.
   * Parses frontmatter and returns metadata + content separately.
   */
  async readNote(relativePath: string): Promise<NoteFile> {
    const absPath = this.getAbsolutePath(relativePath);
    const raw = await fs.readFile(absPath, 'utf-8');
    const { metadata, content } = parseNoteFile(raw, relativePath);

    return {
      metadata: {
        id: '',
        entityId: '',
        entityType: '',
        entityName: '',
        title: '',
        createdAt: '',
        updatedAt: '',
        format: 'markdown',
        tags: [],
        ...metadata,
      },
      content,
      filePath: relativePath,
      absolutePath: absPath,
    };
  }

  /**
   * Update an existing note file on disk.
   * If the title changed, renames the file to match the new slug.
   * Returns the (possibly new) relative path.
   */
  async updateNote(
    relativePath: string,
    metadataUpdates: Partial<NoteFileMetadata>,
    newContent?: string
  ): Promise<string> {
    const existing = await this.readNote(relativePath);
    const updatedMeta: NoteFileMetadata = {
      ...existing.metadata,
      ...metadataUpdates,
      updatedAt: new Date().toISOString(),
    };
    const content = newContent !== undefined ? newContent : existing.content;

    // Check if title changed → rename file
    const oldSlug = basename(relativePath, extname(relativePath));
    const newSlug = generateSlug(updatedMeta.title || 'untitled');
    let finalPath = relativePath;

    if (newSlug !== oldSlug) {
      const dir = dirname(relativePath);
      const uniqueSlug = await this.resolveDedup(dir, newSlug);
      finalPath = `${dir}/${uniqueSlug}.md`;

      // Rename (move) file
      const oldAbs = this.getAbsolutePath(relativePath);
      const newAbs = this.getAbsolutePath(finalPath);
      await fs.rename(oldAbs, newAbs);
      logger.debug('Note file renamed', { from: relativePath, to: finalPath });
    }

    // Write updated content
    const fileContent = serializeNoteFile(updatedMeta, content);
    await fs.writeFile(this.getAbsolutePath(finalPath), fileContent, 'utf-8');

    return finalPath;
  }

  /**
   * Delete a note file from disk.
   */
  async deleteNote(relativePath: string): Promise<void> {
    const absPath = this.getAbsolutePath(relativePath);
    try {
      await fs.unlink(absPath);
      logger.debug('Note file deleted', { relativePath });
    } catch (err: any) {
      if (err.code === 'ENOENT') {
        logger.warn('Note file already missing', { relativePath });
        return;
      }
      throw err;
    }
  }

  /**
   * Replace exact text in a note file's content body (not frontmatter).
   * Used for backlink rename propagation.
   */
  async replaceInFile(
    relativePath: string,
    oldText: string,
    newText: string
  ): Promise<boolean> {
    const existing = await this.readNote(relativePath);
    if (!existing.content.includes(oldText)) return false;

    const updatedContent = existing.content.split(oldText).join(newText);
    const updatedMeta: NoteFileMetadata = {
      ...existing.metadata,
      updatedAt: new Date().toISOString(),
    };

    const fileContent = serializeNoteFile(updatedMeta, updatedContent);
    await fs.writeFile(
      this.getAbsolutePath(relativePath),
      fileContent,
      'utf-8'
    );
    return true;
  }

  /**
   * Update a single frontmatter field without touching content.
   */
  async updateFrontmatterField(
    relativePath: string,
    field: string,
    value: string
  ): Promise<void> {
    const existing = await this.readNote(relativePath);
    const updatedMeta: NoteFileMetadata = {
      ...existing.metadata,
      [field]: value,
      updatedAt: new Date().toISOString(),
    };

    const fileContent = serializeNoteFile(updatedMeta, existing.content);
    await fs.writeFile(
      this.getAbsolutePath(relativePath),
      fileContent,
      'utf-8'
    );
  }

  /**
   * Migrate a legacy note (content in DB) to a disk file.
   * Same as writeNote, but used explicitly for migration context.
   */
  async migrateFromDB(
    metadata: NoteFileMetadata,
    content: string
  ): Promise<string> {
    return this.writeNote(metadata, content);
  }
}
