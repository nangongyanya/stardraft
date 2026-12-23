import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Tabs from '@radix-ui/react-tabs'
import { Monitor, Moon, Sun, X } from 'lucide-react'
import type { FontFamily, Theme, TypographySettings } from '@shared/types'
import { DEFAULT_TYPOGRAPHY } from '@shared/defaults'
import { dailyGoalSchema } from '@shared/schemas'
import { useAppStore } from '../stores/appStore'
import { dailyProgressPercent } from '@core/progress'
import { FONT_OPTIONS, previewTextStyle } from '../lib/typography'
import { dailyProgressLabel, formatNumber, formatSignedNumber } from '../lib/format'
import { DataSafetyPanel } from './DataSafetyPanel'
import { HelpUpdateSettings } from './HelpUpdateSettings'

export type SettingsTab = 'typography' | 'daily' | 'safety' | 'about' | 'help'

interface SettingsDialogProps {
  open: boolean
  initialTab: SettingsTab
  onClose: () => void
  onOpenOnboarding: () => void
  onOpenSample: () => void
  onOpenShortcuts: () => void
}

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

export function SettingsDialog({ open, initialTab, onClose, onOpenOnboarding, onOpenSample, onOpenShortcuts }: SettingsDialogProps) {
  const settings = useAppStore((state) => state.settings)
  const today = useAppStore((state) => state.today)
  const info = useAppStore((state) => state.info)
  const setSettings = useAppStore((state) => state.setSettings)

  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab)
  const [typographyError, setTypographyError] = useState<string | null>(null)
  const [themeBusy, setThemeBusy] = useState(false)
  const [goalInput, setGoalInput] = useState('')
  const [goalError, setGoalError] = useState<string | null>(null)
  const [goalBusy, setGoalBusy] = useState(false)
  const [dataError, setDataError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [safetyBusy, setSafetyBusy] = useState(false)
  const typographySeq = useRef(0)
  const copyTimer = useRef<number | null>(null)

  useEffect(() => {
    if (!open) return
    setActiveTab(initialTab)
    setTypographyError(null)
    setThemeBusy(false)
    setGoalError(null)
    setGoalBusy(false)
    setDataError(null)
    setSafetyBusy(false)
    setCopied(false)
    const currentGoal = useAppStore.getState().settings.dailyGoal
    setGoalInput(currentGoal === null ? '' : String(currentGoal))
  }, [open, initialTab])

  useEffect(() => {
    return () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current)
    }
  }, [])

  const typography = settings.typography

  async function chooseTheme(theme: Theme): Promise<void> {
    if (themeBusy || theme === useAppStore.getState().settings.theme) return
    setThemeBusy(true)
    setTypographyError(null)
    const previous = useAppStore.getState().settings.theme
    setSettings({ ...useAppStore.getState().settings, theme })
    try {
      const result = await window.stardraft.settings.setTheme(theme)
      if (!result.ok) {
        setSettings({ ...useAppStore.getState().settings, theme: previous })
        setTypographyError(result.error.message)
      }
    } catch {
      setSettings({ ...useAppStore.getState().settings, theme: previous })
      setTypographyError('无法切换主题，请重试。')
    } finally {
      setThemeBusy(false)
    }
  }

  function updateTypography(next: TypographySettings): void {
    const previous = useAppStore.getState().settings.typography
    setSettings({ ...useAppStore.getState().settings, typography: next })
    setTypographyError(null)
    const seq = ++typographySeq.current

    void window.stardraft.settings
      .setTypography(next)
      .then((result) => {
        if (seq !== typographySeq.current) return
        if (!result.ok) {
          setSettings({ ...useAppStore.getState().settings, typography: previous })
          setTypographyError(result.error.message)
        }
      })
      .catch(() => {
        if (seq !== typographySeq.current) return
        setSettings({ ...useAppStore.getState().settings, typography: previous })
        setTypographyError('排版设置保存失败，请重试。')
      })
  }

  function updateTypographyField<K extends keyof TypographySettings>(
    key: K,
    value: TypographySettings[K],
  ): void {
    updateTypography({ ...useAppStore.getState().settings.typography, [key]: value })
  }

  function resetTypography(): void {
    updateTypography({ ...DEFAULT_TYPOGRAPHY })
  }

  async function commitGoal(): Promise<void> {
    if (goalBusy) return
    const trimmed = goalInput.trim()
    const raw = trimmed === '' ? null : Number(trimmed)
    if (raw !== null && !Number.isFinite(raw)) {
      setGoalError('每日目标需为正整数，或留空')
      return
    }
    const parsed = dailyGoalSchema.safeParse(raw)
    if (!parsed.success) {
      setGoalError(parsed.error.issues[0]?.message ?? '请输入正整数，或留空')
      return
    }

    if (parsed.data === useAppStore.getState().settings.dailyGoal) {
      setGoalInput(parsed.data === null ? '' : String(parsed.data))
      setGoalError(null)
      return
    }

    setGoalBusy(true)
    setGoalError(null)
    try {
      const result = await window.stardraft.settings.setDailyGoal(parsed.data)
      if (!result.ok) {
        setGoalError(result.error.message)
        return
      }
      setSettings({ ...useAppStore.getState().settings, dailyGoal: result.data.dailyGoal })
      setGoalInput(result.data.dailyGoal === null ? '' : String(result.data.dailyGoal))
    } catch {
      setGoalError('每日目标保存失败，请重试。')
    } finally {
      setGoalBusy(false)
    }
  }

  async function copyDataPath(): Promise<void> {
    setDataError(null)
    try {
      const result = await window.stardraft.app.copyDataDirPath()
      if (!result.ok) {
        setDataError(result.error.message)
        return
      }
      setCopied(true)
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current)
      copyTimer.current = window.setTimeout(() => setCopied(false), 2_000)
    } catch {
      setDataError('无法复制数据目录路径，请重试。')
    }
  }

  async function openDataDir(): Promise<void> {
    setDataError(null)
    try {
      const result = await window.stardraft.app.openDataDir()
      if (!result.ok) setDataError(result.error.message)
    } catch {
      setDataError('无法打开数据目录，请重试。')
    }
  }

  const dailyP = dailyProgressPercent(today.words, settings.dailyGoal)

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !safetyBusy) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content settings-dialog"
          onInteractOutside={(event) => event.preventDefault()}
        >
          <div className="dialog-header settings-header">
            <Dialog.Title className="dialog-title">设置</Dialog.Title>
            <button type="button" className="icon-button" aria-label="关闭设置" disabled={safetyBusy} onClick={onClose}>
              <X size={18} strokeWidth={1.5} />
            </button>
          </div>
          <Dialog.Description className="sr-only">
            修改主题、正文排版、每日目标，查看备份并管理数据目录。
          </Dialog.Description>

          <Tabs.Root
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as SettingsTab)}
            className="settings-tabs"
          >
            <Tabs.List className="tabs-list" aria-label="设置分类">
              <Tabs.Trigger className="tab-trigger" value="typography">
                排版与主题
              </Tabs.Trigger>
              <Tabs.Trigger className="tab-trigger" value="daily">
                每日目标
              </Tabs.Trigger>
              <Tabs.Trigger className="tab-trigger" value="safety">
                数据安全
              </Tabs.Trigger>
              <Tabs.Trigger className="tab-trigger" value="about">
                数据与关于
              </Tabs.Trigger>
              <Tabs.Trigger className="tab-trigger" value="help">
                帮助与更新
              </Tabs.Trigger>
            </Tabs.List>

            <div className="settings-scroll">
              <Tabs.Content value="typography" className="tab-panel">
                <section className="settings-section">
                  <h3 className="settings-section-title">主题</h3>
                  <div className="theme-options" role="group" aria-label="主题">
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
                  {typographyError !== null ? (
                    <div className="inline-error" role="alert">
                      {typographyError}
                    </div>
                  ) : null}
                </section>

                <section className="settings-section">
                  <h3 className="settings-section-title">正文排版</h3>
                  <div className="form-field">
                    <label htmlFor="setting-font-family" className="field-label">
                      正文字体
                    </label>
                    <select
                      id="setting-font-family"
                      className="text-input select-input"
                      value={typography.fontFamily}
                      onChange={(event) =>
                        updateTypographyField('fontFamily', event.target.value as FontFamily)
                      }
                    >
                      {FONT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>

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
                    style={previewTextStyle(typography)}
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

                  <button type="button" className="btn btn-link" onClick={resetTypography}>
                    恢复默认排版
                  </button>
                </section>
              </Tabs.Content>

              <Tabs.Content value="daily" className="tab-panel">
                <section className="settings-section">
                  <p className="settings-lead">每天写多少字，由你决定。今日新增按所有作品合计。</p>
                  <div className="form-field">
                    <label htmlFor="setting-daily-goal" className="field-label">
                      每日目标
                    </label>
                    <div className="input-with-suffix goal-input-wrap">
                      <input
                        id="setting-daily-goal"
                        className={`text-input${goalError !== null ? ' input-invalid' : ''}`}
                        value={goalInput}
                        placeholder="留空表示不设置"
                        inputMode="numeric"
                        autoComplete="off"
                        disabled={goalBusy}
                        aria-invalid={goalError !== null}
                        aria-describedby={goalError !== null ? 'setting-daily-goal-error' : 'setting-daily-goal-help'}
                        onChange={(event) => {
                          setGoalInput(event.target.value)
                          if (goalError !== null) setGoalError(null)
                        }}
                        onBlur={() => void commitGoal()}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            void commitGoal()
                          }
                        }}
                      />
                      <span className="input-suffix">字 / 天</span>
                    </div>
                    {goalError !== null ? (
                      <p id="setting-daily-goal-error" className="field-error" role="alert">
                        {goalError}
                      </p>
                    ) : (
                      <p id="setting-daily-goal-help" className="field-help">
                        输入合法后按 Enter 或移出输入框即可保存。修改只影响今天和以后；过去的每日目标与达标情况不会改变。
                      </p>
                    )}
                  </div>

                  <div className="daily-status-card">
                    <p className="daily-status-main">
                      今天已写 <strong>{formatSignedNumber(today.words)} 字</strong>
                    </p>
                    {settings.dailyGoal !== null ? (
                      <>
                        <p className="daily-status-line">
                          {formatNumber(today.words)} / {formatNumber(settings.dailyGoal)} 字 · {dailyProgressLabel(today.words, settings.dailyGoal)}
                        </p>
                        <div
                          className="progress-track"
                          role="progressbar"
                          aria-label="每日目标进度"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={dailyP}
                        >
                          <div className="progress-fill" style={{ width: `${dailyP}%` }} />
                        </div>
                      </>
                    ) : (
                      <p className="daily-status-line">未设置每日目标</p>
                    )}
                  </div>
                </section>
              </Tabs.Content>

              <Tabs.Content value="safety" className="tab-panel">
                <DataSafetyPanel active={open && activeTab === 'safety'} onBusyChange={setSafetyBusy} />
              </Tabs.Content>

              <Tabs.Content value="about" className="tab-panel">
                <section className="settings-section">
                  <h3 className="settings-section-title">数据目录</h3>
                  <div className="data-dir-row">
                    <code className="data-dir-path">{info?.dataDir ?? '读取中…'}</code>
                    <div className="data-dir-actions">
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => void copyDataPath()}>
                        {copied ? '已复制' : '复制路径'}
                      </button>
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => void openDataDir()}>
                        打开所在文件夹
                      </button>
                    </div>
                  </div>
                  {dataError !== null ? (
                    <p className="field-error" role="alert">
                      {dataError}
                    </p>
                  ) : null}
                  <p className="settings-note">作品与设置只保存在这台电脑上，不会上传。</p>
                  <p className="settings-note">
                    可在「数据安全」中备份，并用左侧「回收站」找回误删的内容。
                  </p>
                </section>

                <section className="settings-section about-section">
                  <h3 className="settings-section-title">关于</h3>
                  <p className="about-name">{info?.name ?? '星尘手稿'}</p>
                  <p className="about-version">{info?.version ?? '0.2.0'}</p>
                </section>
              </Tabs.Content>
              <Tabs.Content value="help" className="tab-panel">
                <HelpUpdateSettings version={info?.version ?? '0.6.0'} onOpenOnboarding={onOpenOnboarding} onOpenSample={onOpenSample} onOpenShortcuts={onOpenShortcuts} />
              </Tabs.Content>
            </div>
          </Tabs.Root>

          <div className="settings-footer">
            <button type="button" className="btn btn-secondary" disabled={safetyBusy} onClick={onClose}>
              完成
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
