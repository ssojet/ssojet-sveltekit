import type { PageServerLoad } from './$types'

// A catch-all route with a server load: it also matches /auth/login, so a
// client-side navigation there makes a __data.json request the SSOJet handle
// must answer.
export const load: PageServerLoad = ({ params }) => ({ rest: params.rest })
