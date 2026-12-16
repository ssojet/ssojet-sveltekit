import { page } from '$app/state'
import type { AuthState, SessionUser } from './core/types.js'

/** The key your root `+layout.server.ts` returns the auth state under. */
export const DATA_KEY = 'ssojet'

const SIGNED_OUT: AuthState = { user: null, csrfToken: null }

function isAuthState(value: unknown): value is AuthState {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  if (v.user === null) return v.csrfToken === null
  return typeof v.user === 'object' && typeof v.csrfToken === 'string'
}

/** The auth state in some page data, or signed out. */
export function authStateFrom(data: Record<string, unknown> | null | undefined): AuthState {
  const value = data?.[DATA_KEY]
  return isAuthState(value) ? value : SIGNED_OUT
}

/** The reactive view `getSSOJet()` returns. */
export interface SSOJetState {
  readonly user: SessionUser | null
  readonly csrfToken: string | null
  readonly isAuthenticated: boolean
}

/**
 * `{ user, csrfToken, isAuthenticated }` from `page.data.ssojet`, which your
 * root `+layout.server.ts` returns (`{ ssojet: await locals.ssojet.getAuthState() }`).
 * Signed out when it is missing. Read it in components; the values follow
 * navigation. Never contains a token.
 */
export function getSSOJet(): SSOJetState {
  return {
    get user() {
      return authStateFrom(page.data).user
    },
    get csrfToken() {
      return authStateFrom(page.data).csrfToken
    },
    get isAuthenticated() {
      return authStateFrom(page.data).user !== null
    },
  }
}
