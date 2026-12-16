<!--
  A link to /auth/login. A plain <a> with data-sveltekit-reload, so the browser
  makes a full-page request to the auth route (it redirects to SSOJet), never
  preloads it, and it works before hydration. Other props go on the link.
-->
<script lang="ts">
  import { page } from '$app/state'
  import type { SignInButtonProps } from './types.js'
  import { loginUrl } from './url.js'

  let { returnTo, connectionId, loginHint, params, children, ...rest }: SignInButtonProps =
    $props()

  const href = $derived(
    loginUrl(
      {
        ...(returnTo !== undefined ? { returnTo } : {}),
        ...(connectionId !== undefined ? { connectionId } : {}),
        ...(loginHint !== undefined ? { loginHint } : {}),
        ...(params !== undefined ? { params } : {}),
      },
      `${page.url.pathname}${page.url.search}`,
    ),
  )
</script>

<a
  {...rest}
  {href}
  data-ssojet="sign-in"
  data-sveltekit-reload
  data-sveltekit-preload-data="off"
>
  {#if children}{@render children()}{:else}Sign in{/if}
</a>
