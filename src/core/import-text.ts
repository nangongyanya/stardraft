import type { PmDoc } from '@shared/types'
import { countDoc } from './word-count'

export const IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024
export const IMPORT_MAX_FILES = 50

export type ImportDecodeErrorCode = 'read_failed' | 'encoding' | 'empty' | 'too_large'

export type ImportDecodeResult =
  | { ok: true; doc: PmDoc; wordCount: number }
  | { ok: false; code: ImportDecodeErrorCode; message: string }

export type ImportDecodeSourceResult =
  | { ok: true; text: string }
  | { ok: false; code: ImportDecodeErrorCode; message: string }

/**
 * Decodes a file into raw text (blank lines preserved) for the split engine.
 * v1.4 only supports UTF-8; other encodings must be re-saved first.
 */
export function decodeImportTextSource(
  bytes: Uint8Array,
  fileName: string,
): ImportDecodeSourceResult {
  if (bytes.length > IMPORT_MAX_FILE_BYTES) {
    return { ok: false, code: 'too_large', message: '文件超过 5 MB，无法导入。' }
  }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return {
      ok: false,
      code: 'encoding',
      message: '无法读取：文件不是 UTF-8 编码。请先在编辑器里另存为 UTF-8 再导入。',
    }
  }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  if (text.trim().length === 0) {
    return { ok: false, code: 'empty', message: '文件为空。' }
  }
  void fileName
  return { ok: true, text }
}

export function decodeImportText(bytes: Uint8Array, fileName: string): ImportDecodeResult {
  const decoded = decodeImportTextSource(bytes, fileName)
  if (!decoded.ok) return decoded
  const text = decoded.text
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const content = lines
    .filter((line) => line.trim().length > 0)
    .map((line) => ({ type: 'paragraph' as const, content: [{ type: 'text' as const, text: line }] }))
  const doc: PmDoc = { type: 'doc', content }
  const wordCount = countDoc(doc)
  if (wordCount === 0) {
    return { ok: false, code: 'empty', message: '文件没有可导入的正文字数。' }
  }
  return { ok: true, doc, wordCount }
}

export function titleFromImportFileName(fileName: string): string {
  const base = fileName.replace(/\\/g, '/').split('/').pop() ?? fileName
  const withoutExtension = base.replace(/\.(?:txt|md)$/i, '').trim()
  return withoutExtension.length > 0 ? withoutExtension : '新章节'
}
