import type { WorkTree } from '@shared/types'
import { SAMPLE_WORK_TITLE } from '@core/tour-steps'

/**
 * 新手引导「帮我填好」的示例内容（v1.6 design §8.4）。
 *
 * 只在用户点按钮时写入，且**不覆盖已有内容**：大纲已写就只切视图，
 * 设定已有同名人物就跳过。示例作品标题带「可随时删除」后缀。
 */

export const TOUR_WORK_PREFILL = {
  title: SAMPLE_WORK_TITLE,
  genre: '玄幻',
  synopsis: '少年在一次山火里听见了不该听见的声音，从此被卷进旧神留下的残局。',
  targetWords: '800000',
} as const

export const TOUR_SAMPLE_OUTLINE = `一、起点
主角在村口救下一头受伤的幼兽，从此能听见它的声音。
二、裂隙
部族祭典上，天边裂开一道细缝，幼兽认出了里面的气息。
三、旧誓
长老交出压在祖碑下的旧誓，主角第一次知道自己的名字被人改过。`

/** 两个示例人物 + 一条关系；名字重复时跳过，不报错。 */
export const TOUR_SAMPLE_PEOPLE = [
  {
    type: 'character' as const,
    name: '示例 · 阿芜',
    summary: '主角。十六岁，能听见兽语，怕火。',
    details: '在村口救下幼兽后开始听见声音；对火焰有本能恐惧。',
  },
  {
    type: 'character' as const,
    name: '示例 · 长老祁',
    summary: '部族长老。知道旧誓，也改过主角的名字。',
    details: '守碑人，沉默寡言；在祭典后主动找到主角。',
  },
]

export const TOUR_SAMPLE_RELATION = {
  name: '师徒',
  description: '长老祁教主角辨认旧誓上的字，但没告诉他改名的原因。',
}

export async function fillWorkOutline(workId: string, tree: WorkTree): Promise<WorkTree | null> {
  if (tree.workOutline.trim().length > 0) {
    return null
  }
  const result = await window.stardraft.outlines.saveWork(workId, TOUR_SAMPLE_OUTLINE, tree.workOutline)
  return result.ok ? result.data : null
}

export async function fillDemoPeople(workId: string): Promise<string | null> {
  try {
    const existing = await window.stardraft.settingLibrary.listEntities(workId)
    if (!existing.ok) return existing.error.message
    const known = new Set(existing.data.map((entity) => entity.name))
    const created: { id: string; name: string }[] = []
    for (const person of TOUR_SAMPLE_PEOPLE) {
      if (known.has(person.name)) continue
      const result = await window.stardraft.settingLibrary.createEntity({
        workId,
        type: person.type,
        name: person.name,
        aliases: [],
        tags: ['引导示例'],
        summary: person.summary,
        details: person.details,
        chapterIds: [],
      })
      if (!result.ok) return result.error.message
      created.push({ id: result.data.id, name: result.data.name })
    }
    const pair = TOUR_SAMPLE_PEOPLE.map((person) => created.find((item) => item.name === person.name))
    if (pair[0] !== undefined && pair[1] !== undefined) {
      const relations = await window.stardraft.settingLibrary.listRelationships(workId)
      if (relations.ok && !relations.data.some((item) => item.name === TOUR_SAMPLE_RELATION.name)) {
        await window.stardraft.settingLibrary.createRelationship({
          workId,
          characterAId: pair[0].id,
          characterBId: pair[1].id,
          name: TOUR_SAMPLE_RELATION.name,
          description: TOUR_SAMPLE_RELATION.description,
        })
      }
    }
    return null
  } catch {
    return '示例人物没有写进去，可以点「重试」。'
  }
}
