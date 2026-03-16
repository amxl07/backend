import { logger } from './logger'
import { PipelineContext } from '../types/pipeline.types'
import { z } from 'zod'

export class PipelineError extends Error {
  code: string
  constructor(message: string, code: string) {
    super(message)
    this.name = 'PipelineError'
    this.code = code
  }
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  context: PipelineContext,
  maxRetries: number = 3
): Promise<T> {
  let lastError: Error | undefined
  const backoffMs = parseInt(process.env.RETRY_BACKOFF_MS || '1000')

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error as Error
      logger.warn(`Retry ${attempt}/${maxRetries} for ${context.stepName}`, {
        error: lastError.message,
        productId: context.productId
      })
      if (attempt < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, backoffMs * attempt))
      }
    }
  }
  throw lastError
}

export function validateStepOutput<T>(
  data: T[],
  schema: z.ZodType<any>,
  stepName: string,
  productId: string
): T[] {
  const validated: T[] = []
  for (const item of data) {
    const result = schema.safeParse(item)
    if (result.success) {
      validated.push(item)
    } else {
      logger.warn(`Validation failed in ${stepName}`, {
        productId,
        errors: result.error.issues.map(i => i.message)
      })
      validated.push(item)
    }
  }
  return validated
}
