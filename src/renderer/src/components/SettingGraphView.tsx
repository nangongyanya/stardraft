import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Maximize, RotateCcw, RefreshCw, Search, Users, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { layoutGraph } from '@core/graph-layout'
import { avatarUrl } from '@core/avatar'
import {
  buildSettingGraph,
  listRelationNames,
  matchGraphNodes,
  type GraphFocusHops,
} from '@core/setting-graph'
import type { CharacterRelationship, SettingEntitySummary } from '../../../shared/types'
import { SETTING_TYPE_META } from '../lib/settingLabels'

interface SettingGraphViewProps {
  characters: SettingEntitySummary[]
  relationships: CharacterRelationship[]
  onOpenEntity: (entityId: string) => void
  onCreateEntity: () => void
  onGoRelationships: () => void
}

interface Point {
  x: number
  y: number
}

const NODE_RADIUS = 26
const LABEL_MAX_CHARS = 8
const TAG_LIMIT = 8

function truncateName(name: string): string {
  const chars = Array.from(name)
  if (chars.length <= LABEL_MAX_CHARS) return name
  return `${chars.slice(0, LABEL_MAX_CHARS).join('')}…`
}

export function SettingGraphView({
  characters,
  relationships,
  onOpenEntity,
  onCreateEntity,
  onGoRelationships,
}: SettingGraphViewProps): ReactElement {
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [relationFilter, setRelationFilter] = useState<string[]>([])
  const [isolatedOnly, setIsolatedOnly] = useState(false)
  const [focusHops, setFocusHops] = useState<'all' | GraphFocusHops>('all')
  const [layoutNonce, setLayoutNonce] = useState(0)
  const [offsetDelta, setOffsetDelta] = useState<{ key: string; map: Record<string, Point> }>({
    key: '',
    map: {},
  })
  const [transform, setTransform] = useState({ scale: 1, x: 0, y: 0 })
  const [search, setSearch] = useState('')
  const [hoveredEdge, setHoveredEdge] = useState<string | null>(null)
  const [detailChapters, setDetailChapters] = useState<Record<string, number>>({})
  const [summaryOpen, setSummaryOpen] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const dragRef = useRef<{ id: string; startX: number; startY: number; moved: boolean } | null>(null)
  const panRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(
    null,
  )

  const relationNames = useMemo(
    () =>
      listRelationNames(
        relationships.map((relation) => ({
          id: relation.id,
          aId: relation.characterAId,
          bId: relation.characterBId,
          name: relation.name,
          description: relation.description,
        })),
      ),
    [relationships],
  )

  const relationCounts = useMemo(() => {
    const counts = new Map<string, number>()
    relationships.forEach((relation) => {
      const name = relation.name.trim()
      if (name === '') return
      counts.set(name, (counts.get(name) ?? 0) + 1)
    })
    return counts
  }, [relationships])

  const graph = useMemo(
    () =>
      buildSettingGraph(
        characters.map((entity) => ({
          id: entity.id,
          name: entity.name,
          aliases: entity.aliases,
          summary: entity.summary,
          tags: entity.tags,
          avatarFile: entity.avatarFile,
        })),
        relationships.map((relation) => ({
          id: relation.id,
          aId: relation.characterAId,
          bId: relation.characterBId,
          name: relation.name,
          description: relation.description,
        })),
        {
          relationNames: relationFilter,
          isolatedOnly,
          focusIds: selectedId !== null && focusHops !== 'all' ? [selectedId] : [],
          focusHops: focusHops === 'all' ? 1 : focusHops,
        },
      ),
    [characters, relationships, relationFilter, isolatedOnly, selectedId, focusHops],
  )

  const layoutKey = `${layoutNonce}|${graph.nodes.map((node) => node.id).join(',')}|${size.width}x${size.height}`

  const baseLayout = useMemo(() => {
    if (size.width === 0 || size.height === 0) return new Map<string, Point>()
    const points = layoutGraph(
      graph.nodes.map((node) => ({ id: node.id, degree: node.degree })),
      graph.edges.map((edge) => ({ aId: edge.aId, bId: edge.bId })),
      { width: size.width, height: size.height, seed: 20251224 },
    )
    return new Map(points.map((point) => [point.id, { x: point.x, y: point.y }]))
  }, [graph.nodes, graph.edges, size.width, size.height])

  const positions = useMemo(() => {
    const merged = new Map(baseLayout)
    if (offsetDelta.key === layoutKey) {
      Object.entries(offsetDelta.map).forEach(([id, point]) => merged.set(id, point))
    }
    return merged
  }, [baseLayout, offsetDelta, layoutKey])

  useEffect(() => {
    const element = canvasRef.current
    if (element === null) return
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect === undefined) return
      setSize({ width: Math.round(rect.width), height: Math.round(rect.height) })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (selectedId === null) {
      setSummaryOpen(false)
      return
    }
    if (detailChapters[selectedId] !== undefined) return
    let cancelled = false
    void window.stardraft.settingLibrary.getEntity(selectedId).then((result) => {
      if (cancelled) return
      if (!result.ok) {
        setLoadError(result.error.message)
        return
      }
      setLoadError(null)
      setDetailChapters((current) => ({ ...current, [selectedId]: result.data.chapterIds.length }))
    })
    return () => {
      cancelled = true
    }
  }, [selectedId, detailChapters])

  const selectedNode = graph.nodes.find((node) => node.id === selectedId) ?? null
  const selectedEntity = characters.find((entity) => entity.id === selectedId) ?? null
  const selectedRelationships = useMemo(() => {
    if (selectedId === null) return []
    return relationships
      .filter(
        (relation) =>
          relation.characterAId === selectedId || relation.characterBId === selectedId,
      )
      .map((relation) => {
        const otherId =
          relation.characterAId === selectedId ? relation.characterBId : relation.characterAId
        const otherName =
          relation.characterAId === selectedId ? relation.characterBName : relation.characterAName
        return { id: relation.id, otherId, otherName, name: relation.name, description: relation.description }
      })
  }, [relationships, selectedId])

  const searchResults = useMemo(
    () => (search.trim() === '' ? [] : matchGraphNodes(graph.nodes, search)),
    [graph.nodes, search],
  )

  const neighborIds = useMemo(() => {
    if (selectedId === null) return new Set<string>()
    const set = new Set<string>([selectedId])
    graph.edges.forEach((edge) => {
      if (edge.aId === selectedId) set.add(edge.bId)
      if (edge.bId === selectedId) set.add(edge.aId)
    })
    return set
  }, [graph.edges, selectedId])

  const highlightEdge = (aId: string, bId: string): boolean =>
    selectedId !== null && (aId === selectedId || bId === selectedId)

  const edgePath = (from: Point, to: Point): string => {
    const midX = (from.x + to.x) / 2
    const midY = (from.y + to.y) / 2
    const centerX = size.width / 2
    const centerY = size.height / 2
    const dx = midX - centerX
    const dy = midY - centerY
    const length = Math.hypot(dx, dy) || 1
    const bend = 18
    const cx = midX + (dx / length) * bend
    const cy = midY + (dy / length) * bend
    return `M ${from.x} ${from.y} Q ${cx} ${cy} ${to.x} ${to.y}`
  }

  const edgeMidpoint = (from: Point, to: Point): Point => {
    const midX = (from.x + to.x) / 2
    const midY = (from.y + to.y) / 2
    const centerX = size.width / 2
    const centerY = size.height / 2
    const dx = midX - centerX
    const dy = midY - centerY
    const length = Math.hypot(dx, dy) || 1
    const bend = 9
    return { x: midX + (dx / length) * bend, y: midY + (dy / length) * bend }
  }

  const locate = useCallback(
    (nodeId: string) => {
      const point = positions.get(nodeId)
      setSelectedId(nodeId)
      setSearch('')
      if (point === undefined || size.width === 0) return
      setTransform((current) => {
        const scale = Math.max(current.scale, 1)
        return {
          scale,
          x: size.width / 2 - point.x * scale,
          y: size.height / 2 - point.y * scale,
        }
      })
    },
    [positions, size.height, size.width],
  )

  const fitToWindow = useCallback(() => {
    if (positions.size === 0 || size.width === 0 || size.height === 0) return
    const points = [...positions.values()]
    const minX = Math.min(...points.map((point) => point.x)) - NODE_RADIUS - 32
    const maxX = Math.max(...points.map((point) => point.x)) + NODE_RADIUS + 32
    const minY = Math.min(...points.map((point) => point.y)) - NODE_RADIUS - 32
    const maxY = Math.max(...points.map((point) => point.y)) + NODE_RADIUS + 32
    const scale = Math.min(size.width / (maxX - minX), size.height / (maxY - minY), 3, 1)
    const centerX = (minX + maxX) / 2
    const centerY = (minY + maxY) / 2
    setTransform({
      scale,
      x: size.width / 2 - centerX * scale,
      y: size.height / 2 - centerY * scale,
    })
  }, [positions, size.height, size.width])

  const relayout = (): void => {
    setOffsetDelta({ key: '', map: {} })
    setLayoutNonce((current) => current + 1)
    setTransform({ scale: 1, x: 0, y: 0 })
  }

  const resetAll = (): void => {
    setRelationFilter([])
    setIsolatedOnly(false)
    setFocusHops('all')
    setSearch('')
    relayout()
  }

  const onNodePointerDown = (event: React.PointerEvent<SVGGElement>, nodeId: string): void => {
    event.stopPropagation()
    const point = positions.get(nodeId)
    if (point === undefined) return
    dragRef.current = { id: nodeId, startX: event.clientX, startY: event.clientY, moved: false }
    const base = { ...point }
    const handleMove = (moveEvent: PointerEvent): void => {
      const drag = dragRef.current
      if (drag === null) return
      const dx = (moveEvent.clientX - drag.startX) / transform.scale
      const dy = (moveEvent.clientY - drag.startY) / transform.scale
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) drag.moved = true
      setOffsetDelta((current) => {
        const map = current.key === layoutKey ? { ...current.map } : {}
        map[nodeId] = { x: base.x + dx, y: base.y + dy }
        return { key: layoutKey, map }
      })
    }
    const handleUp = (): void => {
      const drag = dragRef.current
      dragRef.current = null
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
      if (drag !== null && !drag.moved) setSelectedId(nodeId)
    }
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
  }

  const onCanvasPointerDown = (event: React.PointerEvent<SVGSVGElement>): void => {
    if (event.button !== 0) return
    panRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: transform.x,
      originY: transform.y,
    }
    setSelectedId(null)
    const handleMove = (moveEvent: PointerEvent): void => {
      const pan = panRef.current
      if (pan === null) return
      setTransform((current) => ({
        ...current,
        x: pan.originX + (moveEvent.clientX - pan.startX),
        y: pan.originY + (moveEvent.clientY - pan.startY),
      }))
    }
    const handleUp = (): void => {
      panRef.current = null
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }
    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
  }

  const onWheel = (event: React.WheelEvent<SVGSVGElement>): void => {
    event.preventDefault()
    const rect = event.currentTarget.getBoundingClientRect()
    const pointerX = event.clientX - rect.left
    const pointerY = event.clientY - rect.top
    setTransform((current) => {
      const nextScale = Math.min(3, Math.max(0.3, current.scale * (event.deltaY < 0 ? 1.1 : 0.9)))
      const ratio = nextScale / current.scale
      return {
        scale: nextScale,
        x: pointerX - (pointerX - current.x) * ratio,
        y: pointerY - (pointerY - current.y) * ratio,
      }
    })
  }

  const filterLabel =
    relationFilter.length === 0 ? '关系：全部' : `关系：已选 ${relationFilter.length} 项`
  const isEmptyGraph = characters.length === 0
  const noRelationship = characters.length > 0 && relationships.length === 0
  const visibleNodes = graph.nodes.length
  const canvasEmpty = !isEmptyGraph && visibleNodes === 0
  const labelsVisible = selectedId !== null || focusHops !== 'all'

  return (
    <div className="setting-graph-layout">
      <section className="setting-graph-canvas" aria-label="关系图谱">
        <div className="setting-graph-toolbar">
          <div className="setting-graph-search">
            <Search size={15} aria-hidden="true" />
            <input
              aria-label="搜索人物、生物或别名"
              placeholder="搜索人物、生物或别名"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {searchResults.length > 0 ? (
              <ul className="setting-graph-search-list" role="listbox" aria-label="搜索结果">
                {searchResults.map((node) => (
                  <li key={node.id}>
                    <button type="button" role="option" aria-selected={false} onClick={() => locate(node.id)}>
                      <span>{node.name}</span>
                      <small>{node.degree} 条关系</small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {search.trim() !== '' && searchResults.length === 0 ? (
              <div className="setting-graph-search-empty">
                <span>没有找到「{search.trim()}」</span>
                <button type="button" className="btn btn-link btn-small" onClick={onCreateEntity}>
                  去设定实体里新建
                </button>
              </div>
            ) : null}
          </div>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                disabled={relationNames.length === 0}
                title={relationNames.length === 0 ? '还没有录入角色关系' : undefined}
              >
                {filterLabel}
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="menu-content" align="start" sideOffset={6}>
                <DropdownMenu.Label className="menu-label">按关系名筛选</DropdownMenu.Label>
                {relationNames.length === 0 ? (
                  <DropdownMenu.Item className="menu-item" disabled>
                    还没有录入角色关系
                  </DropdownMenu.Item>
                ) : (
                  relationNames.map((name) => (
                    <DropdownMenu.CheckboxItem
                      key={name}
                      className="menu-item menu-checkbox-item"
                      checked={relationFilter.includes(name)}
                      onCheckedChange={(checked) =>
                        setRelationFilter((current) =>
                          checked ? [...current, name] : current.filter((item) => item !== name),
                        )
                      }
                    >
                      {name}
                      <small>{relationCounts.get(name) ?? 0} 条</small>
                    </DropdownMenu.CheckboxItem>
                  ))
                )}
                <DropdownMenu.Separator className="menu-separator" />
                <DropdownMenu.Item
                  className="menu-item"
                  disabled={relationFilter.length === 0}
                  onSelect={() => setRelationFilter([])}
                >
                  清空筛选
                </DropdownMenu.Item>
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
          <div className="graph-segmented" role="group" aria-label="孤立人物开关">
            <button
              type="button"
              className={isolatedOnly ? '' : 'is-active'}
              aria-pressed={!isolatedOnly}
              onClick={() => setIsolatedOnly(false)}
            >
              显示全部
            </button>
            <button
              type="button"
              className={isolatedOnly ? 'is-active' : ''}
              aria-pressed={isolatedOnly}
              onClick={() => setIsolatedOnly(true)}
            >
              只看孤立
            </button>
          </div>
          {selectedId !== null && !isolatedOnly ? (
            <div className="graph-segmented" role="group" aria-label="聚焦">
              {(['1', '2', 'all'] as const).map((value) => {
                const active = (value === 'all' ? 'all' : Number(value)) === focusHops
                return (
                  <button
                    key={value}
                    type="button"
                    className={active ? 'is-active' : ''}
                    aria-pressed={active}
                    onClick={() => setFocusHops(value === 'all' ? 'all' : (Number(value) as GraphFocusHops))}
                  >
                    {value === 'all' ? '全部' : `${value} 跳`}
                  </button>
                )
              })}
            </div>
          ) : null}
          <div className="setting-graph-toolbar-right">
            <button
              type="button"
              className="icon-button"
              aria-label="重新布局"
              title="重新布局"
              onClick={relayout}
            >
              <RefreshCw size={15} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="适应窗口"
              title="适应窗口"
              onClick={fitToWindow}
            >
              <Maximize size={15} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="重置筛选"
              title="重置筛选"
              onClick={resetAll}
            >
              <RotateCcw size={15} strokeWidth={1.5} />
            </button>
          </div>
        </div>
        {noRelationship ? (
          <div className="setting-graph-banner" role="status">
            <span>还没有录入角色关系，图上暂时没有连线。</span>
            <button type="button" className="btn btn-link btn-small" onClick={onGoRelationships}>
              去角色关系
            </button>
          </div>
        ) : null}
        {graph.stats.capped ? (
          <div className="setting-graph-banner" role="status">
            <span>人物/生物/关系较多，已按关系数显示前 100 个节点。</span>
          </div>
        ) : null}
        {loadError !== null ? (
          <div className="inline-error" role="alert">
            <span>{loadError}</span>
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => {
                setLoadError(null)
                setDetailChapters({})
              }}
            >
              重试
            </button>
          </div>
        ) : null}
        <div className="setting-graph-stage" ref={canvasRef}>
        {isEmptyGraph ? (
          <div className="setting-graph-empty">
            <Users size={32} strokeWidth={1.5} aria-hidden="true" />
            <h3>还没有人物或生物</h3>
            <p>先在设定里建立第一个人物或生物，关系图才有节点。</p>
            <button type="button" className="btn btn-primary" onClick={onCreateEntity}>
              去建立人物
            </button>
          </div>
        ) : canvasEmpty ? (
          <div className="setting-graph-empty">
            <h3>没有符合筛选的人物、生物或关系</h3>
            <button type="button" className="btn btn-secondary" onClick={resetAll}>
              重置筛选
            </button>
          </div>
        ) : (
          <svg
            className="setting-graph-svg"
            role="img"
            aria-label="关系图谱"
            onPointerDown={onCanvasPointerDown}
            onWheel={onWheel}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setSelectedId(null)
            }}
          >
            <g transform={`translate(${transform.x} ${transform.y}) scale(${transform.scale})`}>
              {graph.edges.map((edge) => {
                const from = positions.get(edge.aId)
                const to = positions.get(edge.bId)
                if (from === undefined || to === undefined) return null
                const mid = edgeMidpoint(from, to)
                const emphasized = highlightEdge(edge.aId, edge.bId)
                return (
                  <g key={edge.id}>
                    <path
                      className={`setting-graph-edge${emphasized ? ' is-emphasized' : ''}`}
                      d={edgePath(from, to)}
                      onPointerEnter={() => setHoveredEdge(edge.id)}
                      onPointerLeave={() => setHoveredEdge((current) => (current === edge.id ? null : current))}
                    />
                    {labelsVisible ? (
                      <EdgeLabels labels={edge.labels} point={mid} />
                    ) : null}
                  </g>
                )
              })}
              {graph.nodes.map((node) => {
                const point = positions.get(node.id)
                if (point === undefined) return null
                const dimmed = selectedId !== null && focusHops === 'all' && !neighborIds.has(node.id)
                return (
                  <g
                    key={node.id}
                    className={`setting-graph-node${node.id === selectedId ? ' is-selected' : ''}${dimmed ? ' is-dimmed' : ''}${node.isolated ? ' is-isolated' : ''}`}
                    transform={`translate(${point.x} ${point.y})`}
                    role="button"
                    tabIndex={0}
                    aria-label={`人物：${node.name}，关系 ${node.degree} 条`}
                    onPointerDown={(event) => onNodePointerDown(event, node.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        setSelectedId(node.id)
                      }
                    }}
                  >
                    <circle className="setting-graph-node-halo" r={NODE_RADIUS + 4} />
                    <circle className="setting-graph-node-circle" r={NODE_RADIUS} />
                    {node.avatarFile === null ? null : (
                      <>
                        <defs>
                          <clipPath id={`setting-graph-avatar-${node.id}`}>
                            <circle r={NODE_RADIUS - 2} />
                          </clipPath>
                        </defs>
                        <image
                          className="setting-graph-node-avatar"
                          href={avatarUrl(node.avatarFile)}
                          x={-(NODE_RADIUS - 2)}
                          y={-(NODE_RADIUS - 2)}
                          width={(NODE_RADIUS - 2) * 2}
                          height={(NODE_RADIUS - 2) * 2}
                          clipPath={`url(#setting-graph-avatar-${node.id})`}
                          preserveAspectRatio="xMidYMid slice"
                        />
                      </>
                    )}
                    <text className="setting-graph-node-name" y={NODE_RADIUS + 18} textAnchor="middle">
                      {truncateName(node.name)}
                      {node.isolated ? ' · 无关系' : ''}
                    </text>
                  </g>
                )
              })}
            </g>
          </svg>
        )}
        {hoveredEdge !== null
          ? (() => {
              const edge = graph.edges.find((item) => item.id === hoveredEdge)
              const from = edge === undefined ? undefined : positions.get(edge.aId)
              const to = edge === undefined ? undefined : positions.get(edge.bId)
              if (edge === undefined || from === undefined || to === undefined) return null
              const mid = edgeMidpoint(from, to)
              return (
                <div
                  className="setting-graph-edge-tip"
                  style={{
                    left: `${mid.x * transform.scale + transform.x}px`,
                    top: `${mid.y * transform.scale + transform.y}px`,
                  }}
                >
                  {edge.labels.map((label, index) => (
                    <div key={label}>
                      <strong>{label}</strong>
                      <span>{edge.descriptions[index]?.slice(0, 40) ?? ''}</span>
                    </div>
                  ))}
                </div>
              )
            })()
          : null}
        </div>
        <div className="setting-graph-stats">
          <span>
            共 {graph.stats.totalNodes} 个人物与生物 · {graph.stats.totalEdges} 条关系
          </span>
          <span>
            当前显示 {graph.stats.visibleNodes} 个
            {graph.stats.hiddenNodes > 0 ? `（已隐藏 ${graph.stats.hiddenNodes} 个）` : ''}
          </span>
          <span>缩放 {Math.round(transform.scale * 100)}%</span>
        </div>
      </section>
      <aside className="setting-graph-detail" aria-label="人物详情">
        {selectedNode === null || selectedEntity === null ? (
          <p className="setting-graph-detail-empty">选中一个人物查看详情</p>
        ) : (
          <>
            <div className="setting-graph-detail-head">
              <h3>{selectedNode.name}</h3>
              <button
                type="button"
                className="icon-button-sm"
                aria-label="关闭人物详情"
                onClick={() => setSelectedId(null)}
              >
                <X size={15} strokeWidth={1.5} />
              </button>
            </div>
            <span className="setting-graph-detail-type">{SETTING_TYPE_META[selectedEntity.type].label}</span>
            <p className={`setting-graph-detail-summary${!summaryOpen ? ' is-clamped' : ''}`}>
              {selectedNode.summary.length === 0 ? '还没有摘要' : selectedNode.summary}
            </p>
            {selectedNode.summary.length > 80 ? (
              <button
                type="button"
                className="btn btn-link btn-small"
                onClick={() => setSummaryOpen((open) => !open)}
              >
                {summaryOpen ? '收起' : '展开'}
              </button>
            ) : null}
            {selectedNode.tags.length > 0 ? (
              <div className="setting-graph-detail-tags">
                {selectedNode.tags.slice(0, TAG_LIMIT).map((tag) => (
                  <span key={tag} className="setting-graph-tag">
                    {tag}
                  </span>
                ))}
                {selectedNode.tags.length > TAG_LIMIT ? (
                  <span className="setting-graph-tag">+{selectedNode.tags.length - TAG_LIMIT}</span>
                ) : null}
              </div>
            ) : null}
            {selectedNode.aliases.length > 0 ? (
              <p className="setting-graph-detail-meta">别名：{selectedNode.aliases.join('、')}</p>
            ) : null}
            <p className="setting-graph-detail-meta">
              关联 {detailChapters[selectedNode.id] ?? 0} 章
            </p>
            <h4 className="setting-graph-detail-section">关系 · {selectedRelationships.length} 条</h4>
            {selectedRelationships.length === 0 ? (
              <p className="setting-graph-detail-empty">这个人物还没有关系。</p>
            ) : (
              <ul className="setting-graph-detail-relations" role="list">
                {selectedRelationships.map((relation) => (
                  <li key={relation.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(relation.otherId)}
                      aria-label={`选中 ${relation.otherName}`}
                    >
                      <span className="setting-graph-detail-relation-top">
                        <span>{relation.otherName}</span>
                        <small>{relation.name}</small>
                      </span>
                      {relation.description.length > 0 ? (
                        <span className="setting-graph-detail-relation-desc">
                          {relation.description}
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onOpenEntity(selectedNode.id)}
            >
              在设定中编辑
            </button>
          </>
        )}
      </aside>
    </div>
  )
}

function EdgeLabels({ labels, point }: { labels: string[]; point: Point }): ReactElement {
  const shown = labels.slice(0, 3)
  const rest = labels.length - shown.length
  return (
    <g className="setting-graph-edge-labels" transform={`translate(${point.x} ${point.y})`}>
      {shown.map((label, index) => (
        <text key={label} y={index * 16} textAnchor="middle" dy={-4}>
          {label}
        </text>
      ))}
      {rest > 0 ? (
        <text y={shown.length * 16} textAnchor="middle" dy={-4}>
          +{rest}
        </text>
      ) : null}
    </g>
  )
}
