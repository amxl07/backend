import { logger } from '../../utils/logger'
import { PipelineContext, BasePage, Cluster } from '../../types/pipeline.types'
import { BasePageSchema } from '../../validation/pipeline.schemas'
import { validateStepOutput } from '../../utils/pipeline.utils'
import { generateSafeSlug } from '../../utils/slugGenerator'
import { getExistingSlugs } from '../../utils/slugCache'

export async function basePageGenerator(
  pillars: any[],
  product: any,
  clusters: Cluster[],
  context?: PipelineContext
): Promise<BasePage[]> {
  logger.info('Generating base pages', {
    pillarCount: pillars.length,
    clusterCount: clusters.length
  })

  try {
    const pages: BasePage[] = []
    const existingSlugs = await getExistingSlugs(product.id)

    const keywordToClusterMap = new Map<string, Cluster>()
    clusters.forEach(cluster => {
      const keywords = Array.isArray(cluster.keywords) ? cluster.keywords : []
      keywords.forEach(keyword => {
        keywordToClusterMap.set(keyword.toLowerCase(), cluster)
      })
    })

    for (const pillar of pillars) {
      let pillarCluster: Cluster | undefined
      for (const keyword of pillar.keywords || []) {
        const cluster = keywordToClusterMap.get(keyword.toLowerCase())
        if (cluster) {
          pillarCluster = cluster
          break
        }
      }

      const pillarSlug = await generateSafeSlug({
        topic: pillar.topic,
        productId: product.id,
        pageType: 'pillar',
        existingSlugs
      })

      // FIXED: Update cache immediately
      existingSlugs.add(pillarSlug)

      pages.push({
        slug: pillarSlug,
        topic: pillar.topic,
        pageType: 'pillar',
        keywords: pillar.keywords || [],
        signals: {},
        sections: ['introduction', 'features', 'benefits', 'faq'],
        metaTitle: `${pillar.topic}: Complete Guide & Solutions`,
        metaDescription: `Learn about ${pillar.topic} and how it can benefit your business.`,
        opportunityScore: pillar.opportunityScore || 0.5,
        searchVolume: pillar.searchVolume,
        keywordDifficulty: pillar.keywordDifficulty,
        dataBlocks: { insights: [], examples: [], faq: [] },
        productId: product.id,
        clusterId: pillarCluster?.id
      })

      for (const keyword of pillar.keywords || []) {
        const keywordCluster = keywordToClusterMap.get(keyword.toLowerCase())

        const clusterSlug = await generateSafeSlug({
          topic: keyword,
          productId: product.id,
          pageType: 'cluster',
          existingSlugs
        })

        // FIXED: Update cache immediately
        existingSlugs.add(clusterSlug)

        pages.push({
          slug: clusterSlug,
          topic: keyword,
          pageType: 'cluster',
          keywords: [keyword],
          signals: {},
          sections: ['overview', 'key_considerations', 'solutions', 'resources'],
          metaTitle: `${keyword}: Everything You Need to Know`,
          metaDescription: `Discover the best ${keyword} solutions for your needs.`,
          opportunityScore: 0.6,
          searchVolume: undefined,
          keywordDifficulty: undefined,
          dataBlocks: { insights: [], examples: [], faq: [] },
          productId: product.id,
          clusterId: keywordCluster?.id || pillarCluster?.id
        })
      }
    }

    const validated = validateStepOutput(
      pages,
      BasePageSchema,
      'basePageGenerator',
      context?.productId || 'unknown'
    )

    logger.info('Base page generation completed', {
      pageCount: pages.length,
      pagesWithCluster: pages.filter(p => p.clusterId).length
    })

    return validated
  } catch (error) {
    logger.error('Base page generation failed', {
      error: (error as Error).message
    })
    throw error
  }
}
