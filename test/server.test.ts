import { ConfigError, clearDiscoveryCache, clearJwksCache } from '@ssojet/server-js'
import { type Cookies, isHttpError, isRedirect, type RequestEvent } from '@sveltejs/kit'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { _resetClientCache } from '../src/lib/core/config'
import { createSSOJet, pagePath, requireUser } from '../src/lib/server/index'
import { installFetchRewrite } from './support/fetch-rewrite'
import {
  CLIENT_ID,
  CLIENT_SECRET,
  MOCK_DOMAIN,
  type MockOidc,
  SESSION_KEY,
  startMockOidc,
} from './support/mock-oidc'

const APP = 'https://myapp.com'
const ENV = {
  SSOJET_DOMAIN: MOCK_DOMAIN,
  SSOJET_CLIENT_ID: CLIENT_ID,
  SSOJET_CLIENT_SECRET: CLIENT_SECRET,
  APP_BASE_URL: APP,
  SSOJET_SESSION_ENCRYPTION_KEY: SESSION_KEY,
}

let idp: MockOidc
let restore: () => void
beforeAll(async () => {
  idp = await startMockOidc()
  restore = installFetchRewrite(idp.url)
})
afterAll(async () => {
  restore()
  await idp.close()
})
beforeEach(() => {
  idp.reset()
  clearDiscoveryCache()
  clearJwksCache()
  _resetClientCache()
})

interface CookieCall {
  op: 'set' | 'delete'
  name: string
  value?: string
  options: Record<string, unknown>
}

/** Just enough of a SvelteKit RequestEvent for the handle. */
function fakeEvent(path: string, init: RequestInit = {}, isDataRequest = false) {
  const calls: CookieCall[] = []
  const cookies = {
    set: (name: string, value: string, options: Record<string, unknown>) => {
      calls.push({ op: 'set', name, value, options })
    },
    delete: (name: string, options: Record<string, unknown>) => {
      calls.push({ op: 'delete', name, options })
    },
  } as unknown as Cookies
  const url = new URL(`${APP}${path}`)
  const event = {
    url,
    request: new Request(url, init),
    isDataRequest,
    cookies,
    locals: {} as App.Locals,
  } as unknown as RequestEvent
  return { event, calls }
}

const resolveOk = () => Promise.resolve(new Response('page'))

function cookiesFrom(res: Response): string {
  return res.headers
    .getSetCookie()
    .filter((c) => !/Max-Age=0/.test(c))
    .map((c) => c.split(';')[0])
    .join('; ')
}

async function signedIn(ssojet = createSSOJet({}, ENV)) {
  const login = await ssojet.handleAuth(new Request(`${APP}/auth/login`))
  const authorize = await fetch(login.headers.get('location') as string, { redirect: 'manual' })
  const cb = await ssojet.handleAuth(
    new Request(authorize.headers.get('location') as string, {
      headers: { cookie: cookiesFrom(login) },
    }),
  )
  return { ssojet, cookie: cookiesFrom(cb) }
}

/** Runs the handle for a page request and returns the event it prepared. */
async function pageEvent(ssojet: ReturnType<typeof createSSOJet>, cookie?: string, path = '/') {
  const fake = fakeEvent(path, cookie ? { headers: { cookie } } : {})
  await ssojet.handle({ event: fake.event, resolve: resolveOk })
  return fake
}

async function caught(fn: () => unknown): Promise<unknown> {
  try {
    await fn()
  } catch (err) {
    return err
  }
  throw new Error('expected a throw')
}

describe('createSSOJet', () => {
  it('fails fast on missing configuration', () => {
    expect(() => createSSOJet({}, {})).toThrow(ConfigError)
    expect(() => createSSOJet({}, {})).toThrow(/SSOJET_DOMAIN/)
  })

  it('fails fast on a short session key', () => {
    expect(() => createSSOJet({}, { ...ENV, SSOJET_SESSION_ENCRYPTION_KEY: 'short' })).toThrow(
      /at least 32 characters/,
    )
  })

  it('lets options win over the environment', () => {
    const ssojet = createSSOJet({ appBaseUrl: 'http://localhost:5173' }, ENV)
    expect(ssojet.client.config.appBaseUrl).toBe('http://localhost:5173')
  })

  it('reads process.env when no env is given', () => {
    const saved = { ...process.env }
    Object.assign(process.env, ENV)
    try {
      expect(createSSOJet().client.config.domain).toBe(MOCK_DOMAIN)
    } finally {
      for (const k of Object.keys(ENV)) delete process.env[k]
      Object.assign(process.env, saved)
    }
  })

  it('handleAuth and getSession work on plain Requests', async () => {
    const { ssojet, cookie } = await signedIn()
    const res = await ssojet.handleAuth(new Request(`${APP}/auth/session`))
    expect(await res.json()).toEqual({ isAuthenticated: false, user: null })
    const session = await ssojet.getSession(new Request(APP, { headers: { cookie } }))
    expect(session?.user.sub).toBe('user-1')
  })
})

describe('handle', () => {
  it('answers the auth routes itself, without resolving the page', async () => {
    const ssojet = createSSOJet({}, ENV)
    const { event } = fakeEvent('/auth/login/')
    let resolved = false
    const res = await ssojet.handle({
      event,
      resolve: () => {
        resolved = true
        return resolveOk()
      },
    })
    expect(resolved).toBe(false)
    expect(res.status).toBe(302)
    expect(res.headers.getSetCookie()[0]).toMatch(/^__ssojet_tx=/)
  })

  it('turns an auth redirect on a data request into a thrown redirect with cookies set', async () => {
    const ssojet = createSSOJet({}, ENV)
    const { event, calls } = fakeEvent('/auth/login?returnTo=%2Fx', {}, true)
    const err = await caught(() => ssojet.handle({ event, resolve: resolveOk }))
    expect(isRedirect(err)).toBe(true)
    if (!isRedirect(err)) return
    expect(err.status).toBe(302)
    expect(err.location).toMatch(/\/authorize\?/)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({
      op: 'set',
      name: '__ssojet_tx',
      options: { path: '/', httpOnly: true, sameSite: 'lax', secure: true, maxAge: 600 },
    })
    expect(calls[0]?.value).not.toMatch(/%/)
  })

  it('clears cookies through event.cookies.delete on a data-request logout', async () => {
    const { ssojet, cookie } = await signedIn()
    const { csrfToken } = await (await pageEvent(ssojet, cookie)).event.locals.ssojet.getAuthState()
    const { event, calls } = fakeEvent(
      '/auth/logout',
      {
        method: 'POST',
        headers: { cookie, origin: APP, 'x-ssojet-csrf': csrfToken as string },
      },
      true,
    )
    const err = await caught(() => ssojet.handle({ event, resolve: resolveOk }))
    expect(isRedirect(err) && err.status).toBe(303)
    expect(calls.map((c) => `${c.op}:${c.name}`)).toEqual([
      'delete:__ssojet_session',
      'delete:__ssojet_tx',
    ])
  })

  it('returns non-redirect auth answers to data requests as they are', async () => {
    const ssojet = createSSOJet({}, ENV)
    const { event } = fakeEvent('/auth/session', {}, true)
    const res = await ssojet.handle({ event, resolve: resolveOk })
    expect(await res.json()).toEqual({ isAuthenticated: false, user: null })
  })

  it('sets locals.user to null and resolves when signed out', async () => {
    const ssojet = createSSOJet({}, ENV)
    const { event } = await pageEvent(ssojet)
    expect(event.locals.user).toBeNull()
    expect(await event.locals.ssojet.getSession()).toBeNull()
    expect(await event.locals.ssojet.getAuthState()).toEqual({ user: null, csrfToken: null })
  })

  it('sets locals.user to the claims when signed in', async () => {
    const { ssojet, cookie } = await signedIn()
    const { event } = await pageEvent(ssojet, cookie)
    expect(event.locals.user).toMatchObject({ sub: 'user-1', email: 'ada@example.com' })
    expect((await event.locals.ssojet.getSession())?.accessToken).toMatch(/^at-/)
  })

  it('treats a tampered cookie as signed out', async () => {
    const { ssojet, cookie } = await signedIn()
    const { event } = await pageEvent(ssojet, `${cookie.slice(0, -4)}AAAA`)
    expect(event.locals.user).toBeNull()
  })
})

describe('locals.ssojet', () => {
  it('getAuthState is browser-safe and carries the CSRF token', async () => {
    const { ssojet, cookie } = await signedIn()
    const { event } = await pageEvent(ssojet, cookie)
    const state = await event.locals.ssojet.getAuthState()
    expect(state.user).toMatchObject({ sub: 'user-1', email: 'ada@example.com' })
    expect(state.csrfToken).toMatch(/^[\w-]{43}$/)
    expect(JSON.stringify(state)).not.toMatch(/at-|rt-|eyJ/)
  })

  it('getAccessToken throws a 401 error when signed out', async () => {
    const ssojet = createSSOJet({}, ENV)
    const { event } = await pageEvent(ssojet)
    const err = await caught(() => event.locals.ssojet.getAccessToken())
    expect(isHttpError(err, 401)).toBe(true)
  })

  it('getAccessToken returns a fresh token without writing cookies', async () => {
    const { ssojet, cookie } = await signedIn()
    const { event, calls } = await pageEvent(ssojet, cookie)
    expect(await event.locals.ssojet.getAccessToken()).toMatch(/^at-/)
    expect(calls).toEqual([])
  })

  it('getAccessToken refreshes, saves the session through event.cookies, and keeps it', async () => {
    idp.behaviour.accessTokenTtlSec = 5
    const { ssojet, cookie } = await signedIn()
    const { event, calls } = await pageEvent(ssojet, cookie)
    const first = await event.locals.ssojet.getAccessToken()
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({
      op: 'set',
      name: '__ssojet_session',
      options: { path: '/', httpOnly: true, sameSite: 'lax', secure: true, maxAge: 86400 },
    })
    expect((await event.locals.ssojet.getSession())?.accessToken).toBe(first)
    expect(idp.grants).toEqual(['authorization_code', 'refresh_token'])
  })

  it('getAccessToken throws 401 when the token cannot be refreshed', async () => {
    idp.behaviour.accessTokenTtlSec = 5
    const { ssojet, cookie } = await signedIn()
    // The refresh token is single use at the mock: spend it, then replay the old cookie.
    await (await pageEvent(ssojet, cookie)).event.locals.ssojet.getAccessToken()
    const { event } = await pageEvent(ssojet, cookie)
    const err = await caught(() => event.locals.ssojet.getAccessToken())
    expect(isHttpError(err, 401)).toBe(true)
  })

  it('getAccessToken lets other failures through', async () => {
    idp.behaviour.accessTokenTtlSec = 5
    const { ssojet, cookie } = await signedIn()
    const { event } = await pageEvent(ssojet, cookie)
    restore()
    restore = installFetchRewrite('http://127.0.0.1:1')
    clearDiscoveryCache()
    try {
      const err = await caught(() => event.locals.ssojet.getAccessToken())
      expect(isHttpError(err)).toBe(false)
    } finally {
      restore()
      restore = installFetchRewrite(idp.url)
    }
  })
})

describe('requireUser', () => {
  it('returns the user when signed in', async () => {
    const { ssojet, cookie } = await signedIn()
    const { event } = await pageEvent(ssojet, cookie, '/x')
    expect(requireUser(event).sub).toBe('user-1')
  })

  it('throws a 303 redirect to login with the page as returnTo', async () => {
    const ssojet = createSSOJet({}, ENV)
    const { event } = await pageEvent(ssojet, undefined, '/reports?year=2026&/save')
    const err = await caught(() => requireUser(event))
    expect(isRedirect(err)).toBe(true)
    if (!isRedirect(err)) return
    expect(err.status).toBe(303)
    expect(err.location).toBe('/auth/login?returnTo=%2Freports%3Fyear%3D2026')
  })

  it('uses an explicit returnTo', async () => {
    const ssojet = createSSOJet({}, ENV)
    const { event } = await pageEvent(ssojet, undefined, '/x')
    const err = await caught(() => requireUser(event, { returnTo: '/y' }))
    expect(isRedirect(err) && err.location).toBe('/auth/login?returnTo=%2Fy')
  })

  it('names the missing hook when the handle is not installed', async () => {
    const err = await caught(() => requireUser({ locals: {}, url: new URL(APP) }))
    expect(String(err)).toMatch(/add the SSOJet handle to src\/hooks\.server\.ts/)
  })
})

describe('pagePath', () => {
  it.each([
    ['/reports', '/reports'],
    ['/reports?y=1', '/reports?y=1'],
    ['/form?/save', '/form'],
    ['/form?y=1&/save', '/form?y=1'],
    ['/', '/'],
  ])('%s -> %s', (input, expected) => {
    expect(pagePath(new URL(`${APP}${input}`))).toBe(expected)
  })
})
