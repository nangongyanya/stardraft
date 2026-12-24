import { useState } from 'react'
import type { PomodoroSettings, ReminderSettings, WritingRhythmSettings } from '@shared/types'
import { DEFAULT_POMODORO_CONFIG } from '@core/pomodoro'
import {
  DEFAULT_REMINDER_CONFIG,
  WEEKDAY_LABELS,
  describeNextReminder,
  isValidReminderTime,
} from '@core/reminder'
import { useAppStore } from '../../stores/appStore'

export function RhythmSettings() {
  const rhythm = useAppStore((state) => state.writingRhythm)
  const setWritingRhythm = useAppStore((state) => state.setWritingRhythm)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function commit(next: WritingRhythmSettings): Promise<void> {
    const previous = useAppStore.getState().writingRhythm
    setWritingRhythm(next)
    setBusy(true)
    setError(null)
    try {
      const result = await window.stardraft.settings.setWritingRhythm(next)
      if (!result.ok) {
        setWritingRhythm(previous)
        setError(result.error.message)
        return
      }
      setWritingRhythm(result.data)
    } catch {
      setWritingRhythm(previous)
      setError('写作节律保存失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  function patchReminder(patch: Partial<ReminderSettings>): void {
    void commit({ ...rhythm, reminder: { ...rhythm.reminder, ...patch } })
  }

  function patchPomodoro(patch: Partial<PomodoroSettings>): void {
    void commit({ ...rhythm, pomodoro: { ...rhythm.pomodoro, ...patch } })
  }

  function toggleWeekday(day: number): void {
    const current = rhythm.reminder.weekdays
    const next = current.includes(day)
      ? current.filter((item) => item !== day)
      : [...current, day].sort((a, b) => a - b)
    if (next.length === 0) {
      setError('至少保留一天')
      return
    }
    setError(null)
    patchReminder({ weekdays: next })
  }

  const nextLabel = describeNextReminder(
    {
      enabled: rhythm.reminder.enabled,
      weekdays: rhythm.reminder.weekdays,
      time: rhythm.reminder.time,
      sound: rhythm.reminder.sound,
    },
    Date.now(),
  )

  return (
    <>
      <section className="settings-section">
        <h3 className="settings-section-title">每日提醒</h3>
        <p className="settings-note">只在应用运行时提醒；关掉应用就不会响。</p>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={rhythm.reminder.enabled}
            disabled={busy}
            onChange={(event) => patchReminder({ enabled: event.target.checked })}
          />
          <span>开启每日提醒</span>
        </label>

        <div className="form-field">
          <span className="field-label">提醒日</span>
          <div className="weekday-row" role="group" aria-label="提醒日">
            {WEEKDAY_LABELS.map((label, index) => {
              const day = index + 1
              const on = rhythm.reminder.weekdays.includes(day)
              return (
                <button
                  key={day}
                  type="button"
                  className={`weekday-chip${on ? ' weekday-chip-on' : ''}`}
                  aria-pressed={on}
                  disabled={busy || !rhythm.reminder.enabled}
                  onClick={() => toggleWeekday(day)}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="reminder-time" className="field-label">
            提醒时间
          </label>
          <input
            id="reminder-time"
            type="time"
            className={`text-input time-input${isValidReminderTime(rhythm.reminder.time) ? '' : ' input-invalid'}`}
            value={rhythm.reminder.time}
            disabled={busy || !rhythm.reminder.enabled}
            onChange={(event) => patchReminder({ time: event.target.value })}
          />
          {nextLabel !== null ? <p className="field-help">{nextLabel}</p> : null}
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={rhythm.reminder.sound}
            disabled={busy || !rhythm.reminder.enabled}
            onChange={(event) => patchReminder({ sound: event.target.checked })}
          />
          <span>提醒时播放提示音</span>
        </label>
      </section>

      <section className="settings-section">
        <h3 className="settings-section-title">番茄钟</h3>
        <p className="settings-note">时长按分钟计，改动在下一轮生效。</p>
        <div className="number-grid">
          <NumberField
            id="pomodoro-focus"
            label="专注"
            suffix="分钟"
            min={1}
            max={120}
            value={rhythm.pomodoro.focusMinutes}
            disabled={busy}
            onChange={(value) => patchPomodoro({ focusMinutes: value })}
          />
          <NumberField
            id="pomodoro-short"
            label="短休"
            suffix="分钟"
            min={1}
            max={60}
            value={rhythm.pomodoro.shortBreakMinutes}
            disabled={busy}
            onChange={(value) => patchPomodoro({ shortBreakMinutes: value })}
          />
          <NumberField
            id="pomodoro-long"
            label="长休"
            suffix="分钟"
            min={1}
            max={120}
            value={rhythm.pomodoro.longBreakMinutes}
            disabled={busy}
            onChange={(value) => patchPomodoro({ longBreakMinutes: value })}
          />
          <NumberField
            id="pomodoro-rounds"
            label="长休间隔"
            suffix="轮"
            min={2}
            max={12}
            value={rhythm.pomodoro.longBreakEvery}
            disabled={busy}
            onChange={(value) => patchPomodoro({ longBreakEvery: value })}
          />
        </div>
        <button
          type="button"
          className="btn btn-link"
          disabled={busy}
          onClick={() =>
            void commit({
              ...rhythm,
              reminder: { ...DEFAULT_REMINDER_CONFIG },
              pomodoro: { ...DEFAULT_POMODORO_CONFIG },
            })
          }
        >
          恢复默认节律
        </button>
      </section>

      <section className="settings-section">
        <h3 className="settings-section-title">写作悬浮条</h3>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={rhythm.hud.enabled}
            disabled={busy}
            onChange={(event) => void commit({ ...rhythm, hud: { ...rhythm.hud, enabled: event.target.checked } })}
          />
          <span>在正文上方显示本次写作时长与码字速率</span>
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={rhythm.hud.collapsed}
            disabled={busy || !rhythm.hud.enabled}
            onChange={(event) => void commit({ ...rhythm, hud: { ...rhythm.hud, collapsed: event.target.checked } })}
          />
          <span>默认收起（只留一行摘要）</span>
        </label>
        <p className="settings-note">
          速率 = 本次写作的净增字数 ÷ 有效分钟；停手满 60 秒停表，不满 1 分钟显示「—」。
        </p>
      </section>

      {error !== null ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  )
}

interface NumberFieldProps {
  id: string
  label: string
  suffix: string
  min: number
  max: number
  value: number
  disabled?: boolean
  onChange: (value: number) => void
}

function NumberField({ id, label, suffix, min, max, value, disabled, onChange }: NumberFieldProps) {
  return (
    <div className="form-field">
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="input-with-suffix">
        <input
          id={id}
          type="number"
          className="text-input"
          min={min}
          max={max}
          value={value}
          disabled={disabled}
          onChange={(event) => {
            const next = Number(event.target.value)
            if (!Number.isFinite(next)) return
            onChange(Math.max(min, Math.min(max, Math.round(next))))
          }}
        />
        <span className="input-suffix">{suffix}</span>
      </div>
    </div>
  )
}
