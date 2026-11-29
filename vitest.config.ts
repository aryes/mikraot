import { defineConfig } from 'vitest/config';

// Unit tests cover plain TypeScript modules, so they don't need Astro's Cloudflare/workerd setup
// (src/server/auth-linking.test.ts starts a local D1 of its own, with wrangler's getPlatformProxy).
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
  },
});
