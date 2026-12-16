import { fileURLToPath } from 'node:url'

/** Where `vite build` writes the test app's server (test/fixtures/app). */
export const OUTPUT = fileURLToPath(
  new URL('../fixtures/app/.svelte-kit/output/server/', import.meta.url),
)

interface KitServer {
  init(options: {
    env: Record<string, string>
    read?: (file: string) => ReadableStream
  }): Promise<void>
  respond(request: Request, options: { getClientAddress(): string }): Promise<Response>
}

/**
 * Starts the built app the way an adapter does: SvelteKit's own Server class
 * with the build's manifest. `init` loads src/hooks.server.ts.
 */
export async function startApp(env: Record<string, string>) {
  const { Server } = (await import(`${OUTPUT}index.js`)) as {
    Server: new (manifest: unknown) => KitServer
  }
  const { manifest } = (await import(`${OUTPUT}manifest.js`)) as { manifest: unknown }
  const server = new Server(manifest)
  await server.init({ env })
  return (request: Request) => server.respond(request, { getClientAddress: () => '127.0.0.1' })
}
