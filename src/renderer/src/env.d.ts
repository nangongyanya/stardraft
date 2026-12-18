/// <reference types="vite/client" />
import type { StardraftApi } from '@shared/api'

declare global {
  interface Window {
    stardraft: StardraftApi
  }
}

export {}
