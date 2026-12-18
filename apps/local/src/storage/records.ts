import type { z } from 'zod'
import { ApiError } from '../api/error.ts'

export class StorageHealth {
  readonly invalid = new Set<string>()
  readonly unsupported = new Set<string>()
  writeFailed = false

  read<T>(key: string, load: () => Buffer | undefined, schema: z.ZodType<T>): T | undefined {
    try {
      const bytes = load()
      if (!bytes) return undefined
      const value: unknown = JSON.parse(bytes.toString('utf8'))
      if (value && typeof value === 'object' && 'schemaVersion' in value &&
          Number.isInteger(value.schemaVersion) && value.schemaVersion !== 1) {
        this.unsupported.add(key)
        return undefined
      }
      return schema.parse(value)
    } catch {
      this.invalid.add(key)
      return undefined
    }
  }

  write(operation: () => void) {
    try { operation() }
    catch {
      this.writeFailed = true
      throw new ApiError(507, 'STORAGE_WRITE_FAILED', 'Local storage could not commit this change. Check free space and storage permissions.')
    }
  }

  missing(key: string, code: string, message: string): never {
    if (this.unsupported.has(key)) throw new ApiError(409, 'UNSUPPORTED_STORAGE', 'This record uses an unsupported storage version. The original file was preserved.')
    if (this.invalid.has(key)) throw new ApiError(409, 'INVALID_STORAGE', 'This stored record is damaged or unsafe. The original file was preserved.')
    throw new ApiError(404, code, message)
  }
}
