// Throws if this module is ever imported into client code: it holds the
// session key and tokens. SvelteKit resolves `$app/server` on the server only.
import '$app/server'
import type { SessionData, SSOJetClient, UserClaims } from '@ssojet/server-js'
import { TokenError } from '@ssojet/server-js'
import { type Cookies, error, type RequestEvent, redirect } from '@sveltejs/kit'
import { toSessionUser } from '../core/claims.js'
import { type EnvRecord, getClient, isSecure } from '../core/config.js'
import {
  type CookieJar,
  type CookieOp,
  parseCookieHeader,
  planSessionWrite,
} from '../core/cookies.js'
import { csrfTokenFor } from '../core/csrf.js'
import {
  handleAuthRequest,
  isAuthPath,
  sessionFromJar,
  sessionFromRequest,
} from '../core/handler.js'
import { LOGIN_PATH } from '../core/paths.js'
import type { AuthState, SSOJetOptions } from '../core/types.js'

export type { SessionData, UserClaims } from '@ssojet/server-js'
export {
  CallbackError,
  ConfigError,
  SessionError,
  SSOJetError,
  TokenError,
} from '@ssojet/server-js'
export { claimEquals, claimIncludes } from '../core/claims.js'
export type { EnvRecord } from '../core/config.js'
export { safeReturnTo } from '../core/return-to.js'
export type { AuthState, SessionResponse, SessionUser, SSOJetOptions } from '../core/types.js'

/** Per-request helpers the handle puts on `event.locals.ssojet`. */
export interface SSOJetRequestHelpers {
  /**
   * The decrypted session, or null. It contains tokens: never return it from
   * a load function. Use `getAuthState()` for anything sent to the page.
   */
  getSession(): Promise<SessionData | null>
  /**
   * The browser-safe session for the root `+layout.server.ts`: the user (no
   * tokens) and the CSRF token `<SignOutButton>` posts. Return it as
   * `{ ssojet: await locals.ssojet.getAuthState() }`.
   */
  getAuthState(): Promise<AuthState>
  /**
   * A valid access token. An expiring token is refreshed and the new session
   * saved through `event.cookies`. Throws a 401 `error()` when signed out.
   */
  getAccessToken(): Promise<string>
}

/** What the SSOJet handle adds to `event.locals`. */
export interface SSOJetLocals {
  /** The verified ID-token claims of the signed-in user, or null. Server only. */
  user: UserClaims | null
  ssojet: SSOJetRequestHelpers
}

declare global {
  namespace App {
    interface Locals extends SSOJetLocals {}
  }
}

/**
 * A SvelteKit `handle` hook. Declared here, not imported, because SvelteKit 2
 * exports `Handle` from `@sveltejs/kit` and SvelteKit 3 from
 * `@sveltejs/kit/hooks`; this type is assignable to both.
 */
export type SSOJetHandle = (input: {
  event: RequestEvent
  resolve: (event: RequestEvent) => Response | Promise<Response>
}) => Promise<Response>

/** What `createSSOJet()` returns. */
export interface SSOJet {
  /**
   * The SvelteKit `handle` hook. Serves `/auth/login`, `/auth/callback`,
   * `/auth/session` and `POST /auth/logout`, and sets `locals.user` and
   * `locals.ssojet` for every other request. Compose it with `sequence()`.
   */
  handle: SSOJetHandle
  /** Serves any of the four routes for a Web Request (for example from a `+server.ts`). */
  handleAuth: (request: Request) => Promise<Response>
  /** The decrypted session carried by a request, or null. Contains tokens. */
  getSession: (request: Request) => Promise<SessionData | null>
  /** The underlying @ssojet/server-js client. */
  readonly client: SSOJetClient
}

const SIGNED_OUT: AuthState = { user: null, csrfToken: null }

function applyCookieOps(cookies: Cookies, ops: readonly CookieOp[]): void {
  for (const c of ops) {
    const attrs = { path: c.path, httpOnly: c.httpOnly, sameSite: c.sameSite, secure: c.secure }
    if (c.maxAge === 0) cookies.delete(c.name, attrs)
    else cookies.set(c.name, c.value, { ...attrs, maxAge: c.maxAge })
  }
}

/**
 * `redirect()` to a URL we built (SSOJet or the app's own origin). SvelteKit 3
 * refuses an external location unless its origin is allow-listed in a third
 * argument; SvelteKit 2 takes two arguments and ignores a third.
 */
const redirectTo = redirect as (
  status: number,
  location: string,
  options: { external: string[] },
) => never

function redirectToBuilt(status: number, location: string): never {
  return redirectTo(status, location, { external: [new URL(location).origin] })
}

/** Reads back the `Set-Cookie` values our own handler wrote (always our fixed format). */
function cookieOpsFrom(response: Response): CookieOp[] {
  return response.headers.getSetCookie().map((header) => {
    const [pair = '', ...attrs] = header.split('; ')
    const eq = pair.indexOf('=')
    const maxAge = attrs.find((a) => a.startsWith('Max-Age='))
    return {
      name: pair.slice(0, eq),
      value: decodeURIComponent(pair.slice(eq + 1)),
      maxAge: Number(maxAge?.slice('Max-Age='.length) ?? 0),
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: attrs.includes('Secure'),
    }
  })
}

function helpers(
  client: SSOJetClient,
  event: RequestEvent,
  jar: CookieJar,
  initial: SessionData | null,
): SSOJetRequestHelpers {
  let session = initial
  return {
    getSession: async () => session,

    async getAuthState() {
      if (!session) return SIGNED_OUT
      return {
        user: toSessionUser(session.user),
        csrfToken: await csrfTokenFor(session, client.config.sessionSecrets),
      }
    },

    async getAccessToken() {
      if (!session) error(401, 'unauthorized')
      let result: Awaited<ReturnType<SSOJetClient['getAccessToken']>>
      try {
        result = await client.getAccessToken(session)
      } catch (cause) {
        if (cause instanceof TokenError) error(401, 'unauthorized')
        throw cause
      }
      if (result.changed) {
        const ops = planSessionWrite(await client.sealSession(result.session), jar, {
          secure: isSecure(client),
          ttlSec: client.config.sessionTtlSec,
        })
        applyCookieOps(event.cookies, ops)
        session = result.session
      }
      return result.accessToken
    },
  }
}

/**
 * Creates the SSOJet integration. Options win; anything omitted is read from
 * `env` (default `process.env`; pass `env` from `$env/dynamic/private` on
 * runtimes without one): `SSOJET_DOMAIN`, `SSOJET_CLIENT_ID`,
 * `SSOJET_CLIENT_SECRET`, `APP_BASE_URL`, `SSOJET_SESSION_ENCRYPTION_KEY`.
 *
 * Throws a ConfigError at once when the configuration is missing or the
 * session key is shorter than 32 characters, so a misconfigured server fails
 * at startup rather than on the first login.
 *
 * ```ts
 * // src/hooks.server.ts
 * import { createSSOJet } from '@ssojet/sveltekit/server'
 * export const handle = createSSOJet().handle
 * ```
 */
export function createSSOJet(options: SSOJetOptions = {}, env?: EnvRecord): SSOJet {
  // Validate eagerly: fail fast.
  const client = getClient(options, env)
  const current = () => getClient(options, env)

  const handle: SSOJetHandle = async ({ event, resolve }) => {
    const c = current()
    if (isAuthPath(event.url.pathname)) {
      const response = await handleAuthRequest(c, event.request, options, event.url)
      const location = response.headers.get('location')
      if (event.isDataRequest && location !== null) {
        // A client-side navigation reached an auth route (an app route such as
        // [...rest] matched it). SvelteKit turns a redirect thrown here into
        // its JSON redirect and keeps cookies set through event.cookies, so
        // the browser leaves the app for SSOJet with the transaction cookie.
        applyCookieOps(event.cookies, cookieOpsFrom(response))
        redirectToBuilt(response.status, location)
      }
      return response
    }
    const jar = parseCookieHeader(event.request.headers.get('cookie'))
    const session = await sessionFromJar(c, jar)
    event.locals.user = session?.user ?? null
    event.locals.ssojet = helpers(c, event, jar, session)
    return resolve(event)
  }

  return {
    client,
    handle,
    handleAuth: (request) => handleAuthRequest(current(), request, options),
    getSession: (request) => sessionFromRequest(current(), request),
  }
}

export interface RequireUserOptions {
  /**
   * Where to come back to after login. A path on this app; anything else is
   * replaced by `/`. Default: the requested page's path and query.
   */
  returnTo?: string
}

/** The parts of a load or action event `requireUser()` reads. */
export interface RequireUserEvent {
  locals: object
  url: URL
}

/** The page a request is for, without the `?/action` names of form actions. */
export function pagePath(url: URL): string {
  const params = new URLSearchParams(url.search)
  for (const key of [...params.keys()]) if (key.startsWith('/')) params.delete(key)
  const search = params.toString()
  return `${url.pathname}${search ? `?${search}` : ''}`
}

/**
 * The signed-in user's claims, or a redirect to `/auth/login` that brings the
 * user back afterwards. Call it in every server load function and form action
 * that reads private data:
 *
 * ```ts
 * export const load = async (event) => {
 *   const user = requireUser(event)
 *   return { email: user.email }
 * }
 * ```
 */
export function requireUser(event: RequireUserEvent, options: RequireUserOptions = {}): UserClaims {
  const locals = event.locals as Partial<SSOJetLocals>
  if (locals.ssojet === undefined) {
    throw new Error(
      'requireUser() found no SSOJet session state: add the SSOJet handle to src/hooks.server.ts',
    )
  }
  if (locals.user) return locals.user
  const returnTo = options.returnTo ?? pagePath(event.url)
  // 303: from a form action the browser must follow with a GET.
  redirect(303, `${LOGIN_PATH}?returnTo=${encodeURIComponent(returnTo)}`)
}
