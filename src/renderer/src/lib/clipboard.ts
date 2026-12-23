/**
 * Copies plain text to the OS clipboard through the main process.
 *
 * The sandboxed renderer denies every optional permission (main installs
 * `setPermissionCheckHandler(() => false)`), so `navigator.clipboard.writeText`
 * can resolve without writing, and the `execCommand` fallback is unreliable
 * inside Radix modals where focus is trapped. Main owns the OS clipboard, so the
 * write goes through the typed IPC channel instead.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    const result = await window.stardraft.app.copyText(text)
    return result.ok && result.data
  } catch {
    return false
  }
}
