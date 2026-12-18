import { spawn } from 'node:child_process'
import { release } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// On this restricted workspace ACL (and some Windows 11 26200+ setups),
// Electron's sandboxed child processes exit before the app script runs with
// STATUS_BREAKPOINT. Keep the normal dev path elsewhere; add electron-vite's
// compatibility flag (--noSandbox -> Electron --no-sandbox) only where needed.
// This is a dev-launch workaround and does not change the production
// BrowserWindow's sandbox: true setting.
const buildNumber = Number(release().split('.')[2] ?? 0)
const needsSandboxCompat = process.platform === 'win32' && buildNumber >= 26200

const here = dirname(fileURLToPath(import.meta.url))
const cli = resolve(here, '../node_modules/electron-vite/bin/electron-vite.js')
const args = [cli, 'dev', ...(needsSandboxCompat ? ['--noSandbox'] : []), ...process.argv.slice(2)]

if (needsSandboxCompat) {
  console.warn(
    `[dev] Windows build ${release()}: Electron/Chromium sandbox compatibility mode is enabled for this dev launch.`,
  )
}

const child = spawn(process.execPath, args, { stdio: 'inherit' })
child.on('error', (error) => {
  console.error('[dev] failed to start electron-vite:', error)
  process.exitCode = 1
})
child.on('exit', (code, signal) => {
  if (signal !== null) {
    process.kill(process.pid, signal)
    return
  }
  process.exitCode = code ?? 1
})
