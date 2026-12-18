import log from 'electron-log/main'
import { resolveLogFile } from './paths'

export function configureLogging(userDataDir: string): void {
  const file = resolveLogFile(userDataDir)
  log.transports.file.resolvePathFn = () => file
  log.transports.file.level = 'info'
  log.transports.console.level = 'info'
}

export const logger = log
