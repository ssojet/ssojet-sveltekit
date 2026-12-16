<script lang="ts">
  import type { PageProps } from './$types'

  let { data }: PageProps = $props()
</script>

<p id="rest">catch-all:{data.rest}</p>
