import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function updateBuildConfig(): { enabled: boolean; feedUrl: string | null; reason: string | null } {
  const url = process.env.STARDRAFT_UPDATE_URL?.trim()
  const enabled = process.env.STARDRAFT_UPDATE_ENABLED === '1' && process.env.STARDRAFT_UPDATE_SIGNATURE_POLICY === 'required'
  let feedUrl: string | null = null
  if (enabled && url !== undefined) {
    try {
      const parsed = new URL(url)
      if (parsed.protocol === 'https:' && parsed.username === '' && parsed.password === '' && parsed.search === '' && parsed.hash === '') {
        feedUrl = parsed.href.endsWith('/') ? parsed.href : `${parsed.href}/`
      }
    } catch {
      feedUrl = null
    }
  }
  return { enabled: enabled && feedUrl !== null, feedUrl, reason: null }
}

const updateConfig = updateBuildConfig()

const aliases = {
  '@shared': resolve('src/shared'),
  '@core': resolve('src/core'),
}

const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: stardraft-avatar:",
  "font-src 'self'",
  "connect-src 'none'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const cspPlugin = {
  name: 'stardraft-production-csp',
  apply: 'build' as const,
  transformIndexHtml(html: string): string {
    return html.replace(
      '<head>',
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CSP}" />`,
    )
  },
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: aliases },
    define: {
      __STARDRAFT_UPDATE_BUILD__: JSON.stringify(updateConfig),
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: aliases },
  },
  renderer: {
    root: resolve('src/renderer'),
    base: './',
    resolve: {
      alias: {
        ...aliases,
        '@renderer': resolve('src/renderer/src'),
      },
    },
    plugins: [react(), tailwindcss(), cspPlugin],
    build: {
      rollupOptions: {
        input: resolve('src/renderer/index.html'),
      },
    },
  },
})
