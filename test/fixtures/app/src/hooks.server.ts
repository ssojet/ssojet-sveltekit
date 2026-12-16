// In an app this is `@ssojet/sveltekit/server`; the test app uses the sources.

import { sequence } from '@sveltejs/kit/hooks'
import { createSSOJet } from '../../../../src/lib/server/index.js'

// Reads SSOJET_* and APP_BASE_URL from process.env, and throws at startup when
// they are missing.
const ssojet = createSSOJet({ forwardLoginParams: ['login_hint'] })

// A second handle after SSOJet's: it sees locals.user.
const stamp: Parameters<typeof sequence>[number] = async ({ event, resolve }) => {
  const response = await resolve(event)
  response.headers.set('x-user', event.locals.user ? event.locals.user.sub : '-')
  return response
}

export const handle = sequence(ssojet.handle, stamp)
