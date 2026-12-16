#!/usr/bin/env node
// Builds the SvelteKit test app in test/fixtures/app with the real `vite build`
// (or, with --sync, only generates its types with `svelte-kit sync`).
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const app = fileURLToPath(new URL('../test/fixtures/app/', import.meta.url))
const sync = process.argv.includes('--sync')
const bin = sync
  ? join(root, 'node_modules/@sveltejs/kit/svelte-kit.js')
  : join(root, 'node_modules/vite/bin/vite.js')

try {
  execFileSync(process.execPath, sync ? [bin, 'sync'] : [bin, 'build'], {
    cwd: app,
    stdio: 'pipe',
    encoding: 'utf8',
  })
} catch (err) {
  const { stderr, stdout } = err
  console.error(
    `${sync ? 'svelte-kit sync' : 'vite build'} failed:\n${stderr ?? ''}${stdout ?? ''}`,
  )
  process.exit(1)
}
