// Stand-in for SvelteKit's `$app/state` in unit tests (see vitest.config.ts).
export const page: { url: URL; data: Record<string, unknown> } = {
  url: new URL('http://localhost/'),
  data: {},
}

export function setPage(path: string, data: Record<string, unknown> = {}): void {
  page.url = new URL(path, 'http://localhost')
  page.data = data
}
