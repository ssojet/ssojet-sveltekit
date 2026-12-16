#!/usr/bin/env node
// Installs the packed package into a fresh SvelteKit app (a copy of the test
// app, importing `@ssojet/sveltekit` from node_modules instead of the sources)
// and checks it as a consumer would use it:
//   1. svelte-check passes (App.Locals typed by the package, components typed);
//   2. `vite build` succeeds, and the client bundle holds no server code;
//   3. the built server starts and answers pages, /auth/session and requireUser.
// Never contacts SSOJet. Needs the network or a warm pnpm store. Run `pnpm build` first.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve('.')
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const dev = pkg.devDependencies
const work = mkdtempSync(join(tmpdir(), 'ssojet-sveltekit-consumer-'))
const run = (cmd, args, cwd = work) =>
  execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' })

let failed = false
function check(ok, label) {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`)
  failed ||= !ok
}

function filesUnder(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name))
}

try {
  run('pnpm', ['pack', '--pack-destination', work], root)
  const tarball = readdirSync(work).find((f) => f.endsWith('.tgz'))
  if (!tarball) throw new Error('pnpm pack produced no tarball')

  cpSync(join(root, 'test/fixtures/app/src'), join(work, 'src'), { recursive: true })
  // The test app imports the sources; a consumer imports the package.
  for (const file of filesUnder(join(work, 'src'))) {
    const source = readFileSync(file, 'utf8')
      .replace(/(\.\.\/)+src\/lib\/server\/index\.js/g, '@ssojet/sveltekit/server')
      .replace(/(\.\.\/)+src\/lib\/index\.js/g, '@ssojet/sveltekit')
    writeFileSync(file, source)
  }
  cpSync(join(root, 'test/fixtures/app/vite.config.ts'), join(work, 'vite.config.ts'))
  // SvelteKit 3 generates its tsconfig under $app/tsconfig; SvelteKit 2 under .svelte-kit/.
  const kitMajor = Number(
    JSON.parse(
      readFileSync(join(root, 'node_modules/@sveltejs/kit/package.json'), 'utf8'),
    ).version.split('.')[0],
  )
  if (kitMajor >= 3) {
    writeFileSync(
      join(work, 'tsconfig.json'),
      JSON.stringify({ extends: '$app/tsconfig', include: ['src', '*'] }),
    )
  } else {
    cpSync(join(root, 'test/fixtures/app/tsconfig.json'), join(work, 'tsconfig.json'))
  }
  writeFileSync(
    join(work, 'package.json'),
    JSON.stringify({
      name: 'consumer',
      private: true,
      type: 'module',
      dependencies: { '@ssojet/sveltekit': `file:./${tarball}` },
      devDependencies: {
        '@sveltejs/kit': dev['@sveltejs/kit'],
        '@sveltejs/vite-plugin-svelte': dev['@sveltejs/vite-plugin-svelte'],
        svelte: dev.svelte,
        'svelte-check': dev['svelte-check'],
        typescript: dev.typescript,
        vite: dev.vite,
      },
      packageManager: pkg.packageManager,
      pnpm: { onlyBuiltDependencies: ['esbuild'] },
    }),
  )
  run('pnpm', ['install', '--prefer-offline', '--ignore-workspace'])
  run('pnpm', ['exec', 'svelte-kit', 'sync'])

  try {
    run('pnpm', ['exec', 'svelte-check', '--fail-on-warnings'])
    check(true, 'svelte-check passes in the consumer app')
  } catch (err) {
    check(false, `svelte-check passes in the consumer app\n${err.stdout}${err.stderr}`)
  }

  run('pnpm', ['exec', 'vite', 'build'])
  check(true, 'vite build succeeds')

  const clientFiles = filesUnder(join(work, '.svelte-kit/output/client'))
  const leaked = clientFiles.filter((f) =>
    /ssojet-logout-csrf-v1|SSOJET_SESSION_ENCRYPTION_KEY|A256GCM/.test(readFileSync(f, 'utf8')),
  )
  check(leaked.length === 0, `client bundle holds no server code (${clientFiles.length} files)`)

  const out = join(work, '.svelte-kit/output/server')
  const probe = `
    const { Server } = await import(${JSON.stringify(pathToFileURL(join(out, 'index.js')).href)})
    const { manifest } = await import(${JSON.stringify(pathToFileURL(join(out, 'manifest.js')).href)})
    const server = new Server(manifest)
    await server.init({ env: process.env })
    const get = (p) => server.respond(new Request('https://myapp.test' + p), { getClientAddress: () => '127.0.0.1' })
    const home = await get('/')
    const session = await get('/auth/session')
    const protectedPage = await get('/protected')
    console.log(JSON.stringify({
      home: home.status,
      signIn: (await home.text()).includes('data-ssojet="sign-in"'),
      session: await session.json(),
      protected: [protectedPage.status, protectedPage.headers.get('location')],
    }))
  `
  const result = JSON.parse(
    execFileSync(process.execPath, ['--input-type=module', '-e', probe], {
      cwd: work,
      encoding: 'utf8',
      env: {
        ...process.env,
        SSOJET_DOMAIN: 'consumer-check.invalid',
        SSOJET_CLIENT_ID: 'client',
        SSOJET_CLIENT_SECRET: 'secret',
        APP_BASE_URL: 'https://myapp.test',
        SSOJET_SESSION_ENCRYPTION_KEY: 'consumer-check-only-key-0123456789abcdef',
      },
    }),
  )
  check(result.home === 200 && result.signIn, 'the built app renders <SignInButton>')
  check(
    JSON.stringify(result.session) === '{"isAuthenticated":false,"user":null}',
    'GET /auth/session answers signed out',
  )
  check(
    result.protected[0] === 303 && result.protected[1] === '/auth/login?returnTo=%2Fprotected',
    'requireUser redirects to /auth/login',
  )
} catch (err) {
  console.log(`FAIL ${err.message}\n${err.stdout ?? ''}${err.stderr ?? ''}`)
  failed = true
} finally {
  rmSync(work, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
