// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { MarkdownPreview } from '../../../src/renderer/src/lib/markdown/tokens'

afterEach(() => {
  cleanup()
})

describe('MarkdownPreview', () => {
  it('渲染 1–4 级标题', () => {
    const { container } = render(<MarkdownPreview source={'# 一级\n\n## 二级\n\n### 三级\n\n#### 四级'} />)
    expect(container.querySelectorAll('h1')).toHaveLength(1)
    expect(container.querySelectorAll('h2')).toHaveLength(1)
    expect(container.querySelectorAll('h3')).toHaveLength(1)
    expect(container.querySelectorAll('h4')).toHaveLength(1)
    expect(screen.getByText('一级')).toBeTruthy()
  })

  it('渲染嵌套列表', () => {
    const { container } = render(<MarkdownPreview source={'- 甲\n  - 子'} />)
    expect(container.querySelectorAll('ul')).toHaveLength(2)
    expect(container.querySelectorAll('li')).toHaveLength(2)
  })

  it('渲染表格', () => {
    const { container } = render(<MarkdownPreview source={'| 项 | 值 |\n| --- | --- |\n| 年龄 | 十七 |'} />)
    expect(container.querySelectorAll('table')).toHaveLength(1)
    expect(container.querySelectorAll('th')).toHaveLength(2)
    expect(container.querySelectorAll('td')).toHaveLength(2)
  })

  it('图片只显示占位、不创建 img', () => {
    const { container } = render(<MarkdownPreview source={'![地图](a.png)'} />)
    expect(container.querySelectorAll('img')).toHaveLength(0)
    expect(screen.getByText('［图片：地图］')).toBeTruthy()
  })

  it('链接不创建可导航锚点', () => {
    const { container } = render(<MarkdownPreview source={'[官网](https://a.com)'} />)
    expect(container.querySelectorAll('a')).toHaveLength(0)
    expect(container.textContent).toContain('官网')
    expect(container.textContent).toContain('https://a.com')
  })

  it('代码块渲染为 pre/code 且保留原文', () => {
    const { container } = render(<MarkdownPreview source={'```js\nconst a = 1\n```'} />)
    expect(container.querySelectorAll('pre')).toHaveLength(1)
    expect(container.textContent).toContain('const a = 1')
  })

  it('引用与分隔线', () => {
    const { container } = render(<MarkdownPreview source={'> 引用\n\n---'} />)
    expect(container.querySelectorAll('blockquote')).toHaveLength(1)
    expect(container.querySelectorAll('hr')).toHaveLength(1)
  })
})
