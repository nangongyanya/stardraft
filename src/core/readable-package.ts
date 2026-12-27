import { strToU8, zipSync } from 'fflate'
import { sanitizeWindowsFilename } from './filename'
import { renderDocMarkdown } from './markdown-export'
import type { WorkPackagePayload } from './work-package'
import { countDoc } from './word-count'

/**
 * 可读包：把作品包里的数据摊成一组 Markdown / 文本文件再压成 zip。
 * 目的是「导出之后能直接看」，不承担再导入：要接着写请用 `.stardraft` 作品包。
 */
export const READABLE_PACKAGE_EXTENSION = '.zip'

const ENTITY_TYPE_LABELS: Record<string, string> = {
  character: '人物',
  creature: '生物',
  location: '地点',
  faction: '势力',
  item: '物品',
  rule: '规则',
}

const CHAPTER_STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  needs_revision: '待修改',
  completed: '已完成',
  published: '已发布',
}

const THREAD_TYPE_LABELS: Record<string, string> = {
  plot_thread: '情节线',
  foreshadowing: '伏笔',
}

const THREAD_STATUS_LABELS: Record<string, string> = {
  not_started: '未开始',
  in_progress: '推进中',
  resolved: '已收束',
  not_planted: '未埋设',
  planted: '已埋设',
  paid_off: '已回收',
}

const TIME_KIND_LABELS: Record<string, string> = {
  ordered: '按故事时间排序',
  relative: '相对时间',
  unknown: '时间待定',
}

const NARRATIVE_ROLE_LABELS: Record<string, string> = {
  present: '现在',
  flashback: '回忆',
  mentioned: '提及',
}

const ENTRY_KIND_LABELS: Record<string, string> = {
  fact: '事实',
  state: '状态',
  rule: '规则',
  knowledge: '知识边界',
  observation: '章节观察',
}

const ENTRY_STATUS_LABELS: Record<string, string> = {
  confirmed: '已确认',
  locked: '已锁定',
  void: '已作废',
}

const SUMMARY_STATUS_LABELS: Record<string, string> = {
  draft: '草稿',
  confirmed: '已确认',
  superseded: '已废弃',
}

const TRACKING_LABELS: Record<string, string> = {
  tracking: '追踪中',
  resolved: '已回收',
  abandoned: '已放弃',
}

const VOICE_SCOPE_LABELS: Record<string, string> = {
  narrative: '叙述文风',
  character: '角色文风',
}

export interface ReadablePackageMeta {
  exportedAt: number
  appVersion: string
}

export interface ReadablePackageResult {
  data: Uint8Array
  defaultFileName: string
  fileCount: number
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0')
}

function formatTimestamp(ms: number): string {
  const date = new Date(ms)
  const two = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`
}

function orFallback(value: string | null | undefined, fallback: string): string {
  const text = (value ?? '').trim()
  return text.length === 0 ? fallback : text
}

function field(label: string, value: string | null | undefined): string | null {
  const text = (value ?? '').trim()
  return text.length === 0 ? null : `- ${label}：${text}`
}

function listField(label: string, values: readonly string[]): string | null {
  return values.length === 0 ? null : `- ${label}：${values.join('、')}`
}

function joinFields(lines: Array<string | null>): string {
  return lines.filter((line): line is string => line !== null).join('\n')
}

/** 同一目录下重名时补 (2)(3)，保证路径唯一。 */
function claimPath(used: Set<string>, path: string): string {
  if (!used.has(path)) {
    used.add(path)
    return path
  }
  const dot = path.lastIndexOf('.')
  const base = dot === -1 ? path : path.slice(0, dot)
  const extension = dot === -1 ? '' : path.slice(dot)
  let index = 2
  while (used.has(`${base} (${index})${extension}`)) index += 1
  const next = `${base} (${index})${extension}`
  used.add(next)
  return next
}

export function buildReadableWorkPackage(
  payload: WorkPackagePayload,
  meta: ReadablePackageMeta,
): ReadablePackageResult {
  const used = new Set<string>()
  const files: Record<string, Uint8Array> = {}
  const root = sanitizeWindowsFilename(payload.title)

  const chapterLabel = new Map<string, string>()
  const chapterTitle = new Map<string, string>()
  let totalChapters = 0
  let totalWords = 0
  payload.volumes.forEach((volume) => {
    volume.chapters.forEach((chapter, chapterIndex) => {
      const label = `${pad(chapterIndex + 1, 4)} ${chapter.title}`
      chapterLabel.set(chapter.key, label)
      chapterTitle.set(chapter.key, chapter.title)
      totalChapters += 1
      totalWords += countDoc(chapter.content)
    })
  })

  const chapterRef = (key: string): string => chapterLabel.get(key) ?? (chapterTitle.get(key) ?? '未知章节')

  const addText = (path: string, text: string): void => {
    const target = claimPath(used, `${root}/${path}`)
    files[target] = strToU8(text.endsWith('\n') ? text : `${text}\n`)
  }

  // 说明.txt：告诉作者这是什么、里面有什么、什么不在里面。
  addText(
    '说明.txt',
    [
      `《${payload.title}》可读包`,
      `由 Stardraft ${meta.appVersion} 导出于 ${formatTimestamp(meta.exportedAt)}。`,
      '',
      '这个压缩包是为了「导出之后能直接看」而生成的：解压后都是普通文本文件，双击就能用记事本、VS Code 或任意 Markdown 阅读器打开。',
      '',
      '包含：',
      '  作品信息.md                 书名、题材、简介、字数与结构',
      '  作品大纲.md                 作品大纲原文（Markdown 原样）',
      '  章节大纲.md                 每章大纲原文',
      `  正文/                       正文，每章一个 Markdown 文件（共 ${totalChapters} 章）`,
      '  设定/<类型>/                设定实体，每条一个文件',
      '  设定/角色关系.md            角色关系',
      '  设定/时间线.md              时间线事件',
      '  情节线与伏笔.md             情节线与伏笔及其关联章节',
      '  故事圣经.md                 事实与记忆、章节摘要、文风档',
      '',
      '不包含：历史快照、回收站、设定头像图片、章节共创的过程记录、备份文件。',
      '',
      '要继续用 Stardraft 写这本书，请导出「作品包（.stardraft）」并在 Stardraft 里导入；那是可以完整还原数据的包，本可读包不能导入。',
    ].join('\n'),
  )

  addText(
    '作品信息.md',
    [
      `# ${payload.title}`,
      '',
      joinFields([
        field('题材', payload.genre),
        `- 目标字数：${payload.targetWords === null ? '未设置' : `${payload.targetWords} 字`}`,
        `- 当前字数：${totalWords} 字`,
        `- 结构：${payload.volumes.length} 卷 · ${totalChapters} 章`,
        field('简介', payload.synopsis?.trim().length === 0 ? null : payload.synopsis),
        `- 导出时间：${formatTimestamp(meta.exportedAt)}`,
        `- Stardraft 版本：${meta.appVersion}`,
      ]),
    ].join('\n'),
  )

  addText('作品大纲.md', `# 作品大纲\n\n${orFallback(payload.workOutline, '（还没有写作品大纲）')}`)

  const outlineSections: string[] = ['# 章节大纲']
  payload.volumes.forEach((volume, volumeIndex) => {
    outlineSections.push(`## ${pad(volumeIndex + 1, 2)} ${volume.title}`)
    if (volume.chapters.length === 0) {
      outlineSections.push('（本卷还没有章节）')
      return
    }
    volume.chapters.forEach((chapter) => {
      outlineSections.push(`### ${chapterRef(chapter.key)}`)
      outlineSections.push(orFallback(chapter.outline, '（这一章还没有大纲）'))
    })
  })
  addText('章节大纲.md', outlineSections.join('\n\n'))

  payload.volumes.forEach((volume, volumeIndex) => {
    const volumeFolder = `${pad(volumeIndex + 1, 2)} ${sanitizeWindowsFilename(volume.title, '未命名卷')}`
    volume.chapters.forEach((chapter, chapterIndex) => {
      const fileName = sanitizeWindowsFilename(`${pad(chapterIndex + 1, 4)} ${chapter.title}`, '未命名章节')
      const body = renderDocMarkdown(chapter.content)
      addText(
        `正文/${volumeFolder}/${fileName}.md`,
        [
          `# ${chapter.title}`,
          '',
          `> ${CHAPTER_STATUS_LABELS[chapter.status] ?? chapter.status} · ${countDoc(chapter.content)} 字`,
          '',
          body.length === 0 ? '（这一章还没有正文）' : body,
        ].join('\n'),
      )
    })
  })

  const entityName = new Map<string, string>()
  for (const entity of payload.settingEntities) entityName.set(entity.key, entity.name)

  for (const entity of payload.settingEntities) {
    const typeFolder = ENTITY_TYPE_LABELS[entity.type] ?? entity.type
    const fileName = sanitizeWindowsFilename(entity.name, '未命名实体')
    addText(
      `设定/${typeFolder}/${fileName}.md`,
      [
        `# ${entity.name}`,
        '',
        joinFields([
          `- 类型：${ENTITY_TYPE_LABELS[entity.type] ?? entity.type}`,
          listField('别名', entity.aliases),
          listField('标签', entity.tags),
          entity.chapterKeys.length === 0
            ? '- 关联章节：（无）'
            : `- 关联章节：${entity.chapterKeys.map((key) => chapterRef(key)).join('、')}`,
        ]),
        '',
        '## 摘要',
        '',
        orFallback(entity.summary, '（未填写摘要）'),
        '',
        '## 详细描述',
        '',
        orFallback(entity.details, '（未填写详细描述）'),
      ].join('\n'),
    )
  }

  addText(
    '设定/角色关系.md',
    [
      '# 角色关系',
      '',
      payload.characterRelationships.length === 0
        ? '（还没有角色关系）'
        : payload.characterRelationships
            .map((relationship) => {
              const left = entityName.get(relationship.characterAKey) ?? '未知实体'
              const right = entityName.get(relationship.characterBKey) ?? '未知实体'
              const title = (relationship.name ?? '').trim()
              const lines = [`## ${left} — ${right}${title.length === 0 ? '' : `（${title}）`}`]
              const description = (relationship.description ?? '').trim()
              if (description.length > 0) lines.push('', description)
              return lines.join('\n')
            })
            .join('\n\n'),
    ].join('\n'),
  )

  addText(
    '设定/时间线.md',
    [
      '# 时间线',
      '',
      payload.timelineEvents.length === 0
        ? '（还没有时间线事件）'
        : payload.timelineEvents
            .map((event) => {
              const lines = [`## ${event.title}${event.timeLabel.trim().length === 0 ? '' : `（${event.timeLabel}）`}`]
              lines.push(
                '',
                joinFields([
                  `- 时间性质：${TIME_KIND_LABELS[event.timeKind] ?? event.timeKind}`,
                  event.links.length === 0
                    ? '- 关联章节：（无）'
                    : `- 关联章节：${event.links
                        .map((link) => `${chapterRef(link.chapterKey)}（${NARRATIVE_ROLE_LABELS[link.narrativeRole] ?? link.narrativeRole}）`)
                        .join('、')}`,
                ]),
              )
              const description = (event.description ?? '').trim()
              if (description.length > 0) lines.push('', description)
              return lines.join('\n')
            })
            .join('\n\n'),
    ].join('\n'),
  )

  addText(
    '情节线与伏笔.md',
    [
      '# 情节线与伏笔',
      '',
      payload.plotThreads.length === 0
        ? '（还没有情节线或伏笔）'
        : payload.plotThreads
            .map((thread) => {
              const lines = [`## ${thread.name}`]
              lines.push(
                '',
                joinFields([
                  `- 类型：${THREAD_TYPE_LABELS[thread.type] ?? thread.type}`,
                  `- 状态：${THREAD_STATUS_LABELS[thread.status] ?? thread.status}`,
                  thread.chapterKeys.length === 0
                    ? '- 关联章节：（无）'
                    : `- 关联章节：${thread.chapterKeys.map((key) => chapterRef(key)).join('、')}`,
                  thread.commitment === null || thread.commitment === undefined
                    ? null
                    : `- 追踪：${TRACKING_LABELS[thread.commitment.trackingState] ?? thread.commitment.trackingState}`,
                  thread.commitment === null || thread.commitment === undefined
                    ? null
                    : thread.commitment.reason.trim().length === 0
                      ? null
                      : `- 追踪说明：${thread.commitment.reason}`,
                ]),
              )
              const notes = (thread.notes ?? '').trim()
              if (notes.length > 0) lines.push('', '### 备注', '', notes)
              return lines.join('\n')
            })
            .join('\n\n'),
    ].join('\n'),
  )

  const storySections = ['# 故事圣经']
  storySections.push('## 事实与记忆')
  if (payload.storyEntries.length === 0) {
    storySections.push('（还没有事实条目）')
  } else {
    for (const entry of payload.storyEntries) {
      storySections.push(`### ${entry.statement}`)
      storySections.push(
        joinFields([
          `- 类别：${ENTRY_KIND_LABELS[entry.kind] ?? entry.kind}`,
          `- 状态：${ENTRY_STATUS_LABELS[entry.status] ?? entry.status}`,
          entry.scopeFromChapterKey === null && entry.scopeToChapterKey === null
            ? '- 生效章节：全书'
            : `- 生效章节：${entry.scopeFromChapterKey === null ? '开头' : chapterRef(entry.scopeFromChapterKey)} → ${
                entry.scopeToChapterKey === null ? '末尾' : chapterRef(entry.scopeToChapterKey)
              }`,
          field('故事时间', entry.storyTimeText),
          field('备注', entry.notes),
        ]),
      )
    }
  }
  storySections.push('## 章节摘要')
  if (payload.storySummaries.length === 0) {
    storySections.push('（还没有摘要）')
  } else {
    for (const summary of payload.storySummaries) {
      storySections.push(`### ${summary.targetTitleSnapshot}（${SUMMARY_STATUS_LABELS[summary.status] ?? summary.status}）`)
      storySections.push(orFallback(summary.content, '（空摘要）'))
    }
  }
  storySections.push('## 文风档')
  if (payload.storyVoiceProfiles.length === 0) {
    storySections.push('（还没有文风档）')
  } else {
    for (const profile of payload.storyVoiceProfiles) {
      storySections.push(`### ${profile.name}（${VOICE_SCOPE_LABELS[profile.scope] ?? profile.scope}）`)
      storySections.push(
        joinFields([
          field('视角', profile.pov),
          field('时态', profile.tense),
          listField('禁用词', profile.forbiddenPhrases),
        ]),
      )
      const notes = profile.styleNotes.trim()
      if (notes.length > 0) storySections.push(notes)
    }
  }
  addText('故事圣经.md', storySections.join('\n\n'))

  const data = zipSync(files, { level: 6 })
  return {
    data,
    defaultFileName: `${root} 可读包${READABLE_PACKAGE_EXTENSION}`,
    fileCount: Object.keys(files).length,
  }
}
