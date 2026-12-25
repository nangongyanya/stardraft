import Database from 'better-sqlite3'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterEach, describe, expect, it } from 'vitest'
import * as schema from '../../src/main/db/schema'
import { openDatabase } from '../../src/main/db/client'
import {
  createCharacterRelationship,
  createSettingEntity,
  deleteCharacterRelationship,
  getSettingEntity,
  updateSettingEntity,
} from '../../src/main/services/settingLibrary'
import { createWork } from '../../src/main/services/works'
import { workInputSchema } from '@shared/schemas'
import { createTestDatabase, type TestDatabase } from './helpers'

const tempDirs: string[] = []
afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
})

const migrationsFolder = resolve(process.cwd(), 'drizzle')
const NOW = new Date(2026, 11, 26, 10).getTime()

/**
 * 造一个停在 0012 的旧库并塞入设定子表数据，用来验证 0013 重建 setting_entities 时
 * 别名 / 标签 / 章节关联 / 角色关系 / 故事圣经主语不会被级联清空。
 */
function createV1612Database(dir: string): string {
  const file = join(dir, 'library.db')
  const entries = (
    JSON.parse(readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8')) as {
      entries: Array<{ tag: string }>
    }
  ).entries
  const migrations = readMigrationFiles({ migrationsFolder })
  const sqlite = new Database(file)
  sqlite.pragma('journal_mode = WAL')
  for (let index = 0; index <= 12; index += 1) {
    const sql = readFileSync(resolve(migrationsFolder, `${entries[index]!.tag}.sql`), 'utf8').replaceAll(
      '--> statement-breakpoint',
      '',
    )
    sqlite.exec(sql)
  }
  sqlite.exec(
    'CREATE TABLE IF NOT EXISTS __drizzle_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, hash text NOT NULL, created_at numeric)',
  )
  for (const migration of migrations.slice(0, 13)) {
    sqlite
      .prepare('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)')
      .run(migration.hash, migration.folderMillis)
  }

  const content = JSON.stringify({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: '旧版正文' }] }],
  })
  sqlite
    .prepare(
      'INSERT INTO works (id,title,genre,synopsis,target_words,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',
    )
    .run('old-work', '旧版作品', null, '', null, NOW, NOW)
  sqlite
    .prepare('INSERT INTO volumes (id,work_id,title,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?)')
    .run('old-volume', 'old-work', '第一卷', 0, NOW, NOW)
  sqlite
    .prepare(
      'INSERT INTO chapters (id,volume_id,title,content_json,word_count,sort_order,created_at,updated_at,outline,status) VALUES (?,?,?,?,?,?,?,?,?,?)',
    )
    .run('old-chapter', 'old-volume', '第一章', content, 4, 0, NOW, NOW, '', 'draft')
  for (const [id, name] of [
    ['old-a', '黑牙'],
    ['old-b', '燃'],
  ] as const) {
    sqlite
      .prepare(
        'INSERT INTO setting_entities (id,work_id,type,name,summary,details,avatar_file,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
      )
      .run(id, 'old-work', 'character', name, '摘要', '详情', null, NOW, NOW)
  }
  sqlite.prepare('INSERT INTO setting_entity_aliases (entity_id,alias,sort_order) VALUES (?,?,?)').run('old-a', '缺耳', 0)
  sqlite.prepare('INSERT INTO setting_entity_tags (entity_id,tag,sort_order) VALUES (?,?,?)').run('old-a', '伙伴兽', 0)
  sqlite.prepare('INSERT INTO setting_entity_chapters (entity_id,chapter_id) VALUES (?,?)').run('old-a', 'old-chapter')
  sqlite
    .prepare(
      'INSERT INTO character_relationships (id,work_id,character_low_id,character_high_id,name,description,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',
    )
    .run('old-rel', 'old-work', 'old-a', 'old-b', '共生', '', NOW, NOW)
  sqlite
    .prepare(
      'INSERT INTO story_entries (id,work_id,kind,subject_entity_id,predicate_key,value_text,payload_json,statement,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
    )
    .run('old-entry', 'old-work', 'fact', 'old-a', 'origin', '', '{}', '黑牙来自骨山部', NOW, NOW)
  sqlite.close()
  return file
}

describe('v1.6 生物分类：0013 迁移不破坏设定数据', () => {
  it('把 0012 的库升级到 0013 后子表数据仍在，并且可以写入生物实体', () => {
    const dir = mkdtempSync(join(tmpdir(), 'stardraft-v161-creature-'))
    tempDirs.push(dir)
    const file = createV1612Database(dir)

    const handle = openDatabase({ filePath: file, migrationsFolder })
    try {
      const entities = handle.db.select().from(schema.settingEntities).all()
      expect(entities.map((row) => row.name).sort()).toEqual(['燃', '黑牙'])
      expect(handle.db.select().from(schema.settingEntityAliases).all()).toHaveLength(1)
      expect(handle.db.select().from(schema.settingEntityTags).all()).toHaveLength(1)
      expect(handle.db.select().from(schema.settingEntityChapters).all()).toHaveLength(1)
      expect(handle.db.select().from(schema.characterRelationships).all().map((row) => row.name)).toEqual(['共生'])
      expect(handle.db.select().from(schema.storyEntries).all()[0]!.subjectEntityId).toBe('old-a')
      // 迁移结束后外键必须回到 ON，否则后续写入会失去约束。
      expect(handle.sqlite.pragma('foreign_keys', { simple: true })).toBe(1)
      expect(
        handle.db.select().from(schema.settingEntities).all().filter((row) => row.type === 'creature'),
      ).toHaveLength(0)

      const creature = createSettingEntity(
        handle.db,
        {
          workId: 'old-work',
          type: 'creature',
          name: '骨山狼',
          aliases: [],
          tags: [],
          summary: '',
          details: '',
          chapterIds: [],
        },
        NOW + 1,
      )
      expect(creature.type).toBe('creature')
    } finally {
      handle.close()
    }
  })
})

describe('v1.6 生物分类：编辑实体可以改分类', () => {
  let testDb: TestDatabase
  let workId: string

  function freshWork(): string {
    const parsed = workInputSchema.parse({ title: '分类测试', genre: null, synopsis: '', targetWords: null })
    return createWork(testDb.db, parsed, NOW).work.id
  }

  function makeEntity(type: 'character' | 'creature' | 'location', name: string): string {
    return createSettingEntity(
      testDb.db,
      {
        workId,
        type,
        name,
        aliases: [],
        tags: [],
        summary: '',
        details: '',
        chapterIds: [],
      },
      NOW + 2,
    ).id
  }

  function updateType(entityId: string, type: 'character' | 'creature' | 'location' | 'faction' | 'item' | 'world_rule'): void {
    const detail = getSettingEntity(testDb.db, entityId)
    updateSettingEntity(
      testDb.db,
      {
        entityId,
        type,
        name: detail.name,
        aliases: detail.aliases,
        tags: detail.tags,
        summary: detail.summary,
        details: detail.details,
        chapterIds: detail.chapterIds,
      },
      NOW + 3,
    )
  }

  it('entity type is editable, but an entity with relationships cannot become a non-role type', () => {
    testDb = createTestDatabase()
    workId = freshWork()

    const wolf = makeEntity('character', '黑牙')
    expect(getSettingEntity(testDb.db, wolf).type).toBe('character')

    updateType(wolf, 'creature')
    expect(getSettingEntity(testDb.db, wolf).type).toBe('creature')

    const hero = makeEntity('character', '燃')
    const relationship = createCharacterRelationship(
      testDb.db,
      { workId, characterAId: hero, characterBId: wolf, name: '共生', description: '' },
      NOW + 4,
    )
    expect(relationship.name).toBe('共生')

    expect(() => updateType(wolf, 'location')).toThrow(/角色关系/)
    expect(getSettingEntity(testDb.db, wolf).type).toBe('creature')

    // 换成同样是角色类的分类不受限制。
    updateType(wolf, 'character')
    expect(getSettingEntity(testDb.db, wolf).type).toBe('character')

    deleteCharacterRelationship(testDb.db, relationship.id)
    updateType(wolf, 'location')
    expect(getSettingEntity(testDb.db, wolf).type).toBe('location')
    testDb.close()
  })

  it('地点改成生物后可以参与角色关系', () => {
    testDb = createTestDatabase()
    workId = freshWork()

    const hero = makeEntity('character', '燃')
    const place = makeEntity('location', '浅洞')
    expect(() =>
      createCharacterRelationship(
        testDb.db,
        { workId, characterAId: hero, characterBId: place, name: '关系', description: '' },
        NOW + 5,
      ),
    ).toThrow(/人物或生物/)

    updateType(place, 'creature')
    const relationship = createCharacterRelationship(
      testDb.db,
      { workId, characterAId: hero, characterBId: place, name: '栖身', description: '' },
      NOW + 6,
    )
    // 关系两端按 id 字典序存 A/B，不保证等于传入顺序，所以只比较两端名字的集合。
    expect([relationship.characterAName, relationship.characterBName].sort()).toEqual(['燃', '浅洞'].sort())
    testDb.close()
  })
})
