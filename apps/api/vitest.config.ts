import { defineConfig } from 'vitest/config';

// `--mode live` (pnpm test:live) switches the live smoke tests on; without it no test reaches the internet.
export default defineConfig(({ mode }) => ({
  test: { setupFiles: ['./test/setup-env.ts'], testTimeout: 30_000, env: { LIVE_SMOKE: mode === 'live' ? '1' : '' } },
}));
