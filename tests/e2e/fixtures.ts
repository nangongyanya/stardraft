import { _electron as electron, test as base } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export interface Fixtures {
  dataDir: string
  app: ElectronApplication
  window: Page
}

export async function launchStardraft(dataDir: string): Promise<ElectronApplication> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value
  }
  delete env.ELECTRON_RUN_AS_NODE
  env.STARDRAFT_USER_DATA_DIR = dataDir
  env.STARDRAFT_E2E = '1'
  return electron.launch({
    args: ['.', '--no-sandbox', '--disable-gpu'],
    cwd: process.cwd(),
    env,
    timeout: 60_000,
  })
}

export const test = base.extend<Fixtures>({
  // Playwright requires the fixture function's first parameter to destructure.
  // eslint-disable-next-line no-empty-pattern
  dataDir: async ({}, use) => {
    // Keep the profile under the workspace: on the restricted Windows runner
    // Electron's children cannot create their lock/cache files in %TEMP%.
    const dir = mkdtempSync(join(process.cwd(), '.e2e-data-'))
    await use(dir)
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 })
  },

  app: async ({ dataDir }, use) => {
    const app = await launchStardraft(dataDir)
    await use(app)
    await app.close().catch(() => undefined)
  },

  window: async ({ app }, use) => {
    const window = await app.firstWindow({ timeout: 30_000 })
    await window.waitForLoadState('domcontentloaded')
    await use(window)
  },
})

export async function callTestHook(
  app: ElectronApplication,
  name:
    | 'failNextSave'
    | 'failNextExport'
    | 'setNextExportPath'
    | 'setNextImportPaths'
    | 'setNextWorkPackageImportPath'
    | 'setNextLexiconImportPath'
    | 'failNextBackup',
  argument?: string | string[] | null,
): Promise<void> {
  await app.evaluate(
    (_electron, payload) => {
      const bridge = (
        globalThis as unknown as {
          __stardraftTest?: Record<string, (value?: unknown) => void>
        }
      ).__stardraftTest
      const hook = bridge?.[payload.name]
      if (hook === undefined) throw new Error(`Missing test hook: ${payload.name}`)
      hook(payload.argument ?? undefined)
    },
    { name, argument: argument ?? null },
  )
}

export async function closeWindowFromMain(app: ElectronApplication): Promise<void> {
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0]?.close()
  })
}
