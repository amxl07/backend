import { logger } from '../../utils/logger'
import { PipelineContext, SerpResult, KeywordOpportunity } from '../../types/pipeline.types'

export async function serpOpportunityEngine(
  keywords: string[],
  serpResults: SerpResult[],
  context?: PipelineContext
): Promise<KeywordOpportunity[]> {
  logger.info('Starting SERP opportunity analysis', {
    keywordCount: keywords.length,
    serpResultCount: serpResults.length
  })

  const opportunities: KeywordOpportunity[] = keywords.map(keyword => {
    const serp = serpResults.find(s => s.keyword === keyword)
    const competition = serp?.competition ?? 0.5
    const searchVolume = serp?.searchVolume ?? 0

    let score = 0.5
    if (competition < 0.3) score += 0.3
    else if (competition < 0.6) score += 0.15
    if (searchVolume > 5000) score += 0.2
    else if (searchVolume > 1000) score += 0.1

    const opportunity = score > 0.7 ? 'high' : score > 0.5 ? 'medium' : 'low'

    return {
      keyword,
      opportunity,
      recommended: score > 0.5,
      score,
      reason: `Competition: ${competition.toFixed(2)}, Volume: ${searchVolume}`
    }
  })

  logger.info('SERP opportunity analysis completed', {
    high: opportunities.filter(o => o.opportunity === 'high').length,
    medium: opportunities.filter(o => o.opportunity === 'medium').length,
    low: opportunities.filter(o => o.opportunity === 'low').length
  })

  return opportunities
}
