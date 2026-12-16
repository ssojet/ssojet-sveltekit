<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://ssojet.com/images/logo-white.png">
    <source media="(prefers-color-scheme: light)" srcset="https://ssojet.com/images/logo-black.png">
    <img alt="SSOJet" src="https://ssojet.com/images/logo-black.png" width="220">
  </picture>

# @ssojet/sveltekit

**SSOJet login for SvelteKit**

Add enterprise SSO (OpenID Connect) to a SvelteKit 2 app (Svelte 5): one `handle` hook, `locals.user`, `requireUser()` and two components.

<p>
  <a href="https://www.npmjs.com/package/@ssojet/sveltekit"><img src="https://img.shields.io/npm/v/%40ssojet%2Fsveltekit" alt="Release"></a>
  <a href="https://www.npmjs.com/package/@ssojet/sveltekit"><img src="https://img.shields.io/npm/dm/%40ssojet%2Fsveltekit" alt="Downloads"></a>
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT"></a>
</p>

<a href="https://ssojet.com/docs">Documentation</a> -
<a href="#features">Features</a> -
<a href="#quick-start">Getting Started</a> -
<a href="#api-reference">API Reference</a> -
<a href="#reporting-issues">Feedback</a>
</div>

---

`@ssojet/sveltekit` is a thin adapter over
[`@ssojet/server-js`](https://github.com/ssojet/ssojet-server-js), the SSOJet
OpenID Connect engine. It uses only Web `Request`/`Response` and Web Crypto, so it
runs on every SvelteKit adapter: Node, Cloudflare, Vercel, Netlify, Deno, Bun.

## Features

- The four standard routes from one `handle` hook: `GET /auth/login`, `GET /auth/callback`, `POST /auth/logout`, `GET /auth/session`. Composes with `sequence()`
- Authorization code flow with PKCE (S256), `state` and `nonce`, ID token verification (all in server-js)
- Encrypted `HttpOnly` cookie session. No token ever reaches the browser
- `locals.user` in every hook, load function, action and endpoint; `requireUser(event)` for load functions and form actions
- `<SignInButton>` and `<SignOutButton>` that work before hydration and without JavaScript
- CSRF-protected logout, open-redirect-safe `returnTo`, fail-fast configuration
- The server entry throws if it is ever imported into client code

## Requirements

- SvelteKit 2.12 or newer (SvelteKit 3 is tested in CI too), Svelte 5
- Node.js 20.19+ (or any runtime with Web Crypto)
- An SSOJet application (OIDC) with `${APP_BASE_URL}/auth/callback` registered as a redirect URI

## Quick Start

### 1. Install and configure

```bash
npm install @ssojet/sveltekit
```

```bash
# .env
SSOJET_DOMAIN=your-tenant.auth.ssojet.com
SSOJET_CLIENT_ID=...
SSOJET_CLIENT_SECRET=...
APP_BASE_URL=http://localhost:5173
# At least 32 characters. Generate one with: openssl rand -base64 32
SSOJET_SESSION_ENCRYPTION_KEY=...
```

The names are the same as in every other SSOJet server SDK.

### 2. Add the hook

```ts
// src/hooks.server.ts
import { createSSOJet } from '@ssojet/sveltekit/server'

// Throws at startup, naming what is missing, if the configuration is incomplete.
export const handle = createSSOJet().handle
```

With other hooks, put SSOJet first so they see `locals.user`:

```ts
import { sequence } from '@sveltejs/kit/hooks'
export const handle = sequence(createSSOJet().handle, myOtherHandle)
```

`createSSOJet()` reads `process.env`. On adapters without it (Cloudflare), pass SvelteKit's
environment: `import { env } from '$env/dynamic/private'` then `createSSOJet({}, env)`.

Importing `@ssojet/sveltekit/server` also types `locals.user` and `locals.ssojet`: nothing to
add to `src/app.d.ts`.

### 3. Share the session with the UI

```ts
// src/routes/+layout.server.ts
export const load = async ({ locals }) => ({
  ssojet: await locals.ssojet.getAuthState(), // user (no tokens) + CSRF token
})
```

The components read `page.data.ssojet`, so use that key.

### 4. Protect pages and actions, sign in or out

```ts
// src/routes/dashboard/+page.server.ts
import { requireUser } from '@ssojet/sveltekit/server'

export const load = async (event) => {
  const user = requireUser(event) // redirects to login when signed out
  return { email: String(user.email) }
}

export const actions = {
  save: async (event) => {
    const user = requireUser(event)
    // ...
  },
}
```

```svelte
<!-- src/routes/+page.svelte -->
<script lang="ts">
  import { getSSOJet, SignInButton, SignOutButton } from '@ssojet/sveltekit'

  const auth = getSSOJet()
</script>

{#if auth.user}
  <p>Hello {auth.user.name}</p>
  <SignOutButton />
{:else}
  <SignInButton returnTo="/dashboard" />
{/if}
```

## How it works

```
Browser -> /auth/login -> SSOJet (your IdP) -> /auth/callback -> encrypted cookie -> locals.user
```

1. `GET /auth/login?returnTo=/x` stores a short-lived encrypted transaction cookie (state, nonce, PKCE verifier) and redirects to SSOJet.
2. SSOJet redirects to `/auth/callback`. The state is checked, the code exchanged, the ID token verified (signature, issuer, audience, expiry, nonce), and the session sealed into an `HttpOnly` cookie.
3. For every other request the hook decrypts the cookie into `locals.user`. `requireUser()` throws a `303` redirect to `/auth/login` that returns to the page; on a client-side navigation SvelteKit follows it like any load redirect.
4. `<SignOutButton>` posts a native form with a CSRF token to `/auth/logout`, which clears the cookies and redirects.

## API Reference

### Server entry: `@ssojet/sveltekit/server`

| Export | Description |
|---|---|
| `createSSOJet(options?, env?)` | Returns `{ handle, handleAuth(request), getSession(request), client }` |
| `requireUser(event, { returnTo? })` | The user's claims, or throws a `303` redirect to `/auth/login?returnTo=<this page>`. For `+page.server.ts`, `+layout.server.ts`, form actions and `+server.ts` |
| `locals.user` | Verified ID-token claims, or `null`. Server only |
| `locals.ssojet.getAuthState()` | `{ user, csrfToken }`, browser-safe, for the root `+layout.server.ts` |
| `locals.ssojet.getAccessToken()` | A valid access token. Refreshes an expiring one and saves the new session through `event.cookies`. Throws `error(401)` when signed out |
| `locals.ssojet.getSession()` | Full session or `null`. Contains tokens: never return it from a load function |

Also exported: `claimEquals(user, claim, value)`, `claimIncludes(user, claim, ...values)`,
`safeReturnTo(value)`, the types `SSOJetLocals`, `SSOJetOptions`, `AuthState`, `SessionUser`,
and the error classes `SSOJetError`, `ConfigError`, `CallbackError`, `SessionError`, `TokenError`.

### Client entry: `@ssojet/sveltekit`

Never imports server code or `@ssojet/server-js`.

| Export | Description |
|---|---|
| `getSSOJet()` | `{ user, csrfToken, isAuthenticated }` from `page.data.ssojet`; follows navigation |
| `<SignInButton>` | `<a href="/auth/login?..." data-sveltekit-reload>`. Props: `returnTo` (default: current page), `connectionId`, `loginHint`, `params`, plus any anchor attribute; content via children |
| `<SignOutButton>` | Native `<form method="post" action="/auth/logout">` with the CSRF token. Props: `returnTo` (default `/`), `csrfToken` (default: from page data), plus any button attribute |
| `loginUrl(options)` | The `/auth/login?...` URL, for your own links (add `data-sveltekit-reload`) |
| `authStateFrom(data)` | The auth state in some page data, or signed out |

### Routes

| Route | Description |
|---|---|
| `GET /auth/login` | Starts a login. Query: `returnTo`, plus any `forwardLoginParams` |
| `GET /auth/callback` | Finishes it. Any failure answers `400 {"error":"authentication_failed"}` (500 when SSOJet is unreachable); IdP error text is never echoed |
| `POST /auth/logout` | Form fields `csrf_token` and `returnTo` (or the `x-ssojet-csrf` header). `303` to `returnTo` |
| `GET /auth/session` | Always `200` JSON, never cached, never tokens: `{ isAuthenticated, user, expiresAt, csrfToken }` |

Other `/auth/*` paths are left to your app.

### Options

`createSSOJet(options, env = process.env)`. Options win over the environment.

| Option | Environment variable | |
|---|---|---|
| `domain` | `SSOJET_DOMAIN` | Tenant host |
| `clientId` | `SSOJET_CLIENT_ID` | |
| `clientSecret` | `SSOJET_CLIENT_SECRET` | |
| `appBaseUrl` | `APP_BASE_URL` | Public origin. The callback is `${APP_BASE_URL}/auth/callback` |
| `sessionSecrets` (array: first encrypts, all decrypt) | `SSOJET_SESSION_ENCRYPTION_KEY` | At least 32 characters |
| `issuer` | `SSOJET_ISSUER` | Only when your tokens' `iss` differs from `https://<domain>/` |
| `scope` | | Default `openid profile email offline_access` |
| `authorizationParams` | | Static parameters for every login |
| `forwardLoginParams` | | `/auth/login` query parameters copied to SSOJet. Default none |
| `sessionTtlSec`, `clockToleranceSec` | | Default one day, 60 s |

## Per-customer login

SSOJet routes a login with `connection_id` (one customer's identity provider) or
`login_hint` (the user's email; routed by domain). Allow-list them:

```ts
export const handle = createSSOJet({ forwardLoginParams: ['connection_id', 'login_hint'] }).handle
```

```svelte
<SignInButton loginHint="ada@acme.com">Continue with SSO</SignInButton>
<SignInButton connectionId="YOUR_CONNECTION_ID">Sign in with Acme</SignInButton>
```

Only list parameters you are happy for any visitor to set.

## Security notes

- Logout is a `POST` with a CSRF token: a third-party page cannot sign your users out.
  The token is an HMAC of the session's subject and login nonce under your session key,
  so it changes with every login and needs no storage. Cross-site posts are refused by
  `Origin` (SvelteKit's own `csrf.checkOrigin` first, then this package) before the token is checked.
- Cookies are `__ssojet_session` (chunked as `__ssojet_session.N` when large) and
  `__ssojet_tx` (10 minutes), all `HttpOnly; SameSite=Lax; Path=/`, plus `Secure` on https.
- Call `requireUser()` in every server load function and action that reads private data.
  SvelteKit runs load functions in parallel: a check in `+layout.server.ts` does not protect
  a page's own load. Universal `+page.ts` loads cannot see the session; keep private data in
  `+page.server.ts`.
- Never return `locals.user` or `getSession()` wholesale from a load function: return the
  fields you need, or `getAuthState()`.
- Pages rendered for a signed-in user are personal. Do not let a CDN cache them publicly.
- `<SignInButton>` uses `data-sveltekit-reload` and turns preloading off, so hovering it never
  starts a login. If an app route (such as a root `[...rest]`) also matches `/auth/login`, a
  client-side navigation there still works: the hook answers SvelteKit's data request with a
  redirect to SSOJet.
- The routes must live at `/auth/*` and `APP_BASE_URL` must be an origin (`paths.base` is not
  supported yet).

## Prerendering

SvelteKit loads `hooks.server.ts` while it prerenders, so `createSSOJet()` needs its
configuration at build time too if any page is prerendered. Signed-in content cannot be
prerendered.

## Logout

SSOJet does not advertise an `end_session_endpoint` today, so `/auth/logout` clears the
cookies and redirects to `returnTo`; the SSOJet session survives. Once SSOJet adds the
endpoint, full RP-initiated logout (with `id_token_hint`) starts working with no change here.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Missing SSOJet configuration: ...` at startup | Set the named environment variables, or pass `env` |
| `Each session secret must be at least 32 characters` | Use `openssl rand -base64 32` |
| `requireUser() found no SSOJet session state` | Add `createSSOJet().handle` to `src/hooks.server.ts` |
| Callback returns `{"error":"authentication_failed"}` | Cookies blocked, login expired, or wrong callback URL. Check `${APP_BASE_URL}/auth/callback` is registered |
| Logout answers 403 | Post `csrf_token` from `getAuthState()` from the same origin. Return `{ ssojet: ... }` from the root `+layout.server.ts` |
| `<SignOutButton>` posts an empty token | The root layout does not return `ssojet`, or returns it under another key |

## Related SDKs

[`@ssojet/server-js`](https://github.com/ssojet/ssojet-server-js) (core),
[`@ssojet/svelte`](https://github.com/ssojet/ssojet-svelte) (Svelte SPA against any SSOJet backend),
[`@ssojet/nextjs`](https://github.com/ssojet/ssojet-nextjs),
[`@ssojet/nuxt`](https://github.com/ssojet/ssojet-nuxt),
[`@ssojet/react-router`](https://github.com/ssojet/ssojet-react-router).

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). Releases are automated with release-please.

## Reporting issues

Open an issue at <https://github.com/ssojet/ssojet-sveltekit/issues>. For security problems
see [SECURITY.md](./SECURITY.md) and do not file a public issue.

## License

MIT
