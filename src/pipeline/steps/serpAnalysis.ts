import axios from 'axios'
import { logger } from '../../utils/logger'
import { PipelineContext, SerpResult } from '../../types/pipeline.types'
import pLimit from 'p-limit'

const SERPAPI_BASE = 'https://serpapi.com/search.json'

export async function serpAnalysis(
  keywords: string[],
  context?: PipelineContext
): Promise<SerpResult[]> {
  logger.info('Starting SERP analysis', {
    keywordCount: keywords.length
  })

  if (!process.env.SERP_API_KEY) {
    logger.warn('No SERP_API_KEY set, returning mock SERP data')
    return keywords.map(keyword => mockSerpResult(keyword))
  }

  const concurrency = parseInt(process.env.SERP_CONCURRENCY || '3', 10)
  const timeoutMs = parseInt(process.env.SERP_TIMEOUT_MS || '10000', 10)
  const maxRetries = parseInt(process.env.SERP_MAX_RETRIES || '2', 10)
  const limit = pLimit(concurrency)

  const results: SerpResult[] = await Promise.all(
    keywords.map(keyword =>
      limit(() => fetchSerpResult(keyword, timeoutMs, maxRetries))
    )
  )

  logger.info('SERP analysis completed', {
    resultCount: results.length,
    liveResults: results.filter(r => r.urls.length > 0).length
  })

  return results
}

async function fetchSerpResult(
  keyword: string,
  timeoutMs: number,
  maxRetries: number
): Promise<SerpResult> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await axios.get(SERPAPI_BASE, {
        params: {
          q: keyword,
          api_key: process.env.SERP_API_KEY,
          engine: 'google',
          num: 10
        },
        timeout: timeoutMs
      })

      const data = response.data
      const organicResults = data.organic_results || []

      const urls = organicResults.map((r: any) => r.link).filter(Boolean)
      const titles = organicResults.map((r: any) => r.title).filter(Boolean)
      const topDomains = urls
        .map((url: string) => {
          try { return new URL(url).hostname } catch { return null }
        })
        .filter(Boolean)
        .slice(0, 5)

      // Extract heading patterns from snippets
      const headingPattern = extractHeadingPatterns(organicResults)

      // Detect SERP features
      const serpFeatures: string[] = []
      if (data.answer_box) serpFeatures.push('featured_snippet')
      if (data.related_questions) serpFeatures.push('people_also_ask')
      if (data.knowledge_graph) serpFeatures.push('knowledge_graph')
      if (data.local_results) serpFeatures.push('local_pack')
      if (data.shopping_results) serpFeatures.push('shopping')
      if (data.top_stories) serpFeatures.push('top_stories')
      if (data.images_results) serpFeatures.push('images')
      if (data.videos) serpFeatures.push('video')

      // Extract search information
      const searchVolume = data.search_information?.total_results
        ? estimateVolumeFromResults(data.search_information.total_results)
        : undefined

      const competition = organicResults.length > 0
        ? Math.min(organicResults.length / 10, 1)
        : 0.5

      return {
        keyword,
        urls,
        titles,
        headingPattern,
        searchVolume,
        competition,
        serpFeatures,
        topDomains
      }
    } catch (error) {
      const errMsg = (error as Error).message
      if (attempt < maxRetries) {
        logger.warn('SERP API request failed, retrying', {
          keyword,
          attempt: attempt + 1,
          error: errMsg
        })
        await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)))
      } else {
        logger.error('SERP API request failed after retries', {
          keyword,
          error: errMsg
        })
        return mockSerpResult(keyword)
      }
    }
  }

  return mockSerpResult(keyword)
}

function extractHeadingPatterns(organicResults: any[]): string[] {
  const patterns: string[] = []
  for (const result of organicResults.slice(0, 5)) {
    if (result.title) patterns.push(`H1: ${result.title}`)
    if (result.rich_snippet?.top?.extensions) {
      result.rich_snippet.top.extensions.forEach((ext: string) => {
        patterns.push(`H2: ${ext}`)
      })
    }
  }
  return patterns.length > 0 ? patterns : ['H1: Main Topic', 'H2: Features', 'H2: Benefits', 'H2: FAQ']
}

function estimateVolumeFromResults(totalResults: number): number {
  if (totalResults > 1_000_000_000) return 100000
  if (totalResults > 100_000_000) return 50000
  if (totalResults > 10_000_000) return 10000
  if (totalResults > 1_000_000) return 5000
  if (totalResults > 100_000) return 1000
  return 500
}

function mockSerpResult(keyword: string): SerpResult {
  return {
    keyword,
    urls: [],
    titles: [`Best ${keyword} Solutions`, `${keyword} Guide`, `Top ${keyword} Tools`],
    headingPattern: ['H1: Main Topic', 'H2: Features', 'H2: Benefits', 'H2: FAQ'],
    searchVolume: Math.floor(Math.random() * 10000),
    competition: Math.random(),
    serpFeatures: ['featured_snippet', 'people_also_ask'],
    topDomains: ['example.com', 'competitor.com']
  }
}
