import { describe, expect, it } from 'vitest'
import {
  MAP_MAX_LINES,
  addMapChild,
  addMapSibling,
  cloneOutlineMap,
  countMapNodes,
  findMapNode,
  formatOutlineMap,
  indentMapNode,
  mapNodeIdAtPath,
  mapNodePath,
  moveMapNodeBefore,
  moveMapNodeToEnd,
  outdentMapNode,
  parseOutlineMap,
  removeMapNode,
  setMapNodeText,
} from '@core/outline-map'

const text = (...lines: string[]): string => lines.join('\n')

describe('parseOutlineMap — 结构识别', () => {
  it('把缩进的列表行解析成子树，并保留原列表符', () => {
    const model = parseOutlineMap(text('一、总纲', '  1. 细节', '  2. 再细节'))
    expect(model.nodes).toHaveLength(1)
    const root = model.nodes[0]
    expect(root.marker).toBe('一、')
    expect(root.text).toBe('总纲')
    expect(root.children.map((node) => [node.text, node.marker.trim()])).toEqual([
      ['细节', '1.'],
      ['再细节', '2.'],
    ])
  })

  it('不同缩进宽度（2 空格 / 4 空格 / Tab）按相对宽度归一，不按字面量', () => {
    const model = parseOutlineMap(text('- 甲', '    - 乙', '        - 丙'))
    expect(model.nodes[0].text).toBe('甲')
    expect(model.nodes[0].children[0].text).toBe('乙')
    expect(model.nodes[0].children[0].children[0].text).toBe('丙')

    const withTab = parseOutlineMap(text('- 甲', '\t- 乙', '- 丙'))
    expect(withTab.nodes.map((node) => node.text)).toEqual(['甲', '丙'])
    expect(withTab.nodes[0].children.map((node) => node.text)).toEqual(['乙'])
  })

  it('缩进跳级时不补空节点，直接挂到最近的上级', () => {
    const model = parseOutlineMap(text('- 甲', '      - 乙'))
    expect(model.nodes).toHaveLength(1)
    expect(model.nodes[0].children).toHaveLength(1)
    expect(countMapNodes(model.nodes)).toBe(2)
  })

  it('识别 `#` 标题并保留标题级别', () => {
    const model = parseOutlineMap(text('# 卷一', '## 第一章', '- 场景'))
    expect(model.nodes[0].headingLevel).toBe(1)
    expect(model.nodes[0].children[0].headingLevel).toBe(2)
    expect(model.nodes[0].children[0].children[0].text).toBe('场景')
  })

  it('列表符白名单：数字、括号、中文序号都识别，裸数字不算', () => {
    const model = parseOutlineMap(
      text('- 破折', '* 星号', '+ 加号', '1. 数字点', '2) 数字括号', '3、数字顿号', '（4）全角', '一、中文', '2024年的事'),
    )
    expect(model.nodes.map((node) => node.marker.trim())).toEqual([
      '-',
      '*',
      '+',
      '1.',
      '2)',
      '3、',
      '（4）',
      '一、',
    ])
    expect(model.nodes.at(-1)?.text).toBe('中文')
    expect(model.unrecognized).toBe(1)
  })

  it('代码围栏内的列表行不参与结构', () => {
    const model = parseOutlineMap(text('- 甲', '```', '- 不是节点', '```', '- 乙'))
    expect(model.nodes.map((node) => node.text)).toEqual(['甲', '乙'])
    expect(model.nodes[1].notes.map((note) => note.text)).toEqual(['```', '- 不是节点', '```'])
  })

  it('备注行跟着后面的结构行走，首尾各自归位', () => {
    const source = text('开场备注', '- 甲', '  中间备注', '- 乙', '结尾备注')
    const model = parseOutlineMap(source)
    expect(model.rootNotes.map((note) => note.text)).toEqual(['开场备注'])
    expect(model.nodes[0].notes).toHaveLength(0)
    expect(model.nodes[1].notes.map((note) => note.text)).toEqual(['  中间备注'])
    expect(model.notesAfterLast.map((note) => note.text)).toEqual(['结尾备注'])
    expect(formatOutlineMap(model)).toBe(source)
  })

  it('空行作为备注保留，未识别行只数非空行', () => {
    const model = parseOutlineMap(text('', '- 甲', '', '随便一段', ''))
    expect(model.unrecognized).toBe(1)
    expect(formatOutlineMap(model)).toBe(text('', '- 甲', '', '随便一段', ''))
  })

  it('超过上限时截断并置 truncated', () => {
    const lines = Array.from({ length: MAP_MAX_LINES + 50 }, (_, index) => `- 第${index}条`)
    const model = parseOutlineMap(lines.join('\n'))
    expect(model.truncated).toBe(true)
    expect(countMapNodes(model.nodes)).toBe(MAP_MAX_LINES)
  })
})

describe('formatOutlineMap — 往返', () => {
  it('规范化后的文本往返不变（幂等）', () => {
    const source = text('开场', '- 甲', '  备注', '  - 甲一', '  - 甲二', '- 乙', '尾巴')
    const once = formatOutlineMap(parseOutlineMap(source))
    const twice = formatOutlineMap(parseOutlineMap(once))
    expect(once).toBe(source)
    expect(twice).toBe(once)
  })

  it('保留 CRLF 换行', () => {
    const source = '- 甲\r\n- 乙'
    const model = parseOutlineMap(source)
    expect(model.lineEnding).toBe('\r\n')
    expect(formatOutlineMap(model)).toBe(source)
  })

  it('空节点有子节点保留为分组，无子节点丢弃', () => {
    const model = parseOutlineMap(text('- 甲', '-  ', '  - 子', '-'))
    expect(formatOutlineMap(model)).toBe(text('- 甲', '-', '  - 子'))
  })

  it('标题与列表混写时，列表挂在最近标题的下一层', () => {
    const source = text(
      '## 第一卷 落水',
      '### 第一章 开端',
      '- 起因',
      '- 发展',
      '  - 细节 A',
      '- 结果',
    )
    const model = parseOutlineMap(source)
    expect(model.nodes).toHaveLength(1)
    const volume = model.nodes[0]
    expect(volume.headingLevel).toBe(2)
    const chapter = volume.children[0]
    expect(chapter.text).toBe('第一章 开端')
    expect(chapter.children.map((node) => node.text)).toEqual(['起因', '发展', '结果'])
    expect(chapter.children[1].children.map((node) => node.text)).toEqual(['细节 A'])
    expect(formatOutlineMap(model)).toBe(source)
  })

  it('标题前缀与列表符原样写回', () => {
    const source = text('一、总纲', '  1. 细节', '  2. 再细节', '（3）全角')
    expect(formatOutlineMap(parseOutlineMap(source))).toBe(source)
  })
})

describe('结构编辑', () => {
  const base = text('- 甲', '- 乙', '  - 乙一')

  it('新增子节点与同级节点', () => {
    const model = parseOutlineMap(base)
    const child = addMapChild(model, null)
    expect(child).not.toBeNull()
    expect(child?.model.nodes).toHaveLength(3)
    const sibling = addMapSibling(model, 'line-0')
    expect(sibling?.model.nodes.map((node) => node.text)).toEqual(['甲', '', '乙'])
  })

  it('缩进成为前一个同级节点的子节点，首个同级不可缩进', () => {
    const model = parseOutlineMap(base)
    const indented = indentMapNode(model, 'line-1')
    expect(indented).not.toBeNull()
    expect(formatOutlineMap(indented!)).toBe(text('- 甲', '  - 乙', '    - 乙一'))
    expect(indentMapNode(model, 'line-0')).toBeNull()
  })

  it('提升成为父节点的下一个同级，根节点不可提升', () => {
    const model = parseOutlineMap(base)
    const outdented = outdentMapNode(model, 'line-2')
    expect(outdented).not.toBeNull()
    expect(formatOutlineMap(outdented!)).toBe(text('- 甲', '- 乙', '- 乙一'))
    expect(outdentMapNode(model, 'line-0')).toBeNull()
  })

  it('删除有子节点的节点时把子节点提上来，备注不丢', () => {
    const model = parseOutlineMap(text('- 甲', '  说明', '- 乙', '  - 乙一'))
    const removed = removeMapNode(model, 'line-2')
    expect(removed).not.toBeNull()
    expect(formatOutlineMap(removed!)).toBe(text('- 甲', '  说明', '- 乙一'))
    expect(removeMapNode(model, 'missing')).toBeNull()
  })

  it('拖动把节点（含子树）移到目标之前，不能拖进自己的子树', () => {
    const model = parseOutlineMap(base)
    const moved = moveMapNodeBefore(model, 'line-2', 'line-0')
    expect(moved).not.toBeNull()
    expect(formatOutlineMap(moved!)).toBe(text('- 乙一', '- 甲', '- 乙'))
    expect(moveMapNodeBefore(model, 'line-1', 'line-2')).toBeNull()
    expect(moveMapNodeBefore(model, 'line-0', 'line-0')).toBeNull()
  })

  it('拖到末尾可指定父节点', () => {
    const model = parseOutlineMap(base)
    const moved = moveMapNodeToEnd(model, 'line-0', 'line-1')
    expect(moved).not.toBeNull()
    expect(formatOutlineMap(moved!)).toBe(text('- 乙', '  - 乙一', '  - 甲'))
    expect(moveMapNodeToEnd(model, 'line-0', null)).not.toBeNull()
    expect(moveMapNodeToEnd(model, 'line-1', 'line-2')).toBeNull()
  })

  it('改文字在原模型上不产生副作用', () => {
    const model = parseOutlineMap(base)
    const snapshot = formatOutlineMap(model)
    const edited = setMapNodeText(model, 'line-1', '乙改')
    expect(edited).not.toBeNull()
    expect(findMapNode(edited!, 'line-1')?.text).toBe('乙改')
    expect(formatOutlineMap(model)).toBe(snapshot)
    expect(setMapNodeText(model, 'missing', 'x')).toBeNull()
  })

  it('克隆后改动不影响原模型', () => {
    const model = parseOutlineMap(base)
    const clone = cloneOutlineMap(model)
    clone.nodes[0].text = '改'
    clone.nodes[0].children.push({
      id: 'x',
      text: 'x',
      marker: '-',
      headingLevel: null,
      notes: [],
      children: [],
    })
    expect(model.nodes[0].text).toBe('甲')
    expect(model.nodes[0].children).toHaveLength(0)
  })
})

describe('path helpers', () => {
  it('computes the path of a nested node and reads it back', () => {
    const model = parseOutlineMap('## 第一卷\n- 甲\n- 乙\n- 丙')
    expect(mapNodePath(model, 'line-0')).toEqual([0])
    expect(mapNodePath(model, 'line-2')).toEqual([0, 1])
    expect(mapNodeIdAtPath(model, [0, 1])).toBe('line-2')
    expect(mapNodePath(model, 'missing')).toBeNull()
  })

  it('returns null for out-of-range paths', () => {
    const model = parseOutlineMap('- 甲')
    expect(mapNodeIdAtPath(model, [3])).toBeNull()
    expect(mapNodeIdAtPath(model, [0, 0])).toBeNull()
    expect(mapNodeIdAtPath(model, [])).toBeNull()
  })

  it('keeps the path stable after a child is appended', () => {
    const model = parseOutlineMap('- 甲\n- 乙')
    const created = addMapChild(model, 'line-1', '新节点')
    expect(created).not.toBeNull()
    const text = formatOutlineMap(created?.model ?? model)
    const reparsed = parseOutlineMap(text)
    const path = [...(mapNodePath(model, 'line-1') ?? []), 0]
    const createdId = mapNodeIdAtPath(reparsed, path)
    expect(createdId).not.toBeNull()
    expect(findMapNode(reparsed, createdId ?? '')?.text).toBe('新节点')
  })
})