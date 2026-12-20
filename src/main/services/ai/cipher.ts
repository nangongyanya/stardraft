import { safeStorage } from 'electron'
import { AppError } from '../../errors'

export interface SecretCipher {
  isAvailable(): boolean
  encryptString(plain: string): Buffer
  decryptString(blob: Buffer): string
}

export class ElectronSafeStorageCipher implements SecretCipher {
  isAvailable(): boolean {
    try {
      return safeStorage.isEncryptionAvailable()
    } catch {
      return false
    }
  }

  encryptString(plain: string): Buffer {
    if (!this.isAvailable()) {
      throw new AppError(
        'AI_ENCRYPTION_UNAVAILABLE',
        '这台电脑的系统安全存储当前不可用，无法保存或使用 API Key。请修复系统凭据环境后重试；不会以明文保存。',
      )
    }
    try {
      return safeStorage.encryptString(plain)
    } catch {
      throw new AppError(
        'AI_ENCRYPTION_UNAVAILABLE',
        '无法使用系统安全存储加密 API Key。密钥未保存，未发出网络请求。',
      )
    }
  }

  decryptString(blob: Buffer): string {
    if (!this.isAvailable()) {
      throw new AppError(
        'AI_ENCRYPTION_UNAVAILABLE',
        '这台电脑的系统安全存储当前不可用，无法使用已保存的 API Key。请修复系统凭据环境后重新输入。',
      )
    }
    try {
      return safeStorage.decryptString(blob)
    } catch {
      throw new AppError(
        'AI_ENCRYPTION_UNAVAILABLE',
        '无法解开已保存的 API Key，请重新输入该配置的密钥。原稿未改变，未发出网络请求。',
      )
    }
  }
}

export const electronSafeStorageCipher = new ElectronSafeStorageCipher()
