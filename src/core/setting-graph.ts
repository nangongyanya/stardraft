/**
 * 人物关系图谱的数据层（v1.5）。纯函数：输入设定库的人物与关系，输出可渲染的节点/边与统计。
 * 口径见 docs/v1.5/prd.md §2.1–2.2 与 docs/v1.5/tech.md §三。
 */

export interface GraphEntityInput {
  id: string
  name: string
  aliases: string[]
  summary: string
  tags: string[]
  /** 头像文件名；null 或未传表示没有自定义头像。 */
  avatarFile?: string | null
}

export interface GraphRelationInput {
  id: string
  aId: string
  bId: string
  name: string
  description: string
}

export type GraphFocusHops = 1 | 2

export interface GraphBuildOptions {
  /** 关系名筛选；空数组或未传表示不筛选。 */
  relationNames?: string[]
  /** 只看孤立（无任何关系）人物。 */
  isolatedOnly?: boolean
  /** 聚焦中心人物 id。 */
  focusIds?: string[]
  /** 聚焦跳数，默认 1。 */
  focusHops?: GraphFocusHops
  /** 节点上限，默认 100。 */
  maxNodes?: number
}

export interface GraphNode {
  id: string
  name: string
  summary: string
  tags: string[]
  aliases: string[]
  degree: number
  isolated: boolean
  /** 头像文件名；null 表示使用默认圆形节点。 */
  avatarFile: string | null
}

export interface GraphEdge {
  id: string
  aId: string
  bId: string
  /** 同一对人物的全部（筛选后）关系名，按名称排序。 */
  labels: string[]
  /** 与 `labels` 一一对应的描述。 */
  descriptions: string[]
}

export interface GraphStats {
  totalNodes: number
  totalEdges: number
  visibleNodes: number
  visibleEdges: number
  hiddenNodes: number
  capped: boolean
}

export interface SettingGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
  stats: GraphStats
}

export const GRAPH_DEFAULT_MAX_NODES = 100

const pairKey = (aId: string, bId: string): string =>
  aId < bId ? `${aId}\u0000${bId}` : `${bId}\u0000${aId}`

const byName = (left: string, right: string): number => left.localeCompare(right, 'zh-Hans-CN')

interface LabelEntry {
  pairId: string
  aId: string
  bId: string
  name: string
  description: string
}

/** 按「一对人物」聚合关系；同一对人物的多条关系合并成一条边。 */
function aggregateEdges(relations: GraphRelationInput[]): Map<string, LabelEntry[]> {
  const grouped = new Map<string, LabelEntry[]>()
  relations.forEach((relation) => {
    const key = pairKey(relation.aId, relation.bId)
    const list = grouped.get(key) ?? []
    const [aId, bId] = key.split('\u0000')
    list.push({
      pairId: key,
      aId,
      bId,
      name: relation.name,
      description: relation.description,
    })
    grouped.set(key, list)
  })
  grouped.forEach((list) => {
    list.sort((left, right) => byName(left.name, right.name) || byName(left.description, right.description))
  })
  return grouped
}

export function buildSettingGraph(
  entities: GraphEntityInput[],
  relations: GraphRelationInput[],
  options: GraphBuildOptions = {},
): SettingGraph {
  const known = new Set(entities.map((entity) => entity.id))
  const usable = relations.filter(
    (relation) => known.has(relation.aId) && known.has(relation.bId) && relation.aId !== relation.bId,
  )
  const grouped = aggregateEdges(usable)
  const totalEdges = grouped.size

  const selectedNames = options.relationNames?.filter((name) => name.trim() !== '') ?? []
  const nameFilter = selectedNames.length === 0 ? null : new Set(selectedNames)

  const edges: GraphEdge[] = []
  grouped.forEach((entries, key) => {
    const kept = nameFilter === null ? entries : entries.filter((entry) => nameFilter.has(entry.name))
    if (kept.length === 0) return
    edges.push({
      id: key,
      aId: kept[0].aId,
      bId: kept[0].bId,
      labels: kept.map((entry) => entry.name),
      descriptions: kept.map((entry) => entry.description),
    })
  })

  const degree = new Map<string, number>()
  entities.forEach((entity) => degree.set(entity.id, 0))
  edges.forEach((edge) => {
    degree.set(edge.aId, (degree.get(edge.aId) ?? 0) + 1)
    degree.set(edge.bId, (degree.get(edge.bId) ?? 0) + 1)
  })

  const nodes: GraphNode[] = entities.map((entity) => {
    const count = degree.get(entity.id) ?? 0
    return {
      id: entity.id,
      name: entity.name,
      summary: entity.summary,
      tags: entity.tags,
      aliases: entity.aliases,
      degree: count,
      isolated: count === 0,
      avatarFile: entity.avatarFile ?? null,
    }
  })

  let visible = nodes
  let visibleEdges = edges

  if (options.isolatedOnly === true) {
    visible = nodes.filter((node) => node.isolated)
    visibleEdges = []
  }

  const focusIds = (options.focusIds ?? []).filter((id) => known.has(id))
  if (focusIds.length > 0 && options.isolatedOnly !== true) {
    const hops = options.focusHops ?? 1
    const adjacency = new Map<string, string[]>()
    edges.forEach((edge) => {
      adjacency.set(edge.aId, [...(adjacency.get(edge.aId) ?? []), edge.bId])
      adjacency.set(edge.bId, [...(adjacency.get(edge.bId) ?? []), edge.aId])
    })
    const allowed = new Set(focusIds)
    let frontier = focusIds
    for (let hop = 0; hop < hops; hop += 1) {
      const next: string[] = []
      frontier.forEach((id) => {
        ;(adjacency.get(id) ?? []).forEach((neighbor) => {
          if (!allowed.has(neighbor)) {
            allowed.add(neighbor)
            next.push(neighbor)
          }
        })
      })
      frontier = next
      if (frontier.length === 0) break
    }
    visible = visible.filter((node) => allowed.has(node.id))
    visibleEdges = visibleEdges.filter((edge) => allowed.has(edge.aId) && allowed.has(edge.bId))
  }

  const maxNodes = options.maxNodes ?? GRAPH_DEFAULT_MAX_NODES
  let capped = false
  if (visible.length > maxNodes) {
    capped = true
    const ordered = [...visible].sort(
      (left, right) =>
        right.degree - left.degree || byName(left.name, right.name) || (left.id < right.id ? -1 : 1),
    )
    visible = ordered.slice(0, maxNodes)
    const kept = new Set(visible.map((node) => node.id))
    visibleEdges = visibleEdges.filter((edge) => kept.has(edge.aId) && kept.has(edge.bId))
  }

  visible = [...visible].sort((left, right) => byName(left.name, right.name) || (left.id < right.id ? -1 : 1))
  const nameOf = new Map(visible.map((node) => [node.id, node.name]))
  visibleEdges = [...visibleEdges].sort(
    (left, right) =>
      byName(nameOf.get(left.aId) ?? left.aId, nameOf.get(right.aId) ?? right.aId) ||
      byName(nameOf.get(left.bId) ?? left.bId, nameOf.get(right.bId) ?? right.bId) ||
      byName(left.labels[0] ?? '', right.labels[0] ?? ''),
  )

  return {
    nodes: visible,
    edges: visibleEdges,
    stats: {
      totalNodes: entities.length,
      totalEdges,
      visibleNodes: visible.length,
      visibleEdges: visibleEdges.length,
      hiddenNodes: entities.length - visible.length,
      capped,
    },
  }
}

/** 作品里出现过的全部关系名（去重、按拼音序），用于筛选菜单。 */
export function listRelationNames(relations: GraphRelationInput[]): string[] {
  const names = new Set<string>()
  relations.forEach((relation) => {
    const name = relation.name.trim()
    if (name !== '') names.add(name)
  })
  return [...names].sort(byName)
}

export function normalizeSearchTerm(term: string): string {
  return term
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, '')
}

/** 按名称或别名匹配人物，最多返回 8 条；排序：名称完全相等 > 名称前缀 > 别名 > 其他。 */
export function matchGraphNodes(nodes: GraphNode[], term: string, limit = 8): GraphNode[] {
  const keyword = normalizeSearchTerm(term)
  if (keyword === '') return []
  const scored: { node: GraphNode; score: number }[] = []
  nodes.forEach((node) => {
    const name = normalizeSearchTerm(node.name)
    const aliasHit = node.aliases.some((alias) => normalizeSearchTerm(alias).includes(keyword))
    if (name === keyword) scored.push({ node, score: 0 })
    else if (name.startsWith(keyword)) scored.push({ node, score: 1 })
    else if (aliasHit) scored.push({ node, score: 2 })
    else if (name.includes(keyword)) scored.push({ node, score: 3 })
  })
  return scored
    .sort(
      (left, right) =>
        left.score - right.score ||
        left.node.name.length - right.node.name.length ||
        byName(left.node.name, right.node.name),
    )
    .slice(0, limit)
    .map((entry) => entry.node)
}
