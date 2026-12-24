import { createHash } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, writeFile, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { nativeImage } from 'electron'
import { eq } from 'drizzle-orm'
import {
  AVATAR_JPEG_QUALITY,
  AVATAR_MAX_STORED_BYTES,
  AVATAR_SIZE,
  avatarFileNameForHash,
  isAcceptedAvatarExtension,
  isAvatarFileName,
  validateAvatarSource,
} from '@core/avatar'
import * as schema from '../db/schema'
import type { Db } from '../db/repositories'
import { AppError, asPersistence } from '../errors'
import { getSettingEntity } from './settingLibrary'
import type { SettingEntityDetail } from '@shared/types'

async function asPersistenceAsync<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError(
      'PERSISTENCE_FAILED',
      '无法读写真头像文件，请检查磁盘空间或数据目录权限后重试。',
      { cause: error },
    )
  }
}

/** 头像文件目录：userData/avatars。 */
export function avatarsDirFor(userDataDir: string): string {
  return join(userDataDir, 'avatars')
}

/** 库中登记过的头像文件名集合（协议白名单与孤儿清理共用）。 */
export function registeredAvatarNames(db: Db): Set<string> {
  const rows = db
    .select({ avatarFile: schema.settingEntities.avatarFile })
    .from(schema.settingEntities)
    .all()
  const names = new Set<string>()
  for (const row of rows) {
    if (row.avatarFile !== null && row.avatarFile !== '') names.add(row.avatarFile)
  }
  return names
}

/** 头像文件的绝对路径；不在白名单或文件名不合规则一律拒绝（防路径穿越）。 */
export function resolveAvatarFile(
  dir: string,
  fileName: string,
  registered: ReadonlySet<string>,
): string | null {
  const safe = basename(fileName)
  if (safe !== fileName || !isAvatarFileName(safe) || !registered.has(safe)) return null
  return join(dir, safe)
}

async function removeIfUnreferenced(db: Db, dir: string, fileName: string | null): Promise<void> {
  if (fileName === null || fileName === '') return
  if (registeredAvatarNames(db).has(fileName)) return
  await rm(join(dir, fileName), { force: true }).catch(() => undefined)
}

/** 居中裁成正方形并缩到 256×256 JPEG，返回字节。 */
function renderAvatarJpeg(sourcePath: string): Buffer {
  const image = nativeImage.createFromPath(sourcePath)
  if (image.isEmpty()) {
    throw new AppError('VALIDATION_FAILED', '无法识别这张图片，请换一张 PNG / JPG / WEBP 图片。')
  }
  const size = image.getSize()
  const side = Math.min(size.width, size.height)
  if (side <= 0) {
    throw new AppError('VALIDATION_FAILED', '无法识别这张图片，请换一张 PNG / JPG / WEBP 图片。')
  }
  const square =
    size.width === size.height
      ? image
      : image.crop({
          x: Math.floor((size.width - side) / 2),
          y: Math.floor((size.height - side) / 2),
          width: side,
          height: side,
        })
  const resized = square.resize({ width: AVATAR_SIZE, height: AVATAR_SIZE, quality: 'best' })
  const jpeg = resized.toJPEG(AVATAR_JPEG_QUALITY)
  if (jpeg.length === 0) {
    throw new AppError('VALIDATION_FAILED', '图片处理失败，请换一张图片再试。')
  }
  return jpeg
}

function writeAvatarFileName(db: Db, entityId: string, fileName: string | null, nowMs: number): void {
  asPersistence(() => {
    db.update(schema.settingEntities)
      .set({ avatarFile: fileName, updatedAt: nowMs })
      .where(eq(schema.settingEntities.id, entityId))
      .run()
  })
}

export interface AvatarImportResult {
  readonly entity: SettingEntityDetail
  readonly fileName: string
}

/** 从本地图片生成头像：校验 → 裁切压缩 → 落盘 → 登记到实体。 */
export async function importAvatarFromFile(
  db: Db,
  dir: string,
  entityId: string,
  sourcePath: string,
  nowMs: number,
): Promise<AvatarImportResult> {
  const existing = getSettingEntity(db, entityId)
  if (!isAcceptedAvatarExtension(sourcePath)) {
    throw new AppError('VALIDATION_FAILED', '头像仅支持 PNG / JPG / WEBP / BMP 格式的图片。')
  }
  const info = await asPersistenceAsync(() => stat(sourcePath))
  const check = validateAvatarSource({ fileName: basename(sourcePath), bytes: info.size })
  if (!check.ok) {
    throw new AppError(
      check.problem === 'extension' ? 'VALIDATION_FAILED' : 'LIMIT_EXCEEDED',
      check.message ?? '头像不符合要求。',
    )
  }
  const jpeg = renderAvatarJpeg(sourcePath)
  if (jpeg.length > AVATAR_MAX_STORED_BYTES) {
    throw new AppError('LIMIT_EXCEEDED', '头像压缩后仍然过大，请换一张尺寸小一些的图片。')
  }
  const hash = createHash('sha256').update(jpeg).digest('hex').slice(0, 32)
  const storedName = avatarFileNameForHash(hash)
  await asPersistenceAsync(async () => {
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, storedName), jpeg)
  })
  const previous = existing.avatarFile
  writeAvatarFileName(db, entityId, storedName, nowMs)
  if (previous !== storedName) await removeIfUnreferenced(db, dir, previous)
  return { entity: getSettingEntity(db, entityId), fileName: storedName }
}

export function clearAvatar(
  db: Db,
  dir: string,
  entityId: string,
  nowMs: number,
): SettingEntityDetail {
  const existing = getSettingEntity(db, entityId)
  const previous = existing.avatarFile
  writeAvatarFileName(db, entityId, null, nowMs)
  void removeIfUnreferenced(db, dir, previous)
  return getSettingEntity(db, entityId)
}

/** 启动时清理没有任何实体引用的头像文件（换库、导入作品包后的残留）。 */
export function gcOrphanAvatarFiles(db: Db, dir: string): number {
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return 0
  }
  const registered = registeredAvatarNames(db)
  let removed = 0
  for (const entry of entries) {
    if (!isAvatarFileName(entry)) continue
    if (registered.has(entry)) continue
    try {
      rmSync(join(dir, entry), { force: true })
      removed += 1
    } catch {
      // 单个文件删不掉不影响启动
    }
  }
  return removed
}

/** 作品包导出：读取该作品所有实体的头像 base64（缺失文件跳过）。 */
export function readWorkAvatarEntries(
  db: Db,
  dir: string,
  workId: string,
): Array<{ entityKey: string; data: string }> {
  const rows = db
    .select({ id: schema.settingEntities.id, avatarFile: schema.settingEntities.avatarFile })
    .from(schema.settingEntities)
    .where(eq(schema.settingEntities.workId, workId))
    .all()
  const result: Array<{ entityKey: string; data: string }> = []
  for (const row of rows) {
    if (row.avatarFile === null || row.avatarFile === '') continue
    try {
      const bytes = readFileSync(join(dir, row.avatarFile))
      if (bytes.length === 0 || bytes.length > AVATAR_MAX_STORED_BYTES) continue
      result.push({ entityKey: row.id, data: bytes.toString('base64') })
    } catch {
      // 文件缺失时跳过这张头像，作品包其余内容照常导出。
    }
  }
  return result
}

/**
 * 作品包导入：把 base64 写成头像文件并登记到实体（在数据库事务提交后调用）。
 * 任何一张写失败只丢这张头像，不阻断导入。
 */
export function writeAvatarEntries(
  db: Db,
  dir: string,
  mapping: ReadonlyMap<string, string>,
  entries: ReadonlyArray<{ entityKey: string; data: string }>,
  nowMs: number,
): number {
  if (entries.length === 0) return 0
  try {
    mkdirSync(dir, { recursive: true })
  } catch {
    return 0
  }
  let written = 0
  for (const entry of entries) {
    const entityId = mapping.get(entry.entityKey)
    if (entityId === undefined) continue
    const bytes = Buffer.from(entry.data, 'base64')
    if (bytes.length === 0 || bytes.length > AVATAR_MAX_STORED_BYTES) continue
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 32)
    const storedName = avatarFileNameForHash(hash)
    try {
      writeFileSync(join(dir, storedName), bytes)
    } catch {
      continue
    }
    writeAvatarFileName(db, entityId, storedName, nowMs)
    written += 1
  }
  return written
}

/** 删除实体时清掉它的头像文件（实体行已删，登记集合里不再包含它）。 */
export async function removeAvatarForDeletedEntity(
  db: Db,
  dir: string,
  fileName: string | null | undefined,
): Promise<void> {
  if (fileName === undefined || fileName === null || fileName === '') return
  await removeIfUnreferenced(db, dir, fileName)
}
