// SPDX-License-Identifier: EUPL-1.2
/**
 * The Skill Pack: the one ordered file list both skill outputs are built from
 * (Story 92.2).
 *
 * - `renderSkillPackFiles` turns the rendered SKILL.md into the files of the
 *   skill folder, paths rooted at `use-personalflow/`.
 * - `installSkill` writes those files into a skills directory.
 * - `renderSkillPackZip` packs the same files into the ZIP that Claude
 *   Desktop's skill upload takes.
 *
 * Because both outputs read one list, the folder cannot drift from the ZIP.
 *
 * ## Why the ZIP is written by hand
 *
 * Claude's upload wants a folder-rooted archive (`use-personalflow/SKILL.md`;
 * a bare root `SKILL.md` is not recognised). The archive must also be
 * byte-identical on every machine, so a snapshot can pin it. A zip library's
 * deflate output can change between Node or zlib versions, so entries are
 * STORED (no compression) with a fixed DOS timestamp (1980-01-01 00:00) and a
 * fixed order. The format is then a local header and the data per entry, a
 * central directory and an end-of-central-directory record. Every size and
 * offset is counted in UTF-8 bytes, never string length: SKILL.md has
 * non-ASCII characters.
 */
import { crc32 } from 'node:zlib';

/** Folder that holds the skill, in the skills directory and in the ZIP. */
export const SKILL_DIR_NAME = 'use-personalflow';

/** File name of the Skill Pack ZIP (92.3 saves it for the upload step). */
export const SKILL_PACK_FILE_NAME = 'use-personalflow.zip';

/** One file of the skill folder: a `/`-separated path and its text. */
export interface SkillPackFile {
  path: string;
  content: string;
}

/** The skill folder as an ordered file list. */
export function renderSkillPackFiles(markdown: string): SkillPackFile[] {
  return [{ path: `${SKILL_DIR_NAME}/SKILL.md`, content: markdown }];
}

const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_HEADER_SIGNATURE = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;
const LOCAL_HEADER_SIZE = 30;
const CENTRAL_HEADER_SIZE = 46;
const END_OF_CENTRAL_DIRECTORY_SIZE = 22;
/** ZIP 2.0: the lowest version that knows directories. */
const VERSION_NEEDED = 20;
/** Made by Unix (high byte 3), spec version 2.0, so the modes below apply. */
const VERSION_MADE_BY = (3 << 8) | VERSION_NEEDED;
/** General-purpose flag bit 11: names are UTF-8. */
const FLAG_UTF8 = 0x0800;
const METHOD_STORED = 0;
/** DOS time 00:00:00. */
const DOS_TIME = 0;
/** DOS date 1980-01-01: (year - 1980) << 9 | month << 5 | day. */
const DOS_DATE = (0 << 9) | (1 << 5) | 1;
/** Unix mode in the high 16 bits; MS-DOS directory bit 0x10 for folders. */
const FILE_ATTRIBUTES = (0o100644 << 16) >>> 0;
const DIRECTORY_ATTRIBUTES = ((0o040755 << 16) | 0x10) >>> 0;

interface ZipEntry {
  name: Buffer;
  data: Buffer;
  crc: number;
  externalAttributes: number;
}

/** Every parent folder of the file paths, each once, in first-seen order. */
function directoriesOf(files: SkillPackFile[]): string[] {
  const directories: string[] = [];
  for (const file of files) {
    const parts = file.path.split('/');
    for (let depth = 1; depth < parts.length; depth++) {
      const directory = `${parts.slice(0, depth).join('/')}/`;
      if (!directories.includes(directory)) directories.push(directory);
    }
  }
  return directories;
}

function entriesOf(files: SkillPackFile[]): ZipEntry[] {
  const directoryEntries = directoriesOf(files).map((directory) => ({
    name: Buffer.from(directory, 'utf8'),
    data: Buffer.alloc(0),
    crc: 0,
    externalAttributes: DIRECTORY_ATTRIBUTES,
  }));
  const fileEntries = files.map((file) => {
    const data = Buffer.from(file.content, 'utf8');
    return {
      name: Buffer.from(file.path, 'utf8'),
      data,
      crc: crc32(data),
      externalAttributes: FILE_ATTRIBUTES,
    };
  });
  return [...directoryEntries, ...fileEntries];
}

function localHeader(entry: ZipEntry): Buffer {
  const header = Buffer.alloc(LOCAL_HEADER_SIZE);
  header.writeUInt32LE(LOCAL_HEADER_SIGNATURE, 0);
  header.writeUInt16LE(VERSION_NEEDED, 4);
  header.writeUInt16LE(FLAG_UTF8, 6);
  header.writeUInt16LE(METHOD_STORED, 8);
  header.writeUInt16LE(DOS_TIME, 10);
  header.writeUInt16LE(DOS_DATE, 12);
  header.writeUInt32LE(entry.crc, 14);
  header.writeUInt32LE(entry.data.length, 18); // compressed = size (STORED)
  header.writeUInt32LE(entry.data.length, 22);
  header.writeUInt16LE(entry.name.length, 26);
  header.writeUInt16LE(0, 28); // no extra field
  return header;
}

function centralHeader(entry: ZipEntry, localOffset: number): Buffer {
  const header = Buffer.alloc(CENTRAL_HEADER_SIZE);
  header.writeUInt32LE(CENTRAL_HEADER_SIGNATURE, 0);
  header.writeUInt16LE(VERSION_MADE_BY, 4);
  header.writeUInt16LE(VERSION_NEEDED, 6);
  header.writeUInt16LE(FLAG_UTF8, 8);
  header.writeUInt16LE(METHOD_STORED, 10);
  header.writeUInt16LE(DOS_TIME, 12);
  header.writeUInt16LE(DOS_DATE, 14);
  header.writeUInt32LE(entry.crc, 16);
  header.writeUInt32LE(entry.data.length, 20);
  header.writeUInt32LE(entry.data.length, 24);
  header.writeUInt16LE(entry.name.length, 28);
  // Extra field, comment, disk number and internal attributes stay 0.
  header.writeUInt32LE(entry.externalAttributes, 38);
  header.writeUInt32LE(localOffset, 42);
  return header;
}

function endOfCentralDirectory(
  entryCount: number,
  centralSize: number,
  centralOffset: number
): Buffer {
  const record = Buffer.alloc(END_OF_CENTRAL_DIRECTORY_SIZE);
  record.writeUInt32LE(END_OF_CENTRAL_DIRECTORY_SIGNATURE, 0);
  // Disk numbers stay 0: one disk.
  record.writeUInt16LE(entryCount, 8);
  record.writeUInt16LE(entryCount, 10);
  record.writeUInt32LE(centralSize, 12);
  record.writeUInt32LE(centralOffset, 16);
  // No archive comment.
  return record;
}

/**
 * The Skill Pack ZIP of `files`: a directory entry per folder, then the files
 * in list order, all STORED with a fixed timestamp. Same files, same bytes.
 */
export function renderSkillPackZip(files: SkillPackFile[]): Buffer {
  const entries = entriesOf(files);
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const header = localHeader(entry);
    centralParts.push(centralHeader(entry, offset), entry.name);
    localParts.push(header, entry.name, entry.data);
    offset += header.length + entry.name.length + entry.data.length;
  }

  const central = Buffer.concat(centralParts);
  return Buffer.concat([
    ...localParts,
    central,
    endOfCentralDirectory(entries.length, central.length, offset),
  ]);
}
