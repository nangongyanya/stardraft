import { useEffect, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import * as Tabs from '@radix-ui/react-tabs'
import { X } from 'lucide-react'
import { dailyGoalSchema } from '@shared/schemas'
import { useAppStore } from '../stores/appStore'
import { dailyProgressPercent } from '@core/progress'
import { dailyProgressLabel, formatNumber, formatSignedNumber } from '../lib/format'
import { AppearanceSettings } from './settings/AppearanceSettings'
import { RhythmSettings } from './settings/RhythmSettings'
import { DataSafetyPanel } from './DataSafetyPanel'
import { HelpUpdateSettings } from './HelpUpdateSettings'

export type SettingsTab = 'appearance' | 'rhythm' | 'daily' | 'safety' | 'about' | 'help'

interface SettingsDialogProps {
  open: boolean
  initialTab: SettingsTab
  onClose: () => void
  onOpenOnboarding: () => void
  onOpenSample: () => void
  onOpenShortcuts: () => void
}

export function SettingsDialog({ open, initialTab, onClose, onOpenOnboarding, onOpenSample, onOpenShortcuts }: SettingsDialogProps) {
  const settings = useAppStore((state) => state.settings)
  const today = useAppStore((state) => state.today)
  const info = useAppStore((state) => state.info)
  const setSettings = useAppStore((state) => state.setSettings)

  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab)
  const [goalInput, setGoalInput] = useState('')
  const [goalError, setGoalError] = useState<string | null>(null)
  const [goalBusy, setGoalBusy] = useState(false)
  const [dataError, setDataError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [safetyBusy, setSafetyBusy] = useState(false)
  const copyTimer = useRef<number | null>(null)

  useEffect(() => {
    if (!open) return
    setActiveTab(initialTab)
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
            修改外观与字体、写作节律、每日目标，查看备份并管理数据目录。
          </Dialog.Description>

          <Tabs.Root
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as SettingsTab)}
            className="settings-tabs"
          >
            <Tabs.List className="tabs-list" aria-label="设置分类">
              <Tabs.Trigger className="tab-trigger" value="appearance">
                外观
              </Tabs.Trigger>
              <Tabs.Trigger className="tab-trigger" value="rhythm">
                写作节律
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
              <Tabs.Content value="appearance" className="tab-panel">
                <AppearanceSettings />
              </Tabs.Content>

              <Tabs.Content value="rhythm" className="tab-panel">
                <RhythmSettings />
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
                  <p className="settings-note">
                    作品与设置只保存在这台电脑上，不会上传；备份在「数据安全」，误删的内容可在左侧「回收站」找回。
                  </p>
                </section>

                <section className="settings-section about-section">
                  <h3 className="settings-section-title">关于</h3>
                  <div className="about-card">
                    <div className="about-head">
                      <p className="about-name">{info?.name ?? '星尘手稿'}</p>
                      <span className="about-badge">v{info?.version ?? '1.6.0'}</span>
                    </div>
                    <p className="about-tagline">本地优先的桌面网文写作工具，一个人也能把一部长篇写下去。</p>
                    <dl className="about-facts">
                      <div className="about-fact">
                        <dt>联网</dt>
                        <dd>不联网，不上传任何内容</dd>
                      </div>
                      {/* <div className="about-fact">
                        <dt>版本</dt>
                        <dd>内部试用版；更新在「帮助与更新」里手动检查</dd>
                      </div> */}
                      <div className="about-fact">
                        <dt>数据</dt>
                        <dd>作品、设置与备份都只在这台电脑上</dd>
                      </div>
                    </dl>
                  </div>
                </section>
              </Tabs.Content>
              <Tabs.Content value="help" className="tab-panel">
                <HelpUpdateSettings version={info?.version ?? '1.6.0'} onOpenOnboarding={onOpenOnboarding} onOpenSample={onOpenSample} onOpenShortcuts={onOpenShortcuts} />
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
