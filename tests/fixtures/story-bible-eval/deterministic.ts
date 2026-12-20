import type {
  RuleCommitmentSnapshot,
  RuleEntrySnapshot,
  RuleTimelineEventSnapshot,
  StoryRuleInput,
} from '@core/story-rules'

/**
 * SB-EVAL deterministic zero-false-positive benchmark (story-rules-1).
 *
 * All content is synthetic. Each positive case has an explicit, unambiguous hard/risk
 * conclusion that the closed rule registry must find. Negative cases encode the
 * ambiguity controls required by PRD §8.2: unknown scope, void/stale evidence, explicit
 * recollection, explained revival, non-overlapping ranges, relative/unknown story time,
 * flashback links, author exceptions, unlocked rules and optional windows.
 *
 * Expected rule ids describe hard/risk findings only. Suggestions may appear on
 * tracking commitments (for example "due soon") without failing the precision gate.
 */
export interface StoryEvalCase {
  id: string
  category: string
  summary: string
  expectedRuleIds: string[]
  input: StoryRuleInput
}

const CHAPTERS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10', 'c11', 'c12']

let sequence = 0
function nextId(prefix: string): string {
  sequence += 1
  return `${prefix}-${sequence}`
}

function entry(overrides: Partial<RuleEntrySnapshot> & Pick<RuleEntrySnapshot, 'kind' | 'predicateKey'>): RuleEntrySnapshot {
  return {
    id: nextId('entry'),
    subjectEntityId: 'hero',
    valueText: '',
    payload: {},
    statement: '合成测试条目',
    scopeFromChapterId: 'c1',
    scopeToChapterId: null,
    status: 'confirmed',
    evidenceCurrent: true,
    ...overrides,
  }
}

function dead(overrides: Partial<RuleEntrySnapshot> = {}): RuleEntrySnapshot {
  return entry({ kind: 'state', predicateKey: 'life_status', valueText: 'dead', statement: '角色已被确认死亡', scopeFromChapterId: 'c1', ...overrides })
}

function acts(chapterId: string, overrides: Partial<RuleEntrySnapshot> = {}): RuleEntrySnapshot {
  return entry({ kind: 'observation', predicateKey: 'acts', valueText: 'present', statement: '死亡角色在本章亲自行动', scopeFromChapterId: chapterId, payload: { exempt: false }, ...overrides })
}

function commitment(overrides: Partial<RuleCommitmentSnapshot> = {}): RuleCommitmentSnapshot {
  return {
    threadId: nextId('thread'),
    name: '合成伏笔',
    trackingState: 'tracking',
    expectedFromChapterId: null,
    expectedToChapterId: null,
    lastProgressChapterId: null,
    resolvedChapterId: null,
    reason: '',
    evidence: [],
    ...overrides,
  }
}

function timelineEvent(overrides: Partial<RuleTimelineEventSnapshot> = {}): RuleTimelineEventSnapshot {
  return {
    id: nextId('event'),
    title: '合成时间线事件',
    timeKind: 'ordered',
    sortOrder: 0,
    links: [],
    ...overrides,
  }
}

function input(entries: RuleEntrySnapshot[], extra: Partial<StoryRuleInput> = {}): StoryRuleInput {
  return { chapterOrder: CHAPTERS, focusChapterIds: ['c2'], entries, ...extra }
}

function focus(...ids: string[]): StoryRuleInput['focusChapterIds'] {
  return ids
}

export const STORY_SB_EVAL_VERSION = 'sb-eval-deterministic-1'

export const storySbEvalCases: StoryEvalCase[] = [
  // ---- hard positives: every closed hard rule has at least two differently shaped positives ----
  {
    id: 'hard-life-status-dead-acts',
    category: 'life-status',
    summary: '已确认死亡 + 本章本人行动（未标回忆）',
    expectedRuleIds: ['life-status-acts/v1'],
    input: input([dead(), acts('c2')], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'hard-life-status-dead-acts-multi-chapter',
    category: 'life-status',
    summary: '死亡状态跨多章生效，后来一章仍有行动观察',
    expectedRuleIds: ['life-status-acts/v1'],
    input: input([
      dead({ scopeFromChapterId: 'c2', scopeToChapterId: null }),
      acts('c5', { subjectEntityId: 'hero' }),
    ], { focusChapterIds: focus('c5') }),
  },
  {
    id: 'hard-possession-destroyed-use',
    category: 'possession',
    summary: '已确认物品毁坏后又被使用',
    expectedRuleIds: ['possession-use/v1'],
    input: input([
      entry({ kind: 'state', predicateKey: 'possession', subjectEntityId: 'relic', valueText: 'destroyed', statement: '遗物已毁' }),
      entry({ kind: 'observation', predicateKey: 'uses_item', subjectEntityId: 'relic', valueText: '', statement: '角色使用遗物', scopeFromChapterId: 'c3' }),
    ], { focusChapterIds: focus('c3') }),
  },
  {
    id: 'hard-possession-lost-use',
    category: 'possession',
    summary: '已明确丢失的物品仍在行动中被使用',
    expectedRuleIds: ['possession-use/v1'],
    input: input([
      entry({ kind: 'state', predicateKey: 'possession', subjectEntityId: 'key', valueText: 'lost', statement: '钥匙已丢失', scopeFromChapterId: 'c2' }),
      entry({ kind: 'observation', predicateKey: 'uses_item', subjectEntityId: 'key', valueText: '', statement: '用钥匙开门', scopeFromChapterId: 'c4' }),
    ], { focusChapterIds: focus('c4') }),
  },
  {
    id: 'hard-knowledge-unaware-applies',
    category: 'knowledge',
    summary: '明确不知道的口令被正确使用',
    expectedRuleIds: ['knowledge-boundary/v1'],
    input: input([
      entry({ kind: 'knowledge', predicateKey: 'knows', valueText: '密室口令', payload: { mode: 'unaware', proposition: '密室口令' }, statement: '主角不知道密室口令' }),
      entry({ kind: 'observation', predicateKey: 'applies_knowledge', valueText: '密室口令', payload: { proposition: '密室口令' }, statement: '主角说出密室口令', scopeFromChapterId: 'c2' }),
    ], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'hard-knowledge-conflict-knows-unaware',
    category: 'knowledge',
    summary: '同一范围同时被确认知道和不知道同一命题',
    expectedRuleIds: ['knowledge-boundary/v1'],
    input: input([
      entry({ kind: 'knowledge', predicateKey: 'knows', valueText: '真相', payload: { mode: 'knows', proposition: '真相' }, statement: '主角知道真相' }),
      entry({ kind: 'knowledge', predicateKey: 'knows', valueText: '真相', payload: { mode: 'unaware', proposition: '真相' }, statement: '主角不知道真相' }),
    ], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'hard-ability-max-exceeded',
    category: 'ability-rule',
    summary: '已锁定能力上限被数值性超过',
    expectedRuleIds: ['ability-rule-violation/v1'],
    input: input([
      entry({ kind: 'rule', predicateKey: 'ability_max', valueText: '3', status: 'locked', statement: '灵力上限三级' }),
      entry({ kind: 'observation', predicateKey: 'ability_used', valueText: '5', statement: '使用了五级灵力', scopeFromChapterId: 'c4' }),
    ], { focusChapterIds: focus('c4') }),
  },
  {
    id: 'hard-ability-forbidden',
    category: 'ability-rule',
    summary: '已锁定禁用能力被实际使用',
    expectedRuleIds: ['ability-rule-violation/v1'],
    input: input([
      entry({ kind: 'rule', predicateKey: 'ability_forbidden', valueText: '瞬移', status: 'locked', statement: '此世界禁止瞬移' }),
      entry({ kind: 'observation', predicateKey: 'ability_used', valueText: '瞬移', payload: { ability: '瞬移' }, statement: '角色瞬移', scopeFromChapterId: 'c2' }),
    ], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'hard-overlapping-life-status',
    category: 'overlapping-facts',
    summary: '相同生效范围同时确认死亡与存活',
    expectedRuleIds: ['overlapping-facts/v1'],
    input: input([
      dead(),
      entry({ kind: 'state', predicateKey: 'life_status', valueText: 'alive', statement: '角色仍然存活' }),
    ], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'hard-overlapping-possession',
    category: 'overlapping-facts',
    summary: '相同生效范围同时确认持有与丢失',
    expectedRuleIds: ['overlapping-facts/v1'],
    input: input([
      entry({ kind: 'state', predicateKey: 'possession', subjectEntityId: 'relic', valueText: 'held', statement: '遗物在手' }),
      entry({ kind: 'state', predicateKey: 'possession', subjectEntityId: 'relic', valueText: 'lost', statement: '遗物已丢失' }),
    ], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'hard-timeline-order-contradiction',
    category: 'timeline-order',
    summary: '明确有序的较早事件在更晚章节标为当前发生',
    expectedRuleIds: ['timeline-order/v1'],
    input: input([], {
      focusChapterIds: focus('c3'),
      timelineEvents: [
        timelineEvent({ title: '先发生的事件', sortOrder: 0, links: [{ chapterId: 'c3', narrativeRole: 'present' }] }),
        timelineEvent({ title: '后发生的事件', sortOrder: 1, links: [{ chapterId: 'c2', narrativeRole: 'present' }] }),
      ],
    }),
  },
  {
    id: 'hard-timeline-order-three-events',
    category: 'timeline-order',
    summary: '三条有序事件中后段事件被放到更早章节',
    expectedRuleIds: ['timeline-order/v1'],
    input: input([], {
      focusChapterIds: focus('c4'),
      timelineEvents: [
        timelineEvent({ title: '第一件事', sortOrder: 0, links: [{ chapterId: 'c1', narrativeRole: 'present' }] }),
        timelineEvent({ title: '第二件事', sortOrder: 1, links: [{ chapterId: 'c4', narrativeRole: 'present' }] }),
        timelineEvent({ title: '第三件事', sortOrder: 2, links: [{ chapterId: 'c2', narrativeRole: 'present' }] }),
      ],
    }),
  },

  // ---- risk positives: thread-auditor obligations ----
  {
    id: 'risk-thread-overdue',
    category: 'thread',
    summary: '作者明确设了截止章，审查章已超过窗口仍为推进中',
    expectedRuleIds: ['thread-overdue/v1'],
    input: input([], { focusChapterIds: focus('c5'), commitments: [commitment({ expectedToChapterId: 'c3' })] }),
  },
  {
    id: 'risk-thread-overdue-window',
    category: 'thread',
    summary: '带起止窗口的承诺超过截止章',
    expectedRuleIds: ['thread-overdue/v1'],
    input: input([], { focusChapterIds: focus('c8'), commitments: [commitment({ expectedFromChapterId: 'c4', expectedToChapterId: 'c6', lastProgressChapterId: 'c4' })] }),
  },
  {
    id: 'risk-thread-resolved-without-evidence',
    category: 'thread',
    summary: '作者标记已回收但没有当前有效的回收证据',
    expectedRuleIds: ['thread-resolved-no-evidence/v1'],
    input: input([], { focusChapterIds: focus('c3'), commitments: [commitment({ trackingState: 'resolved', resolvedChapterId: 'c3' })] }),
  },
  {
    id: 'risk-thread-resolved-stale-evidence',
    category: 'thread',
    summary: '回收证据存在但引用已失效，仍提示缺回收证据',
    expectedRuleIds: ['thread-resolved-no-evidence/v1'],
    input: input([], {
      focusChapterIds: focus('c3'),
      commitments: [commitment({ trackingState: 'resolved', resolvedChapterId: 'c3', evidence: [{ id: 'ce1', chapterId: 'c3', quoteText: '旧引句', kind: 'resolved', evidenceCurrent: false }] })],
    }),
  },

  // ---- negative controls: ambiguity must never become hard/risk ----
  {
    id: 'neg-life-status-unknown-scope',
    category: 'life-status',
    summary: '未给出生效起始章（未知范围）不得用于硬结论',
    expectedRuleIds: [],
    input: input([dead({ scopeFromChapterId: null }), acts('c2')], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'neg-life-status-evidence-stale',
    category: 'life-status',
    summary: '死亡依据的原文证据已失效',
    expectedRuleIds: [],
    input: input([dead({ evidenceCurrent: false }), acts('c2')], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'neg-life-status-out-of-scope',
    category: 'life-status',
    summary: '死亡状态在行动章之前已经结束',
    expectedRuleIds: [],
    input: input([dead({ scopeToChapterId: 'c2' }), acts('c3')], { focusChapterIds: focus('c3') }),
  },
  {
    id: 'neg-life-status-flashback-flag',
    category: 'life-status',
    summary: '行动观察明确标为回忆/倒叙',
    expectedRuleIds: [],
    input: input([dead(), acts('c2', { payload: { narrativeMode: 'flashback', exempt: false } })], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'neg-life-status-exempt-flag',
    category: 'life-status',
    summary: '行动观察明确标为例外（如幻象/冒充）',
    expectedRuleIds: [],
    input: input([dead(), acts('c2', { payload: { exempt: true } })], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'neg-life-status-explained-revival',
    category: 'life-status',
    summary: '死亡范围已结束且后续确认存活（复活有依据）',
    expectedRuleIds: [],
    input: input([
      dead({ scopeFromChapterId: 'c1', scopeToChapterId: 'c2' }),
      entry({ kind: 'state', predicateKey: 'life_status', valueText: 'alive', statement: '角色在第二章后复活', scopeFromChapterId: 'c2' }),
      acts('c4'),
    ], { focusChapterIds: focus('c4') }),
  },
  {
    id: 'neg-possession-regained',
    category: 'possession',
    summary: '物品重新被确认持有，之前的丢失范围已结束',
    expectedRuleIds: [],
    input: input([
      entry({ kind: 'state', predicateKey: 'possession', subjectEntityId: 'relic', valueText: 'destroyed', statement: '遗物被毁', scopeFromChapterId: 'c1', scopeToChapterId: 'c2' }),
      entry({ kind: 'state', predicateKey: 'possession', subjectEntityId: 'relic', valueText: 'held', statement: '遗物被修复并持有', scopeFromChapterId: 'c2' }),
      entry({ kind: 'observation', predicateKey: 'uses_item', subjectEntityId: 'relic', valueText: '', statement: '使用修复后的遗物', scopeFromChapterId: 'c3' }),
    ], { focusChapterIds: focus('c3') }),
  },
  {
    id: 'neg-knowledge-believes-not-unaware',
    category: 'knowledge',
    summary: '误信（believes）不等同于明确不知道',
    expectedRuleIds: [],
    input: input([
      entry({ kind: 'knowledge', predicateKey: 'knows', valueText: '口令', payload: { mode: 'believes', proposition: '口令' }, statement: '主角误信一个错误口令' }),
      entry({ kind: 'observation', predicateKey: 'applies_knowledge', valueText: '口令', payload: { proposition: '口令' }, statement: '主角尝试口令', scopeFromChapterId: 'c2' }),
    ], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'neg-knowledge-learned-later',
    category: 'knowledge',
    summary: '同范围内已确认知道，不按“不知道”报错',
    expectedRuleIds: [],
    input: input([
      entry({ kind: 'knowledge', predicateKey: 'knows', valueText: '口令', payload: { mode: 'unaware', proposition: '口令' }, statement: '主角起初不知道口令', scopeFromChapterId: 'c1', scopeToChapterId: 'c2' }),
      entry({ kind: 'knowledge', predicateKey: 'knows', valueText: '口令', payload: { mode: 'knows', proposition: '口令' }, statement: '主角后来得知口令', scopeFromChapterId: 'c2' }),
      entry({ kind: 'observation', predicateKey: 'applies_knowledge', valueText: '口令', payload: { proposition: '口令' }, statement: '主角在得知后使用口令', scopeFromChapterId: 'c2' }),
    ], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'neg-ability-rule-unlocked',
    category: 'ability-rule',
    summary: '未锁定的能力规则不得产生硬结论',
    expectedRuleIds: [],
    input: input([
      entry({ kind: 'rule', predicateKey: 'ability_max', valueText: '3', status: 'confirmed', statement: '灵力上限三级（未锁定）' }),
      entry({ kind: 'observation', predicateKey: 'ability_used', valueText: '5', statement: '使用了五级灵力', scopeFromChapterId: 'c2' }),
    ], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'neg-ability-confirmed-exception',
    category: 'ability-rule',
    summary: '命中的已确认例外不报能力越界',
    expectedRuleIds: [],
    input: input([
      entry({ kind: 'rule', predicateKey: 'ability_max', valueText: '3', status: 'locked', payload: { exceptions: [{ equals: '5', note: '禁术增幅已由作者确认' }] }, statement: '灵力上限三级，但有确认例外' }),
      entry({ kind: 'observation', predicateKey: 'ability_used', valueText: '5', statement: '在例外条件下使用五级灵力', scopeFromChapterId: 'c2' }),
    ], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'neg-overlap-non-exclusive-or-unknown-values',
    category: 'overlapping-facts',
    summary: '非枚举值或同组近义状态不构成互斥硬冲突',
    expectedRuleIds: [],
    input: input([
      entry({ kind: 'state', predicateKey: 'location', valueText: '北境', statement: '角色在北境' }),
      entry({ kind: 'state', predicateKey: 'location', valueText: '南城', statement: '角色在南城' }),
      entry({ kind: 'state', predicateKey: 'possession', subjectEntityId: 'relic', valueText: 'lost', statement: '遗物丢失' }),
      entry({ kind: 'state', predicateKey: 'possession', subjectEntityId: 'relic', valueText: 'destroyed', statement: '遗物被毁（同属不可用）' }),
    ], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'neg-overlap-non-overlapping-scopes',
    category: 'overlapping-facts',
    summary: '生效范围首尾不重叠的两种状态是正常变化',
    expectedRuleIds: [],
    input: input([
      dead({ scopeFromChapterId: 'c1', scopeToChapterId: 'c2' }),
      entry({ kind: 'state', predicateKey: 'life_status', valueText: 'alive', statement: '角色在第二章转为存活', scopeFromChapterId: 'c2' }),
    ], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'neg-timeline-relative-or-unknown',
    category: 'timeline-order',
    summary: '相对/未知时间类型不参与时间线硬规则',
    expectedRuleIds: [],
    input: input([], {
      focusChapterIds: focus('c3'),
      timelineEvents: [
        timelineEvent({ title: '相对事件', timeKind: 'relative', sortOrder: 0, links: [{ chapterId: 'c3', narrativeRole: 'present' }] }),
        timelineEvent({ title: '未知事件', timeKind: 'unknown', sortOrder: 1, links: [{ chapterId: 'c2', narrativeRole: 'present' }] }),
      ],
    }),
  },
  {
    id: 'neg-timeline-flashback-roles',
    category: 'timeline-order',
    summary: '任一关联标为回忆/提及的倒叙不报矛盾',
    expectedRuleIds: [],
    input: input([], {
      focusChapterIds: focus('c3'),
      timelineEvents: [
        timelineEvent({ title: '先发生的事件', sortOrder: 0, links: [{ chapterId: 'c3', narrativeRole: 'flashback' }] }),
        timelineEvent({ title: '后发生的事件', sortOrder: 1, links: [{ chapterId: 'c2', narrativeRole: 'present' }] }),
      ],
    }),
  },
  {
    id: 'neg-timeline-matching-narrative-order',
    category: 'timeline-order',
    summary: '故事顺序与当前发生的叙述顺序一致时不报矛盾',
    expectedRuleIds: [],
    input: input([], {
      focusChapterIds: focus('c2'),
      timelineEvents: [
        timelineEvent({ title: '先发生的事件', sortOrder: 0, links: [{ chapterId: 'c1', narrativeRole: 'present' }] }),
        timelineEvent({ title: '后发生的事件', sortOrder: 1, links: [{ chapterId: 'c2', narrativeRole: 'present' }] }),
      ],
    }),
  },
  {
    id: 'neg-thread-no-deadline',
    category: 'thread',
    summary: '未设预期窗口不判逾期',
    expectedRuleIds: [],
    input: input([], { focusChapterIds: focus('c12'), commitments: [commitment({ lastProgressChapterId: 'c11' })] }),
  },
  {
    id: 'neg-thread-before-deadline',
    category: 'thread',
    summary: '审查章尚早于预期截止章，不判逾期',
    expectedRuleIds: [],
    input: input([], { focusChapterIds: focus('c2'), commitments: [commitment({ expectedToChapterId: 'c5' })] }),
  },
  {
    id: 'neg-thread-abandoned',
    category: 'thread',
    summary: '作者明确放弃的承诺不判逾期或缺证据',
    expectedRuleIds: [],
    input: input([], { focusChapterIds: focus('c9'), commitments: [commitment({ trackingState: 'abandoned', expectedToChapterId: 'c2', resolvedChapterId: 'c2' })] }),
  },
  {
    id: 'neg-thread-resolved-with-evidence',
    category: 'thread',
    summary: '已回收且有当前有效回收证据不报缺证据',
    expectedRuleIds: [],
    input: input([], {
      focusChapterIds: focus('c4'),
      commitments: [commitment({ trackingState: 'resolved', resolvedChapterId: 'c3', evidence: [{ id: 'ce-ok', chapterId: 'c3', quoteText: '伏笔回收原句', kind: 'resolved', evidenceCurrent: true }] })],
    }),
  },
  {
    id: 'neg-candidate-or-void-never-proves',
    category: 'life-status',
    summary: '仅有失效证据/未知范围/未确认状态时不产生硬结论',
    expectedRuleIds: [],
    input: input([
      dead({ scopeFromChapterId: null, evidenceCurrent: false }),
      dead({ evidenceCurrent: false }),
      acts('c2', { evidenceCurrent: false }),
      acts('c3', { scopeFromChapterId: 'c2', evidenceCurrent: false }),
    ], { focusChapterIds: focus('c2', 'c3') }),
  },
  {
    id: 'neg-life-status-same-chapter-action',
    category: 'life-status',
    summary: '同一章内先行动后死亡（章内顺序未知）不报硬矛盾',
    expectedRuleIds: [],
    input: input([
      dead({ scopeFromChapterId: 'c2', scopeToChapterId: null }),
      acts('c2'),
    ], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'neg-possession-same-chapter-use',
    category: 'possession',
    summary: '同一章内先使用后毁坏/丢失（章内顺序未知）不报硬矛盾',
    expectedRuleIds: [],
    input: input([
      entry({ kind: 'state', predicateKey: 'possession', subjectEntityId: 'relic', valueText: 'destroyed', statement: '遗物在本章被毁', scopeFromChapterId: 'c2' }),
      entry({ kind: 'observation', predicateKey: 'uses_item', subjectEntityId: 'relic', valueText: '', statement: '本章使用遗物', scopeFromChapterId: 'c2' }),
    ], { focusChapterIds: focus('c2') }),
  },
  {
    id: 'neg-knowledge-same-chapter-application',
    category: 'knowledge',
    summary: '同一章内先使用后得知（章内顺序未知）不报硬矛盾',
    expectedRuleIds: [],
    input: input([
      entry({ kind: 'knowledge', predicateKey: 'knows', valueText: '口令', payload: { mode: 'unaware', proposition: '口令' }, statement: '主角在本章得知前不知道口令', scopeFromChapterId: 'c2' }),
      entry({ kind: 'observation', predicateKey: 'applies_knowledge', valueText: '口令', payload: { proposition: '口令' }, statement: '主角在本章使用口令', scopeFromChapterId: 'c2' }),
    ], { focusChapterIds: focus('c2') }),
  },
]
