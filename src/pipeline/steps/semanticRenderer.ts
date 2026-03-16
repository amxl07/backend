import { logger } from '../../utils/logger'
import { PipelineContext, BasePage } from '../../types/pipeline.types'

export function semanticRenderer(
  pages: BasePage[],
  context?: PipelineContext
): BasePage[] {
  logger.info('Running semantic renderer', {
    pageCount: pages.length
  })

  const rendered = pages.map(page => ({
    ...page,
    signals: {
      ...page.signals,
      semanticScore: calculateSemanticScore(page)
    }
  }))

  logger.info('Semantic rendering completed', {
    pageCount: rendered.length
  })

  return rendered
}

function calculateSemanticScore(page: BasePage): number {
  let score = 0.5

  if (page.metaTitle && page.metaTitle.length > 10) score += 0.1
  if (page.metaDescription && page.metaDescription.length > 50) score += 0.1
  if (page.sections.length >= 3) score += 0.1
  if (page.keywords.length >= 2) score += 0.1
  if (page.dataBlocks?.insights?.length) score += 0.1

  return Math.min(1, score)
}
