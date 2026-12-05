import type { FormatId } from './types';

/** The bench state a source replacement swaps out. */
export interface BenchSource {
  code: string;
  format: FormatId;
  codeLanguage: string;
}

/**
 * Whether the bench differs from the source it was opened or saved as. An
 * untouched starter, example or saved document is clean; changed text, a
 * changed format or (for the code format) a changed language is not.
 */
export function hasUnsavedSource(bench: BenchSource, origin: BenchSource): boolean {
  return (
    bench.code !== origin.code ||
    bench.format !== origin.format ||
    (bench.format === 'code' && bench.codeLanguage !== origin.codeLanguage)
  );
}

/**
 * A recovered draft is unsaved work even when its text still matches what was
 * loaded, so a replacement must ask before it overwrites that recovery.
 */
export function replacementAsks(bench: BenchSource, origin: BenchSource, recovered: boolean): boolean {
  return recovered || hasUnsavedSource(bench, origin);
}
