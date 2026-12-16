import { requireUser } from '../../../../../../src/lib/server/index.js'
import type { Actions } from './$types'

export const actions: Actions = {
  save: async (event) => {
    const user = requireUser(event)
    return { savedBy: user.sub }
  },
}
