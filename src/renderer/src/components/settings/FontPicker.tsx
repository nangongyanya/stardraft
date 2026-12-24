import { useEffect, useMemo, useRef, useState } from 'react'
import type { ImportedFont } from '@shared/types'
import { sortImportedFonts } from '@core/font-list'

export interface FontPickerProps {
  id: string
  label: string
  value: string
  importedFonts: readonly ImportedFont[]
  disabled?: boolean
  onChange: (value: string) => void
}

interface LocalFontRecord {
  family: string
  fullName?: string
  postscriptName?: string
}

/** `queryLocalFonts` 只在 Chromium 支持时存在；失败即降级（tech §5.1 / R-1）。 */
type LocalFontsCapableWindow = Window & {
  queryLocalFonts?: () => Promise<LocalFontRecord[]>
}

export function FontPicker({ id, label, value, importedFonts, disabled, onChange }: FontPickerProps) {
  const [open, setOpen] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [localFonts, setLocalFonts] = useState<readonly LocalFontRecord[]>([])
  const [enumState, setEnumState] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle')
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open || enumState !== 'idle') return
    const capable = window as LocalFontsCapableWindow
    if (typeof capable.queryLocalFonts !== 'function') {
      setEnumState('unavailable')
      return
    }
    setEnumState('loading')
    void capable
      .queryLocalFonts()
      .then((fonts) => {
        setLocalFonts(fonts)
        setEnumState('ready')
      })
      .catch(() => setEnumState('unavailable'))
  }, [open, enumState])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent): void => {
      if (rootRef.current !== null && !rootRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  const options = useMemo(() => {
    const trimmed = keyword.trim().toLowerCase()
    const imported = sortImportedFonts(importedFonts).map((font) => ({
      key: `imported:${font.id}`,
      label: font.name,
      value: `SD-${font.id}`,
      badge: '已导入',
    }))
    const seen = new Set<string>()
    const system = localFonts
      .filter((font) => {
        const family = font.family?.trim() ?? ''
        if (family.length === 0 || seen.has(family.toLowerCase())) return false
        seen.add(family.toLowerCase())
        if (trimmed.length === 0) return true
        return [family, font.fullName ?? '', font.postscriptName ?? '']
          .join('\u0000')
          .toLowerCase()
          .includes(trimmed)
      })
      .map((font) => ({ key: `system:${font.family}`, label: font.family, value: font.family, badge: '本机' }))
    const manual =
      keyword.trim().length > 0 && !system.some((item) => item.label === keyword.trim())
        ? [{ key: 'manual', label: `使用「${keyword.trim()}」`, value: keyword.trim(), badge: '手输' }]
        : []
    return [{ key: 'system', label: '跟随系统默认', value: 'system', badge: '' }, ...imported, ...manual, ...system]
  }, [keyword, localFonts, importedFonts])

  const currentLabel =
    value === 'system'
      ? '跟随系统默认'
      : (importedFonts.find((font) => `SD-${font.id}` === value)?.name ?? value)

  return (
    <div className="form-field font-picker" ref={rootRef}>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <button
        id={id}
        type="button"
        className="text-input select-input font-picker-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="font-picker-value">{currentLabel}</span>
        <span className="font-picker-chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <div className="font-listbox" role="listbox" aria-label={label}>
          <input
            className="text-input font-picker-search"
            placeholder="搜索字体名，或直接输入要用的字体"
            value={keyword}
            autoFocus
            onChange={(event) => setKeyword(event.target.value)}
          />
          {enumState === 'loading' ? <p className="settings-note">正在读取本机字体…</p> : null}
          {enumState === 'unavailable' ? (
            <p className="settings-note">这台电脑不支持读取字体清单，可直接输入字体名，或导入字体文件。</p>
          ) : null}
          <div className="font-listbox-scroll">
            {options.map((option) => (
              <button
                key={option.key}
                type="button"
                role="option"
                aria-selected={option.value === value}
                className={`font-option${option.value === value ? ' font-option-selected' : ''}`}
                onClick={() => {
                  onChange(option.value)
                  setOpen(false)
                  setKeyword('')
                }}
              >
                <span className="font-option-label" style={{ fontFamily: option.value === 'system' ? undefined : `'${option.value}', sans-serif` }}>
                  {option.label}
                </span>
                {option.badge.length > 0 ? <span className="font-badge">{option.badge}</span> : null}
              </button>
            ))}
            {options.length === 0 ? <p className="settings-note">没有匹配的字体。</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export interface ImportedFontListProps {
  fonts: readonly ImportedFont[]
  busy: boolean
  error: string | null
  onImport: () => void
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
}

export function ImportedFontList({ fonts, busy, error, onImport, onRename, onDelete }: ImportedFontListProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')

  return (
    <section className="settings-section">
      <h3 className="settings-section-title">已导入字体</h3>
      <p className="settings-note">
        导入的字体只保存在这台电脑（单个不超过 30 MB，总计不超过 200 MB），不会上传。
      </p>
      <button type="button" className="btn btn-secondary" disabled={busy} onClick={onImport}>
        导入字体文件…
      </button>
      {error !== null ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      {fonts.length === 0 ? (
        <p className="settings-note">还没有导入字体。本机没装想要的字体时，可以导入 ttf / otf / ttc 文件。</p>
      ) : (
        <ul className="font-import-list">
          {sortImportedFonts(fonts).map((font) => (
            <li key={font.id} className="font-import-row">
              {renamingId === font.id ? (
                <input
                  className="text-input font-rename-input"
                  value={renameValue}
                  autoFocus
                  onChange={(event) => setRenameValue(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      onRename(font.id, renameValue.trim())
                      setRenamingId(null)
                    }
                    if (event.key === 'Escape') setRenamingId(null)
                  }}
                />
              ) : (
                <span className="font-import-name">{font.name}</span>
              )}
              <span className="font-badge">{formatBytes(font.bytes)}</span>
              <div className="font-import-actions">
                <button
                  type="button"
                  className="icon-button-sm"
                  aria-label={`重命名 ${font.name}`}
                  disabled={busy}
                  onClick={() => {
                    setRenamingId(font.id)
                    setRenameValue(font.name)
                  }}
                >
                  改名
                </button>
                <button
                  type="button"
                  className="icon-button-sm"
                  aria-label={`删除 ${font.name}`}
                  disabled={busy}
                  onClick={() => onDelete(font.id)}
                >
                  删除
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}
