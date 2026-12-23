/**
 * 只读渲染：marked token 树 → React 节点。
 *
 * 刻意不使用 marked.parse() 与 innerHTML / dangerouslySetInnerHTML：
 * 一是不需要 sanitizer 依赖，二是渲染进程没有注入口子。
 * 链接只显示「文字（链接）」文本，图片只显示占位文本，都不创建可导航元素。
 */

import { lexer } from 'marked'
import type { ReactNode } from 'react'

export interface MarkdownTokenLike {
  type: string
  raw: string
  text?: string
  href?: string
  tokens?: MarkdownTokenLike[]
}

interface TableCellLike {
  text?: string
  tokens?: MarkdownTokenLike[]
}

interface TableTokenLike extends MarkdownTokenLike {
  header?: TableCellLike[]
  rows?: TableCellLike[][]
}

interface ListItemLike extends MarkdownTokenLike {
  tokens?: MarkdownTokenLike[]
}

interface HeadingTokenLike extends MarkdownTokenLike {
  depth?: number
}

function inlineNodes(tokens: readonly MarkdownTokenLike[] | undefined, keyPrefix: string): ReactNode[] {
  if (tokens === undefined) return []
  return tokens.map((token, index) => {
    const key = `${keyPrefix}-${index}`
    switch (token.type) {
      case 'text':
      case 'escape':
        return <span key={key}>{token.text ?? token.raw}</span>
      case 'strong':
        return <strong key={key}>{inlineNodes(token.tokens, key)}</strong>
      case 'em':
        return <em key={key}>{inlineNodes(token.tokens, key)}</em>
      case 'del':
        return <del key={key}>{inlineNodes(token.tokens, key)}</del>
      case 'codespan':
        return <code key={key}>{token.text ?? token.raw.replace(/^`+|`+$/g, '')}</code>
      case 'br':
        return <br key={key} />
      case 'link': {
        const href = (token.href ?? '').trim()
        return (
          <span key={key} className="md-link">
            {inlineNodes(token.tokens, key)}
            {href.length > 0 ? <span className="md-link-url">（{href}）</span> : null}
          </span>
        )
      }
      case 'image': {
        const alt = (token.text ?? '').trim()
        return (
          <span key={key} className="md-image-placeholder">
            {alt.length > 0 ? `［图片：${alt}］` : '［图片］'}
          </span>
        )
      }
      default:
        if (token.tokens !== undefined) return <span key={key}>{inlineNodes(token.tokens, key)}</span>
        return <span key={key}>{token.text ?? token.raw}</span>
    }
  })
}

function listNodes(token: MarkdownTokenLike, keyPrefix: string): ReactNode {
  const items = ((token as MarkdownTokenLike & { items?: ListItemLike[] }).items ?? []) as ListItemLike[]
  const ordered = (token as MarkdownTokenLike & { ordered?: boolean }).ordered === true
  const ListTag = ordered ? 'ol' : 'ul'
  return (
    <ListTag key={keyPrefix} className={ordered ? 'md-ol' : 'md-ul'}>
      {items.map((item, index) => (
        <li key={`${keyPrefix}-${index}`}>
          {(item.tokens ?? []).map((child, childIndex) =>
            child.type === 'list' ? (
              listNodes(child, `${keyPrefix}-${index}-${childIndex}`)
            ) : (
              <span key={`${keyPrefix}-${index}-${childIndex}`}>
                {inlineNodes(child.tokens ?? [child], `${keyPrefix}-${index}-${childIndex}`)}
              </span>
            ),
          )}
        </li>
      ))}
    </ListTag>
  )
}

function tableNodes(token: TableTokenLike, keyPrefix: string): ReactNode {
  const header = token.header ?? []
  const rows = token.rows ?? []
  return (
    <table key={keyPrefix} className="md-table">
      <thead>
        <tr>
          {header.map((cell, index) => (
            <th key={`${keyPrefix}-h-${index}`}>{inlineNodes(cell.tokens ?? [], `${keyPrefix}-h-${index}`)}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, rowIndex) => (
          <tr key={`${keyPrefix}-r-${rowIndex}`}>
            {row.map((cell, cellIndex) => (
              <td key={`${keyPrefix}-r-${rowIndex}-${cellIndex}`}>
                {inlineNodes(cell.tokens ?? [], `${keyPrefix}-r-${rowIndex}-${cellIndex}`)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function blockNodes(tokens: readonly MarkdownTokenLike[], keyPrefix: string): ReactNode[] {
  return tokens.map((token, index) => {
    const key = `${keyPrefix}-${index}`
    switch (token.type) {
      case 'heading': {
        const depth = Math.min(Math.max((token as HeadingTokenLike).depth ?? 1, 1), 4)
        const Tag = (`h${depth}` as 'h1' | 'h2' | 'h3' | 'h4')
        return <Tag key={key}>{inlineNodes(token.tokens, key)}</Tag>
      }
      case 'paragraph':
        return <p key={key}>{inlineNodes(token.tokens, key)}</p>
      case 'text':
        return <p key={key}>{inlineNodes(token.tokens, key)}</p>
      case 'code':
        return (
          <pre key={key} className="md-code">
            <code>{token.text ?? token.raw}</code>
          </pre>
        )
      case 'blockquote':
        return <blockquote key={key}>{blockNodes(token.tokens ?? [], key)}</blockquote>
      case 'list':
        return listNodes(token, key)
      case 'table':
        return tableNodes(token as TableTokenLike, key)
      case 'hr':
        return <hr key={key} className="md-hr" />
      case 'space':
        return null
      case 'html':
        return (
          <p key={key} className="md-html">
            {token.raw}
          </p>
        )
      default:
        if (token.tokens !== undefined) return <p key={key}>{inlineNodes(token.tokens, key)}</p>
        return <p key={key}>{token.raw}</p>
    }
  })
}

export function MarkdownPreview({ source }: { source: string }): ReactNode {
  const normalized = source.replace(/\r\n?/g, '\n')
  let tokens: MarkdownTokenLike[]
  try {
    tokens = lexer(normalized) as unknown as MarkdownTokenLike[]
  } catch {
    return <pre className="md-code">{source}</pre>
  }
  return <div className="md-preview">{blockNodes(tokens, 'md')}</div>
}
