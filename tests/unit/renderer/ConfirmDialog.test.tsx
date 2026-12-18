// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from '../../../src/renderer/src/components/ConfirmDialog'

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    class ResizeObserverStub {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    Object.defineProperty(globalThis, 'ResizeObserver', {
      writable: true,
      value: ResizeObserverStub,
    })
  }
})

afterEach(() => {
  cleanup()
})

describe('ConfirmDialog', () => {
  it('shows the title and description, and delegates cancel to the caller', async () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    const user = userEvent.setup()
    render(
      <ConfirmDialog
        open
        title="删除作品？"
        confirmLabel="删除作品"
        onCancel={onCancel}
        onConfirm={onConfirm}
      >
        <p>v0.1 没有回收站，删除后不可恢复。</p>
      </ConfirmDialog>,
    )

    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(screen.getByText('删除作品？')).toBeInTheDocument()
    expect(screen.getByText('v0.1 没有回收站，删除后不可恢复。')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '取消' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('invokes confirm without treating it as a cancel while busy disables both actions', async () => {
    const onCancel = vi.fn()
    const onConfirm = vi.fn()
    const user = userEvent.setup()
    const { rerender } = render(
      <ConfirmDialog
        open
        title="删除卷？"
        confirmLabel="删除卷"
        onCancel={onCancel}
        onConfirm={onConfirm}
      >
        <p>将同时删除该卷下的 1 个章节。</p>
      </ConfirmDialog>,
    )

    await user.click(screen.getByRole('button', { name: '删除卷' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onCancel).not.toHaveBeenCalled()

    rerender(
      <ConfirmDialog
        open
        busy
        title="删除卷？"
        confirmLabel="删除卷"
        onCancel={onCancel}
        onConfirm={onConfirm}
      >
        <p>将同时删除该卷下的 1 个章节。</p>
      </ConfirmDialog>,
    )
    expect(screen.getByRole('button', { name: '处理中…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '取消' })).toBeDisabled()
  })
})
