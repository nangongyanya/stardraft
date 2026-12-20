import { describe, expect, it } from 'vitest'
import { strToU8, unzipSync, zipSync } from 'fflate'
import {
  IMPORT_MAX_FILE_BYTES,
  decodeImportText,
  titleFromImportFileName,
} from '../../src/core/import-text'
import {
  WorkPackageError,
  parseWorkPackage,
  type WorkPackageV3Payload,
} from '../../src/core/work-package'
import { isAutoBackupDue } from '../../src/main/services/backups'

const encoder = new TextEncoder()

describe('text import decoding', () => {
  it('accepts UTF-8 with BOM, normalizes newlines and counts words', () => {
    const result = decodeImportText(encoder.encode('\uFEFF第一段\r\n\r\n第二段，带标点。\n'), '一.txt')
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.doc.content).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: '第一段' }] },
      { type: 'paragraph', content: [{ type: 'text', text: '第二段，带标点。' }] },
    ])
    expect(result.wordCount).toBe(11)
  })

  it('rejects invalid UTF-8, empty files and oversized files', () => {
    expect(decodeImportText(new Uint8Array([0xff, 0xfe, 0xfd]), 'a.txt')).toMatchObject({
      ok: false,
      code: 'encoding',
    })
    expect(decodeImportText(encoder.encode('  \n\t'), 'a.txt')).toMatchObject({
      ok: false,
      code: 'empty',
    })
    expect(decodeImportText(new Uint8Array(IMPORT_MAX_FILE_BYTES + 1), 'a.txt')).toMatchObject({
      ok: false,
      code: 'too_large',
    })
  })

  it('derives a chapter title from the filename', () => {
    expect(titleFromImportFileName('C:\\books\\第一章.MD')).toBe('第一章')
    expect(titleFromImportFileName('.md')).toBe('新章节')
  })
})

describe('work package format', () => {
  const payload: WorkPackageV3Payload = {
    title: '长夜行',
    genre: null,
    synopsis: '',
    targetWords: null,
    workOutline: '作品大纲',
    volumes: [
      {
        title: '第一卷',
        chapters: [
          {
            key: 'chapter-snow',
            title: '雪落',
            content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '正文' }] }] },
            status: 'draft',
            outline: '章节大纲',
          },
        ],
      },
    ],
    plotThreads: [],
    settingEntities: [],
    characterRelationships: [],
    timelineEvents: [],
  }

  it('round-trips a package through ZIP', () => {
    const bytes = zipSync({
      'manifest.json': strToU8(JSON.stringify({ format: 'stardraft-work-package', version: 3, exportedAt: 123, appVersion: '0.4.0' })),
      'work.json': strToU8(JSON.stringify(payload)),
    })
    const entries = Object.keys(unzipSync(bytes))
    expect(entries.sort()).toEqual(['manifest.json', 'work.json'])
    expect(parseWorkPackage(bytes)).toEqual({ version: 3, payload })
  })

  it('rejects bad archives, missing entries and unsupported versions', () => {
    expect(() => parseWorkPackage(new Uint8Array([1, 2, 3]))).toThrow(WorkPackageError)
    const extra = zipSync({ 'manifest.json': strToU8('{}'), 'work.json': strToU8('{}'), 'x.txt': strToU8('x') })
    expect(() => parseWorkPackage(extra)).toThrow(/结构不符合/)
    const manifest = { format: 'stardraft-work-package', version: 99, exportedAt: 1, appVersion: 'x' }
    const unsupported = zipSync({
      'manifest.json': strToU8(JSON.stringify(manifest)),
      'work.json': strToU8(JSON.stringify(payload)),
    })
    expect(() => parseWorkPackage(unsupported)).toThrow(/格式或版本/)
  })

  it('still parses a v0.2 package manifest and payload as version 1', () => {
    const v1 = {
      title: '旧作品',
      genre: null,
      synopsis: '',
      targetWords: null,
      volumes: [
        {
          title: '第一卷',
          chapters: [{ title: '旧章', content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: '旧正文' }] }] } }],
        },
      ],
    }
    const bytes = zipSync({
      'manifest.json': strToU8(
        JSON.stringify({ format: 'stardraft-work-package', version: 1, exportedAt: 1, appVersion: '0.2.0' }),
      ),
      'work.json': strToU8(JSON.stringify(v1)),
    })
    expect(parseWorkPackage(bytes)).toEqual({ version: 1, payload: v1 })
  })

  it('still parses a v0.3 package as version 2', () => {
    const v2 = { ...payload } as Record<string, unknown>
    delete v2.settingEntities
    delete v2.characterRelationships
    delete v2.timelineEvents
    const bytes = zipSync({
      'manifest.json': strToU8(
        JSON.stringify({ format: 'stardraft-work-package', version: 2, exportedAt: 1, appVersion: '0.3.0' }),
      ),
      'work.json': strToU8(JSON.stringify(v2)),
    })
    const parsed = parseWorkPackage(bytes)
    expect(parsed.version).toBe(2)
    expect(parsed.payload.title).toBe('长夜行')
  })

  it('carries settings data and rejects invalid references in v3 packages', () => {
    const withSettings: WorkPackageV3Payload = {
      ...payload,
      settingEntities: [
        {
          key: 'entity-a',
          type: 'character',
          name: '林昭',
          aliases: ['长夜行者'],
          tags: ['主角'],
          summary: '摘要',
          details: '详细描述',
          chapterKeys: ['chapter-snow'],
        },
        {
          key: 'entity-b',
          type: 'character',
          name: '沈砚',
          aliases: [],
          tags: [],
          summary: '',
          details: '',
          chapterKeys: [],
        },
      ],
      characterRelationships: [
        { characterAKey: 'entity-a', characterBKey: 'entity-b', name: '师徒', description: '说明' },
      ],
      timelineEvents: [
        { title: '雪落之夜', timeLabel: '十年前', description: '', chapterKeys: ['chapter-snow'] },
      ],
    }
    const v3Bytes = zipSync({
      'manifest.json': strToU8(JSON.stringify({ format: 'stardraft-work-package', version: 3, exportedAt: 1, appVersion: '0.4.0' })),
      'work.json': strToU8(JSON.stringify(withSettings)),
    })
    expect(parseWorkPackage(v3Bytes)).toEqual({
      version: 3,
      payload: withSettings,
    })
    const invalid = {
      ...withSettings,
      characterRelationships: [
        { characterAKey: 'entity-a', characterBKey: 'missing', name: '师徒', description: '' },
      ],
    }
    const invalidBytes = zipSync({
      'manifest.json': strToU8(
        JSON.stringify({ format: 'stardraft-work-package', version: 3, exportedAt: 1, appVersion: '0.4.0' }),
      ),
      'work.json': strToU8(JSON.stringify(invalid)),
    })
    expect(() => parseWorkPackage(invalidBytes)).toThrow(/不存在的设定实体/)
  })
})

describe('auto backup timing', () => {
  const hour = 60 * 60 * 1000
  it('requires 24 hours, changed data and allows the first backup', () => {
    const now = 100 * hour
    expect(isAutoBackupDue(null, now, now - 1000)).toBe(true)
    expect(isAutoBackupDue(null, now, null)).toBe(false)
    expect(isAutoBackupDue(now - 23 * hour, now, now)).toBe(false)
    expect(isAutoBackupDue(now - 24 * hour, now, now - 25 * hour)).toBe(false)
    expect(isAutoBackupDue(now - 24 * hour, now, now - hour)).toBe(true)
    expect(isAutoBackupDue(now - 24 * hour, now, now - 25 * hour)).toBe(false)
  })
})
