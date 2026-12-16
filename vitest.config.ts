import { fileURLToPath } from 'node:url'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [svelte()],
  resolve: {
    // Outside a SvelteKit app, test stubs stand in for $app/state (read by the
    // components) and $app/server (the server entry's client-import guard).
    alias: {
      '$app/state': fileURLToPath(new URL('./test/support/app-state.ts', import.meta.url)),
      '$app/server': fileURLToPath(new URL('./test/support/app-server.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    // Builds test/fixtures/app with `vite build` (SvelteKit) before the flow tests.
    globalSetup: ['test/global-setup.ts'],
    hookTimeout: 180_000,
    // Node loads the built test app as is, the way an adapter would: never
    // through Vitest's transform (which would resolve `svelte` differently).
    server: { deps: { external: [/\.svelte-kit\/output\//] } },
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      reporter: ['text', 'lcov'],
      thresholds: { lines: 95, statements: 95, functions: 95, branches: 90 },
    },
  },
})
