import { useEffect, useRef, type RefObject } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extensions'
import { Bold, BookMarked, BookOpen, BookOpenText, History, Italic, Maximize2, PanelLeftClose, PanelLeftOpen, Waypoints } from 'lucide-react'
import type { ChapterStatus, PmDoc } from '@shared/types'
import { plainTextToParagraphs } from '@core/material-insert'
import { CHAPTER_STATUS_OPTIONS } from '../lib/statusLabels'

export interface ChapterEditorHandle {
  focusTitle: () => void
  selectTitleRange: (offset: number, length: number) => void
  focusBodyStart: () => void
  focusBodyEnd: () => void
  selectRange: (from: number, to: number) => void
  captureBodySelection: () => { from: number; to: number } | null
  insertMaterialText: (
    range: { from: number; to: number },
    text: string,
  ) => { ok: true } | { ok: false; error: string }
  applyAiText: (
    range: { from: number; to: number },
    text: string,
  ) =>
    | { ok: true; afterFrom: number; afterTo: number; appliedText: string }
    | { ok: false; error: string }
  matchesAiTarget: (target: { from: number; to: number; expectedText: string }) => boolean
  replaceAiChapter: (
    text: string,
  ) =>
    | { ok: true; afterFrom: number; afterTo: number; appliedText: string }
    | { ok: false; error: string }
}

interface ChapterEditorProps {
  chapterId: string
  title: string
  status: ChapterStatus
  clueCount: number
  initialContent: PmDoc
  titleError: string | null
  focusMode: boolean
  readOnly: boolean
  handleRef: RefObject<ChapterEditorHandle | null>
  onTitleChange: (title: string) => void
  onTitleEnter: () => void
  onTitleEscape: () => void
  onContentChange: (content: PmDoc) => void
  /** 正文由用户改写时上报（写作时长心跳，v1.6 tech §8.2）。 */
  onBodyInput?: () => void
  onCompositionChange: (composing: boolean) => void
  onOpenHistory: () => void
  onStatusChange: (status: ChapterStatus) => void
  onOpenOutline: () => void
  onOpenClues: () => void
  onToggleSettingLookup?: () => void
  onOpenMaterialLibrary?: () => void
  settingLookupActive?: boolean
  /** 左侧目录栏是否收起（写作页可隐藏，只记在本机）。 */
  sidebarCollapsed?: boolean
  onToggleSidebar?: () => void
  onToggleFocusMode: () => void
}

export function ChapterEditor({
  chapterId,
  title,
  status,
  clueCount,
  initialContent,
  titleError,
  focusMode,
  readOnly,
  handleRef,
  onTitleChange,
  onTitleEnter,
  onTitleEscape,
  onContentChange,
  onBodyInput,
  onCompositionChange,
  onOpenHistory,
  onStatusChange,
  onOpenOutline,
  onOpenClues,
  onToggleSettingLookup,
  onOpenMaterialLibrary,
  settingLookupActive = false,
  sidebarCollapsed = false,
  onToggleSidebar,
  onToggleFocusMode,
}: ChapterEditorProps) {
  const titleRef = useRef<HTMLInputElement>(null)
  const titleComposing = useRef(false)
  const changeHandler = useRef(onContentChange)
  changeHandler.current = onContentChange
  const compositionHandler = useRef(onCompositionChange)
  compositionHandler.current = onCompositionChange
  const bodyInputHandler = useRef(onBodyInput)
  bodyInputHandler.current = onBodyInput

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        blockquote: false,
        bulletList: false,
        code: false,
        codeBlock: false,
        dropcursor: false,
        gapcursor: false,
        hardBreak: false,
        heading: false,
        horizontalRule: false,
        listItem: false,
        listKeymap: false,
        orderedList: false,
        strike: false,
        underline: false,
        trailingNode: false,
        link: false,
      }),
      Placeholder.configure({ placeholder: '从这里开始写正文……' }),
    ],
    content: initialContent,
    editable: !readOnly,
    editorProps: {
      attributes: {
        class: 'stardraft-prosemirror',
        spellcheck: 'false',
        'aria-label': '章节正文',
      },
    },
    onUpdate: ({ editor: currentEditor }) => {
      bodyInputHandler.current?.()
      changeHandler.current(currentEditor.getJSON() as PmDoc)
    },
  })

  const formatFlags =
    useEditorState({
      editor,
      selector: (context) =>
        `${context.editor.isActive('bold') ? '1' : '0'}${context.editor.isActive('italic') ? '1' : '0'}`,
    }) ?? '00'
  const boldActive = formatFlags[0] === '1'
  const italicActive = formatFlags[1] === '1'

  useEffect(() => {
    editor?.setEditable(!readOnly)
  }, [editor, readOnly])

  useEffect(() => {
    handleRef.current = {
      focusTitle: () => {
        titleRef.current?.focus()
        titleRef.current?.select()
      },
      selectTitleRange: (offset, length) => {
        titleRef.current?.focus()
        titleRef.current?.setSelectionRange(offset, offset + length)
      },
      focusBodyStart: () => {
        editor?.commands.focus('start')
      },
      focusBodyEnd: () => {
        editor?.commands.focus('end')
      },
      selectRange: (from, to) => {
        editor?.chain().focus().setTextSelection({ from, to }).scrollIntoView().run()
      },
      captureBodySelection: () => {
        if (editor === null) return null
        const selection = editor.state.selection
        return { from: selection.from, to: selection.to }
      },
      insertMaterialText: (range, text) => {
        if (editor === null) return { ok: false, error: '当前没有可插入的正文编辑器。' }
        if (range.from < 0 || range.to < range.from || range.to > editor.state.doc.content.size) {
          return { ok: false, error: '原先的光标位置已失效，请重新打开素材库后重试。' }
        }
        const inserted = editor
          .chain()
          .focus()
          .insertContentAt(range, plainTextToParagraphs(text), { updateSelection: true })
          .run()
        if (!inserted) return { ok: false, error: '素材插入失败，请重试。' }
        return { ok: true }
      },
      applyAiText: (range, text) => {
        if (editor === null) return { ok: false, error: '当前没有可写入的正文编辑器。' }
        if (range.from < 0 || range.to < range.from || range.to > editor.state.doc.content.size) {
          return { ok: false, error: '原文已变化，无法按原选区应用。请重新生成。' }
        }
        const transaction =
          text.length === 0
            ? editor.chain().focus().deleteRange(range).run()
            : editor
                .chain()
                .focus()
                .insertContentAt(range, plainTextToParagraphs(text), { updateSelection: true })
                .run()
        if (!transaction) return { ok: false, error: 'AI 结果写入失败，原稿未改变。' }
        const afterFrom = range.from
        let afterTo = editor.state.selection.to
        let appliedText = editor.state.doc.textBetween(afterFrom, afterTo, '\n')
        let guard = 0
        while (appliedText !== text && appliedText.endsWith('\n') && afterTo > afterFrom && guard < 12) {
          afterTo -= 1
          appliedText = editor.state.doc.textBetween(afterFrom, afterTo, '\n')
          guard += 1
        }
        return {
          ok: true,
          afterFrom,
          afterTo,
          appliedText,
        }
      },
      matchesAiTarget: (target) => {
        if (editor === null) return false
        if (target.from < 0 || target.to < target.from || target.to > editor.state.doc.content.size) return false
        return editor.state.doc.textBetween(target.from, target.to, '\n') === target.expectedText
      },
      replaceAiChapter: (text) => {
        if (editor === null) return { ok: false, error: '当前没有可写入的正文编辑器。' }
        const size = editor.state.doc.content.size
        const transaction =
          text.length === 0
            ? editor.chain().focus().clearContent(true).run()
            : editor
                .chain()
                .focus()
                .insertContentAt({ from: 0, to: size }, plainTextToParagraphs(text), { updateSelection: true })
                .run()
        if (!transaction) return { ok: false, error: 'AI 章节正文写入失败，原稿未改变。' }
        if (text.length === 0) return { ok: true, afterFrom: 0, afterTo: 0, appliedText: '' }
        const afterFrom = 1
        let afterTo = editor.state.selection.to
        let appliedText = editor.state.doc.textBetween(afterFrom, afterTo, '\n')
        let guard = 0
        while (appliedText !== text && appliedText.endsWith('\n') && afterTo > afterFrom && guard < 12) {
          afterTo -= 1
          appliedText = editor.state.doc.textBetween(afterFrom, afterTo, '\n')
          guard += 1
        }
        return { ok: true, afterFrom, afterTo, appliedText }
      },
    }
    return () => {
      handleRef.current = null
    }
  }, [editor, handleRef])

  useEffect(() => {
    if (editor === null) return
    const dom = editor.view.dom
    const onStart = (): void => compositionHandler.current(true)
    const onEnd = (): void => compositionHandler.current(false)
    dom.addEventListener('compositionstart', onStart)
    dom.addEventListener('compositionend', onEnd)
    return () => {
      dom.removeEventListener('compositionstart', onStart)
      dom.removeEventListener('compositionend', onEnd)
    }
  }, [editor])

  return (
    <section className={`editor-region${focusMode ? ' editor-region-focus' : ''}`} aria-label="编辑区">
      {!focusMode ? (
        <div className="editor-toolbar" role="toolbar" aria-label="正文格式">
          <button
            type="button"
            className={`toolbar-button${boldActive ? ' toolbar-button-active' : ''}`}
            aria-label="加粗"
            aria-pressed={boldActive}
            title="加粗 (Ctrl+B)"
            disabled={editor === null || readOnly}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => editor?.chain().focus().toggleBold().run()}
          >
            <Bold size={17} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className={`toolbar-button${italicActive ? ' toolbar-button-active' : ''}`}
            aria-label="斜体"
            aria-pressed={italicActive}
            title="斜体 (Ctrl+I)"
            disabled={editor === null || readOnly}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
          >
            <Italic size={17} strokeWidth={1.75} />
          </button>
          <span className="toolbar-divider" aria-hidden="true" />
          <select
            className={`toolbar-status-select chapter-status-${status}`}
            aria-label="章节状态"
            title="设置章节状态"
            value={status}
            disabled={readOnly}
            onChange={(event) => onStatusChange(event.target.value as ChapterStatus)}
          >
            {CHAPTER_STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <span className="toolbar-spacer" />
          {onToggleSidebar !== undefined ? (
            <button
              type="button"
              className={`toolbar-button${sidebarCollapsed ? '' : ' toolbar-toggle-active'}`}
              aria-pressed={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? '显示目录栏' : '隐藏目录栏'}
              title={sidebarCollapsed ? '显示目录栏' : '隐藏目录栏'}
              onClick={onToggleSidebar}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen size={16} strokeWidth={1.5} />
              ) : (
                <PanelLeftClose size={16} strokeWidth={1.5} />
              )}
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-ghost toolbar-focus-button"
            disabled={readOnly}
            onClick={onOpenHistory}
          >
            <History size={15} strokeWidth={1.5} />
            历史
          </button>
          <button
            type="button"
            className="btn btn-ghost toolbar-focus-button"
            disabled={readOnly}
            onClick={onOpenOutline}
          >
            <BookOpen size={15} strokeWidth={1.5} />
            本章大纲
          </button>
          <button
            type="button"
            className="btn btn-ghost toolbar-focus-button"
            disabled={readOnly}
            onClick={onOpenClues}
          >
            <Waypoints size={15} strokeWidth={1.5} />
            线索 {clueCount}
          </button>
          <button
            type="button"
            className="btn btn-ghost toolbar-focus-button"
            aria-label="素材库"
            onClick={onOpenMaterialLibrary}
            disabled={readOnly}
          >
            <BookMarked size={15} strokeWidth={1.5} />
            素材库
          </button>
          <button
            type="button"
            className={`btn btn-ghost toolbar-focus-button${settingLookupActive ? ' toolbar-toggle-active' : ''}`}
            aria-pressed={settingLookupActive}
            onClick={onToggleSettingLookup}
            disabled={readOnly}
          >
            <BookOpenText size={15} strokeWidth={1.5} />
            设定速查
          </button>
          <button
            type="button"
            className="btn btn-ghost toolbar-focus-button"
            onClick={onToggleFocusMode}
          >
            <Maximize2 size={15} strokeWidth={1.5} />
            专注模式
          </button>
        </div>
      ) : null}

      <div className="editor-scroll" data-chapter-id={chapterId}>
        <div className="paper">
          <input
            ref={titleRef}
            className={`chapter-title-input${titleError !== null ? ' chapter-title-invalid' : ''}`}
            aria-label="章节标题"
            placeholder="章节标题"
            value={title}
            readOnly={readOnly}
            spellCheck={false}
            onChange={(event) => onTitleChange(event.target.value)}
            onCompositionStart={() => {
              titleComposing.current = true
              compositionHandler.current(true)
            }}
            onCompositionEnd={() => {
              titleComposing.current = false
              compositionHandler.current(false)
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || titleComposing.current) return
              if (event.key === 'Enter') {
                event.preventDefault()
                onTitleEnter()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                onTitleEscape()
              }
            }}
          />
          {titleError !== null ? (
            <p className="field-error chapter-title-error" role="alert">
              {titleError}
            </p>
          ) : null}
          <EditorContent editor={editor} className="stardraft-editor" />
        </div>
      </div>
    </section>
  )
}
