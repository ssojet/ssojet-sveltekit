import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/** Builds the SvelteKit test app once, with the real `vite build`. */
export default function setup(): void {
  const script = fileURLToPath(new URL('../scripts/build-test-app.mjs', import.meta.url))
  try {
    execFileSync(process.execPath, [script], { stdio: 'pipe', encoding: 'utf8' })
  } catch (err) {
    const { stderr, stdout } = err as { stderr?: string; stdout?: string }
    throw new Error(`Building the SvelteKit test app failed:\n${stderr ?? ''}${stdout ?? ''}`)
  }
}
