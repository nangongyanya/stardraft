import { strToU8, unzipSync, zipSync } from 'fflate'
import type { z } from 'zod'
import {
  workPackageManifestSchema,
  workPackagePayloadSchema,
  workPackageV2PayloadSchema,
  workPackageV3PayloadSchema,
} from '@shared/schemas'

export type WorkPackageV1Payload = z.infer<typeof workPackagePayloadSchema>
export type WorkPackageV2Payload = z.infer<typeof workPackageV2PayloadSchema>
export type WorkPackagePayload = z.infer<typeof workPackageV3PayloadSchema>

export type ParsedWorkPackage =
  | { version: 1; payload: WorkPackageV1Payload }
  | { version: 2; payload: WorkPackageV2Payload }
  | { version: 3; payload: WorkPackagePayload }

export const WORK_PACKAGE_FORMAT = 'stardraft-work-package'
export const WORK_PACKAGE_VERSION = 3
export const WORK_PACKAGE_EXTENSION = '.stardraft'
export const WORK_PACKAGE_MAX_BYTES = 20 * 1024 * 1024
export const WORK_PACKAGE_MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024
export const WORK_PACKAGE_MAX_CHAPTERS = 5000
export const WORK_PACKAGE_MAX_VOLUMES = 500

export class WorkPackageError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WorkPackageError'
  }
}

export function buildWorkPackage(
  payload: WorkPackagePayload,
  exportedAt: number,
  appVersion: string,
): Uint8Array {
  const manifest = {
    format: WORK_PACKAGE_FORMAT,
    version: WORK_PACKAGE_VERSION,
    exportedAt,
    appVersion,
  }
  return zipSync(
    {
      'manifest.json': strToU8(JSON.stringify(manifest)),
      'work.json': strToU8(JSON.stringify(payload)),
    },
    { level: 6 },
  )
}

function validateBaseLinks(payload: WorkPackageV2Payload | WorkPackagePayload): Set<string> {
  const chapterKeys = new Set<string>()
  for (const volume of payload.volumes) {
    for (const chapter of volume.chapters) {
      if (chapterKeys.has(chapter.key)) {
        throw new WorkPackageError('无法读取作品包：章节标识重复或无效。')
      }
      chapterKeys.add(chapter.key)
    }
  }
  for (const thread of payload.plotThreads) {
    if (new Set(thread.chapterKeys).size !== thread.chapterKeys.length) {
      throw new WorkPackageError('无法读取作品包：情节线关联章节标识重复。')
    }
    if (thread.chapterKeys.some((key) => !chapterKeys.has(key))) {
      throw new WorkPackageError('无法读取作品包：情节线关联了不存在的章节。')
    }
  }
  return chapterKeys
}

function validateV3(payload: WorkPackagePayload, chapterKeys: Set<string>): void {
  const entityByKey = new Map<string, WorkPackagePayload['settingEntities'][number]>()
  for (const entity of payload.settingEntities) {
    if (entityByKey.has(entity.key)) {
      throw new WorkPackageError('无法读取作品包：设定实体标识重复或无效。')
    }
    if (new Set(entity.chapterKeys).size !== entity.chapterKeys.length) {
      throw new WorkPackageError('无法读取作品包：设定实体关联章节标识重复。')
    }
    if (entity.chapterKeys.some((key) => !chapterKeys.has(key))) {
      throw new WorkPackageError('无法读取作品包：设定实体关联了不存在的章节。')
    }
    entityByKey.set(entity.key, entity)
  }

  const seenRelationships = new Set<string>()
  for (const relationship of payload.characterRelationships) {
    const left = entityByKey.get(relationship.characterAKey)
    const right = entityByKey.get(relationship.characterBKey)
    if (left === undefined || right === undefined) {
      throw new WorkPackageError('无法读取作品包：人物关系引用了不存在的设定实体。')
    }
    if (left.type !== 'character' || right.type !== 'character') {
      throw new WorkPackageError('无法读取作品包：人物关系的两端必须都是人物。')
    }
    if (left.key === right.key) {
      throw new WorkPackageError('无法读取作品包：人物关系不能连接同一个人物。')
    }
    const [low, high] = left.key < right.key ? [left.key, right.key] : [right.key, left.key]
    const identity = `${low}\u0000${high}\u0000${relationship.name}`
    if (seenRelationships.has(identity)) {
      throw new WorkPackageError('无法读取作品包：人物关系重复。')
    }
    seenRelationships.add(identity)
  }

  for (const event of payload.timelineEvents) {
    if (new Set(event.chapterKeys).size !== event.chapterKeys.length) {
      throw new WorkPackageError('无法读取作品包：时间线事件关联章节标识重复。')
    }
    if (event.chapterKeys.some((key) => !chapterKeys.has(key))) {
      throw new WorkPackageError('无法读取作品包：时间线事件关联了不存在的章节。')
    }
  }
}

export function parseWorkPackage(bytes: Uint8Array): ParsedWorkPackage {
  if (bytes.length > WORK_PACKAGE_MAX_BYTES) {
    throw new WorkPackageError('作品包文件过大，无法导入。')
  }
  let archive: Record<string, Uint8Array>
  try {
    archive = unzipSync(bytes)
  } catch {
    throw new WorkPackageError('无法读取作品包：文件已损坏或不是有效的作品包。')
  }
  const keys = Object.keys(archive)
  if (keys.length !== 2 || !keys.includes('manifest.json') || !keys.includes('work.json')) {
    throw new WorkPackageError('无法读取作品包：文件结构不符合要求。')
  }
  const totalBytes = keys.reduce((sum, key) => sum + (archive[key]?.length ?? 0), 0)
  if (totalBytes > WORK_PACKAGE_MAX_UNCOMPRESSED_BYTES) {
    throw new WorkPackageError('作品包解压后过大，无法导入。')
  }
  let manifestJson: unknown
  let payloadJson: unknown
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true })
    manifestJson = JSON.parse(decoder.decode(archive['manifest.json'])) as unknown
    payloadJson = JSON.parse(decoder.decode(archive['work.json'])) as unknown
  } catch {
    throw new WorkPackageError('无法读取作品包：内容不是有效的 UTF-8 数据。')
  }
  const manifest = workPackageManifestSchema.safeParse(manifestJson)
  if (!manifest.success) throw new WorkPackageError('无法读取作品包：文件格式或版本不受支持。')

  let version: 1 | 2 | 3
  let parsed: WorkPackageV1Payload | WorkPackageV2Payload | WorkPackagePayload
  if (manifest.data.version === 1) {
    const result = workPackagePayloadSchema.safeParse(payloadJson)
    if (!result.success) throw new WorkPackageError('无法读取作品包：内容格式不正确。')
    version = 1
    parsed = result.data
  } else if (manifest.data.version === 2) {
    const result = workPackageV2PayloadSchema.safeParse(payloadJson)
    if (!result.success) throw new WorkPackageError('无法读取作品包：内容格式不正确。')
    validateBaseLinks(result.data)
    version = 2
    parsed = result.data
  } else {
    const result = workPackageV3PayloadSchema.safeParse(payloadJson)
    if (!result.success) throw new WorkPackageError('无法读取作品包：内容格式不正确。')
    const chapterKeys = validateBaseLinks(result.data)
    validateV3(result.data, chapterKeys)
    version = 3
    parsed = result.data
  }

  if (parsed.volumes.length > WORK_PACKAGE_MAX_VOLUMES) {
    throw new WorkPackageError('作品包的卷数量超出限制，无法导入。')
  }
  const chapterCount = parsed.volumes.reduce((sum, volume) => sum + volume.chapters.length, 0)
  if (chapterCount > WORK_PACKAGE_MAX_CHAPTERS) {
    throw new WorkPackageError('作品包的章节数量超出限制，无法导入。')
  }
  if (version === 1) return { version: 1, payload: parsed as WorkPackageV1Payload }
  if (version === 2) return { version: 2, payload: parsed as WorkPackageV2Payload }
  return { version: 3, payload: parsed as WorkPackagePayload }
}
