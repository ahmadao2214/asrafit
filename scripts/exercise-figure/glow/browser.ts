/** Opens the drawing page in headless Chrome, which has a real GPU without a simulator. */
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import type { FigureApi } from './page'

/** The parts of Bun used here. The project doesn't install its types. */
declare const Bun: {
  build(options: object): Promise<{
    success: boolean
    logs: unknown[]
    outputs: { text(): Promise<string> }[]
  }>
  resolveSync(path: string, from: string): string
}
interface Resolver {
  onResolve(
    options: { filter: RegExp },
    find: (asked: { path: string; importer: string }) => { path: string } | undefined
  ): void
}

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '../../..')

interface Plugin {
  name: string
  setup(build: Resolver): void
}

/** One script for the browser from `entry`, a file that runs there. */
export async function bundle(entry: string, plugin: Plugin): Promise<string> {
  const built = await Bun.build({
    entrypoints: [entry],
    target: 'browser',
    define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false' },
    plugins: [plugin],
  })
  if (!built.success) throw new AggregateError(built.logs, 'The page did not build')
  return built.outputs[0].text()
}

/** Another checkout's figure behind the same page, to compare the two. */
const figureOf = (root: string): Plugin => ({
  name: 'figure-root',
  setup(build) {
    build.onResolve({ filter: /^\.\.\/\.\.\/\.\.\// }, ({ path, importer }) => {
      if (!importer.endsWith('glow/page.ts')) return undefined
      return { path: Bun.resolveSync(resolve(root, path.slice(9)), root) }
    })
  },
})

/** The longest one step may take. A browser that dies without a word would hang the check. */
const PATIENCE = 180_000
class Silent extends Error {}
function within<T>(work: Promise<T>, what: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Silent(`Chrome stopped answering: ${what}`)), PATIENCE)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

/** A page's own functions, each taking one job. */
type Steps<Api> = { [K in keyof Api]: (job: never) => unknown }
export interface Runner<Api extends Steps<Api>> {
  run<K extends keyof Api & string>(
    name: K,
    job: Parameters<Api[K]>[0]
  ): Promise<Awaited<ReturnType<Api[K]>>>
  close(): Promise<void>
}
export type Figure = Runner<FigureApi>

async function openPage(code: string) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    channel: process.env.CHROME_PATH ? undefined : 'chrome',
    // A CI machine has no GPU. There Chrome draws in software: slower, but it runs the same shader.
    args: process.env.CI
      ? [
          '--enable-unsafe-webgpu',
          '--use-webgpu-adapter=swiftshader',
          '--enable-unsafe-swiftshader',
        ]
      : ['--enable-unsafe-webgpu'],
  })
  const page = await browser.newPage()
  // WebGPU needs a secure page. Nothing leaves the machine: every request is answered here.
  await page.route('**/*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Figure</title>' })
  )
  await page.goto('https://figure.test/')
  await page.addScriptTag({ content: code, type: 'module' })
  await page.waitForFunction(() => 'figure' in globalThis)
  return { browser, page }
}

/** `root` is the checkout whose figure is drawn. Default: this one. */
export async function openFigure(root = ROOT): Promise<Figure> {
  return openRunner<FigureApi>(await bundle(resolve(HERE, 'page.ts'), figureOf(root)))
}

/** Runs `code` in a new browser. It sets `globalThis.figure` to its functions. */
export async function openRunner<Api extends Steps<Api>>(code: string): Promise<Runner<Api>> {
  let chrome = await openPage(code)
  // Not worth failing for: a browser that will not close dies with this process.
  const close = () => within(chrome.browser.close(), 'closing').catch(() => {})
  return {
    async run(name, job) {
      const step = () =>
        within(
          chrome.page.evaluate(
            ([method, input]) =>
              (globalThis as unknown as { figure: Record<string, (j: unknown) => never> }).figure[
                method
              ](input),
            [name, job] as const
          ),
          name
        )
      try {
        return await step()
      } catch (error) {
        if (!(error instanceof Silent)) throw error
        // Software Chrome hangs now and then. No step needs an earlier one, so a new browser can redo it.
        console.warn(`${error.message}. Trying once more in a new browser.`)
        void close()
        chrome = await openPage(code)
        return step()
      }
    },
    close,
  }
}
