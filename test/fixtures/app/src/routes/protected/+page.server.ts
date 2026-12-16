import { requireUser } from '../../../../../../src/lib/server/index.js'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = async (event) => {
  const user = requireUser(event)
  return { email: String(user.email) }
}
