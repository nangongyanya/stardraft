import { dailyProgressPercent, progressPercent } from '@core/progress'

const numberFormatter = new Intl.NumberFormat('zh-CN')

export function formatNumber(value: number): string {
  return numberFormatter.format(value)
}

export function formatSignedNumber(value: number): string {
  if (value > 0) return `+${formatNumber(value)}`
  if (value < 0) return `-${formatNumber(Math.abs(value))}`
  return '0'
}

export function formatClockTime(timestamp: number): string {
  const date = new Date(timestamp)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function formatDateTime(timestamp: number): string {
  const date = new Date(timestamp)
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${minutes}`
}

export function formatBackupSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const date = new Date(timestamp)
  const current = new Date(now)
  const diff = Math.max(0, now - timestamp)

  if (diff < 60_000) return '刚刚'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`

  const dayDiff = Math.round((startOfLocalDay(current) - startOfLocalDay(date)) / 86_400_000)
  const clock = formatClockTime(timestamp)

  if (dayDiff === 0) return `今天 ${clock}`
  if (dayDiff === 1) return `昨天 ${clock}`
  if (date.getFullYear() === current.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${clock}`
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
}

export function progressLabel(current: number, target: number): string {
  return `${progressPercent(current, target)}%`
}

export function dailyProgressLabel(today: number, dailyGoal: number | null): string {
  return `${dailyProgressPercent(today, dailyGoal)}%`
}

export function formatGoalText(goal: number): string {
  return `${formatNumber(goal)} 字`
}
