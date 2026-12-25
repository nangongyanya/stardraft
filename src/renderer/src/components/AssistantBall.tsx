import { Sparkles } from 'lucide-react'

/**
 * 星尘助手的收起态入口：右下角的悬浮球（v2.0）。
 *
 * 不占布局宽度，所以收起时正文 / 书库都是整幅；点开才把侧栏插到右侧一列。
 * 层级取 `--z-popover`，窄窗抽屉的遮罩（`--z-scrim`）盖在它上面。
 */
export function AssistantBall({ onOpen }: { onOpen: () => void }): React.JSX.Element {
  return (
    <button
      type="button"
      className="agent-ball"
      aria-label="打开星尘助手"
      title="星尘助手：说一句话就能建作品、写章节"
      onClick={onOpen}
    >
      <Sparkles size={20} strokeWidth={1.6} aria-hidden="true" />
    </button>
  )
}
