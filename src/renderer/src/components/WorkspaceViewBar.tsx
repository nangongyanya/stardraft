import { BookOpenCheck, Feather, LayoutGrid, Library, ListChecks, NotebookPen, PenLine, Search, Waypoints } from 'lucide-react'

export type WorkspaceView = 'write' | 'cards' | 'outline' | 'threads' | 'settings' | 'storyBible' | 'coCreation'

interface WorkspaceViewBarProps {
  view: WorkspaceView
  disabled: boolean
  onSelect: (view: WorkspaceView) => void
  onOpenSearch: () => void
  onOpenPreflight: () => void
}

const TABS: Array<{ value: Exclude<WorkspaceView, 'write'>; label: string; Icon: typeof LayoutGrid }> = [
  { value: 'cards', label: '章节卡片', Icon: LayoutGrid },
  { value: 'outline', label: '作品大纲', Icon: NotebookPen },
  { value: 'threads', label: '情节线与伏笔', Icon: Waypoints },
  { value: 'settings', label: '设定', Icon: Library },
  { value: 'storyBible', label: '故事圣经', Icon: BookOpenCheck },
  { value: 'coCreation', label: '章节共创', Icon: Feather },
]

export function WorkspaceViewBar({ view, disabled, onSelect, onOpenSearch, onOpenPreflight }: WorkspaceViewBarProps) {
  return (
    <nav className="workspace-view-bar" aria-label="作品视图">
      <div className="workspace-view-tabs" role="tablist" aria-label="切换作品视图">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'write'}
          className={`workspace-view-tab${view === 'write' ? ' workspace-view-tab-active' : ''}`}
          disabled={disabled}
          onClick={() => onSelect('write')}
        >
          <PenLine size={15} strokeWidth={1.5} aria-hidden="true" /> 写作
        </button>
        {TABS.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={view === value}
            className={`workspace-view-tab${view === value ? ' workspace-view-tab-active' : ''}`}
            data-tour={
              value === 'storyBible'
                ? 'story-bible-entry'
                : value === 'coCreation'
                  ? 'chapter-creation-entry'
                  : undefined
            }
            disabled={disabled}
            onClick={() => onSelect(value)}
          >
            <Icon size={15} strokeWidth={1.5} aria-hidden="true" /> {label}
          </button>
        ))}
      </div>
      <div className="workspace-view-actions">
        <button type="button" className="btn btn-ghost workspace-preflight-button" disabled={disabled} onClick={onOpenPreflight}>
          <ListChecks size={15} strokeWidth={1.5} /> 发布前检查
        </button>
        <button type="button" className="btn btn-ghost workspace-search-button" disabled={disabled} onClick={onOpenSearch}>
          <Search size={15} strokeWidth={1.5} /> 搜索
        </button>
      </div>
    </nav>
  )
}
