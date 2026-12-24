import { useEffect, useRef } from 'react'

/** tech §8.2：正文输入上报节流 1s，避免每个按键都走一次 IPC。 */
const HEARTBEAT_INTERVAL_MS = 1_000

/**
 * 正文输入心跳（v1.6 tech §4.3 / §8.2）。
 *
 * 只在**用户真的改了正文**时调用，章节共创写回、只读预览都不算输入。
 * 返回值一律忽略：界面上的数字以主进程 `rhythm:tick` 推下来的快照为准，
 * 否则每秒会多渲染一次且可能与真相错位。
 */
export function useRhythmHeartbeat(workId: string, chapterId: string | null) {
  const lastSentAt = useRef(0)

  useEffect(() => {
    // 换作品要立刻以新会话心跳一次，否则第一下输入会落在旧会话的会话窗上。
    lastSentAt.current = 0
  }, [workId, chapterId])

  return function reportInput(): void {
    const now = Date.now()
    if (now - lastSentAt.current < HEARTBEAT_INTERVAL_MS) return
    lastSentAt.current = now
    void window.stardraft.writing.heartbeat(workId, chapterId).catch(() => undefined)
  }
}
