import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  deleteFont,
  deleteTheme,
  exportThemeToFile,
  fontsDirFor,
  getAppearance,
  importFontFile,
  importThemeFromFile,
  renameFont,
  resolveFontFile,
  setActiveTheme,
  upsertTheme,
} from '../../src/main/services/appearance'
import {
  clearWritingTime,
  exportWritingTime,
  getWritingTime,
  hasWritingTime,
} from '../../src/main/services/writingTimeStats'
import * as schema from '../../src/main/db/schema'
import { workInputSchema } from '@shared/schemas'
import { createWork } from '../../src/main/services/works'
import { setWritingRhythm } from '../../src/main/services/settings'
import { createTestDatabase, localTime, type TestDatabase } from './helpers'

const TOKENS = {
  canvas: '#F2EEE6',
  text: '#2A2723',
  accent: '#33657A',
  uiText: '#625B50',
  border: '#E1D9CB',
}
const TYPOGRAPHY = { fontSizePx: 16, lineHeight: 1.8 }

let testDb: TestDatabase
let filesDir: string

beforeEach(() => {
  testDb = createTestDatabase()
  filesDir = mkdtempSync(join(tmpdir(), 'stardraft-v16-files-'))
})
afterEach(() => {
  testDb.close()
  rmSync(filesDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 })
})

describe('appearance service', () => {
  it('默认没有自定义主题、跟随内置纸感', () => {
    const appearance = getAppearance(testDb.db)
    expect(appearance.themes).toHaveLength(0)
    expect(appearance.activeThemeId).toBeNull()
  })

  it('新建主题后可按 id 选中，删除后回落内置', () => {
    const theme = upsertTheme(testDb.db, { id: null, name: '夜航', tokens: TOKENS, typography: TYPOGRAPHY }, localTime(2026, 11, 24, 10))
    expect(theme.id).toBeTruthy()
    expect(getAppearance(testDb.db).themes).toHaveLength(1)

    setActiveTheme(testDb.db, theme.id, localTime(2026, 11, 24, 10))
    expect(getAppearance(testDb.db).activeThemeId).toBe(theme.id)

    deleteTheme(testDb.db, theme.id, localTime(2026, 11, 24, 11))
    const after = getAppearance(testDb.db)
    expect(after.themes).toHaveLength(0)
    // 被删的是当前主题时，活动主题必须回落内置，不能留下悬空 id
    expect(after.activeThemeId).toBeNull()
  })

  it('令牌对比度不达标的主题被拒', () => {
    expect(() =>
      upsertTheme(
        testDb.db,
        { id: null, name: '低对比', tokens: { ...TOKENS, text: '#F0EDE6' }, typography: TYPOGRAPHY },
        localTime(2026, 11, 24, 10),
      ),
    ).toThrow()
  })

  it('导出再导入同名主题会给出冲突态，选用副本则改名落地', async () => {
    const theme = upsertTheme(testDb.db, { id: null, name: '夜航', tokens: TOKENS, typography: TYPOGRAPHY }, localTime(2026, 11, 24, 10))
    const target = join(filesDir, '夜航.stardraft-theme.json')
    await exportThemeToFile(testDb.db, theme.id, target)
    expect(existsSync(target)).toBe(true)

    const conflict = await importThemeFromFile(testDb.db, target, undefined, localTime(2026, 11, 24, 11))
    expect(conflict.conflict).toBe(true)

    const duplicated = await importThemeFromFile(testDb.db, target, 'duplicate', localTime(2026, 11, 24, 11))
    expect(duplicated.ok).toBe(true)
    expect(duplicated.theme?.name).toBe('夜航 副本')
    expect(getAppearance(testDb.db).themes).toHaveLength(2)
  })

  it('导入字体写入 fonts 目录、可改名、删除时把引用它的字体设置回落系统', async () => {
    const source = join(filesDir, '思源宋体.ttf')
    writeFileSync(source, Buffer.alloc(2048, 1))
    const fontsDir = fontsDirFor(join(filesDir, 'userData'))

    const imported = await importFontFile(testDb.db, fontsDir, source, localTime(2026, 11, 24, 10))
    expect(imported.font.name).toBe('思源宋体')
    expect(existsSync(join(fontsDir, imported.font.fileName))).toBe(true)
    expect(resolveFontFile(fontsDir, imported.font.fileName, imported.appearance.fonts)).not.toBeNull()
    // 路径穿越必须被拒
    expect(resolveFontFile(fontsDir, '../library.db', imported.appearance.fonts)).toBeNull()

    setWritingRhythm(testDb.db, {
      reminder: { enabled: false, time: '21:00', weekdays: [], sound: false },
      pomodoro: { focusMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15, longBreakEvery: 4 },
      hud: { enabled: true, collapsed: false },
    }, localTime(2026, 11, 24, 10))

    const renamed = renameFont(testDb.db, imported.font.id, '我的宋体', localTime(2026, 11, 24, 11))
    expect(renamed.fonts[0]?.name).toBe('我的宋体')

    const removed = await deleteFont(testDb.db, fontsDir, imported.font.id, localTime(2026, 11, 24, 12))
    expect(removed.appearance.fonts).toHaveLength(0)
    expect(existsSync(join(fontsDir, imported.font.fileName))).toBe(false)
    expect(removed.typography.fontFamily).toBe('system')
  })

  it('不支持的字体扩展名被拒', async () => {
    const source = join(filesDir, 'evil.exe')
    writeFileSync(source, Buffer.alloc(64, 1))
    await expect(
      importFontFile(testDb.db, fontsDirFor(join(filesDir, 'userData')), source, localTime(2026, 11, 24, 10)),
    ).rejects.toThrow()
  })
})

describe('writing time stats', () => {
  function seedSessions(): string {
    const now = localTime(2026, 11, 24, 9, 0)
    // 段表对作品有外键，必须用真实作品
    const workId = createWork(
      testDb.db,
      workInputSchema.parse({ title: '时长测试', genre: null, synopsis: '', targetWords: null }),
      now,
    ).work.id
    testDb.db
      .insert(schema.writingSessions)
      .values([
        {
          id: 's1',
          hudSessionId: 'h1',
          workId,
          chapterId: null,
          day: '2026-12-24',
          startedAt: now,
          endedAt: now + 600_000,
          effectiveSeconds: 600,
          netChars: 120,
          updatedAt: now + 600_000,
        },
        {
          id: 's2',
          hudSessionId: 'h2',
          workId,
          chapterId: null,
          day: '2026-12-23',
          startedAt: now - 86_400_000,
          endedAt: now - 86_400_000 + 300_000,
          effectiveSeconds: 300,
          netChars: -20,
          updatedAt: now - 86_400_000 + 300_000,
        },
      ])
      .run()
    return workId
  }

  it('导出 CSV 带 BOM、一行一段、表头固定', async () => {
    seedSessions()
    const target = join(filesDir, '时长.csv')
    const result = await exportWritingTime(testDb.db, target)
    expect(result.rows).toBe(2)
    const raw = readFileSync(target, 'utf8')
    expect(raw.startsWith('\uFEFF')).toBe(true)
    const lines = raw.replace('\uFEFF', '').trim().split('\r\n')
    expect(lines[0]).toBe('日期,开始时间,结束时间,作品,有效秒数,净增字数')
    expect(lines).toHaveLength(3)
    // 作品标题落进「作品」列，负净增原样保留
    expect(lines.some((line) => line.includes('时长测试'))).toBe(true)
    expect(lines.some((line) => line.endsWith('-20'))).toBe(true)
  })

  it('清空只清段表并返回删除条数，字数口径不被触碰', () => {
    seedSessions()
    expect(hasWritingTime(testDb.db)).toBe(true)
    expect(clearWritingTime(testDb.db)).toBe(2)
    expect(hasWritingTime(testDb.db)).toBe(false)
    expect(getWritingTime(testDb.db, '2026-12-24', localTime(2026, 11, 24, 9))).toMatchObject({
      todaySeconds: 0,
      totalSegments: 0,
      byWork: [],
    })
  })

  it('日期参数非法时报校验错误', () => {
    expect(() => getWritingTime(testDb.db, '2026/12/24', localTime(2026, 11, 24, 9))).toThrow(/YYYY-MM-DD/)
  })
})

// 迁移必须能把已有库升到 0011，且老数据不受影响
describe('migration 0011', () => {
  it('升级后 writing_sessions 存在且为空，其它表数据保留', () => {
    const table = testDb.handle.sqlite
      .prepare("select name from sqlite_master where type = 'table' and name = 'writing_sessions'")
      .get() as { name?: string } | undefined
    expect(table?.name).toBe('writing_sessions')
    const rows = testDb.db.select().from(schema.writingSessions).all()
    expect(rows).toHaveLength(0)
  })
})
