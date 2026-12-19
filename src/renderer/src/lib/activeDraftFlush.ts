type Flusher = () => Promise<boolean>

let currentFlusher: Flusher | null = null

/** Registers the currently mounted workspace's flush function. Returns an unregister callback. */
export function registerActiveDraftFlush(flusher: Flusher): () => void {
  currentFlusher = flusher
  return () => {
    if (currentFlusher === flusher) currentFlusher = null
  }
}

export async function flushActiveDraft(): Promise<boolean> {
  if (currentFlusher === null) return true
  try {
    return await currentFlusher()
  } catch {
    return false
  }
}
