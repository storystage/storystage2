import { defineProject } from 'vitest/config';

// Each test runs the built tool as a program of its own; give a busy machine time.
export default defineProject({
  test: { name: 'asset-kit', testTimeout: 60_000 },
});
