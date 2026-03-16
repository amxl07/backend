import { logger } from '../../utils/logger'
import { PipelineContext, BasePage } from '../../types/pipeline.types'

export function hubGenerator(
  pages: BasePage[],
  context?: PipelineContext
): BasePage[] {
  logger.info('Generating hub pages', {
    pageCount: pages.length
  })

  const countryGroups = new Map<string, BasePage[]>()
  pages.forEach(page => {
    if (page.country) {
      const group = countryGroups.get(page.country) || []
      group.push(page)
      countryGroups.set(page.country, group)
    }
  })

  const hubs: BasePage[] = []
  countryGroups.forEach((countryPages, country) => {
    const links: Record<string, string> = {}
    countryPages.slice(0, 20).forEach((p, i) => {
      links[`page_${i}`] = `/${p.slug}`
    })

    hubs.push({
      slug: `hub-${country.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      topic: `All Services in ${country}`,
      pageType: 'hub',
      country,
      keywords: [`services in ${country}`],
      signals: {},
      sections: ['overview', 'locations', 'services'],
      metaTitle: `All Services in ${country}`,
      metaDescription: `Browse all available services and solutions in ${country}.`,
      dataBlocks: { insights: [], examples: [], faq: [] },
      productId: context?.productId || pages[0]?.productId || 'unknown',
      links
    })
  })

  logger.info('Hub generation completed', {
    hubCount: hubs.length
  })

  return hubs
}
