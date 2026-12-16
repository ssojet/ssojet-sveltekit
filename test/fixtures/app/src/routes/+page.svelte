<script lang="ts">
  import { getSSOJet, SignInButton, SignOutButton } from '../../../../../src/lib/index.js'

  const auth = getSSOJet()
</script>

<main>
  <p id="status">{auth.user ? `in:${auth.user.email}` : 'out'}</p>
  {#if auth.isAuthenticated}
    <SignOutButton returnTo="/bye" class="sign-out">Leave</SignOutButton>
  {:else}
    <SignInButton returnTo="/protected" loginHint="ada@example.com" class="sign-in" />
  {/if}
</main>
