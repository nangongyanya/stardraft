import { useState } from 'react'
import type { AppearanceTheme, AppearanceThemeInput, AppearanceThemeTokens } from '@shared/types'
import {
  BUILTIN_PAPER_THEME,
  FONT_SIZE_RANGE,
  LINE_HEIGHT_RANGE,
  THEME_TOKEN_KEYS,
  validateTheme,
  type ThemeTokenKey,
} from '@core/appearance'

const TOKEN_LABELS: Record<ThemeTokenKey, string> = {
  canvas: '背景',
  text: '正文',
  accent: '强调色',
  uiText: '界面文字',
  border: '边框',
}

interface ThemeEditorProps {
  /** `null` = 新建。 */
  theme: AppearanceTheme | null
  busy: boolean
  error: string | null
  onSave: (input: AppearanceThemeInput) => void
  onCancel: () => void
}

export function ThemeEditor({ theme, busy, error, onSave, onCancel }: ThemeEditorProps) {
  const base = theme ?? BUILTIN_PAPER_THEME
  const [name, setName] = useState(theme === null ? '我的主题' : `${theme.name} 副本`)
  const [tokens, setTokens] = useState<AppearanceThemeTokens>({ ...base.tokens })
  const [fontSizePx, setFontSizePx] = useState(base.typography.fontSizePx)
  const [lineHeight, setLineHeight] = useState(base.typography.lineHeight)
  const [touched, setTouched] = useState(false)

  const validation = validateTheme({ name, tokens, typography: { fontSizePx, lineHeight } })
  const issueFor = (token: ThemeTokenKey) => validation.issues.find((issue) => issue.token === token)

  return (
    <div className="theme-editor">
      <div className="form-field">
        <label htmlFor="theme-name" className="field-label">
          主题名称
        </label>
        <input
          id="theme-name"
          className={`text-input${validation.issues.some((issue) => issue.code === 'name') ? ' input-invalid' : ''}`}
          value={name}
          maxLength={20}
          disabled={busy}
          onChange={(event) => setName(event.target.value)}
        />
      </div>

      <div className="theme-token-grid">
        {THEME_TOKEN_KEYS.map((token) => {
          const issue = issueFor(token)
          const contrastIssue = validation.issues.find(
            (item) =>
              (token === 'text' && item.code === 'text-contrast') ||
              (token === 'uiText' && item.code === 'ui-contrast') ||
              (token === 'border' && item.code === 'border-contrast'),
          )
          return (
            <div key={token} className="theme-token-row">
              <span className="field-label">{TOKEN_LABELS[token]}</span>
              <input
                type="color"
                className="theme-color-input"
                aria-label={`${TOKEN_LABELS[token]}颜色`}
                value={/^#[0-9a-fA-F]{6}$/u.test(tokens[token]) ? tokens[token] : '#000000'}
                disabled={busy}
                onChange={(event) => {
                  setTouched(true)
                  setTokens((prev) => ({ ...prev, [token]: event.target.value.toUpperCase() }))
                }}
              />
              <input
                className={`text-input theme-hex-input${issue !== undefined ? ' input-invalid' : ''}`}
                value={tokens[token]}
                maxLength={7}
                disabled={busy}
                aria-label={`${TOKEN_LABELS[token]}色值`}
                onChange={(event) => {
                  setTouched(true)
                  setTokens((prev) => ({ ...prev, [token]: event.target.value }))
                }}
              />
              {contrastIssue !== undefined ? (
                <span className="field-error theme-token-error">{contrastIssue.message}</span>
              ) : null}
            </div>
          )
        })}
      </div>

      <div className="range-grid">
        <div className="slider-row">
          <div className="slider-label-row">
            <label htmlFor="theme-font-size" className="field-label">
              字号
            </label>
            <output htmlFor="theme-font-size" className="slider-value">
              {fontSizePx} px
            </output>
          </div>
          <input
            id="theme-font-size"
            type="range"
            className="range-input"
            min={FONT_SIZE_RANGE.min}
            max={FONT_SIZE_RANGE.max}
            step={1}
            value={fontSizePx}
            disabled={busy}
            onChange={(event) => setFontSizePx(Number(event.target.value))}
          />
        </div>
        <div className="slider-row">
          <div className="slider-label-row">
            <label htmlFor="theme-line-height" className="field-label">
              行高
            </label>
            <output htmlFor="theme-line-height" className="slider-value">
              {lineHeight.toFixed(1)}
            </output>
          </div>
          <input
            id="theme-line-height"
            type="range"
            className="range-input"
            min={LINE_HEIGHT_RANGE.min}
            max={LINE_HEIGHT_RANGE.max}
            step={0.1}
            value={lineHeight}
            disabled={busy}
            onChange={(event) => setLineHeight(Number(event.target.value))}
          />
        </div>
      </div>

      <div
        className="theme-preview"
        style={{
          backgroundColor: tokens.canvas,
          color: tokens.text,
          borderColor: tokens.border,
          fontSize: `${fontSizePx}px`,
          lineHeight,
        }}
      >
        <p style={{ margin: 0 }}>夜色落下来，远山像一页尚未写满的纸。</p>
        <p style={{ margin: `${fontSizePx}px 0 0`, color: tokens.uiText }}>
          界面文字示意 · <span style={{ color: tokens.accent }}>强调色</span>
        </p>
      </div>

      {touched && !validation.ok ? (
        <p className="field-error" role="alert">
          {validation.issues[0].message}
          {validation.issues[0].measured !== undefined
            ? `（当前 ${validation.issues[0].measured.toFixed(2)}）`
            : ''}
        </p>
      ) : null}
      {error !== null ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="theme-editor-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || !validation.ok}
          onClick={() => onSave({ id: theme?.id ?? null, name, tokens, typography: { fontSizePx, lineHeight } })}
        >
          保存主题
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={onCancel}>
          取消
        </button>
      </div>
      <p className="settings-note">自定义主题只在浅色基底生效；深色模式仍使用内置深色外观。</p>
    </div>
  )
}
