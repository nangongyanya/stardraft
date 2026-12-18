import type {
  ChapterContent,
  PmDoc,
  Result,
  SaveDraftRequest,
  SaveDraftResult,
} from '@shared/types'
import { SAVE_DEBOUNCE_MS, SAVE_MAX_WAIT_MS } from '@shared/defaults'

export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error'

export interface SaveSnapshot {
  status: SaveStatus
  lastSavedAt: number | null
  error: string | null
}

interface Draft {
  chapterId: string
  title: string
  content: PmDoc
}

export interface SaveControllerOptions {
  save: (request: SaveDraftRequest) => Promise<Result<SaveDraftResult>>
  onChange: (snapshot: SaveSnapshot) => void
  onSaved?: (result: SaveDraftResult) => void
}

function draftKey(draft: Draft): string {
  return `${draft.title}\u0000${JSON.stringify(draft.content)}`
}

const IDLE: SaveSnapshot = { status: 'saved', lastSavedAt: null, error: null }

/**
 * Autosave coordinator: 800 ms debounce, 5 s maximum wait, a single in-flight
 * save, and a flush() that resolves only when the current draft is persisted.
 */
export class SaveController {
  private draft: Draft | null = null
  private dirty = false
  private timer: number | null = null
  private maxTimer: number | null = null
  private inflight: Promise<boolean> | null = null
  private disposed = false
  private composing = false
  private lastContentJson: string | null = null
  private snapshot: SaveSnapshot = { ...IDLE }

  constructor(private readonly options: SaveControllerOptions) {}

  private emit(snapshot: SaveSnapshot): void {
    this.snapshot = snapshot
    this.options.onChange(snapshot)
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      window.clearTimeout(this.timer)
      this.timer = null
    }
  }

  private clearMaxTimer(): void {
    if (this.maxTimer !== null) {
      window.clearTimeout(this.maxTimer)
      this.maxTimer = null
    }
  }

  private clearTimers(): void {
    this.clearTimer()
    this.clearMaxTimer()
  }

  loadChapter(chapter: ChapterContent): void {
    this.clearTimers()
    this.draft = {
      chapterId: chapter.id,
      title: chapter.title,
      content: chapter.content,
    }
    this.lastContentJson = JSON.stringify(chapter.content)
    this.dirty = false
    this.emit({ status: 'saved', lastSavedAt: chapter.updatedAt, error: null })
  }

  clear(): void {
    this.clearTimers()
    this.draft = null
    this.lastContentJson = null
    this.dirty = false
    this.emit({ ...IDLE })
  }

  updateTitle(title: string): void {
    if (this.draft === null || this.draft.title === title) return
    this.draft.title = title
    this.markChanged()
  }

  updateContent(content: PmDoc): void {
    if (this.draft === null) return
    const contentJson = JSON.stringify(content)
    if (contentJson === this.lastContentJson) return
    this.lastContentJson = contentJson
    this.draft.content = content
    this.markChanged()
  }

  setComposing(composing: boolean): void {
    if (this.composing === composing) return
    this.composing = composing
    if (composing) {
      this.clearTimers()
    } else if (this.dirty) {
      this.scheduleTimers()
    }
  }

  private markChanged(): void {
    this.dirty = true
    this.clearTimers()
    this.emit({ status: 'dirty', lastSavedAt: this.snapshot.lastSavedAt, error: null })
    if (this.disposed || this.composing) return
    this.scheduleTimers()
  }

  private scheduleTimers(): void {
    if (this.disposed || this.composing) return
    this.timer = window.setTimeout(() => {
      this.timer = null
      void this.flush()
    }, SAVE_DEBOUNCE_MS)

    if (this.maxTimer === null) {
      this.maxTimer = window.setTimeout(() => {
        this.maxTimer = null
        void this.flush()
      }, SAVE_MAX_WAIT_MS)
    }
  }

  async flush(): Promise<boolean> {
    this.clearTimers()
    if (this.disposed || this.draft === null) return true

    while (this.dirty) {
      if (this.inflight !== null) {
        const ok = await this.inflight
        if (!ok) return false
        continue
      }

      const promise = this.performSave()
      this.inflight = promise
      let ok: boolean
      try {
        ok = await promise
      } finally {
        if (this.inflight === promise) this.inflight = null
      }
      if (!ok) return false
      if (!this.dirty) return true
    }
    return true
  }

  private async performSave(): Promise<boolean> {
    const draft = this.draft
    if (draft === null) return true

    const sent: Draft = {
      chapterId: draft.chapterId,
      title: draft.title,
      content: draft.content,
    }
    const sentKey = draftKey(sent)

    this.clearTimers()
    this.emit({ status: 'saving', lastSavedAt: this.snapshot.lastSavedAt, error: null })

    let result: Result<SaveDraftResult>
    try {
      result = await this.options.save({
        chapterId: sent.chapterId,
        title: sent.title,
        content: sent.content,
      })
    } catch {
      result = {
        ok: false,
        error: { code: 'PERSISTENCE_FAILED', message: '保存时发生错误，请重试。' },
      }
    }

    if (this.disposed) return false

    if (!result.ok) {
      if (this.draft?.chapterId === sent.chapterId) {
        this.dirty = true
        const fieldMessage =
          result.error.fieldErrors?.title ??
          (result.error.fieldErrors ? Object.values(result.error.fieldErrors)[0] : undefined)
        this.emit({
          status: 'error',
          lastSavedAt: this.snapshot.lastSavedAt,
          error: fieldMessage ?? result.error.message,
        })
      }
      return false
    }

    if (this.draft?.chapterId !== sent.chapterId) return false

    this.options.onSaved?.(result.data)

    if (draftKey(this.draft) === sentKey) {
      this.dirty = false
      this.emit({
        status: 'saved',
        lastSavedAt: result.data.updatedAt,
        error: null,
      })
    } else {
      this.dirty = true
      this.emit({
        status: 'dirty',
        lastSavedAt: result.data.updatedAt,
        error: null,
      })
    }
    return true
  }

  dispose(): void {
    this.disposed = true
    this.clearTimers()
  }
}
