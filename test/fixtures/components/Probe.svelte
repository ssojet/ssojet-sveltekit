<script lang="ts">
  import { getSSOJet } from '../../../src/lib/index.js'

  const auth = getSSOJet()
</script>

<span>{`${auth.isAuthenticated}|${auth.user?.email ?? 'none'}|${auth.csrfToken}`}</span>
