import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import Database from 'better-sqlite3'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import type { StartupErrorCode, StartupFailure } from '@shared/types'
import { openDatabase, type DatabaseHandle } from '../db/client'
import { createBackup, listBackups } from './backups'

export interface RunState {
  active: boolean
  startedAt: number
}

export type DatabaseStartupResult =
  | {
      ok: true
      handle: DatabaseHandle
      backupsDir: string
      recoveryNotice: 'unclean-exit' | null
      schemaVersion: number
    }
  | { ok: false; failure: StartupFailure; backupsDir: string }

export function getBackupsDir(userDataDir: string): string {
  return join(userDataDir, 'backups')
}

/**
 * Startup failures are reported to the renderer with stable user-facing copy, so the underlying
 * SQLite/drizzle exception would otherwise be lost. Append it to `logs/startup-error.log` and never
 * let diagnostics change the startup outcome.
 */
function logStartupError(userDataDir: string, stage: string, error: unknown): void {
  try {
    const dir = join(userDataDir, 'logs')
    mkdirSync(dir, { recursive: true })
    const lines: string[] = []
    let current: unknown = error
    for (let depth = 0; depth < 6 && current !== null && current !== undefined; depth += 1) {
      const indent = '  '.repeat(depth)
      if (current instanceof Error) {
        lines.push(`${indent}${current.name}: ${current.message}`)
        if (depth === 0) lines.push(`${indent}${current.stack ?? ''}`)
        const code = (current as { code?: unknown }).code
        if (typeof code === 'string' || typeof code === 'number') {
          lines.push(`${indent}code: ${String(code)}`)
        }
        current = (current as { cause?: unknown }).cause
      } else {
        lines.push(`${indent}${String(current)}`)
        current = undefined
      }
    }
    const tempInfo = ['TEMP', 'TMP', 'TMPDIR']
      .map((name) => `${name}=${process.env[name] ?? ''}`)
      .join(' ')
    lines.push(`env ${tempInfo} os.tmpdir=${tmpdir()}`)
    appendFileSync(
      join(dir, 'startup-error.log'),
      `[${new Date().toISOString()}] ${stage}\n${lines.join('\n')}\n\n`,
    )
  } catch {
    // Diagnostics must never change the startup outcome.
  }
}

export function runStatePath(userDataDir: string): string {
  return join(userDataDir, 'run-state.json')
}

export function readRunState(userDataDir: string): RunState | null {
  try {
    const parsed = JSON.parse(readFileSync(runStatePath(userDataDir), 'utf8')) as unknown
    if (typeof parsed !== 'object' || parsed === null) return null
    const candidate = parsed as Record<string, unknown>
    if (typeof candidate.active !== 'boolean' || typeof candidate.startedAt !== 'number') return null
    return { active: candidate.active, startedAt: candidate.startedAt }
  } catch {
    return null
  }
}

export function writeRunStateSync(userDataDir: string, state: RunState): void {
  try {
    const target = runStatePath(userDataDir)
    const temp = `${target}.${randomUUID()}.tmp`
    writeFileSync(temp, `${JSON.stringify(state)}\n`, 'utf8')
    renameSync(temp, target)
  } catch {
    // The marker is advisory; failure to update it must never block exit.
  }
}

async function writeRunState(userDataDir: string, state: RunState): Promise<void> {
  const target = runStatePath(userDataDir)
  const temp = `${target}.${randomUUID()}.tmp`
  await mkdir(userDataDir, { recursive: true })
  await writeFile(temp, `${JSON.stringify(state)}\n`, 'utf8')
  await rename(temp, target)
}

export function markCleanExitSync(userDataDir: string): void {
  writeRunStateSync(userDataDir, { active: false, startedAt: 0 })
}

function migrationInfo(sqlite: InstanceType<typeof Database>): {
  appliedCount: number
  latestApplied: number
} {
  try {
    const countRow = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'")
      .get()
    if (countRow === undefined) return { appliedCount: 0, latestApplied: 0 }
    const count = sqlite.prepare('SELECT count(*) AS count FROM __drizzle_migrations').get() as
      | { count?: number }
      | undefined
    const latest = sqlite
      .prepare('SELECT max(created_at) AS latest FROM __drizzle_migrations')
      .get() as { latest?: number | null } | undefined
    return {
      appliedCount: Number(count?.count ?? 0),
      latestApplied: Number(latest?.latest ?? 0),
    }
  } catch {
    return { appliedCount: 0, latestApplied: 0 }
  }
}

export function latestKnownMigrationMillis(migrationsFolder: string): number | null {
  const files = readMigrationFiles({ migrationsFolder })
  if (files.length === 0) return null
  return Math.max(...files.map((file) => file.folderMillis))
}

export function schemaVersionOf(handle: Pick<DatabaseHandle, 'sqlite'>): number {
  return migrationInfo(handle.sqlite).appliedCount
}

function failure(code: StartupErrorCode, title: string, message: string): StartupFailure {
  return { code, title, message }
}

/**
 * Integrity-check and back up an existing database before letting Drizzle
 * apply any pending migration. A failed check never creates or overwrites a DB.
 */
export async function openStartupDatabase(options: {
  userDataDir: string
  migrationsFolder: string
  appVersion: string
  nowMs: number
}): Promise<DatabaseStartupResult> {
  const { userDataDir, migrationsFolder, appVersion, nowMs } = options
  const backupsDir = getBackupsDir(userDataDir)
  const libraryDbPath = join(userDataDir, 'library.db')
  await mkdir(userDataDir, { recursive: true })
  await mkdir(backupsDir, { recursive: true })

  let pending = false
  if (existsSync(libraryDbPath)) {
    let raw: InstanceType<typeof Database>
    const integrityFailure = (): DatabaseStartupResult => ({
      ok: false,
      backupsDir,
      failure: failure(
        'INTEGRITY_FAILED',
        '无法打开数据',
        '数据完整性检查未通过。星尘手稿没有继续加载，也没有覆盖你的数据。',
      ),
    })
    try {
      raw = new Database(libraryDbPath, { fileMustExist: true })
    } catch {
      return integrityFailure()
    }
    try {
      raw.pragma('busy_timeout = 5000')
      let integrity: unknown
      try {
        integrity = raw.pragma('integrity_check', { simple: true })
      } catch {
        integrity = 'error'
      }
      if (integrity !== 'ok') return integrityFailure()
      const info = migrationInfo(raw)
      const knownLatest = latestKnownMigrationMillis(migrationsFolder)
      pending = knownLatest !== null && info.latestApplied < knownLatest
      if (pending) {
        const existing = await listBackups(backupsDir)
        const reusable = existing.find(
          (backup) =>
            backup.kind === 'pre_migration' &&
            backup.available &&
            backup.manifest?.schemaVersion === info.appliedCount,
        )
        if (reusable === undefined) {
          try {
            await createBackup(
              { sqlite: raw },
              backupsDir,
              'pre_migration',
              nowMs,
              appVersion,
              info.appliedCount,
              join(userDataDir, 'avatars'),
            )
          } catch {
            return {
              ok: false,
              backupsDir,
              failure: failure(
                'PRE_MIGRATION_BACKUP_FAILED',
                '无法启动，已停止更新数据',
                '迁移前备份失败，星尘手稿没有更新数据库。请检查磁盘空间与数据目录权限后重试。',
              ),
            }
          }
        }
      }
    } catch (error) {
      logStartupError(userDataDir, 'preflight', error)
      return {
        ok: false,
        backupsDir,
        failure: failure(
          'DB_OPEN_FAILED',
          '无法打开数据',
          '无法读取当前数据库。请保留数据目录，并检查访问权限或磁盘状态后重试。',
        ),
      }
    } finally {
      try {
        raw.close()
      } catch {
        // Preserve the original startup outcome.
      }
    }
  }

  let handle: DatabaseHandle
  try {
    handle = openDatabase({ filePath: libraryDbPath, migrationsFolder })
  } catch (error) {
    logStartupError(userDataDir, pending ? 'migrate' : 'openDatabase', error)
    return {
      ok: false,
      backupsDir,
      failure: failure(
        pending ? 'MIGRATION_FAILED' : 'DB_OPEN_FAILED',
        pending ? '无法启动，已停止更新数据' : '无法打开数据',
        pending
          ? '数据库升级未完成。迁移前的备份已保留，当前数据未被覆盖；请重试或从备份恢复。'
          : '无法打开作品库。请检查数据目录权限或磁盘空间后重试。',
      ),
    }
  }

  const previous = readRunState(userDataDir)
  const recoveryNotice = previous?.active === true ? 'unclean-exit' : null
  try {
    await writeRunState(userDataDir, { active: true, startedAt: nowMs })
  } catch {
    // The advisory marker must not prevent the application from starting.
  }
  return {
    ok: true,
    handle,
    backupsDir,
    recoveryNotice,
    schemaVersion: schemaVersionOf(handle),
  }
}
