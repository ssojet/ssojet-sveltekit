# Contributing

Thanks for helping. This is a single-package repo (the root is the package).

## Setup

Requirements: Node.js 20.19 or newer and pnpm 10.24.0 (`corepack enable` picks it up from `packageManager`).

```bash
pnpm install --frozen-lockfile
pnpm check            # biome lint + format check
pnpm typecheck        # svelte-check on the package, then on the SvelteKit test app
pnpm test:coverage    # unit + component tests, and flow tests against a built SvelteKit app
pnpm build            # svelte-package into dist/
pnpm check:edge       # no Node built-ins; the client entry never reaches server code
pnpm check:package    # publint + attw
pnpm check:consumer   # packs, installs into a fresh SvelteKit app, builds and runs it
```

Run all of these before opening a pull request. CI runs them on Node 20, 22 and 24, and
runs the tests once more against SvelteKit 3.

## Layout

| Path | What |
|---|---|
| `src/lib/server/index.ts` | `@ssojet/sveltekit/server`: `createSSOJet()`, the `handle` hook, `requireUser()` |
| `src/lib/index.ts` | `@ssojet/sveltekit`: `<SignInButton>`, `<SignOutButton>`, `getSSOJet()` (no server code) |
| `src/lib/core/` | Framework-free core shared with the other SSOJet adapters: config, cookies, CSRF, `returnTo`, the `/auth/*` handler |
| `test/support/` | Mock OIDC provider (in-process HTTP server), a tiny cookie-jar browser, `$app/*` stubs |
| `test/fixtures/app/` | The SvelteKit app the flow tests build (`vite build`) and serve with SvelteKit's `Server` |

## Rules

- Changes go through pull requests against `main`.
- Use [Conventional Commits](https://www.conventionalcommits.org/): `feat:` (minor), `fix:` (patch), and `docs:`, `test:`, `chore:`, `ci:` (no release).
- Login logic lives in `@ssojet/server-js`. This package only adapts it to SvelteKit. Do not copy it here.
- The client entry must never import `@ssojet/server-js` or the server entry (`pnpm check:edge` enforces it).
- Never weaken the `returnTo` open-redirect guard or the logout CSRF check, and never return tokens from `/auth/session` or `getAuthState()`.
- Tests never touch the network: the mock provider stands in for SSOJet.
- Add tests for every behaviour change. Coverage thresholds are enforced.
- Do not commit secrets.

## Releases

release-please opens a Release PR from the commit history. Merging it tags the release and publishes to npm with provenance. Never publish from a laptop.
