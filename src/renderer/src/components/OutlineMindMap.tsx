import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import {
  ChevronDown,
  ChevronRight,
  IndentDecrease,
  IndentIncrease,
  ListTree,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  addMapChild,
  countMapNodes,
  findMapNode,
  formatOutlineMap,
  indentMapNode,
  mapNodeIdAtPath,
  mapNodePath,
  mapNodePosition,
  moveMapNodeBefore,
  moveMapNodeToEnd,
  outdentMapNode,
  parseOutlineMap,
  removeMapNode,
  setMapNodeText,
  type MapNode,
  type OutlineMapModel,
} from '@core/outline-map'
import { ConfirmDialog } from './ConfirmDialog'

const NEW_NODE_TEXT = '新节点'

export interface OutlineMindMapProps {
  value: string
  readOnly: boolean
  onChange: (next: string) => void
  onSwitchToText: () => void
  status: ReactNode
  /** 冲突 / 失败提示条（由 OutlineView 按保存状态渲染）。 */
  banner?: ReactNode
}

interface VisibleRow {
  kind: 'node' | 'note'
  id: string
  depth: number
  text: string
  node?: MapNode
  hasChildren?: boolean
}

function flattenRows(model: OutlineMapModel, collapsed: Set<string>): VisibleRow[] {
  const rows: VisibleRow[] = []
  const pushNotes = (node: MapNode, depth: number): void => {
    node.notes.forEach((note, index) => {
      if (note.text.trim() === '') return
      rows.push({ kind: 'note', id: `${node.id}-note-${index}`, depth, text: note.text.trim() })
    })
  }
  const walk = (nodes: MapNode[], depth: number): void => {
    nodes.forEach((node) => {
      pushNotes(node, depth)
      rows.push({
        kind: 'node',
        id: node.id,
        depth,
        text: node.text,
        node,
        hasChildren: node.children.length > 0,
      })
      if (!collapsed.has(node.id)) walk(node.children, depth + 1)
    })
  }
  walk(model.nodes, 0)
  return rows
}

/** 导图里「新增」后的行内编辑：新节点总是空文本，直接进入编辑。 */
export const OutlineMindMap = function OutlineMindMap({
  value,
  readOnly,
  onChange,
  onSwitchToText,
  status,
  banner,
}: OutlineMindMapProps) {
  const model = useMemo(() => parseOutlineMap(value), [value])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const composingRef = useRef(false)
  const dragRef = useRef<{ id: string; moved: boolean; x: number; y: number } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  const rows = useMemo(() => flattenRows(model, collapsed), [model, collapsed])
  const nodeRows = rows.filter((row) => row.kind === 'node')
  const position = selectedId === null ? null : mapNodePosition(model, selectedId)
  const total = countMapNodes(model.nodes)
  const allCollapsed =
    total > 0 && nodeRows.every((row) => row.hasChildren !== true || collapsed.has(row.id))

  useEffect(() => {
    if (editing !== null) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [editing])

  useEffect(() => {
    if (notice === null) return
    const timer = window.setTimeout(() => setNotice(null), 2400)
    return () => window.clearTimeout(timer)
  }, [notice])

  // 键盘上下移动或结构改动后，把当前行滚进可视区（长大纲里不滚就看不到选中项）。
  useEffect(() => {
    const body = bodyRef.current
    const target = editing === null ? selectedId : editing.id
    if (body === null || target === null) return
    const row = body.querySelector<HTMLElement>(`[data-map-node="${target}"]`)
    if (row === null) return
    const bodyRect = body.getBoundingClientRect()
    const rowRect = row.getBoundingClientRect()
    if (rowRect.top < bodyRect.top) {
      body.scrollTop -= bodyRect.top - rowRect.top - 8
    } else if (rowRect.bottom > bodyRect.bottom) {
      body.scrollTop += rowRect.bottom - bodyRect.bottom + 8
    }
  }, [selectedId, editing, rows])

  function commit(next: OutlineMapModel | null): void {
    if (next === null) return
    onChange(formatOutlineMap(next))
  }

  /**
   * 结构改动后按「层级路径」把选中态接到新文本上：格式化再解析会重新分配
   * 行号 id，只有路径能跨这一次重排指出同一个位置。
   */
  function commitAt(next: OutlineMapModel | null, path: number[] | null): void {
    if (next === null) return
    const formatted = formatOutlineMap(next)
    onChange(formatted)
    setSelectedId(path === null ? null : mapNodeIdAtPath(parseOutlineMap(formatted), path))
  }

  function startEditing(id: string, text: string): void {
    if (readOnly) return
    setSelectedId(id)
    setEditing({ id, text })
  }

  function submitEditing(): void {
    if (editing === null) return
    const current = editing
    setEditing(null)
    if (mapNodeTextOf(model, current.id) === current.text) return
    commit(setMapNodeText(model, current.id, current.text))
  }

  function addChild(): void {
    if (readOnly) return
    const parentId = selectedId
    const parent = parentId === null ? null : findMapNode(model, parentId)
    const parentPath = parentId === null ? [] : (mapNodePath(model, parentId) ?? [])
    // 空文本的结构行在格式化时会被丢掉，所以先给一个占位文字，进入编辑后整行选中待替换。
    const created = addMapChild(model, parentId, NEW_NODE_TEXT)
    if (created === null) return
    const path =
      parentId === null ? [model.nodes.length] : [...parentPath, parent?.children.length ?? 0]
    const expanded = new Set(collapsed)
    if (parentId !== null) expanded.delete(parentId)
    setCollapsed(expanded)
    const formatted = formatOutlineMap(created.model)
    onChange(formatted)
    const createdId = mapNodeIdAtPath(parseOutlineMap(formatted), path)
    if (createdId !== null) startEditing(createdId, NEW_NODE_TEXT)
  }

  function indent(): void {
    if (readOnly || selectedId === null) return
    const siblings = siblingIds(model, selectedId)
    const index = siblings.indexOf(selectedId)
    const previous = index > 0 ? findMapNode(model, siblings[index - 1]) : null
    if (previous === null) return
    commitAt(indentMapNode(model, selectedId), [
      ...(mapNodePath(model, previous.id) ?? []),
      previous.children.length,
    ])
  }

  function outdent(): void {
    if (readOnly || selectedId === null) return
    const parentId = position?.parentId ?? null
    if (parentId === null) return
    const siblings = siblingIds(model, parentId)
    const parentIndex = siblings.indexOf(parentId)
    const parentPath = mapNodePath(model, parentId) ?? []
    commitAt(outdentMapNode(model, selectedId), [...parentPath.slice(0, -1), parentIndex + 1])
  }

  function deleteNode(id: string): void {
    const parentId = mapNodePosition(model, id)?.parentId ?? null
    const parentPath = parentId === null ? null : mapNodePath(model, parentId)
    const removed = removeMapNode(model, id)
    if (removed === null) return
    commitAt(removed, parentPath)
    setPendingDelete(null)
    setNotice('已删除 1 行')
  }

  function requestDelete(): void {
    if (readOnly || selectedId === null) return
    const node = nodeRows.find((row) => row.id === selectedId)?.node
    if (node === undefined) return
    if (node.children.length > 0) {
      setPendingDelete(selectedId)
      return
    }
    deleteNode(selectedId)
  }

  function moveSelection(step: -1 | 1): void {
    if (nodeRows.length === 0) return
    const index = nodeRows.findIndex((row) => row.id === selectedId)
    const nextIndex = index === -1 ? 0 : Math.min(nodeRows.length - 1, Math.max(0, index + step))
    setSelectedId(nodeRows[nextIndex].id)
  }

  function moveSibling(step: -1 | 1): void {
    if (readOnly || selectedId === null || position === null) return
    const siblings = siblingIds(model, selectedId)
    const index = siblings.indexOf(selectedId)
    if (index === -1) return
    if (step === -1) {
      const previous = siblings[index - 1]
      if (previous === undefined) return
      commit(moveMapNodeBefore(model, selectedId, previous))
      return
    }
    const next = siblings[index + 1]
    if (next === undefined) return
    const after = siblings[index + 2]
    commit(
      after === undefined
        ? moveMapNodeToEnd(model, selectedId, position.parentId)
        : moveMapNodeBefore(model, selectedId, after),
    )
  }

  function onRowKeyDown(event: ReactKeyboardEvent<HTMLDivElement>, row: VisibleRow): void {
    if (editing !== null || composingRef.current) return
    const key = event.key
    if (key === 'ArrowDown') {
      event.preventDefault()
      moveSelection(1)
      return
    }
    if (key === 'ArrowUp') {
      event.preventDefault()
      moveSelection(-1)
      return
    }
    if (key === 'Enter') {
      event.preventDefault()
      setSelectedId(row.id)
      addChild()
      return
    }
    if (key === 'F2') {
      event.preventDefault()
      startEditing(row.id, row.text)
      return
    }
    if (key === 'Tab') {
      event.preventDefault()
      setSelectedId(row.id)
      if (event.shiftKey) outdent()
      else indent()
      return
    }
    if (key === 'Delete') {
      event.preventDefault()
      setSelectedId(row.id)
      requestDelete()
      return
    }
    if (key === 'ArrowRight' || key === 'ArrowLeft') {
      if (row.hasChildren !== true) return
      event.preventDefault()
      const next = new Set(collapsed)
      if (key === 'ArrowRight') next.delete(row.id)
      else next.add(row.id)
      setCollapsed(next)
      return
    }
    if (event.altKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
      event.preventDefault()
      setSelectedId(row.id)
      moveSibling(key === 'ArrowUp' ? -1 : 1)
    }
  }
  function beginDrag(event: ReactPointerEvent<HTMLDivElement>, row: VisibleRow): void {
    if (readOnly || editing !== null) return
    if (event.button !== 0) return
    dragRef.current = { id: row.id, moved: false, x: event.clientX, y: event.clientY }
    setSelectedId(row.id)
  }

  function trackDrag(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current
    if (drag === null) return
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 4) {
      drag.moved = true
    }
  }

  function endDrag(event: ReactPointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current
    dragRef.current = null
    if (drag === null || !drag.moved) return
    const target = document
      .elementsFromPoint(event.clientX, event.clientY)
      .map((element) => element.getAttribute('data-map-node'))
      .find((id): id is string => id !== null)
    if (target === undefined || target === drag.id) return
    commit(moveMapNodeBefore(model, drag.id, target))
  }

  if (model.nodes.length === 0) {
    const onlyNotes = [...model.rootNotes, ...model.notesAfterLast].some(
      (note) => note.text.trim() !== '',
    )
    return (
      <div className="outline-map">
        <div className="outline-map-toolbar">
          <span className="outline-map-toolbar-note">
            {model.truncated ? '大纲超过 2000 行，导图暂不支持编辑。' : '导图还没有内容。'}
          </span>
          <div className="outline-map-toolbar-right">{status}</div>
        </div>
        {banner}
        {onlyNotes ? (
          <div className="outline-map-body">
            <p className="outline-map-hint">当前大纲没有可识别的层级，已按纯文本显示。</p>
            <pre className="outline-map-plain">{value}</pre>
          </div>
        ) : (
          <div className="outline-map-empty">
            <ListTree size={32} strokeWidth={1.5} aria-hidden="true" />
            <h3>这部大纲还是空的</h3>
            <p>在文本里写第一行，导图就会长出来。</p>
            <button type="button" className="btn btn-primary" onClick={onSwitchToText}>
              去文本写第一行
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="outline-map">
      <div className="outline-map-toolbar">
        <div className="outline-map-toolbar-left">
          <button
            type="button"
            className="btn btn-ghost btn-small"
            disabled={readOnly || model.truncated}
            onClick={addChild}
          >
            <Plus size={14} strokeWidth={1.5} aria-hidden="true" /> 新增子节点
          </button>
          <button
            type="button"
            className="icon-button-sm"
            aria-label="缩进"
            title={position === null || position.index === 0 ? '已经是第一个同级节点' : '缩进'}
            disabled={readOnly || position === null || position.index === 0 || model.truncated}
            onClick={indent}
          >
            <IndentIncrease size={15} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button-sm"
            aria-label="提升"
            title={position === null || position.parentId === null ? '已经是顶层节点' : '提升'}
            disabled={readOnly || position === null || position.parentId === null || model.truncated}
            onClick={outdent}
          >
            <IndentDecrease size={15} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-small btn-text-danger"
            disabled={readOnly || selectedId === null || model.truncated}
            onClick={requestDelete}
          >
            <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" /> 删除
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            disabled={nodeRows.every((row) => row.hasChildren !== true) || model.truncated}
            onClick={() => {
              setCollapsed(allCollapsed ? new Set() : new Set(nodeRows.filter((row) => row.hasChildren).map((row) => row.id)))
            }}
          >
            {allCollapsed ? '全部展开' : '全部折叠'}
          </button>
        </div>
        <div className="outline-map-toolbar-right">{status}</div>
      </div>
      {banner}
      {model.truncated ? (
        <div className="outline-map-warning" role="status">
          <span>大纲超过 2000 行，只显示了前 2000 行；请先在文本里拆分。</span>
          <button type="button" className="btn btn-link" onClick={onSwitchToText}>
            切到文本查看
          </button>
        </div>
      ) : model.unrecognized > 0 ? (
        <div className="outline-map-warning" role="status">
          <span>有 {model.unrecognized} 行没能识别为层级，已按原文保留。</span>
          <button type="button" className="btn btn-link" onClick={onSwitchToText}>
            切到文本查看
          </button>
        </div>
      ) : null}
      <div className="outline-map-body" ref={bodyRef}>
        <div className="outline-map-tree" role="tree" aria-label="大纲导图">
          {rows.map((row) =>
          row.kind === 'note' ? (
            <div
              key={row.id}
              className="outline-map-note"
              title="这段文字不参与层级，会原样保留"
            >
              <span className="outline-map-guide" style={{ marginLeft: row.depth * 20 }} />
              <span className="outline-map-note-text">{row.text}</span>
            </div>
          ) : editing !== null && editing.id === row.id ? (
            <div
              key={row.id}
              data-map-node={row.id}
              className="outline-map-row is-editing"
              style={{ paddingLeft: row.depth * 20 + 10 }}
            >
              <input
                ref={inputRef}
                className="outline-map-input"
                aria-label="编辑这一行"
                value={editing.text}
                onChange={(event) => setEditing({ id: row.id, text: event.target.value })}
                onCompositionStart={() => {
                  composingRef.current = true
                }}
                onCompositionEnd={() => {
                  composingRef.current = false
                }}
                onBlur={submitEditing}
                onKeyDown={(event) => {
                  if (composingRef.current) return
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    submitEditing()
                  } else if (event.key === 'Escape') {
                    event.preventDefault()
                    setEditing(null)
                  }
                }}
              />
            </div>
          ) : (
            <div
              key={row.id}
              role="treeitem"
              aria-selected={row.id === selectedId}
              aria-level={row.depth + 1}
              aria-expanded={row.hasChildren === true ? !collapsed.has(row.id) : undefined}
              tabIndex={row.id === selectedId ? 0 : -1}
              data-map-node={row.id}
              className={`outline-map-row${row.id === selectedId ? ' is-selected' : ''}`}
              style={{ paddingLeft: row.depth * 20 + 10 }}
              onPointerDown={(event) => beginDrag(event, row)}
              onPointerMove={trackDrag}
              onPointerUp={endDrag}
              onClick={() => setSelectedId(row.id)}
              onDoubleClick={() => startEditing(row.id, row.text)}
              onKeyDown={(event) => onRowKeyDown(event, row)}
            >
              <button
                type="button"
                className={`outline-map-toggle${row.hasChildren === true ? '' : ' is-empty'}`}
                aria-label={collapsed.has(row.id) ? '展开' : '折叠'}
                tabIndex={-1}
                onClick={(event) => {
                  event.stopPropagation()
                  if (row.hasChildren !== true) return
                  const next = new Set(collapsed)
                  if (next.has(row.id)) next.delete(row.id)
                  else next.add(row.id)
                  setCollapsed(next)
                }}
              >
                {row.hasChildren !== true ? null : collapsed.has(row.id) ? (
                  <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
                )}
              </button>
              <span className="outline-map-text">{row.text === '' ? '（空）' : row.text}</span>
            </div>
          ),
          )}
        </div>
      </div>
      {notice !== null ? (
        <div className="outline-map-notice" role="status">
          {notice}
        </div>
      ) : null}
      <ConfirmDialog
        open={pendingDelete !== null}
        title={`删除这一行及其 ${childCountOf(model, pendingDelete)} 个子节点？`}
        confirmLabel="删除"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete !== null) deleteNode(pendingDelete)
        }}
      >
        <p>
          删除后这 {childCountOf(model, pendingDelete) + 1} 行的文字会从大纲里移除，保存后不可恢复。
        </p>
      </ConfirmDialog>
    </div>
  )
}

function mapNodeTextOf(model: OutlineMapModel, id: string): string {
  const search = (nodes: MapNode[]): string | null => {
    for (const node of nodes) {
      if (node.id === id) return node.text
      const found = search(node.children)
      if (found !== null) return found
    }
    return null
  }
  return search(model.nodes) ?? ''
}

function childCountOf(model: OutlineMapModel, id: string | null): number {
  if (id === null) return 0
  const search = (nodes: MapNode[]): number | null => {
    for (const node of nodes) {
      if (node.id === id) return countMapNodes(node.children)
      const found = search(node.children)
      if (found !== null) return found
    }
    return null
  }
  return search(model.nodes) ?? 0
}

function siblingIds(model: OutlineMapModel, id: string): string[] {
  const walk = (nodes: MapNode[]): string[] | null => {
    if (nodes.some((node) => node.id === id)) return nodes.map((node) => node.id)
    for (const node of nodes) {
      const found = walk(node.children)
      if (found !== null) return found
    }
    return null
  }
  return walk(model.nodes) ?? []
}
