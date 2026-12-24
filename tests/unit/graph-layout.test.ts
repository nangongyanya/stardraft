import { describe, expect, it } from 'vitest'
import { LAYOUT_ITERATIONS, layoutBounds, layoutGraph, layoutSeed } from '@core/graph-layout'

const build = (count: number, edgeCount: number) => {
  const nodes = Array.from({ length: count }, (_, index) => ({
    id: `n${index}`,
    degree: index < 10 ? 3 : 1,
  }))
  const edges = Array.from({ length: edgeCount }, (_, index) => ({
    aId: `n${index % count}`,
    bId: `n${(index * 7 + 3) % count}`,
  })).filter((edge) => edge.aId !== edge.bId)
  return { nodes, edges }
}

describe('layoutGraph', () => {
  it('同输入两次布局得到完全相同的坐标', () => {
    const { nodes, edges } = build(40, 60)
    const first = layoutGraph(nodes, edges, { width: 900, height: 600 })
    const second = layoutGraph(nodes, edges, { width: 900, height: 600 })
    expect(first).toEqual(second)
    expect(layoutSeed(nodes)).toBe(layoutSeed([...nodes].reverse()))
  })

  it('坐标落在画布内并留出边距', () => {
    const { nodes, edges } = build(30, 40)
    const points = layoutGraph(nodes, edges, { width: 800, height: 500 })
    points.forEach((point) => {
      expect(point.x).toBeGreaterThanOrEqual(24)
      expect(point.x).toBeLessThanOrEqual(800 - 24)
      expect(point.y).toBeGreaterThanOrEqual(24)
      expect(point.y).toBeLessThanOrEqual(500 - 24)
    })
  })

  it('大多数节点对之间保持可见间距', () => {
    const { nodes, edges } = build(30, 40)
    const points = layoutGraph(nodes, edges, { width: 900, height: 600 })
    let close = 0
    let total = 0
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        total += 1
        if (Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) < 8) close += 1
      }
    }
    expect(close / total).toBeLessThan(0.1)
  })

  it('100 节点 / 300 边的布局在预算内（3× 宽松上限）', () => {
    const { nodes, edges } = build(100, 300)
    const started = performance.now()
    layoutGraph(nodes, edges, { width: 1200, height: 800 })
    const elapsed = performance.now() - started
    expect(LAYOUT_ITERATIONS).toBe(300)
    expect(elapsed).toBeLessThan(150)
  })

  it('空输入返回空数组，单节点落在中心附近', () => {
    expect(layoutGraph([], [], { width: 600, height: 400 })).toEqual([])
    const [point] = layoutGraph([{ id: 'solo', degree: 0 }], [], { width: 600, height: 400 })
    expect(Math.abs(point.x - 300)).toBeLessThan(120)
    expect(Math.abs(point.y - 200)).toBeLessThan(120)
  })

  it('边界汇总覆盖所有点', () => {
    const bounds = layoutBounds([
      { id: 'a', x: 10, y: 20 },
      { id: 'b', x: 30, y: 5 },
    ])
    expect(bounds).toEqual({ minX: 10, minY: 5, maxX: 30, maxY: 20 })
    expect(layoutBounds([])).toEqual({ minX: 0, minY: 0, maxX: 0, maxY: 0 })
  })
})
