/**
 * Extra setup loaded ONLY by vitest.stryker.config.ts (mutation testing).
 *
 * Pins fast-check's global seed so property tests kill the exact same
 * mutants on every run — a quality GATE must be deterministic, and a
 * randomly-seeded property suite would make the mutation score wobble
 * between runs. Normal unit runs (vitest.config.ts) keep random seeds for
 * broader input exploration over time.
 */
import fc from 'fast-check';

fc.configureGlobal({ seed: 20260610 });
