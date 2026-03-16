import { logger } from '../utils/logger'
import { prisma } from '../db/prisma'

interface CrawlBudgetConfig {
  maxPagesPerProduct: number
  priorityThreshold: number
  noindexLowValue: boolean
  generationDelay: number
}

interface PagePriority {
  slug: string
  score: number
  shouldIndex: boolean
  generationOrder: number
}

export class CrawlBudgetManager {
  private config: CrawlBudgetConfig

  constructor(config?: Partial<CrawlBudgetConfig>) {
    this.config = {
      maxPagesPerProduct: 10000,
      priorityThreshold: 0.3,
      noindexLowValue: true,
      generationDelay: 100,
      ...config
    }
  }

  async prioritizePages(
    productId: string,
    pages: any[]
  ): Promise<{
    pagesToGenerate: any[]
    pagesToDelay: any[]
    pagesToNoindex: string[]
  }> {
    logger.info('Managing crawl budget', {
      productId,
      totalPages: pages.length
    })

    const existingPages = await this.loadExistingPages(productId, pages.map(p => p.slug))
    const existingPageMap = new Map(
      existingPages.map(p => [p.slug, p])
    )

    const priorities = await this.calculatePriorities(productId, pages, existingPageMap)

    const sortedPages = pages
      .map(page => ({
        page,
        priority: priorities.find(p => p.slug === page.slug) || {
          score: 0,
          shouldIndex: true,
          generationOrder: 999
        }
      }))
      .sort((a, b) => b.priority.score - a.priority.score)

    const pagesToGenerate = []
    const pagesToDelay = []
    const pagesToNoindex: string[] = []

    for (let i = 0; i < sortedPages.length; i++) {
      const { page, priority } = sortedPages[i]

      if (this.config.noindexLowValue && priority.score < this.config.priorityThreshold) {
        pagesToNoindex.push(page.slug)
        pagesToDelay.push({
          ...page,
          priorityScore: priority.score,
          generationOrder: i,
          shouldIndex: false
        })
        continue
      }

      if (pagesToGenerate.length < this.config.maxPagesPerProduct) {
        pagesToGenerate.push({
          ...page,
          generationOrder: i,
          priorityScore: priority.score,
          shouldIndex: true
        })
      } else {
        pagesToDelay.push({
          ...page,
          generationOrder: i + this.config.maxPagesPerProduct,
          priorityScore: priority.score,
          shouldIndex: false
        })
      }
    }

    logger.info('Crawl budget allocation complete', {
      productId,
      toGenerate: pagesToGenerate.length,
      toDelay: pagesToDelay.length,
      toNoindex: pagesToNoindex.length
    })

    return {
      pagesToGenerate,
      pagesToDelay,
      pagesToNoindex
    }
  }

  private async loadExistingPages(productId: string, slugs: string[]) {
    return prisma.page.findMany({
      where: {
        productId,
        slug: { in: slugs }
      },
      select: {
        slug: true,
        views: true,
        clicks: true,
        conversions: true
      }
    })
  }

  private async calculatePriorities(
    productId: string,
    pages: any[],
    existingPageMap: Map<string, any>
  ): Promise<PagePriority[]> {
    const priorities: PagePriority[] = []

    for (const page of pages) {
      let score = 0.5

      if (page.opportunityScore) {
        score += page.opportunityScore * 0.3
      }

      if (page.searchVolume) {
        const volumeScore = Math.min(1, page.searchVolume / 10000)
        score += volumeScore * 0.2
      }

      const typePriority: Record<string, number> = {
        pillar: 0.3,
        hub: 0.25,
        cluster: 0.2,
        location: 0.15,
        industry: 0.1
      }
      score += typePriority[page.pageType || 'other'] || 0

      if (page.locationData?.businessDensity) {
        score += page.locationData.businessDensity * 0.1
      }

      if (page.dataBlocks) {
        const insightCount = page.dataBlocks.insights?.length || 0
        const exampleCount = page.dataBlocks.examples?.length || 0
        const faqCount = page.dataBlocks.faq?.length || 0
        score += Math.min(0.15, (insightCount + exampleCount + faqCount) / 30)
      }

      const existingPage = existingPageMap.get(page.slug)
      if (existingPage) {
        if (existingPage.clicks > 100) {
          score += 0.2
        }
        if (existingPage.conversions > 10) {
          score += 0.3
        }
      }

      score = Math.min(1, Math.max(0, score))

      priorities.push({
        slug: page.slug,
        score,
        shouldIndex: score >= this.config.priorityThreshold,
        generationOrder: 0
      })
    }

    return priorities
  }
}
