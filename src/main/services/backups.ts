import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { isAvatarFileName } from '@core/avatar'
import type { BackupKind, BackupSummary } from '@shared/types'
import type { DatabaseHandle } from '../db/client'
import { AppError } from '../errors'

export const AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000
export const AUTO_BACKUP_KEEP = 10
export const BACKUP_PREFIX = 'stardraft'
const BACKUP_KINDS: readonly BackupKind[] = ['auto', 'manual', 'pre_migration', 'pre_restore']
const BACKUP_FILE_RE = /^stardraft-(auto|manual|pre_migration|pre_restore)-(\d+)-([a-f0-9]+)\.sqlite$/
const BACKUP_ID_RE = /^stardraft-(auto|manual|pre_migration|pre_restore)-\d+-[a-f0-9]+$/

export interface BackupManifest {
  version: 1
  kind: BackupKind
  createdAt: number
  size: number
  sha256: string
  schemaVersion: number
  appVersion: string
  /** 随备份一起保存的设定头像数量与字节数（旧备份没有这一项）。 */
  avatars?: { count: number; bytes: number }
}

export interface StoredBackup extends BackupSummary {
  filePath: string
  manifestPath: string
  manifest: BackupManifest | null
}

export function isBackupKind(value: unknown): value is BackupKind {
  return typeof value === 'string' && (BACKUP_KINDS as readonly string[]).includes(value)
}

export function backupIdFor(kind: BackupKind, nowMs: number, suffix = randomUUID().slice(0, 8)): string {
  return `${BACKUP_PREFIX}-${kind}-${nowMs}-${suffix}`
}

export function isBackupId(value: string): boolean {
  return BACKUP_ID_RE.test(value)
}

export function backupPaths(backupsDir: string, id: string): { filePath: string; manifestPath: string } {
  return {
    filePath: join(backupsDir, `${id}.sqlite`),
    manifestPath: join(backupsDir, `${id}.json`),
  }
}

export function sha256Of(data: Uint8Array | string): string {
  return createHash('sha256').update(data).digest('hex')
}

function parseManifest(value: unknown): BackupManifest | null {
  if (typeof value !== 'object' || value === null) return null
  const candidate = value as Record<string, unknown>
  if (
    candidate.version !== 1 ||
    !isBackupKind(candidate.kind) ||
    typeof candidate.createdAt !== 'number' ||
    typeof candidate.size !== 'number' ||
    typeof candidate.sha256 !== 'string' ||
    typeof candidate.schemaVersion !== 'number' ||
    typeof candidate.appVersion !== 'string'
  ) {
    return null
  }
  const avatars = candidate.avatars as { count?: unknown; bytes?: unknown } | undefined
  const normalized: BackupManifest = candidate as unknown as BackupManifest
  if (avatars !== undefined && avatars !== null) {
    if (typeof avatars.count !== 'number' || typeof avatars.bytes !== 'number') {
      delete normalized.avatars
    }
  } else {
    delete normalized.avatars
  }
  return normalized
}

async function readManifest(path: string): Promise<BackupManifest | null> {
  try {
    return parseManifest(JSON.parse(await readFile(path, 'utf8')) as unknown)
  } catch {
    return null
  }
}

function parseFileIdentity(fileName: string): { kind: BackupKind; createdAt: number; id: string } | null {
  const match = BACKUP_FILE_RE.exec(fileName)
  if (match === null) return null
  return {
    kind: match[1] as BackupKind,
    createdAt: Number(match[2]),
    id: fileName.slice(0, -'.sqlite'.length),
  }
}

export async function listBackups(backupsDir: string): Promise<StoredBackup[]> {
  let entries: string[]
  try {
    entries = await readdir(backupsDir)
  } catch {
    return []
  }
  const result: StoredBackup[] = []
  for (const fileName of entries) {
    const identity = parseFileIdentity(fileName)
    if (identity === null) continue
    const { filePath, manifestPath } = backupPaths(backupsDir, identity.id)
    let size: number
    try {
      size = (await stat(filePath)).size
    } catch {
      continue
    }
    const manifest = await readManifest(manifestPath)
    let available = true
    let unavailableReason: string | undefined
    if (manifest === null) {
      available = false
      unavailableReason = '备份清单缺失或损坏'
    } else if (manifest.size !== size) {
      available = false
      unavailableReason = '备份文件大小与清单不一致'
    } else if (manifest.kind !== identity.kind || manifest.createdAt !== identity.createdAt) {
      available = false
      unavailableReason = '备份清单与文件名不一致'
    }
    result.push({
      id: identity.id,
      kind: manifest?.kind ?? identity.kind,
      createdAt: manifest?.createdAt ?? identity.createdAt,
      size,
      available,
      ...(unavailableReason === undefined ? {} : { unavailableReason }),
      filePath,
      manifestPath,
      manifest,
    })
  }
  return result.sort(
    (left, right) => right.createdAt - left.createdAt || right.id.localeCompare(left.id),
  )
}

async function writeJsonAtomic(path: string, value: unknown): Promise<void> {
  const tempPath = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(tempPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
    await rename(tempPath, path)
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined)
    throw error
  }
}

function backupFailed(message: string, cause?: unknown): AppError {
  return new AppError('IO_FAILED', message, cause === undefined ? undefined : { cause })
}

export async function createBackup(
  handle: Pick<DatabaseHandle, 'sqlite'>,
  backupsDir: string,
  kind: BackupKind,
  nowMs: number,
  appVersion: string,
  schemaVersion: number,
  avatarsDir?: string,
): Promise<BackupSummary> {
  await mkdir(backupsDir, { recursive: true })
  const id = backupIdFor(kind, nowMs)
  const { filePath, manifestPath } = backupPaths(backupsDir, id)
  const avatarsBackupDir = join(backupsDir, `${id}.avatars`)
  const tempPath = join(backupsDir, `.${id}.sqlite.tmp`)
  try {
    await handle.sqlite.backup(tempPath)
    const fileStat = await stat(tempPath)
    const bytes = await readFile(tempPath)
    const avatars =
      avatarsDir === undefined ? null : await copyAvatarsInto(avatarsBackupDir, avatarsDir)
    const manifest: BackupManifest = {
      version: 1,
      kind,
      createdAt: nowMs,
      size: fileStat.size,
      sha256: sha256Of(bytes),
      schemaVersion,
      appVersion,
      ...(avatars === null ? {} : { avatars }),
    }
    await rename(tempPath, filePath)
    await writeJsonAtomic(manifestPath, manifest)
    return { id, kind, createdAt: nowMs, size: fileStat.size, available: true }
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined)
    await rm(filePath, { force: true }).catch(() => undefined)
    await rm(manifestPath, { force: true }).catch(() => undefined)
    await rm(avatarsBackupDir, { recursive: true, force: true }).catch(() => undefined)
    throw backupFailed('备份失败：无法写入备份文件，请检查磁盘空间或数据目录权限后重试。', error)
  }
}

/** 把 avatars 目录里的头像复制进备份目录；没有头像时返回 null。 */
async function copyAvatarsInto(
  backupDir: string,
  sourceDir: string,
): Promise<{ count: number; bytes: number } | null> {
  let names: string[]
  try {
    names = await readdir(sourceDir)
  } catch {
    return null
  }
  const files = names.filter((name) => isAvatarFileName(name))
  if (files.length === 0) return null
  await mkdir(backupDir, { recursive: true })
  let bytes = 0
  let count = 0
  for (const name of files) {
    try {
      const source = join(sourceDir, name)
      const size = (await stat(source)).size
      await copyFile(source, join(backupDir, name))
      bytes += size
      count += 1
    } catch {
      // 单张头像复制失败不影响备份其余内容
    }
  }
  return count === 0 ? null : { count, bytes }
}

/**
 * 恢复备份里带的头像目录。备份没有头像目录时保持当前头像不动，
 * 由启动时的孤儿清理收拾不一致的残留。
 */
export async function restoreAvatarsFromBackup(
  backupsDir: string,
  backupId: string,
  avatarsDir: string,
): Promise<number> {
  if (!isBackupId(backupId)) return 0
  const source = join(backupsDir, `${backupId}.avatars`)
  let names: string[]
  try {
    names = (await readdir(source)).filter((name) => isAvatarFileName(name))
  } catch {
    return 0
  }
  await rm(avatarsDir, { recursive: true, force: true }).catch(() => undefined)
  await mkdir(avatarsDir, { recursive: true })
  let restored = 0
  for (const name of names) {
    try {
      await copyFile(join(source, name), join(avatarsDir, name))
      restored += 1
    } catch {
      // 单张头像复制失败不阻断恢复
    }
  }
  return restored
}

export async function pruneAutoBackups(backupsDir: string, keep = AUTO_BACKUP_KEEP): Promise<void> {
  const all = await listBackups(backupsDir)
  const autos = all.filter((backup) => backup.kind === 'auto')
  for (const backup of autos.slice(keep)) {
    await rm(backup.filePath, { force: true }).catch(() => undefined)
    await rm(backup.manifestPath, { force: true }).catch(() => undefined)
    await rm(join(backupsDir, `${backup.id}.avatars`), { recursive: true, force: true }).catch(
      () => undefined,
    )
  }
}

export function isAutoBackupDue(
  latestAutoAt: number | null,
  nowMs: number,
  newestDataMtime: number | null,
): boolean {
  if (newestDataMtime === null) return false
  if (latestAutoAt !== null && nowMs - latestAutoAt < AUTO_BACKUP_INTERVAL_MS) return false
  if (latestAutoAt === null) return true
  return newestDataMtime > latestAutoAt
}

export async function databaseMtime(libraryDbPath: string): Promise<number | null> {
  try {
    const main = await stat(libraryDbPath)
    let newest = main.mtimeMs
    for (const suffix of ['-wal', '-shm']) {
      try {
        newest = Math.max(newest, (await stat(`${libraryDbPath}${suffix}`)).mtimeMs)
      } catch {
        // WAL/SHM may not exist when the database is closed.
      }
    }
    return newest
  } catch {
    return null
  }
}

export interface VerifiedBackup {
  summary: StoredBackup
  manifest: BackupManifest
  bytes: Buffer
}

export async function verifyBackupFile(
  backupsDir: string,
  backupId: string,
  latestKnownMigrationMillis: number | null = null,
): Promise<VerifiedBackup> {
  if (!isBackupId(backupId)) throw new AppError('VALIDATION_FAILED', '备份标识无效。')
  const { filePath, manifestPath } = backupPaths(backupsDir, backupId)
  if (!existsSync(filePath)) throw new AppError('NOT_FOUND', '备份文件不存在。')
  const manifest = await readManifest(manifestPath)
  if (manifest === null) throw backupFailed('备份失败：备份清单缺失或损坏，无法恢复。')
  let bytes: Buffer
  try {
    bytes = await readFile(filePath)
  } catch (error) {
    throw backupFailed('恢复失败：无法读取备份文件。', error)
  }
  if (bytes.length !== manifest.size) {
    throw backupFailed('恢复失败：备份文件大小与清单不一致，文件可能已损坏。')
  }
  if (sha256Of(bytes) !== manifest.sha256) {
    throw backupFailed('恢复失败：备份文件校验失败，文件可能已损坏。')
  }
  let sqlite: InstanceType<typeof Database> | null = null
  try {
    sqlite = new Database(filePath, { readonly: true, fileMustExist: true })
    const result = sqlite.pragma('integrity_check', { simple: true })
    if (result !== 'ok') throw new Error(`integrity_check returned ${String(result)}`)
    const ledgerTable = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'")
      .get()
    if (ledgerTable !== undefined) {
      const maxRow = sqlite
        .prepare('SELECT max(created_at) AS latest FROM __drizzle_migrations')
        .get() as { latest?: number | null } | undefined
      if (
        latestKnownMigrationMillis !== null &&
        maxRow?.latest !== undefined &&
        maxRow.latest !== null &&
        maxRow.latest > latestKnownMigrationMillis
      ) {
        throw new Error('backup schema is newer than this app')
      }
    }
  } catch (error) {
    throw backupFailed('恢复失败：备份文件校验未通过，无法用于恢复。', error)
  } finally {
    try {
      sqlite?.close()
    } catch {
      // Preserve the validation error.
    }
  }
  return {
    summary: {
      id: backupId,
      kind: manifest.kind,
      createdAt: manifest.createdAt,
      size: manifest.size,
      available: true,
      filePath,
      manifestPath,
      manifest,
    },
    manifest,
    bytes,
  }
}

export async function copyBackupToStaging(
  backup: VerifiedBackup,
  libraryDbPath: string,
): Promise<string> {
  const stagingPath = `${libraryDbPath}.restoring.tmp`
  await rm(stagingPath, { force: true }).catch(() => undefined)
  await copyFile(backup.summary.filePath, stagingPath)
  const staged = await stat(stagingPath)
  if (staged.size !== backup.manifest.size) {
    await rm(stagingPath, { force: true }).catch(() => undefined)
    throw backupFailed('恢复失败：无法准备备份副本，请检查磁盘空间后重试。')
  }
  return stagingPath
}

/**
 * Swap the already-validated staging file into place. The database must be
 * closed before calling this. If the swap fails, the original db file is put back.
 */
export async function swapDatabaseFile(libraryDbPath: string, stagingPath: string): Promise<void> {
  const previousPath = `${libraryDbPath}.restore_previous`
  await rm(previousPath, { force: true }).catch(() => undefined)
  let hadOriginal = false
  try {
    if (existsSync(libraryDbPath)) {
      await rename(libraryDbPath, previousPath)
      hadOriginal = true
    }
    await rename(stagingPath, libraryDbPath)
    await rm(previousPath, { force: true }).catch(() => undefined)
  } catch (error) {
    if (hadOriginal) await rename(previousPath, libraryDbPath).catch(() => undefined)
    await rm(stagingPath, { force: true }).catch(() => undefined)
    throw backupFailed('恢复失败：无法替换当前数据库，请保留当前数据后重试。', error)
  }
}

export async function removeWalAndShm(libraryDbPath: string): Promise<void> {
  await rm(`${libraryDbPath}-wal`, { force: true }).catch(() => undefined)
  await rm(`${libraryDbPath}-shm`, { force: true }).catch(() => undefined)
}
