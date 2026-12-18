type CloseHandler = () => Promise<void> | void

let activeHandler: CloseHandler | null = null

export function setCloseHandler(handler: CloseHandler | null): void {
  activeHandler = handler
}

export async function handleCloseRequested(): Promise<void> {
  const handler = activeHandler
  if (handler === null) {
    window.stardraft.app.allowClose()
    return
  }

  try {
    await handler()
  } catch (error) {
    console.error('Close handler failed', error)
    window.stardraft.app.cancelClose()
  }
}
