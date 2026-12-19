import { strToU8, unzipSync, zipSync } from 'fflate'
import type { z } from 'zod'
import {
  workPackageManifestSchema,
  workPackagePayloadSchema,
  workPackageV2PayloadSchema,
} from '@shared/schemas'

export type WorkPackageV1Payload = z.infer<typeof workPackagePayloadSchema>
export type WorkPackagePayload = z.infer<typeof workPackageV2PayloadSchema>

export type ParsedWorkPackage =
  | { version: 1; payload: WorkPackageV1Payload }
  | { version: 2; payload: WorkPackagePayload }

export const WORK_PACKAGE_FORMAT = 'stardraft-work-package'
export const WORK_PACKAGE_VERSION = 2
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

  let parsed: WorkPackageV1Payload | WorkPackagePayload
  if (manifest.data.version === 1) {
    const result = workPackagePayloadSchema.safeParse(payloadJson)
    if (!result.success) throw new WorkPackageError('无法读取作品包：内容格式不正确。')
    parsed = result.data
  } else {
    const result = workPackageV2PayloadSchema.safeParse(payloadJson)
    if (!result.success) throw new WorkPackageError('无法读取作品包：内容格式不正确。')
    const chapterKeys = new Set<string>()
    for (const volume of result.data.volumes) {
      for (const chapter of volume.chapters) {
        if (chapterKeys.has(chapter.key)) {
          throw new WorkPackageError('无法读取作品包：章节标识重复或无效。')
        }
        chapterKeys.add(chapter.key)
      }
    }
    for (const thread of result.data.plotThreads) {
      if (new Set(thread.chapterKeys).size !== thread.chapterKeys.length) {
        throw new WorkPackageError('无法读取作品包：情节线关联章节标识重复。')
      }
      if (thread.chapterKeys.some((key) => !chapterKeys.has(key))) {
        throw new WorkPackageError('无法读取作品包：情节线关联了不存在的章节。')
      }
    }
    parsed = result.data
  }

  if (parsed.volumes.length > WORK_PACKAGE_MAX_VOLUMES) {
    throw new WorkPackageError('作品包的卷数量超出限制，无法导入。')
  }
  const chapterCount = parsed.volumes.reduce((sum, volume) => sum + volume.chapters.length, 0)
  if (chapterCount > WORK_PACKAGE_MAX_CHAPTERS) {
    throw new WorkPackageError('作品包的章节数量超出限制，无法导入。')
  }
  if (manifest.data.version === 1) return { version: 1, payload: parsed as WorkPackageV1Payload }
  return { version: 2, payload: parsed as WorkPackagePayload }
}
