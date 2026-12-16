import type { Snippet } from 'svelte'
import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements'
import type { LoginOptions } from './url.js'

export interface SignInButtonProps extends LoginOptions, Omit<HTMLAnchorAttributes, 'href'> {
  children?: Snippet
}

export interface SignOutButtonProps extends Omit<HTMLButtonAttributes, 'type' | 'form'> {
  /** Path to land on after logout. Default `/`. */
  returnTo?: string
  /** Default: `page.data.ssojet.csrfToken`, from your root `+layout.server.ts`. */
  csrfToken?: string | null
  children?: Snippet
}
