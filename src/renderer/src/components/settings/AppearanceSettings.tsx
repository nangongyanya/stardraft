import { useRef, useState } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import type { AppearanceTheme, AppearanceThemeInput, Theme, TypographySettings } from '@shared/types'
import { DEFAULT_TYPOGRAPHY } from '@shared/defaults'
import { BUILTIN_PAPER_THEME } from '@core/appearance'
import { useAppStore } from '../../stores/appStore'
import { previewTextStyle } from '../../lib/typography'
import { FontPicker, ImportedFontList } from './FontPicker'
import { ThemeEditor } from './ThemeEditor'

const THEME_OPTIONS: { value: Theme; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: '浅色', Icon: Sun },
  { value: 'dark', label: '深色', Icon: Moon },
  { value: 'system', label: '跟随系统', Icon: Monitor },
]

interface SliderRowProps {
  id: string
  label: string
  min: number
  max: number
  step: number
  value: number
  display: string
  disabled?: boolean
  onChange: (value: number) => void
}

function SliderRow({ id, label, min, max, step, value, display, disabled, onChange }: SliderRowProps) {
  return (
    <div className="slider-row">
      <div className="slider-label-row">
        <label htmlFor={id} className="field-label">
          {label}
        </label>
        <output htmlFor={id} className="slider-value">
          {display}
        </output>
      </div>
      <input
        id={id}
        type="range"
        className="range-input"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  )
}

export function AppearanceSettings() {
  const settings = useAppStore((state) => state.settings)
  const appearance = useAppStore((state) => state.appearance)
  const setSettings = useAppStore((state) => state.setSettings)
  const setAppearance = useAppStore((state) => state.setAppearance)

  const [error, setError] = useState<string | null>(null)
  const [themeBusy, setThemeBusy] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<AppearanceTheme | null>(null)
  const [fontBusy, setFontBusy] = useState(false)
  const [fontError, setFontError] = useState<string | null>(null)
  const typographySeq = useRef(0)

  const typography = settings.typography
  const activeId = appearance.activeThemeId

  async function chooseTheme(theme: Theme): Promise<void> {
    if (themeBusy || theme === settings.theme) return
    setThemeBusy(true)
    setError(null)
    const previous = settings.theme
    setSettings({ ...settings, theme })
    try {
      const result = await window.stardraft.settings.setTheme(theme)
      if (!result.ok) {
        setSettings({ ...useAppStore.getState().settings, theme: previous })
        setError(result.error.message)
      }
    } catch {
      setSettings({ ...useAppStore.getState().settings, theme: previous })
      setError('无法切换主题，请重试。')
    } finally {
      setThemeBusy(false)
    }
  }

  function updateTypography(next: TypographySettings): void {
    const previous = useAppStore.getState().settings.typography
    setSettings({ ...useAppStore.getState().settings, typography: next })
    setError(null)
    const seq = ++typographySeq.current
    void window.stardraft.settings
      .setTypography(next)
      .then((result) => {
        if (seq !== typographySeq.current) return
        if (!result.ok) {
          setSettings({ ...useAppStore.getState().settings, typography: previous })
          setError(result.error.message)
        }
      })
      .catch(() => {
        if (seq !== typographySeq.current) return
        setSettings({ ...useAppStore.getState().settings, typography: previous })
        setError('排版设置保存失败，请重试。')
      })
  }

  function updateTypographyField<K extends keyof TypographySettings>(
    key: K,
    value: TypographySettings[K],
  ): void {
    updateTypography({ ...useAppStore.getState().settings.typography, [key]: value })
  }

  async function applyTheme(id: string | null): Promise<void> {
    if (themeBusy) return
    setThemeBusy(true)
    setError(null)
    try {
      const result = await window.stardraft.appearance.setActiveTheme(id)
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setAppearance(result.data.appearance)
      setSettings({ ...useAppStore.getState().settings, typography: result.data.typography })
    } catch {
      setError('无法应用主题，请重试。')
    } finally {
      setThemeBusy(false)
    }
  }

  async function saveTheme(input: AppearanceThemeInput): Promise<void> {
    setThemeBusy(true)
    setError(null)
    try {
      const result = await window.stardraft.appearance.upsertTheme(input)
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      const list = await window.stardraft.appearance.setActiveTheme(result.data.id)
      if (list.ok) {
        setAppearance(list.data.appearance)
        setSettings({ ...useAppStore.getState().settings, typography: list.data.typography })
      }
      setEditorOpen(false)
      setEditing(null)
    } catch {
      setError('保存主题失败，请重试。')
    } finally {
      setThemeBusy(false)
    }
  }

  async function deleteTheme(id: string): Promise<void> {
    if (themeBusy) return
    setThemeBusy(true)
    setError(null)
    try {
      const result = await window.stardraft.appearance.deleteTheme(id)
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setAppearance(result.data)
    } catch {
      setError('删除主题失败，请重试。')
    } finally {
      setThemeBusy(false)
    }
  }

  async function themeFile(action: 'import' | 'export', id?: string): Promise<void> {
    if (themeBusy) return
    setThemeBusy(true)
    setError(null)
    try {
      const result = await window.stardraft.appearance.themeFile({ action, id: id ?? null })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      const outcome = result.data
      if (outcome.message !== null) setError(outcome.message)
      if (outcome.conflict && action === 'import') {
        const retry = await window.stardraft.appearance.themeFile({
          action: 'import',
          mode: 'duplicate',
        })
        if (retry.ok && retry.data.message !== null) setError(retry.data.message)
        await refreshAppearance()
        return
      }
      if (action === 'import') await refreshAppearance()
    } catch {
      setError(action === 'import' ? '导入主题失败，请重试。' : '导出主题失败，请重试。')
    } finally {
      setThemeBusy(false)
    }
  }

  async function refreshAppearance(): Promise<void> {
    const result = await window.stardraft.bootstrap()
    if (result.ok) setAppearance(result.data.appearance)
  }

  async function importFont(): Promise<void> {
    setFontBusy(true)
    setFontError(null)
    try {
      const result = await window.stardraft.appearance.importFont()
      if (!result.ok) {
        setFontError(result.error.message)
        return
      }
      setAppearance(result.data.appearance)
    } catch {
      setFontError('导入字体失败，请重试。')
    } finally {
      setFontBusy(false)
    }
  }

  async function renameFont(id: string, name: string): Promise<void> {
    if (name.length === 0) return
    setFontBusy(true)
    setFontError(null)
    try {
      const result = await window.stardraft.appearance.renameFont(id, name)
      if (!result.ok) {
        setFontError(result.error.message)
        return
      }
      setAppearance(result.data)
    } catch {
      setFontError('重命名字体失败，请重试。')
    } finally {
      setFontBusy(false)
    }
  }

  async function deleteFont(id: string): Promise<void> {
    setFontBusy(true)
    setFontError(null)
    try {
      const result = await window.stardraft.appearance.deleteFont(id)
      if (!result.ok) {
        setFontError(result.error.message)
        return
      }
      setAppearance(result.data.appearance)
      setSettings({ ...useAppStore.getState().settings, typography: result.data.typography })
    } catch {
      setFontError('删除字体失败，请重试。')
    } finally {
      setFontBusy(false)
    }
  }

  const customThemes = appearance.themes

  return (
    <>
      <section className="settings-section">
        <h3 className="settings-section-title">主题</h3>
        <div className="theme-options" role="group" aria-label="主题模式">
          {THEME_OPTIONS.map(({ value, label, Icon }) => (
            <button
              key={value}
              type="button"
              className={`theme-option${settings.theme === value ? ' theme-option-selected' : ''}`}
              aria-pressed={settings.theme === value}
              disabled={themeBusy}
              onClick={() => void chooseTheme(value)}
            >
              <Icon size={18} strokeWidth={1.5} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="theme-card-list" role="group" aria-label="配色方案">
          <ThemeCard
            theme={BUILTIN_PAPER_THEME}
            active={activeId === null}
            busy={themeBusy}
            onApply={() => void applyTheme(null)}
            onCopy={() => {
              setEditing(null)
              setEditorOpen(true)
            }}
          />
          {customThemes.map((theme) => (
            <ThemeCard
              key={theme.id}
              theme={theme}
              active={activeId === theme.id}
              busy={themeBusy}
              onApply={() => void applyTheme(theme.id)}
              onEdit={() => {
                setEditing(theme)
                setEditorOpen(true)
              }}
              onExport={() => void themeFile('export', theme.id)}
              onDelete={() => void deleteTheme(theme.id)}
            />
          ))}
        </div>

        {editorOpen ? (
          <ThemeEditor
            theme={editing}
            busy={themeBusy}
            error={error}
            onSave={(input) => void saveTheme(input)}
            onCancel={() => {
              setEditorOpen(false)
              setEditing(null)
            }}
          />
        ) : (
          <div className="theme-toolbar">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={themeBusy}
              onClick={() => {
                setEditing(null)
                setEditorOpen(true)
              }}
            >
              新建主题
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={themeBusy}
              onClick={() => void themeFile('import')}
            >
              导入主题文件…
            </button>
          </div>
        )}

        {error !== null && !editorOpen ? (
          <div className="inline-error" role="alert">
            {error}
          </div>
        ) : null}
      </section>

      <section className="settings-section">
        <h3 className="settings-section-title">正文排版</h3>
        <FontPicker
          id="setting-font-family"
          label="正文字体"
          value={typography.fontFamily}
          importedFonts={appearance.fonts}
          onChange={(value) => updateTypographyField('fontFamily', value)}
        />
        <FontPicker
          id="setting-ui-font-family"
          label="界面字体"
          value={typography.uiFontFamily}
          importedFonts={appearance.fonts}
          onChange={(value) => updateTypographyField('uiFontFamily', value)}
        />

        <div className="range-grid">
          <SliderRow
            id="setting-font-size"
            label="字号"
            min={14}
            max={28}
            step={1}
            value={typography.fontSizePx}
            display={`${typography.fontSizePx} px`}
            onChange={(value) => updateTypographyField('fontSizePx', value)}
          />
          <SliderRow
            id="setting-line-height"
            label="行高"
            min={1.4}
            max={2.4}
            step={0.1}
            value={typography.lineHeight}
            display={typography.lineHeight.toFixed(1)}
            onChange={(value) => updateTypographyField('lineHeight', Number(value.toFixed(1)))}
          />
          <SliderRow
            id="setting-paragraph-spacing"
            label="段间距"
            min={0}
            max={32}
            step={2}
            value={typography.paragraphSpacingPx}
            display={`${typography.paragraphSpacingPx} px`}
            onChange={(value) => updateTypographyField('paragraphSpacingPx', value)}
          />
          <SliderRow
            id="setting-indent"
            label="首行缩进"
            min={0}
            max={4}
            step={0.5}
            value={typography.firstLineIndentChars}
            display={`${typography.firstLineIndentChars} 字符`}
            onChange={(value) => updateTypographyField('firstLineIndentChars', value)}
          />
          <SliderRow
            id="setting-page-width"
            label="页宽"
            min={560}
            max={960}
            step={20}
            value={typography.pageWidthPx}
            display={`${typography.pageWidthPx} px`}
            onChange={(value) => updateTypographyField('pageWidthPx', value)}
          />
        </div>

        <div
          className="typography-preview"
          style={previewTextStyle(typography, appearance.fonts)}
          aria-label="排版实时预览"
        >
          <p
            style={{
              marginBottom: `${typography.paragraphSpacingPx}px`,
              textIndent: `${typography.firstLineIndentChars}em`,
            }}
          >
            夜色落下来，远山像一页尚未写满的纸。
          </p>
          <p
            style={{
              marginBottom: `${typography.paragraphSpacingPx}px`,
              textIndent: `${typography.firstLineIndentChars}em`,
            }}
          >
            她合上笔记，听见风从窗缝里经过。
          </p>
        </div>

        <button type="button" className="btn btn-link" onClick={() => updateTypography({ ...DEFAULT_TYPOGRAPHY })}>
          恢复默认排版
        </button>
      </section>

      <ImportedFontList
        fonts={appearance.fonts}
        busy={fontBusy}
        error={fontError}
        onImport={() => void importFont()}
        onRename={(id, name) => void renameFont(id, name)}
        onDelete={(id) => void deleteFont(id)}
      />
    </>
  )
}

interface ThemeCardProps {
  theme: AppearanceTheme
  active: boolean
  busy: boolean
  onApply: () => void
  onCopy?: () => void
  onEdit?: () => void
  onExport?: () => void
  onDelete?: () => void
}

function ThemeCard({ theme, active, busy, onApply, onCopy, onEdit, onExport, onDelete }: ThemeCardProps) {
  return (
    <div className={`theme-card${active ? ' theme-card-active' : ''}`}>
      <button type="button" className="theme-card-main" disabled={busy} onClick={onApply} aria-pressed={active}>
        <span className="theme-swatches" aria-hidden="true">
          <span style={{ backgroundColor: theme.tokens.canvas }} />
          <span style={{ backgroundColor: theme.tokens.text }} />
          <span style={{ backgroundColor: theme.tokens.accent }} />
          <span style={{ backgroundColor: theme.tokens.border }} />
        </span>
        <span className="theme-card-name">
          {theme.name}
          {active ? <span className="chip chip-accent">使用中</span> : null}
        </span>
      </button>
      <div className="theme-card-actions">
        {onCopy !== undefined ? (
          <button type="button" className="icon-button-sm" disabled={busy} onClick={onCopy}>
            另存为新主题
          </button>
        ) : null}
        {onEdit !== undefined ? (
          <button type="button" className="icon-button-sm" disabled={busy} onClick={onEdit}>
            编辑
          </button>
        ) : null}
        {onExport !== undefined ? (
          <button type="button" className="icon-button-sm" disabled={busy} onClick={onExport}>
            导出
          </button>
        ) : null}
        {onDelete !== undefined ? (
          <button type="button" className="icon-button-sm" disabled={busy} onClick={onDelete}>
            删除
          </button>
        ) : null}
      </div>
    </div>
  )
}
