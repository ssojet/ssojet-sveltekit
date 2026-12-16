import { json } from '@sveltejs/kit'
import type { RequestHandler } from './$types'

export const GET: RequestHandler = ({ locals }) => {
  if (!locals.user) return json({ error: 'unauthorized' }, { status: 401 })
  return json({ sub: locals.user.sub, email: locals.user.email })
}
