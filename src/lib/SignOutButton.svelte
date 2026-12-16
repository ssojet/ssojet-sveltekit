<!--
  A native form that posts the CSRF token to /auth/logout. Works before
  hydration and without JavaScript; logout ends in a redirect that loads as a
  document. Other props go on the button.
-->
<script lang="ts">
  import { CSRF_FIELD } from './core/csrf-field.js'
  import { LOGOUT_PATH } from './core/paths.js'
  import { getSSOJet } from './state.js'
  import type { SignOutButtonProps } from './types.js'
  import { clientReturnTo } from './url.js'

  let { returnTo, csrfToken, children, ...rest }: SignOutButtonProps = $props()
  const auth = getSSOJet()
  const token = $derived(csrfToken ?? auth.csrfToken ?? '')
</script>

<form method="post" action={LOGOUT_PATH} data-ssojet="sign-out">
  <input type="hidden" name={CSRF_FIELD} value={token} />
  <input type="hidden" name="returnTo" value={clientReturnTo(returnTo)} />
  <button {...rest} type="submit">
    {#if children}{@render children()}{:else}Sign out{/if}
  </button>
</form>
