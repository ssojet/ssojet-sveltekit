// Server-side rendering of the client entry with svelte/server. `$app/state`
// is the stub in test/support/app-state.ts (see vitest.config.ts).
import { type Component, createRawSnippet } from 'svelte'
import { render } from 'svelte/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { authStateFrom, loginUrl, SignInButton, SignOutButton } from '../src/lib/index'
import { clientReturnTo } from '../src/lib/url'
import Probe from './fixtures/components/Probe.svelte'
import { setPage } from './support/app-state'

const SIGNED_IN = {
  ssojet: {
    user: { sub: 'user-1', email: 'ada@example.com', name: 'Ada', claims: {} },
    csrfToken: 'tok-123',
  },
}

// biome-ignore lint/suspicious/noExplicitAny: components with differing props
function html(component: Component<any>, props: Record<string, unknown> = {}): string {
  return render(component, { props }).body.replace(/<!--[^>]*-->/g, '')
}

const text = (value: string) => createRawSnippet(() => ({ render: () => `<span>${value}</span>` }))

beforeEach(() => setPage('/', SIGNED_IN))

describe('<SignInButton>', () => {
  it('links to /auth/login, returning to the current page, as a full-page load', () => {
    setPage('/reports?y=1')
    expect(html(SignInButton)).toBe(
      '<a href="/auth/login?returnTo=%2Freports%3Fy%3D1" data-ssojet="sign-in" data-sveltekit-reload="true" data-sveltekit-preload-data="off">Sign in</a>',
    )
  })

  it('passes returnTo, connection, login hint, params, children and link attributes', () => {
    const out = html(SignInButton, {
      returnTo: '/dash',
      connectionId: 'c1',
      loginHint: 'a@b.co',
      params: { prompt: 'login' },
      class: 'btn',
      children: text('Go'),
    })
    expect(out).toBe(
      '<a class="btn" href="/auth/login?prompt=login&amp;connection_id=c1&amp;login_hint=a%40b.co&amp;returnTo=%2Fdash" data-ssojet="sign-in" data-sveltekit-reload="true" data-sveltekit-preload-data="off"><span>Go</span></a>',
    )
  })

  it.each(['https://evil.com', '//evil.com', '/\\evil.com', '/a\nb', 'rel'])(
    'replaces the unsafe returnTo %j with the current page',
    (returnTo) => {
      setPage('/here')
      expect(html(SignInButton, { returnTo })).toContain('returnTo=%2Fhere')
    },
  )

  it('falls back to / when the current page cannot be used', () => {
    expect(loginUrl({}, '//evil.com')).toBe('/auth/login?returnTo=%2F')
    expect(loginUrl({ returnTo: '/' })).toBe('/auth/login?returnTo=%2F')
    expect(loginUrl()).toBe('/auth/login?returnTo=%2F')
  })
})

describe('<SignOutButton>', () => {
  it('is a native POST form with the CSRF token from page data', () => {
    expect(html(SignOutButton, { class: 'x' })).toBe(
      '<form method="post" action="/auth/logout" data-ssojet="sign-out"><input type="hidden" name="csrf_token" value="tok-123"/> <input type="hidden" name="returnTo" value="/"/> <button class="x" type="submit">Sign out</button></form>',
    )
  })

  it('takes an explicit token, returnTo and children, and sanitizes returnTo', () => {
    const out = html(SignOutButton, { csrfToken: 'other', returnTo: '/bye', children: text('Bye') })
    expect(out).toContain('name="csrf_token" value="other"/>')
    expect(out).toContain('name="returnTo" value="/bye"/>')
    expect(out).toContain('<span>Bye</span>')
    expect(html(SignOutButton, { returnTo: 'https://evil.com' })).toContain(
      'name="returnTo" value="/"',
    )
  })

  it('renders an empty token without auth state in page data', () => {
    setPage('/', {})
    expect(html(SignOutButton)).toContain('name="csrf_token" value=""')
  })
})

describe('getSSOJet()', () => {
  it('reads page.data.ssojet', () => {
    expect(html(Probe)).toBe('<span>true|ada@example.com|tok-123</span>')
  })

  it('is signed out without auth state, or with a malformed one', () => {
    setPage('/', {})
    expect(html(Probe)).toBe('<span>false|none|null</span>')
    setPage('/', { ssojet: { user: null, csrfToken: null } })
    expect(html(Probe)).toBe('<span>false|none|null</span>')
    setPage('/', { ssojet: { user: { sub: 'x' }, csrfToken: 5 } })
    expect(html(Probe)).toBe('<span>false|none|null</span>')
  })
})

describe('authStateFrom', () => {
  it.each([
    [undefined, null],
    [null, null],
    [{}, null],
    [{ ssojet: 'x' }, null],
    [{ ssojet: { user: null, csrfToken: 'leftover' } }, null],
    [{ ssojet: { user: 'x', csrfToken: 't' } }, null],
  ])('%j is signed out', (data, user) => {
    expect(authStateFrom(data as Record<string, unknown> | undefined).user).toBe(user)
  })
})

describe('clientReturnTo', () => {
  it.each([
    [undefined, '/'],
    ['', '/'],
    ['/', '/'],
    ['/a?b=1', '/a?b=1'],
    ['//x', '/'],
    ['/\\x', '/'],
    ['/a\\b', '/'],
    ['/a\u0000', '/'],
  ])('%j -> %j', (input, expected) => {
    expect(clientReturnTo(input)).toBe(expected)
  })
})
