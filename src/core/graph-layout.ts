/**
 * 图谱布局（v1.5）：手写的确定性力导向，不引入 d3-force 等依赖。
 * 同输入（相同 id 集合与边集、相同画布尺寸）必须得到逐位相同的坐标。
 * 口径见 docs/v1.5/tech.md §四。
 */

export interface LayoutNodeInput {
  id: string
  degree: number
}

export interface LayoutEdgeInput {
  aId: string
  bId: string
}

export interface LayoutOptions {
  width: number
  height: number
  /** 显式种子；不传时由节点 id 集合哈希生成。 */
  seed?: number
}

export interface LayoutPoint {
  id: string
  x: number
  y: number
}

export const LAYOUT_ITERATIONS = 300

const MARGIN = 24
const MAX_STEP = 8
const GRAVITY = 0.008
const SPRING = 0.02
const GOLDEN_ANGLE = 2.399963229728653

function fnv1a(input: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function layoutSeed(nodes: LayoutNodeInput[]): number {
  return fnv1a([...nodes.map((node) => node.id)].sort().join('|'))
}

export function layoutGraph(
  nodes: LayoutNodeInput[],
  edges: LayoutEdgeInput[],
  options: LayoutOptions,
): LayoutPoint[] {
  const count = nodes.length
  if (count === 0) return []
  const width = Math.max(options.width, 240)
  const height = Math.max(options.height, 200)
  const random = mulberry32(options.seed ?? layoutSeed(nodes))

  const indexById = new Map<string, number>()
  nodes.forEach((node, index) => indexById.set(node.id, index))

  const order = nodes
    .map((node, index) => ({ node, index }))
    .sort(
      (left, right) =>
        right.node.degree - left.node.degree || (left.node.id < right.node.id ? -1 : 1),
    )
    .map((entry) => entry.index)

  const xs = new Float64Array(count)
  const ys = new Float64Array(count)
  const centerX = width / 2
  const centerY = height / 2
  const baseRadius = Math.min(width, height) * 0.36
  order.forEach((nodeIndex, rank) => {
    const radius = baseRadius * Math.sqrt((rank + 1) / count) * (1 + (random() - 0.5) * 0.15)
    const angle = rank * GOLDEN_ANGLE + random() * 0.4
    xs[nodeIndex] = centerX + Math.cos(angle) * radius
    ys[nodeIndex] = centerY + Math.sin(angle) * radius
  })

  const springs: { a: number; b: number }[] = []
  edges.forEach((edge) => {
    const a = indexById.get(edge.aId)
    const b = indexById.get(edge.bId)
    if (a === undefined || b === undefined || a === b) return
    springs.push({ a, b })
  })

  const kRep = Math.sqrt((width * height) / count) * 0.9
  const restLength = kRep * 0.8

  const dxs = new Float64Array(count)
  const dys = new Float64Array(count)

  for (let step = 0; step < LAYOUT_ITERATIONS; step += 1) {
    dxs.fill(0)
    dys.fill(0)

    for (let i = 0; i < count; i += 1) {
      for (let j = i + 1; j < count; j += 1) {
        let dx = xs[i] - xs[j]
        let dy = ys[i] - ys[j]
        let distanceSq = dx * dx + dy * dy
        if (distanceSq < 0.01) {
          dx = (random() - 0.5) * 0.1
          dy = (random() - 0.5) * 0.1
          distanceSq = dx * dx + dy * dy
        }
        const distance = Math.sqrt(distanceSq)
        const force = (kRep * kRep) / distance / distance
        const fx = dx * force
        const fy = dy * force
        dxs[i] += fx
        dys[i] += fy
        dxs[j] -= fx
        dys[j] -= fy
      }
    }

    springs.forEach(({ a, b }) => {
      const dx = xs[b] - xs[a]
      const dy = ys[b] - ys[a]
      const distance = Math.sqrt(dx * dx + dy * dy) || 0.01
      const force = (SPRING * (distance - restLength)) / distance
      dxs[a] += dx * force
      dys[a] += dy * force
      dxs[b] -= dx * force
      dys[b] -= dy * force
    })

    for (let i = 0; i < count; i += 1) {
      dxs[i] += (centerX - xs[i]) * GRAVITY
      dys[i] += (centerY - ys[i]) * GRAVITY
      const magnitude = Math.hypot(dxs[i], dys[i])
      const scale = magnitude > MAX_STEP ? MAX_STEP / magnitude : 1
      const nextX = Math.min(width - MARGIN, Math.max(MARGIN, xs[i] + dxs[i] * scale))
      const nextY = Math.min(height - MARGIN, Math.max(MARGIN, ys[i] + dys[i] * scale))
      xs[i] = nextX
      ys[i] = nextY
    }
  }

  return nodes.map((node, index) => ({
    id: node.id,
    x: Math.round(xs[index] * 100) / 100,
    y: Math.round(ys[index] * 100) / 100,
  }))
}

export interface LayoutBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function layoutBounds(points: LayoutPoint[]): LayoutBounds {
  if (points.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 }
  return points.reduce<LayoutBounds>(
    (bounds, point) => ({
      minX: Math.min(bounds.minX, point.x),
      minY: Math.min(bounds.minY, point.y),
      maxX: Math.max(bounds.maxX, point.x),
      maxY: Math.max(bounds.maxY, point.y),
    }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity },
  )
}
