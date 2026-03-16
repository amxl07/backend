import { logger } from '../../utils/logger'
import { PipelineContext, BasePage } from '../../types/pipeline.types'

export async function uniqueSignalValidator(
  pages: BasePage[],
  context?: PipelineContext
): Promise<BasePage[]> {
  logger.info('Validating unique signals', {
    pageCount: pages.length
  })

  const seenInsights = new Set<string>()
  const validated = pages.map(page => {
    const uniqueInsights = (page.dataBlocks?.insights || []).filter(insight => {
      const key = insight.text.toLowerCase().trim()
      if (seenInsights.has(key)) return false
      seenInsights.add(key)
      return true
    })

    return {
      ...page,
      dataBlocks: {
        ...page.dataBlocks,
        insights: uniqueInsights
      },
      signals: {
        ...page.signals,
        uniquenessScore: uniqueInsights.length / Math.max((page.dataBlocks?.insights || []).length, 1)
      }
    }
  })

  logger.info('Unique signal validation completed', {
    pageCount: validated.length
  })

  return validated
}
