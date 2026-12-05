import { detectFormat } from './detect';
import { triggerDownload } from './export';
import { FORMATS, FORMAT_ORDER } from './formats';
import { guessLanguage } from './converters/code';
import type { FormatId } from './types';

/** The largest source this app will open or hand back; the share link uses the same ceiling. */
export const MAX_SOURCE_BYTES = 1024 * 1024;

/** A file the browser hands over, named so a test can stand in for a real `File`. */
export interface SourceFileInput {
  name: string;
  size: number;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

export interface OpenSourceOptions {
  /** An explicit choice beats the extension, which is only a hint. */
  format?: FormatId;
  /** What to use when neither the name nor the text suggests a format. */
  fallbackFormat?: FormatId;
  /** An explicit language for the code format. */
  codeLanguage?: string;
}

/** A successfully decoded local file, ready to replace the bench. */
export interface OpenedSource {
  /** The file name without its extension, used as the drawing name. */
  name: string;
  /** Exactly the text the file held, byte for byte after decoding. */
  source: string;
  format: FormatId;
  codeLanguage: string;
}

export type SourceFileFailure = 'oversized' | 'binary' | 'undecodable' | 'unreadable';

/** A refusal with a reason the caller can branch on and words a person can act on. */
export class SourceFileError extends Error {
  readonly reason: SourceFileFailure;

  constructor(reason: SourceFileFailure, message: string) {
    super(message);
    this.name = 'SourceFileError';
    this.reason = reason;
  }
}

const EXTENSION_FORMAT = new Map<string, FormatId>();
for (const format of FORMAT_ORDER) {
  for (const extension of FORMATS[format].extensions) {
    EXTENSION_FORMAT.set(extension.toLowerCase(), format);
  }
}

/** Every extension the studio can open, in format order. */
const SOURCE_FILE_EXTENSIONS = Array.from(EXTENSION_FORMAT.keys());

/** The format a file name hints at, or null when the name carries no known extension. */
export function formatForExtension(fileName: string): FormatId | null {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return null;
  return EXTENSION_FORMAT.get(fileName.slice(dot).toLowerCase()) ?? null;
}

const CODE_LANGUAGE_BY_EXTENSION: Record<string, string> = {
  '.java': 'java',
  '.ts': 'typescript',
  '.py': 'python',
  '.go': 'go',
  '.rs': 'rust',
  '.cs': 'csharp',
  '.kt': 'kotlin',
};

const EXTENSION_BY_CODE_LANGUAGE: Record<string, string> = {
  java: '.java',
  typescript: '.ts',
  python: '.py',
  go: '.go',
  rust: '.rs',
  csharp: '.cs',
  kotlin: '.kt',
  scala: '.scala',
};

/** The file name without its last extension; a dotfile keeps its name. */
export function fileStem(fileName: string): string {
  const name = fileName.trim().split(/[\\/]/).pop() ?? fileName.trim();
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

function cleanSourceName(raw: string): string {
  return raw
    .replace(/[^\w.-]+/g, '-')
    .replace(/^[.-]+/, '')
    .replace(/[.-]+$/, '');
}

/**
 * A download name for the source: the drawing name where it has one, with the
 * extension of the format the user actually chose. A mismatched extension is
 * swapped rather than stacked, so overriding a `.puml` file to Mermaid saves
 * `deploy.mmd`, not `deploy.puml.mmd`.
 */
export function sourceFileName(
  name: string | null | undefined,
  format: FormatId,
  codeLanguage = 'java',
): string {
  const definition = FORMATS[format];
  const codeExtensions =
    format === 'code'
      ? Array.from(new Set([...definition.extensions, ...Object.values(EXTENSION_BY_CODE_LANGUAGE)]))
      : definition.extensions;
  const extension =
    format === 'code'
      ? (EXTENSION_BY_CODE_LANGUAGE[codeLanguage] ?? definition.extensions[0])
      : definition.extensions[0];
  const cleaned = cleanSourceName(name?.trim() || `graphver-${format}`) || `graphver-${format}`;
  const lower = cleaned.toLowerCase();

  if (lower.endsWith(extension)) return cleaned;

  const known = format === 'code' ? codeExtensions : SOURCE_FILE_EXTENSIONS;
  const mismatched = known
    .filter((candidate) => lower.endsWith(candidate))
    .sort((left, right) => right.length - left.length)[0];
  if (mismatched) return `${cleaned.slice(0, -mismatched.length)}${extension}`;
  return `${cleaned}${extension}`;
}

/** UTF-8 bytes for source text; the inverse of decodeSource. */
export function encodeSource(source: string): Uint8Array {
  return new TextEncoder().encode(source);
}

function hasNullByte(bytes: Uint8Array): boolean {
  for (const byte of bytes) {
    if (byte === 0) return true;
  }
  return false;
}

/**
 * Strict UTF-8 decode. A NUL byte or a byte sequence UTF-8 cannot carry is
 * refused rather than silently replaced, so a binary file never reaches the
 * editor. A byte-order mark is kept: it is part of the source the user opened.
 */
export function decodeSource(bytes: Uint8Array): string {
  if (hasNullByte(bytes)) {
    throw new SourceFileError('binary', 'This file looks binary. Choose a UTF-8 text file.');
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new SourceFileError('undecodable', 'This file is not UTF-8 text. Choose a UTF-8 text file.');
  }
}

function resolveFormat(fileName: string, source: string, options: OpenSourceOptions): FormatId {
  if (options.format) return options.format;
  const hinted = formatForExtension(fileName);
  if (hinted) return hinted;
  return detectFormat(source)?.id ?? options.fallbackFormat ?? 'mermaid';
}

function resolveCodeLanguage(
  format: FormatId,
  fileName: string,
  source: string,
  options: OpenSourceOptions,
): string {
  if (format !== 'code') return 'java';
  if (options.codeLanguage) return options.codeLanguage;
  const dot = fileName.lastIndexOf('.');
  const hinted = dot >= 0 ? CODE_LANGUAGE_BY_EXTENSION[fileName.slice(dot).toLowerCase()] : undefined;
  return hinted ?? guessLanguage(source);
}

/**
 * Read a local file without touching the bench. Everything that can fail — the
 * size limit, binary bytes, invalid UTF-8 — fails here, before the replacement
 * guard is even asked, so a refused file can never change the editor.
 */
export async function readSourceFile(
  file: SourceFileInput,
  options: OpenSourceOptions = {},
): Promise<OpenedSource> {
  if (file.size > MAX_SOURCE_BYTES) {
    throw new SourceFileError('oversized', 'This file is larger than the 1 MB source limit.');
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new SourceFileError('unreadable', 'This file could not be read.');
  }

  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength > MAX_SOURCE_BYTES) {
    throw new SourceFileError('oversized', 'This file is larger than the 1 MB source limit.');
  }

  const source = decodeSource(bytes);
  const format = resolveFormat(file.name, source, options);
  return {
    name: fileStem(file.name) || `graphver-${format}`,
    source,
    format,
    codeLanguage: resolveCodeLanguage(format, file.name, source, options),
  };
}

/** The exact source as a downloadable text file, never the rendered drawing. */
export function sourceFileBlob(source: string): Blob {
  return new Blob([source], { type: 'text/plain;charset=utf-8' });
}

/** Hand the browser the source itself under the name and extension of the chosen format. */
export function downloadSourceFile(source: string, fileName: string): void {
  triggerDownload(sourceFileBlob(source), fileName);
}
