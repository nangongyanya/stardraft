import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWork } from '../../src/main/services/works'
import {
  createSettingEntity,
  deleteSettingEntity,
  getSettingEntity,
  listSettingEntities,
} from '../../src/main/services/settingLibrary'
import {
  avatarsDirFor,
  clearAvatar,
  gcOrphanAvatarFiles,
  importAvatarFromFile,
  registeredAvatarNames,
  resolveAvatarFile,
} from '../../src/main/services/avatars'
import {
  buildWorkPackageForExport,
  commitWorkPackageImport,
  createWorkPackageBatchFromFile,
} from '../../src/main/services/workPackages'
import { createBackup, listBackups, restoreAvatarsFromBackup } from '../../src/main/services/backups'
import { schemaVersionOf } from '../../src/main/services/startup'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

/**
 * 头像服务在 Node 测试环境里没有真 Electron，用假的 nativeImage 走完整链路：
 * crop / resize / toJPEG 只用来产出确定字节，真实清晰度由实机验证。
 */
const FAKE_JPEG = Buffer.from('fake-jpeg-bytes-for-avatar')

vi.mock('electron', () => {
  const makeImage = (width: number, height: number) => ({
    isEmpty: () => false,
    getSize: () => ({ width, height }),
    crop: ({ width: w, height: h }: { width: number; height: number }) => makeImage(w, h),
    resize: ({ width: w, height: h }: { width: number; height: number }) => makeImage(w, h),
    toJPEG: () => FAKE_JPEG,
  })
  return {
    nativeImage: {
      createFromPath: () => makeImage(600, 800),
    },
  }
})

let testDb: TestDatabase
let avatarsDir: string
let sourcePng: string

beforeEach(() => {
  testDb = createTestDatabase()
  avatarsDir = avatarsDirFor(testDb.dir)
  sourcePng = join(testDb.dir, 'source-avatar.png')
  writeFileSync(sourcePng, Buffer.from('png-source'))
})

afterEach(() => {
  testDb.close()
})

function seed() {
  const t0 = localTime(2026, 12, 24, 10)
  const tree = createWork(testDb.db, { title: '长夜行', genre: null, synopsis: '', targetWords: null }, t0)
  const entity = createSettingEntity(
    testDb.db,
    {
      workId: tree.work.id,
      type: 'character',
      name: '沈砚',
      aliases: [],
      tags: [],
      summary: '',
      details: '',
      chapterIds: [],
    },
    t0 + 1,
  )
  return { workId: tree.work.id, entityId: entity.id, t0 }
}

describe('v1.6 设定头像服务', () => {
  it('导入头像后写文件、登记字段并可解析路径', async () => {
    const { entityId } = seed()
    const result = await importAvatarFromFile(testDb.db, avatarsDir, entityId, sourcePng, 1000)
    expect(result.entity.avatarFile).not.toBeNull()
    const fileName = result.entity.avatarFile!
    expect(fileName.endsWith('.jpg')).toBe(true)
    expect(existsSync(join(avatarsDir, fileName))).toBe(true)
    expect(registeredAvatarNames(testDb.db).has(fileName)).toBe(true)
    expect(resolveAvatarFile(avatarsDir, fileName, registeredAvatarNames(testDb.db))).not.toBeNull()
    expect(resolveAvatarFile(avatarsDir, '../evil.png', registeredAvatarNames(testDb.db))).toBeNull()
    expect(resolveAvatarFile(avatarsDir, fileName, new Set())).toBeNull()
  })

  it('清空头像会删掉没有被引用的文件', async () => {
    const { entityId } = seed()
    const imported = await importAvatarFromFile(testDb.db, avatarsDir, entityId, sourcePng, 1000)
    const fileName = imported.entity.avatarFile!
    const cleared = clearAvatar(testDb.db, avatarsDir, entityId, 2000)
    expect(cleared.avatarFile).toBeNull()
    expect(getSettingEntity(testDb.db, entityId).avatarFile).toBeNull()
    // 异步删除，给文件系统一点时间
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(existsSync(join(avatarsDir, fileName))).toBe(false)
  })

  it('拒绝不受支持的扩展名', async () => {
    const { entityId } = seed()
    const gif = join(testDb.dir, 'bad.gif')
    writeFileSync(gif, Buffer.from('gif'))
    await expect(importAvatarFromFile(testDb.db, avatarsDir, entityId, gif, 1000)).rejects.toThrow(
      /PNG/,
    )
  })

  it('孤儿头像在启动清理时被删除', async () => {
    const { entityId } = seed()
    await importAvatarFromFile(testDb.db, avatarsDir, entityId, sourcePng, 1000)
    mkdirSync(avatarsDir, { recursive: true })
    writeFileSync(join(avatarsDir, 'aaaaaaaaaaaaaaaa.jpg'), Buffer.from('orphan'))
    const removed = gcOrphanAvatarFiles(testDb.db, avatarsDir)
    expect(removed).toBe(1)
    expect(existsSync(join(avatarsDir, 'aaaaaaaaaaaaaaaa.jpg'))).toBe(false)
  })

  it('删除实体后头像文件由删除流程清理', async () => {
    const { entityId } = seed()
    const imported = await importAvatarFromFile(testDb.db, avatarsDir, entityId, sourcePng, 1000)
    const fileName = imported.entity.avatarFile!
    deleteSettingEntity(testDb.db, entityId)
    // handlers 才会删文件；这里验证实体删掉后文件已成孤儿
    expect(registeredAvatarNames(testDb.db).has(fileName)).toBe(false)
    expect(gcOrphanAvatarFiles(testDb.db, avatarsDir)).toBe(1)
  })

  it('作品包 v6 导出带头像、导入后还原', async () => {
    const { workId, entityId } = seed()
    const imported = await importAvatarFromFile(testDb.db, avatarsDir, entityId, sourcePng, 1000)
    const exported = buildWorkPackageForExport(testDb.db, workId, 2000, '1.6.0', avatarsDir)
    const packagePath = join(testDb.dir, 'export.stardraft')
    writeFileSync(packagePath, exported.data)
    const batch = await createWorkPackageBatchFromFile(packagePath, 2500)
    const summary = commitWorkPackageImport(testDb.db, batch.batchId, 3000, avatarsDir)
    expect(summary.title).toBe('长夜行')
    const entities = listSettingEntities(testDb.db, summary.id)
    expect(entities.length).toBe(1)
    expect(entities[0]!.avatarFile).toBe(imported.entity.avatarFile)
    expect(existsSync(join(avatarsDir, entities[0]!.avatarFile!))).toBe(true)
  })

  it('头像跟着备份走，并能在恢复时还原目录', async () => {
    const { entityId } = seed()
    const imported = await importAvatarFromFile(testDb.db, avatarsDir, entityId, sourcePng, 1000)
    const fileName = imported.entity.avatarFile!
    const backupsDir = join(testDb.dir, 'backups')
    const summary = await createBackup(
      testDb.handle,
      backupsDir,
      'manual',
      5000,
      '1.6.0',
      schemaVersionOf(testDb.handle),
      avatarsDir,
    )
    const stored = (await listBackups(backupsDir)).find((backup) => backup.id === summary.id)
    expect(stored?.manifest?.avatars?.count).toBe(1)
    // 模拟数据目录里头像丢失/多出残留后从备份恢复
    const brokenDir = join(testDb.dir, 'broken-avatars')
    mkdirSync(brokenDir, { recursive: true })
    writeFileSync(join(brokenDir, 'leftover.jpg'), Buffer.from('leftover'))
    const restored = await restoreAvatarsFromBackup(backupsDir, summary.id, brokenDir)
    expect(restored).toBe(1)
    expect(readdirSync(brokenDir)).toEqual([fileName])
  })
})
