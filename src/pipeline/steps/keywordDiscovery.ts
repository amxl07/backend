import { logger } from '../../utils/logger'
import { PipelineContext, Product, KeywordOpportunity } from '../../types/pipeline.types'

export async function keywordDiscovery(
  product: Product,
  context?: PipelineContext
): Promise<KeywordOpportunity[]> {
  logger.info('Starting keyword discovery', {
    productId: product.id,
    productName: product.name
  })

  const keywords: KeywordOpportunity[] = []

  const industries = Array.isArray(product.industries) ? product.industries : []
  const problems = Array.isArray(product.problems) ? product.problems : []
  const solutions = Array.isArray(product.solutions) ? product.solutions : []
  const optionalKeywords = Array.isArray(product.optional_keywords) ? product.optional_keywords : []

  for (const industry of industries) {
    keywords.push({
      keyword: `${product.name} for ${industry}`,
      opportunity: 'high',
      recommended: true,
      score: 0.9,
      reason: 'Industry-specific keyword'
    })
  }

  for (const problem of problems) {
    keywords.push({
      keyword: typeof problem === 'string' ? problem : problem.name || String(problem),
      opportunity: 'high',
      recommended: true,
      score: 0.85,
      reason: 'Problem-based keyword'
    })
  }

  for (const solution of solutions) {
    keywords.push({
      keyword: typeof solution === 'string' ? solution : solution.name || String(solution),
      opportunity: 'medium',
      recommended: true,
      score: 0.7,
      reason: 'Solution-based keyword'
    })
  }

  for (const kw of optionalKeywords) {
    keywords.push({
      keyword: typeof kw === 'string' ? kw : String(kw),
      opportunity: 'medium',
      recommended: false,
      score: 0.5,
      reason: 'Optional keyword'
    })
  }

  if (keywords.length === 0) {
    keywords.push({
      keyword: product.name,
      opportunity: 'high',
      recommended: true,
      score: 1.0,
      reason: 'Product name keyword'
    })
  }

  logger.info('Keyword discovery completed', {
    keywordCount: keywords.length
  })

  return keywords
}
