import { useEffect, useRef, useState, type FormEvent } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Check, X } from 'lucide-react'
import type { WorkSummary, WorkTree } from '@shared/types'
import { codePointLength, workInputSchema, zodFieldErrors } from '@shared/schemas'
import { WORK_TEMPLATES, getWorkTemplate, type WorkTemplateId } from '@core/work-templates'

/** 新手引导的示例预填；只在 `create` 且用户点过「帮我填好」时出现。 */
export interface WorkFormPrefill {
  title: string
  genre: string
  synopsis: string
  targetWords: string
}

interface WorkFormDialogProps {
  open: boolean
  mode: 'create' | 'edit'
  work?: WorkSummary | null
  prefill?: WorkFormPrefill | null
  onClose: () => void
  onCreated: (tree: WorkTree) => void
  onUpdated: (summary: WorkSummary) => void
}

const ERROR_ID = 'work-form-error'

export function WorkFormDialog({
  open,
  mode,
  work = null,
  prefill = null,
  onClose,
  onCreated,
  onUpdated,
}: WorkFormDialogProps) {
  const [title, setTitle] = useState('')
  const [genre, setGenre] = useState('')
  const [synopsis, setSynopsis] = useState('')
  const [targetWords, setTargetWords] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [templateId, setTemplateId] = useState<WorkTemplateId | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    if (mode === 'create' && prefill !== null) {
      setTitle(prefill.title)
      setGenre(prefill.genre)
      setSynopsis(prefill.synopsis)
      setTargetWords(prefill.targetWords)
      setErrors({})
      setFormError(null)
      setSubmitting(false)
      setTemplateId(null)
      return
    }
    setTitle(work?.title ?? '')
    setGenre(work?.genre ?? '')
    setSynopsis(work?.synopsis ?? '')
    setTargetWords(work?.targetWords === null || work?.targetWords === undefined ? '' : String(work.targetWords))
    setErrors({})
    setFormError(null)
    setSubmitting(false)
    setTemplateId(null)
  }, [open, mode, work, prefill])

  function focusFirstError(fieldErrors: Record<string, string>): void {
    const first = Object.keys(fieldErrors)[0]
    if (first === undefined) return
    requestAnimationFrame(() => {
      const element = document.querySelector<HTMLElement>(`[name="${first}"]`)
      element?.focus()
    })
  }

  function showFailure(error: { message: string; fieldErrors?: Record<string, string> }): void {
    if (error.fieldErrors !== undefined) {
      setErrors(error.fieldErrors)
      focusFirstError(error.fieldErrors)
      setFormError(null)
      return
    }
    setFormError(error.message)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (submitting) return

    const target =
      targetWords.trim() === ''
        ? null
        : Number(targetWords.trim().replace(',', '.'))
    if (target !== null && !Number.isFinite(target)) {
      const fieldErrors = { targetWords: '目标字数需为正整数，或留空' }
      setErrors(fieldErrors)
      setFormError(null)
      focusFirstError(fieldErrors)
      return
    }
    const parsed = workInputSchema.safeParse({
      title,
      genre: genre.trim() === '' ? null : genre,
      synopsis,
      targetWords: target,
    })

    if (!parsed.success) {
      const fieldErrors = zodFieldErrors(parsed.error)
      setErrors(fieldErrors)
      setFormError(null)
      focusFirstError(fieldErrors)
      return
    }

    setErrors({})
    setFormError(null)
    setSubmitting(true)
    try {
      if (mode === 'create') {
        const result =
          templateId === null
            ? await window.stardraft.works.create(parsed.data)
            : await window.stardraft.works.createFromTemplate(parsed.data, templateId)
        if (!result.ok) {
          showFailure(result.error)
          return
        }
        onCreated(result.data)
      } else if (work !== null) {
        const result = await window.stardraft.works.update(work.id, parsed.data)
        if (!result.ok) {
          showFailure(result.error)
          return
        }
        onUpdated(result.data)
      }
    } catch {
      setFormError('操作失败，请重试。')
    } finally {
      setSubmitting(false)
    }
  }

  const synopsisLength = codePointLength(synopsis.trim())
  const canClose = !submitting
  const selectedTemplate = templateId === null ? undefined : getWorkTemplate(templateId)

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && canClose) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className={`dialog-content dialog-medium${mode === 'create' ? ' work-form-dialog' : ''}`}
          onInteractOutside={(event) => event.preventDefault()}
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            titleRef.current?.focus()
          }}
        >
          <div className="dialog-header">
            <Dialog.Title className="dialog-title">
              {mode === 'create' ? '新建作品' : '编辑作品信息'}
            </Dialog.Title>
            <button
              type="button"
              className="icon-button"
              aria-label="关闭"
              disabled={submitting}
              onClick={() => {
                if (canClose) onClose()
              }}
            >
              <X size={18} strokeWidth={1.5} />
            </button>
          </div>
          <Dialog.Description className="sr-only">
            {mode === 'create' ? '填写新作品的信息。' : '修改当前作品的信息。'}
          </Dialog.Description>

          <form className="form-stack" data-tour="work-form-fields" onSubmit={(event) => void handleSubmit(event)} noValidate>
            <div className="form-field">
              <label className="field-label" htmlFor="work-title">
                书名
              </label>
              <input
                ref={titleRef}
                id="work-title"
                name="title"
                className={`text-input${errors.title !== undefined ? ' input-invalid' : ''}`}
                value={title}
                placeholder="请输入书名"
                autoComplete="off"
                disabled={submitting}
                aria-invalid={errors.title !== undefined}
                aria-describedby={errors.title !== undefined ? 'work-title-error' : undefined}
                onChange={(event) => setTitle(event.target.value)}
              />
              {errors.title !== undefined ? (
                <p id="work-title-error" className="field-error" role="alert">
                  {errors.title}
                </p>
              ) : null}
            </div>

            <div className="form-field">
              <label className="field-label" htmlFor="work-genre">
                类型
              </label>
              <input
                id="work-genre"
                name="genre"
                className={`text-input${errors.genre !== undefined ? ' input-invalid' : ''}`}
                value={genre}
                placeholder="例如：玄幻、都市"
                autoComplete="off"
                disabled={submitting}
                aria-invalid={errors.genre !== undefined}
                aria-describedby={errors.genre !== undefined ? 'work-genre-error' : undefined}
                onChange={(event) => setGenre(event.target.value)}
              />
              {errors.genre !== undefined ? (
                <p id="work-genre-error" className="field-error" role="alert">
                  {errors.genre}
                </p>
              ) : null}
            </div>

            <div className="form-field">
              <div className="field-label-row">
                <label className="field-label" htmlFor="work-synopsis">
                  简介
                </label>
                <span className={`field-counter${synopsisLength > 2_000 ? ' field-counter-over' : ''}`}>
                  {synopsisLength.toLocaleString('zh-CN')} / 2,000
                </span>
              </div>
              <textarea
                id="work-synopsis"
                name="synopsis"
                className={`text-input textarea${errors.synopsis !== undefined ? ' input-invalid' : ''}`}
                value={synopsis}
                rows={4}
                placeholder="用一两句话介绍这个故事（可选）"
                disabled={submitting}
                aria-invalid={errors.synopsis !== undefined}
                aria-describedby={errors.synopsis !== undefined ? 'work-synopsis-error' : undefined}
                onChange={(event) => setSynopsis(event.target.value)}
              />
              {errors.synopsis !== undefined ? (
                <p id="work-synopsis-error" className="field-error" role="alert">
                  {errors.synopsis}
                </p>
              ) : null}
            </div>

            <div className="form-field">
              <label className="field-label" htmlFor="work-target">
                目标字数
              </label>
              <div className="input-with-suffix">
                <input
                  id="work-target"
                  name="targetWords"
                  className={`text-input${errors.targetWords !== undefined ? ' input-invalid' : ''}`}
                  value={targetWords}
                  placeholder="例如：1000000"
                  inputMode="numeric"
                  autoComplete="off"
                  disabled={submitting}
                  aria-invalid={errors.targetWords !== undefined}
                  aria-describedby={errors.targetWords !== undefined ? 'work-target-error' : 'work-target-help'}
                  onChange={(event) => setTargetWords(event.target.value)}
                />
                <span className="input-suffix">字</span>
              </div>
            {errors.targetWords !== undefined ? (
                <p id="work-target-error" className="field-error" role="alert">
                  {errors.targetWords}
                </p>
              ) : (
                <p id="work-target-help" className="field-help">
                  留空表示不设目标
                </p>
              )}
            </div>

            {mode === 'create' ? (
              <section className="template-picker" aria-labelledby="template-picker-title">
                <div>
                  <h3 id="template-picker-title" className="field-label">开书模板（可选）</h3>
                  <p className="field-help">选一个题材骨架起步；创建后所有内容都可以修改或删除。</p>
                </div>
                <div className="template-options" role="radiogroup" aria-label="开书模板">
                  <button type="button" role="radio" aria-checked={templateId === null} className={`template-option${templateId === null ? ' is-selected' : ''}`} onClick={() => setTemplateId(null)}>
                    <strong>空白作品{templateId === null ? <Check size={14} /> : null}</strong>
                    <span>从现有的一卷一章开始。</span>
                  </button>
                  {WORK_TEMPLATES.map((template) => (
                    <button key={template.id} type="button" role="radio" aria-checked={templateId === template.id} className={`template-option${templateId === template.id ? ' is-selected' : ''}`} onClick={() => setTemplateId(template.id)}>
                      <strong>{template.name}{templateId === template.id ? <Check size={14} /> : null}</strong>
                      <span>{template.tagline}</span>
                    </button>
                  ))}
                </div>
                {selectedTemplate !== undefined ? (
                  <div className="template-preview" aria-label="模板预览">
                    <p className="template-preview-summary">{selectedTemplate.volumes.length} 卷 · {selectedTemplate.volumes.reduce((sum, volume) => sum + volume.chapters.length, 0)} 章 · 1 份作品大纲 · {selectedTemplate.settingSeeds.length} 个设定条目</p>
                    <div className="template-preview-grid">
                      <div>
                        <h4>卷章骨架</h4>
                        <div className="template-preview-scroll">
                          {selectedTemplate.volumes.map((volume) => (
                            <div key={volume.title}>
                              <strong>{volume.title}</strong>
                              <ul>{volume.chapters.map((chapter) => <li key={chapter.title}>{chapter.title}</li>)}</ul>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div>
                        <h4>作品大纲</h4>
                        <div className="template-preview-scroll template-outline-preview">{selectedTemplate.workOutline}</div>
                      </div>
                      <div>
                        <h4>设定条目</h4>
                        <div className="template-preview-scroll">
                          <ul>{selectedTemplate.settingSeeds.map((seed) => <li key={seed.name}>{seed.name}</li>)}</ul>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </section>
            ) : null}

            {formError !== null ? (
              <div id={ERROR_ID} className="inline-error" role="alert">
                {formError}
              </div>
            ) : null}

            <div className="dialog-actions">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={submitting}
                onClick={() => {
                  if (canClose) onClose()
                }}
              >
                取消
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting
                  ? '正在保存…'
                  : mode === 'create'
                    ? '创建作品'
                    : '保存修改'}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
