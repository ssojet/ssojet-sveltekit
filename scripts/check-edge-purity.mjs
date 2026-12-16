#!/usr/bin/env node
// Two checks on dist/, after `pnpm build`:
// 1. SvelteKit apps also deploy to Cloudflare Workers, Deno and Vercel Edge,
//    so no file may import a Node built-in.
// 2. The client entry (dist/index.js) must never reach server code: walking
//    its relative imports (and those of the .svelte components) must not
//    arrive at dist/server/, @ssojet/server-js or $app/server.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'

const DIST = new URL('../dist/', import.meta.url).pathname
const NODE_BUILTINS = [
  /from\s*['"]node:[a-z_/]+['"]/g,
  /require\(\s*['"]node:[a-z_/]+['"]\s*\)/g,
  /from\s*['"](crypto|fs|path|http|https|stream|buffer|os|net|zlib|util)['"]/g,
]
const SERVER_ONLY = ['@ssojet/server-js', '$app/server']

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else if (/\.(js|mjs|cjs|svelte)$/.test(entry)) out.push(full)
  }
  return out
}

let failed = false
const fail = (message) => {
  console.error(`FAIL ${message}`)
  failed = true
}

if (!existsSync(DIST)) {
  console.error('FAIL: dist/ not found. Run the build first.')
  process.exit(1)
}

const files = walk(DIST)
for (const file of files) {
  const source = readFileSync(file, 'utf8')
  for (const pattern of NODE_BUILTINS) {
    for (const match of source.matchAll(pattern)) {
      fail(`${relative(DIST, file)}: forbidden Node import ${match[0]}`)
    }
  }
}

const IMPORT = /(?:import|export)\s*(?:[^'"]*?\sfrom\s*)?['"]([^'"]+)['"]/g
const seen = new Set()
const queue = [join(DIST, 'index.js')]
while (queue.length > 0) {
  const file = queue.pop()
  if (seen.has(file)) continue
  seen.add(file)
  if (relative(DIST, file).startsWith('server/'))
    fail(`client entry reaches ${relative(DIST, file)}`)
  for (const [, spec] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
    if (SERVER_ONLY.includes(spec)) fail(`client entry imports ${spec} in ${relative(DIST, file)}`)
    if (spec.startsWith('.')) queue.push(resolve(dirname(file), spec))
  }
}

if (failed) process.exit(1)
console.log(
  `OK: ${files.length} file(s) import no Node built-in; the client entry reaches ${seen.size} file(s), none server-only.`,
)
