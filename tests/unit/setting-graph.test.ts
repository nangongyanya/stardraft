import { describe, expect, it } from 'vitest'
import {
  buildSettingGraph,
  listRelationNames,
  matchGraphNodes,
  normalizeSearchTerm,
  type GraphEntityInput,
  type GraphRelationInput,
} from '@core/setting-graph'

const entity = (id: string, name: string, aliases: string[] = []): GraphEntityInput => ({
  id,
  name,
  aliases,
  summary: `${name}的摘要`,
  tags: [],
})

const relation = (id: string, aId: string, bId: string, name: string): GraphRelationInput => ({
  id,
  aId,
  bId,
  name,
  description: `${name}的说明`,
})

const people = [
  entity('c1', '林晚'),
  entity('c2', '沈砚'),
  entity('c3', '苏怀沙'),
  entity('c4', '孤舟客'),
  entity('c5', '小李', ['阿三']),
  entity('c6', '张三丰'),
]

const relations = [
  relation('r1', 'c1', 'c2', '师徒'),
  relation('r2', 'c1', 'c2', '仇敌'),
  relation('r3', 'c2', 'c3', '同门'),
]

describe('buildSettingGraph', () => {
  it('同一对人物的多条关系聚合为一条边，标签排序', () => {
    const graph = buildSettingGraph(people, relations)
    const edge = graph.edges.find((item) => item.aId === 'c1' && item.bId === 'c2')
    expect(edge?.labels).toHaveLength(2)
    expect([...edge!.labels].sort()).toEqual([...edge!.labels].sort())
    expect(edge!.labels.join('|')).toBe(edge!.labels.slice().sort((a, b) => a.localeCompare(b, 'zh-Hans-CN')).join('|'))
    expect(edge!.descriptions).toHaveLength(2)
    expect(graph.stats.totalEdges).toBe(2)
  })

  it('关系名筛选只保留命中的标签，全部不命中时边消失并让人物变孤立', () => {
    const only = buildSettingGraph(people, relations, { relationNames: ['师徒'] })
    const edge = only.edges.find((item) => item.aId === 'c1' && item.bId === 'c2')
    expect(edge?.labels).toEqual(['师徒'])
    expect(only.edges).toHaveLength(1)
    expect(only.nodes.find((node) => node.id === 'c3')?.isolated).toBe(true)
    expect(only.stats.totalEdges).toBe(2)
  })

  it('度数按筛选后的边计算', () => {
    const graph = buildSettingGraph(people, relations, { relationNames: ['同门'] })
    expect(graph.nodes.find((node) => node.id === 'c1')?.degree).toBe(0)
    expect(graph.nodes.find((node) => node.id === 'c2')?.degree).toBe(1)
  })

  it('只看孤立人物时只留无关系的人', () => {
    const graph = buildSettingGraph(people, relations, { isolatedOnly: true })
    expect(graph.nodes.map((node) => node.id).sort()).toEqual(['c4', 'c5', 'c6'])
    expect(graph.edges).toHaveLength(0)
    expect(graph.stats.hiddenNodes).toBe(3)
  })

  it('聚焦 1 跳只留中心与直接邻居，2 跳多一层，边两端都可见才留', () => {
    const one = buildSettingGraph(people, relations, { focusIds: ['c1'], focusHops: 1 })
    expect(one.nodes.map((node) => node.id).sort()).toEqual(['c1', 'c2'])
    expect(one.edges).toHaveLength(1)
    const two = buildSettingGraph(people, relations, { focusIds: ['c1'], focusHops: 2 })
    expect(two.nodes.map((node) => node.id).sort()).toEqual(['c1', 'c2', 'c3'])
    expect(two.edges).toHaveLength(2)
  })

  it('超过节点上限时按度数裁剪并置 capped', () => {
    const many = Array.from({ length: 130 }, (_, index) => entity(`x${index}`, `人物${index}`))
    const graph = buildSettingGraph(many, [], { maxNodes: 100 })
    expect(graph.nodes).toHaveLength(100)
    expect(graph.stats.capped).toBe(true)
    expect(graph.stats.hiddenNodes).toBe(30)
    expect(graph.nodes[0].name <= graph.nodes[1].name || graph.nodes[0].name.localeCompare(graph.nodes[1].name, 'zh-Hans-CN') <= 0).toBe(true)
  })

  it('丢弃自环与指向未知人物的关系', () => {
    const graph = buildSettingGraph(people, [
      relation('bad1', 'c1', 'c1', '自己'),
      relation('bad2', 'c1', 'ghost', '悬空'),
    ])
    expect(graph.edges).toHaveLength(0)
    expect(graph.stats.totalEdges).toBe(0)
  })

  it('统计口径区分作品级总数与可见数', () => {
    const graph = buildSettingGraph(people, relations, { focusIds: ['c1'], focusHops: 1 })
    expect(graph.stats).toEqual({
      totalNodes: 6,
      totalEdges: 2,
      visibleNodes: 2,
      visibleEdges: 1,
      hiddenNodes: 4,
      capped: false,
    })
  })

  it('列出关系名并去重排序', () => {
    expect(listRelationNames([...relations, relation('r4', 'c1', 'c3', '师徒')])).toEqual(
      ['仇敌', '同门', '师徒'].sort((a, b) => a.localeCompare(b, 'zh-Hans-CN')),
    )
  })
})

describe('matchGraphNodes', () => {
  const graph = buildSettingGraph(people, [])

  it('名称完全相等 > 名称前缀 > 别名 > 包含', () => {
    const result = matchGraphNodes(graph.nodes, '张三')
    expect(result.map((node) => node.name)).toEqual(['张三丰'])
    expect(matchGraphNodes(graph.nodes, '阿三').map((node) => node.name)).toEqual(['小李'])
    expect(matchGraphNodes(graph.nodes, '林').map((node) => node.name)).toEqual(['林晚'])
  })

  it('空白关键词返回空，全半角与大小写归一', () => {
    expect(matchGraphNodes(graph.nodes, '   ')).toEqual([])
    expect(normalizeSearchTerm(' ＡＢ Ｃ ')).toBe('abc')
  })

  it('结果最多 8 条', () => {
    const many = buildSettingGraph(
      Array.from({ length: 20 }, (_, index) => entity(`y${index}`, `同名${index}`)),
      [],
    )
    expect(matchGraphNodes(many.nodes, '同名')).toHaveLength(8)
  })
})
