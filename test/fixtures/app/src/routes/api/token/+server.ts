import { json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'

export const GET: RequestHandler = async ({ locals }) => {
  return json({ accessToken: await locals.ssojet.getAccessToken() })
}
