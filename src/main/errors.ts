import type { AppErrorPayload, ErrorCode } from '@shared/types'

export class AppError extends Error {
  readonly code: ErrorCode
  readonly fieldErrors?: Record<string, string>
  readonly cause?: unknown

  constructor(
    code: ErrorCode,
    message: string,
    options?: { fieldErrors?: Record<string, string>; cause?: unknown },
  ) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.fieldErrors = options?.fieldErrors
    this.cause = options?.cause
  }

  toPayload(): AppErrorPayload {
    return {
      code: this.code,
      message: this.message,
      ...(this.fieldErrors === undefined ? {} : { fieldErrors: this.fieldErrors }),
    }
  }
}

export function notFound(message: string): AppError {
  return new AppError('NOT_FOUND', message)
}

export function conflict(message: string): AppError {
  return new AppError('CONFLICT', message)
}

export function validation(message: string, fieldErrors?: Record<string, string>): AppError {
  return new AppError('VALIDATION_FAILED', message, { fieldErrors })
}

export const PERSISTENCE_MESSAGE = '无法写入作品数据，请检查磁盘空间或数据目录权限后重试。'

export function persistenceFailed(cause: unknown): AppError {
  return new AppError('PERSISTENCE_FAILED', PERSISTENCE_MESSAGE, { cause })
}

export function asPersistence<T>(operation: () => T): T {
  try {
    return operation()
  } catch (error) {
    if (error instanceof AppError) throw error
    throw persistenceFailed(error)
  }
}
