import type {
  CreationContextBlocker,
  CreationContextGroupKey,
  CreationContextGroupView,
  CreationContextManifest,
  CreationContextOverBudget,
  CreationContextSourceView,
} from '@shared/creation'

export const CREATION_CONTEXT_BUDGET_DEFAULT = 20000
export const CREATION_CONTEXT_BUDGET_MIN = 2000
export const CREATION_CONTEXT_BUDGET_MAX = 50000
export const CREATION_PREV_ENDING_CHARS = 1200

export const CREATION_CONTEXT_GROUP_ORDER: readonly CreationContextGroupKey[] = [
  'plan', 'canon', 'worldThreads', 'prevEnding', 'summaries', 'voice', 'carry',
]

export const CREATION_CONTEXT_GROUP_LABELS: Record<CreationContextGroupKey, string> = {
  plan: '本章蓝图与锁定场景计划',
  canon: '已确认 / 锁定的故事记忆',
  worldThreads: '相关设定、情节线与伏笔',
  prevEnding: '上一章结尾',
  summaries: '弧线与最近章节摘要',
  voice: '文风档案与原文样段',
  carry: '上一章承接项',
}

export interface CreationContextCompileResult {
  manifest: CreationContextManifest
  fingerprintPreimage: string
}

function groupRank(group: CreationContextGroupKey): number {
  return CREATION_CONTEXT_GROUP_ORDER.indexOf(group)
}

function canonicalSource(source: CreationContextSourceView): Record<string, unknown> {
  return {
    key: source.key,
    group: source.group,
    title: source.title,
    text: source.text,
    chars: source.chars,
    required: source.required,
    truncated: source.truncated,
    originalChars: source.originalChars ?? null,
    included: source.included,
    sourceRef: {
      kind: source.sourceRef.kind,
      id: source.sourceRef.id,
      chapterId: source.sourceRef.chapterId ?? null,
      revision: source.sourceRef.revision ?? null,
      updatedAt: source.sourceRef.updatedAt ?? null,
    },
  }
}

export function fingerprintPreimageForContext(
  version: 1,
  budgetChars: number,
  sources: readonly CreationContextSourceView[],
): string {
  const included = sources.filter((source) => source.included)
  return JSON.stringify({
    version,
    budgetChars,
    sources: included.map(canonicalSource),
  })
}

/**
 * Deterministic local context compiler. It never mutates its inputs and does
 * not know about databases, clocks or network. The caller passes sources in
 * their semantic order; this function fixes group order and applies budget.
 */
export function compileCreationContext(
  inputSources: readonly CreationContextSourceView[],
  budgetChars: number,
  selectedOptionalKeys?: readonly string[],
  blockers: readonly CreationContextBlocker[] = [],
): CreationContextCompileResult {
  if (!Number.isInteger(budgetChars) || budgetChars < CREATION_CONTEXT_BUDGET_MIN || budgetChars > CREATION_CONTEXT_BUDGET_MAX) {
    throw new Error('上下文预算超出允许范围。')
  }
  const ordered: Array<CreationContextSourceView & { __order: number }> = inputSources.map((source, index) => ({
    ...source,
    key: source.key,
    title: source.title,
    text: source.text.replace(/\r\n?/gu, '\n').trim(),
    chars: Array.from(source.text.replace(/\r\n?/gu, '\n').trim()).length,
    included: false,
    __order: index,
  }))
  ordered.sort((a, b) => (groupRank(a.group) - groupRank(b.group)) || (a.__order - b.__order))
  const required = ordered.filter((source) => source.required)
  const optional = ordered.filter((source) => !source.required)
  const requiredChars = required.reduce((sum, source) => sum + source.chars, 0)
  const optionalKeys = new Set(optional.map((source) => source.key))
  const defaultSelectedKeys: string[] = []
  let defaultChars = requiredChars
  for (const source of optional) {
    if (defaultChars + source.chars <= budgetChars) {
      defaultSelectedKeys.push(source.key)
      defaultChars += source.chars
    }
  }
  const chosenOptional = selectedOptionalKeys === undefined
    ? new Set(defaultSelectedKeys)
    : new Set(selectedOptionalKeys.filter((key) => optionalKeys.has(key)))
  const includedKeys = new Set<string>([
    ...required.map((source) => source.key),
    ...chosenOptional,
  ])
  const sources = ordered.map(({ __order, ...source }) => {
    void __order
    return { ...source, included: includedKeys.has(source.key) }
  })
  const included = sources.filter((source) => source.included)
  const totalChars = included.reduce((sum, source) => sum + source.chars, 0)
  const overBudget: CreationContextOverBudget[] = []
  if (totalChars > budgetChars) {
    const extra = totalChars - budgetChars
    const seen = new Set<CreationContextGroupKey>()
    for (const source of included) {
      if (seen.has(source.group)) continue
      seen.add(source.group)
      const groupChars = included.filter((item) => item.group === source.group).reduce((sum, item) => sum + item.chars, 0)
      overBudget.push({
        group: source.group,
        requiredChars: groupChars,
        extraChars: extra,
        message: `已选来源 ${totalChars} 字，超出预算 ${extra} 字。请减少可选来源或调低预算。`,
      })
    }
  }
  const groups: CreationContextGroupView[] = CREATION_CONTEXT_GROUP_ORDER
    .map((group) => ({ group, label: CREATION_CONTEXT_GROUP_LABELS[group], sources: sources.filter((source) => source.group === group) }))
    .filter((group) => group.sources.length > 0)
  const manifest: CreationContextManifest = {
    version: 1,
    budgetChars,
    totalChars,
    requiredChars,
    includedChars: totalChars,
    groups,
    sources,
    selectedOptionalKeys: optional.filter((source) => chosenOptional.has(source.key)).map((source) => source.key),
    defaultSelectedKeys,
    overBudget,
    blockers: [...blockers],
    fingerprint: '',
  }
  return { manifest, fingerprintPreimage: fingerprintPreimageForContext(1, budgetChars, sources) }
}
