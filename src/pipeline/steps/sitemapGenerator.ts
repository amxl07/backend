import { logger } from '../../utils/logger'
import { PipelineContext, BasePage } from '../../types/pipeline.types'

export interface SitemapEntry {
  loc: string
  lastmod: string
  changefreq: string
  priority: number
}

export function sitemapGenerator(
  pages: BasePage[],
  context?: PipelineContext
): SitemapEntry[] {
  logger.info('Generating sitemap', {
    pageCount: pages.length
  })

  const priorityMap: Record<string, number> = {
    pillar: 0.9,
    hub: 0.8,
    cluster: 0.7,
    location: 0.6,
    industry: 0.5
  }

  const entries: SitemapEntry[] = pages
    .filter(page => page.shouldIndex !== false)
    .map(page => ({
      loc: `/${page.slug}`,
      lastmod: new Date().toISOString().split('T')[0],
      changefreq: page.pageType === 'pillar' ? 'weekly' : 'monthly',
      priority: priorityMap[page.pageType] || 0.5
    }))

  logger.info('Sitemap generation completed', {
    entryCount: entries.length
  })

  return entries
}
