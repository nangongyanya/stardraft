import { describe, expect, it } from 'vitest'
import { strFromU8, unzipSync } from 'fflate'
import { buildReadableWorkPackage } from '../../src/core/readable-package'
import { workPackageV6PayloadSchema } from '../../src/shared/schemas'

const doc = (texts: string[]) => ({
  type: 'doc',
  content: texts.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
})

function makePayload() {
  return workPackageV6PayloadSchema.parse({
    title: '长夜行',
    genre: '玄幻',
    synopsis: '少年能听见兽语。',
    targetWords: 100_000,
    workOutline: '# 作品大纲\n\n主线沿着盐路走。',
    volumes: [
      {
        key: 'volume-1',
        title: '第一卷',
        chapters: [
          {
            key: 'chapter-1',
            title: '雪落',
            content: doc(['第一段', '第二段']),
            status: 'draft',
            outline: '本章大纲：醒来与救兽。',
          },
        ],
      },
    ],
    plotThreads: [
      {
        key: 'thread-1',
        name: '缺角的耳朵',
        type: 'foreshadowing',
        status: 'planted',
        notes: '埋在多处。',
        chapterKeys: ['chapter-1'],
        commitment: null,
      },
    ],
    settingEntities: [
      {
        key: 'entity-1',
        type: 'character',
        name: '张三',
        aliases: ['老张'],
        tags: ['主角'],
        summary: '主角摘要',
        details: '主角详情',
        chapterKeys: ['chapter-1'],
      },
    ],
    characterRelationships: [],
    timelineEvents: [
      {
        key: 'event-1',
        title: '初雪',
        timeLabel: '开篇',
        description: '第一场雪。',
        timeKind: 'ordered',
        links: [{ chapterKey: 'chapter-1', narrativeRole: 'present' }],
      },
    ],
    storyEntries: [],
    storySummaries: [],
    storyVoiceProfiles: [],
    creationPlans: { arcPlans: [], chapterPlans: [] },
    avatars: [],
  })
}

describe('readable work package', () => {
  it('unfolds the work into readable Markdown files inside a zip', () => {
    const result = buildReadableWorkPackage(makePayload(), { exportedAt: 1_767_000_000_000, appVersion: '2.0.1' })
    expect(result.defaultFileName).toBe('长夜行 可读包.zip')

    const entries = unzipSync(result.data)
    const paths = Object.keys(entries)
    expect(paths).toEqual(
      expect.arrayContaining([
        '长夜行/说明.txt',
        '长夜行/作品信息.md',
        '长夜行/作品大纲.md',
        '长夜行/章节大纲.md',
        '长夜行/正文/01 第一卷/0001 雪落.md',
        '长夜行/设定/人物/张三.md',
        '长夜行/设定/角色关系.md',
        '长夜行/设定/时间线.md',
        '长夜行/情节线与伏笔.md',
        '长夜行/故事圣经.md',
      ]),
    )
    expect(result.fileCount).toBe(paths.length)

    const chapter = strFromU8(entries['长夜行/正文/01 第一卷/0001 雪落.md']!)
    expect(chapter).toContain('# 雪落')
    expect(chapter).toContain('第一段\n\n第二段')

    const outline = strFromU8(entries['长夜行/章节大纲.md']!)
    expect(outline).toContain('### 0001 雪落')
    expect(outline).toContain('本章大纲：醒来与救兽。')

    const entity = strFromU8(entries['长夜行/设定/人物/张三.md']!)
    expect(entity).toContain('- 类型：人物')
    expect(entity).toContain('- 关联章节：0001 雪落')
    expect(entity).toContain('主角详情')

    const timeline = strFromU8(entries['长夜行/设定/时间线.md']!)
    expect(timeline).toContain('## 初雪（开篇）')
    expect(timeline).toContain('0001 雪落（现在）')

    const threads = strFromU8(entries['长夜行/情节线与伏笔.md']!)
    expect(threads).toContain('- 类型：伏笔')
    expect(threads).toContain('- 状态：已埋设')

    const info = strFromU8(entries['长夜行/作品信息.md']!)
    expect(info).toContain('- 结构：1 卷 · 1 章')
    expect(info).toContain('- 当前字数：6 字')
  })

  it('keeps duplicate entity names in the same type folder from overwriting each other', () => {
    const payload = makePayload()
    payload.settingEntities.push({ ...payload.settingEntities[0]!, key: 'entity-2' })
    const entries = unzipSync(
      buildReadableWorkPackage(payload, { exportedAt: 0, appVersion: '2.0.1' }).data,
    )
    expect(Object.keys(entries)).toEqual(
      expect.arrayContaining(['长夜行/设定/人物/张三.md', '长夜行/设定/人物/张三 (2).md']),
    )
  })

  it('states plainly that the readable package cannot be imported back', () => {
    const entries = unzipSync(
      buildReadableWorkPackage(makePayload(), { exportedAt: 0, appVersion: '2.0.1' }).data,
    )
    const readme = strFromU8(entries['长夜行/说明.txt']!)
    expect(readme).toContain('本可读包不能导入')
    expect(readme).toContain('不包含：历史快照、回收站')
  })
})
