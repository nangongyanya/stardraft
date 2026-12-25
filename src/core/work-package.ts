import { strToU8, unzipSync, zipSync } from 'fflate'
import type { z } from 'zod'
import {
  workPackageManifestSchema,
  workPackagePayloadSchema,
  workPackageV2PayloadSchema,
  workPackageV3PayloadSchema,
  workPackageV4PayloadSchema,
  workPackageV5PayloadSchema,
  workPackageV6PayloadSchema,
} from '@shared/schemas'
import { canJoinRelationship } from './setting-types'

export type WorkPackageV1Payload = z.infer<typeof workPackagePayloadSchema>
export type WorkPackageV2Payload = z.infer<typeof workPackageV2PayloadSchema>
export type WorkPackageV3Payload = z.infer<typeof workPackageV3PayloadSchema>
export type WorkPackageV4Payload = z.infer<typeof workPackageV4PayloadSchema>
export type WorkPackageV5Payload = z.infer<typeof workPackageV5PayloadSchema>
export type WorkPackageV6Payload = z.infer<typeof workPackageV6PayloadSchema>
export type WorkPackagePayload = WorkPackageV6Payload

export type ParsedWorkPackage =
  | { version: 1; payload: WorkPackageV1Payload }
  | { version: 2; payload: WorkPackageV2Payload }
  | { version: 3; payload: WorkPackageV3Payload }
  | { version: 4; payload: WorkPackageV4Payload }
  | { version: 5; payload: WorkPackageV5Payload }
  | { version: 6; payload: WorkPackageV6Payload }

export const WORK_PACKAGE_FORMAT = 'stardraft-work-package'
export const WORK_PACKAGE_VERSION = 6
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

function validateBaseLinks(
  payload:
    | WorkPackageV2Payload
    | WorkPackageV3Payload
    | WorkPackageV4Payload
    | WorkPackageV5Payload
    | WorkPackageV6Payload,
): Set<string> {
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

function validateEntities(payload: { settingEntities: WorkPackageV3Payload['settingEntities']; characterRelationships: WorkPackageV3Payload['characterRelationships'] }, chapterKeys: Set<string>): void {
  const entityByKey = new Map<string, WorkPackageV3Payload['settingEntities'][number]>()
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
      throw new WorkPackageError('无法读取作品包：角色关系引用了不存在的设定实体。')
    }
    if (!canJoinRelationship(left.type) || !canJoinRelationship(right.type)) {
      throw new WorkPackageError('无法读取作品包：角色关系的两端必须都是人物或生物。')
    }
    if (left.key === right.key) {
      throw new WorkPackageError('无法读取作品包：角色关系不能连接同一个实体。')
    }
    const [low, high] = left.key < right.key ? [left.key, right.key] : [right.key, left.key]
    const identity = `${low}\u0000${high}\u0000${relationship.name}`
    if (seenRelationships.has(identity)) {
      throw new WorkPackageError('无法读取作品包：角色关系重复。')
    }
    seenRelationships.add(identity)
  }

}

function validateV3Timeline(payload: Pick<WorkPackageV3Payload, 'timelineEvents'>, chapterKeys: Set<string>): void {
  for (const event of payload.timelineEvents) {
    if (new Set(event.chapterKeys).size !== event.chapterKeys.length) {
      throw new WorkPackageError('无法读取作品包：时间线事件关联章节标识重复。')
    }
    if (event.chapterKeys.some((key) => !chapterKeys.has(key))) {
      throw new WorkPackageError('无法读取作品包：时间线事件关联了不存在的章节。')
    }
  }
}

function validateV3(payload: WorkPackageV3Payload, chapterKeys: Set<string>): void {
  validateEntities(payload, chapterKeys)
  validateV3Timeline(payload, chapterKeys)
}

function validateV4(payload: WorkPackageV4Payload, chapterKeys: Set<string>): void {
  validateEntities(payload, chapterKeys)
  const volumeKeys = new Set<string>()
  for (const volume of payload.volumes) {
    if (volumeKeys.has(volume.key)) throw new WorkPackageError('无法读取作品包：卷标识重复或无效。')
    volumeKeys.add(volume.key)
  }
  const entityKeys = new Set(payload.settingEntities.map((entity) => entity.key))
  const threadKeys = new Set<string>()
  for (const thread of payload.plotThreads) {
    if (threadKeys.has(thread.key)) throw new WorkPackageError('无法读取作品包：情节线标识重复或无效。')
    threadKeys.add(thread.key)
    const commitment = thread.commitment
    if (commitment === null) continue
    for (const key of [commitment.expectedFromChapterKey, commitment.expectedToChapterKey, commitment.lastProgressChapterKey, commitment.resolvedChapterKey]) {
      if (key !== null && !chapterKeys.has(key)) throw new WorkPackageError('无法读取作品包：承诺引用了不存在的章节。')
    }
    for (const item of commitment.evidence) {
      if (item.chapterKey !== null && !chapterKeys.has(item.chapterKey)) throw new WorkPackageError('无法读取作品包：承诺证据引用了不存在的章节。')
    }
  }
  const timelineKeys = new Set<string>()
  for (const event of payload.timelineEvents) {
    if (timelineKeys.has(event.key)) throw new WorkPackageError('无法读取作品包：时间线事件标识重复或无效。')
    timelineKeys.add(event.key)
    const linked = new Set<string>()
    for (const link of event.links) {
      if (linked.has(link.chapterKey)) throw new WorkPackageError('无法读取作品包：时间线事件关联章节标识重复。')
      linked.add(link.chapterKey)
      if (!chapterKeys.has(link.chapterKey)) throw new WorkPackageError('无法读取作品包：时间线事件关联了不存在的章节。')
    }
  }
  const entryKeys = new Set<string>()
  for (const entry of payload.storyEntries) {
    if (entryKeys.has(entry.key)) throw new WorkPackageError('无法读取作品包：故事记忆标识重复或无效。')
    entryKeys.add(entry.key)
    if (entry.subjectEntityKey !== null && !entityKeys.has(entry.subjectEntityKey)) throw new WorkPackageError('无法读取作品包：故事记忆引用了不存在的设定实体。')
    for (const key of [entry.scopeFromChapterKey, entry.scopeToChapterKey]) {
      if (key !== null && !chapterKeys.has(key)) throw new WorkPackageError('无法读取作品包：故事记忆的生效范围引用了不存在的章节。')
    }
    for (const evidence of entry.evidence) {
      if (evidence.chapterKey !== null && !chapterKeys.has(evidence.chapterKey)) throw new WorkPackageError('无法读取作品包：故事记忆证据引用了不存在的章节。')
    }
  }
  const summaryKeys = new Set<string>()
  for (const summary of payload.storySummaries) {
    if (summaryKeys.has(summary.key)) throw new WorkPackageError('无法读取作品包：摘要标识重复或无效。')
    summaryKeys.add(summary.key)
    const targetExists = summary.targetKind === 'chapter' ? chapterKeys.has(summary.targetKey) : volumeKeys.has(summary.targetKey)
    if (!targetExists) throw new WorkPackageError('无法读取作品包：摘要目标不存在。')
  }
  const voiceKeys = new Set<string>()
  for (const profile of payload.storyVoiceProfiles) {
    if (voiceKeys.has(profile.key)) throw new WorkPackageError('无法读取作品包：文风档案标识重复或无效。')
    voiceKeys.add(profile.key)
    if (profile.scope === 'narrative' && profile.entityKey !== null) throw new WorkPackageError('无法读取作品包：叙述文风档案不能关联具体人物。')
    if (profile.entityKey !== null && !entityKeys.has(profile.entityKey)) throw new WorkPackageError('无法读取作品包：文风档案引用了不存在的设定实体。')
    for (const sample of profile.samples) {
      if (sample.chapterKey !== null && !chapterKeys.has(sample.chapterKey)) throw new WorkPackageError('无法读取作品包：文风样段引用了不存在的章节。')
    }
  }
}

function validateV5Creation(payload: WorkPackageV5Payload): void {
  const volumeKeys = new Set(payload.volumes.map((volume) => volume.key))
  const chapterKeys = new Set(payload.volumes.flatMap((volume) => volume.chapters.map((chapter) => chapter.key)))
  const threadKeys = new Set(payload.plotThreads.map((thread) => thread.key))
  const entityKeys = new Set(payload.settingEntities.map((entity) => entity.key))
  for (const plan of payload.creationPlans.arcPlans) {
    if (!volumeKeys.has(plan.volumeKey)) throw new WorkPackageError('无法读取作品包：弧线规划引用了不存在的卷。')
    for (const thread of plan.threads) if (!threadKeys.has(thread.threadKey)) throw new WorkPackageError('无法读取作品包：弧线规划引用了不存在的情节线。')
  }
  for (const plan of payload.creationPlans.chapterPlans) {
    if (!chapterKeys.has(plan.chapterKey)) throw new WorkPackageError('无法读取作品包：章节蓝图引用了不存在的章节。')
    for (const thread of plan.threads) if (!threadKeys.has(thread.threadKey)) throw new WorkPackageError('无法读取作品包：章节蓝图引用了不存在的情节线。')
    for (const scene of plan.scenes) {
      for (const entity of scene.entityKeys) if (!entityKeys.has(entity)) throw new WorkPackageError('无法读取作品包：场景计划引用了不存在的设定实体。')
      for (const thread of scene.threads) if (!threadKeys.has(thread.threadKey)) throw new WorkPackageError('无法读取作品包：场景计划引用了不存在的情节线。')
    }
  }
}

function validateV6Avatars(payload: WorkPackageV6Payload): void {
  const entityKeys = new Set(payload.settingEntities.map((entity) => entity.key))
  const seen = new Set<string>()
  for (const avatar of payload.avatars) {
    if (!entityKeys.has(avatar.entityKey)) throw new WorkPackageError('无法读取作品包：头像引用了不存在的设定实体。')
    if (seen.has(avatar.entityKey)) throw new WorkPackageError('无法读取作品包：同一实体出现多张头像。')
    seen.add(avatar.entityKey)
    if (!/^[A-Za-z0-9+/]+={0,2}$/u.test(avatar.data)) throw new WorkPackageError('无法读取作品包：头像数据格式不正确。')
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

  let version: 1 | 2 | 3 | 4 | 5 | 6
  let parsed:
    | WorkPackageV1Payload
    | WorkPackageV2Payload
    | WorkPackageV3Payload
    | WorkPackageV4Payload
    | WorkPackageV5Payload
    | WorkPackageV6Payload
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
  } else if (manifest.data.version === 3) {
    const result = workPackageV3PayloadSchema.safeParse(payloadJson)
    if (!result.success) throw new WorkPackageError('无法读取作品包：内容格式不正确。')
    const chapterKeys = validateBaseLinks(result.data)
    validateV3(result.data, chapterKeys)
    version = 3
    parsed = result.data
  } else if (manifest.data.version === 4) {
    const result = workPackageV4PayloadSchema.safeParse(payloadJson)
    if (!result.success) throw new WorkPackageError('无法读取作品包：内容格式不正确。')
    const chapterKeys = validateBaseLinks(result.data)
    validateV4(result.data, chapterKeys)
    version = 4
    parsed = result.data
  } else if (manifest.data.version === 5) {
    const result = workPackageV5PayloadSchema.safeParse(payloadJson)
    if (!result.success) throw new WorkPackageError('无法读取作品包：内容格式不正确。')
    const chapterKeys = validateBaseLinks(result.data)
    validateV4(result.data, chapterKeys)
    validateV5Creation(result.data)
    version = 5
    parsed = result.data
  } else {
    const result = workPackageV6PayloadSchema.safeParse(payloadJson)
    if (!result.success) throw new WorkPackageError('无法读取作品包：内容格式不正确。')
    const chapterKeys = validateBaseLinks(result.data)
    validateV4(result.data, chapterKeys)
    validateV5Creation(result.data)
    validateV6Avatars(result.data)
    version = 6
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
  if (version === 3) return { version: 3, payload: parsed as WorkPackageV3Payload }
  if (version === 4) return { version: 4, payload: parsed as WorkPackageV4Payload }
  if (version === 5) return { version: 5, payload: parsed as WorkPackageV5Payload }
  return { version: 6, payload: parsed as WorkPackageV6Payload }
}
