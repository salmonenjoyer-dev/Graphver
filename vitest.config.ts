import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
    // A handful of tests render real Mermaid diagrams in jsdom. They take a
    // couple of seconds alone and can pass five under a loaded machine, so the
    // ceiling is generous rather than tight; a hang still fails the run.
    testTimeout: 20_000,
  },
});
