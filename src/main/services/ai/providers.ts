import { randomUUID } from 'node:crypto'
import { asc, eq } from 'drizzle-orm'
import type {
  AiProviderSaveRequest,
  AiProviderSummary,
} from '@shared/types'
import * as schema from '../../db/schema'
import type { Db } from '../../db/repositories'
import { asPersistence, notFound, validation } from '../../errors'
import { electronSafeStorageCipher, type SecretCipher } from './cipher'

export const AI_ACTIVE_PROVIDER_KEY = 'aiActiveProviderId'

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase())
}

export function validateAiBaseUrl(raw: string): string {
  const value = raw.trim()
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw validation('Base URL 不是合法地址。', { baseUrl: '请输入合法的 http/https 地址' })
  }
  if (url.username || url.password) {
    throw validation('Base URL 不能包含用户名或密码。', { baseUrl: '请不要在 URL 中写入凭据' })
  }
  if (url.hash) {
    throw validation('Base URL 不能包含锚点。', { baseUrl: '请去掉 URL 中的 # 及其后内容' })
  }
  if (url.search) {
    throw validation('Base URL 不能包含查询参数。', { baseUrl: '请使用不含 ? 查询参数的接口地址' })
  }
  if (url.protocol === 'https:') return value
  if (url.protocol === 'http:') {
    if (!isLoopbackHost(url.hostname)) {
      throw validation('远程服务必须使用 HTTPS。只有本机 localhost / 127.0.0.1 / [::1] 可使用 http。', {
        baseUrl: '远程服务必须使用 HTTPS；仅本机回环地址允许 http',
      })
    }
    return value
  }
  throw validation('Base URL 只支持 http/https。', { baseUrl: '只支持 http/https 地址' })
}

export function chatCompletionsUrl(baseUrl: string): string {
  const url = new URL(validateAiBaseUrl(baseUrl))
  const path = url.pathname.replace(/\/+$/u, '')
  url.pathname = path.endsWith('/chat/completions') ? path : `${path}/chat/completions`
  url.search = ''
  url.hash = ''
  return url.toString()
}

export interface ResolvedProvider {
  id: string
  name: string
  baseUrl: string
  model: string
  apiKey: string
  /** Defaults to true for legacy/custom callers; DeepSeek can disable thinking mode when false. */
  reasoningEnabled?: boolean
}

function readActiveProviderId(db: Db): string | null {
  const row = db
    .select({ valueJson: schema.settings.valueJson })
    .from(schema.settings)
    .where(eq(schema.settings.key, AI_ACTIVE_PROVIDER_KEY))
    .get()
  if (row === undefined) return null
  try {
    const value = JSON.parse(row.valueJson) as unknown
    return typeof value === 'string' ? value : null
  } catch {
    return null
  }
}

function setActiveProviderIdSetting(db: Db, id: string | null, nowMs: number): void {
  const valueJson = JSON.stringify(id)
  db.insert(schema.settings)
    .values({ key: AI_ACTIVE_PROVIDER_KEY, valueJson, updatedAt: nowMs })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { valueJson, updatedAt: nowMs },
    })
    .run()
}

export function getActiveProviderId(db: Db): string | null {
  const id = readActiveProviderId(db)
  if (id === null) return null
  const exists = db
    .select({ id: schema.aiProviders.id })
    .from(schema.aiProviders)
    .where(eq(schema.aiProviders.id, id))
    .get()
  return exists?.id ?? null
}

/**
 * A9: per-feature provider binding lives in the same settings table, one key per feature.
 * `null`/missing means "inherit the global active provider", so the earlier behaviour is preserved.
 */
export function taskProviderKey(task: string): string {
  return `aiTaskProviderId.${task}`
}

export function getTaskProviderId(db: Db, task: string): string | null {
  const row = db
    .select({ valueJson: schema.settings.valueJson })
    .from(schema.settings)
    .where(eq(schema.settings.key, taskProviderKey(task)))
    .get()
  if (row === undefined) return null
  let parsed: unknown
  try { parsed = JSON.parse(row.valueJson) } catch { return null }
  if (typeof parsed !== 'string' || parsed === '') return null
  const exists = db.select({ id: schema.aiProviders.id }).from(schema.aiProviders).where(eq(schema.aiProviders.id, parsed)).get()
  return exists?.id ?? null
}

export function setTaskProviderId(db: Db, task: string, providerId: string | null, nowMs: number): void {
  const key = taskProviderKey(task)
  const valueJson = JSON.stringify(providerId)
  db.insert(schema.settings)
    .values({ key, valueJson, updatedAt: nowMs })
    .onConflictDoUpdate({ target: schema.settings.key, set: { valueJson, updatedAt: nowMs } })
    .run()
}

/** Effective provider for one feature: feature binding first, then the global active provider. */
export function resolveTaskProviderId(db: Db, task: string, overrideProviderId?: string | null): string | null {
  if (overrideProviderId !== undefined && overrideProviderId !== null && overrideProviderId !== '') {
    const exists = db.select({ id: schema.aiProviders.id }).from(schema.aiProviders).where(eq(schema.aiProviders.id, overrideProviderId)).get()
    if (exists !== undefined) return exists.id
  }
  return getTaskProviderId(db, task) ?? getActiveProviderId(db)
}

function canDecryptKey(row: schema.AiProviderRow, cipher: SecretCipher): boolean {
  if (row.apiKeyCiphertext === null) return true
  if (!cipher.isAvailable()) return false
  try {
    cipher.decryptString(row.apiKeyCiphertext)
    return true
  } catch {
    return false
  }
}

function toSummary(
  row: schema.AiProviderRow,
  activeId: string | null,
  cipher: SecretCipher,
): AiProviderSummary {
  return {
    id: row.id,
    name: row.name,
    baseUrl: row.baseUrl,
    model: row.model,
    reasoningEnabled: row.reasoningEnabled,
    hasKey: row.apiKeyCiphertext !== null,
    keyAvailable: canDecryptKey(row, cipher),
    isActive: row.id === activeId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

export function listAiProviders(
  db: Db,
  cipher: SecretCipher = electronSafeStorageCipher,
): AiProviderSummary[] {
  return asPersistence(() => {
    const activeId = getActiveProviderId(db)
    return db
      .select()
      .from(schema.aiProviders)
      .orderBy(asc(schema.aiProviders.createdAt), asc(schema.aiProviders.id))
      .all()
      .map((row) => toSummary(row, activeId, cipher))
  })
}

export function saveAiProvider(
  db: Db,
  input: AiProviderSaveRequest,
  nowMs: number,
  cipher: SecretCipher = electronSafeStorageCipher,
): AiProviderSummary {
  const name = input.name.trim()
  const baseUrl = validateAiBaseUrl(input.baseUrl)
  const model = input.model.trim()
  if (name.length === 0 || model.length === 0) throw validation('配置名称与模型名不能为空。')
  if (input.id === undefined) {
    return asPersistence(() =>
      db.transaction((tx) => {
        const existingActive = getActiveProviderId(tx)
        const hasExplicitKey = input.apiKey !== undefined && input.apiKey.trim().length > 0
        const endpointLoopback = isLoopbackHost(new URL(baseUrl).hostname)
        if (!hasExplicitKey && !endpointLoopback) {
          throw validation('远程服务需要 API Key。请填写后再保存。', { apiKey: '远程服务需要 API Key' })
        }
        const encrypted =
          input.apiKey !== undefined && input.apiKey.trim().length > 0
            ? cipher.encryptString(input.apiKey.trim())
            : null
        const id = randomUUID()
        tx.insert(schema.aiProviders)
          .values({
            id,
            name,
            baseUrl,
            model,
            reasoningEnabled: input.reasoningEnabled ?? true,
            apiKeyCiphertext: encrypted,
            createdAt: nowMs,
            updatedAt: nowMs,
          })
          .run()
        if (existingActive === null) setActiveProviderIdSetting(tx, id, nowMs)
        const row = tx.select().from(schema.aiProviders).where(eq(schema.aiProviders.id, id)).get()
        if (row === undefined) throw notFound('配置保存后无法读取。')
        return toSummary(row, getActiveProviderId(tx), cipher)
      }),
    )
  }
  return asPersistence(() =>
    db.transaction((tx) => {
      const existing = tx
        .select()
        .from(schema.aiProviders)
        .where(eq(schema.aiProviders.id, input.id!))
        .get()
      if (existing === undefined) throw notFound('服务商配置不存在或已被删除。')
      const key = input.apiKey?.trim() ?? ''
      const encrypted = key.length > 0 ? cipher.encryptString(key) : existing.apiKeyCiphertext
      if (encrypted === null && !isLoopbackHost(new URL(baseUrl).hostname)) {
        throw validation('远程服务需要 API Key。请填写后再保存。', { apiKey: '远程服务需要 API Key' })
      }
      tx.update(schema.aiProviders)
        .set({
          name,
          baseUrl,
          model,
          reasoningEnabled: input.reasoningEnabled ?? existing.reasoningEnabled,
          apiKeyCiphertext: encrypted,
          updatedAt: nowMs,
        })
        .where(eq(schema.aiProviders.id, existing.id))
        .run()
      const row = tx.select().from(schema.aiProviders).where(eq(schema.aiProviders.id, existing.id)).get()
      if (row === undefined) throw notFound('配置保存后无法读取。')
      return toSummary(row, getActiveProviderId(tx), cipher)
    }),
  )
}

export function removeAiProvider(db: Db, id: string, nowMs: number): null {
  asPersistence(() => {
    db.transaction((tx) => {
      const existing = tx.select({ id: schema.aiProviders.id }).from(schema.aiProviders).where(eq(schema.aiProviders.id, id)).get()
      if (existing === undefined) throw notFound('服务商配置不存在或已被删除。')
      const wasActive = getActiveProviderId(tx) === id
      tx.delete(schema.aiProviders).where(eq(schema.aiProviders.id, id)).run()
      if (wasActive) setActiveProviderIdSetting(tx, null, nowMs)
    })
  })
  return null
}

export function setActiveAiProvider(
  db: Db,
  id: string,
  nowMs: number,
  cipher: SecretCipher = electronSafeStorageCipher,
): AiProviderSummary {
  return asPersistence(() =>
    db.transaction((tx) => {
      const existing = tx.select().from(schema.aiProviders).where(eq(schema.aiProviders.id, id)).get()
      if (existing === undefined) throw notFound('服务商配置不存在或已被删除。')
      setActiveProviderIdSetting(tx, id, nowMs)
      return toSummary(existing, id, cipher)
    }),
  )
}

export function getAiProviderRow(db: Db, id: string): schema.AiProviderRow | undefined {
  return db.select().from(schema.aiProviders).where(eq(schema.aiProviders.id, id)).get()
}

export function resolveAiProvider(
  db: Db,
  id: string | null,
  cipher: SecretCipher = electronSafeStorageCipher,
): ResolvedProvider {
  if (id === null) throw validation('尚未配置可用的模型服务。请先在「服务与模板」添加配置。')
  const row = getAiProviderRow(db, id)
  if (row === undefined) throw validation('尚未配置可用的模型服务。请先在「服务与模板」添加配置。')
  validateAiBaseUrl(row.baseUrl)
  let apiKey = ''
  if (row.apiKeyCiphertext !== null) apiKey = cipher.decryptString(row.apiKeyCiphertext)
  if (apiKey.length === 0 && !isLoopbackHost(new URL(row.baseUrl).hostname)) {
    throw validation('远程服务需要 API Key。请在「服务与模板」重新输入密钥。')
  }
  return { id: row.id, name: row.name, baseUrl: row.baseUrl, model: row.model, apiKey, reasoningEnabled: row.reasoningEnabled }
}
