// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StardraftApi } from '@shared/api'
import type { WorkTree } from '@shared/types'
import { WorkFormDialog } from '../../../src/renderer/src/components/WorkFormDialog'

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

const createdTree: WorkTree = {
  work: {
    id: '00000000-0000-4000-8000-000000000001',
    title: '长夜行',
    genre: null,
    synopsis: '',
    targetWords: null,
    wordCount: 0,
    createdAt: 1,
    updatedAt: 1,
  },
  volumes: [],
  activeChapterId: null,
  workOutline: '',
}

describe('WorkFormDialog', () => {
  const create = vi.fn(async () => ({ ok: true as const, data: createdTree }))
  const update = vi.fn(async () => ({ ok: true as const, data: createdTree.work }))

  beforeEach(() => {
    create.mockClear()
    update.mockClear()
    Object.defineProperty(window, 'stardraft', {
      configurable: true,
      value: { works: { create, update } } as unknown as StardraftApi,
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('shows field errors, keeps the form open, and creates a normalized work after valid input', async () => {
    const onClose = vi.fn()
    const onCreated = vi.fn()
    const onUpdated = vi.fn()
    const user = userEvent.setup()
    render(
      <WorkFormDialog
        open
        mode="create"
        onClose={onClose}
        onCreated={onCreated}
        onUpdated={onUpdated}
      />,
    )

    await user.click(screen.getByRole('button', { name: '创建作品' }))
    expect(await screen.findByText('请输入书名')).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: '新建作品' })).toBeInTheDocument()
    expect(create).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('书名'), '  长夜行  ')
    await user.click(screen.getByRole('button', { name: '创建作品' }))
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(createdTree))
    expect(create).toHaveBeenCalledWith({
      title: '长夜行',
      genre: null,
      synopsis: '',
      targetWords: null,
    })
  })

  it('rejects a non-numeric target locally and fills it from an edited work', async () => {
    const user = userEvent.setup()
    const onUpdated = vi.fn()
    render(
      <WorkFormDialog
        open
        mode="edit"
        work={createdTree.work}
        onClose={vi.fn()}
        onCreated={vi.fn()}
        onUpdated={onUpdated}
      />,
    )

    await user.clear(screen.getByLabelText('目标字数'))
    await user.type(screen.getByLabelText('目标字数'), 'abc')
    await user.click(screen.getByRole('button', { name: '保存修改' }))
    expect(await screen.findByText('目标字数需为正整数，或留空')).toBeInTheDocument()
    expect(update).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('目标字数'))
    await user.type(screen.getByLabelText('目标字数'), '200000')
    await user.click(screen.getByRole('button', { name: '保存修改' }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(createdTree.work))
    expect(update).toHaveBeenCalledWith(createdTree.work.id, {
      title: '长夜行',
      genre: null,
      synopsis: '',
      targetWords: 200000,
    })
  })
})
