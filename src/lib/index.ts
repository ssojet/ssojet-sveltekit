// Client entry: components and page-data helpers. Never imports server code
// or @ssojet/server-js (scripts/check-edge-purity.mjs enforces it).
export type { AuthState, SessionUser } from './core/types.js'
export { default as SignInButton } from './SignInButton.svelte'
export { default as SignOutButton } from './SignOutButton.svelte'
export { authStateFrom, getSSOJet, type SSOJetState } from './state.js'
export type { SignInButtonProps, SignOutButtonProps } from './types.js'
export { type LoginOptions, loginUrl } from './url.js'
