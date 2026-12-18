import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { app } from 'electron'

export function resolveUserDataDir(): string {
  const override = process.env.STARDRAFT_USER_DATA_DIR?.trim()
  if (override) return resolve(override)
  return join(app.getPath('appData'), 'Stardraft')
}

export function configureUserDataDir(): string {
  const dir = resolveUserDataDir()
  mkdirSync(dir, { recursive: true })
  app.setPath('userData', dir)
  return dir
}

export function resolveDatabaseFile(userDataDir: string): string {
  return join(userDataDir, 'library.db')
}

export function resolveMigrationsFolder(): string {
  return join(app.getAppPath(), 'drizzle')
}

export function resolveLogFile(userDataDir: string): string {
  return join(userDataDir, 'logs', 'main.log')
}
