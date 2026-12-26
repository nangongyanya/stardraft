import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
} from 'react'
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import type {
  CharacterRelationship,
  SettingEntityDetail,
  SettingEntitySummary,
  SettingEntityType,
  TimelineEvent,
  WorkTree,
} from '@shared/types'
import { ConfirmDialog } from './ConfirmDialog'
import { SETTING_TYPE_META, SETTING_TYPE_ORDER } from '../lib/settingLabels'
import { MarkdownPreviewButton } from './MarkdownFieldPreview'
import { SettingGraphView } from './SettingGraphView'
import { avatarUrl } from '@core/avatar'
import { canJoinRelationship } from '@core/setting-types'

export interface SettingLibraryViewHandle {
  hasDirty: () => boolean
  saveCurrent: () => Promise<boolean>
  discardCurrent: () => void
  /** 外部（如新手引导示例数据）写库后重新拉取列表。 */
  reload: () => void
}

interface SettingLibraryViewProps {
  workId: string
  tree: WorkTree
}

interface EntityFormState {
  type: SettingEntityType | null
  name: string
  aliases: string[]
  tags: string[]
  summary: string
  details: string
  chapterIds: string[]
}

interface RelationshipFormState {
  characterAId: string
  characterBId: string
  name: string
  description: string
}

interface TimelineFormState {
  title: string
  timeLabel: string
  description: string
  chapterIds: string[]
}

type Section = 'entities' | 'relationships' | 'timeline' | 'graph'
type PendingAction =
  | { kind: 'section'; section: Section }
  | { kind: 'selectEntity'; id: string }
  | { kind: 'openEntity'; id: string }
  | { kind: 'newEntity'; type?: SettingEntityType }
  | { kind: 'selectRelationship'; id: string }
  | { kind: 'newRelationship' }
  | { kind: 'selectTimeline'; id: string }
  | { kind: 'newTimeline' }
  | null

function emptyEntityForm(type: SettingEntityType | null = null): EntityFormState {
  return { type, name: '', aliases: [], tags: [], summary: '', details: '', chapterIds: [] }
}

function entityFormFromDetail(detail: SettingEntityDetail): EntityFormState {
  return {
    type: detail.type,
    name: detail.name,
    aliases: detail.aliases,
    tags: detail.tags,
    summary: detail.summary,
    details: detail.details,
    chapterIds: detail.chapterIds,
  }
}

function blankRelationshipForm(): RelationshipFormState {
  return { characterAId: '', characterBId: '', name: '', description: '' }
}

function blankTimelineForm(): TimelineFormState {
  return { title: '', timeLabel: '', description: '', chapterIds: [] }
}

function formSignature(form: object): string {
  return JSON.stringify(form)
}

function errorMessage(error: { message: string }): string {
  return error.message
}

interface ChipInputProps {
  label: string
  values: string[]
  maxLength: number
  maxCount: number
  placeholder: string
  disabled?: boolean
  onChange: (values: string[]) => void
}

const CHIP_SEPARATOR = /[\s/、／]+/u

function splitChipText(raw: string): string[] {
  return raw.split(CHIP_SEPARATOR).map((value) => value.trim()).filter((value) => value.length > 0)
}

function ChipInput({
  label,
  values,
  maxLength,
  maxCount,
  placeholder,
  disabled = false,
  onChange,
}: ChipInputProps) {
  const [input, setInput] = useState('')
  const composingRef = useRef(false)
  const full = values.length >= maxCount

  function appendTokens(raw: string): void {
    const next = [...values]
    for (const token of splitChipText(raw)) {
      if (next.length >= maxCount) break
      if (codePointLength(token) > maxLength) continue
      if (!next.includes(token)) next.push(token)
    }
    if (next.length !== values.length) onChange(next)
  }

  function add(): void {
    if (full) return
    const tokens = splitChipText(input)
    if (tokens.length === 0) {
      setInput('')
      return
    }
    if (tokens.every((token) => codePointLength(token) > maxLength)) return
    appendTokens(input)
    setInput('')
  }

  function handleInput(next: string, composing: boolean): void {
    if (composing) {
      setInput(next)
      return
    }
    if (CHIP_SEPARATOR.test(next)) {
      appendTokens(next)
      setInput('')
      return
    }
    setInput(next)
  }

  return (
    <div className="settings-chip-input">
      <div className="settings-chips">
        {values.map((value) => (
          <span className="thread-chip" key={value}>
            {value}
            <button
              type="button"
              className="thread-chip-remove"
              aria-label={`移除${label}：${value}`}
              disabled={disabled}
              onClick={() => onChange(values.filter((item) => item !== value))}
            >
              <X size={12} strokeWidth={1.6} />
            </button>
          </span>
        ))}
        <input
          aria-label={label}
          type="text"
          value={input}
          disabled={disabled || full}
          placeholder={full ? `最多添加 ${maxCount} 个` : placeholder}
          onChange={(event) => handleInput(event.target.value, composingRef.current || Boolean((event.nativeEvent as InputEvent).isComposing))}
          onCompositionStart={() => { composingRef.current = true }}
          onCompositionEnd={(event) => {
            composingRef.current = false
            handleInput(event.currentTarget.value, false)
          }}
          onKeyDown={(event: ReactKeyboardEvent<HTMLInputElement>) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Enter') {
              event.preventDefault()
              add()
            } else if (event.key === 'Backspace' && input.length === 0 && values.length > 0) {
              onChange(values.slice(0, -1))
            }
          }}
        />
      </div>
    </div>
  )
}

interface ChapterPickerProps {
  chapters: Array<{ id: string; title: string; volumeId: string; volumeTitle: string }>
  selected: string[]
  dialogLabel: string
  onChange: (ids: string[]) => void
  onDone: () => void
}

function ChapterPicker({ chapters, selected, dialogLabel, onChange, onDone }: ChapterPickerProps) {
  const [search, setSearch] = useState('')
  const groups = useMemo(() => {
    const query = search.trim().toLowerCase()
    const map = new Map<string, { id: string; title: string; chapters: typeof chapters }>()
    for (const chapter of chapters) {
      if (query.length > 0 && !chapter.title.toLowerCase().includes(query)) continue
      const group = map.get(chapter.volumeId) ?? { id: chapter.volumeId, title: chapter.volumeTitle, chapters: [] }
      group.chapters.push(chapter)
      map.set(chapter.volumeId, group)
    }
    return Array.from(map.values())
  }, [chapters, search])

  return (
    <div className="chapter-link-picker" role="dialog" aria-label={dialogLabel}>
      <div className="chapter-link-search">
        <Search size={15} strokeWidth={1.5} aria-hidden="true" />
        <input
          aria-label="搜索可关联章节"
          value={search}
          placeholder="按章节标题筛选"
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <div className="chapter-link-options">
        {groups.length === 0 ? <p className="threads-list-empty">没有符合的章节</p> : null}
        {groups.map((group) => (
          <div key={group.id} className="chapter-link-group">
            <h3>{group.title}</h3>
            {group.chapters.map((chapter) => (
              <label key={chapter.id} className="chapter-link-option">
                <input
                  type="checkbox"
                  checked={selected.includes(chapter.id)}
                  onChange={() => {
                    onChange(
                      selected.includes(chapter.id)
                        ? selected.filter((id) => id !== chapter.id)
                        : [...selected, chapter.id],
                    )
                  }}
                />
                <span>{chapter.title}</span>
              </label>
            ))}
          </div>
        ))}
      </div>
      <div className="chapter-link-footer">
        <span>已选 {selected.length} 章</span>
        <span className="settings-picker-hint">完成后保留选择，保存表单后生效</span>
        <button type="button" className="btn btn-secondary btn-small" onClick={onDone}>完成</button>
      </div>
    </div>
  )
}

interface CharacterPickerProps {
  characters: SettingEntitySummary[]
  onPick: (id: string) => void
}

function CharacterPicker({ characters, onPick }: CharacterPickerProps) {
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const filtered = characters.filter(
    (character) =>
      query.length === 0 ||
      character.name.toLowerCase().includes(query) ||
      character.aliases.some((alias) => alias.toLowerCase().includes(query)),
  )
  return (
    <div className="settings-character-picker" role="dialog" aria-label="选择人物">
      <div className="chapter-link-search">
        <Search size={15} strokeWidth={1.5} aria-hidden="true" />
        <input
          aria-label="搜索人物或生物"
          autoFocus
          value={search}
          placeholder="按名称或别名筛选"
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <div className="chapter-link-options">
        {filtered.length === 0 ? <p className="threads-list-empty">没有符合的人物或生物</p> : null}
        {filtered.map((character) => (
          <button
            key={character.id}
            type="button"
            className="settings-character-option"
            onClick={() => onPick(character.id)}
          >
            {character.name}
            <small>{SETTING_TYPE_META[character.type].label}</small>
          </button>
        ))}
      </div>
    </div>
  )
}

function codePointLength(value: string): number {
  return Array.from(value).length
}

function PaneEmpty({ children }: { children: string }) {
  return <p className="threads-list-empty">{children}</p>
}

export const SettingLibraryView = forwardRef<SettingLibraryViewHandle, SettingLibraryViewProps>(
  function SettingLibraryView({ workId, tree }, ref) {
    const [section, setSection] = useState<Section>('entities')
    const [entities, setEntities] = useState<SettingEntitySummary[]>([])
    const [relationships, setRelationships] = useState<CharacterRelationship[]>([])
    const [timeline, setTimeline] = useState<TimelineEvent[]>([])
    const [loading, setLoading] = useState(true)
    const [reloadKey, setReloadKey] = useState(0)
    const [listError, setListError] = useState<string | null>(null)

    const [search, setSearch] = useState('')
    const [typeFilter, setTypeFilter] = useState<'all' | SettingEntityType>('all')
    const [tagFilter, setTagFilter] = useState('all')

    const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null)
    const [entityCreating, setEntityCreating] = useState(false)
    const [entityForm, setEntityForm] = useState<EntityFormState | null>(null)
    const [entityBaseline, setEntityBaseline] = useState<EntityFormState | null>(null)
    /** 头像走独立通道，不参与表单脏检查。 */
    const [entityAvatarFile, setEntityAvatarFile] = useState<string | null>(null)

    const [selectedRelationshipId, setSelectedRelationshipId] = useState<string | null>(null)
    const [relationshipCreating, setRelationshipCreating] = useState(false)
    const [relationshipForm, setRelationshipForm] = useState<RelationshipFormState | null>(null)
    const [relationshipBaseline, setRelationshipBaseline] = useState<RelationshipFormState | null>(null)

    const [selectedTimelineId, setSelectedTimelineId] = useState<string | null>(null)
    const [timelineCreating, setTimelineCreating] = useState(false)
    const [timelineForm, setTimelineForm] = useState<TimelineFormState | null>(null)
    const [timelineBaseline, setTimelineBaseline] = useState<TimelineFormState | null>(null)

    const [saving, setSaving] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const [notice, setNotice] = useState<string | null>(null)
    const [formError, setFormError] = useState<string | null>(null)
    const [timelineError, setTimelineError] = useState<string | null>(null)
    const [pending, setPending] = useState<PendingAction>(null)
    const [deleteOpen, setDeleteOpen] = useState(false)

    const [chapterPickerOpen, setChapterPickerOpen] = useState(false)
    const [characterPicker, setCharacterPicker] = useState<'a' | 'b' | null>(null)
    const [draggingId, setDraggingId] = useState<string | null>(null)

    const chapters = useMemo(
      // 卷与章倒序：选择章节时最近写的排在前面，和筛选下拉的顺序一致。
      () =>
        [...tree.volumes].reverse().flatMap((volume) =>
          [...volume.chapters].reverse().map((chapter) => ({
            id: chapter.id,
            title: chapter.title,
            volumeId: volume.id,
            volumeTitle: volume.title,
          })),
        ),
      [tree],
    )
    const chapterById = useMemo(() => new Map(chapters.map((chapter) => [chapter.id, chapter])), [chapters])
    const characters = useMemo(
      () => entities.filter((entity) => canJoinRelationship(entity.type)),
      [entities],
    )
    const tags = useMemo(
      () => Array.from(new Set(entities.flatMap((entity) => entity.tags))).sort((a, b) => a.localeCompare(b, 'zh-CN')),
      [entities],
    )
    const filteredEntities = useMemo(() => {
      const query = search.trim().toLowerCase()
      return entities.filter((entity) => {
        if (typeFilter !== 'all' && entity.type !== typeFilter) return false
        if (tagFilter !== 'all' && !entity.tags.includes(tagFilter)) return false
        if (query.length === 0) return true
        return (
          entity.name.toLowerCase().includes(query) ||
          entity.aliases.some((alias) => alias.toLowerCase().includes(query))
        )
      })
    }, [entities, search, tagFilter, typeFilter])

    const dirty = useMemo(() => {
      if (section === 'entities') {
        return entityForm !== null && entityBaseline !== null && formSignature(entityForm) !== formSignature(entityBaseline)
      }
      if (section === 'relationships') {
        return (
          relationshipForm !== null &&
          relationshipBaseline !== null &&
          formSignature(relationshipForm) !== formSignature(relationshipBaseline)
        )
      }
      return timelineForm !== null && timelineBaseline !== null && formSignature(timelineForm) !== formSignature(timelineBaseline)
    }, [entityBaseline, entityForm, relationshipBaseline, relationshipForm, section, timelineBaseline, timelineForm])
    const dirtyRef = useRef(dirty)
    dirtyRef.current = dirty
    const saveRef = useRef<() => Promise<boolean>>(async () => true)
    const discardRef = useRef<() => void>(() => undefined)

    async function loadAll(): Promise<void> {
      setLoading(true)
      setListError(null)
      try {
        const [entityResult, relationshipResult, timelineResult] = await Promise.all([
          window.stardraft.settingLibrary.listEntities(workId),
          window.stardraft.settingLibrary.listRelationships(workId),
          window.stardraft.settingLibrary.listTimeline(workId),
        ])
        if (!entityResult.ok) throw entityResult.error
        if (!relationshipResult.ok) throw relationshipResult.error
        if (!timelineResult.ok) throw timelineResult.error
        setEntities(entityResult.data)
        setRelationships(relationshipResult.data)
        setTimeline(timelineResult.data)
      } catch (error) {
        setListError(error instanceof Error ? error.message : '设定库加载失败，请重试。')
      } finally {
        setLoading(false)
      }
    }

    useEffect(() => {
      void loadAll()
      // Refresh resets all transient forms when switching works.
      setSelectedEntityId(null)
      setEntityForm(null)
      setEntityBaseline(null)
      setEntityCreating(false)
      setSelectedRelationshipId(null)
      setRelationshipForm(null)
      setRelationshipBaseline(null)
      setRelationshipCreating(false)
      setSelectedTimelineId(null)
      setTimelineForm(null)
      setTimelineBaseline(null)
      setTimelineCreating(false)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [workId])

    useEffect(() => {
      if (reloadKey === 0) return
      void loadAll()
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reloadKey])

    const currentEntityRelationships = useMemo(() => {
      if (selectedEntityId === null) return 0
      return relationships.filter(
        (relationship) =>
          relationship.characterAId === selectedEntityId || relationship.characterBId === selectedEntityId,
      ).length
    }, [relationships, selectedEntityId])

    function clearMessages(): void {
      setNotice(null)
      setFormError(null)
      setTimelineError(null)
    }

    function discardCurrent(): void {
      if (section === 'entities') {
        setEntityForm(entityBaseline === null ? null : { ...entityBaseline, aliases: [...entityBaseline.aliases], tags: [...entityBaseline.tags], chapterIds: [...entityBaseline.chapterIds] })
      } else if (section === 'relationships') {
        setRelationshipForm(relationshipBaseline === null ? null : { ...relationshipBaseline })
      } else {
        setTimelineForm(timelineBaseline === null ? null : { ...timelineBaseline, chapterIds: [...timelineBaseline.chapterIds] })
      }
      clearMessages()
    }
    discardRef.current = discardCurrent

    async function applySelectEntity(id: string): Promise<void> {
      clearMessages()
      setChapterPickerOpen(false)
      setEntityCreating(false)
      const result = await window.stardraft.settingLibrary.getEntity(id)
      if (!result.ok) {
        setFormError(errorMessage(result.error))
        return
      }
      setSelectedEntityId(id)
      const next = entityFormFromDetail(result.data)
      setEntityForm(next)
      setEntityAvatarFile(result.data.avatarFile)
      setEntityBaseline({ ...next, aliases: [...next.aliases], tags: [...next.tags], chapterIds: [...next.chapterIds] })
    }

    function applyNewEntity(type: SettingEntityType | null = null): void {
      clearMessages()
      setChapterPickerOpen(false)
      if (type !== null) setSection('entities')
      setSelectedEntityId(null)
      setEntityCreating(true)
      const next = emptyEntityForm(type)
      setEntityForm(next)
      setEntityAvatarFile(null)
      setEntityBaseline(emptyEntityForm(type))
    }

    async function applySelectRelationship(id: string): Promise<void> {
      clearMessages()
      setCharacterPicker(null)
      const relationship = relationships.find((item) => item.id === id)
      if (relationship === undefined) return
      setRelationshipCreating(false)
      setSelectedRelationshipId(id)
      const next: RelationshipFormState = {
        characterAId: relationship.characterAId,
        characterBId: relationship.characterBId,
        name: relationship.name,
        description: relationship.description,
      }
      setRelationshipForm(next)
      setRelationshipBaseline({ ...next })
    }

    function applyNewRelationship(): void {
      clearMessages()
      setCharacterPicker(null)
      setSelectedRelationshipId(null)
      setRelationshipCreating(true)
      const next = blankRelationshipForm()
      setRelationshipForm(next)
      setRelationshipBaseline(blankRelationshipForm())
    }

    function applySelectTimeline(id: string): void {
      clearMessages()
      setChapterPickerOpen(false)
      const event = timeline.find((item) => item.id === id)
      if (event === undefined) return
      setTimelineCreating(false)
      setSelectedTimelineId(id)
      const next: TimelineFormState = {
        title: event.title,
        timeLabel: event.timeLabel,
        description: event.description,
        chapterIds: event.chapterIds,
      }
      setTimelineForm(next)
      setTimelineBaseline({ ...next, chapterIds: [...next.chapterIds] })
    }

    function applyNewTimeline(): void {
      clearMessages()
      setChapterPickerOpen(false)
      setSelectedTimelineId(null)
      setTimelineCreating(true)
      const next = blankTimelineForm()
      setTimelineForm(next)
      setTimelineBaseline(blankTimelineForm())
    }

    function runOrGuard(action: Exclude<PendingAction, null>): void {
      if (dirtyRef.current) {
        setPending(action)
        return
      }
      if (action.kind === 'section') setSection(action.section)
      else if (action.kind === 'openEntity') {
        setSection('entities')
        void applySelectEntity(action.id)
      }
      else if (action.kind === 'selectEntity') void applySelectEntity(action.id)
      else if (action.kind === 'newEntity') applyNewEntity(action.type ?? null)
      else if (action.kind === 'selectRelationship') void applySelectRelationship(action.id)
      else if (action.kind === 'newRelationship') applyNewRelationship()
      else if (action.kind === 'selectTimeline') applySelectTimeline(action.id)
      else applyNewTimeline()
    }

    function confirmPending(): void {
      const action = pending
      setPending(null)
      if (action === null) return
      discardCurrent()
      if (action.kind === 'section') setSection(action.section)
      else if (action.kind === 'openEntity') {
        setSection('entities')
        void applySelectEntity(action.id)
      }
      else if (action.kind === 'selectEntity') void applySelectEntity(action.id)
      else if (action.kind === 'newEntity') applyNewEntity(action.type ?? null)
      else if (action.kind === 'selectRelationship') void applySelectRelationship(action.id)
      else if (action.kind === 'newRelationship') applyNewRelationship()
      else if (action.kind === 'selectTimeline') applySelectTimeline(action.id)
      else applyNewTimeline()
    }

    async function saveEntity(): Promise<boolean> {
      if (entityForm === null) return true
      if (!dirtyRef.current) return true
      if (entityForm.type === null) {
        setFormError('请选择实体类型')
        return false
      }
      setSaving(true)
      setFormError(null)
      setNotice(null)
      try {
        const result = entityCreating
          ? await window.stardraft.settingLibrary.createEntity({
              workId,
              type: entityForm.type,
              name: entityForm.name,
              aliases: entityForm.aliases,
              tags: entityForm.tags,
              summary: entityForm.summary,
              details: entityForm.details,
              chapterIds: entityForm.chapterIds,
            })
          : selectedEntityId === null
            ? null
            : await window.stardraft.settingLibrary.updateEntity({
                entityId: selectedEntityId,
                type: entityForm.type,
                name: entityForm.name,
                aliases: entityForm.aliases,
                tags: entityForm.tags,
                summary: entityForm.summary,
                details: entityForm.details,
                chapterIds: entityForm.chapterIds,
              })
        if (result === null) return false
        if (!result.ok) {
          setFormError(`保存失败：${errorMessage(result.error)}`)
          return false
        }
        setSelectedEntityId(result.data.id)
        setEntityCreating(false)
        const next = entityFormFromDetail(result.data)
        setEntityForm(next)
        setEntityAvatarFile(result.data.avatarFile)
        setEntityBaseline({ ...next, aliases: [...next.aliases], tags: [...next.tags], chapterIds: [...next.chapterIds] })
        setNotice('已保存')
        await loadAll()
        return true
      } finally {
        setSaving(false)
      }
    }

    async function uploadEntityAvatar(): Promise<void> {
      if (selectedEntityId === null) return
      setSaving(true)
      setFormError(null)
      setNotice(null)
      try {
        const result = await window.stardraft.settingLibrary.uploadAvatar(selectedEntityId)
        if (!result.ok) {
          setFormError(`头像上传失败：${errorMessage(result.error)}`)
          return
        }
        if (result.data === null) return
        setEntityAvatarFile(result.data.avatarFile)
        setNotice('头像已更新')
        await loadAll()
      } finally {
        setSaving(false)
      }
    }

    async function removeEntityAvatar(): Promise<void> {
      if (selectedEntityId === null) return
      setSaving(true)
      setFormError(null)
      setNotice(null)
      try {
        const result = await window.stardraft.settingLibrary.clearAvatar(selectedEntityId)
        if (!result.ok) {
          setFormError(`移除头像失败：${errorMessage(result.error)}`)
          return
        }
        setEntityAvatarFile(result.data.avatarFile)
        setNotice('头像已移除')
        await loadAll()
      } finally {
        setSaving(false)
      }
    }

    async function saveRelationship(): Promise<boolean> {
      if (relationshipForm === null) return true
      if (!dirtyRef.current) return true
      setSaving(true)
      setFormError(null)
      setNotice(null)
      try {
        const result = relationshipCreating
          ? await window.stardraft.settingLibrary.createRelationship({
              workId,
              characterAId: relationshipForm.characterAId,
              characterBId: relationshipForm.characterBId,
              name: relationshipForm.name,
              description: relationshipForm.description,
            })
          : selectedRelationshipId === null
            ? null
            : await window.stardraft.settingLibrary.updateRelationship({
                relationshipId: selectedRelationshipId,
                characterAId: relationshipForm.characterAId,
                characterBId: relationshipForm.characterBId,
                name: relationshipForm.name,
                description: relationshipForm.description,
              })
        if (result === null) return false
        if (!result.ok) {
          setFormError(`保存失败：${errorMessage(result.error)}`)
          return false
        }
        const next: RelationshipFormState = {
          characterAId: result.data.characterAId,
          characterBId: result.data.characterBId,
          name: result.data.name,
          description: result.data.description,
        }
        setRelationshipCreating(false)
        setSelectedRelationshipId(result.data.id)
        setRelationshipForm(next)
        setRelationshipBaseline({ ...next })
        setNotice('已保存')
        await loadAll()
        return true
      } finally {
        setSaving(false)
      }
    }

    async function saveTimeline(): Promise<boolean> {
      if (timelineForm === null) return true
      if (!dirtyRef.current) return true
      setSaving(true)
      setFormError(null)
      setNotice(null)
      try {
        const result = timelineCreating
          ? await window.stardraft.settingLibrary.createTimelineEvent({
              workId,
              title: timelineForm.title,
              timeLabel: timelineForm.timeLabel,
              description: timelineForm.description,
              chapterIds: timelineForm.chapterIds,
            })
          : selectedTimelineId === null
            ? null
            : await window.stardraft.settingLibrary.updateTimelineEvent({
                eventId: selectedTimelineId,
                title: timelineForm.title,
                timeLabel: timelineForm.timeLabel,
                description: timelineForm.description,
                chapterIds: timelineForm.chapterIds,
              })
        if (result === null) return false
        if (!result.ok) {
          setFormError(`保存失败：${errorMessage(result.error)}`)
          return false
        }
        setTimelineCreating(false)
        setSelectedTimelineId(result.data.id)
        const next: TimelineFormState = {
          title: result.data.title,
          timeLabel: result.data.timeLabel,
          description: result.data.description,
          chapterIds: result.data.chapterIds,
        }
        setTimelineForm(next)
        setTimelineBaseline({ ...next, chapterIds: [...next.chapterIds] })
        setNotice('已保存')
        await loadAll()
        return true
      } finally {
        setSaving(false)
      }
    }

    async function saveCurrent(): Promise<boolean> {
      if (saving) return false
      if (section === 'entities') return saveEntity()
      if (section === 'relationships') return saveRelationship()
      return saveTimeline()
    }
    saveRef.current = saveCurrent

    useImperativeHandle(
      ref,
      () => ({
        hasDirty: () => dirtyRef.current,
        saveCurrent: () => saveRef.current(),
        discardCurrent: () => discardRef.current(),
        reload: () => {
          setReloadKey((value) => value + 1)
        },
      }),
      [],
    )

    async function deleteCurrent(): Promise<void> {
      if (deleting) return
      setDeleting(true)
      try {
        let result
        if (section === 'entities' && selectedEntityId !== null) {
          result = await window.stardraft.settingLibrary.deleteEntity(selectedEntityId)
        } else if (section === 'relationships' && selectedRelationshipId !== null) {
          result = await window.stardraft.settingLibrary.deleteRelationship(selectedRelationshipId)
        } else if (section === 'timeline' && selectedTimelineId !== null) {
          result = await window.stardraft.settingLibrary.deleteTimelineEvent(selectedTimelineId)
        } else {
          result = null
        }
        if (result === null) return
        if (!result.ok) {
          setFormError(errorMessage(result.error))
          return
        }
        setDeleteOpen(false)
        if (section === 'entities') {
          setSelectedEntityId(null)
          setEntityForm(null)
          setEntityBaseline(null)
          setEntityCreating(false)
        } else if (section === 'relationships') {
          setSelectedRelationshipId(null)
          setRelationshipForm(null)
          setRelationshipBaseline(null)
          setRelationshipCreating(false)
        } else {
          setSelectedTimelineId(null)
          setTimelineForm(null)
          setTimelineBaseline(null)
          setTimelineCreating(false)
        }
        await loadAll()
        setNotice('已删除')
      } finally {
        setDeleting(false)
      }
    }

    async function moveTimeline(id: string, direction: -1 | 1): Promise<void> {
      if (saving) return
      const index = timeline.findIndex((event) => event.id === id)
      const target = index + direction
      if (index < 0 || target < 0 || target >= timeline.length) return
      const ids = timeline.map((event) => event.id)
      ;[ids[index], ids[target]] = [ids[target]!, ids[index]!]
      await reorder(ids)
    }

    async function reorder(ids: string[]): Promise<void> {
      setTimelineError(null)
      const result = await window.stardraft.settingLibrary.reorderTimelineEvents(workId, ids)
      if (!result.ok) {
        setTimelineError(`时间线顺序保存失败，已恢复原顺序。${result.error.message}`)
        return
      }
      setTimeline(result.data)
    }

    async function dropOn(targetId: string): Promise<void> {
      if (draggingId === null || draggingId === targetId) {
        setDraggingId(null)
        return
      }
      const ids = timeline.map((event) => event.id)
      const from = ids.indexOf(draggingId)
      const to = ids.indexOf(targetId)
      setDraggingId(null)
      if (from < 0 || to < 0) return
      ids.splice(to, 0, ids.splice(from, 1)[0]!)
      await reorder(ids)
    }

    function requestDelete(): void {
      if (selectedEntityId === null && selectedRelationshipId === null && selectedTimelineId === null) return
      setDeleteOpen(true)
    }

    function renderEntityForm(): ReactElement {
      if (entityForm === null) {
        return (
          <div className="threads-empty">
            <PaneEmpty>{entities.length === 0 ? '尚未创建设定实体' : '从左侧选择实体，或新建一个'}</PaneEmpty>
            <button type="button" className="btn btn-primary" onClick={() => applyNewEntity()}>
              <Plus size={14} /> 新建实体
            </button>
          </div>
        )
      }
      return (
        <div className="threads-form">
          <div className="threads-form-heading">
            <div>
              <h2>{entityCreating ? '新建设定实体' : (entityForm.name || '设定实体')}</h2>
              {notice !== null ? <p className="threads-saved-notice" role="status">{notice}</p> : null}
            </div>
            {!entityCreating ? (
              <div className="threads-form-heading-actions">
                <button type="button" className="btn btn-ghost btn-small btn-text-danger" onClick={requestDelete}>
                  <Trash2 size={14} /> 删除实体
                </button>
              </div>
            ) : null}
          </div>
          {formError !== null ? <p className="inline-error" role="alert">{formError}</p> : null}
          <fieldset className="threads-form-field" disabled={saving}>
            <legend>类型</legend>
            <div className="settings-type-row" role="radiogroup" aria-label="实体类型">
              {SETTING_TYPE_ORDER.map((type) => {
                const { label, Icon } = SETTING_TYPE_META[type]
                const active = entityForm.type === type
                return (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`settings-type-option${active ? ' settings-type-option-active' : ''}`}
                    onClick={() => setEntityForm({ ...entityForm, type })}
                  >
                    <Icon size={15} strokeWidth={1.5} aria-hidden="true" /> {label}
                  </button>
                )
              })}
            </div>
            {!entityCreating &&
            entityForm.type !== null &&
            !canJoinRelationship(entityForm.type) &&
            currentEntityRelationships > 0 ? (
              <p className="inline-error" role="alert">
                这个实体已参与 {currentEntityRelationships} 条角色关系，改成非人物 / 生物分类前需要先在角色关系里删除这些关系。
              </p>
            ) : null}
          </fieldset>
          <div className="threads-form-field">
            <span>头像</span>
            <div className="settings-avatar-row">
              <div className="settings-avatar-preview" aria-hidden={entityAvatarFile === null}>
                {entityAvatarFile === null ? (
                  <span>无</span>
                ) : (
                  <img src={avatarUrl(entityAvatarFile)} alt="" />
                )}
              </div>
              <div className="settings-avatar-actions">
                <div className="settings-avatar-buttons">
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    disabled={saving || entityCreating || selectedEntityId === null}
                    onClick={() => void uploadEntityAvatar()}
                  >
                    {entityAvatarFile === null ? '上传头像' : '更换头像'}
                  </button>
                  {entityAvatarFile !== null ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-small btn-text-danger"
                      disabled={saving}
                      onClick={() => void removeEntityAvatar()}
                    >
                      移除
                    </button>
                  ) : null}
                </div>
                <p className="settings-avatar-hint">
                  {entityCreating
                    ? '先保存实体，再给它上传头像'
                    : '支持 PNG / JPG / WEBP / BMP，原图不超过 5 MB，会自动裁成 256×256 方图'}
                </p>
              </div>
            </div>
          </div>
          <label className="threads-form-field">
            <span>名称</span>
            <input
              aria-label="名称"
              type="text"
              maxLength={100}
              value={entityForm.name}
              disabled={saving}
              onChange={(event) => setEntityForm({ ...entityForm, name: event.target.value })}
            />
          </label>
          <div className="threads-form-field">
            <span>别名</span>
            <ChipInput
              label="别名"
              values={entityForm.aliases}
              maxLength={100}
              maxCount={20}
              placeholder="输入别名，支持 / 、 空格 自动分词"
              disabled={saving}
              onChange={(aliases) => setEntityForm({ ...entityForm, aliases })}
            />
          </div>
          <div className="threads-form-field">
            <span>标签</span>
            <ChipInput
              label="标签"
              values={entityForm.tags}
              maxLength={20}
              maxCount={20}
              placeholder="输入标签，支持 / 、 空格 自动分词"
              disabled={saving}
              onChange={(tags) => setEntityForm({ ...entityForm, tags })}
            />
          </div>
          <div className="threads-form-field">
            <div className="threads-field-label-row">
              <span>摘要</span>
              <MarkdownPreviewButton source={entityForm.summary} title="摘要" />
            </div>
            <textarea
              aria-label="摘要"
              rows={3}
              value={entityForm.summary}
              disabled={saving}
              onChange={(event) => setEntityForm({ ...entityForm, summary: event.target.value })}
            />
          </div>
          <div className="threads-form-field">
            <div className="threads-field-label-row">
              <span>详细描述</span>
              <MarkdownPreviewButton source={entityForm.details} title="详细描述" />
            </div>
            <textarea
              aria-label="详细描述"
              rows={8}
              value={entityForm.details}
              disabled={saving}
              onChange={(event) => setEntityForm({ ...entityForm, details: event.target.value })}
            />
          </div>
          <div className="threads-form-field">
            <div className="threads-field-label-row">
              <span>出场章节</span>
              <button
                type="button"
                className="btn btn-ghost btn-small"
                disabled={saving}
                aria-expanded={chapterPickerOpen}
                onClick={() => setChapterPickerOpen((value) => !value)}
              >
                <Plus size={14} /> 选择章节
              </button>
            </div>
            <div className="threads-chapter-chips">
              {entityForm.chapterIds.length === 0 ? (
                <span className="threads-no-chapters">尚未关联章节</span>
              ) : (
                entityForm.chapterIds.map((chapterId) => {
                  const chapter = chapterById.get(chapterId)
                  return (
                    <span key={chapterId} className="thread-chip">
                      {chapter?.title ?? '未知章节'}
                      <button
                        type="button"
                        className="thread-chip-remove"
                        aria-label={`移除章节：${chapter?.title ?? chapterId}`}
                        disabled={saving}
                        onClick={() => setEntityForm({ ...entityForm, chapterIds: entityForm.chapterIds.filter((id) => id !== chapterId) })}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  )
                })
              )}
            </div>
            {chapterPickerOpen ? (
              <ChapterPicker
                chapters={chapters}
                selected={entityForm.chapterIds}
                dialogLabel="选择出场章节"
                onChange={(chapterIds) => setEntityForm({ ...entityForm, chapterIds })}
                onDone={() => setChapterPickerOpen(false)}
              />
            ) : null}
          </div>
          <div className="settings-form-actions">
            <span>{dirty ? '有未保存修改' : '已保存'}</span>
            <div>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={saving || !dirty}
                onClick={discardCurrent}
              >
                取消
              </button>
              <button type="button" className="btn btn-primary" disabled={saving || !dirty} onClick={() => void saveEntity()}>
                {saving ? '保存中…' : '保存实体'}
              </button>
            </div>
          </div>
        </div>
      )
    }

    function renderRelationshipForm(): ReactElement {
      if (relationshipForm === null) {
        return (
          <div className="threads-empty">
            <PaneEmpty>{relationships.length === 0 ? '还没有角色关系' : '从左侧选择关系，或新建一条'}</PaneEmpty>
            <button type="button" className="btn btn-primary" disabled={characters.length < 2} onClick={() => applyNewRelationship()}>
              <Plus size={14} /> 新建关系
            </button>
            {characters.length < 2 ? (
              <div className="settings-help">
                <p>需要至少两个人物或生物实体才能建立关系</p>
                <button type="button" className="btn btn-secondary" onClick={() => runOrGuard({ kind: 'newEntity', type: 'character' })}>
                  新建人物实体
                </button>
              </div>
            ) : null}
          </div>
        )
      }
      const pickCharacter = (which: 'a' | 'b', id: string): void => {
        setRelationshipForm({
          ...relationshipForm,
          [which === 'a' ? 'characterAId' : 'characterBId']: id,
        })
        setCharacterPicker(null)
      }
      const selectedName = (id: string): string => characters.find((character) => character.id === id)?.name ?? '选择人物'
      return (
        <div className="threads-form">
          <div className="threads-form-heading">
            <div>
              <h2>{relationshipCreating ? '新建角色关系' : '角色关系'}</h2>
              {notice !== null ? <p className="threads-saved-notice" role="status">{notice}</p> : null}
            </div>
            {!relationshipCreating ? (
              <button type="button" className="btn btn-ghost btn-small btn-text-danger" onClick={requestDelete}>
                <Trash2 size={14} /> 删除关系
              </button>
            ) : null}
          </div>
          {formError !== null ? <p className="inline-error" role="alert">{formError}</p> : null}
          <div className="threads-form-grid">
            {(['a', 'b'] as const).map((which) => (
              <div className="threads-form-field" key={which}>
                <span>{which === 'a' ? '人物 A' : '人物 B'}</span>
                <button
                  type="button"
                  className="btn btn-secondary settings-picker-button"
                  aria-label={which === 'a' ? '人物 A' : '人物 B'}
                  aria-expanded={characterPicker === which}
                  disabled={saving}
                  onClick={() => setCharacterPicker(characterPicker === which ? null : which)}
                >
                  {selectedName(which === 'a' ? relationshipForm.characterAId : relationshipForm.characterBId)}
                </button>
                {characterPicker === which ? (
                  <CharacterPicker characters={characters} onPick={(id) => pickCharacter(which, id)} />
                ) : null}
              </div>
            ))}
          </div>
          <label className="threads-form-field">
            <span>关系名称</span>
            <input
              aria-label="关系名称"
              type="text"
              maxLength={100}
              value={relationshipForm.name}
              disabled={saving}
              onChange={(event) => setRelationshipForm({ ...relationshipForm, name: event.target.value })}
            />
          </label>
          <div className="threads-form-field">
            <div className="threads-field-label-row">
              <span>关系说明</span>
              <MarkdownPreviewButton source={relationshipForm.description} title="关系说明" />
            </div>
            <textarea
              aria-label="关系说明"
              rows={5}
              value={relationshipForm.description}
              disabled={saving}
              onChange={(event) => setRelationshipForm({ ...relationshipForm, description: event.target.value })}
            />
          </div>
          <p className="settings-help">关系是无向记录；同一对人物或生物可以保存多条不同名称的关系。</p>
          <div className="settings-form-actions">
            <span>{dirty ? '有未保存修改' : '已保存'}</span>
            <div>
              <button type="button" className="btn btn-secondary" disabled={saving || !dirty} onClick={discardCurrent}>
                取消
              </button>
              <button type="button" className="btn btn-primary" disabled={saving || !dirty} onClick={() => void saveRelationship()}>
                {saving ? '保存中…' : '保存关系'}
              </button>
            </div>
          </div>
        </div>
      )
    }

    function renderTimelineForm(): ReactElement {
      if (timelineForm === null) {
        return (
          <div className="threads-empty">
            <PaneEmpty>{timeline.length === 0 ? '时间线还没有事件' : '从左侧选择时间线事件，或新建一个'}</PaneEmpty>
            <button type="button" className="btn btn-primary" onClick={() => applyNewTimeline()}>
              <Plus size={14} /> 新建事件
            </button>
          </div>
        )
      }
      const index = timeline.findIndex((event) => event.id === selectedTimelineId)
      return (
        <div className="threads-form">
          <div className="threads-form-heading">
            <div>
              <h2>{timelineCreating ? '新建时间线事件' : '编辑时间线事件'}</h2>
              {notice !== null ? <p className="threads-saved-notice" role="status">{notice}</p> : null}
            </div>
            {!timelineCreating ? (
              <div className="settings-heading-actions">
                <button type="button" className="btn btn-ghost btn-small" disabled={index <= 0 || saving} aria-label="上移事件" onClick={() => selectedTimelineId !== null && void moveTimeline(selectedTimelineId, -1)}>
                  <ArrowUp size={14} /> 上移
                </button>
                <button type="button" className="btn btn-ghost btn-small" disabled={index < 0 || index >= timeline.length - 1 || saving} aria-label="下移事件" onClick={() => selectedTimelineId !== null && void moveTimeline(selectedTimelineId, 1)}>
                  <ArrowDown size={14} /> 下移
                </button>
                <button type="button" className="btn btn-ghost btn-small btn-text-danger" onClick={requestDelete}>
                  <Trash2 size={14} /> 删除事件
                </button>
              </div>
            ) : null}
          </div>
          {formError !== null ? <p className="inline-error" role="alert">{formError}</p> : null}
          <label className="threads-form-field">
            <span>事件标题</span>
            <input aria-label="事件标题" type="text" maxLength={100} value={timelineForm.title} disabled={saving} onChange={(event) => setTimelineForm({ ...timelineForm, title: event.target.value })} />
          </label>
          <label className="threads-form-field">
            <span>时间标签</span>
            <input aria-label="时间标签" type="text" maxLength={50} value={timelineForm.timeLabel} disabled={saving} onChange={(event) => setTimelineForm({ ...timelineForm, timeLabel: event.target.value })} />
            <span className="settings-field-hint">仅作为文本显示，不会自动解析日期或改变排序。</span>
          </label>
          <div className="threads-form-field">
            <div className="threads-field-label-row">
              <span>描述</span>
              <MarkdownPreviewButton source={timelineForm.description} title="事件描述" />
            </div>
            <textarea
              aria-label="事件描述"
              rows={6}
              value={timelineForm.description}
              disabled={saving}
              onChange={(event) => setTimelineForm({ ...timelineForm, description: event.target.value })}
            />
          </div>
          <div className="threads-form-field">
            <div className="threads-field-label-row">
              <span>关联章节</span>
              <button type="button" className="btn btn-ghost btn-small" disabled={saving} aria-expanded={chapterPickerOpen} onClick={() => setChapterPickerOpen((value) => !value)}>
                <Plus size={14} /> 选择章节
              </button>
            </div>
            <div className="threads-chapter-chips">
              {timelineForm.chapterIds.length === 0 ? (
                <span className="threads-no-chapters">尚未关联章节</span>
              ) : (
                timelineForm.chapterIds.map((chapterId) => {
                  const chapter = chapterById.get(chapterId)
                  return (
                    <span key={chapterId} className="thread-chip">
                      {chapter?.title ?? '未知章节'}
                      <button type="button" className="thread-chip-remove" aria-label={`移除章节：${chapter?.title ?? chapterId}`} disabled={saving} onClick={() => setTimelineForm({ ...timelineForm, chapterIds: timelineForm.chapterIds.filter((id) => id !== chapterId) })}>
                        <X size={12} />
                      </button>
                    </span>
                  )
                })
              )}
            </div>
            {chapterPickerOpen ? (
              <ChapterPicker chapters={chapters} selected={timelineForm.chapterIds} dialogLabel="选择关联章节" onChange={(chapterIds) => setTimelineForm({ ...timelineForm, chapterIds })} onDone={() => setChapterPickerOpen(false)} />
            ) : null}
          </div>
          <div className="settings-form-actions">
            <span>{dirty ? '有未保存修改' : '已保存'}</span>
            <div>
              <button type="button" className="btn btn-secondary" disabled={saving || !dirty} onClick={discardCurrent}>取消</button>
              <button type="button" className="btn btn-primary" disabled={saving || !dirty} onClick={() => void saveTimeline()}>{saving ? '保存中…' : '保存事件'}</button>
            </div>
          </div>
        </div>
      )
    }

    return (
      <div className="threads-view settings-view">
        <div className="threads-view-header">
          <div>
            <h1>设定</h1>
            <p>整理人物、地点与世界观，并让它们与章节保持联系。</p>
          </div>
        </div>
        <div className="settings-toolbar">
          <div className="setting-library-tabs" role="tablist" aria-label="设定分区" data-tour="setting-people">
            {([
              ['entities', '设定实体'],
              ['relationships', '角色关系'],
              ['timeline', '时间线'],
              ['graph', '关系图谱'],
            ] as const).map(([value, label]) => (
              <button key={value} type="button" role="tab" aria-selected={section === value} className={`setting-library-tab${section === value ? ' setting-library-tab-active' : ''}`} disabled={saving} onClick={() => runOrGuard({ kind: 'section', section: value })}>
                {label}
              </button>
            ))}
          </div>
          {section === 'entities' ? (
            <button type="button" className="btn btn-primary" disabled={saving} onClick={() => runOrGuard({ kind: 'newEntity' })}><Plus size={14} /> 新建实体</button>
          ) : section === 'relationships' ? (
            <button type="button" className="btn btn-primary" disabled={saving || characters.length < 2} onClick={() => runOrGuard({ kind: 'newRelationship' })}><Plus size={14} /> 新建关系</button>
          ) : section === 'timeline' ? (
            <button type="button" className="btn btn-primary" disabled={saving} onClick={() => runOrGuard({ kind: 'newTimeline' })}><Plus size={14} /> 新建事件</button>
          ) : null}
        </div>
        {listError !== null ? <div className="inline-error" role="alert"><span>{listError}</span><button type="button" className="btn btn-ghost btn-small" onClick={() => void loadAll()}>重试</button></div> : null}
        {timelineError !== null ? <div className="inline-error" role="alert"><span>{timelineError}</span><button type="button" className="inline-dismiss" aria-label="关闭时间线错误提示" onClick={() => setTimelineError(null)}><X size={15} /></button></div> : null}
        {loading ? <p className="threads-list-empty">正在加载设定…</p> : (
          <div className={`threads-panes${section === 'graph' ? ' threads-panes-graph' : ''}`}>
            {section === 'entities' ? (
              <>
                <aside className="threads-list-pane" aria-label="设定实体列表">
                  <div className="settings-filters">
                    <div className="chapter-link-search"><Search size={15} aria-hidden="true" /><input aria-label="筛选名称或别名" value={search} placeholder="筛选名称或别名" onChange={(event) => setSearch(event.target.value)} /></div>
                    <div className="settings-filter-row">
                      <select aria-label="筛选类型" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as 'all' | SettingEntityType)}>
                        <option value="all">全部类型</option>
                        {SETTING_TYPE_ORDER.map((type) => <option key={type} value={type}>{SETTING_TYPE_META[type].label}</option>)}
                      </select>
                      <select aria-label="筛选标签" value={tagFilter} onChange={(event) => setTagFilter(event.target.value)}>
                        <option value="all">全部标签</option>
                        {tags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
                      </select>
                      {search.length > 0 || typeFilter !== 'all' || tagFilter !== 'all' ? <button type="button" className="btn btn-ghost btn-small" onClick={() => { setSearch(''); setTypeFilter('all'); setTagFilter('all') }}>清除筛选</button> : null}
                    </div>
                    <span className="threads-count">共 {filteredEntities.length} 个实体</span>
                  </div>
                  {filteredEntities.length === 0 ? (
                    <PaneEmpty>{entities.length === 0 ? '尚未创建设定实体' : '没有符合筛选的实体'}</PaneEmpty>
                  ) : (
                    <div className="threads-list" role="list">
                      {filteredEntities.map((entity) => {
                        const { label, Icon } = SETTING_TYPE_META[entity.type]
                        return (
                          <button key={entity.id} type="button" role="listitem" className={`threads-list-item settings-entity-item${selectedEntityId === entity.id ? ' threads-list-item-active' : ''}`} onClick={() => runOrGuard({ kind: 'selectEntity', id: entity.id })}>
                            <span className="settings-entity-top">
                              {entity.avatarFile === null ? null : (
                                <img className="settings-entity-avatar" src={avatarUrl(entity.avatarFile)} alt="" />
                              )}
                              <span className="settings-type-badge"><Icon size={14} strokeWidth={1.5} /> {label}</span>
                              <span className="threads-list-name">{entity.name}</span>
                            </span>
                            {entity.summary.length > 0 ? <span className="threads-list-meta">{entity.summary}</span> : null}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </aside>
                <section className="threads-form-pane" aria-label="设定实体详情">
                  {renderEntityForm()}
                </section>
              </>
            ) : null}
            {section === 'relationships' ? (
              <>
                <aside className="threads-list-pane" aria-label="角色关系列表">
                  <div className="settings-filters"><span className="threads-count">共 {relationships.length} 条关系</span></div>
                  {relationships.length === 0 ? <PaneEmpty>还没有角色关系</PaneEmpty> : (
                    <div className="threads-list" role="list">
                      {relationships.map((relationship) => (
                        <button key={relationship.id} type="button" role="listitem" className={`threads-list-item settings-relationship-item${selectedRelationshipId === relationship.id ? ' threads-list-item-active' : ''}`} onClick={() => runOrGuard({ kind: 'selectRelationship', id: relationship.id })}>
                          <span className="threads-list-name">{relationship.name}</span>
                          <span className="threads-list-meta">{relationship.characterAName} — {relationship.characterBName}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </aside>
                <section className="threads-form-pane" aria-label="角色关系详情">{renderRelationshipForm()}</section>
              </>
            ) : null}
            {section === 'timeline' ? (
              <>
                <aside className="threads-list-pane" aria-label="时间线列表">
                  <div className="settings-filters"><span className="threads-count">共 {timeline.length} 个事件</span></div>
                  {timeline.length === 0 ? <PaneEmpty>时间线还没有事件</PaneEmpty> : (
                    <div className="threads-list" role="list">
                      {timeline.map((event) => (
                        <div key={event.id} role="listitem" className={`settings-timeline-row${selectedTimelineId === event.id ? ' threads-list-item-active' : ''}`} draggable onDragStart={(dragEvent) => { setDraggingId(event.id); dragEvent.dataTransfer.effectAllowed = 'move' }} onDragEnd={() => setDraggingId(null)} onDragOver={(dragEvent) => dragEvent.preventDefault()} onDrop={(dragEvent) => { dragEvent.preventDefault(); void dropOn(event.id) }}>
                          <button type="button" className="settings-timeline-main" onClick={() => runOrGuard({ kind: 'selectTimeline', id: event.id })}>
                            <GripVertical size={14} strokeWidth={1.5} aria-hidden="true" className="settings-drag-handle" />
                            <span className="settings-timeline-copy"><span className="settings-entity-top"><span className="settings-time-label">{event.timeLabel || '未标时间'}</span></span><span className="threads-list-name">{event.title}</span><span className="threads-list-meta">{event.chapterIds.length === 0 ? '未关联章节' : `关联 ${event.chapterIds.length} 章`}</span></span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </aside>
                <section className="threads-form-pane" aria-label="时间线事件详情">{renderTimelineForm()}</section>
              </>
            ) : null}
            {section === 'graph' ? (
              <SettingGraphView
                characters={characters}
                relationships={relationships}
                onOpenEntity={(entityId) => runOrGuard({ kind: 'openEntity', id: entityId })}
                onCreateEntity={() => runOrGuard({ kind: 'newEntity', type: 'character' })}
                onGoRelationships={() => runOrGuard({ kind: 'section', section: 'relationships' })}
              />
            ) : null}
          </div>
        )}

        <ConfirmDialog
          open={pending !== null}
          title="放弃未保存的修改？"
          confirmLabel="放弃修改"
          cancelLabel="继续编辑"
          onConfirm={confirmPending}
          onCancel={() => setPending(null)}
        >
          <p>当前表单的修改尚未保存。放弃后不会写入，且无法恢复。</p>
        </ConfirmDialog>

        <ConfirmDialog
          open={deleteOpen}
          title={section === 'entities' ? '删除这个设定实体？' : section === 'relationships' ? '删除这条角色关系？' : '删除这个时间线事件？'}
          confirmLabel={section === 'entities' ? '删除实体' : section === 'relationships' ? '删除关系' : '删除事件'}
          busy={deleting}
          onConfirm={() => void deleteCurrent()}
          onCancel={() => setDeleteOpen(false)}
        >
          {section === 'entities' && entityForm !== null ? (
            <p>将删除「{entityForm.name}」及其 {currentEntityRelationships} 条角色关系、{entityForm.chapterIds.length} 个章节关联。章节与其他实体不受影响。此操作无法撤销，不进入回收站。</p>
          ) : section === 'relationships' && relationshipForm !== null ? (
            <p>将删除这条角色关系「{relationshipForm.name}」。两端的人物或生物、章节与其他关系不受影响。此操作无法撤销。</p>
          ) : (
            <p>将删除「{timelineForm?.title ?? ''}」及其 {timelineForm?.chapterIds.length ?? 0} 个章节关联。章节与设定实体不受影响。此操作无法撤销，不进入回收站。</p>
          )}
          {dirty ? <p>当前未保存的修改也会丢失。</p> : null}
        </ConfirmDialog>
      </div>
    )
  },
)
