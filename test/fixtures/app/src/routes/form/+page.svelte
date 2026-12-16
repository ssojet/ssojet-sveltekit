<script lang="ts">
  import type { PageProps } from './$types'

  let { form }: PageProps = $props()
</script>

<form method="post" action="?/save"><button type="submit">Save</button></form>
<p id="saved">{form?.savedBy ?? ''}</p>
