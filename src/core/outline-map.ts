/**
 * 大纲思维导图的文本解析与序列化（v1.5）。
 *
 * 唯一事实源仍是 `works.outline` / `chapters.outline` 的纯文本：本模块只做
 * 「文本 → 模型」与「模型 → 文本」两个方向的纯函数转换，不保存任何状态。
 * 结构化约定见 docs/v1.5/tech.md §五：缩进 + 列表符 + `#` 标题，其余行视为备注。
 */

export const MAP_MAX_LINES = 2000

const INDENT_TAB_WIDTH = 4
const INDENT_FULLWIDTH_SPACE_WIDTH = 2
const INDENT_STEP = '  '

/** 列表符白名单：`- * + · •`、`1.`、`1)`、`1、`、`（1）`、`一、`。 */
const MARKER_RE =
  /^(?:[-*+·•](?:[ \t]+|$)|\d{1,3}[.)](?:[ \t]+|$)|\d{1,3}、|[（(]\d{1,3}[）)]|[一二三四五六七八九十百千]+[、.])/

/** 标题：`#` 1–6 个 + 空格 + 文字。 */
const HEADING_RE = /^(#{1,6})[ \t]+(.*)$/

export type MapLineEnding = '\n' | '\r\n'

export interface MapNote {
  /** 原始整行文本（空行也保留，用于维持排版）。 */
  text: string
  /** 原始行号，从 0 起。 */
  lineNo: number
}

export interface MapNode {
  /** 会话内稳定 id：结构行首次出现时的行号；新增节点用 `new-N`。 */
  id: string
  text: string
  /** 原列表符（含其后空白，如 `- ` / `一、`），新增节点为 `- `。 */
  marker: string
  /** 标题行的 `#` 个数，列表行为 null。 */
  headingLevel: number | null
  /** 紧挨在该节点之前、属于它的备注行（含空行）。 */
  notes: MapNote[]
  children: MapNode[]
}

export interface OutlineMapModel {
  nodes: MapNode[]
  /** 首个结构行之前的备注行。 */
  rootNotes: MapNote[]
  /** 最后一个结构行之后的备注行。 */
  notesAfterLast: MapNote[]
  /** 未识别为结构的非空行数（会被当作备注原样保留）。 */
  unrecognized: number
  lineEnding: MapLineEnding
  /** 超过 `MAP_MAX_LINES` 时只解析前 `MAP_MAX_LINES` 行。 */
  truncated: boolean
}

interface SplitLine {
  indentWidth: number
  rest: string
}

export function splitIndent(line: string): SplitLine {
  let width = 0
  let index = 0
  while (index < line.length) {
    const char = line[index]
    if (char === ' ') width += 1
    else if (char === '\t') width += INDENT_TAB_WIDTH
    else if (char === '　') width += INDENT_FULLWIDTH_SPACE_WIDTH
    else break
    index += 1
  }
  return { indentWidth: width, rest: line.slice(index) }
}

function isFence(line: string): boolean {
  return line.trim().startsWith('```')
}

function matchHeading(rest: string): { level: number; text: string } | null {
  const matched = HEADING_RE.exec(rest)
  if (matched === null) return null
  return { level: matched[1].length, text: matched[2].trim() }
}

function matchItem(rest: string): { marker: string; text: string } | null {
  const matched = MARKER_RE.exec(rest)
  if (matched === null) return null
  // 列表符原样保留（含其后的空白），保证 `一、总纲` 与 `1. 细节` 写回时不被改成统一空格。
  return { marker: matched[0], text: rest.slice(matched[0].length).trim() }
}

interface StructuralLine {
  lineNo: number
  indentWidth: number
  heading: { level: number; text: string } | null
  item: { marker: string; text: string } | null
}

function scanStructuralLines(lines: string[]): StructuralLine[] {
  const result: StructuralLine[] = []
  let inFence = false
  lines.forEach((line, lineNo) => {
    if (isFence(line)) {
      inFence = !inFence
      return
    }
    if (inFence) return
    if (line.trim() === '') return
    const { indentWidth, rest } = splitIndent(line)
    const heading = matchHeading(rest)
    const item = heading === null ? matchItem(rest) : null
    if (heading === null && item === null) return
    result.push({ lineNo, indentWidth, heading, item })
  })
  return result
}

function normalizeText(text: string): { lineEnding: MapLineEnding; lines: string[] } {
  const lineEnding: MapLineEnding = text.includes('\r\n') ? '\r\n' : '\n'
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  return { lineEnding, lines: normalized.split('\n') }
}

export function parseOutlineMap(text: string): OutlineMapModel {
  const { lineEnding, lines: allLines } = normalizeText(text)
  const truncated = allLines.length > MAP_MAX_LINES
  const lines = truncated ? allLines.slice(0, MAP_MAX_LINES) : allLines

  const structural = scanStructuralLines(lines)
  const headings = structural.filter((line) => line.heading !== null)
  const minHeadingHash =
    headings.length === 0 ? 1 : Math.min(...headings.map((line) => line.heading?.level ?? 1))
  const positiveWidths = [...new Set(structural.filter((line) => line.indentWidth > 0).map((line) => line.indentWidth))].sort(
    (a, b) => a - b,
  )
  // 缩进排名：0 表示未缩进，正缩进按宽度从小到大排 1、2、3…（相对宽度，不按字面空格数）。
  const indentRank = (indentWidth: number): number =>
    indentWidth === 0 ? 0 : positiveWidths.indexOf(indentWidth) + 1

  let headingBase = 0
  const path: MapNode[] = []
  const root: MapNode[] = []
  let pending: MapNote[] = []
  let rootNotes: MapNote[] = []
  let hasStructural = false
  const structuralByLine = new Map<number, StructuralLine>(
    structural.map((line) => [line.lineNo, line]),
  )

  const flushNotesTo = (node: MapNode): void => {
    node.notes.push(...pending)
    pending = []
  }

  lines.forEach((raw, lineNo) => {
    const entry = structuralByLine.get(lineNo)
    if (entry === undefined) {
      pending.push({ text: raw, lineNo })
      return
    }
    // 标题层级按 `#` 个数相对全文最小标题归一；列表行挂在「最近标题的下一层 + 缩进排名」。
    let level: number
    if (entry.heading !== null) {
      level = Math.max(0, entry.heading.level - minHeadingHash)
      headingBase = level + 1
    } else {
      level = headingBase + indentRank(entry.indentWidth)
    }
    const node: MapNode = {
      id: `line-${lineNo}`,
      text: entry.heading !== null ? entry.heading.text : (entry.item?.text ?? ''),
      marker: entry.item?.marker ?? '-',
      headingLevel: entry.heading?.level ?? null,
      notes: [],
      children: [],
    }
    if (!hasStructural) {
      rootNotes = pending
      pending = []
      hasStructural = true
    }
    if (level <= 0) {
      path.length = 0
      root.push(node)
    } else {
      const parent = path[level - 1]
      path.length = Math.min(path.length, level)
      if (parent === undefined) {
        root.push(node)
      } else {
        parent.children.push(node)
      }
    }
    path[level] = node
    flushNotesTo(node)
  })

  const notesAfterLast = pending
  const unrecognized = [...rootNotes, ...notesAfterLast, ...collectNotes(root)].filter(
    (note) => note.text.trim() !== '',
  ).length

  return {
    nodes: root,
    rootNotes,
    notesAfterLast,
    unrecognized,
    lineEnding,
    truncated,
  }
}

function collectNotes(nodes: MapNode[]): MapNote[] {
  const notes: MapNote[] = []
  const walk = (list: MapNode[]): void => {
    list.forEach((node) => {
      notes.push(...node.notes)
      walk(node.children)
    })
  }
  walk(nodes)
  return notes
}

function formatNode(node: MapNode, indent: number, out: string[]): void {
  node.notes.forEach((note) => out.push(note.text))
  const text = node.text.trim()
  if (text === '' && node.children.length === 0) return
  if (node.headingLevel !== null) {
    // 标题保持无缩进、`#` 个数原样：缩进留给列表行表达「相对上级标题的层级」。
    out.push(`${'#'.repeat(node.headingLevel)} ${text}`)
    node.children.forEach((child) => formatNode(child, 0, out))
    return
  }
  out.push(`${INDENT_STEP.repeat(indent)}${node.marker}${text}`.trimEnd())
  node.children.forEach((child) => formatNode(child, indent + 1, out))
}

export function formatOutlineMap(model: OutlineMapModel): string {
  const out: string[] = []
  model.rootNotes.forEach((note) => out.push(note.text))
  model.nodes.forEach((node) => formatNode(node, 0, out))
  model.notesAfterLast.forEach((note) => out.push(note.text))
  return out.join(model.lineEnding)
}

// ---------------------------------------------------------------- 结构编辑

export function cloneMapNode(node: MapNode): MapNode {
  return {
    ...node,
    notes: node.notes.map((note) => ({ ...note })),
    children: node.children.map(cloneMapNode),
  }
}

export function cloneOutlineMap(model: OutlineMapModel): OutlineMapModel {
  return {
    ...model,
    nodes: model.nodes.map(cloneMapNode),
    rootNotes: model.rootNotes.map((note) => ({ ...note })),
    notesAfterLast: model.notesAfterLast.map((note) => ({ ...note })),
  }
}

interface Location {
  node: MapNode
  container: MapNode[]
  index: number
  parent: MapNode | null
}

function locate(model: OutlineMapModel, id: string): Location | null {
  let found: Location | null = null
  const walk = (list: MapNode[], parent: MapNode | null): void => {
    for (let index = 0; index < list.length; index += 1) {
      const node = list[index]
      if (node.id === id) {
        found = { node, container: list, index, parent }
        return
      }
      walk(node.children, node)
      if (found !== null) return
    }
  }
  walk(model.nodes, null)
  return found
}

export function findMapNode(model: OutlineMapModel, id: string): MapNode | null {
  return locate(model, id)?.node ?? null
}

export interface MapNodePosition {
  parentId: string | null
  index: number
  siblingCount: number
}

export function mapNodePosition(model: OutlineMapModel, id: string): MapNodePosition | null {
  const location = locate(model, id)
  if (location === null) return null
  return {
    parentId: location.parent?.id ?? null,
    index: location.index,
    siblingCount: location.container.length,
  }
}

export function countMapNodes(nodes: MapNode[]): number {
  return nodes.reduce((total, node) => total + 1 + countMapNodes(node.children), 0)
}

function isDescendant(ancestor: MapNode, id: string): boolean {
  return ancestor.children.some((child) => child.id === id || isDescendant(child, id))
}

function freshId(model: OutlineMapModel, seed: string): string {
  const ids = new Set<string>()
  const walk = (list: MapNode[]): void => {
    list.forEach((node) => {
      ids.add(node.id)
      walk(node.children)
    })
  }
  walk(model.nodes)
  let index = 0
  while (ids.has(`${seed}-${index}`)) index += 1
  return `${seed}-${index}`
}

function newMapNode(model: OutlineMapModel, text: string): MapNode {
  return { id: freshId(model, 'new'), text, marker: '- ', headingLevel: null, notes: [], children: [] }
}

/** 把被删除节点的备注并到相邻节点上，避免编辑导致文本丢失。 */
function absorbNotes(location: Location, notes: MapNote[]): void {
  if (notes.length === 0) return
  const next = location.container[location.index + 1]
  if (next !== undefined) {
    next.notes = [...notes, ...next.notes]
    return
  }
  const previous = location.container[location.index - 1]
  if (previous !== undefined) {
    previous.notes = [...previous.notes, ...notes]
  }
}

/** 节点的层级路径（从根开始的索引序列），用于在重新解析后找回同一个位置。 */
export function mapNodePath(model: OutlineMapModel, id: string): number[] | null {
  const walk = (list: MapNode[], prefix: number[]): number[] | null => {
    for (let index = 0; index < list.length; index += 1) {
      const node = list[index]
      const path = [...prefix, index]
      if (node.id === id) return path
      const found = walk(node.children, path)
      if (found !== null) return found
    }
    return null
  }
  return walk(model.nodes, [])
}

/** 按层级路径取节点 id；路径越界返回 null。 */
export function mapNodeIdAtPath(model: OutlineMapModel, path: number[]): string | null {
  let list = model.nodes
  let node: MapNode | null = null
  for (const index of path) {
    node = list[index] ?? null
    if (node === null) return null
    list = node.children
  }
  return node?.id ?? null
}

export function setMapNodeText(model: OutlineMapModel, id: string, text: string): OutlineMapModel | null {
  const next = cloneOutlineMap(model)
  const location = locate(next, id)
  if (location === null) return null
  location.node.text = text
  return next
}

export function addMapChild(model: OutlineMapModel, parentId: string | null, text = ''): {
  model: OutlineMapModel
  id: string
} | null {
  const next = cloneOutlineMap(model)
  const node = newMapNode(next, text)
  if (parentId === null) {
    next.nodes.push(node)
    return { model: next, id: node.id }
  }
  const location = locate(next, parentId)
  if (location === null) return null
  location.node.children.push(node)
  return { model: next, id: node.id }
}

export function addMapSibling(model: OutlineMapModel, id: string, text = ''): {
  model: OutlineMapModel
  id: string
} | null {
  const next = cloneOutlineMap(model)
  const location = locate(next, id)
  if (location === null) return null
  const node = newMapNode(next, text)
  location.container.splice(location.index + 1, 0, node)
  return { model: next, id: node.id }
}

/** 缩进：成为前一个同级节点的最后一个子节点；没有前同级则不可用。 */
export function indentMapNode(model: OutlineMapModel, id: string): OutlineMapModel | null {
  const next = cloneOutlineMap(model)
  const location = locate(next, id)
  if (location === null) return null
  const previous = location.container[location.index - 1]
  if (previous === undefined) return null
  location.container.splice(location.index, 1)
  previous.children.push(location.node)
  return next
}

/** 提升：成为父节点的下一个同级；已是根节点则不可用。 */
export function outdentMapNode(model: OutlineMapModel, id: string): OutlineMapModel | null {
  const next = cloneOutlineMap(model)
  const location = locate(next, id)
  if (location === null || location.parent === null) return null
  const parentId = location.parent.id
  const parentLocation = locate(next, parentId)
  if (parentLocation === null) return null
  location.container.splice(location.index, 1)
  parentLocation.container.splice(parentLocation.index + 1, 0, location.node)
  return next
}

/** 删除：有子节点时把子节点提上来（PRD FR-08 的「删除带子节点需确认」由界面负责）。 */
export function removeMapNode(model: OutlineMapModel, id: string): OutlineMapModel | null {
  const next = cloneOutlineMap(model)
  const location = locate(next, id)
  if (location === null) return null
  const { node, container, index } = location
  const absorbed = [...node.notes, ...(node.children[0]?.notes ?? [])]
  if (node.children.length > 0) {
    node.children[0].notes = absorbed
    container.splice(index, 1, ...node.children)
  } else {
    absorbNotes(location, absorbed)
    container.splice(index, 1)
  }
  return next
}

/** 拖动：把节点（含子树）移到 `targetId` 之前，落在目标所在层级。 */
export function moveMapNodeBefore(
  model: OutlineMapModel,
  id: string,
  targetId: string,
): OutlineMapModel | null {
  if (id === targetId) return null
  const next = cloneOutlineMap(model)
  const source = locate(next, id)
  if (source === null) return null
  if (isDescendant(source.node, targetId)) return null
  const target = locate(next, targetId)
  if (target === null) return null
  source.container.splice(source.index, 1)
  const moved = locate(next, targetId)
  if (moved === null) return null
  moved.container.splice(moved.index, 0, source.node)
  return next
}

/** 拖动到末尾：落到 `parentId` 的最后一个子节点（`null` 为根层末尾）。 */
export function moveMapNodeToEnd(
  model: OutlineMapModel,
  id: string,
  parentId: string | null,
): OutlineMapModel | null {
  const next = cloneOutlineMap(model)
  const source = locate(next, id)
  if (source === null) return null
  const container =
    parentId === null ? next.nodes : (locate(next, parentId)?.node.children ?? null)
  if (container === null) return null
  if (container === source.container && source.index === container.length - 1) return null
  if (parentId !== null && (parentId === id || isDescendant(source.node, parentId))) return null
  source.container.splice(source.index, 1)
  container.push(source.node)
  return next
}
