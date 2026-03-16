import { logger } from '../utils/logger'
import { PipelineError } from '../utils/pipeline.utils'
import { Product, PipelineContext, Cluster } from '../types/pipeline.types'
import pLimit from 'p-limit'
import { prisma } from '../db/prisma'
import { keywordDiscovery } from './steps/keywordDiscovery'
import { serpAnalysis } from './steps/serpAnalysis'
import { clusterBuilder } from './steps/clusterBuilder'
import { serpOpportunityEngine } from './steps/serpOpportunityEngine'
import { topicClusterEngine } from './steps/topicClusterEngine'
import { pillarGenerator } from './steps/pillarGenerator'
import { basePageGenerator } from './steps/basePageGenerator'
import { discoverLocationsForMarkets } from '../services/locationService'
import { locationExpansion } from './steps/locationExpansion'
import { semanticRenderer } from './steps/semanticRenderer'
import { generateAIInsights } from './steps/aiInsightGenerator'
import { uniqueSignalValidator } from './steps/uniqueSignalValidator'
import { internalLinkEngine } from './steps/internalLinkEngine'
import { hubGenerator } from './steps/hubGenerator'
import { sitemapGenerator } from './steps/sitemapGenerator'
import { analyzeSERPGaps, enhancePageWithGapAnalysis } from './steps/serpGapAnalyzer'
import { CrawlBudgetManager } from './crawlBudgetManager'

interface PipelineOptions {
  pipelineRunId: string
  marketId?: string
  onStepStart?: (stepName: string, input: any) => Promise<void>
  onStepComplete?: (stepName: string, output: any, reasoning: any, duration: number) => Promise<void>
  onStepFailed?: (stepName: string, error: Error, duration: number) => Promise<void>
}

export async function runPipeline(product: Product, options: PipelineOptions) {
  const startTime = Date.now()
  logger.info('Starting pipeline', {
    productId: product.id,
    productName: product.name,
    pipelineRunId: options.pipelineRunId,
    marketId: options.marketId
  })

  const markets = await getEnabledMarkets(product.id, options.marketId)
  if (markets.length === 0) {
    throw new PipelineError('No enabled markets found for product', 'NO_MARKETS')
  }

  logger.info('Pipeline running for markets', {
    markets: markets.map(m => m.country)
  })

  const keywords = await executeStep('keywordDiscovery',
    () => keywordDiscovery(product, {
      stepName: 'keywordDiscovery',
      productId: product.id,
      attempt: 1,
      pipelineRunId: options.pipelineRunId
    }),
    options
  )

  const serpResults = await executeStep('serpAnalysis',
    () => serpAnalysis(
      keywords.map(k => k.keyword),
      {
        stepName: 'serpAnalysis',
        productId: product.id,
        attempt: 1,
        pipelineRunId: options.pipelineRunId
      }
    ),
    options
  )

  const clusters = await executeStep('clusterBuilder',
    () => clusterBuilder(
      keywords.map(k => k.keyword),
      {
        stepName: 'clusterBuilder',
        productId: product.id,
        attempt: 1,
        pipelineRunId: options.pipelineRunId
      }
    ),
    options
  )

  const storedClusters = await storeClusters(product.id, clusters)

  const opportunities = await executeStep('serpOpportunityEngine',
    () => serpOpportunityEngine(
      keywords.map(k => k.keyword),
      serpResults,
      {
        stepName: 'serpOpportunityEngine',
        productId: product.id,
        attempt: 1,
        pipelineRunId: options.pipelineRunId
      }
    ),
    options
  )

  const gapAnalysis = await executeStep('serpGapAnalysis',
    async () => {
      const highValueKeywords = opportunities
        .filter(o => o.recommended)
        .slice(0, 5)
      const gaps = await Promise.all(
        highValueKeywords.map(k =>
          analyzeSERPGaps(
            k.keyword,
            serpResults.find(s => s.keyword === k.keyword) || {} as any,
            {
              stepName: `gap-${k.keyword}`,
              productId: product.id,
              attempt: 1,
              pipelineRunId: options.pipelineRunId
            }
          )
        )
      )
      return gaps
    },
    options
  )

  const highValueKeywords = opportunities
    .filter(o => o.recommended)
    .map(o => o.keyword)

  const topicClusters = await executeStep('topicClusterEngine',
    () => Promise.resolve(topicClusterEngine(
      clusters.filter(c =>
        c.keywords.some(k => highValueKeywords.includes(k))
      ),
      {
        stepName: 'topicClusterEngine',
        productId: product.id,
        attempt: 1,
        pipelineRunId: options.pipelineRunId
      }
    )),
    options
  )

  const pillars = await executeStep('pillarGenerator',
    () => Promise.resolve(pillarGenerator(
      clusters,
      {
        stepName: 'pillarGenerator',
        productId: product.id,
        attempt: 1,
        pipelineRunId: options.pipelineRunId
      }
    )),
    options
  )

  const basePages = await executeStep('basePageGenerator',
    () => Promise.resolve(basePageGenerator(
      pillars,
      product,
      storedClusters,
      {
        stepName: 'basePageGenerator',
        productId: product.id,
        attempt: 1,
        pipelineRunId: options.pipelineRunId
      }
    )),
    options
  )

  const discoveredLocations = await executeStep('locationDiscovery',
    () => discoverLocationsForMarkets(product, markets),
    options
  )

  const locationMap = new Map()
  discoveredLocations.forEach(loc => {
    const key = `${loc.country}:${loc.state || ''}:${loc.city || ''}`
    locationMap.set(key, loc)
  })

  const expandedPages = await executeStep('locationExpansion',
    () => locationExpansion(
      basePages,
      markets,
      locationMap,
      {
        stepName: 'locationExpansion',
        productId: product.id,
        attempt: 1,
        pipelineRunId: options.pipelineRunId
      }
    ),
    options
  )

  const pagesWithGaps = await executeStep('applyGapAnalysis',
    async () => {
      const enhancedPages = []
      for (const page of expandedPages) {
        const pageGap = gapAnalysis.find(g =>
          page.keywords.some(k => g?.missingTopics?.includes(k))
        )
        if (pageGap) {
          enhancedPages.push(await enhancePageWithGapAnalysis(page, pageGap))
        } else {
          enhancedPages.push(page)
        }
      }
      return enhancedPages
    },
    options
  )

  const semanticPages = await executeStep('semanticRenderer',
    () => Promise.resolve(semanticRenderer(
      pagesWithGaps,
      {
        stepName: 'semanticRenderer',
        productId: product.id,
        attempt: 1,
        pipelineRunId: options.pipelineRunId
      }
    )),
    options
  )

  const pagesWithInsights = await executeStep('aiInsightGenerator',
    async () => {
      const limit = pLimit(3)
      const results = []
      for (let i = 0; i < semanticPages.length; i += 5) {
        const batch = semanticPages.slice(i, i + 5)
        const batchResults = await Promise.all(
          batch.map(page =>
            limit(() => generateAIInsights(
              page,
              product,
              locationMap.get(`${page.country}:${page.state || ''}:${page.city || ''}`),
              {
                stepName: `aiInsights-${page.slug}`,
                productId: product.id,
                attempt: 1,
                pipelineRunId: options.pipelineRunId
              }
            ))
          )
        )
        batch.forEach((page, index) => {
          page.dataBlocks = batchResults[index]
        })
        results.push(...batch)
      }
      return semanticPages
    },
    options
  )

  const validatedPages = await executeStep('uniqueSignalValidator',
    () => uniqueSignalValidator(
      pagesWithInsights,
      {
        stepName: 'uniqueSignalValidator',
        productId: product.id,
        attempt: 1,
        pipelineRunId: options.pipelineRunId
      }
    ),
    options
  )

  const linkedPages = await executeStep('internalLinkEngine',
    () => Promise.resolve(internalLinkEngine(
      validatedPages,
      {
        stepName: 'internalLinkEngine',
        productId: product.id,
        attempt: 1,
        pipelineRunId: options.pipelineRunId
      }
    )),
    options
  )

  const hubs = await executeStep('hubGenerator',
    () => Promise.resolve(hubGenerator(
      linkedPages,
      {
        stepName: 'hubGenerator',
        productId: product.id,
        attempt: 1,
        pipelineRunId: options.pipelineRunId
      }
    )),
    options
  )

  const sitemap = await executeStep('sitemapGenerator',
    () => Promise.resolve(sitemapGenerator(
      [...linkedPages, ...hubs],
      {
        stepName: 'sitemapGenerator',
        productId: product.id,
        attempt: 1,
        pipelineRunId: options.pipelineRunId
      }
    )),
    options
  )

  const duration = Date.now() - startTime
  logger.info('Pipeline completed successfully', {
    productId: product.id,
    duration,
    pagesGenerated: linkedPages.length,
    hubsGenerated: hubs.length,
    locationsDiscovered: discoveredLocations.length,
    markets: markets.map(m => m.country),
    opportunities: {
      high: opportunities.filter(o => o.opportunity === 'high').length,
      medium: opportunities.filter(o => o.opportunity === 'medium').length
    }
  })

  return {
    pages: linkedPages,
    sitemap,
    hubs,
    locations: discoveredLocations,
    opportunities,
    metadata: {
      productId: product.id,
      duration,
      pipelineRunId: options.pipelineRunId,
      marketId: options.marketId
    }
  }
}

async function getEnabledMarkets(productId: string, marketId?: string) {
  const where: any = {
    productId,
    enabled: true
  }
  if (marketId) {
    where.id = marketId
  }
  const markets = await prisma.market.findMany({
    where,
    orderBy: { priority: 'desc' }
  })
  return markets
}

async function storeClusters(productId: string, clusters: any[]): Promise<any[]> {
  const storedClusters = []
  for (const cluster of clusters) {
    const stored = await prisma.cluster.upsert({
      where: {
        productId_topic: {
          productId,
          topic: cluster.topic
        }
      },
      update: {
        keywords: cluster.keywords,
        updatedAt: new Date()
      },
      create: {
        productId,
        topic: cluster.topic,
        keywords: cluster.keywords
      }
    })
    storedClusters.push(stored)
  }
  return storedClusters
}

async function executeStep<T>(
  stepName: string,
  fn: () => Promise<T>,
  options: PipelineOptions
): Promise<T> {
  const stepStart = Date.now()
  try {
    await options.onStepStart?.(stepName, {})
    const result = await fn()
    const duration = Date.now() - stepStart
    await options.onStepComplete?.(stepName, result, {}, duration)
    return result
  } catch (error) {
    const duration = Date.now() - stepStart
    await options.onStepFailed?.(stepName, error as Error, duration)
    throw error
  }
}
