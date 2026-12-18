import type { z } from 'zod'
import type { AppErrorPayload, Result } from '@shared/types'
import { zodFieldErrors } from '@shared/schemas'
import { AppError } from '../errors'

export type ErrorLogger = (error: unknown, channel: string) => void

export function ok<T>(data: T): Result<T> {
  return { ok: true, data }
}

export function failureResult(error: AppErrorPayload): { ok: false; error: AppErrorPayload } {
  return { ok: false, error }
}

export function parseRequest<T>(schema: z.ZodType<T>, payload: unknown): T {
  const parsed = schema.safeParse(payload)
  if (parsed.success) return parsed.data

  throw new AppError('VALIDATION_FAILED', '请求参数不合法，请检查输入。', {
    fieldErrors: zodFieldErrors(parsed.error),
  })
}

export function failureFromError(
  error: unknown,
  channel: string,
  logError?: ErrorLogger,
): { ok: false; error: AppErrorPayload } {
  if (error instanceof AppError) {
    if (error.code === 'INTERNAL_ERROR' || error.code === 'PERSISTENCE_FAILED') {
      logError?.(error.cause ?? error, channel)
    }
    return failureResult(error.toPayload())
  }

  logError?.(error, channel)
  return failureResult({
    code: 'INTERNAL_ERROR',
    message: '发生了内部错误，请重试。详细信息已写入本地日志。',
  })
}
