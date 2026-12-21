import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the built dist/ works from any sub-path (GitHub Pages, S3, etc.).
  base: './',
  server: {
    // Lets you open the dev server from a phone on the same network.
    // Note: phones need HTTPS for the microphone; see README.
    host: true,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
