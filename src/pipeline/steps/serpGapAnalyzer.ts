import { logger } from '../../utils/logger'
import { PipelineContext, SerpResult, SERPGap, BasePage } from '../../types/pipeline.types'

export async function analyzeSERPGaps(
  keyword: string,
  serpResult: SerpResult,
  context?: PipelineContext
): Promise<SERPGap> {
  logger.info('Analyzing SERP gaps', { keyword })

  return {
    keyword,
    missingTopics: [`${keyword} best practices`, `${keyword} comparison`],
    contentTypes: ['guide', 'comparison', 'case-study'],
    avgWordCount: 2000,
    topDomains: serpResult.topDomains || []
  }
}

export async function enhancePageWithGapAnalysis(
  page: BasePage,
  gap: SERPGap
): Promise<BasePage> {
  const enhancedSections = [...page.sections]

  for (const topic of gap.missingTopics) {
    const sectionName = topic.toLowerCase().replace(/\s+/g, '_')
    if (!enhancedSections.includes(sectionName)) {
      enhancedSections.push(sectionName)
    }
  }

  return {
    ...page,
    sections: enhancedSections,
    signals: {
      ...page.signals,
      gapAnalysis: {
        missingTopics: gap.missingTopics,
        contentTypes: gap.contentTypes,
        avgWordCount: gap.avgWordCount
      }
    }
  }
}
